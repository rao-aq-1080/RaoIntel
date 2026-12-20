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


def _calculate_scenario_result(
    *,
    revenue_pkr: Any,
    order_count: int,
    product_count: int,
    units_sold: Any,
    cost_of_goods_sold_pkr: Any,
    supplier_cost_exposure_pkr: Any,
    supplier_affected_product_count: int,
    inventory_available_units: int,
    assumptions: ScenarioAssumptions,
    order_date_start: str | None = None,
    order_date_end: str | None = None,
) -> dict[str, Any]:
    sales_factor = Decimal("1") + _decimal(assumptions.sales_change_pct) / 100
    demand_factor = Decimal("1") + _decimal(assumptions.demand_change_pct) / 100
    supplier_cost_factor = Decimal("1") + _decimal(assumptions.supplier_cost_change_pct) / 100
    expense_factor = Decimal("1") + _decimal(assumptions.operating_expense_change_pct) / 100

    baseline_revenue = _decimal(revenue_pkr)
    baseline_units = _decimal(units_sold)
    baseline_cost = _decimal(cost_of_goods_sold_pkr)
    supplier_cost_exposure = _decimal(supplier_cost_exposure_pkr)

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
            "product_count": product_count,
            "supplier_affected_product_count": supplier_affected_product_count,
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
        is_affected = supplier_id == assumptions.supplier_id if assumptions.supplier_id else True
        if is_affected:
            supplier_cost_exposure += product_cost
            if units:
                affected_products += 1

    return _calculate_scenario_result(
        revenue_pkr=revenue_pkr,
        order_count=order_count,
        product_count=len(product_rows),
        units_sold=baseline_units,
        cost_of_goods_sold_pkr=baseline_cost,
        supplier_cost_exposure_pkr=supplier_cost_exposure,
        supplier_affected_product_count=affected_products,
        inventory_available_units=inventory_available_units,
        assumptions=assumptions,
        order_date_start=order_date_start,
        order_date_end=order_date_end,
    )


_SQLITE_BASELINE_QUERY = """
WITH supplier_scope AS (
    SELECT CAST(? AS TEXT) AS supplier_id
),
order_summary AS (
    SELECT COUNT(*) AS order_count,
           COALESCE(SUM(total_amount), 0) AS revenue_pkr,
           MIN(order_date) AS order_date_start,
           MAX(order_date) AS order_date_end
    FROM orders
),
product_units AS (
    SELECT product_id, SUM(quantity) AS units_sold
    FROM order_items
    GROUP BY product_id
),
product_summary AS (
    SELECT COUNT(*) AS product_count,
           COALESCE(SUM(COALESCE(pu.units_sold, 0)), 0) AS units_sold,
           COALESCE(SUM(COALESCE(pu.units_sold, 0) * p.unit_cost), 0)
               AS cost_of_goods_sold_pkr,
           COALESCE(SUM(
               CASE WHEN scope.supplier_id IS NULL
                          OR CAST(p.supplier_id AS TEXT) = scope.supplier_id
                    THEN COALESCE(pu.units_sold, 0) * p.unit_cost ELSE 0 END
           ), 0) AS supplier_cost_exposure_pkr,
           COALESCE(SUM(
               CASE WHEN (scope.supplier_id IS NULL
                          OR CAST(p.supplier_id AS TEXT) = scope.supplier_id)
                          AND COALESCE(pu.units_sold, 0) <> 0
                    THEN 1 ELSE 0 END
           ), 0) AS supplier_affected_product_count,
           COALESCE(MAX(CASE WHEN p.supplier_id IS NOT NULL THEN 1 ELSE 0 END), 0)
               AS supplier_attribution_available
    FROM products p
    LEFT JOIN product_units pu ON pu.product_id = p.id
    CROSS JOIN supplier_scope scope
),
inventory_summary AS (
    SELECT COALESCE(SUM(available_qty), 0) AS inventory_available_units
    FROM inventory
)
SELECT o.order_count, o.revenue_pkr, o.order_date_start, o.order_date_end,
       p.product_count, p.units_sold, p.cost_of_goods_sold_pkr,
       p.supplier_cost_exposure_pkr, p.supplier_affected_product_count,
       p.supplier_attribution_available, i.inventory_available_units
FROM order_summary o
CROSS JOIN product_summary p
CROSS JOIN inventory_summary i
"""


_BASELINE_FIELDS = {
    "order_count",
    "product_count",
    "revenue_pkr",
    "order_date_start",
    "order_date_end",
    "units_sold",
    "cost_of_goods_sold_pkr",
    "supplier_cost_exposure_pkr",
    "supplier_affected_product_count",
    "supplier_attribution_available",
    "inventory_available_units",
}


def _load_baseline(supplier_id: str | None = None) -> dict[str, Any]:
    baseline = db.fetch_one(_SQLITE_BASELINE_QUERY, (supplier_id,))
    if not isinstance(baseline, dict):
        raise RuntimeError("Scenario Lab baseline query returned no aggregate result.")
    missing_fields = _BASELINE_FIELDS.difference(baseline)
    if missing_fields:
        raise RuntimeError(
            "Scenario Lab baseline is missing fields: "
            + ", ".join(sorted(missing_fields))
        )
    return baseline


def _validate_supplier(assumptions: ScenarioAssumptions) -> None:
    if assumptions.supplier_id and not db.fetch_one(
        "SELECT id FROM suppliers WHERE id = ?", (assumptions.supplier_id,)
    ):
        raise ValueError("The selected supplier was not found.")


def simulate_scenario(assumptions: ScenarioAssumptions) -> dict[str, Any]:
    _validate_supplier(assumptions)
    baseline = _load_baseline(assumptions.supplier_id)
    result = _calculate_scenario_result(
        revenue_pkr=baseline["revenue_pkr"],
        order_count=baseline["order_count"],
        product_count=baseline["product_count"],
        units_sold=baseline["units_sold"],
        cost_of_goods_sold_pkr=baseline["cost_of_goods_sold_pkr"],
        supplier_cost_exposure_pkr=baseline["supplier_cost_exposure_pkr"],
        supplier_affected_product_count=baseline["supplier_affected_product_count"],
        inventory_available_units=baseline["inventory_available_units"],
        assumptions=assumptions,
        order_date_start=baseline["order_date_start"],
        order_date_end=baseline["order_date_end"],
    )
    return {
        "inputs": assumptions.model_dump(),
        **result,
    }


def list_scenario_options() -> dict[str, Any]:
    suppliers = db.fetch_all(
        "SELECT id, supplier_code, name FROM suppliers ORDER BY name"
    )
    baseline = _load_baseline()
    return {
        "suppliers": suppliers,
        "data_basis": {
            "order_count": baseline["order_count"],
            "product_count": baseline["product_count"],
            "inventory_available_units": baseline["inventory_available_units"],
            "revenue_pkr": baseline["revenue_pkr"],
            "supplier_attribution_available": bool(
                baseline["supplier_attribution_available"]
            ),
            "order_date_start": baseline["order_date_start"],
            "order_date_end": baseline["order_date_end"],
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
