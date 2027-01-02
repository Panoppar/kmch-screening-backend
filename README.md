# kmch-screening-backend

<!-- kmch-stack:start -->
> Part of the **KMCH stack**. How the repos fit together: [stack overview](https://github.com/Panoppar/kmch-bi/blob/main/docs/stack.md). Related repos are listed at the end of this page.
<!-- kmch-stack:end -->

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

<!-- kmch-stack-repos:start -->
## Related repositories

Part of the KMCH stack; see the [stack overview](https://github.com/Panoppar/kmch-bi/blob/main/docs/stack.md) for how they fit together, ports and the order to start them in.

| Repo | What |
|---|---|
| [KMCH-Screening-PoC](https://github.com/Panoppar/KMCH-Screening-PoC) | Patient screening app (LINE LIFF) and satisfaction survey |
| [kmch-screening-backend](https://github.com/Panoppar/kmch-screening-backend) (this repo) | Screening API |
| [kmch-screening-db](https://github.com/Panoppar/kmch-screening-db) | Screening database migrations (golang-migrate) |
| [kmch-screening-engine](https://github.com/Panoppar/kmch-screening-engine) | Shared scoring engine and types for the app and the API |
| [csvdyn](https://github.com/Panoppar/csvdyn) | Desktop app that de-identifies hospital CSV exports on the staff PC |
| [kmch-admin](https://github.com/Panoppar/kmch-admin) | Staff upload page: lands csvdyn output in the warehouse |
| [kmch-bi](https://github.com/Panoppar/kmch-bi) | Data warehouse (bronze/silver/gold), pipeline and Metabase dashboards |
| [ML](https://github.com/Panoppar/ML) | Area clustering and priority models on the warehouse |
<!-- kmch-stack-repos:end -->
