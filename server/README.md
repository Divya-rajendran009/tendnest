# TendNest API

Backend for TendNest: booking home services (cleaning, cooking, laundry, repairs) and **Help Nearby**, where anyone can post a task with the price they'll pay and verified helpers close by accept it, Uber-style.

- **Stack:** Node.js 24+ (runs TypeScript directly, no build step), [Hono](https://hono.dev), PostgreSQL 15+ with PostGIS, Zod.
- **Realtime:** Server-sent events fed by Postgres `LISTEN/NOTIFY`, so it works across several API instances without Redis.
- **Tests:** 91 automated tests against a real database and a real HTTP server (`npm test`).

## Run it locally

You need Node 24+ and PostgreSQL with PostGIS ([Postgres.app](https://postgresapp.com) on macOS includes it).

```bash
cd server
npm install
cp .env.example .env        # then put a long random value in OTP_SECRET
createdb tendnest_dev
npm run migrate             # creates the tables
npm run seed                # service catalogue + example city zones
npm run dev                 # http://localhost:4000
```

To get an admin account: log in once with your number, then run `npm run make-admin -- 98xxxxxxxx`. That logs you out; log in again. An admin's login codes are shown only in the server log, never on screen, so nobody can log in as your admin on a test server that's online.

The website in the project folder talks to this API. Only browsers from the addresses in `CORS_ORIGINS` can call it (default `http://localhost:3000`, the website's dev address).

In development, login codes are not sent by SMS. They are printed in the server log and returned as `devCode` in the response (except for admins). Payments succeed instantly and no money moves. **The server refuses to start with these settings when `NODE_ENV=production`.**

### Tests

```bash
npm test          # creates the tendnest_test database if needed
npm run typecheck
```

Set `TEST_DATABASE_URL` to use a different test database. Set `TEST_LOGS=1` to see server logs while testing.

## How a job works

Both bookings and help requests are **jobs** and follow one lifecycle:

```
pending_payment ──pay──▶ searching ──helper accepts──▶ assigned ──▶ arrived ──start code──▶ in_progress ──▶ completed
       │                    │  ▲                          │            │
       │                    │  └──── helper hands back ───┘            │
       └─ expires ──────────┴─ expires / customer cancels ─────────────┘──▶ expired / cancelled (refund queued if paid)
```

- **Payment first.** Helpers see a job only after it is paid, so nobody travels for a job that won't be paid.
- **Dispatch.** On payment, every verified, online helper within 5 km who has the needed skill and a location from the last 5 minutes gets a notification. Helpers can also pull `GET /v1/helper/jobs/nearby`.
- **First to accept wins.** Acceptance locks the job row. When many helpers tap Accept at once, exactly one gets it (tested with 6 at once).
- **No double booking.** A database constraint stops a helper from holding two jobs whose time windows overlap, even under concurrent requests.
- **Start code.** The customer's app shows a 4-digit code. The helper must enter it to start, which proves they are physically there. Five wrong tries lock the job.
- **Privacy.** Before accepting, helpers see distance, task and earnings, but not the address or phone. Phones and live location are shared only while the job is active.
- **Expiry.** Unpaid jobs expire after 30 minutes. Paid jobs nobody accepts expire after `HELP_REQUEST_TTL_MINUTES` (or at the booked time) and are marked `refund_pending`.

### Help Nearby pricing

The customer sets the **offer** (what the helper earns) and an optional **item budget** (money for things the helper buys, such as groceries). The platform fee is added on top, so **the helper keeps 100% of the offer**. At completion the helper enters what they actually spent; the unused budget is shown as `itemRefund` for the customer.

Total = offer + item budget + max(`MIN_PLATFORM_FEE`, `PLATFORM_FEE_PERCENT`% of offer). Each zone has a minimum offer (₹49 by default) so helpers are paid fairly. If nobody accepts, the customer can **raise the offer**. The extra amount is paid first, then the job goes back out to helpers.

### Safety rules for requests

Requests mentioning weapons, narcotics or alcohol are refused. **Asking a helper to buy and carry petrol or diesel is refused by default.** Carrying loose fuel in bottles or cans is restricted in India, and it is a fire risk. "Push or tow my vehicle to the fuel station" is allowed. You can switch this on with `ALLOW_FUEL_ERRANDS=true`, but get legal advice first. See `src/lib/policy.ts`.

## API

All endpoints are under `/v1`, and all bodies are JSON. **All money is an integer number of paise** (₹249 = `24900`). Send `Authorization: Bearer <token>` where marked 🔒.

Errors look like `{"error": {"code": "offer_too_low", "message": "Human-readable text", "details": ...}}`. Show `message` to the user, and branch on `code`.

### Login

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/auth/otp/request` | `{phone}` | Any Indian format or E.164. 5 codes per number per hour. |
| POST | `/auth/otp/verify` | `{phone, code}` | Returns `{token, user, isNewUser}`. 5 wrong tries lock the code. |
| POST | `/auth/logout` 🔒 | | Ends this session. |
| GET | `/me` 🔒 | | The user, plus their helper status if they have one. |
| PATCH | `/me` 🔒 | `{name}` | |
| POST | `/me/delete` 🔒 | `{confirm: true}` | Deletes the account: erases the phone number, name, helper profile, sessions, notifications and, on their own requests, the address, exact location, notes and Help Nearby titles. Keeps each job's code, dates, amounts and star ratings without personal details. `409 open_jobs` while a request or job is still open; `409 payout_pending` while a helper has earnings not yet paid out. |

### Catalogue and coverage

| Method | Path | Notes |
|---|---|---|
| GET | `/config` | Fee rules, whether fuel errands are allowed, whether the server is in test mode, and the active zones with their centre, radius and minimum offer. The website reads this at start-up. |
| GET | `/services` | Active services with prices, and the Help Nearby categories. |
| GET | `/zones/lookup?lat=&lng=` | `{available, zone}`. Use this to show "coming soon" outside service areas. |

### Customers

| Method | Path | Body |
|---|---|---|
| POST | `/bookings` 🔒 | `{items:[{serviceId, quantity}], when:"now"\|"scheduled", scheduledFor?, address, lat, lng, notes?}` |
| POST | `/help-requests` 🔒 | `{category:"errand"\|"roadside"\|"odd_job", title, description?, offer, itemBudget?, estimatedMinutes?, address, lat, lng}` |
| POST | `/jobs/:id/pay` 🔒 | Returns `{job, checkout}`. `checkout` is `null` when the payment already went through. |
| POST | `/jobs/:id/raise-offer` 🔒 | `{offer}`. Help requests only, before a helper accepts. |
| POST | `/jobs/:id/cancel` 🔒 | `{reason?}`. Allowed until the job starts. |
| POST | `/jobs/:id/review` 🔒 | `{rating: 1-5, comment?}`. Either side, after completion. |
| GET | `/jobs?as=customer\|helper` 🔒 | My jobs, newest first. |
| GET | `/jobs/:id` 🔒 | Customer, assigned helper or admin. Each sees a different view. Includes `myReview` (your own rating, or `null`) so the app doesn't ask twice. |

### Helpers

| Method | Path | Body |
|---|---|---|
| POST | `/helper/apply` 🔒 | `{skills:[...], bio?}`. Skills: cleaning, cooking, laundry, plumbing, electrical, carpentry, errands, roadside, odd_jobs. Adding a new skill sends a verified profile back to review. |
| GET | `/helper/profile` 🔒 | Status, skills, rating, completed jobs. |
| POST | `/helper/presence` 🔒 | `{online, lat?, lng?}`. Only verified helpers can go online. |
| POST | `/helper/location` 🔒 | `{lat, lng}`. Send every 10–30 s while online. The customer sees it live during a job. |
| GET | `/helper/jobs/nearby` 🔒 | Open jobs nearby, nearest first. |
| POST | `/jobs/:id/accept` 🔒 | |
| POST | `/jobs/:id/release` 🔒 | Hand the job back, before arriving only. |
| POST | `/jobs/:id/arrived` 🔒 | |
| POST | `/jobs/:id/start` 🔒 | `{code}`, the customer's 4-digit start code. |
| POST | `/jobs/:id/complete` 🔒 | `{itemCost?}`, required when the job has an item budget. |

### Notifications and live updates

| Method | Path | Notes |
|---|---|---|
| GET | `/notifications?after=&limit=` 🔒 | Without `after`: latest first. With `after`: everything since that id (to catch up after reconnecting). |
| POST | `/notifications/read` 🔒 | `{upToId}` |
| GET or POST | `/events` 🔒 | Server-sent events stream: `ready`, `job_available`, `job_assigned`, `helper_arrived`, `job_started`, `job_completed`, `job_cancelled`, `helper_released`, `job_expired`, `helper_verified`, `helper_location`. Read it with `fetch` streaming, because the browser's `EventSource` cannot send the Authorization header. The app uses POST, because some hosts hold back streamed GET responses. |

### Admin 🔒 (admins only)

| Method | Path | Notes |
|---|---|---|
| GET | `/admin/helpers?status=pending` | Applications to review. |
| POST | `/admin/helpers/:userId/verify` | Verify only after ID, police and skill checks are done. |
| POST | `/admin/helpers/:userId/suspend` | Takes them offline immediately. |
| POST | `/admin/zones` | `{slug, name, lat, lng, radiusKm, currency?, timezone?, minHelpOffer?}`. Opens a new area. |
| GET | `/admin/jobs?status=` | Latest 200 jobs. |

Health checks: `GET /health` (process is up) and `GET /ready` (database and realtime listener are connected).

## Put it online (DigitalOcean, Bangalore)

`.do/app.yaml` describes the whole setup for DigitalOcean App Platform: one always-on server built from `server/Dockerfile`, and a managed PostgreSQL 17 database with daily backups. Every merge to `main` updates the server. The database is migrated first, and if that fails the old version keeps running.

It runs in **test mode** until real SMS and payment providers are connected: login codes show on screen (admins' only in the log) and payments are simulated. Use it with testers, not real customers, and don't share its logs: they contain phone numbers and codes.

The database and server cost money from the moment they are created (about $20 a month at December 2026 prices). With DigitalOcean's `doctl` command signed in, and GitHub connected to DigitalOcean:

1. Create the database: `doctl databases create tendnest-db --engine pg --version 17 --region blr1 --size db-s-1vcpu-1gb --num-nodes 1 --wait`
2. Copy `.do/app.yaml` somewhere outside the repository and replace `SET-WHEN-CREATING` with a long random value (`.env.example` shows how to make one). Never commit it. The server refuses to start without it.
3. Create the server: `doctl apps create --spec <your copy> --wait`
4. Check `https://<address>/ready`, then check that live updates arrive at once: `curl -N -X POST -H "Authorization: Bearer <token>" https://<address>/v1/events` should print `event: ready` immediately. If it doesn't, add your own domain and set `disable_edge_cache: true` in the spec. Until then the app falls back to refreshing every 20 seconds or so.
5. Set the GitHub repository variable `APP_API_URL` to the address, so new test apps use it.
6. Make an admin in the server's **Console** tab: `npm run make-admin -- 98xxxxxxxx`

## Code map

```
migrations/001_init.sql      tables, constraints (no double booking, money totals), indexes
src/main.ts                  starts the server, expiry sweeper (every 30 s), graceful shutdown
src/app.ts                   middleware: request ids, security headers, CORS, body limit, rate limits, errors
src/config.ts                every setting, validated; refuses dev-only providers in production
src/modules/auth             phone OTP login, sessions (only token hashes are stored)
src/modules/jobs             bookings, help requests, payment, dispatch, accept/arrive/start/complete, cancel, reviews, expiry
src/modules/helpers          helper applications, online/offline, location, nearby jobs
src/modules/notifications    inbox + SSE stream
src/modules/admin            helper verification, zones, job list
src/lib/policy.ts            what can't be requested (weapons, narcotics, alcohol, fuel errands)
src/providers                SMS and payment adapters (development versions only, for now)
src/realtime/events.ts       Postgres LISTEN/NOTIFY fan-out
```

## Before real customers: what still has to be built

These need accounts or decisions that only the business can make, so they are not built yet:

1. **SMS/WhatsApp OTP provider.** In India, SMS needs DLT registration (MSG91, Gupshup and others). Implement `SmsProvider` in `src/providers/sms.ts`.
2. **Payments: Razorpay with Route** (or Cashfree Easy Split), so money is collected and split to helpers through a licensed payment aggregator, not held by you. Implement `PaymentProvider` (create an order, then a signature-verified webhook that confirms payment), plus a refund worker for `refund_pending` jobs and a payout worker for `payout_status = 'pending'`.
3. **Push notifications** (Firebase Cloud Messaging) so helpers hear about jobs while the app is closed. Add a device-token table and send next to `notifyUsers`.
4. **Masked calling** (Exotel or Knowlarity) instead of showing real phone numbers.
5. **Helper KYC:** Aadhaar/DigiLocker identity, police verification and a skills test, recorded before an admin taps Verify.
6. **SOS button and trip sharing** for both sides, and a support/dispute flow.
7. **Shared rate limiting** (Redis or Postgres) once you run more than one API instance.
