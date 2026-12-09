# Eco-loop Campus Local PostgreSQL

This folder contains the standalone PostgreSQL database for running Eco-loop Campus without Supabase limits.

## Files

- `schema.sql`: production schema only. It creates tables, indexes, and QR/Ecopoint transaction functions. It does not insert demo data.
- `smoke_qr_flow.sql`: transaction-based smoke test. It inserts temporary `E2E_` data, confirms a QR flow, then rolls back.
- `init_local_postgres.ps1`: initializes the local database and applies `schema.sql`.
- `seed_utehy_demo_data.py`: optional realistic UTEHY demo dataset for admin testing. It removes only old `E2E_` test rows, then upserts fixed `UTEHY_` demo rows.

## Run

```powershell
powershell -ExecutionPolicy Bypass -File backend\local_db\init_local_postgres.ps1
```

The script stores local secrets in `.runtime/`, which must not be committed.

## Location inventory cutover (P4)

`inventory_preflight.py` requires an explicit `DATABASE_URL` and reads stock, holds and location balances in a read-only snapshot. It never activates the new inventory mode. See [the P4 runbook](../../docs/p4-inventory-workqueue-pilot-runbook-2026-12-09.md) for physical counting, opening balances, activation, recovery and pilot acceptance.

`benchmark_work_queue.py --replace-synthetic-data` replaces synthetic fixtures only in a database named `ecoloop_p4_benchmark_test`. `scripts/run_p4_pilot_drill.ps1` accepts only `ecoloop_p4_pilot_test`. Both are rehearsal tools; neither should be used against production data.

## Seed realistic UTEHY demo data

Run this only when you want prebuilt demo data on a local/server PostgreSQL database:

```bat
scripts\seed_utehy_demo_data.bat
```

Demo accounts use temporary password `123456`. The script keeps `schema.sql` production-clean and does not truncate real tables.

To remove only the demo rows created by the UTEHY seed script:

```bat
scripts\cleanup_utehy_demo_data.bat
```
