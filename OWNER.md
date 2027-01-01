# Fieldmark • owner guide
## Operating the app from a phone

This guide applies after the 2.1 update. The designated owner account stays administrator. Use the alternate account to see the student experience. No role changes are needed. Keep the source, built ZIP, this guide, and your Cloudflare, Supabase, email-provider and recovery access under your own control. You can run next semester from the app without ChatGPT or a code update. Hosting, email, your own provider accounts and internet access for publishing still matter.

### Share verified classes held through 26 December

1. Sign in as the owner. Open **Setup → Administration → Semester timetables**. Before onboarding, use **Account & setup**. Administration needs an internet connection.
2. Choose semester, batch and elective. If your records cover A1 with Soil Health Clinic, check **2026–27 Semester 3 / A1 / SEA6213**. Use **Load server template**. Check the displayed combination and course names.
3. Open **Share classes held**. Choose **26 December 2026** and **Open held counts**. Nothing has been preloaded. Enter only the number of classes you know took place for each course, up to and including that date. Leave uncertain subjects blank. Zero means you verified that none took place. A two-hour practical counts once. Skip cancellations. Do not enter your present or absent counts, names, or daily guesses.
4. Tap **Publish held counts** and verify the date and scope. Each published date is unofficial. Reopen the same date to correct it. Saving replaces the entire snapshot. **Withdraw this snapshot** removes it from the available dates. Students retain any private copies they already saved.
5. Editing a semester archives its snapshots. Publishing a new weekly revision hides the earlier snapshots for that combination. Recheck the subjects and publish fresh counts for that revision if appropriate. Never copy the counts to another date or group without independently verifying them.

### What students do

- Open **Past**, choose a cutoff, and enter **Held** and **I missed** per course. Alternatively use **Get shared classes held → Check available dates** and confirm an exact dated snapshot. Review the held fields and enter your own missed figures, including an explicit zero. You may edit the held number or use **Skip this subject**. Use **Clear draft & change date** for manual entry on another date.
- Use **Split by type if known** only with a complete breakdown. Enter the theory component of the combined total. The remainder becomes practical. Leaving this off keeps all opening counts combined.
- Check the live preview and **Save past attendance**. The selected rows replace older totals for the same subjects. No daily sessions are created. **Edit saved** corrects a row. **Clear saved** removes that subject’s opening counts and keeps daily marks and credits.
- A confirmed daily mark at or before the cutoff for the same subject blocks the save. Use verified totals from before the first logged day, or correct an erroneous daily log in History. Do not discard good history just to make a snapshot fit. Older totals lacking a cutoff need **Edit saved** and a verified date before adding new marks.
- Only present and absent count. Progress shows attended / held and leaves the percentage blank when none were held. The 80% target and planning estimates are personal settings. Attendance and backups stay in your browser. Export a private JSON copy via **Setup** before changing phones, clearing storage, or updating Fieldmark.

### Build next semester

1. In **Administration**, tap **New semester**. Choose semester 1–8. Enter a distinctive label, first and last day, and one elective per line using `CODE | Title`. Use `NONE | No elective` for a common timetable. Uppercase codes can include digits, underscores and hyphens. Save. The permanent ID uses the start year and semester number. Use **Edit semester details** for corrections. Keep published elective codes stable. After an edit, students need to download the updated term before using shared counts.
2. Pick the new semester, section/batch and elective. **Load server template** starts an empty draft for a new combination. Enter the code and course name together, for example `ABC401 · Field methods`. Use the identical spelling on every occurrence. Choose day, start, end and type, then **Add session**. Use **Fill selected elective** for elective periods. Add common lectures as well as that batch’s practicals. Review against the timetable. Overlap checks cannot check completeness or official accuracy.
3. Finish any edits, then **Publish template revision**. A draft is temporary until you publish. Students see only published combinations. To correct one, reload it, edit the sessions, and publish a new revision. If another administrator changed it, reload before editing.
4. Use **Copy draft to another combination** within this semester to save typing. This replaces the draft on screen. It substitutes only the exact elective label. Review every day, adjust practicals and other differences, and publish separately for each intended batch and elective. Work through the missing combinations list. Batches supported are A1, A2, B1, B2, C1 and C2. With three electives this gives 18 combinations.
5. Students can choose **Choose another published semester** at first setup or **Setup → Find semesters online → Use this timetable**. A new published semester has its own local history. Use **Saved semester** to switch back offline. Updating the same term preserves past logs but replaces future weekly edits after confirmation. Keep a backup and review it first. A manually created local week stays separate from a newly published semester.

### Access and recovery

**Usage** counts accounts and templates. **Refresh usage** updates the figures. **Member access** accepts the student account code from Setup. Choose the last included Indian calendar day or revoke a grant. Free and trial access may still apply. Never request login codes. Roles are controlled separately by the database owner. There is no payment processing.

For missing admin tools, check you used the designated owner account, connect and tap **Check access**. Cloudflare Access controls entry to private staging separately from the in-app role. Losing a ChatGPT subscription has no effect on the PWA. Losing the browser’s storage can lose attendance. Keep personal backups privately in Files.
