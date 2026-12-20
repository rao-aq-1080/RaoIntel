import csv
import json
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from app.config import BASE_DIR, settings

DB_PATH = BASE_DIR / "raosync.db"
DEMO_DATA_DIR = BASE_DIR / "demo_data"


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_id() -> str:
    return str(uuid.uuid4())


class DatabaseManager:
    """
    Use Supabase PostgreSQL when a database URL is configured; otherwise use local SQLite.
    """

    def __init__(self) -> None:
        self.mode = "sqlite"
        self._pool: ConnectionPool | None = None
        backend = settings.DATABASE_BACKEND.strip().lower()
        if backend not in {"auto", "sqlite", "supabase"}:
            raise ValueError("DATABASE_BACKEND must be 'auto', 'sqlite', or 'supabase'.")

        use_supabase = backend == "supabase" or (
            backend == "auto" and settings.is_supabase_configured
        )
        if use_supabase:
            if not settings.is_supabase_configured:
                raise RuntimeError("SUPABASE_DB_URL is required for the Supabase database backend.")
            self._pool = ConnectionPool(
                conninfo=settings.SUPABASE_DB_URL,
                min_size=1,
                max_size=5,
                kwargs={"row_factory": dict_row, "prepare_threshold": None},
            )
            self._pool.open(wait=True)
            self.mode = "supabase"
            self.fetch_one("SELECT id FROM customers LIMIT 0")
        else:
            if settings.APP_ENV.strip().lower() == "production":
                raise RuntimeError(
                    "Production requires SUPABASE_DB_URL; SQLite is only for local development."
                )
            self._init_sqlite()
        self._seed_demo_data_if_empty()

    def _conn(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        return conn

    @staticmethod
    def _postgres_query(query: str) -> str:
        return query.replace("?", "%s")

    def _init_sqlite(self) -> None:
        with self._conn() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS customers (
                    id TEXT PRIMARY KEY,
                    customer_code TEXT UNIQUE NOT NULL,
                    name TEXT NOT NULL,
                    contact_email TEXT,
                    phone TEXT,
                    city TEXT,
                    country TEXT DEFAULT 'Pakistan',
                    segment TEXT DEFAULT 'B2B',
                    credit_limit REAL DEFAULT 0,
                    status TEXT NOT NULL DEFAULT 'active',
                    is_demo INTEGER DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS suppliers (
                    id TEXT PRIMARY KEY,
                    supplier_code TEXT UNIQUE NOT NULL,
                    name TEXT NOT NULL,
                    website TEXT,
                    city TEXT,
                    country TEXT DEFAULT 'Pakistan',
                    category TEXT,
                    verification_status TEXT NOT NULL DEFAULT 'unverified',
                    reliability_score REAL,
                    contact_email TEXT,
                    notes TEXT,
                    is_demo INTEGER DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS products (
                    id TEXT PRIMARY KEY,
                    sku TEXT UNIQUE NOT NULL,
                    name TEXT NOT NULL,
                    category TEXT NOT NULL,
                    unit TEXT NOT NULL DEFAULT 'units',
                    unit_cost REAL NOT NULL DEFAULT 0,
                    unit_price REAL NOT NULL DEFAULT 0,
                    reorder_point INTEGER NOT NULL DEFAULT 20,
                    supplier_id TEXT,
                    specifications TEXT DEFAULT '{}',
                    status TEXT NOT NULL DEFAULT 'active',
                    is_demo INTEGER DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS inventory (
                    id TEXT PRIMARY KEY,
                    product_id TEXT NOT NULL,
                    warehouse TEXT NOT NULL DEFAULT 'Lahore Main Warehouse',
                    available_qty INTEGER NOT NULL DEFAULT 0,
                    reserved_qty INTEGER NOT NULL DEFAULT 0,
                    incoming_qty INTEGER NOT NULL DEFAULT 0,
                    last_counted_at TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'healthy',
                    is_demo INTEGER DEFAULT 0,
                    updated_at TEXT NOT NULL,
                    UNIQUE(product_id, warehouse),
                    FOREIGN KEY(product_id) REFERENCES products(id) ON DELETE CASCADE
                );
                CREATE TABLE IF NOT EXISTS orders (
                    id TEXT PRIMARY KEY,
                    order_number TEXT UNIQUE NOT NULL,
                    customer_id TEXT NOT NULL,
                    order_date TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'pending',
                    validation_status TEXT NOT NULL DEFAULT 'pending',
                    total_amount REAL NOT NULL DEFAULT 0,
                    currency TEXT NOT NULL DEFAULT 'PKR',
                    notes TEXT,
                    is_demo INTEGER DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    FOREIGN KEY(customer_id) REFERENCES customers(id)
                );
                CREATE TABLE IF NOT EXISTS order_items (
                    id TEXT PRIMARY KEY,
                    order_id TEXT NOT NULL,
                    product_id TEXT NOT NULL,
                    quantity INTEGER NOT NULL,
                    unit_price REAL NOT NULL DEFAULT 0,
                    line_total REAL NOT NULL DEFAULT 0,
                    fulfillment_status TEXT NOT NULL DEFAULT 'pending',
                    created_at TEXT NOT NULL,
                    FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE,
                    FOREIGN KEY(product_id) REFERENCES products(id)
                );
                CREATE TABLE IF NOT EXISTS invoices (
                    id TEXT PRIMARY KEY,
                    invoice_number TEXT UNIQUE NOT NULL,
                    order_id TEXT,
                    customer_id TEXT NOT NULL,
                    issue_date TEXT NOT NULL,
                    due_date TEXT NOT NULL,
                    total_amount REAL NOT NULL DEFAULT 0,
                    paid_amount REAL NOT NULL DEFAULT 0,
                    outstanding_amount REAL NOT NULL DEFAULT 0,
                    currency TEXT NOT NULL DEFAULT 'PKR',
                    status TEXT NOT NULL DEFAULT 'unpaid',
                    is_demo INTEGER DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    FOREIGN KEY(customer_id) REFERENCES customers(id)
                );
                CREATE TABLE IF NOT EXISTS payments (
                    id TEXT PRIMARY KEY,
                    payment_reference TEXT UNIQUE NOT NULL,
                    customer_id TEXT NOT NULL,
                    invoice_id TEXT,
                    payment_date TEXT NOT NULL,
                    amount REAL NOT NULL,
                    currency TEXT NOT NULL DEFAULT 'PKR',
                    method TEXT NOT NULL DEFAULT 'bank_transfer',
                    reconciliation_status TEXT NOT NULL DEFAULT 'unmatched',
                    notes TEXT,
                    is_demo INTEGER DEFAULT 0,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY(customer_id) REFERENCES customers(id)
                );
                CREATE TABLE IF NOT EXISTS conversations (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS messages (
                    id TEXT PRIMARY KEY,
                    conversation_id TEXT NOT NULL,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    metadata TEXT DEFAULT '{}',
                    created_at TEXT NOT NULL,
                    FOREIGN KEY(conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
                );
                CREATE TABLE IF NOT EXISTS research_reports (
                    id TEXT PRIMARY KEY,
                    query TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'completed',
                    summary TEXT NOT NULL,
                    findings TEXT DEFAULT '[]',
                    comparison_table TEXT DEFAULT '[]',
                    conflicts TEXT DEFAULT '[]',
                    verification_label TEXT NOT NULL DEFAULT 'Single-source information',
                    provider_used TEXT,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS research_sources (
                    id TEXT PRIMARY KEY,
                    report_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    url TEXT NOT NULL,
                    domain TEXT NOT NULL,
                    retrieved_at TEXT NOT NULL,
                    published_at TEXT,
                    excerpt TEXT,
                    source_quality TEXT NOT NULL DEFAULT 'standard',
                    verification_status TEXT NOT NULL DEFAULT 'Single-source information',
                    FOREIGN KEY(report_id) REFERENCES research_reports(id) ON DELETE CASCADE
                );
                CREATE TABLE IF NOT EXISTS business_insights (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    category TEXT NOT NULL,
                    severity TEXT NOT NULL DEFAULT 'info',
                    summary TEXT NOT NULL,
                    evidence TEXT DEFAULT '[]',
                    metric_impact TEXT,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS operational_exceptions (
                    id TEXT PRIMARY KEY,
                    exception_code TEXT UNIQUE NOT NULL,
                    exception_type TEXT NOT NULL,
                    severity TEXT NOT NULL DEFAULT 'high',
                    title TEXT NOT NULL,
                    description TEXT NOT NULL,
                    related_entity_type TEXT,
                    related_entity_id TEXT,
                    evidence TEXT DEFAULT '{}',
                    status TEXT NOT NULL DEFAULT 'open',
                    created_at TEXT NOT NULL,
                    resolved_at TEXT
                );
                CREATE TABLE IF NOT EXISTS reconciliation_cases (
                    id TEXT PRIMARY KEY,
                    case_code TEXT UNIQUE NOT NULL,
                    payment_id TEXT NOT NULL,
                    customer_id TEXT NOT NULL,
                    payment_amount REAL NOT NULL,
                    candidate_invoices TEXT NOT NULL DEFAULT '[]',
                    ambiguity_reason TEXT NOT NULL,
                    recommended_allocation TEXT DEFAULT '{}',
                    status TEXT NOT NULL DEFAULT 'pending_review',
                    created_at TEXT NOT NULL,
                    resolved_at TEXT
                );
                CREATE TABLE IF NOT EXISTS recommended_actions (
                    id TEXT PRIMARY KEY,
                    action_code TEXT UNIQUE NOT NULL,
                    title TEXT NOT NULL,
                    category TEXT NOT NULL,
                    priority TEXT NOT NULL DEFAULT 'high',
                    rationale TEXT NOT NULL,
                    expected_impact TEXT,
                    evidence TEXT DEFAULT '[]',
                    risks TEXT DEFAULT '[]',
                    requires_approval INTEGER NOT NULL DEFAULT 1,
                    approval_status TEXT NOT NULL DEFAULT 'pending',
                    approved_by TEXT,
                    decision_notes TEXT,
                    related_exception_id TEXT,
                    source_research_report_id TEXT REFERENCES research_reports(id) ON DELETE SET NULL,
                    outcome_status TEXT NOT NULL DEFAULT 'pending',
                    outcome_notes TEXT,
                    completed_by TEXT,
                    completed_at TEXT,
                    created_at TEXT NOT NULL,
                    decided_at TEXT
                );
                CREATE TABLE IF NOT EXISTS agent_runs (
                    id TEXT PRIMARY KEY,
                    conversation_id TEXT,
                    request_text TEXT NOT NULL,
                    intent TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'running',
                    provider_used TEXT,
                    model_used TEXT,
                    duration_ms INTEGER DEFAULT 0,
                    summary TEXT,
                    error_message TEXT,
                    created_at TEXT NOT NULL,
                    completed_at TEXT
                );
                CREATE TABLE IF NOT EXISTS agent_events (
                    id TEXT PRIMARY KEY,
                    run_id TEXT NOT NULL,
                    agent_name TEXT NOT NULL,
                    stage TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'completed',
                    provider TEXT,
                    model TEXT,
                    duration_ms INTEGER DEFAULT 0,
                    tool_calls TEXT DEFAULT '[]',
                    result_summary TEXT,
                    error_message TEXT,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY(run_id) REFERENCES agent_runs(id) ON DELETE CASCADE
                );
                CREATE TABLE IF NOT EXISTS uploaded_files (
                    id TEXT PRIMARY KEY,
                    filename TEXT NOT NULL,
                    file_type TEXT NOT NULL,
                    file_size_bytes INTEGER NOT NULL,
                    storage_path TEXT NOT NULL,
                    detected_entity TEXT,
                    status TEXT NOT NULL DEFAULT 'uploaded',
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS data_import_jobs (
                    id TEXT PRIMARY KEY,
                    file_id TEXT,
                    target_table TEXT NOT NULL,
                    total_rows INTEGER NOT NULL DEFAULT 0,
                    imported_rows INTEGER NOT NULL DEFAULT 0,
                    rejected_rows INTEGER NOT NULL DEFAULT 0,
                    column_mapping TEXT DEFAULT '{}',
                    validation_errors TEXT DEFAULT '[]',
                    status TEXT NOT NULL DEFAULT 'previewed',
                    created_at TEXT NOT NULL,
                    completed_at TEXT
                );
                CREATE TABLE IF NOT EXISTS activity_logs (
                    id TEXT PRIMARY KEY,
                    event_type TEXT NOT NULL,
                    actor TEXT NOT NULL DEFAULT 'system',
                    description TEXT NOT NULL,
                    metadata TEXT DEFAULT '{}',
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS application_settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL DEFAULT '{}',
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS sentinel_alerts (
                    id TEXT PRIMARY KEY,
                    alert_key TEXT UNIQUE NOT NULL,
                    category TEXT NOT NULL,
                    title TEXT NOT NULL,
                    severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low')),
                    metric TEXT NOT NULL,
                    observed_value REAL NOT NULL,
                    baseline_value REAL NOT NULL,
                    explanation TEXT NOT NULL,
                    evidence TEXT NOT NULL DEFAULT '[]',
                    recommended_action TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'open'
                        CHECK (status IN ('open', 'acknowledged', 'resolved', 'dismissed')),
                    first_detected_at TEXT NOT NULL,
                    last_detected_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_sentinel_alerts_status
                    ON sentinel_alerts(status, last_detected_at);
                CREATE INDEX IF NOT EXISTS idx_sentinel_alerts_severity
                    ON sentinel_alerts(severity, last_detected_at);
                CREATE INDEX IF NOT EXISTS idx_order_items_product_id
                    ON order_items(product_id);
                CREATE TABLE IF NOT EXISTS scenario_runs (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    assumptions TEXT NOT NULL,
                    result TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_scenario_runs_created_at
                    ON scenario_runs(created_at DESC);
                """
            )
            action_columns = {
                row["name"] for row in conn.execute("PRAGMA table_info(recommended_actions)").fetchall()
            }
            action_column_definitions = {
                "source_research_report_id": "TEXT",
                "outcome_status": "TEXT NOT NULL DEFAULT 'pending'",
                "outcome_notes": "TEXT",
                "completed_by": "TEXT",
                "completed_at": "TEXT",
            }
            for column, definition in action_column_definitions.items():
                if column not in action_columns:
                    conn.execute(f"ALTER TABLE recommended_actions ADD COLUMN {column} {definition}")
            conn.execute(
                """CREATE UNIQUE INDEX IF NOT EXISTS idx_action_research_report
                ON recommended_actions(source_research_report_id)
                WHERE source_research_report_id IS NOT NULL"""
            )

    def fetch_all(self, query: str, params: tuple = ()) -> list[dict[str, Any]]:
        if self._pool is not None:
            with self._pool.connection() as conn, conn.transaction():
                rows = conn.execute(self._postgres_query(query), params).fetchall()
                return [dict(row) for row in rows]
        with self._conn() as conn:
            rows = conn.execute(query, params).fetchall()
            return [dict(r) for r in rows]

    def fetch_one(self, query: str, params: tuple = ()) -> Optional[dict[str, Any]]:
        if self._pool is not None:
            with self._pool.connection() as conn, conn.transaction():
                row = conn.execute(self._postgres_query(query), params).fetchone()
                return dict(row) if row else None
        with self._conn() as conn:
            row = conn.execute(query, params).fetchone()
            return dict(row) if row else None

    def execute(self, query: str, params: tuple = ()) -> None:
        if self._pool is not None:
            with self._pool.connection() as conn, conn.transaction():
                conn.execute(self._postgres_query(query), params)
            return
        with self._conn() as conn:
            conn.execute(query, params)
            conn.commit()

    def log_activity(
        self, event_type: str, description: str, actor: str = "system", metadata: Optional[dict] = None
    ) -> None:
        self.execute(
            "INSERT INTO activity_logs (id, event_type, actor, description, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (new_id(), event_type, actor, description, json.dumps(metadata or {}), utc_now()),
        )

    def _seed_demo_data_if_empty(self) -> None:
        existing = self.fetch_one("SELECT COUNT(*) as cnt FROM customers")
        if existing and existing["cnt"] > 0:
            return

        now = utc_now()
        customer_map: dict[str, str] = {}
        product_map: dict[str, str] = {}
        order_map: dict[str, str] = {}
        invoice_map: dict[str, str] = {}

        # 1. Customers
        with open(DEMO_DATA_DIR / "customers.csv", newline="", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                cid = new_id()
                customer_map[row["customer_code"]] = cid
                self.execute(
                    """INSERT INTO customers
                    (id, customer_code, name, contact_email, phone, city, country, segment, credit_limit, status, is_demo, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, ?, ?)""",
                    (
                        cid, row["customer_code"], row["name"], row["contact_email"], row["phone"],
                        row["city"], row["country"], row["segment"], float(row["credit_limit"]),
                        row["status"], now, now,
                    ),
                )

        # 2. Products
        with open(DEMO_DATA_DIR / "products.csv", newline="", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                pid = new_id()
                product_map[row["sku"]] = pid
                self.execute(
                    """INSERT INTO products
                    (id, sku, name, category, unit, unit_cost, unit_price, reorder_point, status, is_demo, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, ?, ?)""",
                    (
                        pid, row["sku"], row["name"], row["category"], row["unit"],
                        float(row["unit_cost"]), float(row["unit_price"]), int(row["reorder_point"]),
                        row["status"], now, now,
                    ),
                )

        # 3. Inventory
        with open(DEMO_DATA_DIR / "inventory.csv", newline="", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                pid = product_map[row["sku"]]
                self.execute(
                    """INSERT INTO inventory
                    (id, product_id, warehouse, available_qty, reserved_qty, incoming_qty, last_counted_at, status, is_demo, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, TRUE, ?)""",
                    (
                        new_id(), pid, row["warehouse"], int(row["available_qty"]),
                        int(row["reserved_qty"]), int(row["incoming_qty"]), now, row["status"], now,
                    ),
                )

        # 4. Orders & Order Items
        with open(DEMO_DATA_DIR / "orders.csv", newline="", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                oid = new_id()
                order_map[row["order_number"]] = oid
                cid = customer_map[row["customer_code"]]
                pid = product_map[row["sku"]]
                qty = int(row["quantity"])
                uprice = float(row["unit_price"])
                total = qty * uprice
                self.execute(
                    """INSERT INTO orders
                    (id, order_number, customer_id, order_date, status, validation_status, total_amount, currency, notes, is_demo, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 'PKR', ?, TRUE, ?, ?)""",
                    (
                        oid, row["order_number"], cid, row["order_date"], row["status"],
                        row["validation_status"], total, row["notes"], now, now,
                    ),
                )
                self.execute(
                    """INSERT INTO order_items
                    (id, order_id, product_id, quantity, unit_price, line_total, fulfillment_status, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                    (
                        new_id(), oid, pid, qty, uprice, total,
                        "shortage" if row["validation_status"] == "exception" else "fulfilled", now,
                    ),
                )

        # 5. Invoices
        with open(DEMO_DATA_DIR / "invoices.csv", newline="", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                iid = new_id()
                invoice_map[row["invoice_number"]] = iid
                cid = customer_map[row["customer_code"]]
                oid = order_map.get(row["order_number"])
                total = float(row["total_amount"])
                paid = float(row["paid_amount"])
                outstanding = round(total - paid, 2)
                self.execute(
                    """INSERT INTO invoices
                    (id, invoice_number, order_id, customer_id, issue_date, due_date, total_amount, paid_amount, outstanding_amount, currency, status, is_demo, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PKR', ?, TRUE, ?, ?)""",
                    (
                        iid, row["invoice_number"], oid, cid, row["issue_date"], row["due_date"],
                        total, paid, outstanding, row["status"], now, now,
                    ),
                )

        # 6. Payments
        ambiguous_payment_id = None
        with open(DEMO_DATA_DIR / "payments.csv", newline="", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                pay_id = new_id()
                cid = customer_map[row["customer_code"]]
                iid = invoice_map.get(row["invoice_number"]) if row["invoice_number"] else None
                if row["payment_reference"] == "PAY-2026-8801":
                    ambiguous_payment_id = pay_id
                self.execute(
                    """INSERT INTO payments
                    (id, payment_reference, customer_id, invoice_id, payment_date, amount, currency, method, reconciliation_status, notes, is_demo, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, 'PKR', ?, ?, ?, TRUE, ?)""",
                    (
                        pay_id, row["payment_reference"], cid, iid, row["payment_date"],
                        float(row["amount"]), row["method"], row["reconciliation_status"], row["notes"], now,
                    ),
                )

        # 7. Seed Operational Exceptions (Derived deterministically from demo data)
        exc_inv_id = new_id()
        self.execute(
            """INSERT INTO operational_exceptions
            (id, exception_code, exception_type, severity, title, description, related_entity_type, related_entity_id, evidence, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)""",
            (
                exc_inv_id,
                "EXC-INV-001",
                "inventory_shortage",
                "critical",
                "Inventory Shortage on Order ORD-2026-1042 (25 units short)",
                "Indus Precision Engineering ordered 100 units of Industrial 5kW Hybrid Solar Inverter (SKU-SOL-5000), but Lahore Main Warehouse only has 75 available units (shortage: 25 units). 30 incoming units are in transit.",
                "order",
                order_map["ORD-2026-1042"],
                json.dumps({
                    "order_number": "ORD-2026-1042",
                    "sku": "SKU-SOL-5000",
                    "ordered_qty": 100,
                    "available_qty": 75,
                    "shortage_qty": 25,
                    "incoming_qty": 30,
                    "revenue_at_risk_pkr": 4950000,
                }),
                now,
            ),
        )

        exc_mtr_id = new_id()
        self.execute(
            """INSERT INTO operational_exceptions
            (id, exception_code, exception_type, severity, title, description, related_entity_type, related_entity_id, evidence, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)""",
            (
                exc_mtr_id,
                "EXC-INV-002",
                "inventory_shortage",
                "high",
                "Inventory Shortage on Order ORD-2026-1037 (4 units short)",
                "Ravi Packaging Industries ordered 22 units of 3-Phase 10HP Induction Motor (SKU-MTR-10HP), but only 18 units are available in Lahore Main Warehouse (shortage: 4 units).",
                "order",
                order_map["ORD-2026-1037"],
                json.dumps({
                    "order_number": "ORD-2026-1037",
                    "sku": "SKU-MTR-10HP",
                    "ordered_qty": 22,
                    "available_qty": 18,
                    "shortage_qty": 4,
                    "incoming_qty": 10,
                }),
                now,
            ),
        )

        exc_fin_id = new_id()
        self.execute(
            """INSERT INTO operational_exceptions
            (id, exception_code, exception_type, severity, title, description, related_entity_type, related_entity_id, evidence, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)""",
            (
                exc_fin_id,
                "EXC-FIN-001",
                "payment_ambiguity",
                "high",
                "Ambiguous Payment PAY-2026-8801 (Rs. 80,000) — Multiple Matching Invoices",
                "Crescent Textile Mills remitted Rs. 80,000 without an invoice reference. Two unpaid invoices (INV-2026-4012 and INV-2026-4018) both have an exact outstanding balance of Rs. 80,000. Human confirmation required before allocation.",
                "payment",
                ambiguous_payment_id,
                json.dumps({
                    "payment_reference": "PAY-2026-8801",
                    "amount_pkr": 80000,
                    "candidate_invoices": ["INV-2026-4012", "INV-2026-4018", "INV-2026-4025"],
                }),
                now,
            ),
        )

        # 8. Seed Reconciliation Case for Demo 3
        self.execute(
            """INSERT INTO reconciliation_cases
            (id, case_code, payment_id, customer_id, payment_amount, candidate_invoices, ambiguity_reason, recommended_allocation, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending_review', ?)""",
            (
                new_id(),
                "REC-2026-001",
                ambiguous_payment_id,
                customer_map["CUST-002"],
                80000.0,
                json.dumps([
                    {
                        "invoice_id": invoice_map["INV-2026-4012"],
                        "invoice_number": "INV-2026-4012",
                        "due_date": "2026-12-01",
                        "outstanding_amount": 80000.0,
                        "match_type": "exact_amount_match",
                    },
                    {
                        "invoice_id": invoice_map["INV-2026-4018"],
                        "invoice_number": "INV-2026-4018",
                        "due_date": "2026-12-08",
                        "outstanding_amount": 80000.0,
                        "match_type": "exact_amount_match",
                    },
                    {
                        "invoice_id": invoice_map["INV-2026-4025"],
                        "invoice_number": "INV-2026-4025",
                        "due_date": "2026-12-12",
                        "outstanding_amount": 125000.0,
                        "match_type": "partial_payment_candidate",
                    },
                ]),
                "Two open invoices (INV-2026-4012 and INV-2026-4018) match the exact remittance amount of Rs. 80,000 and no invoice reference was provided on bank transfer PAY-2026-8801.",
                json.dumps({
                    "suggested_invoice": "INV-2026-4012",
                    "basis": "FIFO (earliest due date: 2026-12-01)",
                    "requires_human_confirmation": True,
                }),
                now,
            ),
        )

        # 9. Seed Recommended Actions requiring human approval
        self.execute(
            """INSERT INTO recommended_actions
            (id, action_code, title, category, priority, rationale, expected_impact, evidence, risks, requires_approval, approval_status, related_exception_id, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, 'pending', ?, ?)""",
            (
                new_id(),
                "ACT-2026-001",
                "Split-Ship 75 Units for ORD-2026-1042 & Expedite 25 Units from Incoming Stock",
                "inventory_fulfillment",
                "critical",
                "Order ORD-2026-1042 requires 100 units of SKU-SOL-5000; 75 units are immediately available and 30 units are incoming. Split-shipping 75 units immediately protects 75% of order revenue (PKR 14,850,000) while reserving 25 incoming units for backorder fulfillment.",
                "Protects PKR 19,800,000 enterprise order value and prevents SLA penalty.",
                json.dumps([
                    "Order ORD-2026-1042: 100 units ordered by Indus Precision Engineering",
                    "Inventory SKU-SOL-5000: 75 available, 30 incoming at Lahore Main Warehouse",
                    "Deterministic shortage calculation: 100 - 75 = 25 units",
                ]),
                json.dumps([
                    "Additional freight cost for second shipment",
                    "Dependency on timely arrival of 30 incoming units",
                ]),
                exc_inv_id,
                now,
            ),
        )

        self.execute(
            """INSERT INTO recommended_actions
            (id, action_code, title, category, priority, rationale, expected_impact, evidence, risks, requires_approval, approval_status, related_exception_id, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, 'pending', ?, ?)""",
            (
                new_id(),
                "ACT-2026-002",
                "Request Remittance Clarification & Confirm FIFO Allocation for PAY-2026-8801",
                "financial_reconciliation",
                "high",
                "Payment PAY-2026-8801 (Rs. 80,000) from Crescent Textile Mills matches both INV-2026-4012 and INV-2026-4018. Policy prohibits automatic ledger closure on ambiguous remittances. Confirm allocation to INV-2026-4012 (earliest due date) or contact customer accounts.",
                "Resolves Rs. 80,000 unallocated cash and maintains audit-grade AR ledger.",
                json.dumps([
                    "Payment PAY-2026-8801: Rs. 80,000 bank transfer, no invoice reference",
                    "INV-2026-4012: Rs. 80,000 unpaid (due 2026-12-01)",
                    "INV-2026-4018: Rs. 80,000 unpaid (due 2026-12-08)",
                ]),
                json.dumps([
                    "Misallocation could cause customer statement dispute if customer intended INV-2026-4018",
                ]),
                exc_fin_id,
                now,
            ),
        )

        # 10. Seed Initial Business Insights
        self.execute(
            """INSERT INTO business_insights
            (id, title, category, severity, summary, evidence, metric_impact, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                new_id(),
                "PKR 4.95M Revenue at Risk from Solar Inverter Stockout",
                "inventory",
                "critical",
                "SKU-SOL-5000 has a 25-unit shortfall against open enterprise order ORD-2026-1042. Immediate split-shipment or backup supplier sourcing in Pakistan is recommended.",
                json.dumps(["ORD-2026-1042", "SKU-SOL-5000"]),
                "PKR 4,950,000 at risk",
                now,
            ),
        )
        self.execute(
            """INSERT INTO business_insights
            (id, title, category, severity, summary, evidence, metric_impact, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                new_id(),
                "PKR 840,000 Overdue Receivable on INV-2026-4035",
                "finance",
                "high",
                "Indus Precision Engineering has an overdue balance of PKR 840,000 on INV-2026-4035 (due 2026-11-18). Follow-up recommended before releasing new credit.",
                json.dumps(["INV-2026-4035", "CUST-001"]),
                "PKR 840,000 overdue",
                now,
            ),
        )

        self.log_activity(
            "system_seed",
            "Initialized RAOINTEL workspace with synthetic demo dataset (6 tables, 3 signature scenarios).",
            actor="system",
            metadata={"is_demo": True, "mode": self.mode},
        )


db = DatabaseManager()
