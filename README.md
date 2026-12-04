# Free Food at UCR (FFUCR)

CS 166 project by Nidheesh Vakharia. Students post leftover food on campus, and other students look it up before it expires or gets taken.

Phase 1 is the schema. Phase 2 is the app: PostgreSQL, one Express file, and a SvelteKit site. The writeups are `phase1/phase1.md` and `phase2/REPORT.md`.

## Run it

PostgreSQL comes up in Docker on port 5434. The API listens on 3000. The site is on 5173.

```sh
docker compose up -d
cd backend && npm install && npm run start:dev
```

In a second terminal:

```sh
cd frontend && npm install && npm run dev
```

Open http://localhost:5173 and sign in as `maya.patel@ucr.edu` with password `highlander`. The other seeded accounts use that same password.

If port 3000 is already taken, start the API with `PORT=3040 npm run start:dev` and the site with `FFUCR_API_PORT=3040 npm run dev`.

## Where to look

- **`phase1/`** is the ER diagram, the schema, the sample rows, and the Phase 1 report.
- **`phase2/REPORT.md`** is the Phase 2 report. Index plans are in `phase2/indexing-results.txt`. Constraint output is in `phase2/constraint-tests.txt`.
- **`db/init/`** is what Docker loads the first time the volume is created.
- **`backend/server.js`** is the API. The seven report queries are the `/api/reports` routes.
- **`frontend/`** is the site. It never writes SQL.
- **`scripts/smoke.mjs`** hits the API. **`scripts/indexing.sh`** builds the large `ffucr_bench` database and records the plans.

The site itself is the feed, a post, and an account. Places and tags show up as filters. There is no page for the seven reports.

## Reset

Docker runs `db/init/` only when the volume is first created. This deletes the data and loads the seed again:

```sh
docker compose down -v && docker compose up -d
```

The old `phase1/sql/` scripts still rebuild the Phase 1 schema with `psql`. The running app does not use those. It uses `db/init/`.
