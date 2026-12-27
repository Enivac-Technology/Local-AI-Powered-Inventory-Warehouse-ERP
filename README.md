<div align="center">

# ⚡ Enivac ERP
### **100% Local AI-Powered Inventory, Warehouse & Operations ERP — Zero External AI APIs**

[![Live Demo](https://img.shields.io/badge/Live_Demo-enivac--erp.web.app-6366f1?style=for-the-badge&logo=firebase&logoColor=white)](https://enivac-erp.web.app)
[![Zero AI APIs](https://img.shields.io/badge/AI_APIs-Zero_External_Keys-10b981?style=for-the-badge&logo=scikit-learn&logoColor=white)](#-local-ml-engine-zero-apis)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python_3.12+-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Neon Postgres](https://img.shields.io/badge/Neon-PostgreSQL-00e599?style=for-the-badge&logo=postgresql&logoColor=black)](https://neon.tech/)
[![Firebase Auth](https://img.shields.io/badge/Firebase-Authentication-ffca28?style=for-the-badge&logo=firebase&logoColor=black)](#-security-firebase-auth--rbac)

*Built for Small & Medium Retail, Wholesale, and Distribution Businesses — private, fast, predictive, and free to host.*

[✨ Features](#-key-features) •
[🧠 Local ML Engine](#-local-ml-engine-zero-apis) •
[🔐 Security & RBAC](#-security-firebase-auth--rbac) •
[🏗️ Architecture](#️-architecture) •
[🚀 Quick Start](#-quick-start-local-development) •
[☁️ Free Deployment](#️-0month-cloud-deployment) •
[📡 API Reference](#-api-reference)

</div>

---

## 🌟 Why Enivac ERP?

Most "AI ERPs" lock your business data behind expensive, recurring LLM API bills. **Enivac ERP** runs **every single AI model locally inside Python (`scikit-learn`, `pandas`, `numpy`)** — delivering real-time demand forecasting, stockout prevention, warehouse rebalancing, dead-stock analysis, what-if stress testing, shrinkage detection, and offline natural-language search with **$0 AI API costs** and **100% data privacy**.

> [!TIP]
> **Live Deployment:** Explore the hosted app at **[enivac-erp.web.app](https://enivac-erp.web.app)** (Firebase Hosting + Render + Neon PostgreSQL + GitHub Actions automation at $0/month).

---

## ✨ Key Features

### 1. Core Inventory, Purchasing & Daily Operations
| Module | What You Get |
|---|---|
| **📊 Executive Command Center** | 6 live KPI cards (Inventory Cost Value, Retail Value & Gross Margin %, 14d/30d ML Demand Forecast, Stockout Risk, Anomaly Shield, Operations Pulse), Category Value Donut Chart, Catalog Stock Health Bar, Warehouse Utilization, and a 4-step **Guided Onboarding Checklist**. |
| **📦 Multi-Warehouse Inventory & CRUD** | Track `quantity_on_hand`, `reserved_qty`, and `bin_location` across unlimited warehouses. Inline **Edit / Archive / Restore** for Products, Warehouses, and Suppliers, plus `IN`, `OUT`, `TRANSFER`, and `ADJUSTMENT` movements with a full audit ledger. |
| **🧾 Manual & AI Purchase Orders** | Build multi-SKU manual POs with custom expected delivery dates, or generate 1-click AI Auto-POs. Full `DRAFT` → `ORDERED` → `RECEIVED` lifecycle (auto-updating warehouse stock on receipt) with **Printable PDF POs** (with Code 128 barcode) and **CSV Export**. |
| **📑 CSV / Excel Bulk Import & Export** | Drag-and-drop `.csv` or `.xlsx` upload for **Products**, **Stock Counts**, and **Suppliers** with column/row dry-run validation & downloadable templates. One-click Excel-ready CSV exports for Inventory, Ledger, Reorders, and ABC/XYZ reports. |
| **📷 Barcode / QR Scanner & Label Studio** | Supports **USB keyboard-wedge scanners** and **live webcam scanning** (`BarcodeDetector`) with audio beep feedback and continuous scan mode. Built-in **Label Print Studio** generates vector **Code 128B Barcodes** and **QR Codes (`SKU\|WH\|BIN`)** for Thermal 2"×1", Shelf 4"×2", or A4 sheets. |

### 2. Full Buy-to-Sell ERP Workflows
| Module | What You Get |
|---|---|
| **🛒 Customers, Sales Orders & Reserved Stock** | Customer directory + multi-SKU Sales Orders (`DRAFT` → `CONFIRMED (Reserves Stock)` → `SHIPPED (Deducts Stock + FEFO Lots)` \| `CANCELLED`) with **Printable PDF Invoices** and **Bin-Sorted Pick & Pack Checklists** (`A-01 → B-04 → C-02`). |
| **🏷️ Batch / Lot & FEFO Expiry Tracking** | Track lot numbers and expiration dates on inbound receipts, automatically sorted **FEFO (First Expired, First Out)** with configurable expiry warnings (`15 / 30 / 60d`), FEFO picking, and expired lot write-offs. |
| **📋 Cycle Counting & Physical Audit Mode** | Guided bin-by-bin stock-take workflow where staff enter physical counts per bin, preview live unit/financial variances, choose an audit reason, and post `ADJUSTMENT` movements in 1 click. |
| **↩️ Returns & Damaged Goods (RMA)** | Log Customer Returns (**Restock** or **Write Off as Damaged**) and Supplier Returns, automatically updating stock/ledger and generating **Printable PDF Credit Notes**. |
| **🎁 Product Bundles / Kits** | Group multiple SKUs into sellable combo kits (e.g., *Starter Warehouse Kit*), view live **Buildable Kits** and bundle savings, and automatically deduct all component SKUs when a kit sells. |
| **🌍 Multi-Currency & Tax Settings** | Configure company name, currency (`USD $`, `LKR Rs`, `EUR €`, `GBP £`, `INR ₹`, `AUD`, `CAD`, `JPY`), tax label (`VAT` / `GST` / `Sales Tax`), and default tax rate % across dashboards, POs, invoices, and credit notes. |

### 3. Smarter Offline AI & Business Insights (Zero External APIs)
| Module | What You Get |
|---|---|
| **📈 AI Forecasting & Reorder Studio** | Per-product and aggregate 14 / 30 / 60-day seasonal demand forecasts with 90% confidence intervals, Days-Until-Stockout predictions, dynamic safety stock, and 1-click Draft PO generation. |
| **🔄 Smart Warehouse Rebalancing** | Detects when Warehouse A is low while Warehouse B holds surplus stock and recommends a **1-click Inter-Warehouse Transfer** to avoid unnecessary supplier PO spend. |
| **💀 Dead Stock & Capital-Tied-Up Analyzer** | Flags zero-velocity SKUs over `30 / 60 / 90` days, calculates trapped working capital, and recommends tiered clearance discounts (`15% / 30% / 45%`) or bundle strategies. |
| **🎛️ What-If Scenario Simulator** | Interactive sliders for demand surges (`-50%` to `+100%`), supplier lead-time shocks (`0.5×` to `3.0×`), and service levels (`90% / 95% / 99%`) to preview projected stockouts and extra working capital live. |
| **🏆 Dynamic Supplier Scorecard** | Compares PO `expected_date` vs. `received_at` to grade suppliers (`A–D`), track real on-time delivery rates, and dynamically calibrate each vendor's `lead_time_days` and `reliability_score` in 1 click. |
| **💰 Profit & Margin Dashboard** | True **Net Profit (`Revenue − COGS`)** and **Margin %** ranked by Product, Category, and Customer over `30 / 90 / 365` days. |
| **📰 Daily / Weekly Executive Summary** | Clean 1-page printable or emailed digest (*period sales, net profit, top 5 movers, low-stock warnings, pending deliveries, anomalies, and expiring lots*). |
| **📉 Supplier Price History Tracker** | Tracks unit costs charged across past POs per supplier and automatically flags silent **Price Hikes (`HIKE +%`)** and price drops. |
| **🛡️ Anomaly Monitor & ABC/XYZ** | Local `IsolationForest` flags shrinkage/spikes with severity scores (0–100), paired with 90-day Pareto **ABC / XYZ** segmentation and an **Offline TF-IDF AI Query Bar**. |

### 4. UX, Integrations, Security & Automation
| Module | What You Get |
|---|---|
| **⌨️ Command Palette (`Ctrl + K`)** | Press `Ctrl + K` (`⌘ + K` on Mac) anywhere to jump to any SKU, PO, warehouse, supplier, tab, or action in 1 second. |
| **📱 Mobile Warehouse Mode** | Full-screen, big-button phone view built for warehouse floor workers (*Scan → Receive → Pick → Transfer → Quick Count*). |
| **🛍️ Shopify & WooCommerce Sync** | Pull online orders into Enivac ERP (auto-reserving stock) and push live unreserved stock counts back to prevent overselling, plus a built-in Test Order simulator. |
| **💾 Automated Full Backups (.ZIP)** | 1-click full database download (`JSON` snapshot + per-table Excel-ready `.csv` files + `manifest.json`) plus automated weekly GitHub Actions backups retained for 90 days. |
| **🔔 Alert Center & Webhooks** | Live header Notification Bell triggered by CRITICAL stockouts, HIGH anomalies, overdue POs, and expiring FEFO lots, with 1-click acknowledge and optional Slack/Discord/Teams Webhook & SMTP Email dispatch. |

---

## 🔐 Security, Firebase Auth & RBAC

Enivac ERP enforces a mandatory **System Login Page** (no public self-signup; accounts are provisioned by administrators) supporting both **Firebase Authentication** (Email/Password + Password Reset via Google Identity Toolkit) and **ERP RBAC Accounts** (salted `scrypt` password hashing + HMAC-SHA256 Bearer tokens).

| Role | Permissions | Default Demo Account |
|---|---|---|
| **`ADMIN`** | Full access: User management, RBAC roles, Currency/Tax settings, Alert rules, all write/delete actions | `admin` / `admin123` |
| **`WAREHOUSE_MANAGER`** | Inventory, stock movements, barcode scanner, FEFO lots, cycle count audits, rebalancing, shipping, RMAs | `warehouse` / `warehouse123` |
| **`PROCUREMENT`** | Suppliers, Purchase Orders (create/approve/receive), Auto-POs, supplier calibration, catalog | `buyer` / `buyer123` |
| **`VIEWER`** | Read-only access across dashboards, forecasts, reports, exports, simulator, and alerts | `viewer` / `viewer123` |

Every stock adjustment, cycle audit, PO approval, sales shipment, RMA, kit sale, user update, and backup export is stamped with the acting user & role in the **User Audit Trail** (`/api/audit-logs`).

---

## 🏗️ Architecture

```mermaid
flowchart LR
    U[("👤 ERP Users\n(Desktop & Mobile Mode)")] --> FE["🌐 Next.js 15 Static Export\n(TypeScript • Tailwind • Recharts)\nFirebase Hosting / Localhost"]
    FE -->|Firebase ID Token| FB["🔥 Firebase Auth\n(Identity Toolkit)"]
    FE -->|REST JSON + Bearer| BE["⚡ FastAPI Backend\n(Python • SQLAlchemy)\nRender / Docker / Local"]
    BE --> DB[("🐘 Neon PostgreSQL\n(or Local SQLite)")]
    BE --> ML["🧠 Local ML & Insights Engine\n(scikit-learn • pandas • numpy)\n0 External AI APIs"]
    BE <-->|Orders & Stock| ST["🛍️ Shopify / WooCommerce"]
    GH["⚙️ GitHub Actions"] -->|Daily 00:15 UTC| BE
    GH -->|Weekly Sunday Backup| BE
```

---

## 🧠 Local ML Engine (Zero APIs)

<details>
<summary><strong>Click to explore how each local ML model works under the hood</strong></summary>

1. **Demand Forecasting (`Ridge` Seasonal Regression):** Engineers linear trend, cyclical day-of-week (`sin`/`cos`), day-of-month seasonality, and weekend indicators from historical `OUT` movements. Outputs 7 / 14 / 30 / 60-day predictions, MAE accuracy, trend direction, and 90% confidence bands.
2. **Smart Reorder & What-If Simulator:** Computes dynamic safety stock at configurable service levels ($z = 1.28 / 1.65 / 2.33$) using demand standard deviation and supplier `lead_time_days`, with live sensitivity modeling for demand surges and lead-time shocks.
3. **Anomaly & Shrinkage Detection (`IsolationForest`):** Evaluates per-movement features (`abs_qty`, product-level `z_score`, ratio to typical volume, negative adjustment flags, hour of day) standardized with `StandardScaler`.
4. **ABC / XYZ Classification & Dead Stock:** Combines 90-day Pareto revenue tiers (`A/B/C`) with Coefficient of Variation (`X/Y/Z`), plus idle-SKU capital-trapped analysis (`30 / 60 / 90d`) and clearance pricing targets.
5. **Offline Natural-Language Search (`TfidfVectorizer` + Cosine Similarity):** Matches plain-English ERP questions against intents and live catalog SKUs completely offline.

</details>

---

## 🚀 Quick Start (Local Development)

### Prerequisites
- **Python 3.11+** & **Node.js 20+**

### 1. Clone & Set Up Backend
```powershell
git clone https://github.com/Enivac-Technology/Local-AI-Powered-Inventory-Warehouse-ERP.git
cd Local-AI-Powered-Inventory-Warehouse-ERP\backend

python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\python.exe seed.py --reset
.\.venv\Scripts\uvicorn.exe main:app --reload --port 8000
```
> By default, the backend uses local SQLite (`erp.db`). To connect **Neon PostgreSQL**, add `DATABASE_URL` to root `.env.local` or `backend/.env`. See `backend/.env.example` for Firebase Auth (`FIREBASE_PROJECT_ID`, `FIREBASE_WEB_API_KEY`) and optional SMTP settings.

### 2. Start the Frontend
```powershell
cd ..\frontend
npm install
npm run dev
```
Open **[http://localhost:3000](http://localhost:3000)** (sign in on the system login page with `admin` / `admin123` or your Firebase Auth account) — or run `.\start.ps1` from the project root!

### 3. Run Automated Tests
```powershell
# Backend test suite (6 end-to-end test suites covering all modules)
$env:PYTHONPATH="backend"
backend\.venv\Scripts\python.exe -m pytest backend\test_api.py -v

# Frontend TypeScript check & static export build
cd frontend
npx tsc --noEmit
npm run build
```

### 4. Or Run Everything with Docker
```bash
docker compose up --build
```

---

## ☁️ $0/Month Cloud Deployment & Automation

| Layer | Provider | Plan |
|---|---|---|
| **Database** | [Neon](https://neon.tech) | Free Forever PostgreSQL (0.5 GB, auto-scale) |
| **Backend + ML** | [Render](https://render.com) | Free Web Service (Docker — `backend/Dockerfile`) |
| **Frontend UI** | [Firebase Hosting](https://firebase.google.com) | Spark Free Plan (Static Export — `frontend/out`) |
| **Authentication** | [Firebase Auth](https://firebase.google.com/products/auth) | Free Tier (Email/Password) |
| **CI/CD & Automation** | **GitHub Actions** | Free (`firebase-hosting-deploy.yml`, `daily-demo-data.yml`, `weekly-backup.yml`) |

### Automated GitHub Actions Workflows
- **`.github/workflows/firebase-hosting-deploy.yml`**: Builds and deploys `frontend/out` to Firebase Hosting on every push to `main`.
- **`.github/workflows/daily-demo-data.yml`**: Runs daily at `00:15 UTC` to wake Render and call `POST /api/demo/daily-tick` (idempotent daily demo activity).
- **`.github/workflows/weekly-backup.yml`**: Runs every Sunday at `02:00 UTC` to download a full JSON/CSV `.zip` backup and retain it for 90 days.

---

## 📡 API Reference

<details>
<summary><strong>Click to view all REST, Workflow, Insights & Local AI endpoints</strong></summary>

| Group | Method & Endpoint | Description |
|---|---|---|
| **Health & Demo** | `GET /api/health` • `POST /api/demo/seed` • `POST /api/demo/daily-tick` | Service health, full demo seeder, idempotent daily activity generator |
| **Auth & RBAC** | `POST /api/auth/login` • `POST /api/auth/firebase` • `GET /api/auth/me` • `GET/POST/PATCH /api/users` | ERP & Firebase login, RBAC user management |
| **Governance & Alerts** | `GET /api/audit-logs` • `GET /api/alerts` • `POST /api/alerts/{key}/acknowledge` • `GET/PUT /api/alerts/config` • `POST /api/alerts/dispatch` | User audit trail, threshold alerts, webhook & SMTP email dispatch |
| **Settings** | `GET/PUT /api/settings` | Company name, multi-currency (`USD`, `LKR`, `EUR`, `GBP`, `INR`, etc.) & default tax/VAT % |
| **Catalog & Stock** | `GET/POST/PATCH/DELETE /api/warehouses` • `/api/suppliers` • `/api/products` • `GET /api/products/lookup/{code}` • `GET/POST /api/movements` | Full CRUD + archive/restore, barcode/QR lookup (`SKU\|WH\|BIN`), stock ledger |
| **Purchasing** | `GET/POST/DELETE /api/purchase-orders` • `PATCH /api/purchase-orders/{id}/status` | Multi-SKU POs (`DRAFT` → `ORDERED` → `RECEIVED`) |
| **Sales & Pick Lists** | `GET/POST/PATCH/DELETE /api/customers` • `GET/POST/DELETE /api/sales-orders` • `PATCH /api/sales-orders/{id}/status` • `GET /api/sales-orders/{id}/pick-list` | Reserved stock lifecycle (`DRAFT` → `CONFIRMED` → `SHIPPED`) + bin-sorted Pick & Pack lists |
| **Lots, Audit, RMA, Kits** | `GET/POST /api/batches` • `POST /api/batches/{id}/consume` • `GET /api/audit/bins` • `POST /api/audit/reconcile` • `GET/POST /api/returns` • `GET/POST/DELETE /api/bundles` • `POST /api/bundles/{id}/sell` | FEFO expiry tracking, cycle count reconciliation, customer/supplier RMAs, product bundles/kits |
| **Bulk Import / Export** | `POST /api/import/{products\|stock-counts\|suppliers}` • `GET /api/import/template/{entity}` • `GET /api/export/{inventory\|ledger\|reorders\|abc-xyz\|purchase-order/{id}}` | `.csv` / `.xlsx` dry-run validation & import, 1-click Excel-ready CSV exports |
| **Local AI & Strategy** | `GET /api/ai/forecast/{id}` • `GET /api/ai/reorder-recommendations` • `POST /api/ai/auto-po/{id}` • `GET /api/ai/anomalies` • `GET /api/ai/abc-xyz` • `POST /api/ai/query` • `GET/POST /api/ai/rebalancing` • `GET /api/ai/dead-stock` • `POST /api/ai/simulate` • `GET/POST /api/ai/supplier-scorecard` | Ridge forecasting, IsolationForest anomalies, ABC/XYZ, offline TF-IDF search, rebalancing, dead stock, what-if simulator, supplier calibration |
| **Business Insights** | `GET /api/insights/profitability` • `GET/POST /api/insights/executive-summary` • `GET /api/insights/supplier-prices` | Net profit & margin dashboard, daily/weekly executive digest, supplier price hike tracker |
| **Integrations & Backup** | `GET/POST/DELETE /api/integrations` • `POST /api/integrations/{id}/pull-orders` • `POST /api/integrations/{id}/push-stock` • `GET /api/backup/summary` • `GET /api/backup/export` | Shopify/WooCommerce order & stock sync, full JSON+CSV `.zip` database backup |

</details>

---

## 📁 Project Structure

<details>
<summary><strong>Click to expand repository layout</strong></summary>

```text
├── .github/workflows/
│   ├── firebase-hosting-deploy.yml  # Auto-deploy frontend to Firebase Hosting
│   ├── daily-demo-data.yml          # Daily 00:15 UTC auto-demo data cron
│   └── weekly-backup.yml            # Weekly Sunday full ZIP backup artifact
├── backend/
│   ├── main.py                      # FastAPI REST, Workflow, Insights & AI endpoints
│   ├── models.py                    # SQLAlchemy ORM models (16 ERP tables)
│   ├── schemas.py                   # Pydantic request/response schemas
│   ├── auth.py                      # Firebase token verifier + scrypt/HMAC RBAC
│   ├── ml_engine.py                 # 100% local scikit-learn ML & strategy models
│   ├── insights.py                  # Profit & Margin, Executive Digest, Supplier Prices
│   ├── import_export.py             # Dependency-free CSV & XLSX parser + exporters
│   ├── integrations.py              # Shopify/WooCommerce sync + JSON/CSV ZIP backup
│   ├── seed.py                      # Deterministic demo seeder + daily tick generator
│   ├── database.py                  # SQLite & Neon PostgreSQL connector
│   ├── test_api.py                  # Automated backend & ML test suite (6 suites)
│   ├── requirements.txt             # Lean Python dependencies
│   └── Dockerfile                   # Production container (Render / Cloud Run)
├── frontend/
│   ├── public/logo.svg              # Custom Enivac ERP vector logo
│   ├── src/app/
│   │   ├── icon.svg                 # Automatic browser tab favicon
│   │   ├── page.tsx                 # Main Enivac ERP dashboard & auth gate
│   │   └── login/page.tsx           # Dedicated system login route
│   ├── src/components/
│   │   ├── EnivacLogo.tsx           # Custom geometric vector emblem
│   │   ├── LoginView.tsx            # Firebase Auth + ERP RBAC login screen
│   │   ├── OnboardingChecklist.tsx  # 4-step guided quick-start card
│   │   ├── CommandPalette.tsx       # Ctrl + K instant search & jump palette
│   │   ├── MobileWarehouseMode.tsx  # Big-button phone floor mode
│   │   ├── ManualPOModal.tsx        # Multi-SKU Purchase Order builder
│   │   ├── BulkImportExportModal.tsx# CSV/XLSX import validator & report exports
│   │   ├── ScannerModal.tsx         # USB & webcam barcode/QR scanner
│   │   ├── LabelPrintModal.tsx      # Code 128 + QR label print studio
│   │   ├── SalesOrdersPanel.tsx     # Customers, Sales Orders, Pick Lists & Invoices
│   │   ├── BatchesAuditPanel.tsx    # FEFO expiry lots & bin-by-bin cycle audit
│   │   ├── ReturnsBundlesPanel.tsx  # RMAs, Credit Notes & Product Bundles/Kits
│   │   ├── SmarterAIStudio.tsx      # Rebalancing, What-If Sim, Dead Stock, Scorecard
│   │   ├── BusinessInsightsPanel.tsx# Profit & Margin, Digest & Supplier Price Tracker
│   │   ├── IntegrationsBackupPanel.tsx # Shopify/WooCommerce sync & ZIP backups
│   │   ├── GovernancePanel.tsx      # Audit Trail, Users/RBAC, Alerts & Currency/Tax
│   │   ├── ForecastChart.tsx        # Interactive Recharts demand forecast chart
│   │   ├── CategoryValueChart.tsx   # Inventory valuation donut chart
│   │   └── OfflineQueryBar.tsx      # Offline TF-IDF natural-language query bar
│   ├── src/lib/
│   │   ├── api.ts                   # Typed API client with Bearer token auth
│   │   ├── firebase.ts              # Zero-dependency Firebase Auth REST client
│   │   └── barcode.ts               # Pure-TS Code 128, QR SVG & PDF print templates
│   └── next.config.ts               # Static export config for Firebase Hosting
├── docker-compose.yml               # One-command local/on-prem stack
├── firebase.json                    # Firebase Hosting config (cleanUrls + frontend/out)
├── start.ps1                        # One-click Windows launcher
└── SECURITY.md                      # Security & production hardening guide
```

</details>

---

## 🔐 Security

> [!IMPORTANT]
> Never commit `.env`, `.env.local`, `.env.production`, or `*.db` files. See [SECURITY.md](./SECURITY.md) for production hardening guidelines (`ENFORCE_AUTH=true`, strong `JWT_SECRET`, strict `CORS_ORIGINS`, TLS, and secret management).

---

<div align="center">

Built by **Enivac Technology** • Powered by Local ML, Zero External AI APIs

</div>
