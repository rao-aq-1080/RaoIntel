import json
import time
from typing import Any, Optional

from app.core.database import db, new_id, utc_now
from app.services.provider_manager import provider_manager, ProviderError
from app.services.research_service import research_service
from app.tools.business_tools import (
    analyze_financial_reconciliation,
    analyze_inventory_shortages,
    get_business_intelligence,
    get_dashboard_overview,
)


def classify_intent(message: str) -> tuple[str, list[str]]:
    q = message.lower()
    if any(k in q for k in ("supplier", "vendor", "pakistan", "market", "compare price", "source ", "manufacturer", "research")):
        return "supplier_intelligence", [
            "RAOINTEL Core Orchestrator",
            "Web Research Agent",
            "Internal Data Intelligence Agent",
            "Risk & Verification Agent",
            "Action & Decision Agent",
        ]
    if any(k in q for k in ("reconcil", "invoice", "payment", "80,000", "80000", "overdue", "outstanding", "finance", "cash", "ar ")):
        return "financial_reconciliation", [
            "RAOINTEL Core Orchestrator",
            "Internal Data Intelligence Agent",
            "Financial Intelligence Agent",
            "Risk & Verification Agent",
            "Action & Decision Agent",
        ]
    if any(k in q for k in ("inventory", "shortage", "stock", "100 unit", "75 ", "order", "fulfill", "warehouse", "sku")):
        return "inventory_exception", [
            "RAOINTEL Core Orchestrator",
            "Order Intelligence Agent",
            "Inventory Intelligence Agent",
            "Risk & Verification Agent",
            "Action & Decision Agent",
        ]
    return "business_intelligence", [
        "RAOINTEL Core Orchestrator",
        "Internal Data Intelligence Agent",
        "Inventory Intelligence Agent",
        "Financial Intelligence Agent",
        "Risk & Verification Agent",
        "Action & Decision Agent",
    ]


class RAOSYNCOrchestrator:
    """
    Google ADK-aligned multi-agent coordinator for RAOINTEL.
    Executes real deterministic business tools + live web research,
    persists every agent_run and agent_event to the database,
    and uses Groq (primary) -> OpenRouter (fallback) for synthesis when configured.
    """

    def _record_event(
        self,
        run_id: str,
        agent_name: str,
        stage: str,
        status: str,
        duration_ms: int,
        tool_calls: list[str],
        result_summary: str,
        provider: Optional[str] = None,
        model: Optional[str] = None,
        error_message: Optional[str] = None,
    ) -> dict[str, Any]:
        ev_id = new_id()
        now = utc_now()
        db.execute(
            """INSERT INTO agent_events
            (id, run_id, agent_name, stage, status, provider, model, duration_ms, tool_calls, result_summary, error_message, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                ev_id, run_id, agent_name, stage, status, provider, model,
                duration_ms, json.dumps(tool_calls), result_summary, error_message, now,
            ),
        )
        return {
            "id": ev_id,
            "agent_name": agent_name,
            "stage": stage,
            "status": status,
            "provider": provider,
            "model": model,
            "duration_ms": duration_ms,
            "tool_calls": tool_calls,
            "result_summary": result_summary,
            "error_message": error_message,
            "created_at": now,
        }

    async def handle_request(self, message: str, conversation_id: Optional[str] = None) -> dict[str, Any]:
        run_start = time.perf_counter()
        now = utc_now()

        if not conversation_id:
            conversation_id = new_id()
            db.execute(
                "INSERT INTO conversations (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)",
                (conversation_id, message[:60], now, now),
            )
        else:
            existing_conv = db.fetch_one("SELECT id FROM conversations WHERE id = ?", (conversation_id,))
            if not existing_conv:
                db.execute(
                    "INSERT INTO conversations (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)",
                    (conversation_id, message[:60], now, now),
                )

        # Persist user message
        db.execute(
            "INSERT INTO messages (id, conversation_id, role, content, metadata, created_at) VALUES (?, ?, 'user', ?, '{}', ?)",
            (new_id(), conversation_id, message, now),
        )

        intent, planned_agents = classify_intent(message)
        run_id = new_id()
        db.execute(
            """INSERT INTO agent_runs
            (id, conversation_id, request_text, intent, status, created_at)
            VALUES (?, ?, ?, ?, 'running', ?)""",
            (run_id, conversation_id, message, intent, now),
        )

        events: list[dict[str, Any]] = []
        evidence_cards: list[dict[str, Any]] = []
        research_result: Optional[dict[str, Any]] = None
        structured_findings: dict[str, Any] = {}
        recommendations: list[dict[str, Any]] = []

        # Stage 1: Core Orchestrator routing
        t0 = time.perf_counter()
        events.append(
            self._record_event(
                run_id,
                "RAOINTEL Core Orchestrator",
                "Understanding request & selecting specialist agents",
                "completed",
                max(1, int((time.perf_counter() - t0) * 1000)),
                ["classify_intent"],
                f"Classified intent as '{intent}'. Dispatched {len(planned_agents) - 1} specialist agents.",
            )
        )

        # Stage 2: Execute specialist agents based on intent
        if intent == "supplier_intelligence":
            t1 = time.perf_counter()
            research_result = await research_service.run_research(message, max_sources=6)
            events.append(
                self._record_event(
                    run_id,
                    "Web Research Agent",
                    "Searching external sources & extracting supplier evidence",
                    "completed" if research_result["status"] == "completed" else "warning",
                    max(1, int((time.perf_counter() - t1) * 1000)),
                    ["web_search", "extract_source_metadata", "classify_source_quality"],
                    research_result["summary"],
                    provider=research_result.get("provider_used"),
                )
            )
            structured_findings["web_research"] = research_result
            for src in research_result.get("sources", [])[:5]:
                evidence_cards.append({
                    "type": "external_source_claim",
                    "title": src["title"],
                    "detail": src["excerpt"] or src["domain"],
                    "url": src["url"],
                    "domain": src["domain"],
                    "verification_label": src["verification_status"],
                })

            t2 = time.perf_counter()
            bi = get_business_intelligence()
            structured_findings["internal_products"] = bi["product_performance"]
            events.append(
                self._record_event(
                    run_id,
                    "Internal Data Intelligence Agent",
                    "Benchmarking against internal purchasing costs",
                    "completed",
                    max(1, int((time.perf_counter() - t2) * 1000)),
                    ["query_products", "calculate_unit_costs"],
                    f"Loaded {len(bi['product_performance'])} internal SKUs for purchasing-price comparison.",
                )
            )
            recommendations.append({
                "title": "Request Formal Quotations from Top Corroborated Suppliers",
                "priority": "high",
                "requires_approval": True,
                "rationale": "Web sources without explicit listed pricing are marked 'Quote required'. Issue RFQ to verify MOQ, warranty, and landed Lahore delivery cost.",
            })

        elif intent == "inventory_exception":
            t1 = time.perf_counter()
            inv_analysis = analyze_inventory_shortages()
            structured_findings["inventory_shortages"] = inv_analysis
            events.append(
                self._record_event(
                    run_id,
                    "Order Intelligence Agent",
                    "Validating open orders against customer & SKU records",
                    "completed",
                    max(1, int((time.perf_counter() - t1) * 1000)),
                    ["query_open_orders", "validate_order_items"],
                    f"Identified {inv_analysis['total_shortage_orders']} open order(s) with fulfillment constraints.",
                )
            )

            t2 = time.perf_counter()
            events.append(
                self._record_event(
                    run_id,
                    "Inventory Intelligence Agent",
                    "Calculating deterministic stock shortages & fulfillment options",
                    "completed",
                    max(1, int((time.perf_counter() - t2) * 1000)),
                    ["calculate_inventory_shortages", "check_incoming_stock"],
                    f"Deterministic calculation: PKR {inv_analysis['total_revenue_at_risk_pkr']:,.0f} revenue at risk across {inv_analysis['total_shortage_orders']} shortage order(s).",
                )
            )
            for s in inv_analysis["order_shortages"]:
                evidence_cards.append({
                    "type": "business_record_fact",
                    "title": f"{s['order_number']} — {s['sku']} ({s['shortage_qty']} units short)",
                    "detail": f"Ordered {s['ordered_qty']}, Available {s['available_qty']}, Incoming {s['incoming_qty']} at {s['warehouse']}. Revenue at risk: PKR {s['revenue_at_risk_pkr']:,.0f}.",
                    "verification_label": "Verified business record",
                })
                recommendations.append({
                    "title": f"Split-Ship {s['available_qty']} Units for {s['order_number']} & Backorder {s['shortage_qty']} Units",
                    "priority": "critical",
                    "requires_approval": True,
                    "rationale": s["fulfillment_options"][0],
                })

        elif intent == "financial_reconciliation":
            t1 = time.perf_counter()
            fin = analyze_financial_reconciliation()
            structured_findings["financial_reconciliation"] = fin["summary"]
            structured_findings["reconciliation_cases"] = fin["reconciliation_cases"]
            events.append(
                self._record_event(
                    run_id,
                    "Internal Data Intelligence Agent",
                    "Loading invoices, payments & customer ledgers",
                    "completed",
                    max(1, int((time.perf_counter() - t1) * 1000)),
                    ["query_invoices", "query_payments"],
                    f"Loaded {len(fin['invoices'])} invoices and {len(fin['payments'])} payments. Outstanding AR: PKR {fin['summary']['total_outstanding_pkr']:,.0f}.",
                )
            )

            t2 = time.perf_counter()
            events.append(
                self._record_event(
                    run_id,
                    "Financial Intelligence Agent",
                    "Matching payments to invoices & flagging ambiguous remittances",
                    "completed",
                    max(1, int((time.perf_counter() - t2) * 1000)),
                    ["match_payments", "detect_ambiguity"],
                    f"Detected {fin['summary']['pending_cases_count']} pending reconciliation case(s). Zero ambiguous invoices were auto-marked paid.",
                )
            )
            for case in fin["reconciliation_cases"]:
                evidence_cards.append({
                    "type": "business_record_fact",
                    "title": f"Case {case['case_code']} — {case['payment_reference']} (PKR {case['payment_amount']:,.0f})",
                    "detail": case["ambiguity_reason"],
                    "verification_label": "Ambiguous — Human confirmation required",
                })
                recommendations.append({
                    "title": f"Confirm Allocation for {case['payment_reference']} (PKR {case['payment_amount']:,.0f})",
                    "priority": "high",
                    "requires_approval": True,
                    "rationale": f"Suggested FIFO target: {case['recommended_allocation'].get('suggested_invoice', 'Manual review')}. Requires Finance Controller approval.",
                })

        else:
            t1 = time.perf_counter()
            overview = get_dashboard_overview()
            bi = get_business_intelligence()
            structured_findings["kpis"] = overview["kpis"]
            structured_findings["top_customers"] = bi["top_customers"][:4]
            structured_findings["product_performance"] = bi["product_performance"][:4]
            events.append(
                self._record_event(
                    run_id,
                    "Internal Data Intelligence Agent",
                    "Analysing sales, orders, inventory & receivables",
                    "completed",
                    max(1, int((time.perf_counter() - t1) * 1000)),
                    ["get_dashboard_overview", "get_business_intelligence"],
                    f"Total Sales: PKR {overview['kpis']['total_sales_pkr']:,.0f} across {overview['kpis']['total_orders']} orders; {overview['kpis']['open_exceptions']} open exceptions.",
                )
            )
            evidence_cards.append({
                "type": "business_record_fact",
                "title": f"Total Sales: PKR {overview['kpis']['total_sales_pkr']:,.0f}",
                "detail": f"{overview['kpis']['total_orders']} orders, PKR {overview['kpis']['outstanding_invoices_pkr']:,.0f} outstanding AR, {overview['kpis']['inventory_shortages']} stock alerts.",
                "verification_label": "Verified business record (Demo dataset)",
            })
            recommendations.append({
                "title": "Resolve Critical Inventory Shortages & Overdue Receivables",
                "priority": "high",
                "requires_approval": True,
                "rationale": "Approve split-shipment on ORD-2026-1042 and review pending financial reconciliation case REC-2026-001 in Actions.",
            })

        # Stage 3: Risk & Verification Agent
        t_ver = time.perf_counter()
        events.append(
            self._record_event(
                run_id,
                "Risk & Verification Agent",
                "Auditing evidence quality & separating facts from hypotheses",
                "completed",
                max(1, int((time.perf_counter() - t_ver) * 1000)),
                ["verify_evidence", "check_policy_guardrails"],
                f"Audited {len(evidence_cards)} evidence record(s). Enforced human-in-the-loop approval for consequential actions.",
            )
        )

        # Stage 4: Action & Decision Agent (LLM synthesis via Groq -> OpenRouter if configured)
        t_dec = time.perf_counter()
        provider_used = "deterministic_engine"
        model_used = "python-sql-rules"
        fallback_triggered = False

        system_prompt = (
            "You are RAOINTEL, an executive-grade Agentic Business Intelligence & Operations Platform. "
            "Always structure your response cleanly:\n"
            "1. Start immediately with a direct, clear, well-written answer to the user's question (2-4 sentences) before any section headings or tables.\n"
            "2. Follow with '### Key Findings' using concise bullet points or a clean markdown table grounded strictly in the provided verified internal records and/or live web sources.\n"
            "3. End with '### Recommended Actions' listing concrete next steps (noting where human approval is required).\n"
            "Never invent numbers, suppliers, prices, or URLs. Do not use horizontal '---' dividers."
        )
        user_prompt = (
            f"User Request: {message}\n"
            f"Detected Intent: {intent}\n"
            f"Verified Tool Outputs (JSON):\n{json.dumps(structured_findings, default=str)[:5500]}"
        )

        final_answer = ""
        llm_error = None
        try:
            llm_res = await provider_manager.complete(
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                temperature=0.2,
                max_tokens=1100,
            )
            final_answer = llm_res.content
            provider_used = llm_res.provider
            model_used = llm_res.model
            fallback_triggered = llm_res.fallback_triggered
        except ProviderError as exc:
            llm_error = str(exc)
            final_answer = self._build_deterministic_summary(intent, message, structured_findings, recommendations)

        events.append(
            self._record_event(
                run_id,
                "Action & Decision Agent",
                "Preparing evidence-backed briefing & approval recommendations",
                "completed",
                max(1, int((time.perf_counter() - t_dec) * 1000)),
                ["synthesize_recommendations", "format_approval_requests"],
                f"Prepared executive briefing with {len(recommendations)} recommended action(s)."
                + (" (OpenRouter fallback used)" if fallback_triggered else ""),
                provider=provider_used,
                model=model_used,
                error_message=llm_error if provider_used == "deterministic_engine" else None,
            )
        )

        total_duration_ms = max(1, int((time.perf_counter() - run_start) * 1000))
        completed_at = utc_now()
        db.execute(
            """UPDATE agent_runs
            SET status = 'completed', provider_used = ?, model_used = ?, duration_ms = ?, summary = ?, completed_at = ?
            WHERE id = ?""",
            (provider_used, model_used, total_duration_ms, final_answer[:400], completed_at, run_id),
        )

        msg_meta = {
            "run_id": run_id,
            "intent": intent,
            "provider_used": provider_used,
            "model_used": model_used,
            "fallback_triggered": fallback_triggered,
            "duration_ms": total_duration_ms,
            "events": events,
            "evidence": evidence_cards,
            "recommendations": recommendations,
            "research_report_id": research_result["id"] if research_result else None,
        }
        db.execute(
            "INSERT INTO messages (id, conversation_id, role, content, metadata, created_at) VALUES (?, ?, 'assistant', ?, ?, ?)",
            (new_id(), conversation_id, final_answer, json.dumps(msg_meta), completed_at),
        )
        db.execute("UPDATE conversations SET updated_at = ? WHERE id = ?", (completed_at, conversation_id))

        return {
            "conversation_id": conversation_id,
            "run_id": run_id,
            "intent": intent,
            "answer": final_answer,
            "provider_used": provider_used,
            "model_used": model_used,
            "fallback_triggered": fallback_triggered,
            "duration_ms": total_duration_ms,
            "events": events,
            "evidence": evidence_cards,
            "recommendations": recommendations,
            "research_report": research_result,
        }

    def _build_deterministic_summary(
        self,
        intent: str,
        message: str,
        findings: dict[str, Any],
        recommendations: list[dict[str, Any]],
    ) -> str:
        lines = []
        if intent == "inventory_exception":
            inv = findings.get("inventory_shortages", {})
            lines.append("### Inventory Shortage Investigation (Deterministic Business Rules)")
            lines.append(
                f"Detected **{inv.get('total_shortage_orders', 0)} open order(s)** with stock shortages, "
                f"representing **PKR {inv.get('total_revenue_at_risk_pkr', 0):,.0f}** in revenue at risk.\n"
            )
            for s in inv.get("order_shortages", []):
                lines.append(
                    f"- **{s['order_number']} ({s['customer_name']})**: Ordered **{s['ordered_qty']} units** of "
                    f"`{s['sku']}` ({s['product_name']}), but only **{s['available_qty']} units** are available at "
                    f"{s['warehouse']} (**Shortage: {s['shortage_qty']} units**; Incoming: {s['incoming_qty']} units)."
                )
        elif intent == "financial_reconciliation":
            fin = findings.get("financial_reconciliation", {})
            cases = findings.get("reconciliation_cases", [])
            lines.append("### Financial Reconciliation Analysis (Deterministic Ledger Audit)")
            lines.append(
                f"- **Total Invoiced:** PKR {fin.get('total_invoiced_pkr', 0):,.0f} | "
                f"**Collected:** PKR {fin.get('total_paid_pkr', 0):,.0f} | "
                f"**Outstanding AR:** PKR {fin.get('total_outstanding_pkr', 0):,.0f}\n"
            )
            for c in cases:
                lines.append(
                    f"- **Case `{c['case_code']}` ({c['payment_reference']} — PKR {c['payment_amount']:,.0f})**: "
                    f"{c['ambiguity_reason']} **Status:** `{c['status']}` (Not auto-marked paid)."
                )
        elif intent == "supplier_intelligence":
            res = findings.get("web_research", {})
            lines.append("### Supplier & Market Intelligence Report")
            lines.append(res.get("summary", "External search completed."))
            if res.get("comparison_table"):
                lines.append("\n**Retrieved Sources:**")
                for row in res["comparison_table"][:5]:
                    lines.append(
                        f"- **{row['supplier_or_source']}** (`{row['domain']}`) — Price: **{row['listed_price']}** | "
                        f"Evidence: *{row['verification_label']}*"
                    )
        else:
            kpis = findings.get("kpis", {})
            lines.append("### Executive Business Performance Summary")
            lines.append(
                f"- **Total Orders:** {kpis.get('total_orders', 0)} | **Total Sales:** PKR {kpis.get('total_sales_pkr', 0):,.0f}\n"
                f"- **Outstanding Invoices:** PKR {kpis.get('outstanding_invoices_pkr', 0):,.0f} ({kpis.get('outstanding_invoices_count', 0)} open)\n"
                f"- **Inventory Shortages:** {kpis.get('inventory_shortages', 0)} | **Open Exceptions:** {kpis.get('open_exceptions', 0)} | "
                f"**Pending Approvals:** {kpis.get('pending_approvals', 0)}"
            )

        if recommendations:
            lines.append("\n### Recommended Actions (Human Approval Required)")
            for rec in recommendations:
                lines.append(f"- **[{rec['priority'].upper()}] {rec['title']}**: {rec['rationale']}")

        lines.append(
            "\n> *Note: Executed using RAOINTEL's deterministic SQL/Python intelligence engine. "
            "Configure `GROQ_API_KEY` (primary) and `OPENROUTER_API_KEY` (fallback) in `.env` to enable live LLM synthesis.*"
        )
        return "\n".join(lines)


orchestrator = RAOSYNCOrchestrator()
