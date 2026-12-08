#!/bin/sh
set -eu
for attempt in $(seq 1 30); do
  if psql -XAtqc 'select 1' >/dev/null 2>&1; then break; fi
  sleep 1
done
table="probe_$(date +%s)_$$"
psql -v ON_ERROR_STOP=1 -c "create table $table (backend integer)"
printf 'begin;\ninsert into %s select pg_backend_pid() from pg_sleep(0.20);\ncommit;\n' "$table" > /tmp/probe.sql
pgbench -n -c 16 -j 4 -t 1 -f /tmp/probe.sql
psql -XAt -v ON_ERROR_STOP=1 -c "select count(*) as transactions, count(distinct backend) as server_connections from $table"
