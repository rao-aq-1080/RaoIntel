from unittest.mock import MagicMock

from app.core.database import DatabaseManager


def test_postgres_queries_use_bound_parameters_and_return_mapping_rows():
    database = DatabaseManager.__new__(DatabaseManager)
    database._pool = MagicMock()
    connection = database._pool.connection.return_value.__enter__.return_value
    connection.execute.return_value.fetchone.return_value = {"id": "row-id"}

    row = database.fetch_one("SELECT id FROM items WHERE id = ?", ("row-id",))

    assert row == {"id": "row-id"}
    connection.execute.assert_called_once_with(
        "SELECT id FROM items WHERE id = %s",
        ("row-id",),
    )
