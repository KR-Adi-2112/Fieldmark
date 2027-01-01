-- ONLY after the RC2 migration on the unchanged Fieldmark v2 installation.
-- No tables, roles, accounts, policy or revisions removed. Prefer a preview-only frontend rollback.
begin;
do $guard$
begin
 if not exists(select from pg_proc where oid='public.fieldmark(text,jsonb)'::regprocedure
    and regexp_replace(prosrc,'[[:space:]]+','','g')='selectfield_private.dispatch_rc(op,payload)')
    then raise exception 'Expected the RC2 wrapper. Review before reverting.';end if;
end
$guard$;
create or replace function public.fieldmark(op text,payload jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path='' as $$select field_private.dispatch(op,payload)$$;
revoke all on function public.fieldmark(text,jsonb) from public,anon,authenticated;
grant execute on function public.fieldmark(text,jsonb) to authenticated;
revoke all on function field_private.dispatch_rc(text,jsonb) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
