# BrandsWay Schedule

Content, approvals and payments for every client, in one place.
What to build: [prd.md](prd.md). How and in what order: [PLAN.md](PLAN.md).

## Run it on this computer

Needs Node.js 24 or newer. PostgreSQL comes with the project.

```bash
npm install
cp .env.example .env.local
npm run db          # keep this open; the first start can take a few minutes
npm run db:demo     # in a second window: erases local data and loads invented demo data
npm run dev         # http://localhost:3000
```

Sign in as `owner@example.com`, `manager@example.com`, `hr@example.com` or `creator@example.com`
with the password `demo-password`.

## Check it

```bash
npm run typecheck && npm run lint
npm test                          # database rules, for every role and table (needs npm run db)
npm run build && npm run test:e2e # full flows at laptop and phone size
```

## How permissions work

- The app connects as `brandsway_app`, a database user that cannot bypass row-level security.
- That user cannot write to any table. Every change goes through a function in `db/migrations`,
  which checks the person's role and records who did what.
- A new table must be added to the role list in `tests/db/access.test.ts`, or the tests fail.
- Never edit a migration that has already run on the server. Add a new one.
