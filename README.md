# hmpps-people-on-probation-ui

[![Ministry of Justice Repository Compliance Badge](https://github-community.service.justice.gov.uk/repository-standards/api/hmpps-people-on-probation-ui/badge?style=flat)](https://github-community.service.justice.gov.uk/repository-standards/hmpps-people-on-probation-ui)
[![Docker Repository on ghcr](https://img.shields.io/badge/ghcr.io-repository-2496ED.svg?logo=docker)](https://ghcr.io/ministryofjustice/hmpps-people-on-probation-ui)

A service that allows people on probation to view their probation details, appointments, progress, requirements, and contact information. Built with Node.js, TypeScript, Express, and Nunjucks using the GOV.UK and MoJ Frontend design systems.

## Prerequisites

- [Node.js](https://nodejs.org/) v24 and npm v11 (use [nvm](https://github.com/nvm-sh/nvm) or [fnm](https://github.com/Schniz/fnm) to manage versions)
- [Docker](https://www.docker.com/) and Docker Compose (for running dependencies)
- Access to the [People on Probation API](https://github.com/ministryofjustice/hmpps-people-on-probation-api) or a running local instance

## Getting started

### 1. Clone the repository

```bash
git clone https://github.com/ministryofjustice/hmpps-people-on-probation-ui.git
cd hmpps-people-on-probation-ui
```

### 2. Authenticate with GitHub Packages

Some dependencies (e.g. `@justiceaiunit/chatbot-widget`) are private packages hosted on GitHub Packages, not the public npm registry. Install the [GitHub CLI](https://docs.github.com/en/github-cli/github-cli/quickstart), then generate a `NODE_AUTH_TOKEN` from it:

```bash
gh auth login
gh auth refresh -s read:packages
export NODE_AUTH_TOKEN="$(gh auth token)"
```

Add the `export` line to your shell profile (e.g. `~/.zshrc`) so it persists across sessions. `NODE_AUTH_TOKEN` must be set before running `npm install`/`npm run setup` below.

### 3. Install dependencies

```bash
npm run setup
```

This runs `npm ci` and any configured post-install scripts. Use `npm run setup` rather than `npm install` directly.

### 4. Set up environment variables

Copy the example environment file and fill in the required values:

```bash
cp .env.example .env
```

See [Environment variables](#environment-variables) below for details on each variable.

## Running the application

### Option A — Docker Compose (quickest start)

Starts the app and all its dependencies (HMPPS Auth, backing API) in containers:

```bash
docker compose pull
docker compose up
```

The app will be available at [http://localhost:3000](http://localhost:3000).

### Option B — Local development with hot reload

Start only the backing services (not the app itself):

```bash
docker compose up --scale=app=0
```

Then run the app locally with file-watching and automatic rebuilds:

```bash
npm run start:dev
```

The app will be available at [http://localhost:3000](http://localhost:3000).

## Environment variables

### Service metrics

The admin-only dashboard is at `/admin/metrics`, protected by the same access
guard as admin search. Enable it with `FEATURE_METRICS_DASHBOARD=true` and
`FEATURE_ADMIN_PREVIEW=true`. Metrics are enabled in dev only by default.
For local data, run the People on Probation API on port 8080 and use its
`scripts/local/seed-metrics-data.sh` script. The dashboard reads six metrics
endpoints using the system token; a failed endpoint leaves other sections available.

The month filter defaults to the last 12 calendar months, including the current
month, and accepts at most 12 months. Dates and generated times use Europe/London.
The Pages tab links to a CSV download of every signed-in page view in the selected date range
(CRN, date, time, page name, time on page and page path). Page names come from
`server/utils/pageNames.ts`, and each download sends an `ADMIN_METRICS_PAGE_VIEWS_DOWNLOADED` audit event.
If the API repeats a pagination cursor or returns an empty batch with a next cursor, the download fails
instead of looping indefinitely or silently completing an incomplete CSV.
Device breakdowns count anonymous sign-ins, not people.
Monthly tables show one bar chart per figure by default, with a Chart/Table toggle. Charts are
server-rendered SVG (`server/utils/metricsCharts.ts`), so they need no JavaScript or chart library.
A Small/Large control shows charts several per row or one per row, and each chart has a Download chart (SVG)
link that saves it as a standalone image with its heading and month range.
The Pages tab charts monthly views and unique users for each of the top 10 pages. The API only returns
each month's top 10, so a page outside that month's top 10 shows as "–" (not available) rather than 0.

Each count in the Logins and Invites summaries links to
`/admin/metrics/records/:list`, which lists the individual people or invites
behind that number for the same month range, 20 per page. Each list can also
show records from all time (`allTime=true`), still paginated. Rows include the
CRN, who sent the invite, key dates, logins for users, reminders sent, whether
probation office details have been added for the practitioner who sent the
invite, and whether a court order has been uploaded for the person. Opening a
list sends an `ADMIN_METRICS_RECORDS_VIEWED` audit event.

Record user-facing production launches in [RELEASE_NOTES.md](./RELEASE_NOTES.md),
including the date a feature flag was enabled rather than just its merge date.
The file is loaded and validated on the first dashboard request, then cached and displayed alongside monthly usage.
Missing or malformed release notes fail that request, not application startup; with the metrics flag off the file is not read.

All variables are configured in `.env` (copy from `.env.example`). The key ones are:

| Variable | Description | Default |
|---|---|---|
| `PORT` | Port the app listens on | `3000` |
| `NODE_ENV` | Node environment | `development` |
| `PEOPLE_ON_PROBATION_API_URL` | Base URL of the People on Probation API | `http://localhost:8080` |
| `HMPPS_AUTH_URL` | HMPPS Auth URL (for system token requests) | `https://sign-in-dev.hmpps.service.justice.gov.uk/auth` |
| `CLIENT_CREDS_CLIENT_ID` | Client ID for system-to-API calls | — |
| `CLIENT_CREDS_CLIENT_SECRET` | Client secret for system-to-API calls | — |
| `ONE_LOGIN_ISSUER_URL` | GOV.UK One Login OIDC issuer URL (required in production) | — |
| `ONE_LOGIN_CLIENT_ID` | GOV.UK One Login client ID | — |
| `ONE_LOGIN_PRIVATE_KEY_BASE64` | Base64-encoded private key for One Login | — |
| `ONE_LOGIN_PUBLIC_KEY_BASE64` | Base64-encoded public key for One Login | — |
| `ONE_LOGIN_SCOPES` | One Login scopes requested at sign-in | `openid email phone` |
| `ONE_LOGIN_VTR` | One Login vector of trust for every journey. `Cl.Cm` requires 2FA; `Cl` doesn't. The helm chart sets `Cl` in every environment | `Cl.Cm` |
| `SESSION_SECRET` | Secret used to sign session cookies | — |
| `WEB_SESSION_TIMEOUT_IN_MINUTES` | Session timeout | `30` |
| `REDIS_ENABLED` | Enable Redis for session storage | `false` |
| `REDIS_HOST` | Redis host | `localhost` |
| `REDIS_TLS_ENABLED` | Connect to Redis over TLS | `false` |
| `AUDIT_ENABLED` | Enable sending HMPPS audit events | `false` |
| `FEEDBACK_BANNER_ENABLED` | Show the feedback phase banner and inject the SmartSurvey popup script | `false` |
| `AUDIT_SQS_REGION` | AWS region for the HMPPS audit SQS queue | `eu-west-2` |
| `AUDIT_SQS_QUEUE_URL` | HMPPS audit SQS queue URL | `http://localhost:4566/000000000000/mainQueue` |
| `AUDIT_SERVICE_NAME` | Service name included in HMPPS audit messages | `hmpps-probation-accounts` |
| `FEATURE_ADMIN_PREVIEW` | Master switch for the `/admin` "preview as user" feature | `false` |
| `FEATURE_DOCUMENTS` | Master switch for the citizen Documents area and admin document upload flow (see [Documents](#documents)) | `false` |
| `FEATURE_LICENCE` | Master switch for people on licence. When off, anyone whose sentence has licence conditions sees the "You cannot use this service" page | `false` |
| `FEATURE_MISSED_APPOINTMENT_ALERT` | Show the missed appointment banner on the home page | `false` |
| `FEATURE_OFFENCE_DETAILS` | Show the "Offence" row on the requirements page | `false` |
| `FEATURE_EARLY_TERMINATION` | Show the "Ending your probation early" guidance on the progress page | `false` |
| `FEATURE_LICENCE_CONDITION_NUMBERS` | Show the licence document's numbers on additional and bespoke licence conditions. Standard conditions are always numbered | `false` |
| `FEATURE_CHATBOT` | Master switch for the chatbot. It is only live when `POP_CHATBOT_API_URL` and `POP_CHATBOT_API_KEY` are also set | `true` |
| `FEATURE_ANALYTICS` | Send analytics events | `true` |
| `POP_CHATBOT_API_URL` | Chatbot backend URL | — |
| `POP_CHATBOT_API_KEY` | Chatbot backend API key | — |
| `AUTH_CODE_CLIENT_ID` | HMPPS Auth client ID for the admin sign-in (authorization code grant) | — |
| `AUTH_CODE_CLIENT_SECRET` | HMPPS Auth client secret for the admin sign-in | — |
| `ADMIN_AUTHORISED_ROLES` | HMPPS Auth roles (without `ROLE_`) allowed to use admin preview | — |
| `ADMIN_RESTRICT_BY_USERNAME` | Use the username allowlist gate instead of the role gate (see [Admin preview](#admin-preview-preview-as-user)) | `false` |
| `ADMIN_AUTHORISED_USERNAMES` | HMPPS Auth usernames allowed to use admin preview when `ADMIN_RESTRICT_BY_USERNAME=true` | — |
| `ADMIN_ALLOW_ALL_USERS` | Dev only: let anyone who can sign in to HMPPS Auth use the admin screens. Ignored outside dev | `false` |
| `APPLICATIONINSIGHTS_CONNECTION_STRING` | Azure Application Insights connection string; telemetry is only exported when set | — |
| `DEBUG_TELEMETRY` | Log OpenTelemetry spans and logs to the console | `false` |

### Telemetry dependencies

Telemetry uses [`@ministryofjustice/hmpps-azure-telemetry`](https://github.com/ministryofjustice/hmpps-typescript-lib/tree/main/packages/azure-telemetry), initialised in `server/utils/telemetry.ts`.

- `@opentelemetry/api` is pinned to the exact version that library requires as a peer dependency. Update the two together.
- `package.json` `overrides` forces `@opentelemetry/core` to a version >= 2.8.0 to fix [GHSA-8988-4f7v-96qf](https://github.com/advisories/GHSA-8988-4f7v-96qf), because the library's OpenTelemetry dependencies pin an older 2.x version. Remove the override only once `npm ls @opentelemetry/core` shows no versions below 2.8.0 without it.

### Local authentication bypass

To skip GOV.UK One Login during local development, enable the local auth bypass in `.env`:

```bash
LOCAL_AUTH_ENABLED=true
LOCAL_AUTH_ONE_LOGIN_SUBJECT=your-test-subject-id
LOCAL_AUTH_EMAIL=local@example.com
LOCAL_AUTH_DISPLAY_NAME=Local User
```

Then visit [http://localhost:3000/local/sign-in](http://localhost:3000/local/sign-in) to create a session directly, bypassing the One Login flow. The app still calls the People on Probation API using `LOCAL_AUTH_ONE_LOGIN_SUBJECT` to look up the registered user.

### HMPPS audit events

The app uses [`@ministryofjustice/hmpps-audit-client`](https://www.npmjs.com/package/@ministryofjustice/hmpps-audit-client) to send audit messages to the HMPPS audit SQS queue when `AUDIT_ENABLED=true`.

Authentication audit events are emitted once GOV.UK One Login has identified the user, so audit messages always include a meaningful `who` value.

| Action | When it is sent | Subject |
|---|---|---|
| `USER_REGISTRATION_ATTEMPTED` | One Login has identified a user on an invite registration journey | One Login subject |
| `USER_REGISTERED` | Registration completed successfully and an app session was created | CRN |
| `USER_REGISTRATION_FAILED` | One Login identified the user, but completing registration failed | One Login subject |
| `USER_SIGN_IN_ATTEMPTED` | One Login has identified a returning user on a sign-in journey | One Login subject |
| `USER_SIGNED_IN` | Sign-in completed successfully and an app session was created | CRN |
| `USER_SIGN_IN_FAILED` | One Login identified the user, but looking up the registered user failed | One Login subject |
| `ADMIN_PREVIEW_SEARCH_ATTEMPTED` | An admin submitted a CRN on the admin search page | CRN (or absent for an invalid-format search) |
| `ADMIN_PREVIEW_STARTED` | A CRN search succeeded and a preview session was created | CRN |
| `ADMIN_PREVIEW_ENDED` | An admin ended an active preview session | CRN |
| `ADMIN_DOCUMENT_UPLOADED` | An admin confirmed a document upload for a CRN (see [Documents](#documents)) | CRN |
| `ADMIN_METRICS_RECORDS_VIEWED` | An admin opened a service metrics record list (see [Service metrics](#service-metrics)) | Absent (details hold the list, range, page and record count) |

Pre-identity failures, such as a missing One Login transaction cookie or state mismatch, are logged by the app but are not sent as audit events because the service cannot reliably identify `who` performed the action.

## Admin preview ("preview as user")

`/admin` lets an HMPPS-Auth-authenticated admin search for a CRN and preview the citizen-facing app as that person, without needing the citizen's own GOV.UK One Login credentials. It is gated behind `FEATURE_ADMIN_PREVIEW` (`false` unless set — `.env.example` ships it `true` for local testing against the docker-compose `hmpps-auth` container below, and `helm_deploy/values-{dev,preprod,prod}.yaml` each set it `true` explicitly, along with `ADMIN_RESTRICT_BY_USERNAME=true`) and uses a second, independent HMPPS Auth identity (`res.locals.adminUser`, set by `server/middleware/setUpAdminAuthentication.ts`) — completely separate from the citizen One Login session (`res.locals.user`). Note that `ADMIN_AUTHORISED_USERNAMES`/`ADMIN_AUTHORISED_ROLES` are still empty in every environment, so turning the feature on alone doesn't let anyone through the gate — one of those must also be populated per environment before the feature is actually usable there.

On a successful CRN search, `/admin/search` mints a normal entry in the same session store every citizen session already uses, marked with `previewedByAdmin` and a dedicated `adminPreviewSubject` (not the citizen `registeredUserDetails` field — see `server/auth/sessionStore.ts`). It's kept on its own cookie though (`adminPreviewSessionCookieName`, separate from the citizen `appSessionCookieName` — see `server/auth/cookies.ts`), so a preview can never collide with or overwrite a real citizen session sharing the same browser; `server/auth/currentUser.ts` still loads it into `res.locals.user` (preferring an active preview over an unrelated citizen session). Admin preview sessions are excluded from analytics (`server/routes/analytics.ts`) since they aren't real citizen usage. The AI assistant is unavailable during preview: its navigation link is hidden, direct visits to `/chat` redirect to the dashboard, and chat and feedback API requests are blocked.

Access is controlled by one of two gates, both applied in `server/routes/admin.ts`:

- **Role-based (`requireAdminRole`, the default)** — checks the admin's HMPPS Auth token for any role listed in `ADMIN_AUTHORISED_ROLES`.
- **Username allowlist (`requireAdminUsername`, temporary)** — checks the admin's HMPPS Auth username against `ADMIN_AUTHORISED_USERNAMES`. Enabled by setting `ADMIN_RESTRICT_BY_USERNAME=true`; switch it back to `false` to return to the role-based gate — no code changes needed. Intended for use while the admin cohort's role is still being agreed with the auth team.

### Testing HMPPS Auth locally (admin preview)

`docker-compose.yml` already defines an `hmpps-auth` container (the real HMPPS Auth server, `dev` Spring profile) on port 9090 — `.env.example` points `HMPPS_AUTH_URL`/`HMPPS_AUTH_EXTERNAL_URL` at it and ships `FEATURE_ADMIN_PREVIEW=true` and `ADMIN_RESTRICT_BY_USERNAME=true` by default, so this is the quickest way to exercise the admin sign-in flow end-to-end without needing anything registered against the real dev tenant. Note that pointing `HMPPS_AUTH_URL` at the local container affects *both* `AUTH_CODE_CLIENT_ID`/`SECRET` (admin sign-in) and `CLIENT_CREDS_CLIENT_ID`/`SECRET` (the system client every citizen-facing API call uses) — both clients below need to be registered in the same local container, and `PEOPLE_ON_PROBATION_API_URL` needs to point at an instance that trusts tokens issued by it.

1. Start it:

   ```bash
   docker compose up -d hmpps-auth
   ```

2. Register the admin sign-in client (authorization code grant). Visit [http://localhost:9090/auth/new-ui/clients/add](http://localhost:9090/auth/new-ui/clients/add) and sign in as the HMPPS Auth dev-seed superuser `AUTH_ADM` / `password123456`. Then:
   - Grant type: **Authorization code**
   - Client ID: e.g. `hmpps-people-on-probation-ui-admin`
   - Registered redirect URIs: `http://localhost:3000/admin/sign-in/callback` **only** — see the warning below before adding a second one
   - Approved scopes: `read,write`
   - Access token validity: `3600`
   - Jira number: any non-empty value

   Put the resulting client ID/secret in `AUTH_CODE_CLIENT_ID`/`AUTH_CODE_CLIENT_SECRET`.

   > **Don't register more than one redirect URI on this client.** This container's `/oauth/authorize` endpoint internally proxies to its own newer `/oauth2/authorize` endpoint, and that internal call starts failing with a `401` (surfaced to the browser as HMPPS Auth's generic "Access denied" page) the moment the client has two or more registered redirect URIs — confirmed by editing an unrelated, previously-working pre-seeded client to add a second URI and watching it break too. A single registered URI keeps sign-in working. This is also why the `redirect_uri` on the sign-out request (`authParameters` in `server/middleware/setUpAdminAuthentication.ts`) can't point at a nicer post-logout landing page locally — it would need a second registered URI, so it falls back to HMPPS Auth's own sign-in page instead.

3. Register the system client (client credentials grant), used for every citizen-facing People on Probation API call. Same add-client screen, different settings:
   - Grant type: **Client credentials**
   - Client ID: e.g. `hmpps-people-on-probation-ui-client-1`
   - No redirect URI needed
   - Approved scopes: `read,write`
   - Access token validity: `3600`
   - Jira number: any non-empty value

   Put the resulting client ID/secret in `CLIENT_CREDS_CLIENT_ID`/`CLIENT_CREDS_CLIENT_SECRET`. Verify it works with:

   ```bash
   curl -u '<client_id>:<client_secret>' -X POST 'http://localhost:9090/auth/oauth/token?grant_type=client_credentials'
   ```

   A `200` with an `access_token` in the body confirms the credentials are good.

   In both cases the secret is shown **once** on save — copy it immediately (use the "Duplicate" button on the client's view page to mint a fresh credential pair if you miss it). The container's database is in-memory (H2), so both clients are lost on every `docker compose down`/restart and need re-registering.

4. Set `ADMIN_AUTHORISED_USERNAMES=AUTH_ADM` (already in `.env.example`) and use the username gate (`ADMIN_RESTRICT_BY_USERNAME=true`), not the role gate, for local testing: granting a role to a user requires hitting hmpps-auth's role-management API, which delegates to `manage-users-api` — a service not included in this docker-compose stack, so that call 500s locally.

5. Visit [http://localhost:3000/admin/sign-in](http://localhost:3000/admin/sign-in) and sign in as `AUTH_ADM` / `password123456`. You should land on `/admin/search`.

If you hit HMPPS Auth's own "Access denied" page mid-flow despite following the above, check `docker logs hmpps-auth` for the actual cause rather than assuming your credentials are wrong — the generic page is shown for several unrelated failure types (see the redirect-URI warning in step 2).

## Analytics device details

Device details are counted anonymously once per successful sign-in, on `login_succeeded` or, for a new user's first sign-in, `registration_succeeded`. The server works them out from the headers of the One Login callback request (`/sign-in/callback`), so nothing is stored in the browser or in a session before sign-in, and the browser never collects or sends device details. Signed-out pages don't load the analytics script. Other registration events, session events and browser events never carry device details, and the analytics proxy strips any device fields a client sends.

The values are worked out in `server/utils/analyticsDevice.ts` and `server/utils/deviceInfo.ts`:

- Chrome, Edge and Samsung Internet give the real OS version and device model through the `Sec-CH-UA-Platform`, `Sec-CH-UA-Platform-Version` and `Sec-CH-UA-Model` Client Hints headers. Every response sends `Accept-CH: Sec-CH-UA-Platform-Version, Sec-CH-UA-Model` so Chromium includes them on later requests to the service, including the callback.
- Other browsers, or a Chromium browser that hasn't received `Accept-CH` yet, fall back to the user-agent string.

```json
{
  "os": { "name": "Android", "version": "14" },
  "browser": { "name": "Chrome" },
  "deviceModel": "Pixel 7a"
}
```

When a value isn't known, it's left out rather than sent as `null`. `deviceType` is an optional top-level field on `login_succeeded` and `registration_succeeded` only (`desktop`, `tablet`, `mobile` or `unknown`). Without a user-agent, `deviceType` is `unknown` and the other fields are left out. OS and browser names and device models are capped at 100 characters; OS versions at 50. Browser versions, screen/viewport dimensions and connection details are not sent.

### Browser detection capabilities

The table describes what's detected. Only the browser **name**, never its version, is sent with the sign-in.

| Scenario | `deviceType` | `os` | `browser` | `deviceModel` |
|---|---|---|---|---|
| iPhone, Safari, iOS 18 or earlier | `mobile` | `iOS` with version | `Safari` with version | `iPhone` |
| iPhone, Safari 26 or later | `mobile` | `iOS` with version, taken from Safari's version | `Safari` with version | `iPhone` |
| iPhone, Chrome, Firefox or Edge | `mobile` | `iOS` with real version | `Chrome` / `Firefox` / `Edge` with version | `iPhone` |
| iPad, default desktop mode (sends a Mac user-agent) | `desktop` | `macOS`, no version | `Safari` with version | none |
| iPad with an iPad user-agent, iPadOS 18 or earlier | `tablet` | `iPadOS` with version | `Safari` with version | `iPad` |
| iPad with an iPad user-agent, Safari 26 or later | `tablet` | `iPadOS` with version, taken from Safari's version | `Safari` with version | `iPad` |
| Android phone, Chrome, Edge or Samsung Internet | `mobile` | `Android` with real version | browser with version | real model, e.g. `Pixel 7a` |
| Android phone, Chrome, without Client Hints | `mobile` | `Android`, no version | `Chrome` with version | none |
| Android, browser with a full user-agent (e.g. older Samsung Internet) | `mobile` | `Android` with version | browser with version | model from the user-agent, e.g. `SM-A146B` |
| Android, in-app browser (Android WebView, e.g. a link opened from an email or messaging app) | `mobile` | `Android` with version | `Android WebView` with Chrome version | model from the user-agent, e.g. `SM-G960F` |
| Android phone, Firefox | `mobile` | `Android` with version | `Firefox` with version | none |
| Android tablet, Chrome | `tablet` | `Android` with real version | `Chrome` with version | real model, e.g. `SM-X710` |
| Windows, Chrome or Edge | `desktop` | `Windows`, version `10` or `11` | browser with version | none |
| Windows, Firefox | `desktop` | `Windows`, no version | `Firefox` with version | none |
| Mac, Chrome or Edge | `desktop` | `macOS` with real version | browser with version | none |
| Mac, Safari or Firefox | `desktop` | `macOS`, no version | browser with version | none |
| Chromebook | `desktop` | `ChromeOS` with the build's major number (no version without Client Hints) | `Chrome` with version | none |
| Linux | `desktop` | `Linux`, no version | browser with version | none |
| No user-agent | `unknown` | left out | left out | left out |

All versions are major versions only, for example `17` rather than `17.4`.

Ordinary page views still record `referrerPath` when the person came from another page of this service.

### Why some values are missing

- **No OS version:** browsers freeze the OS version in the user-agent, and we leave it out rather than record a wrong value. The frozen values are:
  - macOS is always 10_15_7;
  - Windows 11 says NT 10.0;
  - reduced Chrome on Android says "Android 10; K".
- **Safari 26 and later on iPhone and iPad** also freezes the OS version, at iOS 18. It sent 18_6 at first and 18_7 from later iOS 26 updates. We don't leave this one out. On iPhone and iPad, Safari is part of the OS and numbered with it (Safari 26 ships with iOS 26), so the OS version is taken from Safari's `Version/`:
  - any iOS 18 value next to Safari 26 or later is treated as frozen, so a future change to the frozen value is handled too;
  - a real iOS 18 device always sends Safari `Version/18`, so it keeps 18.
- **iPhone and iPad models:** Apple doesn't expose the exact model to websites, so only the family is recorded (`iPhone` or `iPad`).
- **Chrome, Firefox and Edge on iOS** aren't frozen. They send their own user-agent with the real iOS version, e.g. `OS 27_1`.
- **iPads in desktop mode** send a Mac user-agent. Only the browser's touch-point count tells them apart from a Mac, and that isn't sent in request headers, so they're recorded as a Mac.
- **No Client Hints:** Safari and Firefox never send them, and Chromium only sends the OS version and model after a response from the service has asked for them. The values then come from the user-agent alone.

## Documents

`/documents` lets a citizen view documents uploaded for their CRN (currently just a court order); `/admin/documents/upload` (behind the same admin gate as [Admin preview](#admin-preview-preview-as-user)) lets an admin search a CRN, pick a PDF, preview it locally with PDF.js, and confirm the upload. Both are gated behind `FEATURE_DOCUMENTS` (`false` unless set), independently of `FEATURE_ADMIN_PREVIEW` — either can be live without the other.

This app stays a pure BFF for documents: the People on Probation API owns the S3 bucket and mints every presigned URL (PUT for upload, GET for view) — this app never touches AWS directly, and PDF bytes flow straight between the browser and S3. The admin upload flow is a single continuous screen: nothing is persisted, in S3 or via the API, until the admin explicitly confirms, at which point the client presigns, PUTs directly to S3, then tells the API the upload succeeded (`server/routes/adminDocuments.ts`, `assets/js/lib/documents/uploadDocument.ts`).

`FEATURE_DOCUMENTS` depends on the People on Probation API's document endpoints and the S3 bucket/IRSA role provisioned via `cloud-platform-environments` — not every environment has both yet, so this stays off until each environment's infrastructure is ready.

## Requirement types

The requirement types shown with a user-friendly label (for example "Address your mental health" for nDelius main category `P`, Mental Health Treatment) are listed in `REQUIREMENT_TYPES` in `server/utils/requirementTypes.ts`. Each entry has its label, its nDelius main category codes, whether the detail page points to the court order ("Where to find details"), whether it has a "What this means" explanation, and whether it has a "Help with this requirement" panel. A code that isn't listed is shown under its nDelius description, with no explanation or help.

| Label | Codes | nDelius description | Court order link | Help |
|---|---|---|---|---|
| Wear a GPS tag | `RM59` | Location Monitoring (GPS Tagging) | Yes | Yes |
| Wear an alcohol tag | `T` | Alcohol Abstinence & Electronic Monitoring (AAMR) | Yes | Yes |
| Follow a curfew | `RM49` | Curfew (Electronic Monitored) | Yes | Yes |
| Community payback (unpaid work) | `W` | Unpaid Work | No | Yes (Community Campus) |
| Rehabilitation Activity Requirement (RAR) | `F` | Rehabilitation Activity Requirement (RAR) | No | No |
| Things you are not allowed to do | `R` | Prohibited Activity | Yes | Yes |
| Programme requirement | `RM38`, `7` | RAR/GAR Accredited Programmes; Court - Accredited Programme | No | No |
| Address your mental health | `P` | Mental Health Treatment | No | No |
| Address drug use | `G` | Drug Rehabilitation | No | No |
| Address alcohol use | `H` | Alcohol Treatment | No | No |
| Areas or places you must not enter | `X` | Exclusion | Yes | Yes |
| Address you must live in | `3` | Residential | Yes | Yes |

Every type has a "What this means" explanation. Requirements with main category code `RAR` (not `F`) are an administrative record created in MPOP and are never shown to the person (`ADMINISTRATIVE_RAR_CATEGORY_CODE` in `server/utils/categoryCodes.ts`).

- **To add a type:** add an entry to `REQUIREMENT_TYPES`.
- **To add or change an explanation:** edit or add `server/views/partials/requirement-explanations/<kind>.njk`, which holds only the explanation's content, and set `hasExplanation: true` for that type. A test fails if a type with an explanation has no template, or a template exists for a type without one.
- **To add or change help:** edit or add `server/views/partials/requirement-help/<kind>.njk` and set `hasHelp: true` for that type. The same test applies. The panel itself is the `helpPanel` macro (`server/views/macros/helpPanel.njk`) and is always shown at the bottom of the detail page.

The analytics tracking ID for each explanation is worked out from its kind, for example `requirement_detail_gps_tag_what_does_this_mean`.

Separately, `server/utils/categoryCodes.ts` lists the codes behind the appointments page's "Why this might happen" guidance: tag codes (requirement and licence condition) and codes for requirements whose appointments come from other providers.

## Sentence type explanations

The "What this means" explanation under the sentence type is chosen by the sentence's `typeCode` (the nDelius disposal type code, for example `327`), not by its name. `server/utils/sentenceCategories.ts` groups the codes into categories.

| Page | Categories explained |
|---|---|
| `/licence` (sentence type) | Standard determinate, extended determinate, life (including IPP), special custodial |
| `/requirements` (order type) | Community order, suspended sentence order |

Each page only shows its own categories. To add or change an explanation, edit or add `server/views/partials/sentence-type-explanations/<category>.njk` and add the category to that page's list in `CATEGORIES_WITH_EXPLANATION`.

The sentence type itself is shown as nDelius describes it, except that the requirements page removes an "SA2020 " prefix, and the licence page removes an "ORA " or "SA2020 " prefix and anything in brackets at the end (for example "ORA Adult Custody (not PSS)" shows as "Adult Custody").

## Requirement progress

Each requirement's progress bar (`toRequirementView` in `server/routes/requirements.ts`) is worked out from whatever data nDelius has for it, using the first rule that applies:

| # | Data available | Progress shown |
|---|---|---|
| 1 | A required amount and a completed amount | Counted: completed ÷ required, with completed capped at required |
| 2 | Unpaid work or RAR, with a required amount but no completed amount | Counted from 0 |
| 3 | Start and end dates | Dates: how far today is between the start and end dates |
| 4 | A required length of time (days, weeks, months or years) and an actual start date, but no end date | Estimated: dates up to an estimated end (actual start + required), never above 99% |
| 5 | Anything else | No progress bar, details only |

Unpaid work and RAR are done an hour or a day at a time, so a missing completed amount means none done yet (`countsProgress` in `server/utils/requirementTypes.ts`). For every other type, such as a tag worn for 120 days or a 12-month mental health requirement, the required amount is how long the requirement lasts, so without a completed amount the dates are used, whatever the unit.

The estimate (rule 4) assumes the requirement runs without a break from its actual start, so:
- it is only used with an actual start date, not an expected or imposed one, as the requirement may not have begun
- the estimated end isn't shown as the end date
- it stops at 99%, and hides the remaining time once the estimated end has passed, because only nDelius (an actual end date) can say a requirement has ended

`estimateEndDate` in `server/utils/utils.ts` works out the estimated end, counting the start day: 120 days from 11 February ends on 10 June. Hours aren't a length of time, so they're never estimated.

RAR's "Days completed" and "Maximum days on order" block is used only when RAR has a day count. A RAR measured by dates uses the general progress section.

"Time required" always shows the court-ordered amount (for example "12 months") when there is one, even when the bar is based on the dates.

Dates used (rule 3):
- **Start:** `actualStartDate`, then `expectedStartDate`, then `imposedDate`.
- **End:** `actualEndDate`, then `expectedEndDate`. A requirement that ended early shows its real end date and reaches 100% on that date.

The "Progress and achievements" page (`/progress`) totals unpaid work hours and RAR days from the same values, so its figures match the requirement detail pages.

## Application pages

| Path | Description |
|---|---|
| `/` | Home — next appointment, missed appointment, and order progress summary. Always the landing page for signed-in users |
| `/home` | Redirects to `/`. Kept so links saved while this was home still work |
| `/chat` | Full-screen chatbot, when the chatbot is live. Reached from the AI assistant item in the service navigation |
| `/welcome` | "Welcome to your online probation account", shown after sign-in on a first visit or after 30 days away |
| `/appointments` | Appointments and activities (upcoming and past tabs) |
| `/progress` | Progress and achievements — attended appointments, unpaid work hours, achieved goals and RAR days |
| `/goals` | Goals in the sentence plan (current, future and achieved tabs) |
| `/requirements` | Order requirements and charge details |
| `/requirements/:slug` | A single requirement's progress and details (see [Requirement progress](#requirement-progress)) |
| `/licence` | Your sentence and licence: sentence details, progress and licence conditions, for people on licence (when `FEATURE_LICENCE` is on) |
| `/licence/standard-conditions` | Standard licence conditions from the person's CVL licence, in CVL's wording and order |
| `/licence/specific-conditions` | The groups the person's additional licence conditions fall into (by CVL code, in the order CVL returns them), plus bespoke conditions if they have any |
| `/licence/specific-conditions/<group>` | One group's additional licence conditions, numbered as on the licence document (e.g. "7. (a)"): the number is the CVL category's place in the response, the letter the condition's place within its category |
| `/probation-officer` | Probation officer name, and the office's phone number, address and a link to more details |
| `/probation-agreement` | Probation agreement |
| `/feedback` | Give feedback about probation accounts |
| `/details` | Personal, contact, and emergency contact details |
| `/documents` | Documents uploaded for the citizen's CRN (see [Documents](#documents)) |
| `/documents/:id` | "Sensitive information" interruption page shown before any document is opened |
| `/documents/:id/view` | View a single document, rendered with PDF.js |
| `/admin/search` | Admin "preview as user" — search a CRN and start/end a preview session (see [Admin preview](#admin-preview-preview-as-user)) |
| `/admin/documents/upload` | Admin document upload — search a CRN, preview, and confirm a document upload (see [Documents](#documents)) |

## Running tests

### Unit tests

```bash
npm run test
```

### Type checking

```bash
npm run typecheck
```

### Linting

```bash
npm run lint
```

Auto-fix lint issues:

```bash
npm run lint-fix
```

### Integration tests (Playwright)

Start the test dependencies (WireMock stubs):

```bash
docker compose -f docker-compose-test.yml up
```

Start the app in feature-test mode:

```bash
npm run start-feature
```

On first run, install Playwright browsers:

```bash
npm run int-test-init:ci
```

Run integration tests headlessly:

```bash
npm run int-test
```

Run with the Playwright UI:

```bash
npm run int-test-ui
```

## Security

Our security policy is available [here](https://github.com/ministryofjustice/hmpps-people-on-probation-ui/security/policy).

Pre-commit hooks (via [prek](https://prek.j178.dev/cli/)) scan staged files for secrets before every commit. These are set up automatically as part of `npm run setup`. See the [precommit hooks docs](https://github.com/ministryofjustice/hmpps-typescript-lib/tree/main/packages/precommit-hooks) for guidance on handling false positives.

## Change log

A changelog for the service is available [here](./CHANGELOG.md).
