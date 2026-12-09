"""Measure the real work API with 10,000 synthetic source records in an isolated DB."""

import argparse
import json
import math
import os
from pathlib import Path
import platform
import sys
from time import perf_counter

import psycopg

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from test_support.postgres import apply_schema, seed_catalog, truncate_test_database


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--replace-synthetic-data", action="store_true", required=True)
    parser.add_argument("--output", default=".runtime/p4-work-benchmark.json")
    args = parser.parse_args()
    url = os.environ.get("TEST_DATABASE_URL", "")
    if not url:
        parser.error("Set TEST_DATABASE_URL explicitly.")
    with psycopg.connect(url) as conn:
        if (
            conn.execute("select current_database()").fetchone()[0]
            != "ecoloop_p4_benchmark_test"
        ):
            parser.error("Only ecoloop_p4_benchmark_test is permitted.")
        if conn.execute("select to_regclass('public.users')").fetchone()[0]:
            if conn.execute(
                "select count(*) from users where id not like 'TEST-%'"
            ).fetchone()[0]:
                parser.error(
                    "Refusing to replace records outside the known synthetic fixture."
                )
        settings = dict(
            conn.execute(
                "select name,setting from pg_settings where name in ('server_version','fsync','synchronous_commit','full_page_writes')"
            ).fetchall()
        )
    apply_schema(url)
    truncate_test_database(url)
    seed_catalog(url)
    with psycopg.connect(url) as conn:
        conn.execute("""insert into permission_grants(id,user_id,permission,starts_at,ends_at,granted_by,reason)
            select 'BENCH-'||n,'TEST-VOLUNTEER-B','reward.fulfill',now()-interval '4 days',now()-interval '2 days','TEST-ADMIN','Synthetic performance source'
            from generate_series(1,10000) n""")
    os.environ["DATABASE_URL"] = url
    os.environ["WORK_QUEUE_ENABLED"] = "false"
    from fastapi.testclient import TestClient
    from app import app

    samples = []
    with TestClient(app) as client:
        login = client.post(
            "/api/auth/login",
            json={"email": "admin.test@hyute.edu.vn", "password": "TestPass-2026!"},
        )
        login.raise_for_status()
        headers = {"Authorization": "Bearer " + login.json()["token"]}
        start = perf_counter()
        warm = client.get("/api/admin/work?limit=25", headers=headers)
        warm.raise_for_status()
        cold_ms = (perf_counter() - start) * 1000
        assert warm.json()["stats"]["total"] >= 10000
        for _ in range(20):
            start = perf_counter()
            response = client.get("/api/admin/work?limit=25", headers=headers)
            response.raise_for_status()
            samples.append(round((perf_counter() - start) * 1000, 2))
    p95 = sorted(samples)[math.ceil(0.95 * len(samples)) - 1]
    result = {
        "synthetic": True,
        "sourceRecords": 10000,
        "samples": len(samples),
        "pageSize": 25,
        "coldMs": round(cold_ms, 2),
        "p95Ms": p95,
        "targetMs": 2000,
        "passed": p95 < 2000,
        "sampleMs": samples,
        "postgres": settings,
        "platform": platform.platform(),
        "scope": "In-process TestClient, local disposable PostgreSQL. Not production network or load validation.",
    }
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps({"passed": result["passed"], "p95Ms": p95, "report": str(output)}))
    return 0 if result["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
