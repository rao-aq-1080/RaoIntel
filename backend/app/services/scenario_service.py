import json
from decimal import Decimal, ROUND_HALF_UP
from typing import Any

from app.core.database import db, new_id, utc_now
from app.schemas.models import ScenarioAssumptions

CENT = Decimal("0.01")


def _decimal(value: Any) -> Decimal:
    return Decimal(str(value or 0))


def _money(value: Decimal) -> float:
    return float(value.quantize(CENT, rounding=ROUND_HALF_UP))


def _metric(baseline: Decimal, simulated: Decimal, *, money: bool) -> dict[str, float | None]:
    normalize = _money if money else lambda value: float(value.quantize(CENT, rounding=ROUND_HALF_UP))
    change = simulated - baseline
    change_pct = (change / abs(baseline) * 100) if baseline else None
    return {
        "baseline": normalize(baseline),
        "simulated": normalize(simulated),
        "change": normalize(change),
        "change_pct": (
            float(change_pct.quantize(CENT, rounding=ROUND_HALF_UP))
            if change_pct is not None
            else None
        ),
    }


def calculate_scenario_result(
    *,
    revenue_pkr: float,
    order_count: int,
    product_rows: list[dict[str, Any]],
    inventory_available_units: int,
    assumptions: ScenarioAssumptions,
    order_date_start: str | None = None,
    order_date_end: str | None = None,
) -> dict[str, Any]:
    """Calculate scenario deltas from observed ledger values and explicit user assumptions."""
    sales_factor = Decimal("1") + _decimal(assumptions.sales_change_pct) / 100
    demand_factor = Decimal("1") + _decimal(assumptions.demand_change_pct) / 100
    supplier_cost_factor = Decimal("1") + _decimal(assumptions.supplier_cost_change_pct) / 100
    expense_factor = Decimal("1") + _decimal(assumptions.operating_expense_change_pct) / 100

    baseline_revenue = _decimal(revenue_pkr)
    baseline_units = Decimal("0")
    baseline_cost = Decimal("0")
    supplier_cost_exposure = Decimal("0")
    affected_products = 0

    for product in product_rows:
        units = _decimal(product.get("units_sold"))
        unit_cost = _decimal(product.get("unit_cost"))
        product_cost = units * unit_cost
        baseline_units += units
        baseline_cost += product_cost

        supplier_id = product.get("supplier_id")
        is_affected = (
            supplier_id == assumptions.supplier_id
            if assumptions.supplier_id
            else True
        )
        if is_affected:
            supplier_cost_exposure += product_cost
            if units:
                affected_products += 1

    scenario_revenue = baseline_revenue * sales_factor * demand_factor
    scenario_units = baseline_units * demand_factor
    scenario_supplier_exposure = supplier_cost_exposure * demand_factor * supplier_cost_factor
    scenario_cost = (
        baseline_cost * demand_factor
        + supplier_cost_exposure * demand_factor * (supplier_cost_factor - 1)
    )
    baseline_expenses = _decimal(assumptions.operating_expenses_pkr)
    scenario_expenses = baseline_expenses * expense_factor
    baseline_gross_profit = baseline_revenue - baseline_cost
    scenario_gross_profit = scenario_revenue - scenario_cost
    baseline_operating_profit = baseline_gross_profit - baseline_expenses
    scenario_operating_profit = scenario_gross_profit - scenario_expenses

    return {
        "metrics": {
            "revenue_pkr": _metric(baseline_revenue, scenario_revenue, money=True),
            "cost_of_goods_sold_pkr": _metric(baseline_cost, scenario_cost, money=True),
            "gross_profit_pkr": _metric(baseline_gross_profit, scenario_gross_profit, money=True),
            "operating_expenses_pkr": _metric(baseline_expenses, scenario_expenses, money=True),
            "operating_profit_pkr": _metric(
                baseline_operating_profit, scenario_operating_profit, money=True
            ),
            "supplier_cost_exposure_pkr": _metric(
                supplier_cost_exposure, scenario_supplier_exposure, money=True
            ),
            "units_sold": _metric(baseline_units, scenario_units, money=False),
        },
        "data_basis": {
            "order_count": order_count,
            "product_count": len(product_rows),
            "supplier_affected_product_count": affected_products,
            "inventory_available_units": inventory_available_units,
            "order_date_start": order_date_start,
            "order_date_end": order_date_end,
            "revenue_source": "Sum of persisted orders.total_amount",
            "cost_source": "Current products.unit_cost multiplied by observed order-item quantities",
            "supplier_cost_scope": (
                "Selected supplier products"
                if assumptions.supplier_id
                else "All products; supplier-level attribution is not applied"
            ),
        },
        "assumptions": [
            "Sales change applies to order value; demand change separately scales order value and observed item quantities.",
            "Cost of goods uses current standard product costs, not historical purchase transactions.",
            "Supplier cost changes apply only to the selected supplier when one is selected; otherwise all products are included.",
            "Operating expenses are user-entered for the same modeled period; no operating-expense ledger is available.",
            "Current inventory is shown as context only; historical order quantities are not treated as a stock forecast.",
            "Percentage deltas use the absolute baseline as the denominator; percentages are unavailable when the baseline is zero.",
        ],
    }


def _load_baseline() -> tuple[float, int, list[dict[str, Any]], int, str | None, str | None]:
    order_summary = db.fetch_one(
        """
        SELECT COUNT(*) AS order_count, COALESCE(SUM(total_amount), 0) AS revenue,
               MIN(order_date) AS order_date_start, MAX(order_date) AS order_date_end
        FROM orders
        """
    ) or {
        "order_count": 0,
        "revenue": 0,
        "order_date_start": None,
        "order_date_end": None,
    }
    product_rows = db.fetch_all(
        """
        SELECT p.id, p.supplier_id, p.unit_cost,
               COALESCE(SUM(oi.quantity), 0) AS units_sold
        FROM products p
        LEFT JOIN order_items oi ON oi.product_id = p.id
        GROUP BY p.id, p.supplier_id, p.unit_cost
        ORDER BY p.id
        """
    )
    inventory = db.fetch_one(
        "SELECT COALESCE(SUM(available_qty), 0) AS available_units FROM inventory"
    ) or {"available_units": 0}
    return (
        float(order_summary["revenue"] or 0),
        int(order_summary["order_count"] or 0),
        product_rows,
        int(inventory["available_units"] or 0),
        order_summary["order_date_start"],
        order_summary["order_date_end"],
    )


def _validate_supplier(assumptions: ScenarioAssumptions) -> None:
    if assumptions.supplier_id and not db.fetch_one(
        "SELECT id FROM suppliers WHERE id = ?", (assumptions.supplier_id,)
    ):
        raise ValueError("The selected supplier was not found.")


def simulate_scenario(assumptions: ScenarioAssumptions) -> dict[str, Any]:
    _validate_supplier(assumptions)
    revenue, order_count, product_rows, available_units, period_start, period_end = _load_baseline()
    result = calculate_scenario_result(
        revenue_pkr=revenue,
        order_count=order_count,
        product_rows=product_rows,
        inventory_available_units=available_units,
        assumptions=assumptions,
        order_date_start=period_start,
        order_date_end=period_end,
    )
    return {
        "inputs": assumptions.model_dump(),
        **result,
    }


def list_scenario_options() -> dict[str, Any]:
    suppliers = db.fetch_all(
        "SELECT id, supplier_code, name FROM suppliers ORDER BY name"
    )
    revenue, order_count, product_rows, available_units, period_start, period_end = _load_baseline()
    return {
        "suppliers": suppliers,
        "data_basis": {
            "order_count": order_count,
            "product_count": len(product_rows),
            "inventory_available_units": available_units,
            "revenue_pkr": revenue,
            "supplier_attribution_available": any(
                product.get("supplier_id") for product in product_rows
            ),
            "order_date_start": period_start,
            "order_date_end": period_end,
        },
    }


def save_scenario(name: str, assumptions: ScenarioAssumptions) -> dict[str, Any]:
    scenario_name = name.strip()
    if not scenario_name:
        raise ValueError("Scenario name cannot be blank.")
    result = simulate_scenario(assumptions)
    scenario_id = new_id()
    created_at = utc_now()
    db.execute(
        """
        INSERT INTO scenario_runs (id, name, assumptions, result, created_at)
        VALUES (?, ?, ?, ?, ?)
        """,
        (
            scenario_id,
            scenario_name,
            json.dumps(assumptions.model_dump()),
            json.dumps(result),
            created_at,
        ),
    )
    return {
        "id": scenario_id,
        "name": scenario_name,
        "created_at": created_at,
        **result,
    }


def _decode_scenario(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "created_at": row["created_at"],
        "inputs": json.loads(row["assumptions"]),
        **json.loads(row["result"]),
    }


def list_saved_scenarios() -> list[dict[str, Any]]:
    return [
        _decode_scenario(row)
        for row in db.fetch_all(
            "SELECT id, name, assumptions, result, created_at FROM scenario_runs ORDER BY created_at DESC, id"
        )
    ]


def get_saved_scenario(scenario_id: str) -> dict[str, Any] | None:
    row = db.fetch_one(
        "SELECT id, name, assumptions, result, created_at FROM scenario_runs WHERE id = ?",
        (scenario_id,),
    )
    return _decode_scenario(row) if row else None
