import json
from typing import Any
from app.core.database import db, new_id, utc_now


def get_dashboard_overview() -> dict[str, Any]:
    orders = db.fetch_all("SELECT * FROM orders")
    invoices = db.fetch_all("SELECT * FROM invoices")
    inventory = db.fetch_all(
        """SELECT i.*, p.sku, p.name as product_name, p.reorder_point, p.unit_price
        FROM inventory i JOIN products p ON i.product_id = p.id"""
    )
    exceptions = db.fetch_all("SELECT * FROM operational_exceptions WHERE status = 'open'")
    recon_cases = db.fetch_all("SELECT * FROM reconciliation_cases WHERE status = 'pending_review'")
    actions = db.fetch_all("SELECT * FROM recommended_actions WHERE approval_status = 'pending'")
    insights = db.fetch_all("SELECT * FROM business_insights ORDER BY created_at DESC LIMIT 6")
    activities = db.fetch_all("SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 10")

    total_orders = len(orders)
    total_sales = round(sum(float(o["total_amount"]) for o in orders), 2)
    outstanding_invoices_total = round(sum(float(i["outstanding_amount"]) for i in invoices if float(i["outstanding_amount"]) > 0), 2)
    outstanding_invoices_count = sum(1 for i in invoices if float(i["outstanding_amount"]) > 0)
    inventory_shortages = sum(1 for inv in inventory if inv["status"] in ("shortage", "low_stock") or int(inv["available_qty"]) < int(inv["reorder_point"]))

    # Sales trend by order date (grouped by YYYY-MM-DD or month)
    sales_by_date: dict[str, dict[str, Any]] = {}
    for o in sorted(orders, key=lambda x: x["order_date"]):
        day = str(o["order_date"])[:10]
        if day not in sales_by_date:
            sales_by_date[day] = {"date": day, "sales": 0.0, "orders": 0}
        sales_by_date[day]["sales"] += float(o["total_amount"])
        sales_by_date[day]["orders"] += 1

    inventory_chart = [
        {
            "sku": inv["sku"],
            "name": inv["product_name"][:24],
            "available": int(inv["available_qty"]),
            "reserved": int(inv["reserved_qty"]),
            "reorder_point": int(inv["reorder_point"]),
            "incoming": int(inv["incoming_qty"]),
        }
        for inv in inventory
    ]

    finance_breakdown = [
        {"status": "Paid", "amount": round(sum(float(i["paid_amount"]) for i in invoices), 2)},
        {"status": "Unpaid / Open", "amount": round(sum(float(i["outstanding_amount"]) for i in invoices if i["status"] in ("unpaid", "partial")), 2)},
        {"status": "Overdue", "amount": round(sum(float(i["outstanding_amount"]) for i in invoices if i["status"] == "overdue"), 2)},
    ]

    return {
        "is_demo_dataset": any(o.get("is_demo") for o in orders),
        "database_mode": db.mode,
        "kpis": {
            "total_orders": total_orders,
            "total_sales_pkr": total_sales,
            "outstanding_invoices_pkr": outstanding_invoices_total,
            "outstanding_invoices_count": outstanding_invoices_count,
            "inventory_shortages": inventory_shortages,
            "pending_reconciliation_cases": len(recon_cases),
            "open_exceptions": len(exceptions),
            "pending_approvals": len(actions),
        },
        "charts": {
            "sales_trend": list(sales_by_date.values()),
            "inventory_status": inventory_chart,
            "financial_performance": finance_breakdown,
        },
        "insights": [
            {**ins, "evidence": json.loads(ins["evidence"]) if isinstance(ins["evidence"], str) else ins["evidence"]}
            for ins in insights
        ],
        "recent_activity": [
            {**act, "metadata": json.loads(act["metadata"]) if isinstance(act["metadata"], str) else act["metadata"]}
            for act in activities
        ],
    }


def analyze_inventory_shortages() -> dict[str, Any]:
    """Deterministic Python + SQL shortage calculation."""
    rows = db.fetch_all(
        """
        SELECT o.id as order_id, o.order_number, o.status as order_status, o.total_amount,
               c.name as customer_name, p.sku, p.name as product_name, p.unit_price,
               oi.quantity as ordered_qty,
               COALESCE(i.available_qty, 0) as available_qty,
               COALESCE(i.reserved_qty, 0) as reserved_qty,
               COALESCE(i.incoming_qty, 0) as incoming_qty,
               COALESCE(i.warehouse, 'Unassigned') as warehouse
        FROM orders o
        JOIN customers c ON o.customer_id = c.id
        JOIN order_items oi ON oi.order_id = o.id
        JOIN products p ON oi.product_id = p.id
        LEFT JOIN inventory i ON i.product_id = p.id
        WHERE o.status IN ('pending', 'processing')
        """
    )

    shortages = []
    for r in rows:
        ordered = int(r["ordered_qty"])
        available = int(r["available_qty"])
        incoming = int(r["incoming_qty"])
        if ordered > available:
            shortage = ordered - available
            revenue_at_risk = round(shortage * float(r["unit_price"]), 2)
            can_cover_with_incoming = incoming >= shortage
            shortages.append({
                "order_number": r["order_number"],
                "customer_name": r["customer_name"],
                "sku": r["sku"],
                "product_name": r["product_name"],
                "warehouse": r["warehouse"],
                "ordered_qty": ordered,
                "available_qty": available,
                "shortage_qty": shortage,
                "incoming_qty": incoming,
                "revenue_at_risk_pkr": revenue_at_risk,
                "fulfillment_options": [
                    f"Split-ship {available} units immediately and backorder {shortage} units"
                    + (f" (covered by {incoming} incoming units)" if can_cover_with_incoming else " (requires external supplier sourcing)"),
                    f"Source {shortage} units from vetted local Pakistani suppliers",
                ],
            })

    low_stock = db.fetch_all(
        """
        SELECT p.sku, p.name, i.warehouse, i.available_qty, i.reserved_qty, i.incoming_qty, p.reorder_point
        FROM inventory i JOIN products p ON i.product_id = p.id
        WHERE i.available_qty < p.reorder_point
        """
    )

    return {
        "order_shortages": shortages,
        "low_stock_skus": low_stock,
        "total_shortage_orders": len(shortages),
        "total_revenue_at_risk_pkr": round(sum(s["revenue_at_risk_pkr"] for s in shortages), 2),
    }


def analyze_financial_reconciliation() -> dict[str, Any]:
    """Deterministic financial reconciliation & ambiguity detection."""
    invoices = db.fetch_all(
        """SELECT inv.*, c.name as customer_name, c.customer_code
        FROM invoices inv JOIN customers c ON inv.customer_id = c.id"""
    )
    payments = db.fetch_all(
        """SELECT p.*, c.name as customer_name, c.customer_code
        FROM payments p JOIN customers c ON p.customer_id = c.id"""
    )
    cases = db.fetch_all(
        """SELECT rc.*, p.payment_reference, p.method, p.payment_date, c.name as customer_name
        FROM reconciliation_cases rc
        JOIN payments p ON rc.payment_id = p.id
        JOIN customers c ON rc.customer_id = c.id
        ORDER BY rc.created_at DESC"""
    )

    parsed_cases = []
    for c in cases:
        parsed_cases.append({
            **c,
            "candidate_invoices": json.loads(c["candidate_invoices"]) if isinstance(c["candidate_invoices"], str) else c["candidate_invoices"],
            "recommended_allocation": json.loads(c["recommended_allocation"]) if isinstance(c["recommended_allocation"], str) else c["recommended_allocation"],
        })

    total_invoiced = round(sum(float(i["total_amount"]) for i in invoices), 2)
    total_paid = round(sum(float(i["paid_amount"]) for i in invoices), 2)
    total_outstanding = round(sum(float(i["outstanding_amount"]) for i in invoices), 2)
    overdue_total = round(sum(float(i["outstanding_amount"]) for i in invoices if i["status"] == "overdue"), 2)

    return {
        "summary": {
            "total_invoiced_pkr": total_invoiced,
            "total_paid_pkr": total_paid,
            "total_outstanding_pkr": total_outstanding,
            "overdue_pkr": overdue_total,
            "ambiguous_payments_count": sum(1 for p in payments if p["reconciliation_status"] in ("ambiguous", "unmatched")),
            "pending_cases_count": sum(1 for c in parsed_cases if c["status"] == "pending_review"),
        },
        "invoices": invoices,
        "payments": payments,
        "reconciliation_cases": parsed_cases,
    }


def get_business_intelligence() -> dict[str, Any]:
    """Deterministic BI metrics: customer rankings, product performance, data quality."""
    top_customers = db.fetch_all(
        """
        SELECT c.customer_code, c.name, c.city, c.segment, c.credit_limit,
               COUNT(o.id) as order_count,
               COALESCE(SUM(o.total_amount), 0) as total_revenue
        FROM customers c
        LEFT JOIN orders o ON o.customer_id = c.id
        GROUP BY c.id
        ORDER BY total_revenue DESC, c.credit_limit DESC
        """
    )
    product_perf = db.fetch_all(
        """
        SELECT p.sku, p.name, p.category, p.unit_cost, p.unit_price,
               COALESCE(SUM(oi.quantity), 0) as units_sold,
               COALESCE(SUM(oi.line_total), 0) as total_revenue,
               ROUND((p.unit_price - p.unit_cost) / NULLIF(p.unit_price, 0) * 100, 1) as margin_pct
        FROM products p
        LEFT JOIN order_items oi ON oi.product_id = p.id
        GROUP BY p.id
        ORDER BY total_revenue DESC
        """
    )
    insights = db.fetch_all("SELECT * FROM business_insights ORDER BY created_at DESC")
    data_quality = {
        "unmatched_payments": db.fetch_one("SELECT COUNT(*) as c FROM payments WHERE invoice_id IS NULL")["c"],
        "exception_orders": db.fetch_one("SELECT COUNT(*) as c FROM orders WHERE validation_status = 'exception'")["c"],
        "low_stock_items": db.fetch_one("SELECT COUNT(*) as c FROM inventory WHERE status IN ('shortage', 'low_stock')")["c"],
    }
    latest_upload = db.fetch_one(
        "SELECT filename, detected_entity, created_at FROM uploaded_files WHERE status = 'imported' ORDER BY created_at DESC LIMIT 1"
    )
    return {
        "latest_upload": latest_upload,
        "top_customers": top_customers,
        "product_performance": product_perf,
        "insights": [
            {**i, "evidence": json.loads(i["evidence"]) if isinstance(i["evidence"], str) else i["evidence"]}
            for i in insights
        ],
        "data_quality": data_quality,
    }
