# RAOINTEL — Agentic Business Intelligence & Operations Platform

> **"Every business signal. Every critical decision. One intelligent operating system."**

RAOINTEL connects internal business data with live external web intelligence through a coordinated multi-agent architecture, deterministic SQL/Python business calculations, evidence verification, and human-in-the-loop approval workflows.

## Architecture Overview

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, Lucide Icons, Recharts, React Router, TanStack Query.
- **Backend**: Python 3.12+, FastAPI, Pydantic, Uvicorn, HTTPX, Pandas, OpenPyXL, PyMuPDF, BeautifulSoup4.
- **Multi-Agent Intelligence**: RAOINTEL Core Orchestrator (Google ADK-aligned) coordinating 7 specialist agents:
  - Internal Data Intelligence Agent
  - Web Research Agent
  - Order Intelligence Agent
  - Inventory Intelligence Agent
  - Financial Intelligence Agent
  - Risk & Verification Agent
  - Action & Decision Agent
- **AI Provider Resilience**: Centralized `ProviderManager` with **Groq** as Primary and **OpenRouter** as automatic Fallback (health tracking, latency telemetry, retry/error classification).
- **Database**: Supabase PostgreSQL via a pooled connection (`backend/migrations/`) in deployment; local SQLite for zero-config development.
- **Access Model**: Single-workspace **No-Login** configuration designed for controlled hackathon/demo deployments (all secrets stay strictly on the FastAPI backend).

## Quick Start (Local, No Docker Required)

### 1. Configure Environment Variables

Copy `.env.example` to `.env` (or `backend/.env`) and add your API keys:

```bash
cp .env.example .env
```

Key variables in `.env.example`:
- `SUPABASE_DB_URL` (Supabase PostgreSQL transaction-pooler connection string; required in production)
- `DATABASE_BACKEND` (`auto`, `sqlite`, or `supabase`)
- `GROQ_API_KEY` & `GROQ_MODEL` (Primary LLM provider)
- `OPENROUTER_API_KEY` & `OPENROUTER_MODEL` (Fallback LLM provider)
- `SEARCH_API_KEY` (Optional Serper.dev key; defaults to live DuckDuckGo HTML search)

### 2. Initialize Supabase Schema (Optional)

The SQL files are applied in numeric order. Render applies pending migrations
during its build before starting the API. To initialize a Supabase project
manually, run `001_initial_schema.sql` through `004_query_indexes.sql` in order
in the Supabase SQL Editor, or from `backend` set `SUPABASE_DB_URL` and run
`python -m app.migrate`. Migrations do not run at API startup.

### 3. Run Backend (FastAPI)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### 4. Run Frontend (Vite + React)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` — RAOINTEL launches directly into the Operations Overview without a login gate.

## RAOINTEL SENTINEL

Sentinel compares recorded order revenue against prior complete weekly periods, reuses
the inventory shortage analysis, identifies overdue invoices from due dates and
outstanding balances, and checks supplier reliability scores for statistical
outliers. It reports insufficient history or unavailable sources instead of
estimating missing expense or delivery data.

Open **Sentinel** in the application and choose **Run Sentinel scan**. SQLite
initializes its alert table automatically. For Supabase, apply
`backend/migrations/002_sentinel_alerts.sql` after the initial schema migration.
The API provides `GET /api/sentinel/alerts` (severity/status filters),
`POST /api/sentinel/scan`, and `PATCH /api/sentinel/alerts/{id}/status`.

## RAOINTEL SCENARIO LAB

Scenario Lab compares Python-calculated what-if results with persisted orders,
order items, product standard costs, supplier assignments, and current inventory.
Sales-value change applies independently of demand change; demand scales observed
units, revenue, and product costs. Supplier cost changes apply to the selected
supplier, or to all product costs when no supplier is selected. Operating expenses
are an explicit user-entered assumption because no expense ledger is present.
Inventory is displayed as context, not projected against historical demand.

Open **Scenario Lab** from the Operations navigation to run and save scenarios.
Saved output is stored in the local SQLite database. For Supabase, apply
`backend/migrations/003_scenario_lab.sql` after the initial schema migration.
The API provides `GET /api/scenarios/options`, `POST /api/scenarios/simulate`,
`POST /api/scenarios`, `GET /api/scenarios`, and
`GET /api/scenarios/{scenario_id}`.

## Free Demo Deployment (Render + Vercel + Supabase)

1. Create a Supabase project. Render applies all four migrations automatically
   during the first build.
2. In Supabase **Connect**, copy the PostgreSQL **Transaction pooler** connection
   string. It is the database password/URI, not the Supabase service-role key.
3. Create a Render Blueprint from this repository using `render.yaml`. Set
   `SUPABASE_DB_URL` to that connection string and `FRONTEND_URL` to the exact
   deployed Vercel origin (for example, `https://your-app.vercel.app`).
4. Deploy the `frontend` directory to Vercel. Set `VITE_API_BASE` to the Render
   service URL ending in `/api` (for example,
   `https://your-api.onrender.com/api`) and redeploy the frontend.
5. Verify the backend at `/api/health`, then load the Vercel site and test the
   dashboard and Scenario Lab.

Only `SUPABASE_DB_URL` is needed for database access; keep it in Render's
environment settings and never put it in frontend variables or source control.
The app's upload files remain on Render's ephemeral filesystem, so re-upload
files after an instance restart. Render Free services can sleep when idle, and
the application has no login/authentication; use demo data only. Free-tier
database/storage limits still apply and should be checked against expected data
volume.

## Signature Demonstrations (Pre-Loaded Demo Data)

1. **Supplier Intelligence**: Ask in AI Workspace or Web Research: *"Find the best suppliers for 5kW hybrid solar inverters in Pakistan and compare prices, specifications and credibility."*
2. **Inventory Exception**: Order `ORD-2026-1042` requests 100 units of `SKU-SOL-5000` with only 75 available (25-unit deterministic shortage) -> Approve split-shipment in **Actions**.
3. **Financial Reconciliation**: Payment `PAY-2026-8801` (PKR 80,000) matches two open invoices (`INV-2026-4012` & `INV-2026-4018`) -> Confirm allocation manually in **Financial Intelligence**.

## Running Tests

```bash
cd backend
PYTHONPATH=. pytest -v
```
