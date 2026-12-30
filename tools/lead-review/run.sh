#!/usr/bin/env bash
# Run from this directory on a disposable Linux x86-64 runner, never with production credentials.
set -euo pipefail
umask 077
: "${CHROMIUM:?Choose the installed Chromium executable}"
b=${PG_BINDIR:-$PWD/node_modules/@embedded-postgres/linux-x64/native/bin}
export LD_LIBRARY_PATH="$b/../lib"
export PGPASSWORD=$(openssl rand -hex 32) PGUSER=$(id -un) PGDATABASE=postgres PGHOST=127.0.0.1
d=$(mktemp -d)
export REVIEW_ONLY=isolated REVIEW_DATA="$d/data"
"$b/initdb" -D "$REVIEW_DATA" --locale=C -E UTF8 -A scram-sha-256 --pwfile=<(printf '%s\n' "$PGPASSWORD") >/dev/null
"$b/pg_ctl" -D "$REVIEW_DATA" -l "$d/test.log" -o "-k '' -h 127.0.0.1 -p 5432 -c log_min_error_statement=panic -c log_parameter_max_length_on_error=0" start
trap '"$b/pg_ctl" -D "$REVIEW_DATA" stop' EXIT
node verify.mjs
