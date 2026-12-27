"""Smarter Business Insights (Money View) engine.

1. Profit & Margin Dashboard (by product, category, and customer)
2. Automated Daily / Weekly Executive Summary Digest
3. Supplier Price History Tracker & Price-Hike Detector
"""

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List

from sqlalchemy.orm import Session

from models import (
    InventoryBatch,
    Product,
    PurchaseOrder,
    SalesOrder,
    StockMovement,
)
from ml_engine import compute_reorder_recommendations, detect_anomalies


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def compute_profitability(db: Session, lookback_days: int = 90) -> Dict[str, Any]:
    cutoff = _utcnow() - timedelta(days=lookback_days)
    out_moves = (
        db.query(StockMovement)
        .filter(StockMovement.movement_type == "OUT", StockMovement.created_at >= cutoff)
        .all()
    )

    prod_map: Dict[int, Dict[str, Any]] = {}
    cat_map: Dict[str, Dict[str, Any]] = {}
    total_rev = 0.0
    total_cost = 0.0
    total_units = 0

    for m in out_moves:
        p = m.product
        if not p:
            continue
        qty = abs(m.quantity)
        unit_rev = m.unit_price if m.unit_price and m.unit_price > 0 else p.selling_price
        rev = qty * unit_rev
        cost = qty * p.unit_cost
        profit = rev - cost

        total_rev += rev
        total_cost += cost
        total_units += qty

        pe = prod_map.setdefault(
            p.id,
            {
                "product_id": p.id,
                "sku": p.sku,
                "product_name": p.name,
                "category": p.category,
                "units_sold": 0,
                "revenue": 0.0,
                "cost": 0.0,
                "net_profit": 0.0,
            },
        )
        pe["units_sold"] += qty
        pe["revenue"] += rev
        pe["cost"] += cost
        pe["net_profit"] += profit

        ce = cat_map.setdefault(
            p.category,
            {"category": p.category, "units_sold": 0, "revenue": 0.0, "cost": 0.0, "net_profit": 0.0},
        )
        ce["units_sold"] += qty
        ce["revenue"] += rev
        ce["cost"] += cost
        ce["net_profit"] += profit

    products_out = []
    for entry in prod_map.values():
        rev = round(entry["revenue"], 2)
        cost = round(entry["cost"], 2)
        profit = round(entry["net_profit"], 2)
        margin = round((profit / rev) * 100.0, 1) if rev > 0 else 0.0
        products_out.append({**entry, "revenue": rev, "cost": cost, "net_profit": profit, "margin_pct": margin})
    products_out.sort(key=lambda x: x["net_profit"], reverse=True)

    categories_out = []
    for entry in cat_map.values():
        rev = round(entry["revenue"], 2)
        cost = round(entry["cost"], 2)
        profit = round(entry["net_profit"], 2)
        margin = round((profit / rev) * 100.0, 1) if rev > 0 else 0.0
        categories_out.append({**entry, "revenue": rev, "cost": cost, "net_profit": profit, "margin_pct": margin})
    categories_out.sort(key=lambda x: x["net_profit"], reverse=True)

    # Customer profitability from non-cancelled Sales Orders
    sales_orders = (
        db.query(SalesOrder)
        .filter(SalesOrder.status != "CANCELLED", SalesOrder.created_at >= cutoff)
        .all()
    )
    cust_map: Dict[int, Dict[str, Any]] = {}
    for so in sales_orders:
        if not so.customer:
            continue
        ce = cust_map.setdefault(
            so.customer_id,
            {
                "customer_id": so.customer_id,
                "customer_name": so.customer.name,
                "email": so.customer.email,
                "order_count": 0,
                "units_bought": 0,
                "revenue": 0.0,
                "cost": 0.0,
                "net_profit": 0.0,
            },
        )
        ce["order_count"] += 1
        for it in so.items:
            u_cost = it.product.unit_cost if it.product else 0.0
            rev = it.quantity * it.unit_price
            cost = it.quantity * u_cost
            ce["units_bought"] += it.quantity
            ce["revenue"] += rev
            ce["cost"] += cost
            ce["net_profit"] += rev - cost

    customers_out = []
    for entry in cust_map.values():
        rev = round(entry["revenue"], 2)
        cost = round(entry["cost"], 2)
        profit = round(entry["net_profit"], 2)
        margin = round((profit / rev) * 100.0, 1) if rev > 0 else 0.0
        customers_out.append({**entry, "revenue": rev, "cost": cost, "net_profit": profit, "margin_pct": margin})
    customers_out.sort(key=lambda x: x["net_profit"], reverse=True)

    total_profit = round(total_rev - total_cost, 2)
    overall_margin = round((total_profit / total_rev) * 100.0, 1) if total_rev > 0 else 0.0

    return {
        "lookback_days": lookback_days,
        "summary": {
            "total_units_sold": total_units,
            "total_revenue": round(total_rev, 2),
            "total_cost": round(total_cost, 2),
            "total_net_profit": total_profit,
            "overall_margin_pct": overall_margin,
        },
        "by_product": products_out,
        "by_category": categories_out,
        "by_customer": customers_out,
    }


def compute_executive_summary(db: Session, period: str = "daily") -> Dict[str, Any]:
    now = _utcnow()
    is_weekly = period.lower().strip() == "weekly"
    days = 7 if is_weekly else 1
    cutoff = now - timedelta(days=days)

    out_moves = (
        db.query(StockMovement)
        .filter(StockMovement.movement_type == "OUT", StockMovement.created_at >= cutoff)
        .all()
    )
    all_moves_count = db.query(StockMovement).filter(StockMovement.created_at >= cutoff).count()

    mover_map: Dict[int, Dict[str, Any]] = {}
    sales_rev = 0.0
    sales_cost = 0.0
    units_sold = 0

    for m in out_moves:
        p = m.product
        if not p:
            continue
        qty = abs(m.quantity)
        unit_rev = m.unit_price if m.unit_price and m.unit_price > 0 else p.selling_price
        rev = qty * unit_rev
        cost = qty * p.unit_cost
        sales_rev += rev
        sales_cost += cost
        units_sold += qty

        me = mover_map.setdefault(
            p.id,
            {"sku": p.sku, "product_name": p.name, "category": p.category, "units_sold": 0, "revenue": 0.0, "net_profit": 0.0},
        )
        me["units_sold"] += qty
        me["revenue"] += rev
        me["net_profit"] += rev - cost

    top_movers = sorted(
        [
            {**v, "revenue": round(v["revenue"], 2), "net_profit": round(v["net_profit"], 2)}
            for v in mover_map.values()
        ],
        key=lambda x: (x["units_sold"], x["revenue"]),
        reverse=True,
    )[:5]

    recs = compute_reorder_recommendations(db)
    low_stock = [
        {
            "sku": r["sku"],
            "product_name": r["product_name"],
            "current_stock": r["current_stock"],
            "days_until_stockout": r["days_until_stockout"],
            "risk_level": r["risk_level"],
            "recommended_order_qty": r["recommended_order_qty"],
        }
        for r in recs
        if r["risk_level"] in ("CRITICAL", "WARNING")
    ][:8]

    pending_pos = (
        db.query(PurchaseOrder)
        .filter(PurchaseOrder.status.in_(["DRAFT", "ORDERED"]))
        .order_by(PurchaseOrder.expected_date.asc())
        .all()
    )
    deliveries = []
    for po in pending_pos:
        total_cost = round(sum(it.quantity * it.unit_cost for it in po.items), 2)
        overdue = bool(po.status == "ORDERED" and po.expected_date and po.expected_date < now)
        deliveries.append(
            {
                "po_number": po.po_number,
                "supplier_name": po.supplier.name if po.supplier else "",
                "warehouse_name": po.warehouse.name if po.warehouse else "",
                "status": po.status,
                "expected_date": po.expected_date.strftime("%Y-%m-%d") if po.expected_date else "TBD",
                "overdue": overdue,
                "total_cost": total_cost,
                "item_count": len(po.items),
            }
        )

    anoms = detect_anomalies(db, lookback_days=30)
    exp_cutoff = now + timedelta(days=30)
    expiring_lots = (
        db.query(InventoryBatch)
        .filter(InventoryBatch.quantity > 0, InventoryBatch.expiry_date != None, InventoryBatch.expiry_date <= exp_cutoff)  # noqa: E711
        .count()
    )

    net_profit = round(sales_rev - sales_cost, 2)
    margin_pct = round((net_profit / sales_rev) * 100.0, 1) if sales_rev > 0 else 0.0

    return {
        "period": "weekly" if is_weekly else "daily",
        "period_label": "Last 7 Days Executive Digest" if is_weekly else "Last 24 Hours Executive Digest",
        "generated_at": now.isoformat(),
        "kpis": {
            "units_sold": units_sold,
            "revenue": round(sales_rev, 2),
            "net_profit": net_profit,
            "margin_pct": margin_pct,
            "total_movements": all_moves_count,
            "critical_stockouts": sum(1 for r in recs if r["risk_level"] == "CRITICAL"),
            "pending_deliveries": len(deliveries),
            "high_anomalies_30d": sum(1 for a in anoms if a["severity"] == "HIGH"),
            "expiring_lots_30d": expiring_lots,
        },
        "top_movers": top_movers,
        "low_stock_warnings": low_stock,
        "pending_deliveries": deliveries,
    }


def compute_supplier_price_history(db: Session) -> Dict[str, Any]:
    """Track unit costs charged by each supplier across past POs and highlight price hikes."""
    pos = (
        db.query(PurchaseOrder)
        .filter(PurchaseOrder.status != "CANCELLED")
        .order_by(PurchaseOrder.created_at.asc())
        .all()
    )

    # Group by (supplier_id, product_id)
    grouped: Dict[tuple, Dict[str, Any]] = {}
    for po in pos:
        if not po.supplier:
            continue
        for it in po.items:
            if not it.product:
                continue
            key = (po.supplier_id, it.product_id)
            rec = grouped.setdefault(
                key,
                {
                    "supplier_id": po.supplier_id,
                    "supplier_name": po.supplier.name,
                    "product_id": it.product_id,
                    "sku": it.product.sku,
                    "product_name": it.product.name,
                    "current_catalog_cost": it.product.unit_cost,
                    "history": [],
                },
            )
            rec["history"].append(
                {
                    "date": po.created_at.strftime("%Y-%m-%d") if po.created_at else "",
                    "po_number": po.po_number,
                    "unit_cost": round(float(it.unit_cost), 2),
                    "quantity": it.quantity,
                }
            )

    rows: List[Dict[str, Any]] = []
    hikes_count = 0
    drops_count = 0

    for rec in grouped.values():
        hist = rec["history"]
        first_price = hist[0]["unit_cost"]
        latest_price = hist[-1]["unit_cost"]
        prev_price = hist[-2]["unit_cost"] if len(hist) >= 2 else first_price
        change_amt = round(latest_price - prev_price, 2)
        change_pct = round((change_amt / prev_price) * 100.0, 1) if prev_price > 0 else 0.0

        if len(hist) >= 2 and change_amt > 0.005:
            status = "INCREASED"
            hikes_count += 1
        elif len(hist) >= 2 and change_amt < -0.005:
            status = "DECREASED"
            drops_count += 1
        else:
            status = "STABLE"

        rows.append(
            {
                "supplier_id": rec["supplier_id"],
                "supplier_name": rec["supplier_name"],
                "product_id": rec["product_id"],
                "sku": rec["sku"],
                "product_name": rec["product_name"],
                "po_count": len(hist),
                "first_price": first_price,
                "previous_price": prev_price,
                "latest_price": latest_price,
                "change_amount": change_amt,
                "change_pct": change_pct,
                "status": status,
                "history": hist[-6:],
            }
        )

    # Sort price hikes to the top so sneaky increases jump right out
    order = {"INCREASED": 0, "DECREASED": 1, "STABLE": 2}
    rows.sort(key=lambda r: (order[r["status"]], -r["change_pct"], -r["po_count"]))

    return {
        "summary": {
            "tracked_pairs": len(rows),
            "price_hikes_detected": hikes_count,
            "price_drops_detected": drops_count,
        },
        "items": rows,
    }
