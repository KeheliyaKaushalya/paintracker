# PainTracker

A mobile-first clinical pain management and ward-round recording application, also branded as **DP M&R (Pain Management & Record)**. It brings patient follow-up, pain assessments, medication history, clinical alerts and staff duty schedules into one interface for a hospital pain management service.

Built with React, TypeScript and Supabase, with an installable Progressive Web App and a Capacitor-based Android build. The project focuses on reliable clinical workflows, traceable records, role-based access and intermittent network connectivity.

## Engineering highlights

| Area | Implementation |
| --- | --- |
| Offline resilience | IndexedDB-backed outbox for pain rounds, automatic retry on reconnection, explicit unsent-record indicators and manual retry. Outbox entries are associated with the originating user. |
| Clinical record integrity | Corrections retain earlier versions of rounds instead of silently overwriting history; medication changes retain previous values and reasons. |
| Authentication and authorization | Supabase Auth, isolated invitation/recovery sessions, separate activation and approval, role-aware routes, database row-level security and session checks. |
| Account lifecycle | Invitations, profile repair, approval, suspension, reactivation, session revocation, permanent login-account deletion and a separate deleted-account history. Historical clinical attribution is retained. |
| Clinical dashboard | Ward-level filtering, assessment coverage, severe-pain indicators, outstanding notes and clinical follow-up priorities. |
| Cross-platform UI | Responsive web interface, light/dark themes, installable PWA and Android packaging through Capacitor. |
| Quality assurance | Vitest unit/component tests, mocked Playwright end-to-end tests for Pixel and iPhone browser profiles, and SQL integration tests for authorization and account security. |

## Clinical workflows

- **Patient management:** admission, patient search, ward/category grouping, discharge and restoration, with administrative soft deletion.
- **Pain assessment:** record pain at rest and on movement, vital signs, clinical observations and ward-round activities; view longitudinal pain charts and assessment history.
- **Specialized follow-up:** surgical pain, post-dural puncture headache (PDPH), rib fractures and other clinical categories, including structured rib-fracture details.
- **Medication management:** medication, route, dose and frequency, with dose-change and status history.
- **Clinical alerts:** special notes, severe pain, patients awaiting assessment, acknowledgment and resolution workflows.
- **Duty roster:** configurable shift templates, registered or manually named staff assignments, overnight shifts and reminders while the web application is open.
- **Administration:** team accounts, wards, export controls, account audit history and CSV/OpenDocument spreadsheet exports. Export options can omit selected identifying information; exports still require appropriate data-handling controls.

## Technology stack

| Layer | Technologies |
| --- | --- |
| Frontend | React, TypeScript, Vite, React Router |
| Data fetching and synchronization | TanStack Query, Supabase Realtime |
| Backend | Supabase Auth, PostgreSQL, Row-Level Security, database functions and Edge Functions |
| Local persistence | Dexie / IndexedDB |
| Validation and visualization | Zod, uPlot |
| Mobile | Capacitor (Android), Vite PWA |
| Testing | Vitest, Testing Library, Playwright, SQL integration tests |

## Architecture

The source is organized around feature modules, domain logic and infrastructure rather than placing database operations and clinical rules directly in UI components.

```text
src/
  app/                  Application routing, query configuration and use cases
  application/          Repository contracts and round synchronization
  domain/               Clinical models, calculations and validation schemas
  features/             Patients, rounds, dashboard, shifts, auth and administration
  infrastructure/       Supabase clients, repositories, storage, sync and exports
  shared/               Reusable UI, hooks and error handling
  styles/               Theme tokens and shared styling
supabase/
  migrations/           Versioned schema, RLS and account lifecycle changes
  functions/            Invitation and account email operations
  tests/                Database authorization and security tests
e2e/                    Mobile-browser regression tests and mock backend
scripts/                Authentication policy smoke checks
```

### Offline round synchronization

```mermaid
flowchart LR
    A[Record pain round] --> B[Validate clinical input]
    B --> C{Server write succeeds?}
    C -->|Yes| D[Refresh patient data]
    C -->|No| E[User-scoped IndexedDB outbox]
    E --> F[Reconnect or retry]
    F --> C
```

This workflow is intended to prevent a temporary connectivity failure from discarding a recorded round. It does not imply that every application screen or administrative operation is available offline.

### Security model

The frontend separates authentication from authorization. A registered user must meet account activation, approval and session requirements before accessing protected clinical functionality. PostgreSQL RLS and server-side functions provide enforcement beyond frontend route guards.

The account lifecycle includes rate limiting, uniform public recovery responses, idle/absolute session expiry, audit logging and last-administrator protection. Deleting a login identity is separated from deleting historical clinical attribution. Password recovery uses an isolated authentication context rather than replacing the existing application session.

These controls are implemented in the source and migrations; live enforcement, concurrency and deployment configuration must be verified in a staging environment. This project does not claim clinical certification or regulatory compliance.

## Local development

### Prerequisites

- Node.js 22.12 or later, with a version compatible with the locked dependencies
- npm
- A Supabase development project with synthetic test data
- Android Studio and a compatible JDK/Android SDK for native builds (optional)

Install dependencies:

```bash
npm ci
```

Create `.env.local` in the project root:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

Only the public client key belongs in frontend configuration. Never include the service-role key, database passwords, real patient data or local Supabase CLI state in version control.

### Database and authentication

Use a disposable Supabase development project for initial setup. For an existing database, back up its data and reconcile migration history before applying changes.

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase migration list --linked
npx supabase db push --linked --dry-run
npx supabase db push --linked
```

The current migration set includes the account lifecycle, permanent account deletion and deleted-account history (`020`–`022`). Do not replay migrations already applied manually.

For local invitation and password recovery testing, retain the default Supabase email templates, allow `http://localhost:5173/set-password` in Authentication URL Configuration, and use the development redirect settings supported by the default-email compatibility patch:

```bash
npx supabase secrets set PAINTRACKER_AUTH_REDIRECT_URL=http://localhost:5173/set-password PAINTRACKER_ALLOW_LOCAL_REDIRECT=true
npx supabase functions deploy invite-user --no-verify-jwt --use-api
```

The public recovery endpoint accepts unauthenticated requests; administrative operations must enforce authorization inside the function. Restrict public sign-up and provision an initial administrator through the approved setup procedure. The default email service has recipient and sending restrictions and is suitable only for limited development testing. Production requires a verified HTTPS redirect, disabled local redirect mode and a suitable email delivery configuration.

### Run

```bash
npm run dev -- --strictPort
```

Open `http://localhost:5173`. To test on a device on the same network, the project also provides `npm run dev:phone`. Use only synthetic data during development.

## Testing

```bash
npm run typecheck
npm test
node scripts/auth-policy-smoke.cjs
npx playwright install
npm run test:e2e
npm run build
```

Playwright runs against a mocked backend in Pixel and iPhone browser profiles; it does not require a live Supabase project or patient data. The SQL tests under `supabase/tests/` exercise database access and account-security rules and should be executed against a disposable database. Real email delivery, RLS enforcement, account deletion, session revocation and native Android behavior require separate integration verification.

## Android build

With the existing Android platform and native build prerequisites configured:

```bash
npm run build:apk
npx cap sync android
```

Open the Android project in Android Studio with `npx cap open android`, or run `./gradlew assembleDebug` from `android/` (`.\gradlew assembleDebug` in Windows PowerShell).

The debug APK is generated under `android/app/build/outputs/apk/debug/`. Use a signed release build and verified deployment configuration for distribution. Browser-device emulation does not establish native Android compatibility.

## Project status and next steps

The current source includes the clinical workflows, offline round queue and upgraded authentication/account management described above. Production security and clinical acceptance testing remain necessary.

The next development focus is **Shift Management V2**: multiple staff per shift without a fixed headcount limit, day/week/month roster views, personal schedules, conflict detection and configurable device-scheduled reminders outside the application. These are planned enhancements, not current implemented capabilities. Real-time background roster updates would require a separate push-notification design.
