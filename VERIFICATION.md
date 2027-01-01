# Fieldmark 2.1 RC2 • verification record

**Local candidate verified, private staging and release pending.** Development used a separate copy of the prior staging source. No live RPCs, Access changes, public deployment, email delivery, payments, administrator grants or actual student records were used. The reference timetable grid and old seed stayed unchanged.

## Focused release audit

- Reproduced a duplicate when a custom course was removed, recreated and marked on an earlier day covered by an opening total. The student client now looks up IDs in archived weeks and matches names with normalized spacing and case. Conflicting aliases fail for review. Added tests for rename, re-download, one-off identity, stale import metadata and backup conflicts.
- Semester metadata changes previously allowed counts from an earlier start date to remain visible, and an obsolete snapshot could prevent date correction. New semester snapshots now require both current semester and weekly revisions as well as the exact combination and date. Editing a semester archives prior snapshots. The revised RPC rejects stale scopes and mismatched elective codes including alternate separators. Semester 3 keeps its original fixed metadata and request format.
- Made the incremental migration replayable on matching schemas. Tested a replay with revisions already saved, permissions and retained data, API rollback to the original v2 interface, and reapplication. The designated administrator count stayed unchanged. The rollback does not remove any tables.
- Staging checks were read-only. The active Supabase project URL and public key match the built client. PostgreSQL 17 reported a single admin, no semester extension yet, no direct authenticated template reads, and 18 weekly templates at revision 1. The original validator, dispatcher and public wrapper bodies matched v2 after stripping whitespace. The SQL fixture and live aggregate of template content matched. An anonymous request to the stable preview root redirected to Cloudflare Access. No private data, session tokens, email addresses or credentials are recorded here. These checks do not verify the admin mailbox identity, hosted RC2 behavior or unique preview protection.

## Evidence

- Node 24.24, Playwright 1.62, headless Chromium 131 and PGlite 0.6.4. A real JavaScript app and Supabase browser SDK ran against simulated sessions, loopback hosting and the SQL in this package. Only fictional data was entered. SQL tests cover a fresh v2 base and the v1 upgrade path plus the incremental semester migration.
- `npm test` passed. 132,600 attendance arithmetic cases, 72,000 plan boundaries, 18 existing combinations and 360 placements against the retained independent timetable fixture. No new reading of an ambiguous timetable or tally was used. Opening rows were checked for explicit zero versus blank, held and missed bounds, zero denominator, combined and optional exact breakdowns, bad reference metadata, cutoff conflicts in both directions, stale edits, old undated totals, and term date changes. The 15-held, 3-missed example gives 12/15 or 80%. One two-hour practical counts once.
- The database tests passed for anonymous, mismatched-session, unverified, expired and non-admin requests, private table denial, stale publications, fake private fields, invalid course names and invalid held values. They checked that no snapshot existed initially, an exact match returned the approved fields, other dates or choices did not reuse it, corrections replaced it, withdrawal removed it and new weekly versions hid previous snapshots. Also exercised 18 combinations in a synthetic second semester with conflicting edits, overlap rejection and role checks.
- `python mobile.py` and `python tests/audit_mobile.py` passed. Offline reload, manual logging, correction, replacement, backup restore, undo, corrupt storage, quota failure, old sessions, India midnight, conflicting and disjoint tabs, and small-screen controls were exercised. The Add class controls were at least 44 CSS px high with at least a 10 px gap in each tested arrangement at widths 320, 360, 390 and 430. The default paired layout uses a 12 px grid gap. The narrowest layout stacks inputs.
- `python tests/online.py` was exercised during development using a temporary build. The final run used `FIELD_DIST_ZIP` to extract the exact 8-file archive and open its root page with external requests intercepted. An invalid loopback proxy and disabled external host resolution guarded the test. Passed login, approval and revocation, private one-off logging, timetable revision adoption, held-only sharing, missing personal response, live percentage preview, reference persistence, correction and withdrawal. Passed future semester creation, editing, A1 to C2 copying with different electives, independent history, two-semester export and restore, offline reload, grace expiry, sign-out and account separation. No personal attendance appeared in observed RPC payloads.
- The dist build uses the same public URL, publishable key and headers as the previous staging build. Its service worker cache ID changed. The dist SHA-256 is `b254009c202768548f42627303fdc7372de9fa382fde3f351394dd76284051f4`. It contains no secrets, tests or migration files.
- Screenshots in evidence/ show fictional test values. The two demo screenshots cover phone spacing and manual entry. The four signed-in screens come from the exact candidate with intercepted networking.

## Reproduce

From this directory, follow README.md for the runtime dependencies. Set CHROME only if using a custom Chromium binary. Keep the source and built ZIP together for the last command.

~~~sh
npm test
python3 mobile.py
python3 tests/audit_mobile.py
python3 tests/online.py
FIELD_DIST_ZIP="../Fieldmark-2.1-RC2-dist.zip" python3 tests/online.py
~~~

## Release checks still open

No hosted migration, live session renewal, OTP delivery, actual Cloudflare Access redirects, private deployment, native Safari installation, physical-device keyboard, storage eviction or VoiceOver checks were performed. Test them before public release. Confirm the KR mailbox belongs to the one administrator before rollout. Verify that the private schema is unexposed and check provider settings and the exact preview URL after any deployment. Future timetable completeness, elective names and 26 December figures require owner verification. Every eligible signed-in user may select an offered combination. Selection is self-reported. The shared numbers are unofficial and never constitute attendance records. Local copies cannot be remotely revoked or restored by the administrator. Keep a private export before upgrades. See ROLLOUT.md and OWNER.md.
