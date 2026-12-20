import json
from pathlib import Path
from typing import Any
import pandas as pd

from app.config import BASE_DIR
from app.core.database import db, new_id, utc_now

UPLOAD_DIR = BASE_DIR / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

CANONICAL_SCHEMAS: dict[str, list[str]] = {
    "customers": ["customer_code", "name", "contact_email", "phone", "city", "country", "segment", "credit_limit", "status"],
    "products": ["sku", "name", "category", "unit", "unit_cost", "unit_price", "reorder_point", "status"],
    "inventory": ["sku", "warehouse", "available_qty", "reserved_qty", "incoming_qty", "status"],
    "orders": ["order_number", "customer_code", "sku", "quantity", "unit_price", "order_date", "status", "notes"],
    "invoices": ["invoice_number", "order_number", "customer_code", "issue_date", "due_date", "total_amount", "paid_amount", "status"],
    "payments": ["payment_reference", "customer_code", "invoice_number", "payment_date", "amount", "method", "notes"],
}

REQUIRED_FIELDS: dict[str, list[str]] = {
    "customers": ["customer_code", "name"],
    "products": ["sku", "name", "unit_price"],
    "inventory": ["sku", "available_qty"],
    "orders": ["order_number", "customer_code", "sku", "quantity"],
    "invoices": ["invoice_number", "customer_code", "total_amount"],
    "payments": ["payment_reference", "customer_code", "amount"],
}


def detect_entity(columns: list[str]) -> str:
    cols_lower = {c.lower().strip() for c in columns}
    best_table = "customers"
    best_score = -1
    for table, schema_cols in CANONICAL_SCHEMAS.items():
        score = sum(1 for sc in schema_cols if sc in cols_lower)
        if score > best_score:
            best_score = score
            best_table = table
    return best_table


def suggest_mapping(columns: list[str], target_table: str) -> dict[str, str]:
    canonical = CANONICAL_SCHEMAS.get(target_table, [])
    mapping: dict[str, str] = {}
    for col in columns:
        norm = col.lower().strip().replace(" ", "_").replace("-", "_")
        if norm in canonical:
            mapping[col] = norm
        else:
            for c in canonical:
                if c in norm or norm in c:
                    mapping[col] = c
                    break
    return mapping


def load_dataframe(file_path: Path) -> pd.DataFrame:
    ext = file_path.suffix.lower()
    if ext == ".csv":
        return pd.read_csv(file_path)
    if ext in (".xlsx", ".xls"):
        return pd.read_excel(file_path)
    raise ValueError(f"Unsupported tabular format for import: {ext}")


def extract_pdf_text(file_path: Path) -> str:
    import fitz  # PyMuPDF
    doc = fitz.open(str(file_path))
    pages = [page.get_text("text") for page in doc]
    doc.close()
    return "\n".join(pages).strip()


def preview_import(file_id: str, target_table: str | None = None, custom_mapping: dict[str, str] | None = None) -> dict[str, Any]:
    file_rec = db.fetch_one("SELECT * FROM uploaded_files WHERE id = ?", (file_id,))
    if not file_rec:
        raise ValueError("Uploaded file not found")

    path = Path(file_rec["storage_path"])
    ext = path.suffix.lower()
    if ext == ".pdf":
        text = extract_pdf_text(path)
        return {
            "file_id": file_id,
            "filename": file_rec["filename"],
            "file_type": "pdf",
            "extracted_text_preview": text[:2000],
            "total_characters": len(text),
            "message": "PDF text extracted successfully. Reference this file in AI Workspace for analysis.",
        }

    df = load_dataframe(path)
    columns = [str(c) for c in df.columns.tolist()]
    table = target_table or detect_entity(columns)
    mapping = custom_mapping or suggest_mapping(columns, table)
    required = REQUIRED_FIELDS.get(table, [])

    validation_errors = []
    valid_count = 0
    for idx, row in df.iterrows():
        mapped = {mapping[col]: row[col] for col in columns if col in mapping}
        row_errs = []
        for req in required:
            val = mapped.get(req)
            if val is None or (isinstance(val, float) and pd.isna(val)) or str(val).strip() == "":
                row_errs.append(f"Missing required field '{req}'")
        if row_errs:
            validation_errors.append({"row_number": int(idx) + 2, "errors": row_errs})
        else:
            valid_count += 1

    preview_rows = df.head(8).fillna("").to_dict(orient="records")
    return {
        "file_id": file_id,
        "filename": file_rec["filename"],
        "detected_table": table,
        "canonical_fields": CANONICAL_SCHEMAS.get(table, []),
        "columns": columns,
        "suggested_mapping": mapping,
        "total_rows": len(df),
        "valid_rows": valid_count,
        "rejected_rows": len(validation_errors),
        "validation_errors": validation_errors[:25],
        "preview_rows": preview_rows,
    }


def confirm_import(file_id: str, target_table: str, column_mapping: dict[str, str]) -> dict[str, Any]:
    file_rec = db.fetch_one("SELECT * FROM uploaded_files WHERE id = ?", (file_id,))
    if not file_rec:
        raise ValueError("Uploaded file not found")

    path = Path(file_rec["storage_path"])
    df = load_dataframe(path)
    now = utc_now()
    required = REQUIRED_FIELDS.get(target_table, [])

    imported = 0
    rejected = 0
    errors: list[dict[str, Any]] = []

    for idx, row in df.iterrows():
        mapped: dict[str, Any] = {}
        for src_col, dst_col in column_mapping.items():
            if src_col in row.index:
                val = row[src_col]
                mapped[dst_col] = None if (isinstance(val, float) and pd.isna(val)) else val

        missing = [r for r in required if not mapped.get(r) and mapped.get(r) != 0]
        if missing:
            rejected += 1
            errors.append({"row_number": int(idx) + 2, "error": f"Missing required fields: {', '.join(missing)}"})
            continue

        try:
            if target_table == "customers":
                db.execute(
                    """INSERT INTO customers
                    (id, customer_code, name, contact_email, phone, city, country, segment, credit_limit, status, is_demo, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE, ?, ?)
                    ON CONFLICT(customer_code) DO UPDATE SET
                        name = excluded.name,
                        contact_email = excluded.contact_email,
                        phone = excluded.phone,
                        city = excluded.city,
                        country = excluded.country,
                        segment = excluded.segment,
                        credit_limit = excluded.credit_limit,
                        status = excluded.status,
                        is_demo = FALSE,
                        updated_at = excluded.updated_at""",
                    (
                        new_id(), str(mapped["customer_code"]), str(mapped["name"]),
                        mapped.get("contact_email"), mapped.get("phone"), mapped.get("city") or "Lahore",
                        mapped.get("country") or "Pakistan", mapped.get("segment") or "B2B",
                        float(mapped.get("credit_limit") or 0), mapped.get("status") or "active", now, now,
                    ),
                )
            elif target_table == "products":
                db.execute(
                    """INSERT INTO products
                    (id, sku, name, category, unit, unit_cost, unit_price, reorder_point, status, is_demo, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE, ?, ?)
                    ON CONFLICT(sku) DO UPDATE SET
                        name = excluded.name,
                        category = excluded.category,
                        unit = excluded.unit,
                        unit_cost = excluded.unit_cost,
                        unit_price = excluded.unit_price,
                        reorder_point = excluded.reorder_point,
                        status = excluded.status,
                        is_demo = FALSE,
                        updated_at = excluded.updated_at""",
                    (
                        new_id(), str(mapped["sku"]), str(mapped["name"]),
                        mapped.get("category") or "General", mapped.get("unit") or "units",
                        float(mapped.get("unit_cost") or 0), float(mapped.get("unit_price") or 0),
                        int(mapped.get("reorder_point") or 20), mapped.get("status") or "active", now, now,
                    ),
                )
            elif target_table == "inventory":
                prod = db.fetch_one("SELECT id FROM products WHERE sku = ?", (str(mapped["sku"]),))
                if not prod:
                    raise ValueError(f"Unknown SKU '{mapped['sku']}'")
                avail = int(mapped.get("available_qty") or 0)
                status = mapped.get("status") or ("low_stock" if avail < 20 else "healthy")
                db.execute(
                    """INSERT INTO inventory
                    (id, product_id, warehouse, available_qty, reserved_qty, incoming_qty, last_counted_at, status, is_demo, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, FALSE, ?)
                    ON CONFLICT(product_id, warehouse) DO UPDATE SET
                        available_qty = excluded.available_qty,
                        reserved_qty = excluded.reserved_qty,
                        incoming_qty = excluded.incoming_qty,
                        last_counted_at = excluded.last_counted_at,
                        status = excluded.status,
                        is_demo = FALSE,
                        updated_at = excluded.updated_at""",
                    (
                        new_id(), prod["id"], mapped.get("warehouse") or "Lahore Main Warehouse",
                        avail, int(mapped.get("reserved_qty") or 0), int(mapped.get("incoming_qty") or 0),
                        now, status, now,
                    ),
                )
            else:
                raise ValueError(f"Direct import for '{target_table}' validated; use customers/products/inventory for upsert.")
            imported += 1
        except Exception as exc:
            rejected += 1
            errors.append({"row_number": int(idx) + 2, "error": str(exc)})

    job_id = new_id()
    db.execute(
        """INSERT INTO data_import_jobs
        (id, file_id, target_table, total_rows, imported_rows, rejected_rows, column_mapping, validation_errors, status, created_at, completed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?)""",
        (job_id, file_id, target_table, len(df), imported, rejected, json.dumps(column_mapping), json.dumps(errors), now, now),
    )
    db.execute("UPDATE uploaded_files SET status = 'imported', detected_entity = ? WHERE id = ?", (target_table, file_id))
    db.log_activity(
        "data_import",
        f"Imported {imported}/{len(df)} rows into '{target_table}' from {file_rec['filename']} ({rejected} rejected).",
        actor="Internal Data Intelligence Agent",
        metadata={"job_id": job_id, "imported": imported, "rejected": rejected},
    )
    return {
        "job_id": job_id,
        "target_table": target_table,
        "total_rows": len(df),
        "imported_rows": imported,
        "rejected_rows": rejected,
        "validation_errors": errors[:25],
        "status": "completed",
    }
