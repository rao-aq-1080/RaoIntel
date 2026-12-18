import hashlib
import json
from datetime import date, datetime, timedelta, timezone
from math import isfinite
from statistics import mean, median, pstdev
from typing import Any, Optional

from app.core.database import db, new_id, utc_now
from app.tools.business_tools import analyze_inventory_shortages

MIN_REVENUE_BASELINE_WEEKS = 3
MIN_SUPPLIER_SCORES = 5


def _as_date(value: Any) -> Optional[date]:
    if not value:
        return None
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def _as_finite_float(value: Any) -> Optional[float]:
    try:
        result = float(value)
    except (TypeError, ValueError):
        return None
    return result if isfinite(result) else None


def _alert_key(category: str, entity: str) -> str:
    return hashlib.sha256(f"{category}:{entity}".encode("utf-8")).hexdigest()


def _make_alert(
    *,
    category: str,
    entity: str,
    title: str,
    severity: str,
    metric: str,
    observed_value: float,
    baseline_value: float,
    explanation: str,
    evidence: dict[str, Any],
    recommended_action: str,
    detected_at: str,
) -> dict[str, Any]:
    return {
        "id": new_id(),
        "alert_key": _alert_key(category, entity),
        "category": category,
        "title": title,
        "severity": severity,
        "metric": metric,
        "observed_value": round(observed_value, 2),
        "baseline_value": round(baseline_value, 2),
        "explanation": explanation,
        "evidence": evidence,
        "recommended_action": recommended_action,
        "status": "open",
        "first_detected_at": detected_at,
        "last_detected_at": detected_at,
        "updated_at": detected_at,
    }


def detect_revenue_changes(
    orders: list[dict[str, Any]], detected_at: str
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    daily_revenue: dict[date, float] = {}
    valid_order_count = 0
    for order in orders:
        order_date = _as_date(order.get("order_date"))
        amount = _as_finite_float(order.get("total_amount"))
        if order_date is None or amount is None:
            continue
        daily_revenue[order_date] = daily_revenue.get(order_date, 0.0) + amount
        valid_order_count += 1

    if not daily_revenue:
        return [], {
            "category": "revenue_change",
            "label": "Revenue changes",
            "status": "insufficient",
            "observations": 0,
            "reason": "No orders with valid dates and amounts are available.",
        }

    first_day = min(daily_revenue)
    latest_day = max(daily_revenue)
    current_start = latest_day - timedelta(days=6)
    historical_weeks = (current_start - first_day).days // 7
    if historical_weeks < MIN_REVENUE_BASELINE_WEEKS:
        return [], {
            "category": "revenue_change",
            "label": "Revenue changes",
            "status": "insufficient",
            "observations": historical_weeks,
            "required_observations": MIN_REVENUE_BASELINE_WEEKS,
            "reason": (
                "At least three complete historical 7-day periods before the latest 7-day "
                f"period are required; {historical_weeks} are available."
            ),
        }

    def period_total(start: date) -> float:
        return sum(
            daily_revenue.get(start + timedelta(days=offset), 0.0)
            for offset in range(7)
        )

    observed = period_total(current_start)
    historical_totals = [
        period_total(current_start - timedelta(days=7 * week))
        for week in range(1, historical_weeks + 1)
    ]
    baseline = mean(historical_totals)
    deviation = abs(observed - baseline)
    standard_deviation = pstdev(historical_totals)
    unusual = deviation > 2 * standard_deviation if standard_deviation else deviation > 0
    alerts: list[dict[str, Any]] = []

    if unusual:
        z_score = deviation / standard_deviation if standard_deviation else float("inf")
        direction = "increased" if observed > baseline else "decreased"
        percent_change = (
            (observed - baseline) / abs(baseline) * 100
            if baseline
            else None
        )
        change_text = (
            f"{percent_change:+.1f}%"
            if percent_change is not None
            else "from a zero historical baseline"
        )
        alerts.append(
            _make_alert(
                category="revenue_change",
                entity="company:rolling-seven-day-revenue",
                title=f"Unusual 7-day revenue {direction}",
                severity="critical" if z_score >= 3 else "high",
                metric="7-day revenue (PKR)",
                observed_value=observed,
                baseline_value=baseline,
                explanation=(
                    f"Revenue {direction} by {change_text} versus the mean of "
                    f"{historical_weeks} preceding complete weeks. The difference exceeds "
                    "two standard deviations of those weekly totals."
                ),
                evidence={
                    "period_start": current_start.isoformat(),
                    "period_end": latest_day.isoformat(),
                    "historical_weekly_revenue": [round(value, 2) for value in historical_totals],
                    "historical_weeks": historical_weeks,
                    "valid_orders": valid_order_count,
                    "method": "7-day total compared with preceding weekly mean and population standard deviation",
                },
                recommended_action=(
                    "Review the orders, fulfillment activity, and pricing changes in this period "
                    "to explain the revenue increase."
                    if observed > baseline
                    else "Review recent order intake, cancellations, and fulfillment delays to identify the revenue decline."
                ),
                detected_at=detected_at,
            )
        )

    return alerts, {
        "category": "revenue_change",
        "label": "Revenue changes",
        "status": "ready",
        "observations": historical_weeks,
        "reason": None,
    }


def detect_overdue_receivables(
    invoices: list[dict[str, Any]], as_of: date, detected_at: str
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    alerts: list[dict[str, Any]] = []
    valid_invoices = 0
    for invoice in invoices:
        outstanding = _as_finite_float(invoice.get("outstanding_amount"))
        due_date = _as_date(invoice.get("due_date"))
        if outstanding is None or due_date is None:
            continue
        valid_invoices += 1
        days_overdue = (as_of - due_date).days
        if outstanding <= 0 or days_overdue <= 0:
            continue
        invoice_number = str(invoice.get("invoice_number") or invoice.get("id"))
        customer_name = invoice.get("customer_name") or "Unassigned customer"
        alerts.append(
            _make_alert(
                category="overdue_receivable",
                entity=str(invoice.get("id") or invoice_number),
                title=f"Overdue receivable: {invoice_number}",
                severity="high",
                metric="Overdue receivable (PKR)",
                observed_value=outstanding,
                baseline_value=0,
                explanation=(
                    f"{invoice_number} for {customer_name} has an outstanding balance "
                    f"{days_overdue} days after its due date ({due_date.isoformat()})."
                ),
                evidence={
                    "invoice_id": invoice.get("id"),
                    "invoice_number": invoice_number,
                    "customer_name": customer_name,
                    "due_date": due_date.isoformat(),
                    "days_overdue": days_overdue,
                    "outstanding_amount": outstanding,
                    "currency": invoice.get("currency", "PKR"),
                },
                recommended_action=(
                    "Contact the customer about the overdue balance and record the collection "
                    "or dispute outcome in the finance workflow."
                ),
                detected_at=detected_at,
            )
        )

    return alerts, {
        "category": "overdue_receivable",
        "label": "Overdue receivables",
        "status": "ready" if valid_invoices else "insufficient",
        "observations": valid_invoices,
        "reason": None if valid_invoices else "No invoices with valid due dates and balances are available.",
    }


def _quartiles(values: list[float]) -> tuple[float, float]:
    ordered = sorted(values)
    midpoint = len(ordered) // 2
    lower_half = ordered[:midpoint]
    upper_half = ordered[midpoint + (len(ordered) % 2):]
    return median(lower_half), median(upper_half)


def detect_supplier_performance(
    suppliers: list[dict[str, Any]], detected_at: str
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    scored = [
        (supplier, score)
        for supplier in suppliers
        if (score := _as_finite_float(supplier.get("reliability_score"))) is not None
    ]
    scores = [score for _, score in scored]
    if len(scores) < MIN_SUPPLIER_SCORES:
        return [], {
            "category": "supplier_performance",
            "label": "Supplier performance",
            "status": "insufficient",
            "observations": len(scores),
            "required_observations": MIN_SUPPLIER_SCORES,
            "reason": (
                "Supplier performance analysis requires at least five recorded reliability "
                f"scores; {len(scores)} are available. Delivery history is not present in the current schema."
            ),
        }

    first_quartile, third_quartile = _quartiles(scores)
    spread = third_quartile - first_quartile
    lower_fence = first_quartile - 1.5 * spread
    severe_fence = first_quartile - 3 * spread
    peer_baseline = median(scores)
    alerts = []
    for supplier, score in scored:
        if score >= lower_fence:
            continue
        code = str(supplier.get("supplier_code") or supplier.get("id"))
        name = supplier.get("name") or code
        alerts.append(
            _make_alert(
                category="supplier_performance",
                entity=code,
                title=f"Supplier reliability outlier: {name}",
                severity="critical" if score < severe_fence else "high",
                metric="Supplier reliability score",
                observed_value=score,
                baseline_value=peer_baseline,
                explanation=(
                    f"{name}'s reliability score is below the peer lower fence "
                    f"({lower_fence:.2f}), derived from the supplier score interquartile range."
                ),
                evidence={
                    "supplier_id": supplier.get("id"),
                    "supplier_code": code,
                    "supplier_name": name,
                    "reliability_score": score,
                    "peer_median": peer_baseline,
                    "peer_count": len(scores),
                    "peer_lower_fence": lower_fence,
                },
                recommended_action=(
                    "Review recent supplier quality and service records, then update the "
                    "supplier score with verified performance evidence."
                ),
                detected_at=detected_at,
            )
        )

    return alerts, {
        "category": "supplier_performance",
        "label": "Supplier performance",
        "status": "ready",
        "observations": len(scores),
        "reason": "Analysis uses recorded reliability scores; delivery/on-time history is not present in the current schema.",
    }


def _coverage_for_inventory() -> dict[str, Any]:
    result = db.fetch_one("SELECT COUNT(*) AS count FROM inventory")
    count = int(result["count"]) if result else 0
    return {
        "category": "inventory",
        "label": "Inventory shortages",
        "status": "ready" if count else "insufficient",
        "observations": count,
        "reason": None if count else "No inventory records are available.",
    }


def analyze_sentinel() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    detected_at = utc_now()
    now = datetime.now(timezone.utc)
    alerts: list[dict[str, Any]] = []
    coverage: list[dict[str, Any]] = []

    revenue_alerts, revenue_coverage = detect_revenue_changes(
        db.fetch_all("SELECT order_date, total_amount FROM orders"),
        detected_at,
    )
    alerts.extend(revenue_alerts)
    coverage.append(revenue_coverage)

    inventory_analysis = analyze_inventory_shortages()
    inventory_coverage = _coverage_for_inventory()
    coverage.append(inventory_coverage)
    if inventory_coverage["status"] == "ready":
        for row in inventory_analysis["order_shortages"]:
            shortage = float(row["shortage_qty"])
            incoming = float(row["incoming_qty"])
            order_number = str(row["order_number"])
            sku = str(row["sku"])
            alerts.append(
                _make_alert(
                    category="inventory_shortage",
                    entity=f"order:{order_number}:sku:{sku}",
                    title=f"Open order inventory shortage: {order_number}",
                    severity="critical" if incoming < shortage else "high",
                    metric="Fulfillment shortfall (units)",
                    observed_value=shortage,
                    baseline_value=0,
                    explanation=(
                        f"{order_number} needs {row['ordered_qty']} units of {sku}; "
                        f"{row['available_qty']} are available and {incoming} are incoming."
                    ),
                    evidence=row,
                    recommended_action="Review split-shipment or supplier sourcing options before confirming fulfillment.",
                    detected_at=detected_at,
                )
            )

        for row in inventory_analysis["low_stock_skus"]:
            available = float(row["available_qty"])
            reorder_point = float(row["reorder_point"])
            sku = str(row["sku"])
            warehouse = str(row["warehouse"])
            alerts.append(
                _make_alert(
                    category="low_stock",
                    entity=f"sku:{sku}:warehouse:{warehouse}",
                    title=f"Below reorder point: {sku}",
                    severity="critical" if available <= 0 else "high",
                    metric="Available inventory (units)",
                    observed_value=available,
                    baseline_value=reorder_point,
                    explanation=(
                        f"{row['name']} at {warehouse} has {available:g} available units, "
                        f"below its reorder point of {reorder_point:g}."
                    ),
                    evidence=row,
                    recommended_action="Review demand and incoming stock, then create or confirm a replenishment plan.",
                    detected_at=detected_at,
                )
            )

    invoices = db.fetch_all(
        """SELECT inv.id, inv.invoice_number, inv.due_date, inv.outstanding_amount,
                  inv.currency, c.name AS customer_name
           FROM invoices inv
           JOIN customers c ON c.id = inv.customer_id"""
    )
    overdue_alerts, receivables_coverage = detect_overdue_receivables(
        invoices,
        now.date(),
        detected_at,
    )
    alerts.extend(overdue_alerts)
    coverage.append(receivables_coverage)

    suppliers = db.fetch_all(
        "SELECT id, supplier_code, name, reliability_score FROM suppliers"
    )
    supplier_alerts, supplier_coverage = detect_supplier_performance(suppliers, detected_at)
    alerts.extend(supplier_alerts)
    coverage.append(supplier_coverage)

    coverage.append({
        "category": "expense_increase",
        "label": "Expense increases",
        "status": "unavailable",
        "observations": 0,
        "reason": (
            "The current schema has product unit costs but no dated expense transactions; "
            "cost increases cannot be measured from the available records."
        ),
    })
    return alerts, coverage


def _deserialize_alert(row: dict[str, Any]) -> dict[str, Any]:
    evidence = row.get("evidence")
    if isinstance(evidence, str):
        row["evidence"] = json.loads(evidence)
    return row


def _read_scan_state() -> Optional[dict[str, Any]]:
    row = db.fetch_one(
        "SELECT value FROM application_settings WHERE key = ?",
        ("sentinel_last_scan",),
    )
    if not row:
        return None
    value = row["value"]
    return json.loads(value) if isinstance(value, str) else value


def list_sentinel_alerts(
    severity: Optional[str] = None,
    status: Optional[str] = None,
) -> dict[str, Any]:
    clauses = []
    params: list[str] = []
    if severity:
        clauses.append("severity = ?")
        params.append(severity)
    if status:
        clauses.append("status = ?")
        params.append(status)
    where_clause = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = db.fetch_all(
        f"""SELECT * FROM sentinel_alerts {where_clause}
            ORDER BY CASE severity WHEN 'critical' THEN 1 WHEN 'high' THEN 2
                     WHEN 'medium' THEN 3 ELSE 4 END,
                     last_detected_at DESC""",
        tuple(params),
    )
    counts = db.fetch_all(
        "SELECT status, COUNT(*) AS count FROM sentinel_alerts GROUP BY status"
    )
    return {
        "alerts": [_deserialize_alert(row) for row in rows],
        "counts": {row["status"]: int(row["count"]) for row in counts},
        "last_scan": _read_scan_state(),
    }


def run_sentinel_scan() -> dict[str, Any]:
    alerts, coverage = analyze_sentinel()
    detected_at = utc_now()
    existing_active = db.fetch_all(
        "SELECT id, alert_key FROM sentinel_alerts WHERE status IN ('open', 'acknowledged')"
    )
    active_keys = {alert["alert_key"] for alert in alerts}

    for alert in alerts:
        db.execute(
            """INSERT INTO sentinel_alerts
               (id, alert_key, category, title, severity, metric, observed_value,
                baseline_value, explanation, evidence, recommended_action, status,
                first_detected_at, last_detected_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)
               ON CONFLICT(alert_key) DO UPDATE SET
                 category = excluded.category,
                 title = excluded.title,
                 severity = excluded.severity,
                 metric = excluded.metric,
                 observed_value = excluded.observed_value,
                 baseline_value = excluded.baseline_value,
                 explanation = excluded.explanation,
                 evidence = excluded.evidence,
                 recommended_action = excluded.recommended_action,
                 status = CASE WHEN sentinel_alerts.status = 'resolved'
                               THEN 'open' ELSE sentinel_alerts.status END,
                 last_detected_at = excluded.last_detected_at,
                 updated_at = excluded.updated_at""",
            (
                alert["id"],
                alert["alert_key"],
                alert["category"],
                alert["title"],
                alert["severity"],
                alert["metric"],
                alert["observed_value"],
                alert["baseline_value"],
                alert["explanation"],
                json.dumps(alert["evidence"]),
                alert["recommended_action"],
                detected_at,
                detected_at,
                detected_at,
            ),
        )

    for existing in existing_active:
        if existing["alert_key"] not in active_keys:
            db.execute(
                "UPDATE sentinel_alerts SET status = 'resolved', updated_at = ? WHERE id = ?",
                (detected_at, existing["id"]),
            )

    scan_state = {
        "scanned_at": detected_at,
        "coverage": coverage,
        "detected_count": len(alerts),
    }
    db.execute(
        """INSERT INTO application_settings (key, value, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at""",
        ("sentinel_last_scan", json.dumps(scan_state), detected_at),
    )

    result = list_sentinel_alerts()
    result.update(scan_state)
    return result


def set_sentinel_alert_status(alert_id: str, status: str) -> Optional[dict[str, Any]]:
    current = db.fetch_one("SELECT id FROM sentinel_alerts WHERE id = ?", (alert_id,))
    if not current:
        return None
    db.execute(
        "UPDATE sentinel_alerts SET status = ?, updated_at = ? WHERE id = ?",
        (status, utc_now(), alert_id),
    )
    row = db.fetch_one("SELECT * FROM sentinel_alerts WHERE id = ?", (alert_id,))
    return _deserialize_alert(row) if row else None
