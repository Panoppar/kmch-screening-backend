# kmch-screening-backend

The Screening API for KMCH's proactive health screening patient app: scores
submitted screenings (via the shared `kmch-screening-engine` package), stores
results, and hands off package bookings to a separate booking system.

The staff admin app has been removed from this project — this backend serves
the patient app and the booking-system integration only.

Needs `../kmch-screening-engine` checked out as a sibling folder (see its own
README — it's not an npm-registry package).

See **[`docs/HANDOFF.md`](docs/HANDOFF.md)** for the full write-up (structure,
how to run it alone or as a full stack with `kmch-screening-frontend`,
`kmch-screening-db` and `kmch-screening-engine`, auth, and open items) and
**[`docs/api/openapi.yaml`](docs/api/openapi.yaml)** for the API contract.

```bash
npm install
npm run dev          # http://localhost:8080, needs a reachable MySQL (see kmch-screening-db)
docker compose up -d --build   # full stack: db + backend + frontend + engine, see docs/HANDOFF.md
```
