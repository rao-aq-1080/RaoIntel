from fastapi.testclient import TestClient

from app.core.database import db
from app.main import app
from app.schemas.models import ScenarioAssumptions
from app.services import scenario_service
from app.services.scenario_service import calculate_scenario_result

client = TestClient(app)


def _products():
    return [
        {"supplier_id": "supplier-a", "unit_cost": 10, "units_sold": 5},
        {"supplier_id": None, "unit_cost": 20, "units_sold": 2},
    ]


def test_scenario_calculations_combine_sales_demand_supplier_cost_and_expense_changes():
    result = calculate_scenario_result(
        revenue_pkr=1000,
        order_count=2,
        product_rows=_products(),
        inventory_available_units=12,
        assumptions=ScenarioAssumptions(
            sales_change_pct=10,
            demand_change_pct=20,
            supplier_cost_change_pct=15,
            operating_expenses_pkr=1000,
            operating_expense_change_pct=10,
        ),
    )

    assert result["metrics"]["revenue_pkr"] == {
        "baseline": 1000,
        "simulated": 1320,
        "change": 320,
        "change_pct": 32,
    }
    assert result["metrics"]["cost_of_goods_sold_pkr"]["baseline"] == 90
    assert result["metrics"]["cost_of_goods_sold_pkr"]["simulated"] == 124.2
    assert result["metrics"]["units_sold"]["simulated"] == 8.4
    assert result["metrics"]["operating_profit_pkr"]["baseline"] == -90
    assert result["metrics"]["operating_profit_pkr"]["simulated"] == 95.8
    assert result["data_basis"]["inventory_available_units"] == 12


def test_supplier_change_only_affects_products_assigned_to_selected_supplier():
    result = calculate_scenario_result(
        revenue_pkr=1000,
        order_count=2,
        product_rows=_products(),
        inventory_available_units=12,
        assumptions=ScenarioAssumptions(
            supplier_id="supplier-a",
            supplier_cost_change_pct=20,
        ),
    )

    assert result["metrics"]["cost_of_goods_sold_pkr"]["simulated"] == 100
    assert result["metrics"]["supplier_cost_exposure_pkr"]["baseline"] == 50
    assert result["metrics"]["supplier_cost_exposure_pkr"]["simulated"] == 60
    assert result["data_basis"]["supplier_affected_product_count"] == 1


def test_zero_baseline_has_no_percentage_delta_and_full_demand_drop_reaches_zero_units():
    result = calculate_scenario_result(
        revenue_pkr=0,
        order_count=0,
        product_rows=_products(),
        inventory_available_units=0,
        assumptions=ScenarioAssumptions(demand_change_pct=-100),
    )

    assert result["metrics"]["revenue_pkr"]["change_pct"] is None
    assert result["metrics"]["units_sold"]["simulated"] == 0


def test_scenario_baseline_uses_live_order_revenue_and_product_costs():
    response = client.post("/api/scenarios/simulate", json={"assumptions": {}})
    assert response.status_code == 200
    result = response.json()

    dashboard = client.get("/api/dashboard/overview").json()
    expected_cost = db.fetch_one(
        """
        SELECT COALESCE(SUM(oi.quantity * p.unit_cost), 0) AS total_cost
        FROM order_items oi JOIN products p ON p.id = oi.product_id
        """
    )["total_cost"]

    assert result["metrics"]["revenue_pkr"]["baseline"] == dashboard["kpis"]["total_sales_pkr"]
    assert result["metrics"]["cost_of_goods_sold_pkr"]["baseline"] == expected_cost
    assert result["data_basis"]["order_count"] == dashboard["kpis"]["total_orders"]


def test_scenario_baseline_aggregates_in_database_without_loading_product_rows(monkeypatch):
    def reject_product_fetch(*args, **kwargs):
        raise AssertionError(f"Unexpected product-row fetch: {args!r}, {kwargs!r}")

    monkeypatch.setattr(scenario_service.db, "fetch_all", reject_product_fetch)

    result = scenario_service.simulate_scenario(ScenarioAssumptions())

    assert result["data_basis"]["order_count"] > 0
    assert result["data_basis"]["product_count"] > 0
    assert result["metrics"]["cost_of_goods_sold_pkr"]["baseline"] > 0


def test_saved_scenario_can_be_revisited():
    response = client.post(
        "/api/scenarios",
        json={
            "name": "Scenario Lab persistence test",
            "assumptions": {
                "supplier_cost_change_pct": 12,
                "sales_change_pct": -5,
                "demand_change_pct": 8,
                "operating_expenses_pkr": 10000,
                "operating_expense_change_pct": 3,
            },
        },
    )
    assert response.status_code == 200
    saved = response.json()

    try:
        revisited = client.get(f"/api/scenarios/{saved['id']}")
        assert revisited.status_code == 200
        assert revisited.json()["inputs"] == saved["inputs"]
        assert revisited.json()["metrics"] == saved["metrics"]
        listed = client.get("/api/scenarios").json()["scenarios"]
        assert any(scenario["id"] == saved["id"] for scenario in listed)
    finally:
        db.execute("DELETE FROM scenario_runs WHERE id = ?", (saved["id"],))
