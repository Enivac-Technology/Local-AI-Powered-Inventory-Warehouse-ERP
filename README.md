# Enivac ERP — 100% Local AI Inventory & Warehouse ERP

A lightweight, **zero external API** AI-powered ERP for small & medium retail/wholesale businesses.

## Tech Stack
- **Frontend:** Next.js 15 (React 19, TypeScript, Tailwind CSS, Recharts)
- **Backend:** Python FastAPI + SQLAlchemy (SQLite locally, PostgreSQL-ready via `DATABASE_URL`)
- **Local ML Engine (`scikit-learn` / `pandas` / `numpy`):**
  - **Demand Forecasting:** Ridge Seasonal Regression (7 / 14 / 30 / 60-day predictions + 90% confidence intervals)
  - **Smart Reorder & Stockout Predictor:** Dynamic safety stock, days-until-stockout, and 1-click Draft PO generation
  - **Anomaly & Shrinkage Detection:** `IsolationForest` on stock movements & audit adjustments
  - **ABC / XYZ Classification:** 90-day Pareto revenue & demand volatility segmentation
  - **Offline Natural-Language Query:** Local TF-IDF + cosine similarity search bar

## Run Locally

### 1. Start the Backend (FastAPI + Local ML)
```powershell
cd backend
.\.venv\Scripts\uvicorn.exe main:app --reload --port 8000
```
On first launch, an empty `erp.db` SQLite database is created automatically. Use the dashboard to add your warehouses, suppliers, products, and stock movements.

### 2. Start the Frontend (Next.js)
```powershell
cd frontend
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

## Deploying to Firebase + Cloud Run (or Railway / Render / VPS)
1. **Backend (`backend/Dockerfile`)**: Deploy to **Google Cloud Run** (service name `erp-backend`) and set `DATABASE_URL` to a managed PostgreSQL instance (e.g., Cloud SQL, Neon, or Supabase).
2. **Frontend (`frontend/`)**: Deploy via **Firebase App Hosting** and set `NEXT_PUBLIC_API_URL` to your Cloud Run URL (or proxy `/api/**` using `firebase.json`).
3. **Self-Hosted / On-Premise**: Run `docker compose up --build` on any office PC or VPS.
