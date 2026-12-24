# KMCH Screening Backend — Hand-off

Status: working PoC backend, verified end-to-end against a dockerized MySQL
instance and the patient frontend. This document explains what the system is,
what's implemented, what's deliberately out of scope, and how to run/extend it.

## 1. What this is

The backend for KMCH's proactive health screening **patient app** (opened via
LINE/LIFF). It is one of four repositories:

| Repo | Owns |
| --- | --- |
| `kmch-screening-frontend` | The patient-facing web app only (a branch of the original `KMCH-Screening-PoC` repo, not a separate repo) |
| `kmch-screening-backend` (this repo) | The Screening API: scoring, auth, booking hand-off |
| `kmch-screening-db` | The MySQL schema, versioned with golang-migrate migrations |
| `kmch-screening-engine` | The scoring engine, rule data and shared types — depended on by both the frontend and this repo, see §5 |

**The staff admin app and its endpoints have been cut from this project
entirely** (separate decision from the original PoC proposal) — there is no
`/admin/*` route, no admin database table, and no admin frontend anywhere in
these three repos. If a reporting/admin tool is wanted later, it's a new,
separate project against the same `kmch-screening-db` schema.

Core principle unchanged from the original design: **scoring happens only
here.** The frontend sends raw answers; this service runs the scoring engine
and stores the answers, the computed care plan, and the triggered flags
together, tagged with the `rule_version` that produced them. A screening is
never rescored later, even if the rules change.

## 2. Structure

```
src/
  auth/
    lineAuth.ts     verifies the LINE ID token, sets req.lineUserId
    internalAuth.ts shared-secret guard for /internal/*
  db/
    repo.ts         screenings / drafts / domain results / packages / flags
    bookingRepo.ts  booking_handoffs (one-time token, hashed)
    sqlDate.ts      ISO 8601 -> MySQL DATETIME literal (see §6, a real gotcha)
  config.ts         all deployment-specific values, from env vars
  server.ts         Express app, routes, error handling
docs/
  api/openapi.yaml  the API contract (patient + booking + internal only)
  HANDOFF.md        this file
```

`scoreScreening()`, the rule tables (`utils/`, `data/`, `types/`) and
`toCamel`/`toSnake` all come from the `kmch-screening-engine` package (a
sibling-checkout `file:` dependency — see §5), not from anything in this
repo's own `src/`.

## 3. Running it

### Standalone (just this backend, against a local MySQL you already have)

Needs `kmch-screening-engine` checked out as a sibling folder (`../kmch-screening-engine`) first — see §5.

```bash
cp .env.example .env   # edit DB_* to point at your MySQL
npm install
npm run dev             # tsx watch src/server.ts, http://localhost:8080
```

### Full stack (all 4 repos together, for integration testing)

Check out `kmch-screening-frontend`, `kmch-screening-backend`,
`kmch-screening-db` and `kmch-screening-engine` as **sibling folders** (the
compose file references the other three by relative path:
`../kmch-screening-db`, `../kmch-screening-frontend`, `../kmch-screening-engine`).
`kmch-screening-frontend` here means a checkout of the `KMCH-Screening-PoC`
repo on the `feature/patient-app-only` branch, not a separate repo.

```bash
cd kmch-screening-backend
docker compose up -d --build
# mysql  -> localhost:3306
# backend (Screening API) -> http://localhost:8090
# frontend (patient app)  -> http://localhost:8081
```

This brings up, in order: MySQL → `migrate` (runs every migration from
`kmch-screening-db/migrations`, then exits) → the backend → the frontend.

**Known first-boot quirk:** on a brand-new MySQL volume, the `migrate`
container can race MySQL's internal restart during initialization and fail
with "connection refused" even though the healthcheck already reports
`healthy`. If that happens once on a fresh `docker compose up`, just
`docker compose up -d migrate` again — it's a one-off timing issue, not a bug
in the migrations (idempotent: re-running when already applied prints
`no change` and exits 0). This has not shown up on a volume that already has
data.

In this `docker-compose.yml`, the patient app is built with
`VITE_USE_MOCK_API=false`, `VITE_API_BASE_URL=http://localhost:8090` and
`VITE_SKIP_LINE_AUTH=true` (skips the LIFF/LINE login screen entirely and
sends a fixed dev bearer token, `docker-test-user-1`), and
`LINE_AUTH_DEV_BYPASS=true` on the backend accepts that token as the user id
directly — so you're exercising the **real** API over HTTP end to end,
without needing a real LINE account or LIFF setup. Both flags are strictly
for local/dev testing; neither must ever be set anywhere real patients can
reach.

### Smoke-testing the API directly (what was used to verify this build)

```bash
curl http://localhost:8090/healthz

curl -X POST http://localhost:8090/screenings \
  -H "Authorization: Bearer U-smoke-test-1" -H "Content-Type: application/json" \
  -d @docs/sample-submit.json      # a minimal valid payload; see docs/api/openapi.yaml

curl http://localhost:8090/me/screenings -H "Authorization: Bearer U-smoke-test-1"
```

Verified in this build: submit → scored & stored with correct reporting
columns (`plan_time_window`, `has_red_flag`, recommended packages, flags);
`GET /me/screenings/{id}` for a *different* bearer token correctly returns
`404`, not someone else's data; the full `booking-handoffs` →
`internal/booking-handoffs/{token}` → `internal/.../status` chain, including
the one-time-token 410 on a second read; draft `GET`(204 when empty)/`PUT`/`DELETE`;
and `package_not_bookable` (422) for a non-bookable package code.

## 4. Auth

**Patient app:** `Authorization: Bearer <LINE ID token>`. `src/auth/lineAuth.ts`
verifies it against `POST https://api.line.me/oauth2/v2.1/verify` (needs
`LINE_CHANNEL_ID`) and uses the verified `sub` as `line_user_id` — never a
value from the request body. Verified tokens are cached in-memory until their
`exp`, to cut down calls to LINE.

`LINE_AUTH_DEV_BYPASS=true` skips all of that and trusts the bearer token
value directly as the user id. It exists only so this repo and the full stack
can be exercised without standing up real LINE infrastructure. It must be
false (the default) anywhere outside local dev/CI.

**Internal (booking system):** `X-Internal-Secret` header, checked against
`INTERNAL_API_SECRET`. This is explicitly *not* sufficient on its own in
production — `/internal/*` should also be restricted to the hospital's
internal network (firewall/ingress rule), the header is a second factor, not
the only one.

There is no admin auth in this repo — see §1.

## 5. The scoring engine is a shared package, not a copy

`scoreScreening()`, the rule tables and `ScreeningFormData`/`CarePlan` types
live in **`kmch-screening-engine`**, a separate repo both this backend and
the frontend depend on — not copied into either. This guarantees identical
scoring instead of relying on two copies staying in sync by discipline.

It's wired in as a sibling-checkout `file:` dependency
(`"kmch-screening-engine": "file:../kmch-screening-engine"` in
`package.json`), not a normal npm install — see that repo's own README for
why, and what to switch to once this needs to build somewhere that doesn't
have all the repos checked out side by side (a real CI runner, a teammate's
machine). The Dockerfile here has its own build stage
(`engine-build`) that builds that sibling repo from source inside the image,
fed by docker-compose.yml's `additional_contexts: engine-src`.

`engineConfig.showPrices` (from the package) is set once at backend startup
in `src/server.ts`, from this backend's own `config.showPrices` — the engine
can't read `process.env` itself since it also runs in the frontend's browser
bundle, which reads `import.meta.env` instead. See the package's own README.

**Consequence of the split:** a screening-rules change happens in
`kmch-screening-engine` — review its `tests/engine.test.ts` snapshot diff
as the actual change under review — then both this backend and the frontend
pick it up by reinstalling. Neither repo's own tests cover the engine itself
any more; that lives entirely in the engine repo.

## 6. Things worth knowing before extending this

- **MySQL DATETIME columns reject `Date.toISOString()` as-is** (the `T`/`Z`
  make it `ER_TRUNCATED_WRONG_VALUE`). Every write to a DATETIME column goes
  through `src/db/sqlDate.ts#toSqlDateTime`. If you add a new table/column
  with a timestamp, remember this — it's an easy one to reintroduce.
- `screening_drafts` is a true upsert table (`ON DUPLICATE KEY UPDATE`), not
  an append log — the frontend calls `PUT` ~1.5s after the user's last change.
- Red-flag routing (`flag_routes` in `kmch-screening-db`) is looked up and
  copied onto each `screening_flags` row **at creation time**. Changing a
  route later never rewrites history — this is intentional (see the db
  repo's README).
- Only `PKG-U30`, `PKG-2039`, `PKG-4049`, `PKG-50UP`, `CERT-5` are bookable
  (`BOOKABLE_PACKAGE_IDS`, from the engine/data layer); anything else is
  rejected with `422 package_not_bookable`.
- Backend-language choice (Node/TypeScript) was made specifically so the
  engine could be reused unmodified — see §5 before considering a rewrite in
  another language.
- **`GET /me/screenings` is paginated (`limit`, default 50, clamped to 100
  server-side; `offset`) — this was found the hard way.** A load test
  (`autocannon`, 50 concurrent connections) against a user with ~4,000
  screenings timed out every single request: the old query was an unbounded
  `SELECT *` plus two more queries each with one `?` placeholder per
  screening id. Worse, the backend kept working through the backlog for
  30+ seconds after the load test's own clients had given up — there's no
  per-request cancellation, so a burst of expensive requests degrades the
  whole process well after the burst ends; only a restart cleared it. If you
  add another list endpoint, give it the same `limit`/`offset` treatment
  from the start rather than bounding it later.
- **The MySQL pool needs `allowPublicKeyRetrieval: true` (`src/db.ts`) to
  survive a MySQL restart.** `caching_sha2_password`'s fast-auth cache lives
  in mysqld's memory and is empty right after *any* mysqld restart (crash,
  OOM-kill, routine maintenance). The next new connection then needs the
  server's RSA key, and without this option (or TLS) mysql2 refuses that
  handshake outright — every query fails with `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED`,
  permanently, until the **backend** process is also restarted. This was found
  by accident during capacity testing (restarting the containers to reset
  cgroup CPU counters tripped it, producing a 0%-success run that looked like
  a capacity failure but wasn't) — it is independent of load and would hit a
  real deployment the first time MySQL ever restarts under the backend. Fine
  as-is on the internal docker network here; a backend reaching MySQL over a
  real network should use TLS (`ssl: {}`) instead of this flag.
- **Capacity test (2026-12-24), 1,000-person pilot sizing (backend 0.5 vCPU/
  512MB, MySQL 1 vCPU/1GB, nginx 0.25 vCPU/128MB — see the design-doc
  capacity addendum):** mixed draft-autosave/submit/read load via
  `autocannon`, ramped from the modeled peak up to ~200x. Zero HTTP errors at
  any load level tested, including at offered load ~75x past the modeled 3x
  safety margin — the backend queues under pressure rather than rejecting or
  crashing. CPU (`cpu.stat` `nr_throttled`, not `docker stats`'s ambiguous
  `%`) shows both backend and MySQL pinned at their cgroup quota once offered
  load passes roughly 10x the modeled peak (~130 req/s); p99 submit latency
  crosses from "fine" (≤180ms) to clearly user-visible (≥600ms) around 30-40x
  the modeled peak (~400-500 req/s offered), and keeps climbing roughly
  linearly (queueing, not failing) beyond that — p99 ~3.8s / max ~4.5s at
  200x. Since this pilot's modeled peak is ~12 req/s and even a deliberately
  generous 3x-stress figure is ~35 req/s, both sit far inside the comfortable
  zone (≥10x headroom before CPU saturation, ≥30x before latency is
  noticeable) — the proposed sizing is confirmed, with large margin, for this
  population.

## 7. Open items (need a decision, not a blocker to keep building)

| Item | Status |
| --- | --- |
| `BOOKING_SYSTEM_URL` | Needs the real booking system's URL from that team |
| `LINE_CHANNEL_ID` | Needs the hospital's LINE Login channel id |
| `INTERNAL_API_SECRET` | Generate a real secret per environment; rotate it like any credential |
| Prices (`SHOW_PRICES`) | Stays `false` until the hospital confirms package prices |
| Red-flag routing destinations | `flag_routes` seeded with 2 placeholder rows; confirm real destinations with the hospital |
| Only 2 red-flag codes exist | Matches the current clinical rules (`kmch-screening-engine`'s `src/engine/redFlags.ts`); more may be added by whoever owns the IOC rules document |
