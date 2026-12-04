# DP M&R — Pain Management Ward Round Record

A mobile-first clinical application for managing pain-management ward rounds, developed for the Department of Anaesthesia, Intensive Care & Pain Medicine, Teaching Hospital Anuradhapura.

The application brings patient records, pain assessments, ward rounds, medication management and clinical alerts into a single interface. It is designed for use on mobile devices during ward rounds, with offline support for areas with unreliable network connectivity.

## Features

### Patient management

- Patient registration, admission, discharge and readmission
- Patient grouping by ward and clinical category
- Search and filtering by patient name, BHT number, ward and surgery date
- Separate patient board and ward round views
- Discharged patient records
- Category-specific clinical documentation

### Clinical documentation

- Pain assessments at rest and on movement
- Pain score trends and clinical charts
- Vital signs and clinical observations
- Medication records and medication status history
- Pain and ward round documentation
- Clinical timeline with grouped historical records
- Record corrections with preserved history
- Dedicated documentation for PDPH and rib fracture patients

### Clinical monitoring

- Clinical dashboard with patient statistics and daily assessment coverage
- Urgent review indicators
- Severe pain monitoring
- Clinical alerts with individual acknowledgement and resolution
- Ward-level patient and alert summaries

### User and administration

- Role-based access for nurses, doctors, consultants and administrators
- Email-based account invitations and password setup
- Password recovery and account security
- Account approval, suspension and reactivation
- User account management and administrative controls
- Ward management
- Shift records
- Clinical data exports
- Audit logging

### Application

- Responsive, mobile-first interface
- Light and dark themes
- Offline-safe saving and synchronization
- Installable Progressive Web App (PWA)
- Android support through Capacitor
- Session management and automatic idle logout

## Tech stack

| Area | Technology |
|---|---|
| Frontend | React, TypeScript |
| Build tooling | Vite |
| Backend | Supabase |
| Database | PostgreSQL |
| Authentication | Supabase Auth |
| Authorization | PostgreSQL Row Level Security |
| Server-side functions | Supabase Edge Functions |
| Mobile | Capacitor |
| End-to-end testing | Playwright |

## Getting started

### Prerequisites

- Node.js and npm
- A Supabase project
- Git
- Android Studio and JDK 21 for Android builds

Follow `docs/SETUP.md` for database setup and configuration.

Clone the repository and install the dependencies:

```bash
git clone https://github.com/KeheliyaKaushalya/paintracker.git
cd paintracker
npm install
```

Create a local environment file:

```bash
cp .env.example .env.local
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env.local
```

Configure the Supabase connection in `.env.local`:

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key
```

Start the development server:

```bash
npm run dev
```

The application will be available at `http://localhost:5173`.

## Database setup

Database schema changes are maintained through versioned SQL migrations in `supabase/migrations/`.

For a linked Supabase project:

```bash
npx supabase migration list
npx supabase db push
```

Review pending migrations before applying them to an existing database.

Supabase Edge Functions handle privileged account management operations. Service role credentials must remain on the server and must not be included in the frontend environment.

## Development commands

| Command | Description |
|---|---|
| `npm run dev` | Start the development server |
| `npm run dev:phone` | Access the development server from a phone on the same network |
| `npm run build` | Type-check and create the production build |
| `npm test` | Run application logic tests |
| `npm run test:e2e` | Run browser-based end-to-end tests |
| `npm run types` | Regenerate Supabase database types |
| `npx tsc -b` | Run TypeScript checks |

Install the required Playwright browsers before running end-to-end tests for the first time:

```bash
npx playwright install
```

## Project structure

```text
src/
├── domain/
│   └── clinical/       Clinical models, rules and validation
├── features/
│   ├── auth/           Authentication and account security
│   ├── admin/          User and ward administration
│   ├── dashboard/      Clinical statistics and monitoring
│   ├── patients/       Patient records and ward board
│   └── rounds/         Ward round documentation
├── infrastructure/
│   └── supabase/       Database client and generated types
└── shared/             Reusable components and hooks

supabase/
├── migrations/         Database schema and security policies
├── functions/          Server-side operations
├── tests/              Database security tests
└── seed/               Synthetic demonstration data

e2e/                    Playwright tests and mock backend
public/                 Static assets and application icons
docs/                   Setup and technical documentation
android/                Capacitor Android project
```

The application separates clinical domain logic, feature-specific components, database access and shared UI components. This keeps clinical rules independent of presentation and reduces duplication across features.

## Android

The application can be packaged as an Android APK using Capacitor.

Build and synchronize the web application:

```bash
npm run build
npx cap sync android
```

Open the Android project:

```bash
npx cap open android
```

Alternatively, build a debug APK from Windows PowerShell:

```powershell
cd android
.\gradlew.bat assembleDebug
```

The generated APK is located at:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

Synchronize Capacitor again after making changes to the web application.

## Testing

The project includes application logic tests, database security checks and Playwright end-to-end tests.

Test coverage includes:

- Clinical validation and calculations
- Patient registration and discharge workflows
- Ward round documentation
- Clinical alerts and acknowledgement
- Offline saving and synchronization
- Authentication and password management
- Role-based access and administrative workflows
- Mobile layouts and theme persistence

Browser tests use a mock backend to avoid modifying live clinical records. Database security policies and production authentication flows require separate verification against a configured Supabase environment.

## Security and data handling

The application handles sensitive clinical information. Database access is controlled through Row Level Security, authenticated sessions and role-based permissions.

- Privileged operations are handled server-side.
- Clinical corrections retain historical records.
- Administrative and clinical actions are auditable.
- Environment files, service role keys and database credentials must not be committed.
- Development and testing should use synthetic patient records.

See `docs/SECURITY.md` for further details.

## Documentation

- `docs/SETUP.md` — Installation and environment configuration
- `docs/SECURITY.md` — Authentication, authorization and data security
- `docs/DECISIONS.md` — Technical and architectural decisions

## Project status

The application is under active development. Current work focuses on clinical workflows, account management, shift management, mobile usability and application reliability.

Production clinical use requires appropriate institutional approval, security verification and clinical validation.
