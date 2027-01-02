#!/usr/bin/env bash
# Run from this directory on a disposable Linux x86-64 runner, never with production credentials.
set -euo pipefail
umask 077
b=${PG_BINDIR:-$PWD/node_modules/@embedded-postgres/linux-x64/native/bin}
export LD_LIBRARY_PATH="$b/../lib"
export PGPASSWORD=$(openssl rand -hex 32) PGUSER=$(id -un) PGDATABASE=postgres PGHOST=127.0.0.1
d=$(mktemp -d)
export TLS_DIR=$d
# This test owns only this fresh temporary cluster and its restore.
cleanup() {
  if [[ -n ${pid:-} ]]; then kill "$pid" 2>/dev/null || true; fi
  if [[ -n ${rest:-} ]]; then kill "$rest" 2>/dev/null || true; fi
  for dir in "$d/data" "$d/restore"; do
    if [[ -f "$dir/postmaster.pid" ]]; then "$b/pg_ctl" -D "$dir" stop || return 1; fi
  done
  rm -rf -- "${d:?}"
}
trap cleanup EXIT
openssl req -new -x509 -nodes -newkey rsa:2048 -days 1 -subj /CN=localhost -keyout "$d/key" -out "$d/cert" 2>/dev/null
export REVIEW_ONLY=isolated REVIEW_DATA="$d/data"
export PGPASSFILE=/dev/null
"$b/initdb" -D "$REVIEW_DATA" --locale=C -E UTF8 -A scram-sha-256 --pwfile=<(printf '%s\n' "$PGPASSWORD") >/dev/null
"$b/pg_ctl" -D "$REVIEW_DATA" -l "$d/test.log" -o "-k '' -h 127.0.0.1 -p 56431 -c log_min_error_statement=panic -c log_parameter_max_length_on_error=0" start
export PGPORT=56431
export GOTRUE_DB_DRIVER=postgres GOTRUE_DB_NAMESPACE=auth GOTRUE_DB_DATABASE_URL="postgres://$PGUSER:$PGPASSWORD@127.0.0.1:$PGPORT/postgres?sslmode=disable&search_path=auth"
if [[ ${INVITE_TEST:-} == 1 ]]; then export GOTRUE_MFA_TOTP_ENROLL_ENABLED=true GOTRUE_MFA_TOTP_VERIFY_ENABLED=true GOTRUE_RATE_LIMIT_TOKEN_VERIFICATIONS=200; fi
export GOTRUE_API_HOST=127.0.0.1 GOTRUE_API_PORT=56432 API_EXTERNAL_URL=http://127.0.0.1:56432 GOTRUE_SITE_URL=http://127.0.0.1:56432
export GOTRUE_JWT_SECRET=$(openssl rand -hex 40) GOTRUE_JWT_AUD=authenticated GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated GOTRUE_DISABLE_SIGNUP=true GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_DB_MIGRATIONS_PATH="$AUTH_DIR/migrations"
node --input-type=module -e 'import pg from "pg";const c=new pg.Client();await c.connect();await c.query("create role postgres;create role authenticator;create schema auth;create role authenticated;create role anon;create role service_role;create role supabase_auth_admin");await c.end()'
"$AUTH_DIR/auth" >"$d/auth.log" 2>&1 &
pid=$!
for i in {1..60};do curl -fs http://127.0.0.1:56432/health && break;kill -0 $pid || exit 1;sleep .2;done
export PGRST_DB_URI="postgres://$PGUSER:$PGPASSWORD@127.0.0.1:$PGPORT/postgres" PGRST_SERVER_HOST=127.0.0.1 PGRST_SERVER_PORT=56433 PGRST_JWT_SECRET="$GOTRUE_JWT_SECRET" PGRST_DB_ANON_ROLE=anon
./postgrest >"$d/rest.log" 2>&1 &
rest=$!
node auth-local.mjs
kill "$pid" "$rest"
wait "$pid" || true
wait "$rest" || true
unset pid rest
if [[ ${INVITE_TEST:-} == 1 ]];then node restore.mjs snapshot;fi
"$b/pg_ctl" -D "$REVIEW_DATA" stop
cp -a "$REVIEW_DATA" "$d/restore"
"$b/pg_ctl" -D "$d/restore" -l "$d/recovery.log" -o "-k '' -h 127.0.0.1 -p 56431" start
node --input-type=module -e 'import pg from "pg";import assert from "node:assert/strict";const c=new pg.Client();await c.connect();const r=await c.query("select (select count(*) from auth.users) as users,(select count(*) from ossoolli_preview.contracts) as leases,(select count(*) from auth.sessions) as sessions");assert.deepEqual(r.rows[0],{users:"8",leases:process.env.INVITE_TEST?"5":"2",sessions:"0"});console.log("PASS cold restore: 8 synthetic identities, verified lease count, 0 sessions");await c.end()'
if [[ ${INVITE_TEST:-} == 1 ]];then node restore.mjs verify;fi
