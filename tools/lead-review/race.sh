#!/usr/bin/env bash
set -euo pipefail
umask 077
b=$PWD/node_modules/@embedded-postgres/linux-x64/native/bin
export LD_LIBRARY_PATH="$b/../lib"
"$b/postgres" --version | grep -F ' 17.'
export PGUSER=$(id -un) PGPASSWORD=$(openssl rand -hex 32) REVIEW_ONLY=isolated
d=$(mktemp -d)
export REVIEW_DATA=$d/data
"$b/initdb" -D "$REVIEW_DATA" --locale=C -E UTF8 -A scram-sha-256 --pwfile=<(printf '%s\n' "$PGPASSWORD") >/dev/null
"$b/pg_ctl" -D "$REVIEW_DATA" -l "$d/test.log" -o "-k '' -h 127.0.0.1 -p 56435" start
trap '"$b/pg_ctl" -D "$REVIEW_DATA" stop && rm -rf -- "${d:?}"' EXIT
cd ../../apps/erp
USER="$PGUSER" node database/concurrency.mjs
