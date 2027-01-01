-- Fieldmark 2.1. Replay-safe on matching v2 or 2.1 RC2. Apply AFTER the v2 schema and S3 seed. No student attendance.
begin;
-- Refuse to overwrite custom v2 request checks or to mix a draft schema into this migration.
do $preflight$
declare wrapper text;
begin
 select regexp_replace(p.prosrc,'[[:space:]]+','','g') into wrapper
   from pg_proc p where p.oid='public.fieldmark(text,jsonb)'::regprocedure and not p.prosecdef;
 if wrapper is null or wrapper not in ('selectfield_private.dispatch(op,payload)','selectfield_private.dispatch_rc(op,payload)')
    or not exists(select from pg_proc where oid='field_private.dispatch(text,jsonb)'::regprocedure and prosecdef)
    or (to_regclass('field_private.held_counts') is not null and not exists(
       select from pg_attribute where attrelid=to_regclass('field_private.held_counts') and attname='term_revision' and not attisdropped))
    then raise exception 'Custom Fieldmark schema. Review before upgrade.';end if;
end
$preflight$;
create table if not exists field_private.terms (
 term text primary key check(term ~ '^20[0-9]{2}-S[1-8]$' or term='2026-27-S3'),
 title text not null check(length(btrim(title)) between 1 and 70 and title !~ '[[:cntrl:]]'),
 starts date not null, ends date not null, choices jsonb not null,
 revision integer not null default 1 check(revision>0),
 check(starts>=date '2000-01-01' and ends>=starts and ends<=date '2099-12-31' and ends-starts<=366)
);
insert into field_private.terms(term,title,starts,ends,choices) values
 ('2026-27-S3','2026–27 · Semester 3','2026-10-01','2027-02-05',
 '{"SEA6211":"Beneficial Insect Farming","SEA6212":"Horticulture Nursery Management","SEA6213":"Soil Health Clinic-Soil, Plant & Water Analysis"}') on conflict(term) do nothing;
-- Keep v2 templates, validation and all v2 RPCs in place for existing clients.
create table if not exists field_private.term_weeks (
 term text references field_private.terms check(term<>'2026-27-S3'),
 batch text check(batch ~ '^[ABC][12]$'), sec text, revision integer check(revision>0),
 slots jsonb not null, published_at timestamptz not null default now(),
 primary key(term,batch,sec,revision)
);
create or replace view field_private.all_weeks with (security_invoker=true) as
 select term,batch,sec,revision,slots from field_private.templates
 union all select term,batch,sec,revision,slots from field_private.term_weeks;
create table if not exists field_private.held_counts (
 term text references field_private.terms, batch text, sec text, through date,
 term_revision int check(term_revision>0), week_revision int check(week_revision>0), revision int not null check(revision>0),
 counts jsonb not null check(jsonb_typeof(counts)='object'),
 updated timestamptz not null default now(),
 primary key(term,batch,sec,through,term_revision,week_revision)
);
alter table field_private.terms enable row level security;
alter table field_private.term_weeks enable row level security;
alter table field_private.held_counts enable row level security;
revoke all on field_private.terms,field_private.term_weeks,field_private.held_counts,field_private.all_weeks from public,anon,authenticated;

create or replace function field_private.dispatch_rc(op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 t text:=payload->>'term'; b text:=payload->>'batch'; s text:=payload->>'sec';
 legacy boolean:=t='2026-27-S3'; status jsonb; owner_ok boolean;
 meta field_private.terms%rowtype; wk field_private.all_weeks%rowtype;
 snap field_private.held_counts%rowtype;
 opts jsonb:=payload->'choices'; slots_in jsonb:=payload->'slots'; counts_in jsonb:=payload->'counts';
 cutoff date; today_ist date:=(now() at time zone 'Asia/Kolkata')::date;
 v int; exp int; k text; val jsonb;
begin
 if op is null or op not in ('terms','saveTerm','heldDates','held','saveHeld','week','publish','stats')
    or (op in ('week','publish') and legacy) then
    return field_private.dispatch(op,payload);
 end if;
 if jsonb_typeof(payload) is distinct from 'object' then raise exception 'Invalid request';end if;
 if op='stats' then
   return field_private.dispatch('stats',payload) || jsonb_build_object('templates',
    (select count(distinct (term,batch,sec)) from field_private.all_weeks));
 end if;
 -- Reuse the project's verified session, account, expiry and policy checks. Only explicit true grants access.
 status:=field_private.dispatch('status','{}'::jsonb);
 owner_ok:=(status->'admin')='true'::jsonb;
 if (status->'allowed') is distinct from 'true'::jsonb or
    (op not in ('terms','week','heldDates','held') and owner_ok is not true)
    then raise exception 'Access denied' using errcode='42501';end if;
 if op='terms' then
   if payload<>'{}'::jsonb then raise exception 'Invalid request';end if;
   return coalesce((select jsonb_agg(to_jsonb(a)||jsonb_build_object('published',p.pubs) order by a.starts desc)
     from field_private.terms a cross join lateral (
      select coalesce(jsonb_agg(distinct w.batch||'/'||w.sec),'[]'::jsonb) pubs
      from field_private.all_weeks w where w.term=a.term
     ) p where owner_ok or jsonb_array_length(p.pubs)>0),'[]'::jsonb);
 end if;
 if t is null or jsonb_typeof(payload->'term')<>'string' then raise exception 'Invalid term';end if;
 if op='saveTerm' then
   if legacy or t !~ '^20[0-9]{2}-S[1-8]$'
     or payload - array['term','title','starts','ends','choices','expected'] <> '{}'::jsonb
     or jsonb_typeof(opts) is distinct from 'object' or opts='{}'::jsonb
     or (select count(*) from jsonb_object_keys(opts))>20
     or jsonb_typeof(payload->'title') is distinct from 'string' or length(payload->>'title')>70
     or coalesce(payload->>'starts','') !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$'
     or coalesce(payload->>'ends','') !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$'
     then raise exception 'Invalid semester';end if;
   for k,val in select * from jsonb_each(opts) loop
    if k !~ '^[A-Z][A-Z0-9_-]{0,15}$' or jsonb_typeof(val)<>'string' or
       length(btrim(val#>>'{}'))=0 or length(k)+length(val#>>'{}')>67 or (val#>>'{}') ~ '[[:cntrl:]]'
       then raise exception 'Invalid choice';end if;
   end loop;
   select * into meta from field_private.terms a where a.term=t for update;
   if coalesce(meta.revision,0) is distinct from (payload->>'expected')::int then
     raise exception 'Refresh semester' using errcode='40001';end if;
   if exists(select from field_private.term_weeks w where w.term=t and not (opts ? w.sec))
    then raise exception 'Keep published choice codes';end if;
   -- Every semester edit advances the revision. Older cumulative figures are archived,
   -- never reused for a changed teaching period and never block edits of that period.
   v:=coalesce(meta.revision,0)+1;
   if v=1 then
    insert into field_private.terms(term,title,starts,ends,choices) values(t,payload->>'title',
     (payload->>'starts')::date,(payload->>'ends')::date,opts);
   else
    update field_private.terms a set title=payload->>'title',starts=(payload->>'starts')::date,
      ends=(payload->>'ends')::date,choices=opts,revision=v where a.term=t;
   end if;
   return jsonb_build_object('revision',v);
 end if;
 if op in ('publish','saveHeld') then
    select * into meta from field_private.terms a where a.term=t for update;
 else select * into meta from field_private.terms a where a.term=t;end if;
 if meta.term is null or b is null or b !~ '^[ABC][12]$' or s is null or not (meta.choices ? s)
    or jsonb_typeof(payload->'sec')<>'string' then raise exception 'Invalid scope';end if;
 select * into wk from field_private.all_weeks w where w.term=t and w.batch=b and w.sec=s order by w.revision desc limit 1;
 v:=coalesce(wk.revision,0);
 if op='week' then
    if v=0 and owner_ok is not true then raise exception 'Template unavailable';end if;
    return jsonb_build_object('revision',v,'slots',coalesce(wk.slots,'[]'::jsonb),'meta',to_jsonb(meta));
 end if;
 if op='publish' then
   if v is distinct from (payload->>'expected')::int or meta.revision is distinct from (payload->>'termRevision')::int
     then raise exception 'Refresh template' using errcode='40001';end if;
   -- The v2 validator also recognises the original SEA6 codes. Keep general validation
   -- for new subjects by checking names below and normalising only that legacy prefix.
   if jsonb_typeof(slots_in) is distinct from 'array' or jsonb_array_length(slots_in) not between 1 and 100
     or payload - array['term','batch','sec','slots','expected','termRevision'] <> '{}'::jsonb
     then raise exception 'Invalid template';end if;
   for val in select value from jsonb_array_elements(slots_in) loop
     if jsonb_typeof(val->'name') is distinct from 'string' or length(val->>'name')>70
       or length(btrim(val->>'name'))=0 or (val->>'name') ~ '[[:cntrl:]]'
       or exists(select from jsonb_object_keys(meta.choices) q(code)
        where code<>s and substring(upper(btrim(val->>'name')) from '^[A-Z][A-Z0-9_-]*')=code)
       then raise exception 'Invalid subject';end if;
   end loop;
   if not field_private.valid_week((select jsonb_agg(jsonb_set(value,'{name}','"Checked"'::jsonb)) from jsonb_array_elements(slots_in)),s)
      then raise exception 'Invalid sessions';end if;
   insert into field_private.term_weeks(term,batch,sec,revision,slots) values(t,b,s,v+1,slots_in);
   insert into field_private.events(actor,action,revision) values(auth.uid(),'publish',v+1);
   return jsonb_build_object('revision',v+1);
 end if;
 if v=0 or jsonb_typeof(payload->'weekRevision') is distinct from 'number'
     or payload->>'weekRevision' is distinct from v::text
     or (legacy and payload ? 'termRevision')
     or (not legacy and (jsonb_typeof(payload->'termRevision') is distinct from 'number'
        or payload->>'termRevision' is distinct from meta.revision::text)) then
    raise exception 'Update timetable first' using errcode='40001';end if;
 if op='heldDates' then
    if payload - array['term','batch','sec','termRevision','weekRevision'] <> '{}'::jsonb then raise exception 'Invalid scope';end if;
    return coalesce((select jsonb_agg(h.through order by h.through desc) from field_private.held_counts h
      where h.term=t and h.batch=b and h.sec=s and h.term_revision=meta.revision and h.week_revision=v and h.counts<>'{}'::jsonb
        and h.through between meta.starts and least(today_ist,meta.ends)),'[]'::jsonb);
 end if;
 if coalesce(payload->>'through','') !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' then raise exception 'Invalid date';end if;
 cutoff:=(payload->>'through')::date;
 if cutoff not between meta.starts and least(today_ist,meta.ends) then raise exception 'Invalid cutoff';end if;
 select * into snap from field_private.held_counts h where h.term=t and h.batch=b and h.sec=s
   and h.through=cutoff and h.term_revision=meta.revision and h.week_revision=v;
 if op='held' then
    if payload - array['term','batch','sec','termRevision','weekRevision','through'] <> '{}'::jsonb then raise exception 'Invalid request';end if;
    return payload||jsonb_build_object('counts',coalesce(snap.counts,'{}'::jsonb),'revision',coalesce(snap.revision,0),'updated',snap.updated);
 end if;
 if op is distinct from 'saveHeld' or owner_ok is not true then raise exception 'Administrator required' using errcode='42501';end if;
 if payload - array['term','batch','sec','termRevision','weekRevision','through','counts','expected','verified'] <> '{}'::jsonb
   or payload->'verified' is distinct from 'true'::jsonb or jsonb_typeof(counts_in) is distinct from 'object'
   or (counts_in='{}'::jsonb and snap.revision is null) then raise exception 'Check held counts';end if;
 for k,val in select * from jsonb_each(counts_in) loop
   if jsonb_typeof(val)<>'number' or val::text !~ '^(0|[1-9][0-9]{0,2})$'
     or not exists(select from jsonb_array_elements(wk.slots) q(slot) where slot->>'name'=k)
     then raise exception 'Enter course held counts only';end if;
 end loop;
 exp:=coalesce(snap.revision,0);
 if jsonb_typeof(payload->'expected') is distinct from 'number' or exp::text is distinct from (payload->>'expected') then raise exception 'Refresh counts' using errcode='40001';end if;
 insert into field_private.held_counts(term,batch,sec,through,term_revision,week_revision,revision,counts)
   values(t,b,s,cutoff,meta.revision,v,exp+1,counts_in)
   on conflict(term,batch,sec,through,term_revision,week_revision) do update set counts=excluded.counts,revision=excluded.revision,updated=now();
 return jsonb_build_object('revision',exp+1);
end
$$;
revoke all on function field_private.dispatch_rc(text,jsonb) from public,anon,authenticated;
grant execute on function field_private.dispatch_rc(text,jsonb) to authenticated;
create or replace function public.fieldmark(op text,payload jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path='' as $$select field_private.dispatch_rc(op,payload)$$;
revoke all on function public.fieldmark(text,jsonb) from public,anon,authenticated;
grant execute on function public.fieldmark(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
