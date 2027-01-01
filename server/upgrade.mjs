import { readFileSync } from "node:fs";
const body = readFileSync("access.sql", "utf8")
  .split("\nbegin;\n")[1]
  .split("\ncommit;")[0];
if (!body) throw Error("Check v2 migration format");
console.log(`-- v1 to v2. Use only on the original v1 schema after an owner backup.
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
${body}
update field_private.policy set mode=old.mode,trial_days=old.trial_days from field_legacy.policy old;
insert into field_private.accounts(id,admin,paid_until) select id,admin,paid_until from field_legacy.accounts;
commit;`);
