"""Apply the reviewed schema upgrade atomically to an existing installation."""

import os
from pathlib import Path

import psycopg


def main():
    project_dir = Path(__file__).resolve().parents[2]
    database_url = os.getenv("DATABASE_URL", "").strip()
    if not database_url:
        database_url = (project_dir / ".runtime" / "DATABASE_URL.txt").read_text(encoding="utf-8").strip()
    schema = (Path(__file__).parent / "schema.sql").read_text(encoding="utf-8")
    with psycopg.connect(database_url) as connection:
        connection.execute(schema, prepare=False)
    print("Eco-loop Campus schema upgrade completed.")


if __name__ == "__main__":
    main()
