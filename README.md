# kmch-screening-backend

<!-- kmch-stack:start -->
> Part of the **KMCH stack**. How the repos fit together: [stack overview](https://github.com/Panoppar/kmch-bi/blob/main/docs/stack.md). Related repos are listed at the end of this page.
<!-- kmch-stack:end -->

The Screening API for KMCH's proactive health screening patient app: scores
submitted screenings (via the shared `kmch-screening-engine` package), stores
results, and hands off package bookings to a separate booking system.

The staff admin app has been removed from this project — this backend serves
the patient app and the booking-system integration only.

The scoring engine is installed from a pinned tag on GitHub
(`github:Panoppar/kmch-screening-engine#v0.1.0` in `package.json`); nothing else
needs to be checked out for it. To move to a new engine version, change the tag
(Dependabot opens that pull request) and release the frontend with the same tag.

See **[`docs/HANDOFF.md`](docs/HANDOFF.md)** for the full write-up (structure,
how to run it alone or as a full stack with `kmch-screening-frontend`,
`kmch-screening-db` and `kmch-screening-engine`, auth, and open items) and
**[`docs/api/openapi.yaml`](docs/api/openapi.yaml)** for the API contract.

```bash
npm install
npm run dev          # http://localhost:8080, needs a reachable MySQL (see kmch-screening-db)
cp .env.example .env && docker compose up -d --build   # production stack, see docs/HANDOFF.md
```

### Branches: main is production, dev has the test stack

- `main` is deployment-ready. `docker-compose.yml` is the production stack
  (database from `kmch-screening-db`, API, patient app), every setting from
  `.env`, ports on 127.0.0.1 behind the HTTPS proxy. The API refuses to start
  with `NODE_ENV=production` and a development setting (LINE bypass,
  placeholder secret, `CORS_ORIGIN=*`, no LINE channel). `POST /satisfaction`
  is rate-limited per client IP (`SATISFACTION_RATE_LIMIT`, default 30 per
  10 minutes). `docker-compose.capacity.yml` caps each service at the proven
  1,000-person pilot size.
- `dev` is `main` plus `docker-compose.dev.yml`: the local test stack with
  LINE skipped and fixed passwords (needs `kmch-screening-frontend` on its
  dev branch). See `dev/README.md` there.
- Work goes to `main` (feature branch → pull request); `main` is merged into
  `dev`, never the other way. A check on `main` fails if dev-only files or
  the LINE bypass appear there.

<!-- kmch-stack-repos:start -->
## Related repositories

Part of the KMCH stack; see the [stack overview](https://github.com/Panoppar/kmch-bi/blob/main/docs/stack.md) for how they fit together, ports and the order to start them in.

| Repo | What |
|---|---|
| [kmch-screening-frontend](https://github.com/Panoppar/kmch-screening-frontend) | Patient screening app (LINE LIFF) and satisfaction survey |
| [kmch-screening-backend](https://github.com/Panoppar/kmch-screening-backend) (this repo) | Screening API |
| [kmch-screening-db](https://github.com/Panoppar/kmch-screening-db) | Screening database migrations (golang-migrate) |
| [kmch-screening-engine](https://github.com/Panoppar/kmch-screening-engine) | Shared scoring engine and types for the app and the API |
| [csvdyn](https://github.com/Panoppar/csvdyn) | Desktop app that de-identifies hospital CSV exports on the staff PC |
| [kmch-admin](https://github.com/Panoppar/kmch-admin) | Staff upload page: lands csvdyn output in the warehouse |
| [kmch-bi](https://github.com/Panoppar/kmch-bi) | Data warehouse (bronze/silver/gold), pipeline and Metabase dashboards |
| [ML](https://github.com/Panoppar/ML) | Area clustering and priority models on the warehouse |
| [VM_Hardening](https://github.com/Panoppar/VM_Hardening) (private) | Front door (Caddy + Coraza WAF, HTTPS), monitoring and server hardening |
<!-- kmch-stack-repos:end -->
