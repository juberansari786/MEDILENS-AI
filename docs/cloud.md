# Supabase, accounts and Web Push

The Vite-only app runs in a browser with a device-local library. To use private sync and background delivery, provision the services below. Use synthetic records for staging. No service credentials are included.

## Database and sign-in

1. Create a Supabase project in an appropriate region. Keep the **medilens** schema out of Data API exposed schemas. Leave **public** available to the backend RPCs. Keep the application on its own origin and database.
2. In the Supabase SQL editor, run the three files in **supabase/migrations** in filename order, once, against an empty project. Alternatively use the [Supabase CLI](https://supabase.com/docs/guides/local-development/overview) from the repository root. If the project has no **supabase/config.toml**, initialize the CLI first. Check the linked project and migration plan before applying.

```sh
npx supabase init
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REFERENCE
npx supabase migration list --linked
npx supabase db push --dry-run
npx supabase db push
```

3. Under Authentication, enable email/password and email links. Configure SMTP for actual delivery. Set the Site URL and add the exact callback origin with its trailing slash, such as **https://medilens.example/**. Include **http://localhost:3000/** only in development when using Vercel dev there. This app uses PKCE, so email links must open in the browser where the request was made. See [Auth redirects](https://supabase.com/docs/guides/auth/redirect-urls). Optionally configure Google OAuth or an SMS provider in Supabase and enable the matching frontend flag. For Google, set the authorized redirect URI in Google Cloud to the Supabase provider callback shown in Auth.
4. In the Storage dashboard, confirm **medilens-private** is private. Its migration permits JPEG, PNG and WebP objects up to 2 MiB. Browser roles have no direct access. Restrictive storage policies block access through unrelated permissive policies. The server checks ownership or a medicine-management grant before listing or uploading. Signed read URLs last 120 seconds. Only the intended data URLs enter the account-specific local database. Review [private buckets](https://supabase.com/docs/guides/storage/buckets/fundamentals) and [signed URLs](https://supabase.com/docs/reference/javascript/storage-from-createsignedurls).
5. Copy **.env.example** to **.env.local** for development. In the deployed project set variables separately for each environment and rebuild after changing frontend values.

| Variable | Where to obtain it |
|---|---|
| VITE_APP_URL | Exact app origin, including the port locally. API requests from a different browser origin are rejected. |
| SUPABASE_URL and VITE_SUPABASE_URL | Same HTTPS project URL from Connect. Use the standard Supabase host or adjust CSP explicitly for a custom domain. |
| VITE_SUPABASE_PUBLISHABLE_KEY | Project Settings → API keys → Publishable key |
| SUPABASE_SERVICE_ROLE_KEY | Backend-only secret key with elevated service privileges, or the legacy service role JWT. Never put it in a VITE variable. |
| VITE_GOOGLE_AUTH and VITE_PHONE_AUTH | Set each to true only after configuring and testing that provider. |
| VITE_VAPID_PUBLIC_KEY | Public half of the generated Web Push pair |
| VAPID_PRIVATE_KEY | Secret half, server only |
| VAPID_SUBJECT | A monitored mailto address such as `mailto:alerts@example.org` |
| CRON_SECRET | At least 32 random characters, server and scheduler only |

Start **npx vercel dev --listen 3000** for the API and frontend together. Set **VITE_APP_URL=http://localhost:3000** for this example. Standalone Vite does not serve the API endpoints. Verify the deployed app's sign-in, profile sync, image access and account deletion with disposable test accounts before collecting real data.

## Web Push and scheduling

After npm install, generate the key pair and cron secret once on a secure machine. The commands below print secrets. Avoid shared terminals, repository files and CI logs.

```sh
npx --no-install web-push generate-vapid-keys
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Deploy all three API handlers on the same HTTPS origin as the application. Configure **one** trusted scheduler to send a GET every minute to **/api/reminders** with the HTTP header **Authorization: Bearer YOUR_CRON_SECRET**. Put the secret in the scheduler's secret store. Never pass it in a URL.

On a Vercel plan supporting per-minute cron, add the following top-level property to the existing **vercel.json**, preserving its routes and headers. Redeploy production with **CRON_SECRET** set. Vercel injects the authorization header. [Vercel's plan limits](https://vercel.com/docs/cron-jobs/usage-and-pricing) restrict Hobby schedules to once per day, so the repository leaves this opt-in. An external scheduler with secure header support is an alternative. Check [Vercel cron authentication](https://vercel.com/docs/cron-jobs/manage-cron-jobs) before enabling.

```json
"crons": [{ "path": "/api/reminders", "schedule": "* * * * *" }]
```

In the installed app, sign in, grant notifications on an explicit tap and subscribe each device under permissions. Run a local notification test, then a push test. The service must accept a push before the API reports acceptance. Confirm delivery on the device separately. Refresh after first install so the service worker controls the page. Changing the VAPID pair requires re-subscribing clients.

The queue computes preparation, due and optional follow-up stages. The caregiver alert fires after at least 30 minutes if still unconfirmed. Low stock alerts are throttled to one per medicine per day. Refill dates and expiry milestones at 30, 15, 7 and 0 days use 09:00 in the profile timezone. Edits replace unclaimed jobs. Each cron invocation claims up to 250 due jobs using row locks, groups recipients per profile, stage and minute, and sends to each registered device. Expired endpoint responses retire the subscription. Status **accepted** is provider acceptance only. Delays, sleeping browsers and platform restrictions can prevent delivery. Claims favor duplicate suppression. A worker crash after claiming or a transient push failure can drop a delivery, with no automatic resend. Monitor cron status, unclaimed expired jobs, delayed renewals and failed delivery counts. The queue refreshes projections for up to five profiles per call after 14 days of inactivity. Sizing and retry behavior need load testing for production volumes.

## Privacy and role checks

All backend operations require a bearer checked through [Supabase getUser](https://supabase.com/docs/reference/javascript/auth-getuser) and an active session row. Only server credentials may invoke the privileged RPCs. Application tables have RLS enabled and no browser grants. The API projects each authorized response before generating signed photo links. Data shown to an authorized caregiver can already have been downloaded before revocation. Revocation blocks new reads and writes, with cached copies removed on a successful refresh or sign-out. Sign out on shared devices. Browser storage does not provide a separate device encryption layer.

An owner invites a **verified email address**, chooses grants, shares the generated code privately and can revoke the invitation or accepted access. Codes expire after 48 hours. The invitation does not send an email automatically. The recipient signs in with the matching verified email and enters the code.

| Grant | Server-visible scope |
|---|---|
| schedule | Upcoming schedule, medicine name, quantity, strength, form, instructions and routine |
| medicines | Manage medicines, reference images, entered details, stock and schedules. Intake remains owner-only. |
| reminders | Manage reminder settings. Owner privacy and appearance controls stay protected. |
| history | Past and recorded dose snapshots, time and confirmation method |
| alerts | Receive generic unconfirmed notifications via subscribed devices |

Shared profiles include the display name, locale and timezone. A medicine manager sees references attached to medicines. A profile photo kept solely as an avatar stays private. Revocation prevents further authorized reads and future push deliveries. It cannot recall prior exports, offline copies or notifications already handed to a push provider.

Changes use a per-profile revision and idempotent replay hash. A stale version returns HTTP 409. Export pending local edits before loading the latest version. A stock debit and confirmation are saved in the same transaction. An undo creates a compensating inventory and audit entry. An image comparison alone leaves an upcoming occurrence editable. Once an intake has been recorded, the original time and medicine snapshot remain fixed, including after reversal. Posted intake is user-reported.

## Schema and retention

```mermaid
erDiagram
 AUTH_USERS ||--o{ PROFILES : owns
 AUTH_USERS ||--o{ PROFILE_ACCESS : receives
 PROFILES ||--o{ PROFILE_ACCESS : grants
 PROFILES ||--o{ CAREGIVER_INVITATIONS : invites
 PROFILES ||--o{ CONSENT_RECORDS : records
 PROFILES ||--|| DAILY_ROUTINES : uses
 PROFILES ||--o{ MEAL_LOGS : adjusts
 PROFILES ||--|| REMINDER_PREFERENCES : controls
 PROFILES ||--o{ MEDICINES : contains
 MEDICINES ||--o{ MEDICINE_IMAGES : references
 MEDICINES ||--o{ MEDICINE_SCHEDULES : times
 PROFILES ||--o{ SCHEDULED_DOSES : snapshots
 SCHEDULED_DOSES ||--o| DOSE_CONFIRMATIONS : reports
 PROFILES ||--o{ INVENTORY_TRANSACTIONS : records
 PROFILES ||--o{ AUDIT_LOGS : records
 PROFILES ||--o{ REMINDER_JOBS : schedules
 REMINDER_JOBS ||--o{ NOTIFICATION_LOGS : logs
 AUTH_USERS ||--o{ PUSH_SUBSCRIPTIONS : registers
 PUSH_SUBSCRIPTIONS o|--o{ NOTIFICATION_LOGS : receives
 AUTH_USERS ||--o{ VISION_USAGE : meters
 AUTH_USERS ||--o{ API_LIMITS : limits
```

The tables keep schedule definitions separate from past dose snapshots. JSONB holds reviewed label evidence, prescription details, active batch metadata, timing parameters and preference fields. Verification outcomes use the dose and audit rows. Private storage paths use the profile UUID and a content hash. No raw camera video is persisted. A profile's projection and history are synchronized together. Large archives can exceed the request limit of 4 MB or platform response limits. Add pagination and incremental synchronization before scaling. A failed image upload/save sequence can orphan a private file. Review the bucket periodically against referenced hashes after a grace period, and always use the app’s account deletion flow to remove stored objects before deleting the auth record.

Unclaimed obsolete jobs are replaced after edits. Scheduled cleanup removes expired invitations and retains expired jobs, related delivery logs and AI token usage for about 30 days. Profile deletion cascades to its records. Account deletion removes owned profiles and subscriptions. Infrastructure backups and any third-party logs have independent retention policies. Keep request bodies, signed links, tokens and push endpoints out of logs. No medical-device or compliance certification is implied.

## Validation

Run **npx vitest run tests/cloud**. The SQL suite runs migrations in PostgreSQL via PGlite with simulated Supabase auth and storage tables and role grants. It checks caregiver routing, revocation, stock alert generation, inventory restoration and comparison history. The API tests use local fixtures for access control, ledger consistency, signed image eligibility and the order of profile updates and avatar deletion. Live email, SMS, OAuth, object storage, RLS on managed infrastructure, cron timing, push transport and service-worker delivery require a configured staging environment.
