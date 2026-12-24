# kmch-screening-backend

The Screening API for KMCH's proactive health screening patient app: scores
submitted screenings (via the engine in `src/engine`), stores results, and
hands off package bookings to a separate booking system.

The staff admin app has been removed from this project — this backend serves
the patient app and the booking-system integration only.

See **[`docs/HANDOFF.md`](docs/HANDOFF.md)** for the full write-up (structure,
how to run it alone or as a full stack with `kmch-screening-frontend` and
`kmch-screening-db`, auth, and open items) and
**[`docs/api/openapi.yaml`](docs/api/openapi.yaml)** for the API contract.

```bash
npm install
npm test            # engine reference tests
npm run dev          # http://localhost:8080, needs a reachable MySQL (see kmch-screening-db)
docker compose up -d --build   # full stack: db + backend + frontend, see docs/HANDOFF.md
```
