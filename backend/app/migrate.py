from pathlib import Path

import psycopg
from psycopg import Connection

from app.config import BASE_DIR, settings

MIGRATIONS_DIR = BASE_DIR / "migrations"


def apply_migrations(
    connection: Connection,
    migrations_dir: Path = MIGRATIONS_DIR,
) -> list[str]:
    migrations = sorted(migrations_dir.glob("*.sql"))
    if not migrations:
        raise RuntimeError(f"No SQL migrations found in {migrations_dir}.")

    with connection.transaction():
        connection.execute(
            """CREATE TABLE IF NOT EXISTS raointel_schema_migrations (
                filename TEXT PRIMARY KEY,
                applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )"""
        )
        applied = {
            row[0]
            for row in connection.execute(
                "SELECT filename FROM raointel_schema_migrations"
            ).fetchall()
        }

    newly_applied = []
    for migration in migrations:
        if migration.name in applied:
            continue

        print(f"Applying database migration {migration.name}")
        with connection.transaction():
            connection.execute(migration.read_text(encoding="utf-8"))
            connection.execute(
                "INSERT INTO raointel_schema_migrations (filename) VALUES (%s)",
                (migration.name,),
            )
        newly_applied.append(migration.name)

    return newly_applied


def main() -> None:
    database_url = settings.SUPABASE_DB_URL.strip()
    if not database_url:
        raise SystemExit("SUPABASE_DB_URL is required to apply database migrations.")

    with psycopg.connect(
        database_url,
        connect_timeout=15,
        prepare_threshold=None,
    ) as connection:
        applied = apply_migrations(connection)

    if applied:
        print(f"Applied {len(applied)} database migration(s).")
    else:
        print("Database schema is already up to date.")


if __name__ == "__main__":
    main()
