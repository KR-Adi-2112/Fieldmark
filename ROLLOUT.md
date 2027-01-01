# Fieldmark 2.1 RC2 • private rollout

This is a local candidate. Only read-only staging checks were run. No live SQL changes, account edits, uploads to hosting, Access changes or payments were performed. The existing staging hostname is `staging.fieldmark-uasb.pages.dev`. Keep the production placeholder and its branch unchanged. Do not deploy until the owner authorizes the private staging step.

## Before changes

1. Save the existing deployment ID and its ZIP, database backup, and definitions and grants of `public.fieldmark(text,jsonb)` and `field_private.dispatch(text,jsonb)`. Verify the rollback path. Export all browser histories via **Setup → Export JSON**. A database backup cannot recover personal attendance.
2. Check the target project's URL matches the `connect-src` host in the dist ZIP's `_headers`. That package reuses the previous staging build's public client settings. It contains no service key. Compare the installed v2 schema against `access.sql`, particularly session checks, v2 dispatch, valid_week and the public wrapper. The migration keeps v2 dispatch intact and replaces only the public wrapper with a dispatcher for the new operations. Reconcile any custom checks first. Verify `field_private` is outside the exposed schemas. Test a disposable clone first where available.
3. Confirm the current owner is the designated owner account. Do not change roles or grant the alternate student account admin. Confirm Cloudflare Pages project `fieldmark-uasb` still has a production branch other than `staging` and protects all preview hostnames including deployment-specific URLs with Access.

## Database first

On the existing v2 project run **only** `server/semester.sql` from the source ZIP once, as the database owner in the Supabase SQL editor. Its SHA-256 is `8334d77dd2ffdc9fcbfb6591795c2d616ae235e1c0f0f927051891d024d3ac19`. This is one transaction and expects v2, including the original seed. It adds term metadata, future weekly revisions, a combined owner-side view and held snapshots. It adds no class counts. It keeps existing templates, access policy, owner flags, grants and histories intact. Do not rerun access.sql, seed.sql, upgrade.sql or the bootstrap grant on existing staging.

A second run of the same RC2 migration on its matching schema preserves all revisions and restores the expected RPC grants. A previous draft RC1 installation requires separate reconciliation. The staging preflight found v2 with no semester tables. Do not apply the older RC1 script first.

Run **server/verify-preview.sql** after the update. Require one administrator, protected tables and view, no direct client table grants, an invoker public function and the active RC2 wrapper. A short read-only cross-check follows.

~~~sql
select count(*) as terms from field_private.terms;
select count(*) as combinations from
  (select distinct term,batch,sec from field_private.all_weeks) w;
select count(*) as snapshots from field_private.held_counts;
select has_function_privilege('anon','public.fieldmark(text,jsonb)','EXECUTE') as anon_rpc,
       has_function_privilege('authenticated','public.fieldmark(text,jsonb)','EXECUTE') as user_rpc,
       has_table_privilege('authenticated','field_private.held_counts','SELECT') as direct_read;
~~~

Expect 1 term, 18 combinations on baseline staging, 0 snapshots, then false / true / false. Check the previous client can still sign in and download a week. For a fresh isolated project use access.sql, server/seed.sql and server/semester.sql in that order, and build with that project's own public settings. See DEPLOY.md.

## Preview branch only

After authorization, unzip `Fieldmark-2.1-RC2-dist.zip` into an empty directory. Confirm `index.html`, `sw.js` and `_headers` are at the root. In Cloudflare Pages choose the existing project, **Preview**, branch **staging**, and upload only the dist files. With an already authorized Wrangler installation the equivalent is below. Verify the project and branch before invoking it.

~~~sh
wrangler pages deploy ./dist --project-name fieldmark-uasb --branch staging
~~~

Keep the existing Access policy. Check signed-out requests are gated on both staging and the unique preview URL. Check production still shows the neutral placeholder. Do not promote the preview. Use the stable staging URL for existing local data. A different hostname has different browser storage.

Close every previous tab and installed window, reopen online and check **Past** appears. Confirm real OTP, account roles, unauthenticated denials, session renewal, server-side student denials, CSP, SW update, backup round trip, offline reopen and expiry, and iPhone Safari/Home Screen behavior. A permitted test student must be able to pass the separate Access gate without receiving an admin role. Use fictional shared data only on an isolated database. Keep the actual 26 December snapshot unpublished until the owner confirms the numbers.

## If a check fails

Stop and retain the prior preview and SQL backup. Failed SQL before commit rolls back. A committed migration is backward compatible with v2 calls. Prefer keeping it intact while correcting the preview. Restore the prior **preview** assets on the staging branch if necessary. Never use a production rollback for a preview issue. A browser that has already saved new semester, reference or split fields may enter recovery on an older build. Keep the newer JSON export and return to the compatible client. Do not clear storage or restore an old backup over newer history. If the wrapper itself must be reverted and the original v2 definitions match this project, run **server/rollback-preview.sql** as owner. It reinstates the v2 invoker wrapper and disables client access to the RC2 dispatcher. It keeps all new data. Recheck the old client, status, week, and ordinary student denial, then run the read-only checks again. Expect rc2_active and authenticated execution on dispatch_rc both false. Reapply the reviewed semester.sql to resume RC2. Do not use this script for a customized deployment. Avoid dropping data. A public release requires a separate decision after live checks.
