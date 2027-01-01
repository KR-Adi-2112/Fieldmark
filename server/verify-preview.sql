-- Read-only. Run after server/semester.sql as database owner. Baseline expected values below.
-- 1 admin, 1 term, 18 combinations, 0 snapshots. No account identifiers returned.
select (select count(*) from field_private.accounts where admin) as admin_accounts,
       (select count(*) from field_private.terms) as terms,
       (select count(distinct (term,batch,sec)) from field_private.all_weeks) as combinations,
       (select count(*) from field_private.held_counts) as snapshots;
-- 3 tables with RLS, 1 invoker view. Every direct client privilege below must be false.
select c.relname, case when c.relkind='v' then 'security_invoker=true'=any(c.reloptions) else c.relrowsecurity end as protected,
  has_table_privilege('anon',c.oid,'select,insert,update,delete') as anon_direct,
  has_table_privilege('authenticated',c.oid,'select,insert,update,delete') as signed_in_direct
from pg_class c where c.relnamespace='field_private'::regnamespace
  and c.relname in ('terms','term_weeks','held_counts','all_weeks') order by c.relname;
-- Anonymous execution false throughout. Only the two private dispatchers use definer privileges.
-- Authenticated execution allowed for the wrapper and dispatchers, never for the private validator.
select p.oid::regprocedure as signature, p.prosecdef as definer,p.proconfig,
  has_function_privilege('anon',p.oid,'execute') as anon_exec,
  has_function_privilege('authenticated',p.oid,'execute') as signed_in_exec
from pg_proc p where p.oid in ('public.fieldmark(text,jsonb)'::regprocedure,
  'field_private.dispatch(text,jsonb)'::regprocedure,'field_private.dispatch_rc(text,jsonb)'::regprocedure,
  'field_private.valid_week(jsonb,text)'::regprocedure);
-- True for RC2 and false for v2. Do not use the status RPC to test a read-only SQL session.
select position('field_private.dispatch_rc(' in prosrc)>0 as rc2_active
  from pg_proc where oid='public.fieldmark(text,jsonb)'::regprocedure;
