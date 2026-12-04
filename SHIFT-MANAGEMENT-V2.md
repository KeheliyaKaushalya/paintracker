# Shift Management V2 — installation and verification

This is a replacement-files upgrade for the PainTracker authentication V3 baseline, including the default Supabase email patch, acknowledgment warning and the Team/deleted-accounts upgrades through migration 022. It was assembled from the supplied source ZIPs and those subsequent patches, not a fresh checkout of GitHub. Compare any files you edited independently before overwriting them. Do not extract the older authentication bundles over this upgrade.

## Features

- Roster, My shifts, and administrator Shift templates tabs; responsive desktop sidebar and mobile cards; existing application theme tokens for light/dark mode.
- Current-duty summary (including overnight shifts), coverage summary, Monday-start weekly and monthly calendars, day view, date navigation and personal filter.
- Searchable multi-selection of approved/activated staff, optional external names, notes, separate registered staff IDs, case-insensitive duplicate external-name rejection and no fixed assignment headcount limit.
- Server-side overlap checks across adjacent dates. Intentional overlapping assignments require an explicit acknowledgement. Matching external names are a heuristic, not a verified identity.
- Unlimited template creation subject to normal database limits. Editing a used template creates a new version and archives the old one. Existing scheduled assignments (including future ones) retain their original times until deliberately revised/reassigned. Archived templates with recorded assignments remain visible; no new assignment can use an archived template. Equal start/end represents a 24-hour shift.
- Account-specific, device-specific reminder preferences: 24h, 12h, 2h, 1h, 30m, 15m before start, start and end. In-app toast or native Android reminders, sound/vibration channels, optional exact alarms and tap-to-roster while authenticated.
- Existing Patients/Rounds shift strip shows multiple assignees and links to the roster. The rest of the clinical interface is untouched.

## Database design and preservation

Migration `023_shift_roster_v2.sql` creates `shift_assignment_members`. Each existing shift-assignment row remains the parent (same ID, date, template, note, assigned_by and updated_at). Existing nonempty single assignees become one membership record; existing unassigned rows have no members. The old assignee columns remain as compatibility summaries, updated to the first selected registered staff member or external name when a roster is saved. The new membership records are authoritative. Existing profiles, Auth identities, patients, rounds and audits are not recreated.

The write RPC is `save_shift_roster`. It locks roster/account changes, validates active sessions and staff eligibility, checks the expected parent timestamp, detects conflicts, and updates the parent and memberships in one transaction. New registered members must be approved and activated; old inactive members can be retained for history or removed. The read RPC returns an atomic JSON snapshot for bounded calendar date ranges under the existing session-aware RLS. Membership and parent changes use the existing audit trigger. Only admins can create, revise or archive templates. For continuity, all approved and activated users retain the original permission to edit rosters. This is a deliberate decision because no new role restriction was specified. Assignment counts are not staffing adequacy or attendance verification; inactive existing staff are flagged for review.

Important: once migration 023 is installed, the old single-assignee frontend cannot save shifts. Its direct writes are intentionally blocked to prevent corrupting the multi-staff roster. Coordinate the migration and frontend update, including Android APKs, on staging before a production rollout. Do not drop the new table to roll back without a reviewed data-preserving migration. Use a backup and forward fix instead.

Shift times retain the existing hospital-local device-time convention; all roster devices should use the hospital's time zone (Asia/Colombo). This is not an independently configured multi-time-zone scheduling system. Assignment changes require connectivity; the clinical offline round outbox is unchanged.

## 1. Prepare your branch and apply the ZIP (Windows PowerShell)

```powershell
cd D:\Projects\PainTracker
git status -sb
git switch main
git pull --ff-only origin main
git switch -c feature/shift-management-v2
```

If that feature branch already exists, switch to it rather than creating it again. If you have uncommitted work, commit or stash it before switching. Make sure the branch includes the authentication V3 and migrations 020–022.

```powershell
Expand-Archive -LiteralPath "$HOME\Downloads\PainTracker-Shift-Management-V2.zip" -DestinationPath . -Force
git status --short
git diff --stat
```

The ZIP contains only changed files, documentation, and a new Android notification sound resource. It does not contain `.env` files, database exports, `supabase/.temp`, node_modules or a native Android project. It does not overwrite your package manifest/lockfile, existing Android manifest, email templates or Edge Functions.

## 2. Upgrade the staging database

Back up the database and confirm the linked project is the intended test project. Use synthetic data; do not test this candidate on an active clinical deployment.

```powershell
Get-Content .\supabase\.temp\project-ref
npx supabase migration list --linked
npx supabase db push --linked --dry-run
```

Only `023_shift_roster_v2.sql` should be pending if 001–022 are already synchronized. If older migrations appear, inspect the migration history first; do not blindly mark them applied or rerun existing SQL. If the dry run matches expectations:

```powershell
npx supabase db push --linked
npx supabase migration list --linked
```

Read-only migration checks in SQL Editor (immediately after migration and before editing rosters):

```sql
select count(*) as existing_parent_assignments from public.shift_assignments;
select count(*) as backfilled_members from public.shift_assignment_members;
select count(*) as expected_backfill
from public.shift_assignments
where assignee_id is not null or nullif(trim(assignee_name),'') is not null;
```

The last two counts should match immediately after migration. Compare the parent count against your pre-migration backup/count. After users begin multi-staff edits, membership counts can exceed the number of parents. Do not run the SQL migration manually if `db push` already succeeded.

## 3. Run the web application and tests

```powershell
npm ci
node scripts/shift-roster-smoke.cjs
node scripts/auth-policy-smoke.cjs
npm run typecheck
npm run dev
```

The shift smoke test requires Node 22.13+ (your previously reported Node 26 is sufficient); it is independent of Vitest and browser dependencies. Browser users can choose **In-app notifications only**. Device notifications are disabled in the browser, rather than claiming background delivery is available.

In a separate PowerShell window:

```powershell
npm test
npx playwright install
npx playwright test -g "shift roster|shift reminders|custom overnight shift"
npm run test:e2e
npm run build
```

The existing E2E mock is updated to simulate the roster RPCs and templates. Three additional Playwright cases run on both configured browser profiles. The existing no-horizontal-overflow case now includes `/shifts`. The SQL test `supabase/tests/rls_test.sql` was updated to match the new write API. Run that test and `account_security_test.sql` on a disposable Supabase database, using a PostgreSQL client or SQL Editor with the full transaction/rollback intact. Do not run synthetic fixtures against real clinical data. A local Supabase environment requires Docker; applying a migration to an already-linked hosted staging project does not require Docker.

## 4. Enable native Android device reminders

No Google, Brevo, custom SMTP or Firebase/FCM service is required for local scheduled notifications. Install the official Capacitor 8 plugin in the actual repository (this updates your existing package.json and package-lock.json together). Version 8.3 or later within major version 8 supports the exact/inexact scheduling option used by the adapter.

```powershell
cd D:\Projects\PainTracker
npm install "@capacitor/local-notifications@^8.3.0"
npm run typecheck
npm run build:apk
npx cap sync android
```

The ZIP provides `android/app/src/main/res/raw/paintracker_shift.wav`, a short original notification sound. It does not replace any other native code.

Optional exact timing on Android 12+: add the following permission as a direct child of the existing `<manifest>` element, outside `<application>`, in `android/app/src/main/AndroidManifest.xml` (do not duplicate an existing declaration):

```xml
<uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />
```

The app checks whether exact alarms are permitted. A user can choose to open the exact-alarm settings from the Reminders dialog. Without exact-alarm permission, the adapter requests inexact scheduling rather than requiring permission; delivery may be delayed. Do not use `USE_EXACT_ALARM` unless your distribution policy and eligibility justify it. Android 13+ also requires runtime notification permission, requested when saving device reminder preferences. The operating system controls final sound, vibration and notification visibility. See https://capacitorjs.com/docs/v8/apis/local-notifications.

```powershell
cd android
.\gradlew assembleDebug
explorer .\app\build\outputs\apk\debug
```

Install the updated APK, sign in to a test account, assign that account to a test shift, open Shifts → Reminders, enable Device notifications and select desired timings. Confirm a future reminder is reported scheduled. Test with the app in the background and normally closed. For a quick test create a template starting several minutes in the future and select 'When the shift starts'; allow enough time for inexact delivery. Verify on your actual Android version. If exact timing is needed, enable the optional permission and test again. The phone must use the hospital time zone.

## Reminder boundaries and security

- Native scheduling operates after a successful roster sync; it schedules the next 14 days and at most 256 upcoming notifications on the device, not a fixed staff limit. Open/synchronize regularly to extend the horizon. The application recalculates pending notifications on successful updates, preference changes and foreground refresh, and deduplicates scheduled IDs.
- No push infrastructure was added. New assignments, cancellations, account suspension and revocation cannot reach a closed/offline app instantly. Already scheduled reminders can be stale until the next sync; never rely on them as the sole clinical coverage mechanism.
- The notification text contains no patient names, patient identifiers, staff names, or shift notes. Reminders are opt-in. They can survive routine idle/absolute session expiry (so ordinary authentication timeout does not defeat background reminders), but do not restore the user's session or unlock clinical data. Explicit logout, detected suspension/revocation, switching accounts and turning off reminders attempt to cancel pending shift alarms. Native cancellation still needs testing. On shared devices, turn reminders off before handing the device over.
- Force-stop, device reboot, OS scheduling policy, exact-alarm settings, battery optimization, permission denial and Android Private Space can affect delivery. Do not assume exact timing or reboot survival. No native iOS or browser/PWA closed-app reminders are claimed in this implementation.
- Reminders are stored per account on the device and not synced to other devices. External staff are roster-only entries and receive no reminders.

## 5. Acceptance checklist

- Existing assignment IDs, notes and assignees migrate correctly; no patient/account records are lost.
- Multiple registered staff and multiple external names save, refresh and appear on both board indicators and personal rosters. Remove one member without losing others; clear a shift intentionally.
- Duplicate selections and duplicate names are rejected. Concurrent stale edits cannot overwrite someone else's changes. An adjacent overnight overlap warns and cannot be saved unless explicitly acknowledged.
- Pending, suspended, recovery-only and logged-out sessions cannot read/write protected rosters. Only admins manage templates. Deleted historical profile IDs still render correctly, and newly assigned staff are eligible.
- Template revision does not alter prior assignments; archive/restore and new custom templates work. Check Day, Week and Month navigation, dark mode, small Android and iPhone viewport widths.
- Reminder preferences save. Native permission grant/denial, background delivery, sound/vibration, tap behavior, cancellation after roster sync, logout, session expiry, user switch and detected suspension are tested on a physical Android device. Confirm no patient/staff details appear on the lock screen.
- Run the complete clinical and authentication regression suite, build and database security tests before merging or deploying to staff.

## 6. Commit once verified

```powershell
git status -sb
git diff --stat
git add src e2e scripts supabase/migrations/023_shift_roster_v2.sql supabase/tests/rls_test.sql SHIFT-MANAGEMENT-V2.md
# If the Android plugin and resource/manifest changes are installed:
git add package.json package-lock.json android/app/src/main/res/raw/paintracker_shift.wav
# Stage your existing Android manifest and any intended Capacitor-generated changes individually if needed.
git diff --cached --stat
git commit -m "Implement multi-staff shift roster and configurable reminders"
git push -u origin HEAD
```

Do not stage `supabase/.temp`, `.env.local`, real patient data or database dumps. No email service changes or invite-user redeployment are needed.

## Verification performed in the implementation environment

- Actual roster/reminder planner smoke checks: 16/16 passed (Node 22.16, Asia/Colombo).
- Strict TypeScript check of domain and reminder planning modules: passed (global TypeScript compiler).
- Source syntax parsing: passed (all source and E2E TypeScript/TSX files).
- Added seven roster unit tests, four mocked native scheduling tests and three new Playwright cases; expanded SQL integration tests and responsive test.
- Full dependency installation failed (missing cached npm packages, online installation also unsuccessful). Consequently full project type checking, Vitest, Playwright, real database SQL execution, web rendering, APK build and Android delivery were not run in this environment. This is a source implementation candidate, not a clinically verified deployment.
