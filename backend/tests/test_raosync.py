import io
from datetime import date, timedelta
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.core.database import db, new_id, utc_now
from app.services.provider_manager import ProviderManager, ProviderError
from app.tools.business_tools import analyze_inventory_shortages, analyze_financial_reconciliation
from app.services.sentinel_service import (
    detect_overdue_receivables,
    detect_revenue_changes,
    detect_supplier_performance,
)

client = TestClient(app)


def test_health_endpoint():
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "healthy"
    assert data["service"] == "RAOINTEL Backend"
    assert "providers" in data


def test_dashboard_overview_uses_real_data():
    resp = client.get("/api/dashboard/overview")
    assert resp.status_code == 200
    data = resp.json()
    assert data["kpis"]["total_orders"] >= 8
    assert data["kpis"]["total_sales_pkr"] > 0
    assert data["kpis"]["inventory_shortages"] >= 2
    assert data["kpis"]["pending_reconciliation_cases"] >= 1
    assert data["is_demo_dataset"] is True


def test_demo2_inventory_shortage_calculation():
    analysis = analyze_inventory_shortages()
    assert analysis["total_shortage_orders"] >= 1
    ord_1042 = next((s for s in analysis["order_shortages"] if s["order_number"] == "ORD-2026-1042"), None)
    assert ord_1042 is not None
    assert ord_1042["ordered_qty"] == 100
    assert ord_1042["available_qty"] == 75
    assert ord_1042["shortage_qty"] == 25
    assert ord_1042["revenue_at_risk_pkr"] == 25 * 198000


def test_demo3_financial_reconciliation_ambiguity():
    fin = analyze_financial_reconciliation()
    assert fin["summary"]["pending_cases_count"] >= 1
    case = next((c for c in fin["reconciliation_cases"] if c["case_code"] == "REC-2026-001"), None)
    assert case is not None
    assert case["payment_amount"] == 80000.0
    assert case["status"] == "pending_review"
    assert len(case["candidate_invoices"]) >= 2


def test_sentinel_detects_revenue_change_against_historical_weekly_baseline():
    first_day = date(2026, 1, 1)
    orders = [
        {
            "order_date": (first_day + timedelta(days=day)).isoformat(),
            "total_amount": 100 if day < 28 else 700,
        }
        for day in range(35)
    ]

    alerts, coverage = detect_revenue_changes(orders, "2026-02-04T00:00:00+00:00")

    assert coverage["status"] == "ready"
    assert len(alerts) == 1
    assert alerts[0]["metric"] == "7-day revenue (PKR)"
    assert alerts[0]["observed_value"] == 4900
    assert alerts[0]["baseline_value"] == 700
    assert alerts[0]["severity"] == "critical"


def test_sentinel_marks_short_revenue_history_insufficient():
    orders = [
        {"order_date": (date(2026, 1, 1) + timedelta(days=day)).isoformat(), "total_amount": 100}
        for day in range(20)
    ]

    alerts, coverage = detect_revenue_changes(orders, "2026-01-21T00:00:00+00:00")

    assert alerts == []
    assert coverage["status"] == "insufficient"
    assert coverage["observations"] < coverage["required_observations"]


def test_sentinel_flags_supplier_score_outlier_only_with_sufficient_peers():
    suppliers = [
        {"supplier_code": f"SUP-{index}", "name": f"Supplier {index}", "reliability_score": score}
        for index, score in enumerate([10, 78, 79, 80, 80, 81, 82, 83])
    ]

    alerts, coverage = detect_supplier_performance(suppliers, "2026-02-04T00:00:00+00:00")
    insufficient_alerts, insufficient = detect_supplier_performance(
        suppliers[:4], "2026-02-04T00:00:00+00:00"
    )

    assert coverage["status"] == "ready"
    assert len(alerts) == 1
    assert alerts[0]["evidence"]["supplier_code"] == "SUP-0"
    assert insufficient_alerts == []
    assert insufficient["status"] == "insufficient"


def test_sentinel_overdue_receivables_require_past_due_and_positive_balance():
    invoices = [
        {
            "id": "past-due",
            "invoice_number": "INV-PAST-DUE",
            "due_date": "2026-02-01",
            "outstanding_amount": 250,
        },
        {
            "id": "paid",
            "invoice_number": "INV-PAID",
            "due_date": "2026-02-01",
            "outstanding_amount": 0,
        },
        {
            "id": "not-due",
            "invoice_number": "INV-NOT-DUE",
            "due_date": "2026-02-05",
            "outstanding_amount": 500,
        },
    ]

    alerts, coverage = detect_overdue_receivables(
        invoices, date(2026, 2, 4), "2026-02-04T00:00:00+00:00"
    )

    assert coverage["status"] == "ready"
    assert [alert["title"] for alert in alerts] == ["Overdue receivable: INV-PAST-DUE"]
    assert alerts[0]["observed_value"] == 250


def test_sentinel_scan_persists_alerts_and_supports_filters_and_status():
    columns = (
        "id", "alert_key", "category", "title", "severity", "metric",
        "observed_value", "baseline_value", "explanation", "evidence",
        "recommended_action", "status", "first_detected_at",
        "last_detected_at", "updated_at",
    )
    existing_alerts = db.fetch_all("SELECT * FROM sentinel_alerts")
    existing_scan_state = db.fetch_one(
        "SELECT value, updated_at FROM application_settings WHERE key = ?",
        ("sentinel_last_scan",),
    )

    try:
        scan_response = client.post("/api/sentinel/scan")
        assert scan_response.status_code == 200
        scan = scan_response.json()
        assert any(
            item["category"] == "expense_increase" and item["status"] == "unavailable"
            for item in scan["coverage"]
        )
        assert db.fetch_one("SELECT COUNT(*) AS count FROM sentinel_alerts")["count"] >= len(
            scan["alerts"]
        )

        if scan["alerts"]:
            alert = scan["alerts"][0]
            assert {
                "severity", "metric", "observed_value", "baseline_value",
                "explanation", "evidence", "recommended_action",
            } <= alert.keys()
            status_response = client.patch(
                f"/api/sentinel/alerts/{alert['id']}/status",
                json={"status": "acknowledged"},
            )
            assert status_response.status_code == 200
            filtered_response = client.get(
                "/api/sentinel/alerts",
                params={"severity": alert["severity"], "status": "acknowledged"},
            )
            assert filtered_response.status_code == 200
            assert [row["id"] for row in filtered_response.json()["alerts"]] == [alert["id"]]
    finally:
        db.execute("DELETE FROM sentinel_alerts")
        for alert in existing_alerts:
            db.execute(
                f"INSERT INTO sentinel_alerts ({', '.join(columns)}) VALUES ({', '.join('?' for _ in columns)})",
                tuple(alert[column] for column in columns),
            )
        if existing_scan_state:
            db.execute(
                """INSERT INTO application_settings (key, value, updated_at)
                   VALUES (?, ?, ?)
                   ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at""",
                (
                    "sentinel_last_scan",
                    existing_scan_state["value"],
                    existing_scan_state["updated_at"],
                ),
            )
        else:
            db.execute("DELETE FROM application_settings WHERE key = ?", ("sentinel_last_scan",))


def test_chat_orchestrator_persists_agent_runs():
    resp = client.post("/api/chat", json={"message": "Identify inventory shortages across open orders"})
    assert resp.status_code == 200
    data = resp.json()
    assert data["intent"] == "inventory_exception"
    assert len(data["events"]) >= 4
    assert data["run_id"]

    runs_resp = client.get("/api/agents/runs")
    assert runs_resp.status_code == 200
    run_ids = [r["id"] for r in runs_resp.json()["runs"]]
    assert data["run_id"] in run_ids


def test_dataset_chat_uses_dataset_context_and_history(monkeypatch):
    from app.api import routes
    from app.services.provider_manager import LLMResponse

    captured_messages = []

    async def fake_complete(messages, temperature=0.2, max_tokens=1400):
        captured_messages.extend(messages)
        return LLMResponse(
            content="The dataset has three rows.",
            provider="test-provider",
            model="test-model",
            latency_ms=10,
        )

    monkeypatch.setattr(routes.provider_manager, "complete", fake_complete)
    response = client.post(
        "/api/dataset-chat",
        json={
            "question": "How many rows are shown?",
            "dataset_name": "sample.csv",
            "dataset_context": '{"total_rows": 3, "included_rows": 3}',
            "history": [{"role": "user", "content": "What is this file?"}],
        },
    )

    assert response.status_code == 200
    assert response.json()["answer"] == "The dataset has three rows."
    assert response.json()["provider_used"] == "test-provider"
    assert "sample.csv" in captured_messages[1]["content"]
    assert captured_messages[2] == {"role": "user", "content": "What is this file?"}
    assert captured_messages[3] == {"role": "user", "content": "How many rows are shown?"}


def test_csv_upload_and_preview():
    csv_content = b"customer_code,name,city,segment,credit_limit\nCUST-TEST-1,Test Corp,Lahore,B2B,500000\nCUST-TEST-2,,Karachi,B2B,100000\n"
    up = client.post("/api/uploads", files={"file": ("test_customers.csv", io.BytesIO(csv_content), "text/csv")})
    assert up.status_code == 200
    file_id = up.json()["file_id"]

    prev = client.post("/api/imports/preview", json={"file_id": file_id})
    assert prev.status_code == 200
    pdata = prev.json()
    assert pdata["detected_table"] == "customers"
    assert pdata["total_rows"] == 2
    assert pdata["valid_rows"] == 1
    assert pdata["rejected_rows"] == 1


def test_verified_research_action_preserves_evidence_and_full_history():
    report_id = new_id()
    source_id = new_id()
    now = utc_now()
    db.execute(
        """INSERT INTO research_reports
        (id, query, status, summary, findings, comparison_table, conflicts, verification_label, provider_used, created_at)
        VALUES (?, ?, 'completed', ?, '[]', '[]', '[]', 'Independently corroborated', 'test-provider', ?)""",
        (report_id, "Solar inverter suppliers", "Two reliable sources were corroborated.", now),
    )
    db.execute(
        """INSERT INTO research_sources
        (id, report_id, title, url, domain, retrieved_at, excerpt, source_quality, verification_status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            source_id,
            report_id,
            "Supplier listing",
            "https://supplier.example/products",
            "supplier.example",
            now,
            "Supplier specifications and contact details.",
            "commercial_web",
            "Independently corroborated",
        ),
    )

    action_id = None
    try:
        create_response = client.post(f"/api/research/{report_id}/actions")
        assert create_response.status_code == 200
        created = create_response.json()
        action_id = created["action"]["id"]
        assert created["created"] is True
        assert created["action"]["approval_status"] == "pending"
        assert created["action"]["evidence"][0]["url"] == "https://supplier.example/products"

        duplicate_response = client.post(f"/api/research/{report_id}/actions")
        assert duplicate_response.status_code == 200
        assert duplicate_response.json()["created"] is False
        assert duplicate_response.json()["action"]["id"] == action_id

        approval = client.post(
            f"/api/actions/{action_id}/approve",
            json={"approved_by": "Procurement Lead", "decision_notes": "Request written quotes before purchase."},
        )
        assert approval.status_code == 200
        outcome = client.post(
            f"/api/actions/{action_id}/outcome",
            json={
                "outcome_status": "completed",
                "outcome_notes": "Three written quotations received and reviewed.",
                "completed_by": "Procurement Lead",
            },
        )
        assert outcome.status_code == 200

        history = client.get(f"/api/actions/{action_id}/history")
        assert history.status_code == 200
        events = history.json()["history"]
        assert [event["event_type"] for event in events] == [
            "action_created",
            "action_approved",
            "action_outcome_recorded",
        ]
        assert events[0]["metadata"]["evidence"][0]["url"] == "https://supplier.example/products"
        assert events[1]["metadata"]["decision_notes"] == "Request written quotes before purchase."
        assert events[2]["metadata"]["outcome_notes"] == "Three written quotations received and reviewed."
    finally:
        if action_id:
            db.execute("DELETE FROM activity_logs WHERE metadata LIKE ?", (f"%{action_id}%",))
            db.execute("DELETE FROM recommended_actions WHERE id = ?", (action_id,))
        db.execute("DELETE FROM research_sources WHERE report_id = ?", (report_id,))
        db.execute("DELETE FROM research_reports WHERE id = ?", (report_id,))


def test_sourcing_action_requires_verified_research():
    report_id = new_id()
    now = utc_now()
    db.execute(
        """INSERT INTO research_reports
        (id, query, status, summary, findings, comparison_table, conflicts, verification_label, provider_used, created_at)
        VALUES (?, ?, 'completed', ?, '[]', '[]', '[]', 'Single-source information', 'test-provider', ?)""",
        (report_id, "Uncorroborated supplier query", "Only one unverified source was found.", now),
    )
    try:
        response = client.post(f"/api/research/{report_id}/actions")
        assert response.status_code == 409
        assert db.fetch_one(
            "SELECT id FROM recommended_actions WHERE source_research_report_id = ?",
            (report_id,),
        ) is None
    finally:
        db.execute("DELETE FROM research_reports WHERE id = ?", (report_id,))


@pytest.mark.asyncio
async def test_provider_fallback_behavior():
    pm = ProviderManager()
    pm.primary_provider = "groq"
    pm.fallback_provider = "openrouter"
    pm.enable_fallback = True

    calls = []

    async def fake_call(provider, messages, temperature=0.2, max_tokens=1400):
        calls.append(provider)
        if provider == "groq":
            raise ProviderError("Simulated Groq 429 rate limit", "rate_limit", retryable=True)
        from app.services.provider_manager import LLMResponse
        return LLMResponse(content="Fallback OK", provider="openrouter", model="test-model", latency_ms=50)

    pm._call_provider = fake_call  # type: ignore
    res = await pm.complete([{"role": "user", "content": "test"}])
    assert calls == ["groq", "openrouter"]
    assert res.provider == "openrouter"
    assert res.fallback_triggered is True
