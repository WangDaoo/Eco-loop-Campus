"""Optional durable work projection/reminder worker, safe with multiple processes."""

import asyncio
import psycopg
from datetime import datetime, timezone
from work_queue import reconcile

status = {"running": False, "lastSuccess": None, "lastError": None}


def run_once(database_url):
    with psycopg.connect(database_url, connect_timeout=5) as conn:
        return reconcile(conn)


async def run(database_url):
    status["running"] = True
    try:
        while True:
            try:
                await asyncio.to_thread(run_once, database_url)
                status.update(
                    lastSuccess=datetime.now(timezone.utc).isoformat(), lastError=None
                )
            except (psycopg.Error, OSError) as error:
                status["lastError"] = (
                    getattr(error, "sqlstate", None) or type(error).__name__
                )
            await asyncio.sleep(30)
    finally:
        status["running"] = False
