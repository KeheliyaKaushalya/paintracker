# PainTracker | DP M&R

PainTracker (DP M&R — Pain Management & Record) is a clinical application developed for hospital pain management services. It supports patient follow-up, ward rounds, pain assessments, medication management, clinical alerts and staff duty scheduling.

The application uses a shared React and TypeScript codebase with a Supabase backend. It is available as a responsive web application, a Capacitor-based Android APK and an installable Progressive Web App (PWA) for iOS.

## Client and project background

PainTracker was developed at the request of a doctor in the Department of Anaesthesia at Teaching Hospital Anuradhapura, Sri Lanka, as part of a departmental digitalization initiative.

The application is a key component of the initiative, which aims to transition clinical documentation and pain management workflows to a centralized digital system. It is designed to improve the accessibility, consistency and traceability of clinical records while supporting the day-to-day work of doctors and nursing staff.

Development is guided by the client's clinical requirements and departmental workflows.

## Implementation and deployment status

The project is currently undergoing implementation and deployment in collaboration with the client. The Android APK has been delivered, and web and iOS PWA distribution are part of the ongoing rollout. Clinical workflow validation, user feedback and deployment verification inform further refinements.

## Platforms and installation

| Platform | Distribution | Installation |
| --- | --- | --- |
| Web | HTTPS-hosted web application | Open the deployment URL in a supported browser. |
| Android | Android APK | Install the APK provided by the application administrator. |
| iOS / iPadOS | Progressive Web App | Open the deployment URL in Safari and add it to the home screen. |

All three formats use the same backend when configured for the same deployment. Authorized staff can use their existing accounts and access the same clinical records, subject to their assigned roles and permissions.

The production URL and Android installation package are supplied by the application administrator. Access is intended for authorized clinical staff.

### Web

1. Open the deployment URL in a modern browser.
2. Sign in with an approved account.
3. Use the dashboard, patient management, rounds and duty roster from a desktop, tablet or mobile browser.

No installation is required. The responsive interface supports light and dark themes.

### Android

1. Obtain the approved APK from the application administrator.
2. Open the APK on the Android device and allow installation from the trusted source if prompted.
3. Launch DP M&R and sign in.
4. For shift reminders, enable device notifications and grant any required Android permissions.

The Android application uses Capacitor to package the web frontend and integrate native device features. Scheduled local shift reminders require the Capacitor Local Notifications plugin and appropriate operating-system permissions.

Application updates are distributed as newer APKs signed with the same application signing identity. Updating the hosted web application does not replace the bundled frontend in an already installed APK.

### iOS and iPadOS

1. Open the approved HTTPS deployment URL in Safari.
2. Open the Share menu and select **Add to Home Screen**.
3. Enable **Open as Web App** if the option is displayed, then select **Add**.
4. Launch DP M&R from the home screen and sign in.

The installed PWA runs in a standalone window with its own icon and a mobile-optimized interface. The layout accounts for device safe areas, including the iPhone home indicator.

This distribution method does not require an App Store download, an IPA file, Xcode or an Apple Developer Program membership. Updates are delivered through the existing hosted application.

### Platform differences

| Capability | Web | Android APK | iOS PWA |
| --- | --- | --- | --- |
| Patient management and pain rounds | Supported | Supported | Supported |
| Clinical dashboard and medication history | Supported | Supported | Supported |
| Authentication and role-based access | Supported | Supported | Supported |
| Staff duty roster and personal schedules | Supported | Supported | Supported |
| Offline round queue | IndexedDB | Local WebView storage | IndexedDB |
| In-app shift reminders | Supported | Supported | Supported |
| Scheduled device notifications outside the app | Not implemented | Supported with native plugin and permissions | Not implemented |
| Application updates | Hosted deployment | APK update | Hosted deployment |

Offline round entry and synchronization are distinct from full offline access. An initial connection is required for authentication and loading clinical data. Browser storage retention, background execution and synchronization behavior vary by platform. Pending rounds should be checked after reconnection or reopening the application.

## Features

### Clinical management

- Patient admission, search, filtering and grouping by ward or clinical category.
- Pain assessments at rest and on movement, vital signs, observations and ward-round activities.
- Longitudinal pain charts, clinical history and assessment coverage.
- Structured follow-up for surgical pain, post-dural puncture headache (PDPH), rib fractures and other clinical categories.
- Medication records with dosage, route, frequency and change history.
- Clinical alerts, special notes, severe-pain indicators, acknowledgment and resolution.
- Patient discharge, restoration and administrative soft deletion.
- Ward-level dashboard with clinical follow-up priorities.
- CSV and OpenDocument spreadsheet exports with options to omit selected identifying information.

### Staff duty management

- Day, week and month roster views.
- Multiple registered staff and manually entered external staff per shift.
- Custom shift templates, including overnight shifts.
- Personal schedules, upcoming shifts and assignment history.
- Duplicate prevention, overlap detection and explicit conflict handling.
- Version-preserving shift template changes and archived templates.
- Configurable in-app reminders and Android local notifications.

### Authentication and administration

- Supabase Auth with separate account activation and administrative approval.
- Invitations, password setup, password recovery and password changes.
- Isolated recovery sessions that do not replace an existing signed-in session.
- Account approval, suspension, reactivation and missing-profile repair.
- Permanent login-account deletion with retained historical clinical attribution.
- Account audit history, session revocation and last-administrator protection.
- Ward management, team administration and role-restricted exports.
- Idle and absolute session expiry, rate limiting and uniform public recovery responses.

## Engineering and architecture

| Area | Implementation |
| --- | --- |
| Frontend | React, TypeScript, Vite, React Router |
| Data access | TanStack Query, Supabase client and Realtime |
| Backend | PostgreSQL, Supabase Auth, database functions, Edge Functions and Row-Level Security |
| Offline persistence | Dexie and IndexedDB |
| Validation | Zod and domain-level clinical validation |
| Visualization | uPlot |
| Android | Capacitor, Gradle and Capacitor Local Notifications |
| Web and iOS | Vite PWA, web app manifest and Workbox service worker |
| Testing | Vitest, Testing Library, Playwright and SQL integration tests |
| CI/CD | GitHub Actions |
| Web deployment | Cloudflare Pages |

The codebase separates clinical domain logic, application workflows, infrastructure and presentation. Repository contracts keep persistence concerns separate from clinical rules and UI components.

```text
src/
  app/             Application routing and query configuration
  application/     Repository contracts and synchronization workflows
  domain/          Clinical models, calculations and validation
  features/        Patients, rounds, dashboard, shifts and administration
  infrastructure/  Supabase repositories, storage and exports
  shared/          Reusable UI, hooks and error handling
  styles/          Themes, mobile layouts and PWA styling

public/            Static assets, app icons and hosting configuration
android/           Capacitor Android project
supabase/
  migrations/      Versioned database schema and access policies
  functions/       Account and email operations
  tests/           Database authorization and security tests
e2e/               Browser regression tests and mocked backend
scripts/           Development and policy checks
```

### Offline synchronization

Pain rounds that cannot be transmitted are retained in a user-scoped local outbox. The interface identifies unsent records and supports automatic retry after reconnection as well as manual retry.

```mermaid
flowchart LR
    A[Record and validate round] --> B{Server write succeeds?}
    B -->|Yes| C[Refresh clinical data]
    B -->|No| D[Local outbox]
    D --> E[Reconnect or manual retry]
    E --> B
```

Overlapping synchronization requests are coordinated so that reconnection requests are not discarded while an earlier flush is in progress. Corrections preserve previous round versions rather than silently overwriting clinical history.

The web service worker precaches application assets and uses a network-only strategy for Supabase requests. Clinical records are not indiscriminately cached by the service worker. Local outbox persistence is managed separately.

### Duty roster integrity

Shift templates, dated assignments and staff memberships are modeled separately. Roster changes are committed through transactional PostgreSQL operations with authorization checks, membership uniqueness, overlap detection and optimistic concurrency control.

Android reminders are scheduled locally and reconciled when assignment data synchronizes. A notification does not guarantee that the latest roster has been retrieved while the application is closed. Notification delivery depends on device permissions and power-management behavior.

### Security

The application separates authentication from authorization. An authenticated account must satisfy activation, approval and session requirements before accessing protected workflows. Database Row-Level Security and server-side operations enforce access restrictions beyond frontend route guards.

Account deletion preserves historical clinical attribution. Sensitive operations require authorization and audit records. Password recovery uses an isolated authentication context, and public recovery responses are designed to avoid account enumeration.

Clinical deployment requires verified database policies, approved hosting, appropriate device and data-handling controls, and separate acceptance testing. Client credentials are never a substitute for database authorization.

## Local development

### Prerequisites

- Node.js 22.12 or later, compatible with the project lockfile.
- npm and Git.
- A Supabase development project containing synthetic test data.
- Android Studio, a compatible JDK and Android SDK for Android builds.

### Installation

```bash
git clone https://github.com/KeheliyaKaushalya/paintracker.git
cd paintracker
npm ci
```

Create `.env.local` in the project root:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

Use the Supabase public client key only. Never include a service-role key, database password, real clinical records or local CLI metadata in the frontend or repository.

### Database configuration

Follow the setup documentation and use a separate development database for initial configuration.

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase migration list --linked
npx supabase db push --linked --dry-run
```

Review the migration plan before applying it to a development project:

```bash
npx supabase db push --linked
```

The migration set includes account lifecycle management (`020`), permanent account deletion (`021`), deleted-account history (`022`) and normalized multi-staff rosters (`023`). Migration 023 replaces the legacy single-assignee write path. Coordinate database changes with supported application versions.

Configure Supabase authentication redirects, invitation and recovery email delivery, and the initial administrator using the setup procedure. The default Supabase email service has development-oriented sending and recipient restrictions. Production email delivery requires an appropriate provider and verified HTTPS redirects.

Existing deployments should retain working authentication targets until compatibility with all installed clients has been verified. Do not replay migrations already applied manually.

### Run the development server

```bash
npm run dev
```

Open `http://localhost:5173`.

For development on a device connected to the same network:

```bash
npm run dev:phone
```

Use synthetic records in development. Real-device PWA installation and service-worker behavior should be tested through an approved HTTPS deployment.

## Build and deployment

### Web and iOS PWA

```bash
npm run build
```

Vite generates the production application in `dist/`, including the application manifest, service worker and icons.

Preview the production build locally:

```bash
npm run preview
```

For Cloudflare Pages:

1. Create or open the existing Pages project.
2. Select Direct Upload and upload the contents of `dist/`.
3. Deploy and verify the assigned HTTPS URL.
4. Verify direct navigation to application routes, including authentication and password setup.
5. Test login, clinical workflows and home screen installation on a real iPhone.

Only the compiled `dist/` output should be uploaded. Do not upload source archives, `.env.local`, Git metadata or database backups.

The web build retains the service worker and supports confirmation-based application updates. Deploy subsequent builds to the same Pages project to retain the existing application URL and installed home screen shortcut. Complete or save any active clinical form before accepting a refresh.

### Android APK

The existing Android project uses a separate Capacitor build mode that disables the web service worker.

Ensure the native notification plugin is included in the dependencies if Android shift reminders are required. Its major version must match the Capacitor version used by the project.

```bash
npm run build:apk
npx cap sync android
npx cap open android
```

Alternatively, build a debug APK using Windows PowerShell:

```powershell
cd android
.\gradlew assembleDebug
cd ..
```

The generated debug APK is located at:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

Use an appropriately signed release build for production distribution. Preserve the application ID and signing identity for future updates.

An iOS PWA or web deployment does not require rebuilding Android. However, all backend changes must remain compatible with the Android versions already distributed to staff.

## Testing

```bash
npm run typecheck
npm test
npx playwright install
npm run test:e2e
npm run build
```

Additional policy and roster smoke checks:

```bash
node scripts/auth-policy-smoke.cjs
node scripts/shift-roster-smoke.cjs
```

The project includes unit and component tests, browser end-to-end tests using Pixel and iPhone profiles, and SQL integration tests for database access and account security. GitHub Actions provides automated validation for code changes.

Playwright uses a mocked backend. Browser emulation does not replace real Android or iOS device testing, and mocked authorization tests do not establish live database enforcement.

Release verification should cover authentication, authorization, offline round retention and synchronization, duplicate prevention, clinical workflows, notification permissions, PWA updates and compatibility with previously distributed APKs.

## Repository

[github.com/KeheliyaKaushalya/paintracker](https://github.com/KeheliyaKaushalya/paintracker)
