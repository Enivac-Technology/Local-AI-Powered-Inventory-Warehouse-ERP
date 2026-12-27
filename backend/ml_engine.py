import math
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Any, Optional
import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from sqlalchemy.orm import Session

from models import Product, Warehouse, Supplier, InventoryLevel, StockMovement, PurchaseOrder


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _build_date_features(dates: pd.DatetimeIndex, start_ord: int) -> np.ndarray:
    day_idx = np.array([(d.toordinal() - start_ord) for d in dates], dtype=float)
    dow = np.array([d.weekday() for d in dates], dtype=float)
    dom = np.array([d.day for d in dates], dtype=float)
    sin_dow = np.sin(2 * np.pi * dow / 7.0)
    cos_dow = np.cos(2 * np.pi * dow / 7.0)
    sin_dom = np.sin(2 * np.pi * dom / 30.4)
    cos_dom = np.cos(2 * np.pi * dom / 30.4)
    is_weekend = (dow >= 5).astype(float)
    return np.column_stack([day_idx, sin_dow, cos_dow, sin_dom, cos_dom, is_weekend])


def _get_daily_outbound_series(
    db: Session,
    product_id: Optional[int] = None,
    lookback_days: int = 90,
) -> pd.Series:
    today = _utcnow().date()
    start_date = today - timedelta(days=lookback_days - 1)
    start_dt = datetime.combine(start_date, datetime.min.time())

    query = db.query(StockMovement).filter(
        StockMovement.movement_type == "OUT",
        StockMovement.created_at >= start_dt,
    )
    if product_id is not None:
        query = query.filter(StockMovement.product_id == product_id)

    rows = query.all()
    date_index = pd.date_range(start=start_date, end=today, freq="D")
    series = pd.Series(0.0, index=date_index)

    for m in rows:
        d = pd.Timestamp(m.created_at.date())
        if d in series.index:
            series.loc[d] += abs(m.quantity)

    return series


def forecast_series(series: pd.Series, horizon_days: int = 30) -> Dict[str, Any]:
    dates = series.index
    y = series.values.astype(float)
    start_ord = dates[0].toordinal()

    X = _build_date_features(dates, start_ord)
    model = Ridge(alpha=2.0)
    model.fit(X, y)

    y_hat = np.clip(model.predict(X), 0.0, None)
    residuals = y - y_hat
    mae = float(np.mean(np.abs(residuals)))
    sigma = float(np.std(residuals)) if len(residuals) > 1 else 0.0

    last_date = dates[-1]
    future_dates = pd.date_range(start=last_date + timedelta(days=1), periods=horizon_days, freq="D")
    X_future = _build_date_features(future_dates, start_ord)
    future_preds = np.clip(model.predict(X_future), 0.0, None)

    # Trend slope from linear term
    slope = float(model.coef_[0])
    mean_y = float(np.mean(y)) if len(y) > 0 else 0.0
    rel_slope = (slope * 30.0) / max(mean_y, 1.0)
    if rel_slope > 0.08:
        trend = "UP"
    elif rel_slope < -0.08:
        trend = "DOWN"
    else:
        trend = "STABLE"

    history_slice = series.tail(30)
    history = [
        {"date": d.strftime("%Y-%m-%d"), "actual": round(float(val), 1)}
        for d, val in history_slice.items()
    ]

    forecast = []
    for d, pred in zip(future_dates, future_preds):
        lower = max(0.0, pred - 1.64 * sigma)
        upper = pred + 1.64 * sigma
        forecast.append(
            {
                "date": d.strftime("%Y-%m-%d"),
                "predicted": round(float(pred), 1),
                "lower": round(float(lower), 1),
                "upper": round(float(upper), 1),
            }
        )

    return {
        "model_name": "Local Ridge Seasonal Regression (scikit-learn)",
        "history": history,
        "forecast": forecast,
        "summary": {
            "avg_daily_demand": round(mean_y, 2),
            "std_daily_demand": round(float(np.std(y)), 2),
            "predicted_7d": round(float(np.sum(future_preds[:7])), 1),
            "predicted_14d": round(float(np.sum(future_preds[:14])), 1),
            "predicted_30d": round(float(np.sum(future_preds[:30])), 1),
            "trend_direction": trend,
            "model_mae": round(mae, 2),
        },
    }


def forecast_product_demand(db: Session, product_id: int, horizon_days: int = 30) -> Dict[str, Any]:
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        return {}
    series = _get_daily_outbound_series(db, product_id=product_id, lookback_days=90)
    result = forecast_series(series, horizon_days=horizon_days)
    result["product_id"] = product.id
    result["sku"] = product.sku
    result["product_name"] = product.name
    return result


def aggregate_demand_forecast(db: Session, horizon_days: int = 14) -> Dict[str, Any]:
    series = _get_daily_outbound_series(db, product_id=None, lookback_days=90)
    return forecast_series(series, horizon_days=horizon_days)


def compute_reorder_recommendations(db: Session) -> List[Dict[str, Any]]:
    products = db.query(Product).filter(Product.is_archived == False).all()  # noqa: E712
    recommendations: List[Dict[str, Any]] = []

    for product in products:
        levels = db.query(InventoryLevel).filter(InventoryLevel.product_id == product.id).all()
        available_stock = sum(max(0, l.quantity_on_hand - l.reserved_qty) for l in levels)
        primary_wh_id = levels[0].warehouse_id if levels else None

        lead_time = product.supplier.lead_time_days if product.supplier else 7
        series = _get_daily_outbound_series(db, product_id=product.id, lookback_days=90)
        fc = forecast_series(series, horizon_days=30)
        summary = fc["summary"]

        avg_daily = summary["avg_daily_demand"]
        std_daily = summary["std_daily_demand"]
        pred_30d = summary["predicted_30d"]

        # Dynamic safety stock (95% service level z=1.65)
        dynamic_safety = int(math.ceil(1.65 * std_daily * math.sqrt(max(lead_time, 1))))
        dynamic_rop = int(math.ceil(avg_daily * lead_time + dynamic_safety))

        if avg_daily > 0.05:
            days_until_stockout = round(available_stock / avg_daily, 1)
        else:
            days_until_stockout = 999.0

        # Target stock = lead_time + 21 days coverage + safety stock
        target_stock = int(math.ceil(avg_daily * (lead_time + 21) + dynamic_safety))
        raw_order_qty = max(0, target_stock - available_stock)
        # Round up to nearest 5 units for practical purchasing
        recommended_qty = int(math.ceil(raw_order_qty / 5.0) * 5) if raw_order_qty > 0 else 0

        if days_until_stockout <= lead_time or available_stock <= product.safety_stock:
            risk_level = "CRITICAL"
        elif days_until_stockout <= lead_time + 7 or available_stock <= max(product.reorder_point, dynamic_rop):
            risk_level = "WARNING"
        else:
            risk_level = "HEALTHY"
            recommended_qty = 0

        recommendations.append(
            {
                "product_id": product.id,
                "sku": product.sku,
                "product_name": product.name,
                "category": product.category,
                "supplier_id": product.supplier_id,
                "supplier_name": product.supplier.name if product.supplier else "Unassigned",
                "primary_warehouse_id": primary_wh_id,
                "current_stock": available_stock,
                "lead_time_days": lead_time,
                "avg_daily_demand": avg_daily,
                "predicted_30d_demand": pred_30d,
                "trend_direction": summary["trend_direction"],
                "dynamic_safety_stock": dynamic_safety,
                "dynamic_reorder_point": dynamic_rop,
                "days_until_stockout": days_until_stockout,
                "recommended_order_qty": recommended_qty,
                "estimated_po_cost": round(recommended_qty * product.unit_cost, 2),
                "risk_level": risk_level,
            }
        )

    risk_order = {"CRITICAL": 0, "WARNING": 1, "HEALTHY": 2}
    recommendations.sort(key=lambda r: (risk_order[r["risk_level"]], r["days_until_stockout"]))
    return recommendations


def detect_anomalies(db: Session, lookback_days: int = 90) -> List[Dict[str, Any]]:
    cutoff = _utcnow() - timedelta(days=lookback_days)
    movements = (
        db.query(StockMovement)
        .filter(StockMovement.created_at >= cutoff)
        .order_by(StockMovement.created_at.desc())
        .all()
    )
    if len(movements) < 10:
        return []

    # Build per-product stats for movement magnitudes
    by_prod: Dict[int, List[float]] = {}
    for m in movements:
        by_prod.setdefault(m.product_id, []).append(float(abs(m.quantity)))

    prod_stats: Dict[int, tuple] = {}
    for pid, vals in by_prod.items():
        arr = np.array(vals, dtype=float)
        prod_stats[pid] = (float(np.mean(arr)), max(float(np.std(arr)), 1.0))

    features = []
    meta = []
    for m in movements:
        mean_q, std_q = prod_stats[m.product_id]
        abs_q = float(abs(m.quantity))
        z_score = (abs_q - mean_q) / std_q
        ratio = abs_q / max(mean_q, 1.0)
        is_adj = 1.0 if m.movement_type == "ADJUSTMENT" else 0.0
        is_neg_adj = 1.0 if (m.movement_type == "ADJUSTMENT" and m.quantity < 0) else 0.0
        hour = float(m.created_at.hour)
        features.append([abs_q, z_score, ratio, is_adj, is_neg_adj, hour])
        meta.append((m, mean_q, z_score, ratio))

    X = np.array(features, dtype=float)
    X_scaled = StandardScaler().fit_transform(X)

    iso = IsolationForest(contamination=0.05, random_state=42)
    preds = iso.fit_predict(X_scaled)
    raw_scores = -iso.decision_function(X_scaled)  # higher = more anomalous

    min_s, max_s = float(np.min(raw_scores)), float(np.max(raw_scores))
    span = max(max_s - min_s, 1e-6)

    anomalies: List[Dict[str, Any]] = []
    for idx, pred in enumerate(preds):
        m, mean_q, z_score, ratio = meta[idx]
        norm_score = round(((float(raw_scores[idx]) - min_s) / span) * 100.0, 1)

        is_flagged = (pred == -1 and (abs(z_score) >= 1.8 or m.movement_type == "ADJUSTMENT")) or (
            m.movement_type == "ADJUSTMENT" and m.quantity <= -15
        )
        if not is_flagged:
            continue

        if m.movement_type == "ADJUSTMENT" and m.quantity < 0:
            reason = (
                f"Negative stock adjustment of {m.quantity} units "
                f"(potential shrinkage, damage, or recount discrepancy)."
            )
            severity = "HIGH" if abs(m.quantity) >= 20 or norm_score >= 70 else "MEDIUM"
        elif m.movement_type == "OUT":
            reason = (
                f"Outbound spike of {abs(m.quantity)} units is {ratio:.1f}x higher than "
                f"typical movement ({mean_q:.1f} units, z={z_score:.1f})."
            )
            severity = "HIGH" if ratio >= 3.5 or z_score >= 3.0 else "MEDIUM"
        else:
            reason = (
                f"Unusual {m.movement_type} movement of {abs(m.quantity)} units "
                f"({ratio:.1f}x typical volume, z={z_score:.1f})."
            )
            severity = "HIGH" if ratio >= 4.0 else "MEDIUM"

        anomalies.append(
            {
                "movement_id": m.id,
                "product_id": m.product_id,
                "sku": m.product.sku if m.product else "",
                "product_name": m.product.name if m.product else "",
                "warehouse_name": m.warehouse.name if m.warehouse else "",
                "movement_type": m.movement_type,
                "quantity": m.quantity,
                "unit_price": m.unit_price,
                "impact_value": round(abs(m.quantity) * (m.product.unit_cost if m.product else m.unit_price), 2),
                "anomaly_score": norm_score,
                "severity": severity,
                "explanation": reason,
                "reference": m.reference,
                "created_at": m.created_at.isoformat(),
            }
        )

    anomalies.sort(key=lambda a: (0 if a["severity"] == "HIGH" else 1, -a["anomaly_score"]))
    return anomalies[:25]


def compute_abc_xyz_classification(db: Session, lookback_days: int = 90) -> List[Dict[str, Any]]:
    products = db.query(Product).filter(Product.is_archived == False).all()  # noqa: E712
    if not products:
        return []

    rows = []
    for p in products:
        series = _get_daily_outbound_series(db, product_id=p.id, lookback_days=lookback_days)
        total_units = float(series.sum())
        revenue = total_units * p.selling_price
        mean_d = float(series.mean())
        std_d = float(series.std())
        cv = (std_d / mean_d) if mean_d > 0.01 else 9.99

        if cv < 0.5:
            xyz = "X"
        elif cv < 1.0:
            xyz = "Y"
        else:
            xyz = "Z"

        rows.append(
            {
                "product_id": p.id,
                "sku": p.sku,
                "product_name": p.name,
                "category": p.category,
                "units_sold_90d": int(round(total_units)),
                "revenue_90d": round(revenue, 2),
                "cv": round(cv, 2) if cv < 9.9 else None,
                "xyz": xyz,
            }
        )

    rows.sort(key=lambda r: r["revenue_90d"], reverse=True)
    total_rev = sum(r["revenue_90d"] for r in rows) or 1.0

    strategies = {
        "AX": "High revenue, steady demand — automate frequent replenishment with tight safety stock.",
        "AY": "High revenue, moderate swings — monitor weekly forecasts closely.",
        "AZ": "High revenue, erratic demand — keep flexible supplier terms and higher safety buffer.",
        "BX": "Mid revenue, steady demand — standard automated reorder point.",
        "BY": "Mid revenue, variable demand — review monthly forecast.",
        "BZ": "Mid revenue, erratic demand — order conservatively or on-demand.",
        "CX": "Low revenue, steady demand — bulk-order periodically to save admin time.",
        "CY": "Low revenue, variable demand — minimal buffer stock.",
        "CZ": "Low revenue, erratic demand — consider order-to-stock or SKU rationalization.",
    }

    cum_rev = 0.0
    for r in rows:
        cum_rev += r["revenue_90d"]
        share = (r["revenue_90d"] / total_rev) * 100.0
        cum_pct = (cum_rev / total_rev) * 100.0
        if cum_pct <= 70.0:
            abc = "A"
        elif cum_pct <= 90.0:
            abc = "B"
        else:
            abc = "C"
        r["revenue_share_pct"] = round(share, 1)
        r["abc"] = abc
        r["segment"] = f"{abc}{r['xyz']}"
        r["strategy"] = strategies.get(r["segment"], "Monitor inventory levels.")

    return rows


# --- 100% Offline Natural-Language Query Engine (TF-IDF + Cosine Similarity) ---
_INTENT_CORPUS = [
    ("stockout_risk", "which products will run out soon low stock stockout risk critical shortage empty"),
    ("reorder_needed", "what should i reorder purchase order buy restock supplier recommendations"),
    ("anomalies", "show anomalies unusual spikes shrinkage theft suspicious movements alerts"),
    ("top_revenue", "top selling products highest revenue best sellers class A pareto"),
    ("slow_movers", "slow moving items dead stock low demand class C overstock"),
    ("warehouse_summary", "warehouse capacity utilization stock value by location hubs"),
]


def answer_offline_query(db: Session, query_text: str) -> Dict[str, Any]:
    q = (query_text or "").strip()
    if not q:
        return {
            "intent": "help",
            "confidence": 1.0,
            "summary": "Ask me about stockout risks, reorder suggestions, anomalies, top sellers, slow movers, or warehouse utilization.",
            "items": [],
        }

    # Check if user asked about a specific product
    products = db.query(Product).filter(Product.is_archived == False).all()  # noqa: E712
    corpus_labels = [intent for intent, _ in _INTENT_CORPUS]
    corpus_texts = [text for _, text in _INTENT_CORPUS]

    for p in products:
        corpus_labels.append(f"product:{p.id}")
        corpus_texts.append(f"{p.sku} {p.name} {p.category} product stock forecast")

    vectorizer = TfidfVectorizer(ngram_range=(1, 2), stop_words="english")
    tfidf = vectorizer.fit_transform(corpus_texts + [q])
    sims = cosine_similarity(tfidf[-1], tfidf[:-1]).flatten()
    best_idx = int(np.argmax(sims))
    best_score = float(sims[best_idx])
    best_label = corpus_labels[best_idx]

    if best_score < 0.08:
        return {
            "intent": "unknown",
            "confidence": round(best_score, 2),
            "summary": (
                "I couldn't match that offline query directly. Try asking: "
                "'Which items will run out soon?', 'What should I reorder?', "
                "'Show anomalies', 'Top revenue products', or mention a product name/SKU."
            ),
            "items": [],
        }

    if best_label.startswith("product:"):
        pid = int(best_label.split(":")[1])
        recs = compute_reorder_recommendations(db)
        match = next((r for r in recs if r["product_id"] == pid), None)
        if match:
            return {
                "intent": "product_lookup",
                "confidence": round(best_score, 2),
                "summary": (
                    f"{match['product_name']} ({match['sku']}): {match['current_stock']} units in stock, "
                    f"avg demand {match['avg_daily_demand']}/day (~{match['predicted_30d_demand']} over next 30d), "
                    f"~{match['days_until_stockout']} days until stockout ({match['risk_level']})."
                ),
                "items": [match],
            }

    if best_label in ("stockout_risk", "reorder_needed"):
        recs = compute_reorder_recommendations(db)
        at_risk = [r for r in recs if r["risk_level"] in ("CRITICAL", "WARNING")]
        total_po = round(sum(r["estimated_po_cost"] for r in at_risk), 2)
        return {
            "intent": best_label,
            "confidence": round(best_score, 2),
            "summary": (
                f"Found {len(at_risk)} product(s) at stockout risk "
                f"({sum(1 for r in at_risk if r['risk_level'] == 'CRITICAL')} critical). "
                f"Recommended restock spend: ${total_po:,.2f}."
            ),
            "items": at_risk[:6],
        }

    if best_label == "anomalies":
        anoms = detect_anomalies(db)
        high_cnt = sum(1 for a in anoms if a["severity"] == "HIGH")
        return {
            "intent": "anomalies",
            "confidence": round(best_score, 2),
            "summary": f"IsolationForest detected {len(anoms)} anomalous stock movements ({high_cnt} high severity) in the last 90 days.",
            "items": anoms[:6],
        }

    if best_label == "top_revenue":
        abc = compute_abc_xyz_classification(db)
        top = abc[:5]
        return {
            "intent": "top_revenue",
            "confidence": round(best_score, 2),
            "summary": f"Top {len(top)} revenue-generating products over the last 90 days (Class A drivers).",
            "items": top,
        }

    if best_label == "slow_movers":
        abc = compute_abc_xyz_classification(db)
        slow = sorted(abc, key=lambda r: r["units_sold_90d"])[:5]
        return {
            "intent": "slow_movers",
            "confidence": round(best_score, 2),
            "summary": f"Showing {len(slow)} slowest-moving SKUs over the last 90 days.",
            "items": slow,
        }

    if best_label == "warehouse_summary":
        warehouses = db.query(Warehouse).filter(Warehouse.is_archived == False).all()  # noqa: E712
        items = []
        for wh in warehouses:
            levels = db.query(InventoryLevel).filter(InventoryLevel.warehouse_id == wh.id).all()
            units = sum(l.quantity_on_hand for l in levels)
            val = round(sum(l.quantity_on_hand * (l.product.unit_cost if l.product else 0) for l in levels), 2)
            util = round((units / max(wh.capacity, 1)) * 100.0, 1)
            items.append(
                {
                    "warehouse": wh.name,
                    "code": wh.code,
                    "units": units,
                    "capacity": wh.capacity,
                    "utilization_pct": util,
                    "inventory_value": val,
                }
            )
        return {
            "intent": "warehouse_summary",
            "confidence": round(best_score, 2),
            "summary": f"Active inventory across {len(items)} warehouses.",
            "items": items,
        }

    return {"intent": "unknown", "confidence": 0.0, "summary": "No results found.", "items": []}


# ==============================================================================
# SMARTER OFFLINE AI: REBALANCING, DEAD STOCK, WHAT-IF SIMULATOR, SUPPLIER SCORECARD
# ==============================================================================

def compute_warehouse_rebalancing(db: Session) -> Dict[str, Any]:
    """Detect SKUs where one warehouse is low/critical while another has surplus stock,
    recommending 1-click Inter-Warehouse Transfers before creating new supplier POs."""
    products = db.query(Product).filter(Product.is_archived == False).all()  # noqa: E712
    warehouses = {w.id: w for w in db.query(Warehouse).filter(Warehouse.is_archived == False).all()}  # noqa: E712
    if len(warehouses) < 2:
        return {"recommendations": [], "total_cash_saved": 0.0, "total_units_rebalanceable": 0}

    cutoff = _utcnow() - timedelta(days=30)
    recs: List[Dict[str, Any]] = []

    for p in products:
        levels = [l for l in p.inventory_levels if l.warehouse_id in warehouses]
        if len(levels) < 2:
            continue

        # Compute 30d outbound demand per warehouse for this product
        wh_out: Dict[int, float] = {l.warehouse_id: 0.0 for l in levels}
        moves = (
            db.query(StockMovement)
            .filter(
                StockMovement.product_id == p.id,
                StockMovement.movement_type == "OUT",
                StockMovement.created_at >= cutoff,
            )
            .all()
        )
        for m in moves:
            if m.warehouse_id in wh_out:
                wh_out[m.warehouse_id] += abs(m.quantity)

        n_wh = len(levels)
        per_wh_safety = max(5, int(math.ceil(p.safety_stock / n_wh)))
        per_wh_rop = max(per_wh_safety + 4, int(math.ceil(p.reorder_point / n_wh)))

        deficits = []
        surpluses = []
        for lvl in levels:
            avail = max(0, lvl.quantity_on_hand - lvl.reserved_qty)
            daily_d = wh_out[lvl.warehouse_id] / 30.0
            local_min = max(per_wh_safety, int(math.ceil(daily_d * 7)))
            local_target = max(per_wh_rop + 6, int(math.ceil(daily_d * 18)))

            if avail <= local_min:
                need = max(5, local_target - avail)
                deficits.append((lvl, avail, local_min, need, daily_d))
            elif avail > local_target + 6:
                excess = avail - local_target
                surpluses.append([lvl, avail, local_target, excess, daily_d])

        if not deficits or not surpluses:
            continue

        # Pair highest-need deficit warehouse with largest-surplus donor warehouse
        deficits.sort(key=lambda x: x[1])
        surpluses.sort(key=lambda x: x[3], reverse=True)

        for dst_lvl, dst_avail, dst_min, need, _ in deficits:
            for src in surpluses:
                src_lvl, src_avail, src_target, excess, _ = src
                if excess < 5 or src_lvl.warehouse_id == dst_lvl.warehouse_id:
                    continue
                qty = min(need, excess)
                if qty < 5:
                    continue
                src[3] -= qty
                src_wh = warehouses[src_lvl.warehouse_id]
                dst_wh = warehouses[dst_lvl.warehouse_id]
                cash_saved = round(qty * p.unit_cost, 2)
                urgency = "CRITICAL" if dst_avail <= max(2, dst_min // 2) else "WARNING"
                recs.append(
                    {
                        "product_id": p.id,
                        "sku": p.sku,
                        "product_name": p.name,
                        "category": p.category,
                        "unit_cost": p.unit_cost,
                        "source_warehouse_id": src_wh.id,
                        "source_warehouse_code": src_wh.code,
                        "source_warehouse_name": src_wh.name,
                        "source_stock": src_avail,
                        "destination_warehouse_id": dst_wh.id,
                        "destination_warehouse_code": dst_wh.code,
                        "destination_warehouse_name": dst_wh.name,
                        "destination_stock": dst_avail,
                        "recommended_transfer_qty": int(qty),
                        "cash_saved": cash_saved,
                        "urgency": urgency,
                        "reason": (
                            f"{dst_wh.code} is low ({dst_avail}u) while {src_wh.code} holds surplus "
                            f"({src_avail}u vs {src_target}u target). Transfer {qty}u to avoid a ${cash_saved:,.2f} PO."
                        ),
                    }
                )
                break

    recs.sort(key=lambda r: (0 if r["urgency"] == "CRITICAL" else 1, -r["cash_saved"]))
    return {
        "recommendations": recs,
        "total_cash_saved": round(sum(r["cash_saved"] for r in recs), 2),
        "total_units_rebalanceable": sum(r["recommended_transfer_qty"] for r in recs),
    }


def compute_dead_stock_analysis(db: Session, inactive_days: int = 60) -> Dict[str, Any]:
    """Flag active SKUs with zero outbound sales over 30/60/90 days, calculate trapped
    capital, and recommend clearance discounts or bundle strategies."""
    now = _utcnow()
    cutoff = now - timedelta(days=inactive_days)
    products = db.query(Product).filter(Product.is_archived == False).all()  # noqa: E712

    flagged: List[Dict[str, Any]] = []
    total_trapped_cost = 0.0
    total_trapped_retail = 0.0
    total_trapped_units = 0

    for p in products:
        total_stock = sum(l.quantity_on_hand for l in p.inventory_levels)
        if total_stock <= 0:
            continue

        last_out = (
            db.query(StockMovement)
            .filter(StockMovement.product_id == p.id, StockMovement.movement_type == "OUT")
            .order_by(StockMovement.created_at.desc())
            .first()
        )

        if last_out is not None and last_out.created_at >= cutoff:
            continue

        if last_out is not None:
            days_idle = max(inactive_days, (now - last_out.created_at).days)
            last_sale_date = last_out.created_at.strftime("%Y-%m-%d")
        else:
            days_idle = max(inactive_days, (now - (p.created_at or now)).days)
            last_sale_date = None

        trapped_cost = round(total_stock * p.unit_cost, 2)
        trapped_retail = round(total_stock * p.selling_price, 2)
        total_trapped_cost += trapped_cost
        total_trapped_retail += trapped_retail
        total_trapped_units += total_stock

        if days_idle >= 90 or last_sale_date is None:
            tier = "SEVERE"
            discount_pct = 45
            strategy = "Aggressive clearance (45% off), bundle with Class-A bestsellers, or liquidate lot to free warehouse bins."
        elif days_idle >= 60:
            tier = "HIGH"
            discount_pct = 30
            strategy = "Run targeted 30% promo or BOGO bundle with fast-moving category items."
        else:
            tier = "MODERATE"
            discount_pct = 15
            strategy = "Apply 15% promotional discount, feature in email/catalog, and pause auto-reordering."

        clearance_price = round(max(p.unit_cost * 0.85, p.selling_price * (1.0 - discount_pct / 100.0)), 2)
        est_recovery = round(total_stock * clearance_price, 2)

        flagged.append(
            {
                "product_id": p.id,
                "sku": p.sku,
                "product_name": p.name,
                "category": p.category,
                "total_stock": total_stock,
                "unit_cost": p.unit_cost,
                "selling_price": p.selling_price,
                "trapped_capital": trapped_cost,
                "trapped_retail_value": trapped_retail,
                "days_since_last_sale": days_idle,
                "last_sale_date": last_sale_date,
                "tier": tier,
                "recommended_discount_pct": discount_pct,
                "clearance_price": clearance_price,
                "estimated_recovery": est_recovery,
                "strategy": strategy,
            }
        )

    flagged.sort(key=lambda x: -x["trapped_capital"])
    return {
        "inactive_days_threshold": inactive_days,
        "summary": {
            "flagged_skus": len(flagged),
            "total_trapped_units": total_trapped_units,
            "total_trapped_capital": round(total_trapped_cost, 2),
            "total_trapped_retail": round(total_trapped_retail, 2),
            "estimated_clearance_recovery": round(sum(f["estimated_recovery"] for f in flagged), 2),
        },
        "items": flagged,
    }


def simulate_what_if_scenario(
    db: Session,
    demand_change_pct: float = 0.0,
    lead_time_multiplier: float = 1.0,
    service_level_z: float = 1.65,
) -> Dict[str, Any]:
    """Run live sensitivity simulation for demand surges and supplier lead-time shocks."""
    base_recs = compute_reorder_recommendations(db)
    demand_mult = max(0.1, 1.0 + (demand_change_pct / 100.0))
    lt_mult = max(0.25, lead_time_multiplier)

    products_by_id = {
        p.id: p for p in db.query(Product).filter(Product.is_archived == False).all()  # noqa: E712
    }

    base_critical = sum(1 for r in base_recs if r["risk_level"] == "CRITICAL")
    base_warning = sum(1 for r in base_recs if r["risk_level"] == "WARNING")
    base_working_capital = round(sum(r["estimated_po_cost"] for r in base_recs), 2)

    sim_items: List[Dict[str, Any]] = []
    sim_critical = 0
    sim_warning = 0
    sim_working_capital = 0.0

    for r in base_recs:
        prod = products_by_id.get(r["product_id"])
        unit_cost = prod.unit_cost if prod else 0.0
        safety_floor = prod.safety_stock if prod else 10
        rop_floor = prod.reorder_point if prod else 25

        sim_avg_daily = round(r["avg_daily_demand"] * demand_mult, 2)
        sim_lead_time = max(1, int(round(r["lead_time_days"] * lt_mult)))
        # Approximate std scaling proportionally with demand multiplier
        base_safety = max(1, r["dynamic_safety_stock"])
        sim_safety = int(
            math.ceil(
                base_safety * demand_mult * math.sqrt(lt_mult) * (service_level_z / 1.65)
            )
        )
        sim_rop = int(math.ceil(sim_avg_daily * sim_lead_time + sim_safety))
        avail = r["current_stock"]

        if sim_avg_daily > 0.05:
            sim_days_left = round(avail / sim_avg_daily, 1)
        else:
            sim_days_left = 999.0

        target_stock = int(math.ceil(sim_avg_daily * (sim_lead_time + 21) + sim_safety))
        raw_qty = max(0, target_stock - avail)
        sim_order_qty = int(math.ceil(raw_qty / 5.0) * 5) if raw_qty > 0 else 0

        if sim_days_left <= sim_lead_time or avail <= safety_floor:
            sim_risk = "CRITICAL"
            sim_critical += 1
        elif sim_days_left <= sim_lead_time + 7 or avail <= max(rop_floor, sim_rop):
            sim_risk = "WARNING"
            sim_warning += 1
        else:
            sim_risk = "HEALTHY"
            sim_order_qty = 0

        sim_po_cost = round(sim_order_qty * unit_cost, 2)
        sim_working_capital += sim_po_cost

        sim_items.append(
            {
                "product_id": r["product_id"],
                "sku": r["sku"],
                "product_name": r["product_name"],
                "current_stock": avail,
                "baseline_days_left": r["days_until_stockout"],
                "simulated_days_left": sim_days_left,
                "baseline_risk": r["risk_level"],
                "simulated_risk": sim_risk,
                "risk_worsened": (
                    (r["risk_level"] == "HEALTHY" and sim_risk in ("WARNING", "CRITICAL"))
                    or (r["risk_level"] == "WARNING" and sim_risk == "CRITICAL")
                ),
                "baseline_order_qty": r["recommended_order_qty"],
                "simulated_order_qty": sim_order_qty,
                "baseline_po_cost": r["estimated_po_cost"],
                "simulated_po_cost": sim_po_cost,
                "delta_capital": round(sim_po_cost - r["estimated_po_cost"], 2),
                "simulated_lead_time": sim_lead_time,
            }
        )

    risk_order = {"CRITICAL": 0, "WARNING": 1, "HEALTHY": 2}
    sim_items.sort(key=lambda x: (risk_order[x["simulated_risk"]], x["simulated_days_left"]))

    sim_working_capital = round(sim_working_capital, 2)
    return {
        "parameters": {
            "demand_change_pct": demand_change_pct,
            "lead_time_multiplier": lead_time_multiplier,
            "service_level_z": service_level_z,
        },
        "baseline": {
            "critical_skus": base_critical,
            "warning_skus": base_warning,
            "working_capital_required": base_working_capital,
        },
        "simulated": {
            "critical_skus": sim_critical,
            "warning_skus": sim_warning,
            "working_capital_required": sim_working_capital,
        },
        "deltas": {
            "critical_skus": sim_critical - base_critical,
            "warning_skus": sim_warning - base_warning,
            "working_capital_required": round(sim_working_capital - base_working_capital, 2),
            "newly_at_risk_skus": sum(1 for x in sim_items if x["risk_worsened"]),
        },
        "items": sim_items,
    }


def compute_supplier_scorecard(db: Session) -> List[Dict[str, Any]]:
    """Compare PO expected_date vs received_at to compute real on-time delivery rates
    and dynamically calibrate lead_time_days and reliability_score."""
    now = _utcnow()
    suppliers = (
        db.query(Supplier)
        .filter(Supplier.is_archived == False)  # noqa: E712
        .order_by(Supplier.name.asc())
        .all()
    )

    scorecards: List[Dict[str, Any]] = []
    for s in suppliers:
        pos = db.query(PurchaseOrder).filter(PurchaseOrder.supplier_id == s.id).all()
        received = [po for po in pos if po.status == "RECEIVED" and po.received_at is not None]
        open_overdue = [
            po
            for po in pos
            if po.status == "ORDERED" and po.expected_date is not None and po.expected_date < now
        ]

        on_time_count = 0
        delay_days_list: List[float] = []
        actual_lead_days_list: List[float] = []
        total_spend = 0.0

        for po in pos:
            if po.status != "CANCELLED":
                total_spend += sum(it.quantity * it.unit_cost for it in po.items)

        for po in received:
            assert po.received_at is not None
            if po.created_at is not None:
                actual_lt = max(1.0, (po.received_at - po.created_at).total_seconds() / 86400.0)
                actual_lead_days_list.append(actual_lt)
            if po.expected_date is not None:
                # 12-hour grace window for same-day delivery
                delay = (po.received_at - po.expected_date).total_seconds() / 86400.0
                delay_days_list.append(delay)
                if delay <= 0.5:
                    on_time_count += 1
            else:
                on_time_count += 1

        evaluated_count = len(received) + len(open_overdue)
        if evaluated_count > 0:
            on_time_rate = round((on_time_count / evaluated_count) * 100.0, 1)
            observed_reliability = round(max(0.50, min(0.99, on_time_count / evaluated_count)), 2)
        else:
            on_time_rate = None
            observed_reliability = round(s.reliability_score, 2)

        avg_actual_lt = (
            round(sum(actual_lead_days_list) / len(actual_lead_days_list), 1)
            if actual_lead_days_list
            else None
        )
        avg_delay_days = (
            round(sum(delay_days_list) / len(delay_days_list), 1)
            if delay_days_list
            else 0.0
        )

        # Blend observed performance with prior (Bayesian smoothing so 1 PO doesn't overreact)
        if avg_actual_lt is not None:
            weight = min(0.8, len(actual_lead_days_list) / (len(actual_lead_days_list) + 2.0))
            recommended_lt = max(1, int(round(weight * avg_actual_lt + (1.0 - weight) * s.lead_time_days)))
        else:
            recommended_lt = s.lead_time_days

        if on_time_rate is not None:
            weight = min(0.8, evaluated_count / (evaluated_count + 2.0))
            recommended_rel = round(
                max(0.50, min(0.99, weight * observed_reliability + (1.0 - weight) * s.reliability_score)),
                2,
            )
        else:
            recommended_rel = round(s.reliability_score, 2)

        needs_calibration = (
            evaluated_count > 0
            and (recommended_lt != s.lead_time_days or abs(recommended_rel - s.reliability_score) >= 0.02)
        )

        if on_time_rate is None:
            grade = "NEW"
        elif on_time_rate >= 92:
            grade = "A"
        elif on_time_rate >= 80:
            grade = "B"
        elif on_time_rate >= 65:
            grade = "C"
        else:
            grade = "D"

        scorecards.append(
            {
                "supplier_id": s.id,
                "supplier_name": s.name,
                "email": s.email,
                "total_pos": len(pos),
                "received_pos": len(received),
                "overdue_open_pos": len(open_overdue),
                "total_spend": round(total_spend, 2),
                "configured_lead_time": s.lead_time_days,
                "avg_actual_lead_time": avg_actual_lt,
                "recommended_lead_time": recommended_lt,
                "avg_delay_days": avg_delay_days,
                "configured_reliability": round(s.reliability_score, 2),
                "on_time_rate_pct": on_time_rate,
                "recommended_reliability": recommended_rel,
                "needs_calibration": needs_calibration,
                "grade": grade,
            }
        )

    return scorecards
