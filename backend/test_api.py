from database import Base, engine, SessionLocal
from models import Warehouse, Supplier, Product
from ml_engine import (
    aggregate_demand_forecast,
    compute_reorder_recommendations,
    detect_anomalies,
    compute_abc_xyz_classification,
    answer_offline_query,
)


def test_empty_database_and_ml_engine():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        fc = aggregate_demand_forecast(db, horizon_days=14)
        assert len(fc["forecast"]) == 14
        assert "Ridge" in fc["model_name"]

        recs = compute_reorder_recommendations(db)
        assert isinstance(recs, list)

        anoms = detect_anomalies(db)
        assert isinstance(anoms, list)

        abc = compute_abc_xyz_classification(db)
        assert isinstance(abc, list)

        q = answer_offline_query(db, "which products will run out soon?")
        assert "summary" in q
    finally:
        db.close()
