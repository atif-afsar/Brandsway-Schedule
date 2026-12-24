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

## The live server

Live at https://schedule.187-53-143-18.sslip.io, in `/opt/brandsway-schedule` on the VPS. The server also runs
other apps, so this one has its own containers, network, database, nginx site file and memory limits.

**First owner:** `bash scripts/setup-owner.sh` asks for the details and prints a link to set the password.

**Publish a new version** (run the checks above first, and commit):

```bash
npm run release
scp -i ~/.ssh/brandsway_vps .data/release/release.tgz root@187.53.143.18:/opt/brandsway-schedule/
ssh -i ~/.ssh/brandsway_vps root@187.53.143.18
cd /opt/brandsway-schedule
./backup.sh
rm -rf app && tar --no-same-owner -xzf release.tgz && chmod -R a+rX app
sed -i "s/^RELEASE=.*/RELEASE=<commit id>/" .env   # the old id brings the old version back
docker build -t brandsway-schedule:<commit id> .
docker compose run --rm setup                      # updates the database
docker compose up -d app
```

`nginx.conf` is only copied by hand, to `/etc/nginx/sites-available/brandsway-schedule`, followed by `nginx -t`.

**Backups** run at 02:00 India time into `backups/` and are kept for 14 days. The log is
`/var/log/brandsway-schedule-backup.log`. `./restore-test.sh` proves the newest one can be restored
without touching the live data. They are on the same server for now, so they do not protect against losing it.

Never run `docker compose down -v`: it erases the live database.
