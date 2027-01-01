-- v1 to v2. Use only on the original v1 schema after an owner backup.
begin;
create schema field_legacy;
revoke all on schema field_legacy from public,anon,authenticated;
revoke all on public.weeks from public,anon,authenticated;
drop policy read_week on public.weeks;
drop policy manage_week on public.weeks;
revoke all on function public.field_access() from public,anon,authenticated;
alter function public.field_access() set schema field_legacy;
alter table public.weeks set schema field_legacy;
alter table field_private.accounts set schema field_legacy;
alter table field_private.policy set schema field_legacy;
alter schema field_private rename to field_v1_empty;
revoke all on schema field_v1_empty from public,anon,authenticated;
create schema field_private;
revoke all on schema field_private from public,anon,authenticated;
-- The wrapper needs USAGE/EXECUTE. Do NOT add field_private to exposed schemas.
grant usage on schema field_private to authenticated;
create table field_private.policy (
 singleton boolean primary key default true check(singleton),
 mode text not null check(mode in ('free','trial','premium')),
 trial_days integer not null check(trial_days between 0 and 365),
 revision integer not null default 1
);
insert into field_private.policy(mode,trial_days) values('trial',14);
create table field_private.accounts (
 id uuid primary key references auth.users(id) on delete cascade,
 admin boolean not null default false,
 paid_until timestamptz,
 revision integer not null default 0,
 last_seen date
);
-- Every row is a published revision. No personal schedules or marks.
create table field_private.templates (
 term text not null check(term='2026-27-S3'),
 batch text not null check(batch ~ '^[ABC][12]$'),
 sec text not null check(sec in ('SEA6211','SEA6212','SEA6213')),
 revision integer not null check(revision>0),
 slots jsonb not null,
 published_at timestamptz not null default now(),
 primary key(term,batch,sec,revision)
);
create table field_private.events (
 at timestamptz not null default now(),
 actor uuid references auth.users(id) on delete set null,
 action text not null check(action in ('policy','grant','revoke','publish')),
 member uuid references auth.users(id) on delete set null,
 revision integer not null
);
alter table field_private.policy enable row level security;
alter table field_private.accounts enable row level security;
alter table field_private.templates enable row level security;
alter table field_private.events enable row level security;
revoke all on all tables in schema field_private from public,anon,authenticated;

create function field_private.valid_week(rows_in jsonb, choice text)
returns boolean language plpgsql immutable set search_path='' as $$
declare r jsonb;
begin
 if jsonb_typeof(rows_in) is distinct from 'array' or jsonb_array_length(rows_in) not between 1 and 100 then return false; end if;
 for r in select value from jsonb_array_elements(rows_in) loop
  if jsonb_typeof(r)<>'object' then return false; end if;
  if r - array['d','time','end','name','type']::text[] <> '{}'::jsonb
    or not (r ?& array['d','time','end','name','type'])
    or jsonb_typeof(r->'d') <> 'number' or (r->>'d') !~ '^[0-6]$'
    or jsonb_typeof(r->'name') <> 'string' or length(btrim(r->>'name'))=0 or length(r->>'name')>70
    or (r->>'name') ~ '[[:cntrl:]]'
    or ((r->>'name') ~* '^SEA6 *21[123]' and replace(upper(left(r->>'name',8)),' ','') not like choice||'%')
    or jsonb_typeof(r->'type') <> 'string' or (r->>'type') not in ('Theory','Practical')
    or jsonb_typeof(r->'time') <> 'string' or jsonb_typeof(r->'end') <> 'string'
    or (r->>'time') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    or (r->>'end') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    or r->>'time' >= r->>'end' then return false; end if;
 end loop;
 return not exists (
  select 1 from jsonb_array_elements(rows_in) with ordinality as a(x,i)
  join jsonb_array_elements(rows_in) with ordinality as b(y,j)
  on i<j and x->>'d'=y->>'d' and x->>'time'<y->>'end' and y->>'time'<x->>'end'
 );
end
$$;
alter table field_private.templates add constraint valid_slots check(field_private.valid_week(slots,sec));
revoke all on function field_private.valid_week(jsonb,text) from public,anon,authenticated;

-- One explicitly authorized operation per call. All identity and time inputs are server-derived.
create function field_private.dispatch(op text, payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 who uuid:=auth.uid(); signed_up timestamptz; now_day date:=(now() at time zone 'UTC')::date;
 cfg field_private.policy%rowtype; acc field_private.accounts%rowtype;
 member_row field_private.accounts%rowtype; member_id uuid; deadline timestamptz;
 allowed boolean; paid timestamptz; rev integer; latest field_private.templates%rowtype;
begin
 select u.created_at into signed_up from auth.users u
 join auth.sessions s on s.user_id=u.id and s.id=(auth.jwt()->>'session_id')::uuid
 where u.id=who and u.email_confirmed_at is not null and u.email is not null
 and (u.banned_until is null or u.banned_until<=now()) and u.deleted_at is null;
 if not found or signed_up is null then raise exception 'Sign in again' using errcode='42501'; end if;
 if op is null or jsonb_typeof(payload) is distinct from 'object' then raise exception 'Invalid operation';end if;
 select * into strict cfg from field_private.policy where singleton;
 select * into acc from field_private.accounts where id=who;
 deadline:=case when cfg.mode='trial' then greatest(acc.paid_until,signed_up+make_interval(days=>cfg.trial_days))
                when cfg.mode='premium' then acc.paid_until else null end;
 allowed:=coalesce(acc.admin,false) or cfg.mode='free' or coalesce(deadline>now(),false);
 if op='status' then
   if acc.last_seen is distinct from now_day then
    insert into field_private.accounts(id,last_seen) values(who,now_day)
    on conflict(id) do update set last_seen=excluded.last_seen;
   end if;
   return jsonb_build_object('uid',who,'admin',coalesce(acc.admin,false),'allowed',allowed,'mode',cfg.mode,
      'expires',case when acc.admin then null else deadline end,'now',now());
 end if;
 if not allowed then raise exception 'Active access required' using errcode='42501';end if;
 if op<>'week' and acc.admin is not true then raise exception 'Administrator required' using errcode='42501';end if;
 if op in ('week','publish') then
   if not (payload ?& array['batch','sec','term']) or (payload->>'term') is distinct from '2026-27-S3'
     or coalesce(payload->>'batch','') !~ '^[ABC][12]$' or coalesce(payload->>'sec','') not in ('SEA6211','SEA6212','SEA6213')
     then raise exception 'Invalid template selection';end if;
   select * into latest from field_private.templates t where t.term=payload->>'term'
    and t.batch=payload->>'batch' and t.sec=payload->>'sec' order by t.revision desc limit 1;
   if op='week' then
     if latest.revision is null then raise exception 'Template unavailable';end if;
     return jsonb_build_object('revision',latest.revision,'slots',latest.slots);
   end if;
   if (payload->>'expected')::int is distinct from coalesce(latest.revision,0) then
    raise exception 'Template changed. Reload it.' using errcode='40001';end if;
   rev:=coalesce(latest.revision,0)+1;
   insert into field_private.templates(term,batch,sec,revision,slots)
    values(payload->>'term',payload->>'batch',payload->>'sec',rev,payload->'slots');
 elsif op='stats' then
    return jsonb_build_object('mode',cfg.mode,'trial',cfg.trial_days,'revision',cfg.revision,
      'registered',(select count(*) from auth.users where email_confirmed_at is not null and deleted_at is null),
      'paid',(select count(*) from field_private.accounts where paid_until>now() and not admin),
      'active7',(select count(*) from field_private.accounts where last_seen>=now_day-6),
      'activeToday',(select count(*) from field_private.accounts where last_seen=now_day),
      'templates',(select count(distinct (term,batch,sec)) from field_private.templates));
 elsif op='policy' then
   update field_private.policy set mode=payload->>'mode',trial_days=(payload->>'trial')::int,revision=revision+1
    where singleton and revision=(payload->>'expected')::int returning revision into rev;
   if not found then raise exception 'Policy changed. Refresh.' using errcode='40001';end if;
 elsif op in ('member','grant','revoke') then
   member_id:=(payload->>'member')::uuid;
   if not exists(select 1 from auth.users where id=member_id and email_confirmed_at is not null and deleted_at is null)
    then raise exception 'Verified member not found';end if;
   insert into field_private.accounts(id) values(member_id) on conflict do nothing;
   select * into strict member_row from field_private.accounts where id=member_id for update;
   if member_row.admin then raise exception 'Admin access is owner managed';end if;
   if op='member' then return jsonb_build_object('member',member_id,'paid_until',member_row.paid_until,'revision',member_row.revision);end if;
   if member_row.revision is distinct from (payload->>'expected')::int then
    raise exception 'Member changed. Look up again.' using errcode='40001';end if;
   if op='grant' then
    paid:=(payload->>'until')::timestamptz;
    if paid is null or not isfinite(paid) or paid<=now() then raise exception 'Choose a future expiry';end if;
   else paid:=null;end if;
   update field_private.accounts set paid_until=paid,revision=revision+1 where id=member_id returning revision into rev;
 else raise exception 'Unknown operation';end if;
 insert into field_private.events(actor,action,member,revision) values(who,op,member_id,rev);
 return jsonb_build_object('revision',rev);
end
$$;
revoke all on function field_private.dispatch(text,jsonb) from public,anon,authenticated;
grant execute on function field_private.dispatch(text,jsonb) to authenticated;
create function public.fieldmark(op text,payload jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path='' as $$select field_private.dispatch(op,payload)$$;
revoke all on function public.fieldmark(text,jsonb) from public,anon,authenticated;
grant execute on function public.fieldmark(text,jsonb) to authenticated;
update field_private.policy set mode=old.mode,trial_days=old.trial_days from field_legacy.policy old;
insert into field_private.accounts(id,admin,paid_until) select id,admin,paid_until from field_legacy.accounts;
commit;
