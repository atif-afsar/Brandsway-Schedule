#!/bin/bash
# Proves the newest backup can be restored, in a throwaway database. The live one is only read.
set -euo pipefail
cd /opt/brandsway-schedule
backup="${1:-$(ls -d backups/*/ | tail -1)}"
box=brandsway-schedule-restore-test
trap 'docker rm -f "$box" > /dev/null 2>&1 || true' EXIT
docker run -d --name "$box" --network none --memory 512m -e POSTGRES_PASSWORD=unused \
  -e POSTGRES_INITDB_ARGS="--encoding=UTF8 --locale-provider=icu --icu-locale=en-IN" postgres:17-alpine > /dev/null
# The first start restarts once by itself, so wait for the real one.
until docker logs "$box" 2>&1 | grep -q "init process complete" && docker exec "$box" pg_isready -q -U postgres; do sleep 1; done
sleep 1
docker exec "$box" psql -qU postgres -c "create role brandsway_app" -c "create database brandsway"
docker exec -i "$box" pg_restore -U postgres -d brandsway --exit-on-error < "$backup/database.dump"
count="select table_name || ' ' || (xpath('/row/c/text()', query_to_xml('select count(*) as c from public.' || quote_ident(table_name), false, true, '')))[1] from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1"
echo "Restored $backup:"
docker exec "$box" psql -qAtU postgres -d brandsway -c "$count"
tar -tzf "$backup/uploads.tar.gz" | grep -c webp | sed 's/^/pictures /' || true
