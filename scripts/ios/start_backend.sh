#!/usr/bin/env bash
# Starts a throwaway backend with demo data on http://127.0.0.1:8000 (macOS with Homebrew).
# The database lives in $ECOLOOP_WORK_DIR on port 5555 and has nothing to do with a real one.
# Needs "python3" to be Python 3.10, the version TensorFlow 2.13 supports.
set -euo pipefail

repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
work_dir="${ECOLOOP_WORK_DIR:-/tmp/ecoloop-work}"
pg_port=5555
app_port=8000
db_name="ecoloop_ios_uat"
mkdir -p "$work_dir/uploads" "$work_dir/backups" "$work_dir/logs"

echo "==> Install PostgreSQL and the Python packages"
HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_INSTALL_CLEANUP=1 \
  brew install --quiet postgresql@17 > "$work_dir/logs/brew.log" 2>&1 &
brew_pid=$!
python3 -m venv "$work_dir/venv"
python="$work_dir/venv/bin/python"
"$python" -m pip install --quiet --disable-pip-version-check -r "$repo_dir/backend/requirements.txt"
wait "$brew_pid" || { tail -30 "$work_dir/logs/brew.log"; exit 1; }
pg_bin="$(brew --prefix postgresql@17)/bin"

echo "==> Create the demo database"
"$pg_bin/initdb" -D "$work_dir/pgdata" -U ecoloop_ios --no-locale -E UTF8 \
  --auth-local=trust --auth-host=trust > "$work_dir/logs/initdb.log" 2>&1
"$pg_bin/pg_ctl" -D "$work_dir/pgdata" -l "$work_dir/logs/postgres.log" -w \
  -o "-p $pg_port -c listen_addresses=127.0.0.1 -k $work_dir" start > /dev/null
export PGHOST=127.0.0.1 PGPORT=$pg_port PGUSER=ecoloop_ios PGOPTIONS='-c client_min_messages=warning'
"$pg_bin/createdb" "$db_name"

# Both values exist only for this run: the accounts disappear with the database.
umask 077
openssl rand -hex 8 > "$work_dir/demo-password"
export ECOLOOP_DEMO_PASSWORD AUTH_SECRET DATABASE_URL
ECOLOOP_DEMO_PASSWORD="$(cat "$work_dir/demo-password")"
AUTH_SECRET="$(openssl rand -hex 32)"
DATABASE_URL="postgresql://ecoloop_ios@127.0.0.1:$pg_port/$db_name"
export UPLOADS_DIR="$work_dir/uploads" BACKUP_DIR="$work_dir/backups" PYTHONUTF8=1

"$pg_bin/psql" -X -q -v ON_ERROR_STOP=1 -d "$db_name" -f "$repo_dir/backend/local_db/schema.sql" > /dev/null
cd "$repo_dir"
"$python" backend/local_db/seed_waste_types_and_missions.py --database-url "$DATABASE_URL"
"$python" backend/local_db/seed_point_rules.py --database-url "$DATABASE_URL"
"$python" backend/local_db/seed_utehy_demo_data.py
"$pg_bin/psql" -X -q -v ON_ERROR_STOP=1 -d "$db_name" -f "$repo_dir/scripts/ios/demo_state.sql"

echo "==> Start the server"
nohup "$python" -m uvicorn app:app --app-dir backend --host 127.0.0.1 --port "$app_port" \
  > "$work_dir/logs/backend.log" 2>&1 &
echo $! > "$work_dir/backend.pid"

for _ in $(seq 1 60); do
  if curl -fsS "http://127.0.0.1:$app_port/api/health/db" 2>/dev/null | grep -q '"status":"ok"'; then
    echo "==> Ready: http://127.0.0.1:$app_port"
    exit 0
  fi
  kill -0 "$(cat "$work_dir/backend.pid")" 2>/dev/null || break
  sleep 3
done
echo "The server did not start. Last lines of its log:"
tail -40 "$work_dir/logs/backend.log"
exit 1
