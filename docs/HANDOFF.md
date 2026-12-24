# KMCH Screening Backend — Hand-off

Status: working PoC backend, verified end-to-end against a dockerized MySQL
instance and the patient frontend. This document explains what the system is,
what's implemented, what's deliberately out of scope, and how to run/extend it.

## 1. What this is

The backend for KMCH's proactive health screening **patient app** (opened via
LINE/LIFF). It is one of three repositories:

| Repo | Owns |
| --- | --- |
| `kmch-screening-frontend` | The patient-facing web app only |
| `kmch-screening-backend` (this repo) | The Screening API: scoring, auth, booking hand-off |
| `kmch-screening-db` | The MySQL schema, versioned with golang-migrate migrations |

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
  engine/           scoreScreening() — the single entry point used by routes
  utils/, data/,
  types/            the scoring rules themselves (C1–C10, SV1–SV12, red flags) —
                    copied from the frontend's engine folder; see §5
  api/caseConvert.ts  snake_case <-> camelCase, same code the frontend uses
  auth/
    lineAuth.ts     verifies the LINE ID token, sets req.lineUserId
    internalAuth.ts shared-secret guard for /internal/*
  db/
    repo.ts         screenings / drafts / domain results / packages / flags
    bookingRepo.ts  booking_handoffs (one-time token, hashed)
    sqlDate.ts      ISO 8601 -> MySQL DATETIME literal (see §6, a real gotcha)
  config.ts         all deployment-specific values, from env vars
  server.ts         Express app, routes, error handling
tests/
  engine.test.ts    the engine's own reference tests (36 cases), run as-is
docs/
  api/openapi.yaml  the API contract (patient + booking + internal only)
  HANDOFF.md        this file
```

## 3. Running it

### Standalone (just this backend, against a local MySQL you already have)

```bash
cp .env.example .env   # edit DB_* to point at your MySQL
npm install
npm run dev             # tsx watch src/server.ts, http://localhost:8080
npm test                # the engine's 36 reference cases
```

### Full stack (all 3 repos together, for integration testing)

Check out `kmch-screening-frontend`, `kmch-screening-backend` and
`kmch-screening-db` as **sibling folders** (the compose file references the
other two by relative path: `../kmch-screening-db`, `../kmch-screening-frontend`).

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
`VITE_USE_MOCK_API=false` and `VITE_API_BASE_URL=http://localhost:8090`, and
`LINE_AUTH_DEV_BYPASS=true` on the backend — so you're exercising the **real**
API over HTTP, just with LINE's token verification swapped out for "trust the
bearer token as the user id" (see §4). This is strictly for local/dev
testing; never set `LINE_AUTH_DEV_BYPASS=true` anywhere real patients can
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

## 5. The scoring engine is copied code, not reimplemented

`src/engine/`, `src/utils/`, `src/data/`, `src/types/` here are the **same
files** as in `kmch-screening-frontend` (minus a couple of frontend-only
display helpers it doesn't need, like `toHealthStatus.ts` and
`historySummary.ts`). This is intentional, not an oversight: the whole point
of the engine being framework-free TypeScript is that the backend can run the
literal same code the frontend was built and tested against, guaranteeing
identical scoring.

**Consequence:** if the screening rules change, the change has to be applied
in both repos (or the two copies will drift and scores will disagree between
whatever the frontend might compute for display vs. what this backend
computes authoritatively). `tests/engine.test.ts` + its snapshot file is the
regression guard for this repo's copy; it passed all 36 cases unmodified
after the copy.

A follow-up worth considering once this stabilizes: extract `engine/ utils/
data/ types/` into their own small package (npm workspace, git submodule, or
a private npm package) that both repos depend on, instead of a manual copy.
Not done here to keep this round of changes to "split + containerize", not
"also restructure the build".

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

## 7. Open items (need a decision, not a blocker to keep building)

| Item | Status |
| --- | --- |
| `BOOKING_SYSTEM_URL` | Needs the real booking system's URL from that team |
| `LINE_CHANNEL_ID` | Needs the hospital's LINE Login channel id |
| `INTERNAL_API_SECRET` | Generate a real secret per environment; rotate it like any credential |
| Prices (`SHOW_PRICES`) | Stays `false` until the hospital confirms package prices |
| Red-flag routing destinations | `flag_routes` seeded with 2 placeholder rows; confirm real destinations with the hospital |
| Only 2 red-flag codes exist | Matches the current clinical rules (`src/engine/redFlags.ts`); more may be added by whoever owns the IOC rules document |
