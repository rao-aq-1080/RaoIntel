from pathlib import Path
from unittest.mock import MagicMock

from app.migrate import apply_migrations


def test_migrations_run_in_order_and_are_recorded(tmp_path: Path):
    (tmp_path / "002_second.sql").write_text("SELECT 2", encoding="utf-8")
    (tmp_path / "001_first.sql").write_text("SELECT 1", encoding="utf-8")
    connection = MagicMock()
    connection.execute.return_value.fetchall.return_value = []

    applied = apply_migrations(connection, tmp_path)

    assert applied == ["001_first.sql", "002_second.sql"]
    executed_sql = [
        call.args[0]
        for call in connection.execute.call_args_list
        if call.args and call.args[0] in {"SELECT 1", "SELECT 2"}
    ]
    assert executed_sql == ["SELECT 1", "SELECT 2"]
    recorded_filenames = [
        call.args[1][0]
        for call in connection.execute.call_args_list
        if call.args
        and call.args[0].startswith(
            "INSERT INTO raointel_schema_migrations"
        )
    ]
    assert recorded_filenames == applied


def test_migrations_skip_files_already_recorded(tmp_path: Path):
    (tmp_path / "001_first.sql").write_text("SELECT 1", encoding="utf-8")
    (tmp_path / "002_second.sql").write_text("SELECT 2", encoding="utf-8")
    connection = MagicMock()
    connection.execute.return_value.fetchall.return_value = [("001_first.sql",)]

    applied = apply_migrations(connection, tmp_path)

    assert applied == ["002_second.sql"]
    connection.execute.assert_any_call("SELECT 2")
    assert not any(
        call.args and call.args[0] == "SELECT 1"
        for call in connection.execute.call_args_list
    )
