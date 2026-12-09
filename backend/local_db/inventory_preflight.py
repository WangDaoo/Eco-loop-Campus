"""Read-only stock census before/after P4. No credentials or recipients in output."""

import argparse
import json
import os
from datetime import datetime, timezone
from pathlib import Path
import psycopg
from psycopg.rows import dict_row


def inspect(url):
    with psycopg.connect(url, connect_timeout=5, row_factory=dict_row) as conn:
        conn.execute("set transaction isolation level repeatable read read only")

        def rows(statement, args=()):
            return conn.execute(statement, args).fetchall()

        database = rows("select current_database() as name")[0]["name"]
        has_inventory = rows(
            "select to_regclass('public.inventory_balances') is not null as present"
        )[0]["present"]
        rewards = rows(
            "select id,title,stock,fulfillment_kind from rewards order by id"
        )
        bins = rows("select id,name,status from bins order by id")
        pending = rows(
            "select count(*) as count from reward_redemption_batches where status='pending'"
        )[0]["count"]
        holds = rows(
            "select reward_id,sum(quantity) as quantity from reward_reservations where state='active' and expires_at>now() group by reward_id order by reward_id"
        )
        result = {
            "database": database,
            "readOnly": True,
            "capturedAt": datetime.now(timezone.utc).isoformat(),
            "mode": "legacy",
            "rewards": rewards,
            "bins": bins,
            "pendingBatches": pending,
            "reservations": holds,
            "balances": [],
            "openings": [],
        }
        if has_inventory:
            result["mode"] = rows(
                "select coalesce((select mode from inventory_runtime where id='main'),'preparing') as mode"
            )[0]["mode"]
            result["balances"] = rows(
                "select location_id,reward_id,usable,quarantine from inventory_balances order by location_id,reward_id"
            )
            result["openings"] = rows(
                "select location_id,reward_id,quantity,declared_total,reference,cancelled from inventory_openings order by created_at"
            )
            result["locations"] = rows(
                "select id,code,name,kind,status from inventory_locations order by code"
            )
            result["mappings"] = rows(
                "select id,inventory_location_id from bins where inventory_location_id is not null order by id"
            )
        return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output")
    args = parser.parse_args()
    url = os.getenv("DATABASE_URL", "").strip()
    if not url:
        parser.error(
            "Set DATABASE_URL explicitly; no production connection is inferred."
        )
    try:
        report = inspect(url)
    except psycopg.Error as error:
        print(
            json.dumps(
                {"error": "PREFLIGHT_DATABASE_UNAVAILABLE", "sqlstate": error.sqlstate}
            )
        )
        return 1
    content = json.dumps(report, ensure_ascii=False, indent=2, default=str)
    if args.output:
        target = Path(args.output)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
        print(
            json.dumps(
                {
                    "saved": str(target),
                    "readOnly": True,
                    "rewards": len(report["rewards"]),
                    "mode": report["mode"],
                },
                ensure_ascii=False,
            )
        )
    else:
        print(content)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
