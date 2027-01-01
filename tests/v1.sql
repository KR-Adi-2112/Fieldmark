-- TEST FIXTURE ONLY. Do not run on a hosted database.
begin;
create schema field_private;
revoke all on schema field_private from public,anon,authenticated;
create table field_private.policy (
 singleton boolean primary key default true check(singleton),
 mode text not null check(mode in ('free','trial','premium')),
 trial_days integer not null check(trial_days between 0 and 365));
insert into field_private.policy(mode,trial_days) values('trial',14);
create table field_private.accounts (
 id uuid primary key references auth.users on delete cascade,
 admin boolean not null default false,
 paid_until timestamptz);
create table public.weeks (
 semester smallint check(semester between 1 and 8),
 batch text check(length(batch) between 1 and 32),
 slots jsonb not null check(jsonb_typeof(slots)='array'),
 primary key(semester,batch));
alter table public.weeks enable row level security;
revoke all on public.weeks from public,anon,authenticated;
grant select,insert,update,delete on public.weeks to authenticated;

create function public.field_access() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('admin',coalesce(a.admin,false),'mode',p.mode,
 'allowed',coalesce(a.admin,false) or p.mode='free' or coalesce(a.paid_until>now(),false)
 or (p.mode='trial' and u.created_at+make_interval(days=>p.trial_days)>now()),
 'expires',case when p.mode='free' or a.admin then null when p.mode='trial'
 then greatest(a.paid_until,u.created_at+make_interval(days=>p.trial_days)) else a.paid_until end)
 from auth.users u cross join field_private.policy p
 left join field_private.accounts a on a.id=u.id where u.id=auth.uid()
$$;
revoke all on function public.field_access() from public,anon;
grant execute on function public.field_access() to authenticated;
create policy read_week on public.weeks for select to authenticated
 using ((public.field_access()->>'allowed')::boolean);
create policy manage_week on public.weeks for all to authenticated
 using ((public.field_access()->>'admin')::boolean)
 with check ((public.field_access()->>'admin')::boolean);
commit;
