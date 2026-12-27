<div align="center">

# ⚡ Enivac ERP
### **100% Local AI-Powered Inventory & Warehouse ERP — Zero External AI APIs**

[![Live Demo](https://img.shields.io/badge/Live_Demo-enivac--erp.web.app-6366f1?style=for-the-badge&logo=firebase&logoColor=white)](https://enivac-erp.web.app)
[![Zero AI APIs](https://img.shields.io/badge/AI_APIs-Zero_External_Keys-10b981?style=for-the-badge&logo=scikit-learn&logoColor=white)](#-local-ml-engine-zero-apis)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python_3.12+-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Neon Postgres](https://img.shields.io/badge/Neon-PostgreSQL-00e599?style=for-the-badge&logo=postgresql&logoColor=black)](https://neon.tech/)

*Built for Small & Medium Retail and Wholesale Businesses — private, fast, predictive, and free to host.*

[✨ Features](#-key-features) •
[🧠 Local ML Engine](#-local-ml-engine-zero-apis) •
[🏗️ Architecture](#️-architecture) •
[🚀 Quick Start](#-quick-start) •
[☁️ Free Deployment](#️-0month-cloud-deployment) •
[📡 API Reference](#-api-reference)

</div>

---

## 🌟 Why Enivac ERP?

Most "AI ERPs" lock your business data behind expensive, recurring LLM API bills. **Enivac ERP** runs **every single AI model locally inside Python (`scikit-learn`, `pandas`, `numpy`)** — delivering real-time demand forecasting, stockout prevention, shrinkage detection, and offline natural-language search with **$0 AI API costs** and **100% data privacy**.

> [!TIP]
> **Live Deployment:** Try the hosted frontend at **[enivac-erp.web.app](https://enivac-erp.web.app)** (hosted on Firebase Hosting + Render + Neon PostgreSQL at $0/month).

---

## ✨ Key Features

| Module | What You Get |
|---|---|
| **📊 Executive Command Center** | 6 live KPI cards (Inventory Cost Value, Retail Value & Gross Margin %, 14d/30d ML Demand Forecast, Stockout Risk, Anomaly Shield, Operations Pulse), Category Value Donut Chart, Catalog Stock Health Bar, and live Warehouse Utilization. |
| **📦 Multi-Warehouse Inventory** | Track `quantity_on_hand`, `reserved_qty`, and `bin_location` across unlimited warehouses. Filter by SKU/category and record `IN`, `OUT`, `TRANSFER`, and `ADJUSTMENT` movements with a full audit ledger. |
| **📈 AI Forecasting & Reorder Studio** | Per-product and aggregate 14 / 30 / 60-day demand forecasts with 90% confidence intervals, Days-Until-Stockout predictions, dynamic safety stock, and **1-click Draft Purchase Order generation**. |
| **🛡️ Anomaly & Shrinkage Monitor** | Local `IsolationForest` automatically flags unusual outbound spikes, after-hours adjustments, and potential inventory shrinkage with severity scores (0–100) and plain-English explanations. |
| **🏷️ ABC / XYZ Segmentation** | Automatic 90-day Pareto revenue tiering (`A/B/C`) combined with demand predictability (`X/Y/Z`) and actionable replenishment strategies. |
| **🔎 Offline AI Query Bar** | Ask plain-English questions (*"Which items will run out soon?"*, *"Show anomalies"*, *"Top revenue products"*) powered by local `TF-IDF` + cosine similarity — no LLM API required. |
| **🚚 Suppliers & Purchase Orders** | Manage vendor lead times, reliability scores, and full PO lifecycle (`DRAFT` → `ORDERED` → `RECEIVED`, automatically updating warehouse stock on receipt). |

---

## 🏗️ Architecture

```mermaid
flowchart LR
    U[("👤 Business User")] --> FE["🌐 Next.js 15 Dashboard\n(TypeScript • Tailwind • Recharts)\nFirebase Hosting / Localhost"]
    FE -->|REST JSON| BE["⚡ FastAPI Backend\n(Python • SQLAlchemy)\nRender / Cloud Run / Local"]
    BE --> DB[("🐘 Neon PostgreSQL\n(or Local SQLite)")]
    BE --> ML["🧠 Local ML Engine\n(scikit-learn • pandas • numpy)\n0 External APIs"]
    ML --> M1["Ridge Seasonal\nDemand Forecast"]
    ML --> M2["IsolationForest\nAnomaly Detection"]
    ML --> M3["Dynamic Safety Stock\n& Auto-PO"]
    ML --> M4["ABC/XYZ & Offline\nTF-IDF Search"]
```

---

## 🧠 Local ML Engine (Zero APIs)

<details>
<summary><strong>Click to explore how each local ML model works under the hood</strong></summary>

1. **Demand Forecasting (`Ridge` Seasonal Regression)**
   - Engineers linear trend, cyclical day-of-week (`sin`/`cos`), day-of-month seasonality, and weekend indicators from historical `OUT` movements.
   - Outputs 7 / 14 / 30 / 60-day unit predictions, MAE accuracy, trend direction (`UP` / `DOWN` / `STABLE`), and 90% confidence bands.
2. **Smart Reorder & Stockout Predictor**
   - Computes dynamic safety stock at a 95% service level ($z = 1.65$) using demand standard deviation and supplier `lead_time_days`.
   - Calculates exact **Days Until Stockout** and recommends rounded replenishment quantities for 1-click PO creation.
3. **Anomaly & Shrinkage Detection (`IsolationForest`)**
   - Evaluates per-movement features (`abs_qty`, product-level `z_score`, ratio to typical volume, negative adjustment flags, hour of day) standardized with `StandardScaler`.
   - Flags `HIGH` and `MEDIUM` severity events with financial impact and human-readable explanations.
4. **ABC / XYZ Inventory Classification**
   - **ABC:** 90-day Pareto revenue contribution (`A` = top 70%, `B` = next 20%, `C` = bottom 10%).
   - **XYZ:** Coefficient of Variation (`CV = std / mean`) to classify steady (`X`), variable (`Y`), and erratic (`Z`) demand.
5. **Offline Natural-Language Search (`TfidfVectorizer` + Cosine Similarity)**
   - Matches user questions against ERP intents and live product catalog SKUs/names completely offline.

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
.\.venv\Scripts\uvicorn.exe main:app --reload --port 8000
```
> By default, the backend uses a clean local SQLite database (`erp.db`). To use **Neon PostgreSQL**, add `DATABASE_URL` to a root `.env.local` or `backend/.env` file.

### 2. Start the Frontend
```powershell
cd ..\frontend
npm install
npm run dev
```
Open **[http://localhost:3000](http://localhost:3000)** — or run `.\start.ps1` from the project root to launch both servers in one click!

### 3. Or Run Everything with Docker
```bash
docker compose up --build
```

---

## ☁️ $0/Month Cloud Deployment

<details>
<summary><strong>Click for the complete Free Deployment Stack (Firebase + Render + Neon)</strong></summary>

| Layer | Provider | Plan |
|---|---|---|
| **Database** | [Neon](https://neon.tech) | Free Forever PostgreSQL (0.5 GB, auto-scale) |
| **Backend + ML** | [Render](https://render.com) | Free Web Service (Docker — `backend/Dockerfile`) |
| **Frontend UI** | [Firebase Hosting](https://firebase.google.com) | Spark Free Plan (Static Export — `frontend/out`) |
| **Keep-Warm Ping** | [cron-job.org](https://cron-job.org) | Free (pings `/api/health` every 10–14 min) |

1. **Database:** Create a free project on Neon and copy `DATABASE_URL`.
2. **Backend:** Deploy `backend/` on Render using Docker. Set `DATABASE_URL` and `CORS_ORIGINS=https://YOUR-SITE.web.app,https://YOUR-SITE.firebaseapp.com`.
3. **Frontend:** Add `NEXT_PUBLIC_API_URL=https://YOUR-RENDER-URL.onrender.com` to `frontend/.env.production`, then run:
   ```powershell
   cd frontend
   npm run build
   cd ..
   firebase deploy --only hosting
   ```

</details>

---

## 📡 API Reference

<details>
<summary><strong>Click to view all REST & Local AI endpoints</strong></summary>

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Service health & local ML status |
| `GET` | `/api/dashboard/overview` | Executive KPIs, category breakdown, stock health, warehouse summary, forecast & alerts |
| `GET` / `POST` | `/api/warehouses` | List or create warehouses with live capacity utilization |
| `GET` / `POST` | `/api/suppliers` | List or create suppliers with lead times & reliability |
| `GET` / `POST` / `PATCH` | `/api/products` | Manage SKU catalog & multi-warehouse stock |
| `GET` / `POST` | `/api/movements` | Record `IN`, `OUT`, `TRANSFER`, and `ADJUSTMENT` movements |
| `GET` / `POST` / `PATCH` | `/api/purchase-orders` | Create POs and transition `DRAFT` → `ORDERED` → `RECEIVED` |
| `GET` | `/api/ai/forecast/{product_id}` | Local Ridge seasonal demand forecast (`horizon_days=7..90`) |
| `GET` | `/api/ai/reorder-recommendations` | Stockout predictor, dynamic safety stock & order quantities |
| `POST` | `/api/ai/auto-po/{product_id}` | 1-click AI-recommended Draft Purchase Order |
| `GET` | `/api/ai/anomalies` | `IsolationForest` anomaly & shrinkage alerts |
| `GET` | `/api/ai/abc-xyz` | 90-day ABC / XYZ inventory classification |
| `POST` | `/api/ai/query` | Offline TF-IDF natural-language query engine |

</details>

---

## 📁 Project Structure

<details>
<summary><strong>Click to expand repository layout</strong></summary>

```text
├── backend/
│   ├── main.py              # FastAPI REST & AI endpoints
│   ├── ml_engine.py         # 100% local scikit-learn ML models
│   ├── models.py            # SQLAlchemy ORM models (7 ERP tables)
│   ├── schemas.py           # Pydantic request/response schemas
│   ├── database.py          # SQLite & Neon PostgreSQL connector
│   ├── test_api.py          # Automated backend & ML test suite
│   ├── requirements.txt     # Python dependencies
│   └── Dockerfile           # Production container (Render / Cloud Run)
├── frontend/
│   ├── src/app/page.tsx     # Enivac ERP interactive dashboard
│   ├── src/components/      # ForecastChart, CategoryValueChart, OfflineQueryBar
│   ├── src/lib/api.ts       # Typed API client with timeout handling
│   ├── next.config.ts       # Static export config for Firebase Hosting
│   └── Dockerfile           # Standalone Next.js container
├── docker-compose.yml       # One-command local/on-prem stack
├── firebase.json            # Firebase Hosting config (frontend/out)
├── start.ps1                # One-click Windows launcher
└── SECURITY.md              # Security & production hardening guide
```

</details>

---

## 🔐 Security

> [!IMPORTANT]
> Never commit `.env`, `.env.local`, `.env.production`, or `*.db` files. See [SECURITY.md](./SECURITY.md) for production hardening guidelines (authentication/RBAC, strict `CORS_ORIGINS`, TLS, and secret management).

---

<div align="center">

Built by **Enivac Technology** • Powered by Local ML, Zero External AI APIs

</div>
