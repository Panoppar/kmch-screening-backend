# dev branch: the local test stack for the Screening API

This branch is `main` plus development-only files. **Never deploy from it.**
`main` is merged into `dev` (never the other way); new work goes to `main`
through a feature branch and pull request. A check on `main` rejects these.

| Path | What it is |
|---|---|
| `docker-compose.dev.yml` | Database + API + patient app with LINE skipped and fixed passwords: `docker compose -f docker-compose.dev.yml up -d --build`. App http://localhost:8081 (survey: /satisfaction), API http://localhost:8090 |
| `dev/db.env` | Throwaway database passwords (kmch / root) |
| `dev/` | This note |

Needs `../kmch-screening-frontend` on its `dev` branch (`Dockerfile.dev`),
plus `../kmch-screening-db` and `../kmch-screening-engine`. Add
`-f docker-compose.capacity.yml` for a load test at the pilot sizing.
