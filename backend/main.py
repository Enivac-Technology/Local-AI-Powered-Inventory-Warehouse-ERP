import os
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import List, Optional

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from database import Base, engine, get_db
from models import (
    Warehouse,
    Supplier,
    Product,
    InventoryLevel,
    StockMovement,
    PurchaseOrder,
    PurchaseOrderItem,
)
from schemas import (
    WarehouseCreate,
    WarehouseOut,
    SupplierCreate,
    SupplierOut,
    ProductCreate,
    ProductUpdate,
    ProductOut,
    WarehouseStockOut,
    StockMovementCreate,
    StockMovementOut,
    PurchaseOrderCreate,
    PurchaseOrderItemCreate,
    PurchaseOrderOut,
    PurchaseOrderItemOut,
    PurchaseOrderStatusUpdate,
    QueryRequest,
)
from ml_engine import (
    forecast_product_demand,
    aggregate_demand_forecast,
    compute_reorder_recommendations,
    detect_anomalies,
    compute_abc_xyz_classification,
    answer_offline_query,
)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title="Enivac ERP — Local AI Inventory & Warehouse",
    description="100% Local ML-powered ERP (zero external APIs) built with FastAPI + scikit-learn.",
    version="1.0.0",
    lifespan=lifespan,
)

cors_origins = [
    o.strip()
    for o in os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
    if o.strip() and o.strip() != "*"
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


def _serialize_product(p: Product) -> ProductOut:
    stocks = []
    total_stock = 0
    for lvl in p.inventory_levels:
        total_stock += lvl.quantity_on_hand
        stocks.append(
            WarehouseStockOut(
                warehouse_id=lvl.warehouse_id,
                warehouse_name=lvl.warehouse.name if lvl.warehouse else "",
                warehouse_code=lvl.warehouse.code if lvl.warehouse else "",
                quantity_on_hand=lvl.quantity_on_hand,
                reserved_qty=lvl.reserved_qty,
                bin_location=lvl.bin_location or "A-01",
            )
        )

    if total_stock <= p.safety_stock:
        status = "CRITICAL"
    elif total_stock <= p.reorder_point:
        status = "WARNING"
    else:
        status = "HEALTHY"

    return ProductOut(
        id=p.id,
        sku=p.sku,
        name=p.name,
        category=p.category,
        description=p.description or "",
        unit_cost=p.unit_cost,
        selling_price=p.selling_price,
        reorder_point=p.reorder_point,
        safety_stock=p.safety_stock,
        supplier_id=p.supplier_id,
        supplier_name=p.supplier.name if p.supplier else None,
        lead_time_days=p.supplier.lead_time_days if p.supplier else 7,
        total_stock=total_stock,
        inventory_value=round(total_stock * p.unit_cost, 2),
        status=status,
        warehouse_stocks=stocks,
    )


def _serialize_po(po: PurchaseOrder) -> PurchaseOrderOut:
    items_out = []
    total_cost = 0.0
    for it in po.items:
        line_total = round(it.quantity * it.unit_cost, 2)
        total_cost += line_total
        items_out.append(
            PurchaseOrderItemOut(
                id=it.id,
                product_id=it.product_id,
                product_sku=it.product.sku if it.product else "",
                product_name=it.product.name if it.product else "",
                quantity=it.quantity,
                unit_cost=it.unit_cost,
                line_total=line_total,
            )
        )
    return PurchaseOrderOut(
        id=po.id,
        po_number=po.po_number,
        supplier_id=po.supplier_id,
        supplier_name=po.supplier.name if po.supplier else "",
        warehouse_id=po.warehouse_id,
        warehouse_name=po.warehouse.name if po.warehouse else "",
        status=po.status,
        expected_date=po.expected_date,
        notes=po.notes or "",
        created_at=po.created_at,
        received_at=po.received_at,
        total_cost=round(total_cost, 2),
        items=items_out,
    )


@app.get("/api/health")
def health_check():
    return {"status": "ok", "mode": "100% local ML (zero external APIs)"}


# ---------------- DASHBOARD SUMMARY ----------------
@app.get("/api/dashboard/overview")
def dashboard_overview(db: Session = Depends(get_db)):
    products = db.query(Product).all()
    warehouses = db.query(Warehouse).all()
    suppliers_count = db.query(Supplier).count()
    open_pos = db.query(PurchaseOrder).filter(PurchaseOrder.status.in_(["DRAFT", "ORDERED"])).count()
    seven_days_ago = _utcnow() - timedelta(days=7)
    recent_movements_7d = db.query(StockMovement).filter(StockMovement.created_at >= seven_days_ago).count()

    total_units = 0
    total_inventory_value = 0.0
    total_retail_value = 0.0
    cat_map = {}
    stock_health = {"healthy": 0, "warning": 0, "critical": 0}

    for p in products:
        qty = sum(l.quantity_on_hand for l in p.inventory_levels)
        inv_val = qty * p.unit_cost
        ret_val = qty * p.selling_price
        total_units += qty
        total_inventory_value += inv_val
        total_retail_value += ret_val

        if qty <= p.safety_stock:
            stock_health["critical"] += 1
        elif qty <= p.reorder_point:
            stock_health["warning"] += 1
        else:
            stock_health["healthy"] += 1

        entry = cat_map.setdefault(
            p.category,
            {"category": p.category, "sku_count": 0, "total_units": 0, "inventory_value": 0.0, "retail_value": 0.0},
        )
        entry["sku_count"] += 1
        entry["total_units"] += qty
        entry["inventory_value"] = round(entry["inventory_value"] + inv_val, 2)
        entry["retail_value"] = round(entry["retail_value"] + ret_val, 2)

    category_breakdown = sorted(cat_map.values(), key=lambda x: x["inventory_value"], reverse=True)

    warehouse_summary = []
    for wh in warehouses:
        wh_units = sum(l.quantity_on_hand for l in wh.inventory_levels)
        wh_val = sum(l.quantity_on_hand * (l.product.unit_cost if l.product else 0.0) for l in wh.inventory_levels)
        warehouse_summary.append(
            {
                "id": wh.id,
                "name": wh.name,
                "code": wh.code,
                "location": wh.location,
                "total_units": wh_units,
                "capacity": wh.capacity,
                "utilization_pct": round((wh_units / max(wh.capacity, 1)) * 100.0, 1),
                "total_value": round(wh_val, 2),
            }
        )

    potential_gross_margin = round(total_retail_value - total_inventory_value, 2)
    avg_margin_pct = round((potential_gross_margin / total_retail_value) * 100.0, 1) if total_retail_value > 0 else 0.0

    recs = compute_reorder_recommendations(db)
    critical_count = sum(1 for r in recs if r["risk_level"] == "CRITICAL")
    warning_count = sum(1 for r in recs if r["risk_level"] == "WARNING")
    anomalies = detect_anomalies(db)
    agg_forecast = aggregate_demand_forecast(db, horizon_days=14)

    return {
        "kpis": {
            "total_skus": len(products),
            "total_units": total_units,
            "total_inventory_value": round(total_inventory_value, 2),
            "total_retail_value": round(total_retail_value, 2),
            "potential_gross_margin": potential_gross_margin,
            "avg_margin_pct": avg_margin_pct,
            "warehouses_count": len(warehouses),
            "suppliers_count": suppliers_count,
            "open_purchase_orders": open_pos,
            "recent_movements_7d": recent_movements_7d,
            "critical_stockout_risks": critical_count,
            "warning_stockout_risks": warning_count,
            "predicted_14d_units": agg_forecast["summary"]["predicted_14d"],
            "predicted_30d_units": agg_forecast["summary"]["predicted_30d"],
            "anomalies_detected": len(anomalies),
            "high_severity_anomalies": sum(1 for a in anomalies if a["severity"] == "HIGH"),
        },
        "stock_health": stock_health,
        "category_breakdown": category_breakdown,
        "warehouse_summary": warehouse_summary,
        "aggregate_forecast": agg_forecast,
        "urgent_reorders": [r for r in recs if r["risk_level"] in ("CRITICAL", "WARNING")][:6],
        "recent_anomalies": anomalies[:5],
    }


# ---------------- WAREHOUSES ----------------
@app.get("/api/warehouses", response_model=List[WarehouseOut])
def list_warehouses(db: Session = Depends(get_db)):
    warehouses = db.query(Warehouse).all()
    out = []
    for wh in warehouses:
        units = sum(l.quantity_on_hand for l in wh.inventory_levels)
        value = sum(l.quantity_on_hand * (l.product.unit_cost if l.product else 0.0) for l in wh.inventory_levels)
        util = round((units / max(wh.capacity, 1)) * 100.0, 1)
        out.append(
            WarehouseOut(
                id=wh.id,
                name=wh.name,
                code=wh.code,
                location=wh.location,
                capacity=wh.capacity,
                total_units=units,
                total_value=round(value, 2),
                utilization_pct=util,
            )
        )
    return out


@app.post("/api/warehouses", response_model=WarehouseOut, status_code=201)
def create_warehouse(payload: WarehouseCreate, db: Session = Depends(get_db)):
    if db.query(Warehouse).filter(Warehouse.code == payload.code).first():
        raise HTTPException(status_code=400, detail="Warehouse code already exists")
    wh = Warehouse(**payload.model_dump())
    db.add(wh)
    db.commit()
    db.refresh(wh)
    return WarehouseOut(
        id=wh.id,
        name=wh.name,
        code=wh.code,
        location=wh.location,
        capacity=wh.capacity,
        total_units=0,
        total_value=0.0,
        utilization_pct=0.0,
    )


# ---------------- SUPPLIERS ----------------
@app.get("/api/suppliers", response_model=List[SupplierOut])
def list_suppliers(db: Session = Depends(get_db)):
    return db.query(Supplier).order_by(Supplier.name.asc()).all()


@app.post("/api/suppliers", response_model=SupplierOut, status_code=201)
def create_supplier(payload: SupplierCreate, db: Session = Depends(get_db)):
    sup = Supplier(**payload.model_dump())
    db.add(sup)
    db.commit()
    db.refresh(sup)
    return sup


# ---------------- PRODUCTS ----------------
@app.get("/api/products", response_model=List[ProductOut])
def list_products(
    search: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    q = db.query(Product)
    if category and category != "ALL":
        q = q.filter(Product.category == category)
    products = q.order_by(Product.sku.asc()).all()
    if search:
        s = search.lower()
        products = [
            p for p in products if s in p.sku.lower() or s in p.name.lower() or s in p.category.lower()
        ]
    return [_serialize_product(p) for p in products]


@app.post("/api/products", response_model=ProductOut, status_code=201)
def create_product(payload: ProductCreate, db: Session = Depends(get_db)):
    if db.query(Product).filter(Product.sku == payload.sku).first():
        raise HTTPException(status_code=400, detail="SKU already exists")

    data = payload.model_dump(exclude={"initial_stock", "initial_warehouse_id"})
    p = Product(**data)
    db.add(p)
    db.flush()

    wh_id = payload.initial_warehouse_id
    if not wh_id:
        first_wh = db.query(Warehouse).first()
        wh_id = first_wh.id if first_wh else None

    if wh_id is not None:
        db.add(
            InventoryLevel(
                product_id=p.id,
                warehouse_id=wh_id,
                quantity_on_hand=payload.initial_stock,
                bin_location="NEW-01",
            )
        )
        if payload.initial_stock > 0:
            db.add(
                StockMovement(
                    product_id=p.id,
                    warehouse_id=wh_id,
                    movement_type="IN",
                    quantity=payload.initial_stock,
                    unit_price=p.unit_cost,
                    reference="INIT-STOCK",
                    notes="Initial product stock",
                )
            )

    db.commit()
    db.refresh(p)
    return _serialize_product(p)


@app.patch("/api/products/{product_id}", response_model=ProductOut)
def update_product(product_id: int, payload: ProductUpdate, db: Session = Depends(get_db)):
    p = db.query(Product).filter(Product.id == product_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Product not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(p, k, v)
    db.commit()
    db.refresh(p)
    return _serialize_product(p)


# ---------------- STOCK MOVEMENTS ----------------
@app.get("/api/movements", response_model=List[StockMovementOut])
def list_movements(
    product_id: Optional[int] = None,
    warehouse_id: Optional[int] = None,
    limit: int = Query(default=60, le=300),
    db: Session = Depends(get_db),
):
    q = db.query(StockMovement)
    if product_id:
        q = q.filter(StockMovement.product_id == product_id)
    if warehouse_id:
        q = q.filter(StockMovement.warehouse_id == warehouse_id)
    rows = q.order_by(StockMovement.created_at.desc()).limit(limit).all()
    return [
        StockMovementOut(
            id=m.id,
            product_id=m.product_id,
            product_sku=m.product.sku if m.product else "",
            product_name=m.product.name if m.product else "",
            warehouse_id=m.warehouse_id,
            warehouse_name=m.warehouse.name if m.warehouse else "",
            movement_type=m.movement_type,
            quantity=m.quantity,
            unit_price=m.unit_price,
            reference=m.reference or "",
            notes=m.notes or "",
            created_at=m.created_at,
        )
        for m in rows
    ]


def _get_or_create_level(db: Session, product_id: int, warehouse_id: int) -> InventoryLevel:
    lvl = (
        db.query(InventoryLevel)
        .filter(InventoryLevel.product_id == product_id, InventoryLevel.warehouse_id == warehouse_id)
        .first()
    )
    if not lvl:
        lvl = InventoryLevel(product_id=product_id, warehouse_id=warehouse_id, quantity_on_hand=0)
        db.add(lvl)
        db.flush()
    return lvl


@app.post("/api/movements", response_model=StockMovementOut, status_code=201)
def create_movement(payload: StockMovementCreate, db: Session = Depends(get_db)):
    product = db.query(Product).filter(Product.id == payload.product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    warehouse = db.query(Warehouse).filter(Warehouse.id == payload.warehouse_id).first()
    if not warehouse:
        raise HTTPException(status_code=404, detail="Warehouse not found")

    mtype = payload.movement_type.upper()
    if mtype not in ("IN", "OUT", "TRANSFER", "ADJUSTMENT"):
        raise HTTPException(status_code=400, detail="Invalid movement_type")

    src_level = _get_or_create_level(db, product.id, warehouse.id)
    unit_price = payload.unit_price if payload.unit_price is not None else (
        product.selling_price if mtype == "OUT" else product.unit_cost
    )

    if mtype == "IN":
        delta = abs(payload.quantity)
        src_level.quantity_on_hand += delta
        mv = StockMovement(
            product_id=product.id,
            warehouse_id=warehouse.id,
            movement_type="IN",
            quantity=delta,
            unit_price=unit_price,
            reference=payload.reference or f"RCV-{_utcnow().strftime('%Y%m%d%H%M')}",
            notes=payload.notes,
        )
        db.add(mv)

    elif mtype == "OUT":
        delta = -abs(payload.quantity)
        if src_level.quantity_on_hand + delta < 0:
            raise HTTPException(status_code=400, detail=f"Insufficient stock in {warehouse.name} ({src_level.quantity_on_hand} available)")
        src_level.quantity_on_hand += delta
        mv = StockMovement(
            product_id=product.id,
            warehouse_id=warehouse.id,
            movement_type="OUT",
            quantity=delta,
            unit_price=unit_price,
            reference=payload.reference or f"SO-{_utcnow().strftime('%Y%m%d%H%M')}",
            notes=payload.notes,
        )
        db.add(mv)

    elif mtype == "ADJUSTMENT":
        delta = payload.quantity
        if src_level.quantity_on_hand + delta < 0:
            raise HTTPException(status_code=400, detail="Adjustment would make stock negative")
        src_level.quantity_on_hand += delta
        mv = StockMovement(
            product_id=product.id,
            warehouse_id=warehouse.id,
            movement_type="ADJUSTMENT",
            quantity=delta,
            unit_price=unit_price,
            reference=payload.reference or f"ADJ-{_utcnow().strftime('%Y%m%d%H%M')}",
            notes=payload.notes,
        )
        db.add(mv)

    elif mtype == "TRANSFER":
        if not payload.destination_warehouse_id or payload.destination_warehouse_id == warehouse.id:
            raise HTTPException(status_code=400, detail="Valid destination_warehouse_id required for TRANSFER")
        dest_wh = db.query(Warehouse).filter(Warehouse.id == payload.destination_warehouse_id).first()
        if not dest_wh:
            raise HTTPException(status_code=404, detail="Destination warehouse not found")
        qty = abs(payload.quantity)
        if src_level.quantity_on_hand < qty:
            raise HTTPException(status_code=400, detail=f"Insufficient stock in {warehouse.name} for transfer")
        dest_level = _get_or_create_level(db, product.id, dest_wh.id)
        src_level.quantity_on_hand -= qty
        dest_level.quantity_on_hand += qty
        ref = payload.reference or f"TRF-{_utcnow().strftime('%Y%m%d%H%M')}"
        mv = StockMovement(
            product_id=product.id,
            warehouse_id=warehouse.id,
            movement_type="TRANSFER_OUT",
            quantity=-qty,
            unit_price=product.unit_cost,
            reference=ref,
            notes=f"Transfer to {dest_wh.name}. {payload.notes}".strip(),
        )
        mv_in = StockMovement(
            product_id=product.id,
            warehouse_id=dest_wh.id,
            movement_type="TRANSFER_IN",
            quantity=qty,
            unit_price=product.unit_cost,
            reference=ref,
            notes=f"Transfer from {warehouse.name}. {payload.notes}".strip(),
        )
        db.add_all([mv, mv_in])

    db.commit()
    db.refresh(mv)
    return StockMovementOut(
        id=mv.id,
        product_id=mv.product_id,
        product_sku=product.sku,
        product_name=product.name,
        warehouse_id=mv.warehouse_id,
        warehouse_name=warehouse.name,
        movement_type=mv.movement_type,
        quantity=mv.quantity,
        unit_price=mv.unit_price,
        reference=mv.reference or "",
        notes=mv.notes or "",
        created_at=mv.created_at,
    )


# ---------------- PURCHASE ORDERS ----------------
@app.get("/api/purchase-orders", response_model=List[PurchaseOrderOut])
def list_purchase_orders(db: Session = Depends(get_db)):
    pos = db.query(PurchaseOrder).order_by(PurchaseOrder.created_at.desc()).all()
    return [_serialize_po(po) for po in pos]


@app.post("/api/purchase-orders", response_model=PurchaseOrderOut, status_code=201)
def create_purchase_order(payload: PurchaseOrderCreate, db: Session = Depends(get_db)):
    supplier = db.query(Supplier).filter(Supplier.id == payload.supplier_id).first()
    if not supplier:
        raise HTTPException(status_code=404, detail="Supplier not found")
    warehouse = db.query(Warehouse).filter(Warehouse.id == payload.warehouse_id).first()
    if not warehouse:
        raise HTTPException(status_code=404, detail="Warehouse not found")
    if not payload.items:
        raise HTTPException(status_code=400, detail="Purchase order must contain at least one item")

    count = db.query(PurchaseOrder).count() + 1
    po_num = f"PO-{_utcnow().strftime('%Y%m%d')}-{count:03d}"
    po = PurchaseOrder(
        po_number=po_num,
        supplier_id=supplier.id,
        warehouse_id=warehouse.id,
        status="DRAFT",
        expected_date=_utcnow() + timedelta(days=supplier.lead_time_days),
        notes=payload.notes,
    )
    db.add(po)
    db.flush()

    for it in payload.items:
        prod = db.query(Product).filter(Product.id == it.product_id).first()
        if not prod:
            raise HTTPException(status_code=404, detail=f"Product {it.product_id} not found")
        db.add(
            PurchaseOrderItem(
                purchase_order_id=po.id,
                product_id=prod.id,
                quantity=it.quantity,
                unit_cost=it.unit_cost if it.unit_cost is not None else prod.unit_cost,
            )
        )

    db.commit()
    db.refresh(po)
    return _serialize_po(po)


@app.patch("/api/purchase-orders/{po_id}/status", response_model=PurchaseOrderOut)
def update_po_status(po_id: int, payload: PurchaseOrderStatusUpdate, db: Session = Depends(get_db)):
    po = db.query(PurchaseOrder).filter(PurchaseOrder.id == po_id).first()
    if not po:
        raise HTTPException(status_code=404, detail="Purchase order not found")

    new_status = payload.status.upper()
    if new_status not in ("DRAFT", "ORDERED", "RECEIVED", "CANCELLED"):
        raise HTTPException(status_code=400, detail="Invalid PO status")

    if po.status == "RECEIVED":
        raise HTTPException(status_code=400, detail="Purchase order is already received")

    po.status = new_status
    if new_status == "RECEIVED":
        po.received_at = _utcnow()
        for it in po.items:
            lvl = _get_or_create_level(db, it.product_id, po.warehouse_id)
            lvl.quantity_on_hand += it.quantity
            db.add(
                StockMovement(
                    product_id=it.product_id,
                    warehouse_id=po.warehouse_id,
                    movement_type="IN",
                    quantity=it.quantity,
                    unit_price=it.unit_cost,
                    reference=po.po_number,
                    notes=f"Received from {po.supplier.name if po.supplier else 'supplier'}",
                )
            )

    db.commit()
    db.refresh(po)
    return _serialize_po(po)


# ---------------- LOCAL AI / ML ENDPOINTS (ZERO EXTERNAL APIs) ----------------
@app.get("/api/ai/forecast/{product_id}")
def get_product_forecast(
    product_id: int,
    horizon_days: int = Query(default=30, ge=7, le=90),
    db: Session = Depends(get_db),
):
    res = forecast_product_demand(db, product_id=product_id, horizon_days=horizon_days)
    if not res:
        raise HTTPException(status_code=404, detail="Product not found")
    return res


@app.get("/api/ai/forecast-aggregate")
def get_aggregate_forecast(
    horizon_days: int = Query(default=14, ge=7, le=60),
    db: Session = Depends(get_db),
):
    return aggregate_demand_forecast(db, horizon_days=horizon_days)


@app.get("/api/ai/reorder-recommendations")
def get_reorder_recommendations(db: Session = Depends(get_db)):
    return compute_reorder_recommendations(db)


@app.post("/api/ai/auto-po/{product_id}", response_model=PurchaseOrderOut, status_code=201)
def create_ai_recommended_po(product_id: int, db: Session = Depends(get_db)):
    recs = compute_reorder_recommendations(db)
    match = next((r for r in recs if r["product_id"] == product_id), None)
    if not match:
        raise HTTPException(status_code=404, detail="Product not found")

    product = db.query(Product).filter(Product.id == product_id).first()
    if not product or not product.supplier_id:
        raise HTTPException(status_code=400, detail="Product has no assigned supplier")

    wh_id = match["primary_warehouse_id"]
    if not wh_id:
        first_wh = db.query(Warehouse).first()
        if not first_wh:
            raise HTTPException(status_code=400, detail="No warehouse available")
        wh_id = first_wh.id

    qty = max(match["recommended_order_qty"], 20)
    payload = PurchaseOrderCreate(
        supplier_id=product.supplier_id,
        warehouse_id=wh_id,
        notes=f"AI-generated restock ({match['days_until_stockout']}d until stockout; 30d forecast: {match['predicted_30d_demand']} units).",
        items=[PurchaseOrderItemCreate(product_id=product.id, quantity=qty, unit_cost=product.unit_cost)],
    )
    return create_purchase_order(payload, db)


@app.get("/api/ai/anomalies")
def get_anomalies(
    lookback_days: int = Query(default=90, ge=7, le=365),
    db: Session = Depends(get_db),
):
    return detect_anomalies(db, lookback_days=lookback_days)


@app.get("/api/ai/abc-xyz")
def get_abc_xyz(db: Session = Depends(get_db)):
    return compute_abc_xyz_classification(db)


@app.post("/api/ai/query")
def run_offline_query(payload: QueryRequest, db: Session = Depends(get_db)):
    return answer_offline_query(db, payload.query)
