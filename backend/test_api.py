import asyncio
import httpx
from database import Base, engine, SessionLocal
from seed import seed_database
from main import app


def test_health_and_seeded_erp_and_local_ml():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            # 1. Health
            r = await client.get("/api/health")
            assert r.status_code == 200
            assert r.json()["status"] == "ok"

            # 2. Dashboard overview
            r = await client.get("/api/dashboard/overview")
            assert r.status_code == 200
            data = r.json()
            assert data["kpis"]["total_skus"] >= 20
            assert data["kpis"]["anomalies_detected"] >= 1
            assert len(data["aggregate_forecast"]["forecast"]) == 14

            # 3. Products & local demand forecast
            products = (await client.get("/api/products")).json()
            assert len(products) >= 20
            first_pid = products[0]["id"]

            fc = await client.get(f"/api/ai/forecast/{first_pid}?horizon_days=30")
            assert fc.status_code == 200
            fc_data = fc.json()
            assert len(fc_data["forecast"]) == 30
            assert "Ridge" in fc_data["model_name"]

            # 4. Reorder recommendations
            recs = (await client.get("/api/ai/reorder-recommendations")).json()
            assert len(recs) >= 20
            assert any(item["risk_level"] == "CRITICAL" for item in recs)

            # 5. Anomaly detection (IsolationForest)
            anoms = (await client.get("/api/ai/anomalies")).json()
            assert len(anoms) >= 1

            # 6. ABC / XYZ
            abc = (await client.get("/api/ai/abc-xyz")).json()
            assert len(abc) >= 20
            assert any(item["abc"] == "A" for item in abc)

            # 7. Offline TF-IDF Query
            q = await client.post("/api/ai/query", json={"query": "which products will run out soon?"})
            assert q.status_code == 200
            assert q.json()["intent"] in ("stockout_risk", "reorder_needed")

            # 8. One-click AI PO creation + receiving stock
            po = await client.post(f"/api/ai/auto-po/{first_pid}")
            assert po.status_code == 201
            po_id = po.json()["id"]

            rcv = await client.patch(f"/api/purchase-orders/{po_id}/status", json={"status": "RECEIVED"})
            assert rcv.status_code == 200
            assert rcv.json()["status"] == "RECEIVED"

    asyncio.run(_run())
