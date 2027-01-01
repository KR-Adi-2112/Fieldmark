# Fieldmark 2.1 RC2 · private release candidate

An independent phone-first attendance tracker for GKVK. This is a development package for owner review. No live configuration was changed for this candidate. Read [the owner guide](OWNER.md) and [the private rollout steps](ROLLOUT.md) before using it. Keep the source, lockfile and backups under your own control. The runtime has no ChatGPT dependency.

## Try it privately

1. Extract this package. From the folder containing this file run `python3 -m http.server 8000 --bind 127.0.0.1 --directory public`.
2. Open http://127.0.0.1:8000/ on the same computer. Use a fresh browser profile for testing. Opening the HTML file directly will not run the modules and offline worker.
3. Choose section, compatible batch and an SEC. Try A → A1 → SEA6 213 Soil Health Clinic. Generate week, review times, then go to Day. This local demo uses no email, server or admin privileges. Production setup is in [DEPLOY.md](DEPLOY.md).
4. The revised tentative weekly pattern applies 1 Oct 2026 through 5 Feb 2027 in India. Outside that range, choose a teaching date or add a one-off for today. Future dates allow planning and cancellation. Try only fictional data for testing.
5. Wait for “Offline app saved” and reload offline. Keep the same device, browser profile and origin. Export a backup before changing domains, installing on another device or clearing storage. Stop the server with Ctrl+C.

### Student guide

- **Day** starts unrecorded. Confirm that the displayed class happened on that date before choosing Present or Absent. There is no GPS check. Confirmation alone never counts. A cancellation is excluded. Use History for corrections, Clear mark for pending, and Day for one-off classes and moves. A move cancels the original and adds an unmarked replacement. To reverse, clear and remove the replacement, then clear the original cancellation.
- **Past** accepts one verified cutoff per entry with held and missed counts for multiple subjects. Use a shared dated snapshot only for the exact timetable. Check the offered held numbers and enter your own missed counts. Completed rows replace earlier opening totals. A known split is optional. Personal data never populates the sharing form.
- **Progress** groups by subject, with separate theory and practical lines. Credits are editable per course. Combined and overall counts include verified past totals. Only verified splits contribute to type-specific totals. Blank history starts at zero counted classes with no percentage.
- **Week** lets you add, change or remove recurring slots. Manage subjects renames a course while retaining the same subject ID, credits and totals. Editing one slot to a different subject reassigns just that slot going forward. Recorded snapshots keep their original details. Past weeks are frozen. Edits start today, or tomorrow if today already has a mark. Check the effective date shown. Use Day for individual dates. Avoid missing end times as those only allow partial overlap checks.
- **Setup** changes target, sessions per credit, semester, profile and backup. Re-generating a template replaces the editable weekly pattern after confirmation. It preserves earlier schedules, marks, one-offs and opening totals. Conflicting exceptions must be resolved in Day first. A downloaded template is a personal copy. Generate again to fetch an updated revision. Other semesters have editable samples in demo and empty local schedules in production. Published semesters appear via Find semesters online. Each semester has its own local data. Use Saved semester to revisit older terms.
- **Backups** are private, plaintext JSON covering all groups in the current local account. Export often. A restore validates the entire file, asks for confirmation and replaces the local copy atomically. Undo last restore swaps the last pre-restore snapshot when available. Local data is per origin and profile, and browsers can evict it. There is no cross-device sync, remote restore or attendance dashboard for admins. Sign-out retains your local records for the next sign-in on that browser. Use a personal, device-locked phone.

### Calculations and source

Each two-hour practical counts **once**, equal to a one-hour theory class. Held = present + absent. Attendance = 100 × present / held, truncated to one decimal for display. Pending, unknown marks and cancellations do not enter held. The default 80% target is a configurable personal estimate. Check official eligibility rules separately.

For present p, held n and target t, the margin is 100p − tn. At or above target, consecutive affordable misses are floor(margin / t). Below target, consecutive classes required are ceil(−margin / (100 − t)). A 100% target cannot be recovered after an absence. Estimates assume future classes occur. The separate nominal plan uses credits × sessions per credit, default 17. Minimum required = ceil(total × target / 100). At 80% the one-, two- and three-credit budgets are respectively 3/17, 6/34 and 10/51 missed sessions. These numbers never set the live percentage.

Source is the supplied *Revised Agri II Year I Sem Time Table 2026-27.pdf*, tentative GKVK timetable pages 1–2. The packaged grid has 18 combinations, each with 9 theory and 11 practical sessions. No source scans, roll numbers or student marks are included. HRT6 211 in the grid conflicts with HRT6 212 in the list. The app shows the grid code and flags the discrepancy. Confirm it before release. NCC and NSS share an entry. Confirm whether non-graded attendance contributes to official eligibility. Batch-only blanks, Students Activities, the counselling meeting, holidays and exam dates are not added as held classes.

### Local data migration

Keep all earlier ZIPs and export from the existing client first. The v2 store remains in place. Split counts, shared references and extra semesters require a compatible client after saving. Close old tabs and installed windows. Demo at the same origin checks the former fieldmark-demo-v1 localStorage key once on first opening an empty IndexedDB. It leaves the original key intact. Later v1 edits do not propagate. Production is separated by Supabase project and user ID. Transfer demo data to a signed-in account only through an explicit local backup restore. Old group suffixes appear under Saved semester in Setup.

V1 schedules had no stable IDs. Conversion preserves dated marks and separates old names rather than guessing merges. Review historic names, manual baselines and any previous duplicates. If opening rows are duplicated or records conflict, keep the raw original and correct a copy only after verifying your records. Never silently add duplicate baselines. If recovery appears, download the original first. Retry or restore a known-good file. Start empty only after preserving the original. Limits include 100 slots per week, 200 baselines, 3,000 marks and 3,000 one-offs per group, 500 schedule revisions and 4 million serialized characters per local database.

IndexedDB serializes writes. Concurrent changes to different marks or settings are merged. Incompatible changes are refused and the latest copy is loaded for review. A restore changes the generation so that old tabs cannot overwrite it. If storage is full, the previous committed copy is retained. Export before freeing space and repeat the failed action.

## Run the tests

Use Node 22+ with npm and Python 3. Tests run on loopback with disposable data. Install the Python dependencies in a virtual environment. Set CHROME to a working Chromium executable if using an existing installation.

~~~sh
npm ci
python -m pip install playwright
python -m playwright install chromium
npm test
npm run mobile
npm run regression
npm run integration
~~~

The browser tests need free local ports 8391, 8000 and 8432. No live API credentials are needed. Integration builds in a temporary folder, intercepts auth and RPC requests, and runs the actual SQL in PGlite with a synthetic auth schema. Email delivery and real token verification remain staging checks. See [verification results](VERIFICATION.md) and [deployment guide](DEPLOY.md).
