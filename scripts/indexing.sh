#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p phase2

docker compose exec -T db psql -U ffucr -d postgres -v ON_ERROR_STOP=1 \
  -c "select pg_terminate_backend(pid) from pg_stat_activity where datname = 'ffucr_bench' and pid <> pg_backend_pid();" \
  >/dev/null
docker compose exec -T db psql -U ffucr -d postgres -v ON_ERROR_STOP=1 \
  -c "drop database if exists ffucr_bench;"
docker compose exec -T db psql -U ffucr -d postgres -v ON_ERROR_STOP=1 \
  -c "create database ffucr_bench;"

grep -v -E '^create index' db/init/01-schema.sql \
  | docker compose exec -T db psql -U ffucr -d ffucr_bench -v ON_ERROR_STOP=1

docker compose exec -T db psql -U ffucr -d ffucr_bench -v ON_ERROR_STOP=1 < db/bench/load.sql
docker compose exec -T db psql -U ffucr -d ffucr_bench -v ON_ERROR_STOP=1 < db/bench/analyze.sql \
  | tee phase2/indexing-results.txt
