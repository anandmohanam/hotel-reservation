# Hotel Reservation & Front Desk Management System

A full-stack app for running a single hotel. Guests browse rooms, search availability, book and cancel stays. Staff manage room types and inventory, handle reservations, and check guests in and out.

**Stack:** MongoDB · Express 5 · React 19 · Node.js, all in TypeScript (strict).

```
.
├── backend/    Express + Mongoose REST API, business rules, tests
└── frontend/   React (Vite) guest site + staff dashboard
```

---

## 1. Running it

**Requirements:** Node.js 20 or newer (tested on 24) and npm. You don't need to install MongoDB for local development.

### Quick start (no MongoDB install)

```bash
# Terminal 1 – API on http://localhost:4100
cd backend
npm install
cp .env.example .env          # defaults work for local development
npm run dev:local             # starts a local MongoDB replica set on :27017, seeds data, runs the API

# Terminal 2 – web app on http://localhost:5174
cd frontend
npm install
npm run dev
```

Open http://localhost:5174.

| Account | Email | Password |
|---|---|---|
| Staff (admin) | `admin@hotel.local` | value of `SEED_ADMIN_PASSWORD` in `.env` |
| Guest (demo) | `guest@hotel.local` | `guest12345` |

`dev:local` downloads a MongoDB binary on first run (about 100 MB). It keeps its data in `backend/.mongo-data/`, so the data **survives restarts**. Seeding only adds what is missing. To start from an empty database, stop the API and delete that folder.

**Viewing the data in MongoDB Compass:** while `dev:local` is running, connect with

```
mongodb://127.0.0.1:27017/?replicaSet=rs0&directConnection=true
```

and open the `hotel` database. `dev:local` uses port 27017 by default. **If that port is taken (for example by a MongoDB installed as a service), it automatically uses the next free port (27018, …)** and keeps that port's data in its own folder (`.mongo-data-27018`). It prints the matching Compass connection string on startup. To pin a port, set `LOCAL_DB_PORT` in `.env`. `npm run seed` is only for a separate MongoDB; `dev:local` seeds itself. Stop `dev:local` with **Ctrl+C** so the database shuts down cleanly.

### With a real MongoDB (persistent)

Bookings use multi-document transactions, so MongoDB **must run as a replica set**. A MongoDB Atlas cluster or a local `mongod --replSet rs0` both work. A single standalone `mongod` does not: the API refuses to start and tells you so.

**MongoDB installed as a Windows service** runs standalone by default. Convert it once, from an **Administrator** PowerShell in `backend/`:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\enable-replica-set.ps1
```

The script backs up `mongod.cfg`, enables `replication: replSetName: rs0`, restarts the service and runs the equivalent of `rs.initiate()`. It is safe to re-run. If the config is already set, `npm run db:init-replset` (no admin needed) does just the initiate step. Compass then connects with `mongodb://127.0.0.1:27017/?replicaSet=rs0`.

```bash
cd backend
# set MONGODB_URI in .env, e.g. mongodb://127.0.0.1:27017/hotel?replicaSet=rs0
npm run seed      # idempotent: creates the admin user, demo guest and sample room types
npm run dev       # or: npm run build && npm start
```

### Tests

```bash
cd backend
npm test
```

The tests start their own throw-away in-memory replica set. They never touch your `.env` database. See [§8](#8-testing).

### Other scripts

| Where | Command | What it does |
|---|---|---|
| backend | `npm run typecheck` | `tsc --noEmit` over src and tests |
| backend | `npm run build && npm start` | compiled production build |
| frontend | `npm run build` | type-check and production bundle |
| frontend | `npm run lint` | ESLint |

### Environment variables

Every variable is documented in `backend/.env.example` and `frontend/.env.example`. Those files contain placeholders only. `.env` files are git-ignored. The backend validates its environment at startup with zod and refuses to boot on invalid values (for example an unknown currency code).

---

## 2. Architecture

```
Browser ──► Vite dev server (/api proxy) ──► Express API ──► MongoDB replica set
             React + TanStack Query           stateless instances, cookie sessions in MongoDB
```

### Backend layers (`backend/src`)

| Folder | Responsibility |
|---|---|
| `routes/` | URL → middleware → controller wiring. Auth and role guards are applied here. |
| `controllers/` | Thin HTTP adapters. `validated()` hands each one parsed, typed input, and the controller calls a service. |
| `validation/` | zod schemas for body, query and params. Typed inputs are inferred from them. |
| `services/` | All business rules: availability, pricing, lifecycle, inventory, authorization by ownership. |
| `models/` | Mongoose schemas and indexes. |
| `db/` | Connection, index creation, and the `runInTransaction` helper with bounded retry. |
| `middleware/` | Session auth + CSRF, role checks, validation, rate limiting, security headers, load shedding, error → JSON mapping. |
| `types/` | Domain types and the API contract (`types/api.ts`). |
| `utils/` | Date-only maths, money (integer cents), pagination, errors, logger. |

Every response has the same shape:

```jsonc
{ "success": true,  "data": ..., "meta": { "page": 1, "limit": 10, "total": 42, "totalPages": 5 } }
{ "success": false, "error": { "code": "ROOM_UNAVAILABLE", "message": "...", "details": {...} }, "requestId": "..." }
```

Status codes: `400` validation · `401` unauthenticated · `403` forbidden · `404` not found · `409` business conflict (unavailable, invalid transition, duplicate) · `422` idempotency key reused with a different payload · `429` rate limited · `503` busy, retry (includes `Retry-After`).

### Frontend (`frontend/src`)

- `api/client.ts` is the single fetch wrapper. It sends the session cookie and the CSRF header, unwraps the response envelope and throws a typed `ApiError` carrying the server's error code. `api/endpoints.ts` has one typed function per endpoint.
- **TanStack Query** handles all server state: caching, loading and error states, and invalidation after mutations.
- `components/` holds reusable pieces: `QueryState`/`Spinner`/`ErrorState`/`EmptyState`/`Alert`, `Pagination`, `StayForm`, `RoomCard`, `ReservationSummary`, `StatusBadge`, and the layouts and route guards.
- `pages/guest/*` and `pages/staff/*` are the screens. Filters, page numbers and stay dates live in the URL, so views can be bookmarked and survive a reload.
- **No business logic in components.** Price, nights and availability come from `GET /availability/quote`. Whether a guest can cancel comes from the server-computed `canCancel`. The status buttons staff see come from the server's `allowedTransitions`. The route guards only improve the experience; the API enforces every rule.

The API types are mirrored in `frontend/src/types/api.ts`, because the project is limited to two folders and has no shared package. With a monorepo I would move them into a shared `types` package, or generate them from an OpenAPI spec.

### API overview

| Method & path | Who | Purpose |
|---|---|---|
| `POST /api/auth/register` · `POST /api/auth/login` · `GET /api/auth/me` | public / user | Auth. Registration always creates a **guest**. |
| `GET /api/room-types` · `GET /api/room-types/:id` | public | Active room types (paginated, sortable) |
| `GET /api/availability?checkIn&checkOut&guestCount&roomCount&page&limit` | public | Availability over the whole date range |
| `GET /api/availability/quote?roomTypeId&…` | public | Server-calculated nights, total and availability |
| `POST /api/reservations` (header `Idempotency-Key`) | guest | Create a reservation |
| `GET /api/reservations/mine` · `GET /api/reservations/:id` · `POST /api/reservations/:id/cancel` | owner | Own reservations |
| `GET /api/staff/dashboard` | staff | Summary counts |
| `GET/POST /api/staff/room-types`, `PATCH /:id`, `PATCH /:id/status`, `PATCH /:id/inventory` | staff | Room management |
| `GET /api/staff/reservations?status&dateField&from&to&q&sort&page&limit` · `GET /:id` · `PATCH /:id/status` | staff | Reservation management |
| `GET /api/staff/front-desk/arrivals` · `GET /in-house` · `POST /:id/check-in` · `POST /:id/check-out` | staff | Front desk |
| `GET /health/live` · `GET /health/ready` | infra | Liveness and readiness (readiness pings the DB) |

---

## 3. Data model

| Collection | Key fields | Notes |
|---|---|---|
| `users` | name, email (unique, lower-case), passwordHash (bcrypt, `select:false`), role `guest\|staff\|admin`, timestamps | |
| `roomtypes` | name (unique, case-insensitive), description, capacity (per room), facilities[], pricePerNightCents, totalInventory, isActive, imageUrl, timestamps | Money is stored as **integer cents** to avoid floating-point errors. |
| `reservations` | reference `HR-XXXXXXXX` (unique), guest, guestName/guestEmail (snapshot), roomType, roomTypeName, checkIn, checkOut, nights, guestCount, roomCount, **pricePerNightCents (snapshot)**, totalAmountCents, currency, status, specialRequests, idempotencyKey, statusHistory[], timestamps | Guest and room names are copied in so staff search and lists need no `$lookup`. |
| `roomnights` | roomType, date, booked, version | **Inventory ledger:** one row per (room type, night) that has bookings. This is the concurrency boundary (§5). |

Dates are calendar dates: `"2026-12-01"` is stored as `2026-12-01T00:00:00Z`. A stay occupies the nights `[checkIn, checkOut)`, so a check-out day can be another guest's check-in day. "Today" is computed in the `HOTEL_TIMEZONE` time zone.

### Indexes and why

| Index | Serves |
|---|---|
| `users {email:1}` unique | login lookup, duplicate-registration guard |
| `roomtypes {name:1}` unique, collation strength 2 | no duplicate names that differ only by case |
| `roomtypes {isActive:1, pricePerNightCents:1, _id:1}` | guest catalogue and availability search (filter on active, sort by price) |
| `roomnights {roomType:1, date:1}` **unique** | the upsert key for the ledger, and range scans per room type. Correctness depends on this index. |
| `roomnights {date:1, roomType:1}` | availability aggregation over a date range |
| `reservations {reference:1}` unique | front-desk lookup by reference |
| `reservations {guest:1, createdAt:-1, _id:-1}` | "My reservations", newest first, stable order |
| `reservations {guest:1, idempotencyKey:1}` unique, partial (only where a key is set) | duplicate-submit protection |
| `reservations {status:1, checkIn:1, _id:1}` | arrivals, pending counts, status + check-in filters |
| `reservations {status:1, checkOut:1, _id:1}` | departures and in-house list |
| `reservations {createdAt:-1, _id:-1}`, `{checkIn:1, _id:1}` | default staff sort and date-range filters without a status |
| `reservations {guestEmail:1}` | staff search by email prefix (anchored regex `^…` uses the index) |

Indexes are created explicitly at startup (`ensureIndexes()`). The app doesn't rely on background autoIndex, because the unique ledger and idempotency indexes are needed for correctness, not just speed.

---

## 4. Business rules (all enforced on the server)

- **Dates:** check-in can't be in the past (in hotel time). Check-out must be after check-in. Stays are at most 30 nights. Check-out can be at most 365 days ahead (the booking horizon). Impossible dates such as `2027-02-30` are rejected.
- **Capacity:** `guestCount ≤ capacity × roomCount`. Up to 5 rooms per reservation.
- **Price:** `total = pricePerNightCents × nights × roomCount`, calculated in `utils/pricing.ts` from the price read **inside the booking transaction** and copied into the reservation. Any price, total, status or guest the client sends is ignored, because zod strips unknown keys. A test sends `totalAmountCents: 1` and `status: 'CheckedIn'` to prove this. Later price changes don't affect existing reservations.
- **Ownership:** guests can read and cancel only their own reservations (`403` otherwise). Staff can access all of them. Identity and role come only from the server-side session. Registration can never set a role.
- **Lifecycle:**

  ```
  Pending ──► Confirmed ──► CheckedIn ──► CheckedOut
     │            │
     └────────────┴──► Cancelled
  ```

  | Transition | Who | Extra condition |
  |---|---|---|
  | Pending → Confirmed | staff | — |
  | Pending/Confirmed → Cancelled | guest | only up to the **day before** arrival |
  | Pending/Confirmed → Cancelled | staff | any time before check-in (e.g. no-shows) |
  | Confirmed → CheckedIn | staff | `checkIn ≤ today < checkOut` |
  | CheckedIn → CheckedOut | staff | — (an early departure releases the unused nights) |

  Anything else returns `409 INVALID_STATUS_TRANSITION`. Each change is recorded in `statusHistory` with the time, the actor and an optional note.
- **Inventory:** cancelling or checking out early returns rooms to the ledger. Inventory can't go below the rooms already booked on any upcoming night (`409 INVENTORY_BELOW_BOOKED`), and the ledger can never go negative.

### Confirmation policy

**Inventory is reserved atomically when the reservation is created, so a Pending reservation already holds its rooms.** Pending means the reservation is waiting for the hotel's approval (for example, checking payment or ID). Confirming therefore can never overbook. To skip manual approval, set `AUTO_CONFIRM_RESERVATIONS=true`, and new reservations start as Confirmed.

*Trade-off:* a Pending reservation that is never acted on blocks its rooms. In production I would add an expiry for Pending holds: a scheduled job that cancels Pending reservations older than N hours through the same transition code.

### Availability algorithm

The rooms free for a stay equal `totalInventory − max(booked over each night in [checkIn, checkOut))`. The bottleneck is the busiest night. This needs one aggregation over at most `nights × roomTypes` ledger rows, however many reservations exist. Search filters by capacity in the database before paginating. The numbers shown in search are a **snapshot**; the authoritative check runs again, atomically, when the reservation is created.

---

## 5. Simultaneous bookings and consistency

**Problem.** Two guests click "Book" on the last room for overlapping nights at the same moment. A plain "check availability, then insert" lets both through.

**Approach: per-night counters, changed only by conditional updates inside a MongoDB transaction** (`services/inventory.service.ts`, `services/reservation.service.ts`).

```
runInTransaction(session => {                       // snapshot read concern, majority write concern
  roomType = findById(...)                          // price, capacity, inventory, active flag
  upsert roomnights {roomType, date} for each night // $setOnInsert booked:0 (unique index)
  updateMany(
    { roomType, date in [checkIn, checkOut), booked <= totalInventory - roomCount },
    { $inc: { booked: roomCount } })
  if modifiedCount !== nights  -> throw 409 ROOM_UNAVAILABLE   // abort rolls back the partial increments
  insert reservation (price snapshot, total, status, idempotencyKey)
})
```

**Why this is safe.**
- **The ledger rows are the consistency boundary.** Two transactions that increment the same `(roomType, night)` row write the same document. MongoDB lets only one commit. The other gets a `WriteConflict`, which carries the `TransientTransactionError` label.
- On a write conflict, `runInTransaction` **re-runs the whole callback against fresh data**. The `booked <= total − roomCount` condition is then checked against the committed count, so the losing request either fits (rooms remain) or gets a clean `409`.
- The booking is **all or nothing**. The ledger increments and the reservation insert commit together, or neither does. A test checks that a rejected multi-night request leaves no partial increments behind.
- **The counter can't go negative.** Releases use the filter `booked >= roomCount` and abort if the number of rows changed doesn't match.
- **Status changes are idempotent.** `findOneAndUpdate({_id, status: <expected>})` inside the transaction means two simultaneous cancellations release inventory once. The second gets `409`, and a test covers this.
- **Inventory reductions vs. in-flight bookings.** A booking reads `totalInventory` from its snapshot. If staff lower the inventory at the same moment, the booking might use the old value. To prevent that, the inventory-reduction transaction also writes (bumps `version` on) every ledger row in the booking horizon (today to today+366). Any booking it races with is then writing the same documents, and one of the two is forced to retry with fresh data.

**What the losing request receives.**
- `409 ROOM_UNAVAILABLE` with `details.unavailableNights: ["2026-12-02", …]`. The UI shows the message and refreshes the quote.
- In the rare case that retries run out (6 attempts with jittered exponential backoff, capped at 400 ms), the response is `503 BUSY_RETRY_LATER` with `Retry-After: 1`. Retries are bounded on purpose: the driver's own `withTransaction` retries for up to 120 s, which would hold HTTP requests far too long.

**Duplicate requests and safe retries.** The frontend sends an `Idempotency-Key` (a UUID per booking attempt) with every booking. A double-click or network retry with the same key returns the **original** reservation (`200`, header `Idempotent-Replayed: true`) instead of creating a second one. If two requests with the same key race, the unique `{guest, idempotencyKey}` index decides the winner, and the loser returns the winner's reservation. Reusing a key with a different payload returns `422`.

**Assumptions and limitations.**
- MongoDB must be a **replica set** (transactions and majority writes). Atlas and the in-memory dev and test setups are replica sets.
- The unique `{roomType, date}` index must exist. It's created at startup.
- **Popular nights are a hotspot.** All bookings for the same room type and night serialize on one document. For one hotel this is a non-issue (only a few writes per second at peak). At much larger scale you would shard the ledger by `roomType`, or hand out inventory per room rather than per counter.
- Deactivating a room type is not serialized against in-flight bookings: a booking already inside its transaction may still complete. This is acceptable, because deactivation doesn't invalidate existing reservations.
- The session stores the role at sign-in, so a role change takes effect at the next login. Sessions expire after `SESSION_TTL_HOURS` (8h), or after `SESSION_IDLE_MINUTES` (30) of inactivity.

**Demonstration.** `npm test` runs:
- 10 guests booking the last room at once: exactly 1 × `201` and 9 × `409 ROOM_UNAVAILABLE`, one reservation in the database, and every ledger night `booked = 1`;
- 12 partially overlapping concurrent stays on 3 rooms: no night above 3, and the ledger exactly matches the reservations;
- 3 concurrent identical submissions with one idempotency key: one reservation.

You can also see it by hand against the running app: fire five `curl` POSTs in parallel at the one Penthouse room for the same dates, and the result is `201 409 409 409 409`.

---

## 6. Pagination, filtering and sorting

Every list that can grow is paginated **in the database query** (`skip`/`limit` together with `countDocuments` on the same filter). Responses include `meta { page, limit, total, totalPages }`. That covers room types (public and staff), availability results, my reservations, staff reservations, arrivals and in-house guests. Filters are applied before pagination, and every sort ends with `_id` so pages stay stable when sort values tie. `limit` is capped at 100. The frontend keeps `page` and the filters in the URL and sends them on every request. It never paginates in the browser.

*Scale note:* offset pagination is fine for staff screens, where people rarely go deep. For very large collections I would switch to keyset (cursor) pagination on the same compound indexes, e.g. `(createdAt, _id) < (lastCreatedAt, lastId)`.

---

## 7. Production readiness and scaling

**Stateless API instances.** Sessions, login-attempt counters and all booking state live in MongoDB, not in process memory, so any number of instances can run behind a load balancer. The one exception is the rate limiter's in-memory counters, noted below.

**Already in place:**
- Startup validation of environment variables. Secrets are kept only in `.env`.
- `helmet`, CORS allow-list, 100 kB JSON body limit, bcrypt (cost 12), and the same error for an unknown email and a wrong password, so accounts can't be enumerated.
- Rate limits: auth 30/15 min, bookings 20/min, overall 300/min per IP. `trust proxy` is set so client IPs are correct behind a load balancer.
- Structured JSON logs (pino) with a per-request `X-Request-Id`, which is reused if the load balancer supplies one and returned in error bodies. Authorization headers and passwords are redacted.
- Timeouts: Mongo server selection 5 s, socket 30 s, commit 5 s, HTTP request 30 s, keep-alive 61 s (longer than the load balancer's idle timeout, to avoid 502s).
- `/health/live` (process up) and `/health/ready` (DB ping) for orchestrators.
- Graceful shutdown on SIGTERM: stop accepting connections, drain in-flight requests and transactions, close the pool, and force exit after 15 s.
- Bounded transaction retries with jitter, and idempotent booking creation.

**Scaling path:**

| Concern | Plan |
|---|---|
| API throughput | Add identical containers behind a load balancer and autoscale on CPU or latency. Run `npm run build && npm start` (no tsx in production). |
| Connections | `MONGODB_MAX_POOL_SIZE` per instance. Keep `instances × pool` within the cluster's connection limit. |
| Rate limiting across instances | Replace the in-memory store with a shared one (`rate-limit-redis`). |
| Read load | Room types are small and change rarely, so cache them (CDN/HTTP cache or Redis, a few seconds' TTL). Availability may also be cached briefly because it is only a preview; **bookings never read from a cache**. Staff reporting could read from secondaries (`readPreference: secondaryPreferred`). Transactions always use the primary. |
| Database | Atlas replica set (3 nodes) for high availability and automatic failover. The retry logic already covers primary step-downs (`TransientTransactionError` and `UnknownTransactionCommitResult`). One hotel's data fits easily on one replica set; sharding is unnecessary. For many hotels, shard `reservations` and `roomnights` by `hotelId` (and `roomType`), which keeps every booking transaction on a single shard. |
| Data growth | `roomnights` grows by at most room types × 366 rows. Past nights can be archived or deleted by a TTL job. Old reservations can move to cold storage. |
| Traffic spikes | Rate limits and bounded retries protect the DB. If it becomes slow, the 5 s selection timeout fails fast, readiness checks fail, and the load balancer stops routing to unhealthy instances. Clients get `503 + Retry-After`, never a silent hang. |
| Duplicate requests | Idempotency keys (§5). Status changes are conditional, so a repeated request can't apply twice. |
| Instance restart | Nothing to recover. An interrupted transaction never commits, so the ledger stays consistent. |
| Observability | Ship pino JSON to the log stack. Add metrics for request latency, 409/503 rates and transaction retry counts. Alert when 503 rates or retries climb. |

**Trade-offs I chose:** offset pagination over cursors (simpler, fine at this size); per-night counters over per-room assignment (rooms are interchangeable within a type, and room numbers are assigned at the front desk); and Pending holds inventory (simple and safe, but needs an expiry job in production).

---

## 7a. Security

All protections are enforced on the server and covered by `tests/integration/security.test.ts`.

### Brute-force login protection: 3 wrong passwords lock the account for 2 minutes

- The counter lives in the `loginattempts` collection, keyed by e-mail, so the lock holds across restarts and across every API instance. A TTL index cleans the documents up.
- **Every attempt is counted atomically before the password is checked**, using a single `findOneAndUpdate` pipeline. Firing 15 guesses in parallel therefore gets at most 3 password checks, and the rest are locked out immediately (tested).
- The 3rd wrong password returns `429 ACCOUNT_LOCKED` with `Retry-After: 120`. While locked, **even the correct password is refused**. A successful login resets the counter. The sign-in page shows a live countdown and disables the button.
- Unknown e-mails are counted and locked exactly like real ones, and get the same messages. A dummy hash check keeps the timing the same, so attackers cannot discover which e-mails have accounts.
- Settings: `LOGIN_MAX_ATTEMPTS=3` and `LOGIN_LOCK_MINUTES=2`. Failures older than 15 minutes stop counting.

### DoS mitigation

| Layer | Protection |
|---|---|
| Per-IP request rate | 300/min for the whole API; 20 per 15 min for login/register; 60/min for availability search |
| Per user | 10 booking attempts/min per signed-in user (rotating IPs doesn't help) |
| Expensive work | The lock check runs **before** the password hash, so a locked account is rejected almost for free |
| Slow-client attacks (Slowloris) | Headers must arrive within 10 s and the whole request within 20 s; max 100 headers |
| Payload size | JSON bodies are capped at 20 kB (`413` beyond that); `limit` ≤ 100 on every list |
| Overload | **Load shedding:** if event-loop delay p99 stays above `MAX_EVENT_LOOP_LAG_MS` (200 ms) for 3 seconds in a row, requests get a fast `503` with `Retry-After` instead of piling up. Health probes are exempt. |
| Database | 5 s server-selection timeout, bounded transaction retries, indexed and paginated queries |

Limits of this layer: volumetric (network-level) floods must be stopped in front of the app, by a CDN/WAF such as Cloudflare or AWS Shield. With several instances, move the rate-limit counters to Redis (`rate-limit-redis`). Password hashing uses `bcryptjs`, which runs on the main thread. Under very heavy login traffic, native `bcrypt` or Node's `crypto.scrypt` would move that work onto the thread pool.

### Session hijacking protection

- **No tokens in JavaScript.** The session is a random 256-bit token in an **httpOnly** cookie. Page scripts, including any injected by an XSS bug, cannot read it. Nothing is stored in `localStorage`.
- **SameSite=Strict + Secure.** In production the cookie is also `Secure` and named with the `__Host-` prefix, so it is only sent over HTTPS, only to this exact host, and never on requests started from another site.
- **Server-side sessions** (`sessions` collection). The database stores only the **SHA-256 hash** of the token, so a database leak cannot be replayed as cookies. Sessions can be revoked:
  - `POST /api/auth/logout` revokes the current session, so a copied cookie stops working immediately (tested).
  - `POST /api/auth/logout-all` signs out every device.
- **A fresh session on every login**, which prevents session fixation.
- **Lifetimes:** an absolute limit of `SESSION_TTL_HOURS` (8h) and an idle timeout of `SESSION_IDLE_MINUTES` (30 min).
- **Device binding:** the session remembers a hash of the browser's User-Agent. If the cookie is presented by a different browser, the request is rejected **and the session is revoked**, so the real user is asked to sign in again and the thief is locked out.
- **CSRF:** every state-changing request must send the per-session `X-CSRF-Token` header, compared in constant time against a hash in the session. In addition, any POST/PATCH whose `Origin` is not in `CORS_ORIGIN` is rejected (this also protects login and registration). API responses are sent with `Cache-Control: no-store`.

### Clickjacking protection

- **API:** `X-Frame-Options: DENY` and `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`.
- **Web app:** the Vite dev and preview servers send `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy` and `Permissions-Policy`.
- **Fallback:** `index.html` hides the page and breaks out of any frame if a host forgets the headers.
- When deploying the built `frontend/dist`, set the same headers on the static host. For example, in nginx:

  ```nginx
  add_header X-Frame-Options "DENY" always;
  add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'" always;
  add_header X-Content-Type-Options "nosniff" always;
  add_header Referrer-Policy "strict-origin-when-cross-origin" always;
  add_header Strict-Transport-Security "max-age=15552000; includeSubDomains" always;
  ```

  (`'unsafe-inline'` for scripts covers the two small inline scripts in `index.html`. Move them to files to drop it.)

---

## 8. Testing

```bash
cd backend && npm test
```

Vitest and Supertest run against an isolated `mongodb-memory-server` **replica set** that the test run creates and destroys (`tests/globalSetup.ts`). Data is wiped before each test, but indexes are kept.

| File | Covers |
|---|---|
| `tests/unit/rules.test.ts` | price calculation in cents, night counting, date validation and the hotel time zone, capacity, lifecycle transitions, cancellation and check-in windows |
| `tests/integration/security.test.ts` | 3-strike lockout (incl. parallel guesses, unlock after 2 min, no account enumeration) · httpOnly/SameSite cookies · token hashed at rest · new session per login · logout and logout-all revoke · User-Agent hijack detection · idle expiry · CSRF token + Origin checks · clickjacking headers · oversized bodies rejected |
| `tests/integration/reservations.test.ts` | server-side pricing ignores client values · price snapshot · past, inverted and malformed dates · capacity · inactive room type · `401` without a token · **overlapping booking rejected when inventory is exhausted**, back-to-back stays allowed, rollback leaves no partial increments · whole-range availability search · **concurrent last-room race (1 winner, 9 × 409)** · overlapping concurrent stays never exceed inventory and the ledger matches reservations · idempotent retries · **a guest can't view or cancel another guest's reservation** · guests blocked from staff routes · registration can't choose a role · full lifecycle · invalid transitions · cancellation releases inventory exactly once under concurrency · guest can't cancel on the arrival day · inventory can't drop below booked rooms · server-side pagination, filtering and sorting |

The first run downloads a MongoDB binary (about 100 MB), which `mongodb-memory-server` caches.

---

## 9. Notes on `any`

There are no uses of `any` in either app. Request input is typed by inference from the zod schemas (`validated()` in `middleware/validate.ts`). Its one internal `as unknown as ValidatedInput<S>` cast is the point where already-parsed parts are assembled into that inferred type.
