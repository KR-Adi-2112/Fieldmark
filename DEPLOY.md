# Owner setup and migration

**For existing staging use [ROLLOUT.md](ROLLOUT.md).** The instructions here cover a new project. Test privately on a separate staging project and origin before using student data. Do not publish the demo folder as a paid service. The production builder replaces the demo service and excludes the bundled weekly grid. The catalog of course names remains public. Authentication and shared templates depend on your own Supabase account. The local tracker and source do not require a ChatGPT account.

## 1. Prepare a Supabase project you control

1. Choose project region, owner recovery settings and spending limits yourself. Check distribution permission for the university timetable and review privacy disclosures. Do not use real students for initial tests.
2. Use **one** migration path below in the Supabase SQL editor as owner. Keep the private schemas outside the Data API exposed schemas. The client calls one public function, fieldmark, as an authenticated user. The privileged implementation lives in field_private. It checks verified email, identity, session membership, ban/deletion status, server time and role. Tables have RLS enabled and no client table grants. Ensure the project has the expected hosted auth schema, including auth.sessions, auth.jwt() and the auth.users fields used by access.sql. Inspect grants and API settings on staging. Never expose a service-role key, private key or database password to the app.
3. Load server/seed.sql once to create 18 initial templates. It inserts revision 1 if missing and leaves later revisions unchanged. The source is public/week.mjs. To regenerate from a reviewed grid use `node server/seed.mjs > server/seed.sql`. Updating existing templates is an explicit admin operation.
4. Run server/semester.sql once after seeding. Read OWNER.md for future terms and shared held snapshots.
5. Enable verified email OTP. Disable guest/anonymous login and unneeded providers. Enable signups for students if appropriate. Configure the sign-in and signup messages to include the numeric `{{ .Token }}` code. Test email delivery, resend cooldown, expiry, rate limits and provider quotas with staging mailboxes. The UI accepts 6–10 digits and does not consume redirect tokens. Configure site URL and allowed origins for the intended deployment. Keep session lifetime and account-recovery controls under the owner’s management.

### Choose one database path

- **Fresh project:** run access.sql once. Default mode is trial for 14 days from signup.
- **Only if the original optional v1 access.sql was installed:** back up the project and verify a restore on staging. Stop old writes during migration. Inspect the schema against tests/v1.sql, a historical test fixture which must never be run on a live service. Run server/upgrade.sql once instead of access.sql. It moves old data to field_legacy, removes old client access and copies policy, owner roles and expiries. Old free-form weeks are retained privately for manual review because v1 lacked year and elective keys. Reapply verified custom changes after seeding. The script assumes the exact original schema, no additional objects in field_private, and no existing field_legacy or field_v1_empty schema. Any deviation calls for an owner-reviewed migration. Regenerate with `node server/upgrade.mjs > server/upgrade.sql` after schema changes.
- An error before commit should roll back the transaction. For rollback after commit, use the verified pre-upgrade database backup together with the previous frontend. Keep newer changes separately. Downgrading the frontend does not convert v2 local records to v1. Always export first.

## 2. Build the production entry

Use a clean checkout and standard Supabase hosted URL. Use a public **publishable** key only. Build fails for missing configuration or a different key format. Source and tests use no live credentials. The matching distribution ZIP carries the staging URL and public publishable key.

~~~sh
npm ci
export SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
export SUPABASE_PUBLISHABLE_KEY="YOUR_PUBLISHABLE_KEY"
npm run build
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
~~~

The placeholders must be replaced. Only dist/ belongs on the production host. Local Python serving does not apply Cloudflare’s _headers. Verify the deployed security headers separately. Review every build before upload. In particular, do not upload the project root, tests, source ZIP, SQL, any backup file or the evidence folder.

## 3. Bootstrap a new installation only

Skip this entire grant on an existing installation. On a new installation, sign in with your own email on the authenticated entry. Use **Account & setup** before onboarding or **Setup** afterwards. Validate the account UUID against your verified email in the Supabase owner console. A single owner-managed role assignment is needed. Replace the placeholders and confirm exactly one intended account is affected.

~~~sql
insert into field_private.accounts(id,admin)
select id,true from auth.users
where id='OWNER_UUID'::uuid and email='OWNER_EMAIL' and email_confirmed_at is not null
on conflict(id) do update set admin=true,revision=field_private.accounts.revision+1;
~~~

Tap Check access and open Administration. Remove admin rights only from the owner console with a targeted update of admin=false, incrementing revision. The mobile UI cannot give itself admin privileges. Keep an independent owner recovery path.

- **Usage** reports counts of verified accounts, active premium grants, template combinations and distinct accounts verified online today and within seven UTC calendar days. The activity field stores one latest UTC date per account, including admins and denied access checks. It does not measure attendance, app opens offline, or study activity.
- **Access policy** changes need no rebuild. Free allows all verified users. Trial admits an active trial measured from account creation or an unexpired premium grant. Premium only requires an unexpired grant. Administrators are exempt. Changing trial length recalculates eligibility from original signup dates. No payment processing exists.
- **Member access** uses the exact account UUID students can copy from Setup. Never request a student’s verification code. Lookup shows the grant only. Choose the last included day in India. The expiry is the next India midnight. Confirm the member and date before saving. Revoke clears the premium grant. A valid trial or free mode still applies. Competing changes require a fresh lookup.
- **Templates** are versioned by academic term, batch and SEC. Load a server copy, edit or add classes, review the list and publish. Apply edits before publishing. A change affects only the selected combination. Apply shared changes to every intended combination. Publication requires nonempty, valid, non-overlapping sessions. The owner must also review subject coverage and the correct source. Every revision is kept. To roll back, review the prior row and republish the desired content as a new revision. Students must explicitly generate again to adopt changes. Their own weekly edits, attendance and backups never feed into admin templates.
- Only account UUID, role, expiry, revision and latest UTC usage date are stored in the app’s account table. A private change log records policy, premium grant, revocation and timetable publication operations. Semester and held-count changes retain revision numbers. Held snapshots keep course-level class counts, scope, date and update time. They have no per-student rows. Auth and hosting providers keep their normal service data and logs. Define retention and deletion procedures with the owner. Never add attendance to templates, analytics, request logs or support tickets.

## 4. Access boundary and offline operation

The server checks every template and administrator request. Every eligible student can request any supported combination. Batch choice is not proof of enrollment. The server returns no list of student marks or personal timetables. Access checks run on entry, foreground, reconnect, manual request and periodically while visible. The SDK retains the session locally. Stale writes to shared templates and grants are checked against revisions.

A verified account can edit its own local records offline for up to **72 hours**, capped by known trial or premium expiry. This is a configurable product choice in server/client.mjs, not an official university rule. After grace expires, the app allows reading, export and recovery while a local session is available. Reconnect and sign in if the session is missing. Local sign-out without connectivity cannot revoke the remote session until the provider handles it. Previously downloaded assets, local storage and a user-controlled device clock are outside server enforcement. Do not market client-side locks as tamper-proof. Premium protection applies to server resources. Device owners with direct access to browser storage can read local data. Use separate device profiles on shared equipment.

## 5. Hosting and release gates

Only after explicit authorization, use your own Cloudflare Pages project with the checked-out source directory as root. Build with `npm ci && npm run build`, both build variables above, and dist as the output. A reviewed direct upload of dist is another option. Use a dedicated HTTPS origin. No Pages Functions or secret keys are required. Separate demo, staging and production origins. The worker caches the specific shell only. Auth and RPC responses are excluded. The production cache changes on every build. For demo source edits update the version in public/sw.js. Close all old tabs to activate a waiting worker.

Before making any release decision, run live staging email and token refresh tests, owner role provisioning, anon and student denials through PostgREST, remote sign-out, paid expiry, trial changes, stale policy changes, use by two devices, CSP and header checks, recovery from failed upgrades and manual template reconciliation. Test an iPhone in Safari and Add to Home Screen plus Android Chrome. Open online once, force close, start in airplane mode, log, correct, back up and restore through Files, reopen after midnight and test upgrades. Check text enlargement, touch controls and screen reader navigation. Validate permission for distribution and clear the timetable ambiguities. No accounts, DNS changes, uploads, live purchases or launch are part of this package.

Reference links for setup include [Supabase email OTP](https://supabase.com/docs/guides/auth/auth-email-passwordless), [session lifecycle](https://supabase.com/docs/guides/auth/sessions), [publishable keys](https://supabase.com/docs/guides/getting-started/api-keys), [RLS and privileged functions](https://supabase.com/docs/guides/database/postgres/row-level-security) and [Cloudflare Pages builds](https://developers.cloudflare.com/pages/configuration/build-configuration/) and [static response headers](https://developers.cloudflare.com/pages/configuration/headers/).
