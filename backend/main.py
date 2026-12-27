import json
import os
import smtplib
import urllib.request
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import List, Optional

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from sqlalchemy import inspect as sa_inspect, text as sa_text
from sqlalchemy.orm import Session

from database import Base, engine, get_db, SessionLocal
from models import (
    Warehouse,
    Supplier,
    Product,
    InventoryLevel,
    StockMovement,
    PurchaseOrder,
    PurchaseOrderItem,
    Customer,
    SalesOrder,
    SalesOrderItem,
    InventoryBatch,
    User,
    AuditLog,
    AlertConfig,
    AlertAck,
    ReturnOrder,
    ProductBundle,
    ProductBundleItem,
    BusinessSettings,
    StoreIntegration,
)
from schemas import (
    WarehouseCreate,
    WarehouseUpdate,
    WarehouseOut,
    SupplierCreate,
    SupplierUpdate,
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
    BulkImportRequest,
    BulkImportResult,
    RebalanceExecuteRequest,
    WhatIfRequest,
    SupplierCalibrateRequest,
    CustomerCreate,
    CustomerUpdate,
    CustomerOut,
    SalesOrderCreate,
    SalesOrderItemOut,
    SalesOrderOut,
    SalesOrderStatusUpdate,
    BatchCreate,
    BatchConsumeRequest,
    BatchOut,
    CycleCountReconcileRequest,
    LoginRequest,
    FirebaseLoginRequest,
    LoginResponse,
    UserCreate,
    UserUpdate,
    UserOut,
    AuditLogOut,
    AlertConfigUpdate,
    AlertConfigOut,
    ReturnCreate,
    ReturnOut,
    BundleCreate,
    BundleSellRequest,
    BundleItemOut,
    BundleOut,
    BusinessSettingsUpdate,
    BusinessSettingsOut,
    StoreIntegrationCreate,
    StoreIntegrationOut,
)
from auth import (
    ROLES,
    create_access_token,
    ensure_default_users,
    get_optional_user,
    hash_password,
    require_roles,
    verify_firebase_id_token,
    verify_password,
)
from ml_engine import (
    forecast_product_demand,
    aggregate_demand_forecast,
    compute_reorder_recommendations,
    detect_anomalies,
    compute_abc_xyz_classification,
    answer_offline_query,
    compute_warehouse_rebalancing,
    compute_dead_stock_analysis,
    simulate_what_if_scenario,
    compute_supplier_scorecard,
)
from import_export import (
    TEMPLATES,
    build_po_csv,
    import_products,
    import_stock_counts,
    import_suppliers,
    parse_tabular_file,
    rows_to_csv_bytes,
)
from seed import seed_demo_data, seed_daily_demo_data
from insights import (
    compute_profitability,
    compute_executive_summary,
    compute_supplier_price_history,
)
from integrations import (
    build_full_backup_zip,
    get_backup_summary,
    pull_store_orders,
    push_stock_to_store,
)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _ensure_schema_columns():
    """Lightweight idempotent migration so existing SQLite/Postgres DBs gain new columns."""
    inspector = sa_inspect(engine)
    dialect = engine.dialect.name
    default_expr = "0" if dialect == "sqlite" else "FALSE"
    for table in ("warehouses", "suppliers", "products"):
        if not inspector.has_table(table):
            continue
        existing_cols = {c["name"] for c in inspector.get_columns(table)}
        if "is_archived" not in existing_cols:
            with engine.begin() as conn:
                conn.execute(
                    sa_text(f"ALTER TABLE {table} ADD COLUMN is_archived BOOLEAN NOT NULL DEFAULT {default_expr}")
                )
    if inspector.has_table("stock_movements"):
        cols = {c["name"] for c in inspector.get_columns("stock_movements")}
        if "performed_by" not in cols:
            with engine.begin() as conn:
                conn.execute(sa_text("ALTER TABLE stock_movements ADD COLUMN performed_by VARCHAR(100) DEFAULT 'System'"))
    if inspector.has_table("purchase_orders"):
        cols = {c["name"] for c in inspector.get_columns("purchase_orders")}
        if "approved_by" not in cols:
            with engine.begin() as conn:
                conn.execute(sa_text("ALTER TABLE purchase_orders ADD COLUMN approved_by VARCHAR(100) DEFAULT ''"))
    if inspector.has_table("users"):
        cols = {c["name"] for c in inspector.get_columns("users")}
        if "firebase_uid" not in cols:
            with engine.begin() as conn:
                conn.execute(sa_text("ALTER TABLE users ADD COLUMN firebase_uid VARCHAR(128)"))


def _resolve_user(user: Optional[User]) -> Optional[User]:
    return user if isinstance(user, User) else None


def _record_audit(
    db: Session,
    user: Optional[User],
    action: str,
    entity_type: str,
    entity_id: str,
    summary: str,
) -> None:
    u = _resolve_user(user)
    db.add(
        AuditLog(
            user_id=u.id if u else None,
            username=u.username if u else "System",
            user_role=u.role if u else "SYSTEM",
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id),
            summary=summary,
        )
    )


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    _ensure_schema_columns()
    db = SessionLocal()
    try:
        ensure_default_users(db)
    finally:
        db.close()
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
        is_archived=bool(p.is_archived),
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
        approved_by=po.approved_by or "",
        created_at=po.created_at,
        received_at=po.received_at,
        total_cost=round(total_cost, 2),
        items=items_out,
    )


@app.get("/api/health")
def health_check():
    return {"status": "ok", "mode": "100% local ML (zero external APIs)"}


@app.post("/api/demo/seed")
def seed_demo(reset: bool = Query(default=False), db: Session = Depends(get_db)):
    return seed_demo_data(db, reset=reset)


@app.post("/api/demo/daily-tick")
def run_daily_demo_tick(force: bool = Query(default=False), db: Session = Depends(get_db)):
    res = seed_daily_demo_data(db, force=force)
    if res.get("ran"):
        _record_audit(
            db,
            None,
            action="DAILY_DEMO_TICK",
            entity_type="system",
            entity_id=res.get("date", ""),
            summary=res.get("message", "Generated daily demo data"),
        )
        db.commit()
    return res


# ---------------- DASHBOARD SUMMARY ----------------
@app.get("/api/dashboard/overview")
def dashboard_overview(db: Session = Depends(get_db)):
    products = db.query(Product).filter(Product.is_archived == False).all()  # noqa: E712
    warehouses = db.query(Warehouse).filter(Warehouse.is_archived == False).all()  # noqa: E712
    suppliers_count = db.query(Supplier).filter(Supplier.is_archived == False).count()  # noqa: E712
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
def _serialize_warehouse(wh: Warehouse) -> WarehouseOut:
    units = sum(l.quantity_on_hand for l in wh.inventory_levels)
    value = sum(l.quantity_on_hand * (l.product.unit_cost if l.product else 0.0) for l in wh.inventory_levels)
    util = round((units / max(wh.capacity, 1)) * 100.0, 1)
    return WarehouseOut(
        id=wh.id,
        name=wh.name,
        code=wh.code,
        location=wh.location,
        capacity=wh.capacity,
        is_archived=bool(wh.is_archived),
        total_units=units,
        total_value=round(value, 2),
        utilization_pct=util,
    )


@app.get("/api/warehouses", response_model=List[WarehouseOut])
def list_warehouses(include_archived: bool = Query(default=False), db: Session = Depends(get_db)):
    q = db.query(Warehouse)
    if not include_archived:
        q = q.filter(Warehouse.is_archived == False)  # noqa: E712
    warehouses = q.order_by(Warehouse.code.asc()).all()
    return [_serialize_warehouse(wh) for wh in warehouses]


@app.post("/api/warehouses", response_model=WarehouseOut, status_code=201)
def create_warehouse(payload: WarehouseCreate, db: Session = Depends(get_db)):
    if db.query(Warehouse).filter(Warehouse.code == payload.code).first():
        raise HTTPException(status_code=400, detail="Warehouse code already exists")
    wh = Warehouse(**payload.model_dump())
    db.add(wh)
    db.commit()
    db.refresh(wh)
    return _serialize_warehouse(wh)


@app.patch("/api/warehouses/{warehouse_id}", response_model=WarehouseOut)
def update_warehouse(warehouse_id: int, payload: WarehouseUpdate, db: Session = Depends(get_db)):
    wh = db.query(Warehouse).filter(Warehouse.id == warehouse_id).first()
    if not wh:
        raise HTTPException(status_code=404, detail="Warehouse not found")
    updates = payload.model_dump(exclude_unset=True)
    if "code" in updates and updates["code"] != wh.code:
        if db.query(Warehouse).filter(Warehouse.code == updates["code"], Warehouse.id != wh.id).first():
            raise HTTPException(status_code=400, detail="Warehouse code already exists")
    for k, v in updates.items():
        setattr(wh, k, v)
    db.commit()
    db.refresh(wh)
    return _serialize_warehouse(wh)


@app.delete("/api/warehouses/{warehouse_id}")
def delete_warehouse(warehouse_id: int, hard: bool = Query(default=False), db: Session = Depends(get_db)):
    wh = db.query(Warehouse).filter(Warehouse.id == warehouse_id).first()
    if not wh:
        raise HTTPException(status_code=404, detail="Warehouse not found")
    if hard:
        has_moves = db.query(StockMovement).filter(StockMovement.warehouse_id == wh.id).first() is not None
        has_pos = db.query(PurchaseOrder).filter(PurchaseOrder.warehouse_id == wh.id).first() is not None
        if has_moves or has_pos:
            raise HTTPException(
                status_code=400,
                detail="Cannot permanently delete warehouse with movement or PO history. Archive it instead.",
            )
        db.delete(wh)
        db.commit()
        return {"deleted": True, "id": warehouse_id}
    wh.is_archived = True
    db.commit()
    return {"archived": True, "id": warehouse_id}


# ---------------- SUPPLIERS ----------------
@app.get("/api/suppliers", response_model=List[SupplierOut])
def list_suppliers(include_archived: bool = Query(default=False), db: Session = Depends(get_db)):
    q = db.query(Supplier)
    if not include_archived:
        q = q.filter(Supplier.is_archived == False)  # noqa: E712
    return q.order_by(Supplier.name.asc()).all()


@app.post("/api/suppliers", response_model=SupplierOut, status_code=201)
def create_supplier(payload: SupplierCreate, db: Session = Depends(get_db)):
    sup = Supplier(**payload.model_dump())
    db.add(sup)
    db.commit()
    db.refresh(sup)
    return sup


@app.patch("/api/suppliers/{supplier_id}", response_model=SupplierOut)
def update_supplier(supplier_id: int, payload: SupplierUpdate, db: Session = Depends(get_db)):
    sup = db.query(Supplier).filter(Supplier.id == supplier_id).first()
    if not sup:
        raise HTTPException(status_code=404, detail="Supplier not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(sup, k, v)
    db.commit()
    db.refresh(sup)
    return sup


@app.delete("/api/suppliers/{supplier_id}")
def delete_supplier(supplier_id: int, hard: bool = Query(default=False), db: Session = Depends(get_db)):
    sup = db.query(Supplier).filter(Supplier.id == supplier_id).first()
    if not sup:
        raise HTTPException(status_code=404, detail="Supplier not found")
    if hard:
        has_pos = db.query(PurchaseOrder).filter(PurchaseOrder.supplier_id == sup.id).first() is not None
        if has_pos:
            raise HTTPException(
                status_code=400,
                detail="Cannot permanently delete supplier with Purchase Order history. Archive it instead.",
            )
        for p in sup.products:
            p.supplier_id = None
        db.delete(sup)
        db.commit()
        return {"deleted": True, "id": supplier_id}
    sup.is_archived = True
    db.commit()
    return {"archived": True, "id": supplier_id}


# ---------------- PRODUCTS ----------------
@app.get("/api/products", response_model=List[ProductOut])
def list_products(
    search: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    include_archived: bool = Query(default=False),
    db: Session = Depends(get_db),
):
    q = db.query(Product)
    if not include_archived:
        q = q.filter(Product.is_archived == False)  # noqa: E712
    if category and category != "ALL":
        q = q.filter(Product.category == category)
    products = q.order_by(Product.sku.asc()).all()
    if search:
        s = search.lower()
        products = [
            p for p in products if s in p.sku.lower() or s in p.name.lower() or s in p.category.lower()
        ]
    return [_serialize_product(p) for p in products]


@app.get("/api/products/lookup/{code}", response_model=ProductOut)
def lookup_product_by_code(code: str, db: Session = Depends(get_db)):
    raw = (code or "").strip()
    # Support QR payloads encoded as "SKU|BIN" or "SKU|WH|BIN"
    sku_part = raw.split("|")[0].strip()
    if not sku_part:
        raise HTTPException(status_code=404, detail="Empty barcode/SKU")
    p = db.query(Product).filter(Product.sku.ilike(sku_part)).first()
    if not p:
        raise HTTPException(status_code=404, detail=f"No product found matching '{sku_part}'")
    return _serialize_product(p)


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
    updates = payload.model_dump(exclude_unset=True)
    bin_location = updates.pop("bin_location", None)
    warehouse_id = updates.pop("warehouse_id", None)
    if "sku" in updates and updates["sku"] != p.sku:
        if db.query(Product).filter(Product.sku == updates["sku"], Product.id != p.id).first():
            raise HTTPException(status_code=400, detail="SKU already exists")
    for k, v in updates.items():
        setattr(p, k, v)
    if bin_location is not None:
        target_wh_id = warehouse_id or (p.inventory_levels[0].warehouse_id if p.inventory_levels else None)
        if target_wh_id is not None:
            lvl = _get_or_create_level(db, p.id, target_wh_id)
            lvl.bin_location = bin_location.strip() or "A-01"
    db.commit()
    db.refresh(p)
    return _serialize_product(p)


@app.delete("/api/products/{product_id}")
def delete_product(product_id: int, hard: bool = Query(default=False), db: Session = Depends(get_db)):
    p = db.query(Product).filter(Product.id == product_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Product not found")
    if hard:
        has_moves = db.query(StockMovement).filter(StockMovement.product_id == p.id).first() is not None
        has_po_items = db.query(PurchaseOrderItem).filter(PurchaseOrderItem.product_id == p.id).first() is not None
        if has_moves or has_po_items:
            raise HTTPException(
                status_code=400,
                detail="Cannot permanently delete product with movement or PO history. Archive it instead.",
            )
        db.delete(p)
        db.commit()
        return {"deleted": True, "id": product_id}
    p.is_archived = True
    db.commit()
    return {"archived": True, "id": product_id}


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
            performed_by=m.performed_by or "System",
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
def create_movement(
    payload: StockMovementCreate,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(require_roles("ADMIN", "WAREHOUSE_MANAGER", "PROCUREMENT")),
):
    current_user = _resolve_user(current_user)
    actor = current_user.username if current_user else "System"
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
            reference=payload.reference or (f"LOT-{payload.lot_number}" if payload.lot_number else f"RCV-{_utcnow().strftime('%Y%m%d%H%M')}"),
            notes=payload.notes,
        )
        db.add(mv)
        if payload.lot_number and payload.lot_number.strip():
            exp = payload.expiry_date
            if exp is not None and exp.tzinfo is not None:
                exp = exp.astimezone(timezone.utc).replace(tzinfo=None)
            db.add(
                InventoryBatch(
                    product_id=product.id,
                    warehouse_id=warehouse.id,
                    lot_number=payload.lot_number.strip().upper(),
                    quantity=delta,
                    expiry_date=exp,
                    notes=payload.notes or "Received via inbound movement",
                )
            )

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

    mv.performed_by = actor
    _record_audit(
        db,
        current_user,
        action=f"STOCK_{mtype}",
        entity_type="movement",
        entity_id=product.sku,
        summary=f"{mtype} {mv.quantity:+d}u of {product.sku} at {warehouse.code} ({mv.reference})",
    )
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
        performed_by=mv.performed_by or actor,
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
    while db.query(PurchaseOrder).filter(PurchaseOrder.po_number == po_num).first():
        count += 1
        po_num = f"PO-{_utcnow().strftime('%Y%m%d')}-{count:03d}"
    exp_date = payload.expected_date
    if exp_date is not None and exp_date.tzinfo is not None:
        exp_date = exp_date.astimezone(timezone.utc).replace(tzinfo=None)
    po = PurchaseOrder(
        po_number=po_num,
        supplier_id=supplier.id,
        warehouse_id=warehouse.id,
        status="DRAFT",
        expected_date=exp_date or (_utcnow() + timedelta(days=supplier.lead_time_days)),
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
def update_po_status(
    po_id: int,
    payload: PurchaseOrderStatusUpdate,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(require_roles("ADMIN", "PROCUREMENT", "WAREHOUSE_MANAGER")),
):
    po = db.query(PurchaseOrder).filter(PurchaseOrder.id == po_id).first()
    if not po:
        raise HTTPException(status_code=404, detail="Purchase order not found")

    new_status = payload.status.upper()
    if new_status not in ("DRAFT", "ORDERED", "RECEIVED", "CANCELLED"):
        raise HTTPException(status_code=400, detail="Invalid PO status")

    if po.status == "RECEIVED":
        raise HTTPException(status_code=400, detail="Purchase order is already received")

    current_user = _resolve_user(current_user)
    actor = current_user.username if current_user else "System"
    po.status = new_status
    if new_status in ("ORDERED", "RECEIVED"):
        po.approved_by = actor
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
                    performed_by=actor,
                )
            )

    _record_audit(
        db,
        current_user,
        action=f"PO_{new_status}",
        entity_type="purchase_order",
        entity_id=po.po_number,
        summary=f"Marked {po.po_number} as {new_status} ({po.supplier.name if po.supplier else ''})",
    )
    db.commit()
    db.refresh(po)
    return _serialize_po(po)


@app.delete("/api/purchase-orders/{po_id}")
def delete_purchase_order(po_id: int, db: Session = Depends(get_db)):
    po = db.query(PurchaseOrder).filter(PurchaseOrder.id == po_id).first()
    if not po:
        raise HTTPException(status_code=404, detail="Purchase order not found")
    if po.status not in ("DRAFT", "CANCELLED"):
        raise HTTPException(status_code=400, detail="Only DRAFT or CANCELLED purchase orders can be deleted")
    db.delete(po)
    db.commit()
    return {"deleted": True, "id": po_id}


# ---------------- CSV / EXCEL BULK IMPORT & EXPORT ----------------
@app.get("/api/import/template/{entity}")
def download_import_template(entity: str):
    key = entity.lower().strip()
    if key not in TEMPLATES:
        raise HTTPException(status_code=400, detail="Entity must be products, stock-counts, or suppliers")
    headers, sample_rows = TEMPLATES[key]
    csv_bytes = rows_to_csv_bytes(headers, sample_rows)
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="enivac_{key}_template.csv"'},
    )


@app.post("/api/import/{entity}", response_model=BulkImportResult)
def bulk_import(entity: str, payload: BulkImportRequest, db: Session = Depends(get_db)):
    key = entity.lower().strip()
    if key not in ("products", "stock-counts", "suppliers"):
        raise HTTPException(status_code=400, detail="Entity must be products, stock-counts, or suppliers")
    try:
        columns, rows = parse_tabular_file(payload.filename, payload.content_base64)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if not columns:
        raise HTTPException(status_code=400, detail="Uploaded file appears to be empty")

    if key == "products":
        return import_products(db, columns, rows, dry_run=payload.dry_run, update_existing=payload.update_existing)
    if key == "stock-counts":
        return import_stock_counts(db, columns, rows, dry_run=payload.dry_run)
    return import_suppliers(db, columns, rows, dry_run=payload.dry_run, update_existing=payload.update_existing)


@app.get("/api/export/inventory")
def export_inventory_csv(include_archived: bool = Query(default=False), db: Session = Depends(get_db)):
    q = db.query(Product)
    if not include_archived:
        q = q.filter(Product.is_archived == False)  # noqa: E712
    products = q.order_by(Product.sku.asc()).all()
    headers = [
        "SKU",
        "Product Name",
        "Category",
        "Supplier",
        "Unit Cost",
        "Selling Price",
        "Total Stock",
        "Inventory Value",
        "Reorder Point",
        "Safety Stock",
        "Status",
        "Archived",
        "Warehouse Breakdown",
    ]
    rows = []
    for p in products:
        ser = _serialize_product(p)
        wh_str = "; ".join(f"{w.warehouse_code}:{w.quantity_on_hand} ({w.bin_location})" for w in ser.warehouse_stocks)
        rows.append(
            [
                ser.sku,
                ser.name,
                ser.category,
                ser.supplier_name or "",
                f"{ser.unit_cost:.2f}",
                f"{ser.selling_price:.2f}",
                ser.total_stock,
                f"{ser.inventory_value:.2f}",
                ser.reorder_point,
                ser.safety_stock,
                ser.status,
                "Yes" if ser.is_archived else "No",
                wh_str,
            ]
        )
    fname = f"enivac_inventory_{_utcnow().strftime('%Y%m%d')}.csv"
    return Response(
        content=rows_to_csv_bytes(headers, rows),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


@app.get("/api/export/ledger")
def export_ledger_csv(limit: int = Query(default=1000, le=5000), db: Session = Depends(get_db)):
    moves = db.query(StockMovement).order_by(StockMovement.created_at.desc()).limit(limit).all()
    headers = ["Date (UTC)", "SKU", "Product Name", "Warehouse", "Type", "Quantity", "Unit Price", "Reference", "Notes"]
    rows = [
        [
            m.created_at.strftime("%Y-%m-%d %H:%M:%S"),
            m.product.sku if m.product else "",
            m.product.name if m.product else "",
            m.warehouse.name if m.warehouse else "",
            m.movement_type,
            m.quantity,
            f"{m.unit_price:.2f}",
            m.reference or "",
            m.notes or "",
        ]
        for m in moves
    ]
    fname = f"enivac_ledger_{_utcnow().strftime('%Y%m%d')}.csv"
    return Response(
        content=rows_to_csv_bytes(headers, rows),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


@app.get("/api/export/reorders")
def export_reorders_csv(db: Session = Depends(get_db)):
    recs = compute_reorder_recommendations(db)
    headers = [
        "SKU",
        "Product Name",
        "Category",
        "Supplier",
        "Available Stock",
        "Lead Time (d)",
        "Avg Daily Demand",
        "30d Forecast",
        "Trend",
        "Dynamic Safety Stock",
        "Dynamic Reorder Point",
        "Days Until Stockout",
        "Risk Level",
        "Recommended Order Qty",
        "Estimated PO Cost",
    ]
    rows = [
        [
            r["sku"],
            r["product_name"],
            r["category"],
            r["supplier_name"],
            r["current_stock"],
            r["lead_time_days"],
            r["avg_daily_demand"],
            r["predicted_30d_demand"],
            r["trend_direction"],
            r["dynamic_safety_stock"],
            r["dynamic_reorder_point"],
            r["days_until_stockout"],
            r["risk_level"],
            r["recommended_order_qty"],
            f"{r['estimated_po_cost']:.2f}",
        ]
        for r in recs
    ]
    fname = f"enivac_reorders_{_utcnow().strftime('%Y%m%d')}.csv"
    return Response(
        content=rows_to_csv_bytes(headers, rows),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


@app.get("/api/export/abc-xyz")
def export_abc_xyz_csv(db: Session = Depends(get_db)):
    data = compute_abc_xyz_classification(db)
    headers = [
        "Segment",
        "ABC",
        "XYZ",
        "SKU",
        "Product Name",
        "Category",
        "90d Units Sold",
        "90d Revenue",
        "Revenue Share %",
        "CV",
        "Recommended Strategy",
    ]
    rows = [
        [
            r["segment"],
            r["abc"],
            r["xyz"],
            r["sku"],
            r["product_name"],
            r["category"],
            r["units_sold_90d"],
            f"{r['revenue_90d']:.2f}",
            r["revenue_share_pct"],
            r["cv"] if r["cv"] is not None else "",
            r["strategy"],
        ]
        for r in data
    ]
    fname = f"enivac_abc_xyz_{_utcnow().strftime('%Y%m%d')}.csv"
    return Response(
        content=rows_to_csv_bytes(headers, rows),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


@app.get("/api/export/purchase-order/{po_id}")
def export_purchase_order_csv(po_id: int, db: Session = Depends(get_db)):
    po = db.query(PurchaseOrder).filter(PurchaseOrder.id == po_id).first()
    if not po:
        raise HTTPException(status_code=404, detail="Purchase order not found")
    return Response(
        content=build_po_csv(po),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{po.po_number}.csv"'},
    )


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


@app.get("/api/ai/rebalancing")
def get_warehouse_rebalancing(db: Session = Depends(get_db)):
    return compute_warehouse_rebalancing(db)


@app.post("/api/ai/rebalancing/execute", response_model=StockMovementOut, status_code=201)
def execute_warehouse_rebalancing(
    payload: RebalanceExecuteRequest,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(require_roles("ADMIN", "WAREHOUSE_MANAGER")),
):
    mv_payload = StockMovementCreate(
        product_id=payload.product_id,
        warehouse_id=payload.source_warehouse_id,
        destination_warehouse_id=payload.destination_warehouse_id,
        movement_type="TRANSFER",
        quantity=payload.quantity,
        reference=f"REBAL-{_utcnow().strftime('%Y%m%d%H%M')}",
        notes="AI Smart Warehouse Rebalancing transfer",
    )
    return create_movement(mv_payload, db, current_user=_resolve_user(current_user))


@app.get("/api/ai/dead-stock")
def get_dead_stock_analysis(
    days: int = Query(default=60, ge=14, le=365),
    db: Session = Depends(get_db),
):
    return compute_dead_stock_analysis(db, inactive_days=days)


@app.post("/api/ai/simulate")
def run_what_if_simulation(payload: WhatIfRequest, db: Session = Depends(get_db)):
    return simulate_what_if_scenario(
        db,
        demand_change_pct=payload.demand_change_pct,
        lead_time_multiplier=payload.lead_time_multiplier,
        service_level_z=payload.service_level_z,
    )


@app.get("/api/ai/supplier-scorecard")
def get_supplier_scorecard(db: Session = Depends(get_db)):
    return compute_supplier_scorecard(db)


@app.post("/api/ai/supplier-scorecard/calibrate")
def calibrate_suppliers(payload: SupplierCalibrateRequest, db: Session = Depends(get_db)):
    cards = compute_supplier_scorecard(db)
    updated_ids: List[int] = []
    for c in cards:
        if payload.supplier_id is not None and c["supplier_id"] != payload.supplier_id:
            continue
        if not c["needs_calibration"]:
            continue
        sup = db.query(Supplier).filter(Supplier.id == c["supplier_id"]).first()
        if sup:
            sup.lead_time_days = c["recommended_lead_time"]
            sup.reliability_score = c["recommended_reliability"]
            updated_ids.append(sup.id)
    db.commit()
    return {
        "calibrated_count": len(updated_ids),
        "calibrated_supplier_ids": updated_ids,
        "scorecards": compute_supplier_scorecard(db),
    }


# ==============================================================================
# FULL ERP WORKFLOW EXTENSIONS: CUSTOMERS, SALES ORDERS, FEFO BATCHES, CYCLE AUDIT
# ==============================================================================

def _serialize_customer(c: Customer) -> CustomerOut:
    valid_orders = [so for so in c.sales_orders if so.status != "CANCELLED"]
    total_rev = sum(
        sum(it.quantity * it.unit_price for it in so.items)
        for so in valid_orders
    )
    return CustomerOut(
        id=c.id,
        name=c.name,
        email=c.email,
        phone=c.phone,
        address=c.address or "",
        is_archived=bool(c.is_archived),
        order_count=len(valid_orders),
        total_revenue=round(total_rev, 2),
    )


def _serialize_so(so: SalesOrder) -> SalesOrderOut:
    items_out = []
    total_amount = 0.0
    for it in so.items:
        line_total = round(it.quantity * it.unit_price, 2)
        total_amount += line_total
        items_out.append(
            SalesOrderItemOut(
                id=it.id,
                product_id=it.product_id,
                product_sku=it.product.sku if it.product else "",
                product_name=it.product.name if it.product else "",
                quantity=it.quantity,
                unit_price=it.unit_price,
                line_total=line_total,
            )
        )
    return SalesOrderOut(
        id=so.id,
        so_number=so.so_number,
        customer_id=so.customer_id,
        customer_name=so.customer.name if so.customer else "",
        customer_email=so.customer.email if so.customer else None,
        customer_address=(so.customer.address or "") if so.customer else "",
        warehouse_id=so.warehouse_id,
        warehouse_name=so.warehouse.name if so.warehouse else "",
        warehouse_code=so.warehouse.code if so.warehouse else "",
        status=so.status,
        due_date=so.due_date,
        notes=so.notes or "",
        created_at=so.created_at,
        shipped_at=so.shipped_at,
        total_amount=round(total_amount, 2),
        items=items_out,
    )


def _deduct_batches_fefo(db: Session, product_id: int, warehouse_id: int, qty: int) -> None:
    """Deduct shipped quantity from active batches in FEFO order (earliest expiry first)."""
    remaining = qty
    batches = (
        db.query(InventoryBatch)
        .filter(
            InventoryBatch.product_id == product_id,
            InventoryBatch.warehouse_id == warehouse_id,
            InventoryBatch.quantity > 0,
        )
        .all()
    )
    batches.sort(key=lambda b: (b.expiry_date is None, b.expiry_date or datetime.max, b.received_at))
    for b in batches:
        if remaining <= 0:
            break
        take = min(b.quantity, remaining)
        b.quantity -= take
        remaining -= take


# --- Customers ---
@app.get("/api/customers", response_model=List[CustomerOut])
def list_customers(include_archived: bool = Query(default=False), db: Session = Depends(get_db)):
    q = db.query(Customer)
    if not include_archived:
        q = q.filter(Customer.is_archived == False)  # noqa: E712
    return [_serialize_customer(c) for c in q.order_by(Customer.name.asc()).all()]


@app.post("/api/customers", response_model=CustomerOut, status_code=201)
def create_customer(payload: CustomerCreate, db: Session = Depends(get_db)):
    c = Customer(**payload.model_dump())
    db.add(c)
    db.commit()
    db.refresh(c)
    return _serialize_customer(c)


@app.patch("/api/customers/{customer_id}", response_model=CustomerOut)
def update_customer(customer_id: int, payload: CustomerUpdate, db: Session = Depends(get_db)):
    c = db.query(Customer).filter(Customer.id == customer_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Customer not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(c, k, v)
    db.commit()
    db.refresh(c)
    return _serialize_customer(c)


@app.delete("/api/customers/{customer_id}")
def delete_customer(customer_id: int, db: Session = Depends(get_db)):
    c = db.query(Customer).filter(Customer.id == customer_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Customer not found")
    c.is_archived = True
    db.commit()
    return {"archived": True, "id": customer_id}


# --- Sales Orders & Reserved Stock ---
@app.get("/api/sales-orders", response_model=List[SalesOrderOut])
def list_sales_orders(db: Session = Depends(get_db)):
    rows = db.query(SalesOrder).order_by(SalesOrder.created_at.desc()).all()
    return [_serialize_so(so) for so in rows]


@app.post("/api/sales-orders", response_model=SalesOrderOut, status_code=201)
def create_sales_order(payload: SalesOrderCreate, db: Session = Depends(get_db)):
    customer = db.query(Customer).filter(Customer.id == payload.customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    warehouse = db.query(Warehouse).filter(Warehouse.id == payload.warehouse_id).first()
    if not warehouse:
        raise HTTPException(status_code=404, detail="Warehouse not found")
    if not payload.items:
        raise HTTPException(status_code=400, detail="Sales order must contain at least one item")

    count = db.query(SalesOrder).count() + 1
    so_num = f"SO-{_utcnow().strftime('%Y%m%d')}-{count:03d}"
    while db.query(SalesOrder).filter(SalesOrder.so_number == so_num).first():
        count += 1
        so_num = f"SO-{_utcnow().strftime('%Y%m%d')}-{count:03d}"

    due = payload.due_date
    if due is not None and due.tzinfo is not None:
        due = due.astimezone(timezone.utc).replace(tzinfo=None)

    so = SalesOrder(
        so_number=so_num,
        customer_id=customer.id,
        warehouse_id=warehouse.id,
        status="DRAFT",
        due_date=due or (_utcnow() + timedelta(days=7)),
        notes=payload.notes,
    )
    db.add(so)
    db.flush()

    for it in payload.items:
        prod = db.query(Product).filter(Product.id == it.product_id).first()
        if not prod:
            raise HTTPException(status_code=404, detail=f"Product {it.product_id} not found")
        db.add(
            SalesOrderItem(
                sales_order_id=so.id,
                product_id=prod.id,
                quantity=it.quantity,
                unit_price=it.unit_price if it.unit_price is not None else prod.selling_price,
            )
        )

    db.commit()
    db.refresh(so)
    return _serialize_so(so)


@app.patch("/api/sales-orders/{so_id}/status", response_model=SalesOrderOut)
def update_so_status(
    so_id: int,
    payload: SalesOrderStatusUpdate,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(require_roles("ADMIN", "WAREHOUSE_MANAGER", "PROCUREMENT")),
):
    so = db.query(SalesOrder).filter(SalesOrder.id == so_id).first()
    if not so:
        raise HTTPException(status_code=404, detail="Sales order not found")

    new_status = payload.status.upper()
    if new_status not in ("DRAFT", "CONFIRMED", "SHIPPED", "CANCELLED"):
        raise HTTPException(status_code=400, detail="Invalid sales order status")
    if so.status == "SHIPPED":
        raise HTTPException(status_code=400, detail="Sales order is already shipped")
    if so.status == new_status:
        return _serialize_so(so)

    old_status = so.status

    if new_status == "CONFIRMED":
        # Validate and reserve stock
        for it in so.items:
            lvl = _get_or_create_level(db, it.product_id, so.warehouse_id)
            avail = lvl.quantity_on_hand - lvl.reserved_qty
            if avail < it.quantity:
                sku = it.product.sku if it.product else str(it.product_id)
                raise HTTPException(
                    status_code=400,
                    detail=f"Insufficient unreserved stock for {sku} ({avail} available, {it.quantity} requested)",
                )
        for it in so.items:
            lvl = _get_or_create_level(db, it.product_id, so.warehouse_id)
            lvl.reserved_qty += it.quantity

    elif new_status == "SHIPPED":
        # Validate stock before deducting
        for it in so.items:
            lvl = _get_or_create_level(db, it.product_id, so.warehouse_id)
            if old_status == "CONFIRMED":
                if lvl.quantity_on_hand < it.quantity:
                    sku = it.product.sku if it.product else str(it.product_id)
                    raise HTTPException(status_code=400, detail=f"Insufficient on-hand stock for {sku}")
            else:
                avail = lvl.quantity_on_hand - lvl.reserved_qty
                if avail < it.quantity:
                    sku = it.product.sku if it.product else str(it.product_id)
                    raise HTTPException(status_code=400, detail=f"Insufficient unreserved stock for {sku}")

        so.shipped_at = _utcnow()
        for it in so.items:
            lvl = _get_or_create_level(db, it.product_id, so.warehouse_id)
            if old_status == "CONFIRMED":
                lvl.reserved_qty = max(0, lvl.reserved_qty - it.quantity)
            lvl.quantity_on_hand -= it.quantity
            _deduct_batches_fefo(db, it.product_id, so.warehouse_id, it.quantity)
            db.add(
                StockMovement(
                    product_id=it.product_id,
                    warehouse_id=so.warehouse_id,
                    movement_type="OUT",
                    quantity=-it.quantity,
                    unit_price=it.unit_price,
                    reference=so.so_number,
                    notes=f"Shipped to {so.customer.name if so.customer else 'customer'}",
                )
            )

    elif new_status == "CANCELLED" and old_status == "CONFIRMED":
        for it in so.items:
            lvl = _get_or_create_level(db, it.product_id, so.warehouse_id)
            lvl.reserved_qty = max(0, lvl.reserved_qty - it.quantity)

    so.status = new_status
    _record_audit(
        db,
        current_user,
        action=f"SO_{new_status}",
        entity_type="sales_order",
        entity_id=so.so_number,
        summary=f"Sales Order {so.so_number} marked as {new_status} ({so.customer.name if so.customer else ''})",
    )
    db.commit()
    db.refresh(so)
    return _serialize_so(so)


@app.delete("/api/sales-orders/{so_id}")
def delete_sales_order(so_id: int, db: Session = Depends(get_db)):
    so = db.query(SalesOrder).filter(SalesOrder.id == so_id).first()
    if not so:
        raise HTTPException(status_code=404, detail="Sales order not found")
    if so.status not in ("DRAFT", "CANCELLED"):
        raise HTTPException(status_code=400, detail="Only DRAFT or CANCELLED sales orders can be deleted")
    db.delete(so)
    db.commit()
    return {"deleted": True, "id": so_id}


# --- Batch / Lot & FEFO Expiry Tracking ---
def _serialize_batch(b: InventoryBatch, warning_days: int = 30) -> BatchOut:
    now = _utcnow()
    days_left: Optional[int] = None
    if b.expiry_date is not None:
        days_left = (b.expiry_date.date() - now.date()).days
        if days_left < 0:
            exp_status = "EXPIRED"
        elif days_left <= warning_days:
            exp_status = "EXPIRING_SOON"
        else:
            exp_status = "OK"
    else:
        exp_status = "NO_EXPIRY"

    unit_cost = b.product.unit_cost if b.product else 0.0
    return BatchOut(
        id=b.id,
        product_id=b.product_id,
        product_sku=b.product.sku if b.product else "",
        product_name=b.product.name if b.product else "",
        category=b.product.category if b.product else "",
        unit_cost=unit_cost,
        warehouse_id=b.warehouse_id,
        warehouse_name=b.warehouse.name if b.warehouse else "",
        warehouse_code=b.warehouse.code if b.warehouse else "",
        lot_number=b.lot_number,
        quantity=b.quantity,
        batch_value=round(b.quantity * unit_cost, 2),
        expiry_date=b.expiry_date,
        days_until_expiry=days_left,
        expiry_status=exp_status,
        received_at=b.received_at,
        notes=b.notes or "",
    )


@app.get("/api/batches")
def list_batches(
    warning_days: int = Query(default=30, ge=1, le=365),
    include_empty: bool = Query(default=False),
    db: Session = Depends(get_db),
):
    q = db.query(InventoryBatch)
    if not include_empty:
        q = q.filter(InventoryBatch.quantity > 0)
    rows = q.all()
    # FEFO sort: earliest expiry first, then received_at
    rows.sort(key=lambda b: (b.expiry_date is None, b.expiry_date or datetime.max, b.received_at))
    items = [_serialize_batch(b, warning_days=warning_days) for b in rows]
    expired = [x for x in items if x.expiry_status == "EXPIRED"]
    expiring_soon = [x for x in items if x.expiry_status == "EXPIRING_SOON"]
    return {
        "warning_days": warning_days,
        "summary": {
            "active_batches": len(items),
            "expired_batches": len(expired),
            "expiring_soon_batches": len(expiring_soon),
            "at_risk_units": sum(x.quantity for x in expired + expiring_soon),
            "at_risk_value": round(sum(x.batch_value for x in expired + expiring_soon), 2),
        },
        "items": items,
    }


@app.post("/api/batches", response_model=BatchOut, status_code=201)
def create_batch(payload: BatchCreate, db: Session = Depends(get_db)):
    prod = db.query(Product).filter(Product.id == payload.product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")
    wh = db.query(Warehouse).filter(Warehouse.id == payload.warehouse_id).first()
    if not wh:
        raise HTTPException(status_code=404, detail="Warehouse not found")

    exp = payload.expiry_date
    if exp is not None and exp.tzinfo is not None:
        exp = exp.astimezone(timezone.utc).replace(tzinfo=None)

    batch = InventoryBatch(
        product_id=prod.id,
        warehouse_id=wh.id,
        lot_number=payload.lot_number.strip().upper(),
        quantity=payload.quantity,
        expiry_date=exp,
        notes=payload.notes,
    )
    db.add(batch)

    lvl = _get_or_create_level(db, prod.id, wh.id)
    lvl.quantity_on_hand += payload.quantity
    db.add(
        StockMovement(
            product_id=prod.id,
            warehouse_id=wh.id,
            movement_type="IN",
            quantity=payload.quantity,
            unit_price=prod.unit_cost,
            reference=f"LOT-{batch.lot_number}",
            notes=payload.notes or f"Inbound batch {batch.lot_number}",
        )
    )
    db.commit()
    db.refresh(batch)
    return _serialize_batch(batch)


@app.post("/api/batches/{batch_id}/consume", response_model=BatchOut)
def consume_batch(batch_id: int, payload: BatchConsumeRequest, db: Session = Depends(get_db)):
    batch = db.query(InventoryBatch).filter(InventoryBatch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")
    if payload.quantity > batch.quantity:
        raise HTTPException(status_code=400, detail=f"Only {batch.quantity} units remaining in lot {batch.lot_number}")

    mtype = payload.movement_type.upper()
    if mtype not in ("OUT", "ADJUSTMENT"):
        raise HTTPException(status_code=400, detail="movement_type must be OUT or ADJUSTMENT")

    lvl = _get_or_create_level(db, batch.product_id, batch.warehouse_id)
    batch.quantity -= payload.quantity
    lvl.quantity_on_hand = max(0, lvl.quantity_on_hand - payload.quantity)

    unit_price = (
        (batch.product.selling_price if mtype == "OUT" else batch.product.unit_cost)
        if batch.product
        else 0.0
    )
    db.add(
        StockMovement(
            product_id=batch.product_id,
            warehouse_id=batch.warehouse_id,
            movement_type=mtype,
            quantity=-payload.quantity,
            unit_price=unit_price,
            reference=f"LOT-{batch.lot_number}",
            notes=payload.notes or (f"FEFO dispatch from lot {batch.lot_number}" if mtype == "OUT" else f"Expired/damaged write-off from lot {batch.lot_number}"),
        )
    )
    db.commit()
    db.refresh(batch)
    return _serialize_batch(batch)


# --- Cycle Counting & Physical Audit Mode ---
@app.get("/api/audit/bins")
def get_audit_bins(warehouse_id: int = Query(...), db: Session = Depends(get_db)):
    wh = db.query(Warehouse).filter(Warehouse.id == warehouse_id).first()
    if not wh:
        raise HTTPException(status_code=404, detail="Warehouse not found")

    levels = (
        db.query(InventoryLevel)
        .join(Product, InventoryLevel.product_id == Product.id)
        .filter(InventoryLevel.warehouse_id == warehouse_id, Product.is_archived == False)  # noqa: E712
        .order_by(InventoryLevel.bin_location.asc(), Product.sku.asc())
        .all()
    )
    return {
        "warehouse_id": wh.id,
        "warehouse_code": wh.code,
        "warehouse_name": wh.name,
        "bins": [
            {
                "product_id": l.product_id,
                "sku": l.product.sku,
                "product_name": l.product.name,
                "category": l.product.category,
                "bin_location": l.bin_location or "A-01",
                "system_qty": l.quantity_on_hand,
                "reserved_qty": l.reserved_qty,
                "unit_cost": l.product.unit_cost,
            }
            for l in levels
        ],
    }


@app.post("/api/audit/reconcile")
def reconcile_cycle_count(
    payload: CycleCountReconcileRequest,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(require_roles("ADMIN", "WAREHOUSE_MANAGER")),
):
    current_user = _resolve_user(current_user)
    actor = current_user.username if current_user else "System"
    wh = db.query(Warehouse).filter(Warehouse.id == payload.warehouse_id).first()
    if not wh:
        raise HTTPException(status_code=404, detail="Warehouse not found")
    if not payload.counts:
        raise HTTPException(status_code=400, detail="No count entries provided")

    ref = f"AUDIT-{_utcnow().strftime('%Y%m%d-%H%M')}"
    results = []
    variances_found = 0
    net_unit_variance = 0
    net_value_impact = 0.0

    for entry in payload.counts:
        prod = db.query(Product).filter(Product.id == entry.product_id).first()
        if not prod:
            continue
        lvl = _get_or_create_level(db, prod.id, wh.id)
        system_qty = lvl.quantity_on_hand
        variance = entry.counted_qty - system_qty
        if entry.bin_location and entry.bin_location.strip():
            lvl.bin_location = entry.bin_location.strip()

        if variance != 0:
            variances_found += 1
            net_unit_variance += variance
            val_impact = round(variance * prod.unit_cost, 2)
            net_value_impact += val_impact
            lvl.quantity_on_hand = entry.counted_qty
            reason = (entry.reason or payload.audit_reason).strip()
            note_txt = f"{reason}" + (f" — {payload.notes.strip()}" if payload.notes.strip() else "")
            db.add(
                StockMovement(
                    product_id=prod.id,
                    warehouse_id=wh.id,
                    movement_type="ADJUSTMENT",
                    quantity=variance,
                    unit_price=prod.unit_cost,
                    reference=ref,
                    notes=note_txt,
                    performed_by=actor,
                )
            )
            results.append(
                {
                    "product_id": prod.id,
                    "sku": prod.sku,
                    "product_name": prod.name,
                    "bin_location": lvl.bin_location,
                    "system_qty": system_qty,
                    "counted_qty": entry.counted_qty,
                    "variance": variance,
                    "value_impact": val_impact,
                }
            )

    if variances_found > 0:
        _record_audit(
            db,
            current_user,
            action="CYCLE_AUDIT",
            entity_type="audit",
            entity_id=ref,
            summary=f"Posted {variances_found} audit adjustments at {wh.code} (net {net_unit_variance:+d}u, ${net_value_impact:,.2f}) — {payload.audit_reason}",
        )
    db.commit()
    return {
        "reference": ref,
        "warehouse_code": wh.code,
        "items_counted": len(payload.counts),
        "variances_found": variances_found,
        "net_unit_variance": net_unit_variance,
        "net_value_impact": round(net_value_impact, 2),
        "adjustments": results,
    }


# ==============================================================================
# SECURITY, RBAC, USER AUDIT TRAIL & ALERT CENTER
# ==============================================================================

def _get_or_create_alert_config(db: Session) -> AlertConfig:
    cfg = db.query(AlertConfig).first()
    if not cfg:
        cfg = AlertConfig(
            stockout_critical_days=7,
            anomaly_score_threshold=65.0,
            expiry_warning_days=30,
            webhook_url="",
            email_recipients="",
        )
        db.add(cfg)
        db.commit()
        db.refresh(cfg)
    return cfg


@app.post("/api/auth/login", response_model=LoginResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    ensure_default_users(db)
    user = db.query(User).filter(User.username == payload.username.strip().lower()).first()
    if not user or not user.is_active or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid username or password")
    token = create_access_token(user)
    _record_audit(db, user, action="USER_LOGIN", entity_type="user", entity_id=user.username, summary=f"{user.username} ({user.role}) signed in")
    db.commit()
    return LoginResponse(access_token=token, user=UserOut.model_validate(user))


@app.post("/api/auth/firebase", response_model=LoginResponse)
def firebase_login(payload: FirebaseLoginRequest, db: Session = Depends(get_db)):
    """Verify a Firebase Authentication ID token, sync/provision the RBAC user, and return a session token."""
    fb = verify_firebase_id_token(payload.id_token)
    uid = fb["uid"]
    email = fb["email"] or None
    display_name = fb["name"] or (email.split("@")[0] if email else f"user-{uid[:6]}")

    user = db.query(User).filter(User.firebase_uid == uid).first()
    if not user and email:
        user = db.query(User).filter(User.email.ilike(email)).first()
        if user:
            user.firebase_uid = uid

    if not user:
        admin_emails = {
            e.strip().lower()
            for e in os.getenv("FIREBASE_ADMIN_EMAILS", "").split(",")
            if e.strip()
        }
        has_fb_admin = (
            db.query(User)
            .filter(User.firebase_uid != None, User.role == "ADMIN")  # noqa: E711
            .first()
            is not None
        )
        default_role = os.getenv("FIREBASE_DEFAULT_ROLE", "VIEWER").strip().upper()
        if default_role not in ROLES:
            default_role = "VIEWER"
        assigned_role = "ADMIN" if ((email and email.lower() in admin_emails) or not has_fb_admin) else default_role

        base_uname = (email.split("@")[0] if email else f"fb_{uid[:8]}").lower()
        base_uname = "".join(ch for ch in base_uname if ch.isalnum() or ch in ("_", ".", "-"))[:48] or f"fb_{uid[:8]}"
        uname = base_uname
        suffix = 1
        while db.query(User).filter(User.username == uname).first():
            uname = f"{base_uname}{suffix}"
            suffix += 1

        user = User(
            firebase_uid=uid,
            username=uname,
            full_name=display_name,
            email=email,
            role=assigned_role,
            password_hash=hash_password(os.urandom(16).hex()),
            is_active=True,
        )
        db.add(user)
        db.flush()
        _record_audit(
            db,
            user,
            action="FIREBASE_USER_PROVISIONED",
            entity_type="user",
            entity_id=user.username,
            summary=f"Provisioned Firebase user {email or uid} with role {user.role}",
        )

    if not user.is_active:
        raise HTTPException(status_code=403, detail="Your ERP account has been disabled by an administrator")

    token = create_access_token(user)
    _record_audit(
        db,
        user,
        action="FIREBASE_LOGIN",
        entity_type="user",
        entity_id=user.username,
        summary=f"{user.username} ({user.role}) signed in via Firebase Auth",
    )
    db.commit()
    db.refresh(user)
    return LoginResponse(access_token=token, user=UserOut.model_validate(user))


@app.get("/api/auth/me", response_model=Optional[UserOut])
def auth_me(current_user: Optional[User] = Depends(get_optional_user)):
    if not current_user:
        return None
    return UserOut.model_validate(current_user)


@app.get("/api/users", response_model=List[UserOut])
def list_users(db: Session = Depends(get_db)):
    ensure_default_users(db)
    return db.query(User).order_by(User.id.asc()).all()


@app.post("/api/users", response_model=UserOut, status_code=201)
def create_user(
    payload: UserCreate,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(require_roles("ADMIN")),
):
    ensure_default_users(db)
    uname = payload.username.strip().lower()
    if not uname:
        raise HTTPException(status_code=400, detail="Username is required")
    role = payload.role.strip().upper()
    if role not in ROLES:
        raise HTTPException(status_code=400, detail=f"Invalid role. Must be one of: {', '.join(ROLES)}")
    if db.query(User).filter(User.username == uname).first():
        raise HTTPException(status_code=400, detail=f"Username '{uname}' already exists")
    u = User(
        username=uname,
        full_name=payload.full_name.strip(),
        email=payload.email.strip() if payload.email else None,
        role=role,
        password_hash=hash_password(payload.password),
        is_active=True,
    )
    db.add(u)
    db.flush()
    _record_audit(db, current_user, action="USER_CREATED", entity_type="user", entity_id=u.username, summary=f"Created user {u.username} with role {u.role}")
    db.commit()
    db.refresh(u)
    return u


@app.patch("/api/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: int,
    payload: UserUpdate,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(require_roles("ADMIN")),
):
    u = db.query(User).filter(User.id == user_id).first()
    if not u:
        raise HTTPException(status_code=404, detail="User not found")
    updates = payload.model_dump(exclude_unset=True)
    if "role" in updates and updates["role"] is not None:
        role = updates["role"].strip().upper()
        if role not in ROLES:
            raise HTTPException(status_code=400, detail=f"Invalid role. Must be one of: {', '.join(ROLES)}")
        u.role = role
    if "full_name" in updates and updates["full_name"] is not None:
        u.full_name = updates["full_name"].strip()
    if "email" in updates:
        u.email = updates["email"].strip() if updates["email"] else None
    if "is_active" in updates and updates["is_active"] is not None:
        u.is_active = bool(updates["is_active"])
    if "password" in updates and updates["password"]:
        u.password_hash = hash_password(updates["password"])

    _record_audit(db, current_user, action="USER_UPDATED", entity_type="user", entity_id=u.username, summary=f"Updated user {u.username} (role={u.role}, active={u.is_active})")
    db.commit()
    db.refresh(u)
    return u


@app.get("/api/audit-logs", response_model=List[AuditLogOut])
def list_audit_logs(
    action: Optional[str] = Query(default=None),
    username: Optional[str] = Query(default=None),
    limit: int = Query(default=100, le=500),
    db: Session = Depends(get_db),
):
    q = db.query(AuditLog)
    if action and action != "ALL":
        q = q.filter(AuditLog.action == action)
    if username:
        q = q.filter(AuditLog.username.ilike(f"%{username}%"))
    return q.order_by(AuditLog.created_at.desc()).limit(limit).all()


@app.get("/api/alerts/config", response_model=AlertConfigOut)
def get_alert_config(db: Session = Depends(get_db)):
    return _get_or_create_alert_config(db)


@app.put("/api/alerts/config", response_model=AlertConfigOut)
def update_alert_config(
    payload: AlertConfigUpdate,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(require_roles("ADMIN")),
):
    cfg = _get_or_create_alert_config(db)
    for k, v in payload.model_dump(exclude_unset=True).items():
        if v is not None:
            setattr(cfg, k, v.strip() if isinstance(v, str) else v)
    _record_audit(
        db,
        current_user,
        action="ALERT_CONFIG_UPDATED",
        entity_type="alert_config",
        entity_id=str(cfg.id),
        summary=f"Updated alert thresholds (stockout≤{cfg.stockout_critical_days}d, anomaly≥{cfg.anomaly_score_threshold}, expiry≤{cfg.expiry_warning_days}d)",
    )
    db.commit()
    db.refresh(cfg)
    return cfg


@app.get("/api/alerts")
def get_alerts(db: Session = Depends(get_db)):
    cfg = _get_or_create_alert_config(db)
    acks = {a.alert_key: a for a in db.query(AlertAck).all()}
    now = _utcnow()
    alerts = []

    # 1. CRITICAL stockout risks
    recs = compute_reorder_recommendations(db)
    for r in recs:
        if r["risk_level"] == "CRITICAL" or r["days_until_stockout"] <= cfg.stockout_critical_days:
            key = f"stockout:{r['product_id']}"
            ack = acks.get(key)
            alerts.append(
                {
                    "key": key,
                    "severity": "CRITICAL",
                    "category": "STOCKOUT",
                    "title": f"Critical Stockout Risk: {r['sku']}",
                    "detail": f"{r['product_name']} has {r['current_stock']}u left (~{r['days_until_stockout']}d until stockout; lead time {r['lead_time_days']}d).",
                    "target_tab": "forecast",
                    "acknowledged": ack is not None,
                    "acknowledged_by": ack.acknowledged_by if ack else None,
                    "created_at": now.isoformat(),
                }
            )

    # 2. HIGH IsolationForest anomalies
    anoms = detect_anomalies(db)
    for a in anoms:
        if a["severity"] == "HIGH" or a["anomaly_score"] >= cfg.anomaly_score_threshold:
            key = f"anomaly:{a['movement_id']}"
            ack = acks.get(key)
            alerts.append(
                {
                    "key": key,
                    "severity": "HIGH",
                    "category": "ANOMALY",
                    "title": f"ML Anomaly Detected: {a['sku']} (Score {a['anomaly_score']})",
                    "detail": a["explanation"],
                    "target_tab": "intelligence",
                    "acknowledged": ack is not None,
                    "acknowledged_by": ack.acknowledged_by if ack else None,
                    "created_at": a["created_at"],
                }
            )

    # 3. Overdue Purchase Orders
    overdue_pos = (
        db.query(PurchaseOrder)
        .filter(PurchaseOrder.status == "ORDERED", PurchaseOrder.expected_date != None, PurchaseOrder.expected_date < now)  # noqa: E711
        .all()
    )
    for po in overdue_pos:
        days_late = max(1, (now - po.expected_date).days) if po.expected_date else 1
        key = f"overdue_po:{po.id}"
        ack = acks.get(key)
        alerts.append(
            {
                "key": key,
                "severity": "HIGH",
                "category": "OVERDUE_PO",
                "title": f"Overdue Purchase Order: {po.po_number}",
                "detail": f"{po.supplier.name if po.supplier else 'Supplier'} delivery is {days_late} day(s) past expected date.",
                "target_tab": "operations",
                "acknowledged": ack is not None,
                "acknowledged_by": ack.acknowledged_by if ack else None,
                "created_at": (po.expected_date or now).isoformat(),
            }
        )

    # 4. Expired / Expiring-Soon FEFO Lots
    exp_cutoff = now + timedelta(days=cfg.expiry_warning_days)
    exp_batches = (
        db.query(InventoryBatch)
        .filter(InventoryBatch.quantity > 0, InventoryBatch.expiry_date != None, InventoryBatch.expiry_date <= exp_cutoff)  # noqa: E711
        .all()
    )
    for b in exp_batches:
        days_left = (b.expiry_date.date() - now.date()).days if b.expiry_date else 0
        key = f"expiry:{b.id}"
        ack = acks.get(key)
        is_expired = days_left < 0
        alerts.append(
            {
                "key": key,
                "severity": "CRITICAL" if is_expired else "MEDIUM",
                "category": "EXPIRY",
                "title": f"{'Expired' if is_expired else 'Expiring'} Lot: {b.lot_number}",
                "detail": f"{b.product.name if b.product else ''} ({b.quantity}u) {'expired ' + str(abs(days_left)) + 'd ago' if is_expired else 'expires in ' + str(days_left) + 'd'}.",
                "target_tab": "audit",
                "acknowledged": ack is not None,
                "acknowledged_by": ack.acknowledged_by if ack else None,
                "created_at": (b.expiry_date or now).isoformat(),
            }
        )

    sev_rank = {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2}
    alerts.sort(key=lambda x: (1 if x["acknowledged"] else 0, sev_rank.get(x["severity"], 9)))
    unread_count = sum(1 for a in alerts if not a["acknowledged"])
    return {
        "unread_count": unread_count,
        "total_count": len(alerts),
        "alerts": alerts,
    }


@app.post("/api/alerts/{alert_key:path}/acknowledge")
def acknowledge_alert(
    alert_key: str,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    current_user = _resolve_user(current_user)
    actor = current_user.username if current_user else "System"
    existing = db.query(AlertAck).filter(AlertAck.alert_key == alert_key).first()
    if not existing:
        db.add(AlertAck(alert_key=alert_key, acknowledged_by=actor))
        _record_audit(db, current_user, action="ALERT_ACKNOWLEDGED", entity_type="alert", entity_id=alert_key, summary=f"Acknowledged alert {alert_key}")
        db.commit()
    return {"acknowledged": True, "alert_key": alert_key, "acknowledged_by": actor}


@app.post("/api/alerts/dispatch")
def dispatch_alerts(
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(require_roles("ADMIN", "WAREHOUSE_MANAGER", "PROCUREMENT")),
):
    """Send unread CRITICAL/HIGH alerts to configured Webhook URL and/or SMTP email."""
    cfg = _get_or_create_alert_config(db)
    alert_data = get_alerts(db=db)
    active = [a for a in alert_data["alerts"] if not a["acknowledged"]]
    delivery = {"webhook": "not_configured", "email": "not_configured", "alert_count": len(active)}

    if cfg.webhook_url:
        payload_bytes = json.dumps(
            {
                "source": "Enivac ERP Alert Center",
                "unread_count": len(active),
                "alerts": active[:10],
                "text": f"Enivac ERP: {len(active)} active alert(s) require attention.",
            }
        ).encode("utf-8")
        try:
            req = urllib.request.Request(
                cfg.webhook_url,
                data=payload_bytes,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=8) as resp:
                delivery["webhook"] = f"sent (HTTP {resp.status})"
        except Exception as exc:
            delivery["webhook"] = f"error: {exc}"

    smtp_host = os.getenv("SMTP_HOST", "").strip()
    if cfg.email_recipients and smtp_host:
        try:
            msg = EmailMessage()
            msg["Subject"] = f"[Enivac ERP] {len(active)} Active Inventory Alert(s)"
            msg["From"] = os.getenv("SMTP_FROM", "alerts@enivac-erp.local")
            msg["To"] = cfg.email_recipients
            lines = [f"- [{a['severity']}] {a['title']}: {a['detail']}" for a in active[:15]]
            msg.set_content("\n".join(lines) or "No unread alerts.")
            port = int(os.getenv("SMTP_PORT", "587"))
            with smtplib.SMTP(smtp_host, port, timeout=8) as srv:
                srv.starttls()
                smtp_user = os.getenv("SMTP_USER", "")
                smtp_pass = os.getenv("SMTP_PASS", "")
                if smtp_user and smtp_pass:
                    srv.login(smtp_user, smtp_pass)
                srv.send_message(msg)
            delivery["email"] = f"sent to {cfg.email_recipients}"
        except Exception as exc:
            delivery["email"] = f"error: {exc}"
    elif cfg.email_recipients:
        delivery["email"] = "saved (set SMTP_HOST env var to send live emails)"

    _record_audit(
        db,
        current_user,
        action="ALERT_DISPATCHED",
        entity_type="alert",
        entity_id="dispatch",
        summary=f"Dispatched {len(active)} alert(s) — webhook: {delivery['webhook']}, email: {delivery['email']}",
    )
    db.commit()
    return delivery


# ==============================================================================
# EVERYDAY OPERATIONS: RETURNS (RMA), PICK LISTS, BUNDLES/KITS, CURRENCY & TAX
# ==============================================================================

_CURRENCY_SYMBOLS = {
    "USD": "$",
    "LKR": "Rs ",
    "EUR": "€",
    "GBP": "£",
    "INR": "₹",
    "AUD": "A$",
    "CAD": "C$",
    "JPY": "¥",
}


def _get_or_create_settings(db: Session) -> BusinessSettings:
    s = db.query(BusinessSettings).first()
    if not s:
        s = BusinessSettings(
            company_name="Enivac ERP",
            currency_code="USD",
            currency_symbol="$",
            tax_name="VAT",
            default_tax_rate=0.0,
        )
        db.add(s)
        db.commit()
        db.refresh(s)
    return s


@app.get("/api/settings", response_model=BusinessSettingsOut)
def get_business_settings(db: Session = Depends(get_db)):
    return _get_or_create_settings(db)


@app.put("/api/settings", response_model=BusinessSettingsOut)
def update_business_settings(
    payload: BusinessSettingsUpdate,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(require_roles("ADMIN")),
):
    s = _get_or_create_settings(db)
    updates = payload.model_dump(exclude_unset=True)
    if "currency_code" in updates and updates["currency_code"]:
        code = updates["currency_code"].strip().upper()
        s.currency_code = code
        if not updates.get("currency_symbol"):
            s.currency_symbol = _CURRENCY_SYMBOLS.get(code, code + " ")
    if "currency_symbol" in updates and updates["currency_symbol"]:
        s.currency_symbol = updates["currency_symbol"]
    if "company_name" in updates and updates["company_name"]:
        s.company_name = updates["company_name"].strip()
    if "tax_name" in updates and updates["tax_name"] is not None:
        s.tax_name = updates["tax_name"].strip() or "Tax"
    if "default_tax_rate" in updates and updates["default_tax_rate"] is not None:
        s.default_tax_rate = round(float(updates["default_tax_rate"]), 2)

    _record_audit(
        db,
        current_user,
        action="SETTINGS_UPDATED",
        entity_type="settings",
        entity_id=str(s.id),
        summary=f"Updated currency to {s.currency_code} ({s.currency_symbol}) and {s.tax_name} to {s.default_tax_rate}%",
    )
    db.commit()
    db.refresh(s)
    return s


# --- Pick & Pack List (Bin-Sorted Warehouse Checklist) ---
@app.get("/api/sales-orders/{so_id}/pick-list")
def get_sales_order_pick_list(so_id: int, db: Session = Depends(get_db)):
    so = db.query(SalesOrder).filter(SalesOrder.id == so_id).first()
    if not so:
        raise HTTPException(status_code=404, detail="Sales order not found")

    pick_items = []
    for it in so.items:
        lvl = (
            db.query(InventoryLevel)
            .filter(InventoryLevel.product_id == it.product_id, InventoryLevel.warehouse_id == so.warehouse_id)
            .first()
        )
        bin_loc = (lvl.bin_location if lvl and lvl.bin_location else "UNASSIGNED").upper()
        on_hand = lvl.quantity_on_hand if lvl else 0

        # Suggest earliest-expiring FEFO batch if tracked
        batches = (
            db.query(InventoryBatch)
            .filter(
                InventoryBatch.product_id == it.product_id,
                InventoryBatch.warehouse_id == so.warehouse_id,
                InventoryBatch.quantity > 0,
            )
            .all()
        )
        batches.sort(key=lambda b: (b.expiry_date is None, b.expiry_date or datetime.max, b.received_at))
        fefo_lot = batches[0].lot_number if batches else None
        fefo_expiry = batches[0].expiry_date.strftime("%Y-%m-%d") if (batches and batches[0].expiry_date) else None

        pick_items.append(
            {
                "product_id": it.product_id,
                "sku": it.product.sku if it.product else "",
                "product_name": it.product.name if it.product else "",
                "bin_location": bin_loc,
                "pick_qty": it.quantity,
                "on_hand_qty": on_hand,
                "fefo_lot": fefo_lot,
                "fefo_expiry": fefo_expiry,
            }
        )

    # Sort by bin_location ASC so staff walk A-01 -> B-04 -> C-02 in one straight pass
    pick_items.sort(key=lambda x: (x["bin_location"], x["sku"]))
    return {
        "so_id": so.id,
        "so_number": so.so_number,
        "status": so.status,
        "customer_name": so.customer.name if so.customer else "",
        "warehouse_code": so.warehouse.code if so.warehouse else "",
        "warehouse_name": so.warehouse.name if so.warehouse else "",
        "due_date": so.due_date.strftime("%Y-%m-%d") if so.due_date else None,
        "total_units": sum(x["pick_qty"] for x in pick_items),
        "items": pick_items,
    }


# --- Returns & Damaged Goods (RMA) ---
def _serialize_rma(r: ReturnOrder) -> ReturnOut:
    return ReturnOut(
        id=r.id,
        rma_number=r.rma_number,
        return_type=r.return_type,
        party_name=r.party_name,
        product_id=r.product_id,
        product_sku=r.product.sku if r.product else "",
        product_name=r.product.name if r.product else "",
        warehouse_id=r.warehouse_id,
        warehouse_name=r.warehouse.name if r.warehouse else "",
        warehouse_code=r.warehouse.code if r.warehouse else "",
        quantity=r.quantity,
        unit_amount=r.unit_amount,
        credit_amount=r.credit_amount,
        disposition=r.disposition,
        reason=r.reason or "",
        reference=r.reference or "",
        status=r.status,
        performed_by=r.performed_by or "System",
        created_at=r.created_at,
    )


@app.get("/api/returns")
def list_returns(db: Session = Depends(get_db)):
    rows = db.query(ReturnOrder).order_by(ReturnOrder.created_at.desc()).all()
    items = [_serialize_rma(r) for r in rows]
    return {
        "summary": {
            "total_rmas": len(items),
            "restocked_units": sum(r.quantity for r in items if r.disposition == "RESTOCK" and r.return_type == "CUSTOMER"),
            "damaged_units": sum(r.quantity for r in items if r.disposition == "DAMAGED"),
            "total_credits_issued": round(sum(r.credit_amount for r in items), 2),
        },
        "items": items,
    }


@app.post("/api/returns", response_model=ReturnOut, status_code=201)
def create_return(
    payload: ReturnCreate,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(require_roles("ADMIN", "WAREHOUSE_MANAGER", "PROCUREMENT")),
):
    current_user = _resolve_user(current_user)
    actor = current_user.username if current_user else "System"

    prod = db.query(Product).filter(Product.id == payload.product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")
    wh = db.query(Warehouse).filter(Warehouse.id == payload.warehouse_id).first()
    if not wh:
        raise HTTPException(status_code=404, detail="Warehouse not found")

    rtype = payload.return_type.strip().upper()
    if rtype not in ("CUSTOMER", "SUPPLIER"):
        raise HTTPException(status_code=400, detail="return_type must be CUSTOMER or SUPPLIER")
    disp = payload.disposition.strip().upper()
    if disp not in ("RESTOCK", "DAMAGED"):
        raise HTTPException(status_code=400, detail="disposition must be RESTOCK or DAMAGED")

    unit_amt = payload.unit_amount if payload.unit_amount is not None else (
        prod.selling_price if rtype == "CUSTOMER" else prod.unit_cost
    )
    credit_amt = round(unit_amt * payload.quantity, 2)

    count = db.query(ReturnOrder).count() + 1
    rma_num = f"RMA-{_utcnow().strftime('%Y%m%d')}-{count:03d}"
    while db.query(ReturnOrder).filter(ReturnOrder.rma_number == rma_num).first():
        count += 1
        rma_num = f"RMA-{_utcnow().strftime('%Y%m%d')}-{count:03d}"

    lvl = _get_or_create_level(db, prod.id, wh.id)

    if rtype == "CUSTOMER":
        if disp == "RESTOCK":
            lvl.quantity_on_hand += payload.quantity
            db.add(
                StockMovement(
                    product_id=prod.id,
                    warehouse_id=wh.id,
                    movement_type="IN",
                    quantity=payload.quantity,
                    unit_price=unit_amt,
                    reference=rma_num,
                    notes=f"Customer return restocked ({payload.party_name}): {payload.reason}".strip(),
                    performed_by=actor,
                )
            )
        else:
            # Damaged customer return: credit issued, item written off (not added to sellable stock)
            db.add(
                StockMovement(
                    product_id=prod.id,
                    warehouse_id=wh.id,
                    movement_type="ADJUSTMENT",
                    quantity=0,
                    unit_price=prod.unit_cost,
                    reference=rma_num,
                    notes=f"Customer return written off as DAMAGED ({payload.party_name}): {payload.reason}".strip(),
                    performed_by=actor,
                )
            )
    else:
        # SUPPLIER return: deduct stock sent back to supplier
        if lvl.quantity_on_hand < payload.quantity:
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient stock in {wh.name} ({lvl.quantity_on_hand} available) for supplier return",
            )
        lvl.quantity_on_hand -= payload.quantity
        db.add(
            StockMovement(
                product_id=prod.id,
                warehouse_id=wh.id,
                movement_type="ADJUSTMENT",
                quantity=-payload.quantity,
                unit_price=unit_amt,
                reference=rma_num,
                notes=f"Supplier return ({disp}) to {payload.party_name}: {payload.reason}".strip(),
                performed_by=actor,
            )
        )

    rma = ReturnOrder(
        rma_number=rma_num,
        return_type=rtype,
        party_name=payload.party_name.strip(),
        product_id=prod.id,
        warehouse_id=wh.id,
        quantity=payload.quantity,
        unit_amount=round(unit_amt, 2),
        credit_amount=credit_amt,
        disposition=disp,
        reason=payload.reason.strip(),
        reference=payload.reference.strip(),
        status="COMPLETED",
        performed_by=actor,
    )
    db.add(rma)
    _record_audit(
        db,
        current_user,
        action="RMA_CREATED",
        entity_type="return",
        entity_id=rma_num,
        summary=f"{rtype} RMA {rma_num}: {payload.quantity}× {prod.sku} ({disp}, credit ${credit_amt:,.2f})",
    )
    db.commit()
    db.refresh(rma)
    return _serialize_rma(rma)


# --- Product Bundles / Kits ---
def _serialize_bundle(b: ProductBundle) -> BundleOut:
    items_out = []
    comp_cost = 0.0
    sep_retail = 0.0
    buildable: Optional[int] = None

    for it in b.items:
        p = it.product
        stock = sum(max(0, l.quantity_on_hand - l.reserved_qty) for l in p.inventory_levels) if p else 0
        possible = stock // max(1, it.quantity)
        buildable = possible if buildable is None else min(buildable, possible)
        u_cost = p.unit_cost if p else 0.0
        s_price = p.selling_price if p else 0.0
        comp_cost += u_cost * it.quantity
        sep_retail += s_price * it.quantity
        items_out.append(
            BundleItemOut(
                id=it.id,
                product_id=it.product_id,
                product_sku=p.sku if p else "",
                product_name=p.name if p else "",
                quantity=it.quantity,
                unit_cost=u_cost,
                selling_price=s_price,
                total_stock=stock,
            )
        )

    return BundleOut(
        id=b.id,
        sku=b.sku,
        name=b.name,
        description=b.description or "",
        bundle_price=b.bundle_price,
        component_cost_total=round(comp_cost, 2),
        separate_retail_total=round(sep_retail, 2),
        buildable_qty=buildable if buildable is not None else 0,
        items=items_out,
    )


@app.get("/api/bundles", response_model=List[BundleOut])
def list_bundles(db: Session = Depends(get_db)):
    rows = (
        db.query(ProductBundle)
        .filter(ProductBundle.is_archived == False)  # noqa: E712
        .order_by(ProductBundle.sku.asc())
        .all()
    )
    return [_serialize_bundle(b) for b in rows]


@app.post("/api/bundles", response_model=BundleOut, status_code=201)
def create_bundle(
    payload: BundleCreate,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(require_roles("ADMIN", "WAREHOUSE_MANAGER", "PROCUREMENT")),
):
    sku = payload.sku.strip().upper()
    if db.query(ProductBundle).filter(ProductBundle.sku == sku).first():
        raise HTTPException(status_code=400, detail=f"Bundle SKU '{sku}' already exists")
    if not payload.items:
        raise HTTPException(status_code=400, detail="Bundle must include at least one component product")

    b = ProductBundle(
        sku=sku,
        name=payload.name.strip(),
        description=payload.description.strip(),
        bundle_price=round(payload.bundle_price, 2),
        is_archived=False,
    )
    db.add(b)
    db.flush()

    for it in payload.items:
        prod = db.query(Product).filter(Product.id == it.product_id).first()
        if not prod:
            raise HTTPException(status_code=404, detail=f"Component product {it.product_id} not found")
        db.add(ProductBundleItem(bundle_id=b.id, product_id=prod.id, quantity=it.quantity))

    _record_audit(db, current_user, action="BUNDLE_CREATED", entity_type="bundle", entity_id=b.sku, summary=f"Created kit {b.sku} ({b.name}) with {len(payload.items)} components")
    db.commit()
    db.refresh(b)
    return _serialize_bundle(b)


@app.delete("/api/bundles/{bundle_id}")
def archive_bundle(
    bundle_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(require_roles("ADMIN", "WAREHOUSE_MANAGER", "PROCUREMENT")),
):
    b = db.query(ProductBundle).filter(ProductBundle.id == bundle_id).first()
    if not b:
        raise HTTPException(status_code=404, detail="Bundle not found")
    b.is_archived = True
    _record_audit(db, current_user, action="BUNDLE_ARCHIVED", entity_type="bundle", entity_id=b.sku, summary=f"Archived bundle {b.sku}")
    db.commit()
    return {"archived": True, "id": bundle_id}


@app.post("/api/bundles/{bundle_id}/sell")
def sell_bundle(
    bundle_id: int,
    payload: BundleSellRequest,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(require_roles("ADMIN", "WAREHOUSE_MANAGER", "PROCUREMENT")),
):
    """Sell N kits from a warehouse, automatically deducting every component SKU."""
    current_user = _resolve_user(current_user)
    actor = current_user.username if current_user else "System"

    b = db.query(ProductBundle).filter(ProductBundle.id == bundle_id, ProductBundle.is_archived == False).first()  # noqa: E712
    if not b:
        raise HTTPException(status_code=404, detail="Bundle not found")
    wh = db.query(Warehouse).filter(Warehouse.id == payload.warehouse_id).first()
    if not wh:
        raise HTTPException(status_code=404, detail="Warehouse not found")

    # Validate stock for all components first
    for it in b.items:
        need = it.quantity * payload.quantity
        lvl = _get_or_create_level(db, it.product_id, wh.id)
        avail = lvl.quantity_on_hand - lvl.reserved_qty
        if avail < need:
            sku = it.product.sku if it.product else str(it.product_id)
            raise HTTPException(
                status_code=400,
                detail=f"Not enough {sku} in {wh.name} ({avail} available, {need} needed for {payload.quantity} kit(s))",
            )

    ref = f"KIT-{b.sku}-{_utcnow().strftime('%Y%m%d%H%M')}"
    total_retail = sum((it.product.selling_price if it.product else 0.0) * it.quantity for it in b.items) or 1.0
    deducted = []

    for it in b.items:
        need = it.quantity * payload.quantity
        lvl = _get_or_create_level(db, it.product_id, wh.id)
        lvl.quantity_on_hand -= need
        _deduct_batches_fefo(db, it.product_id, wh.id, need)
        # Allocate proportional unit price from bundle_price
        comp_share = ((it.product.selling_price if it.product else 0.0) * it.quantity) / total_retail
        alloc_unit_price = round((b.bundle_price * comp_share) / max(1, it.quantity), 2)
        db.add(
            StockMovement(
                product_id=it.product_id,
                warehouse_id=wh.id,
                movement_type="OUT",
                quantity=-need,
                unit_price=alloc_unit_price,
                reference=ref,
                notes=f"Kit sale: {payload.quantity}× {b.name}" + (f" ({payload.customer_name})" if payload.customer_name else ""),
                performed_by=actor,
            )
        )
        deducted.append({"sku": it.product.sku if it.product else "", "quantity_deducted": need})

    total_sale = round(b.bundle_price * payload.quantity, 2)
    _record_audit(
        db,
        current_user,
        action="BUNDLE_SOLD",
        entity_type="bundle",
        entity_id=b.sku,
        summary=f"Sold {payload.quantity}× {b.name} from {wh.code} (${total_sale:,.2f}) — deducted {len(deducted)} component SKUs",
    )
    db.commit()
    return {
        "reference": ref,
        "bundle_sku": b.sku,
        "bundle_name": b.name,
        "kits_sold": payload.quantity,
        "total_amount": total_sale,
        "deducted_components": deducted,
    }


# ==============================================================================
# SMARTER BUSINESS INSIGHTS (PROFIT & MARGIN, EXECUTIVE DIGEST, SUPPLIER PRICES)
# ==============================================================================

@app.get("/api/insights/profitability")
def get_profitability(
    days: int = Query(default=90, ge=7, le=365),
    db: Session = Depends(get_db),
):
    return compute_profitability(db, lookback_days=days)


@app.get("/api/insights/executive-summary")
def get_executive_summary(
    period: str = Query(default="daily"),
    db: Session = Depends(get_db),
):
    return compute_executive_summary(db, period=period)


@app.post("/api/insights/executive-summary/email")
def email_executive_summary(
    period: str = Query(default="daily"),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(require_roles("ADMIN", "WAREHOUSE_MANAGER", "PROCUREMENT")),
):
    digest = compute_executive_summary(db, period=period)
    cfg = _get_or_create_alert_config(db)
    settings = _get_or_create_settings(db)
    sym = settings.currency_symbol
    smtp_host = os.getenv("SMTP_HOST", "").strip()
    status = "no_recipients"

    if cfg.email_recipients and smtp_host:
        try:
            msg = EmailMessage()
            msg["Subject"] = f"[{settings.company_name}] {digest['period_label']}"
            msg["From"] = os.getenv("SMTP_FROM", "digest@enivac-erp.local")
            msg["To"] = cfg.email_recipients
            k = digest["kpis"]
            lines = [
                f"{digest['period_label']} ({digest['generated_at'][:10]})",
                f"Sales: {sym}{k['revenue']:,.2f} | Net Profit: {sym}{k['net_profit']:,.2f} ({k['margin_pct']}%) | Units Sold: {k['units_sold']}",
                f"Critical Stockouts: {k['critical_stockouts']} | Pending Deliveries: {k['pending_deliveries']} | High Anomalies: {k['high_anomalies_30d']}",
                "",
                "Top 5 Movers:",
            ]
            for m in digest["top_movers"]:
                lines.append(f"  - {m['sku']} {m['product_name']}: {m['units_sold']}u ({sym}{m['revenue']:,.2f})")
            msg.set_content("\n".join(lines))
            port = int(os.getenv("SMTP_PORT", "587"))
            with smtplib.SMTP(smtp_host, port, timeout=8) as srv:
                srv.starttls()
                u, p = os.getenv("SMTP_USER", ""), os.getenv("SMTP_PASS", "")
                if u and p:
                    srv.login(u, p)
                srv.send_message(msg)
            status = f"sent to {cfg.email_recipients}"
        except Exception as exc:
            status = f"error: {exc}"
    elif cfg.email_recipients:
        status = f"ready for {cfg.email_recipients} (set SMTP_HOST env var to send live email)"
    else:
        status = "configure email recipients under Governance → Alert Thresholds"

    _record_audit(
        db,
        current_user,
        action="EXECUTIVE_DIGEST_SENT",
        entity_type="report",
        entity_id=digest["period"],
        summary=f"Triggered {digest['period_label']} email ({status})",
    )
    db.commit()
    return {"status": status, "period": digest["period"]}


@app.get("/api/insights/supplier-prices")
def get_supplier_price_history(db: Session = Depends(get_db)):
    return compute_supplier_price_history(db)


# ==============================================================================
# INTEGRATIONS (SHOPIFY / WOOCOMMERCE) & AUTOMATED BACKUPS
# ==============================================================================

def _serialize_store(st: StoreIntegration) -> StoreIntegrationOut:
    return StoreIntegrationOut(
        id=st.id,
        platform=st.platform,
        store_name=st.store_name,
        store_url=st.store_url,
        has_credentials=bool(st.api_key),
        default_warehouse_id=st.default_warehouse_id,
        warehouse_code=st.warehouse.code if st.warehouse else "",
        auto_sync_enabled=bool(st.auto_sync_enabled),
        last_synced_at=st.last_synced_at,
        last_sync_status=st.last_sync_status or "Not synced yet",
        created_at=st.created_at,
    )


@app.get("/api/integrations", response_model=List[StoreIntegrationOut])
def list_integrations(db: Session = Depends(get_db)):
    rows = db.query(StoreIntegration).order_by(StoreIntegration.created_at.desc()).all()
    return [_serialize_store(r) for r in rows]


@app.post("/api/integrations", response_model=StoreIntegrationOut, status_code=201)
def create_integration(
    payload: StoreIntegrationCreate,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(require_roles("ADMIN", "WAREHOUSE_MANAGER")),
):
    plat = payload.platform.strip().upper()
    if plat not in ("SHOPIFY", "WOOCOMMERCE"):
        raise HTTPException(status_code=400, detail="Platform must be SHOPIFY or WOOCOMMERCE")
    st = StoreIntegration(
        platform=plat,
        store_name=payload.store_name.strip(),
        store_url=payload.store_url.strip(),
        api_key=payload.api_key.strip(),
        api_secret=payload.api_secret.strip(),
        default_warehouse_id=payload.default_warehouse_id,
        auto_sync_enabled=payload.auto_sync_enabled,
        last_sync_status="Connected — ready to sync",
    )
    db.add(st)
    db.flush()
    _record_audit(db, current_user, action="STORE_CONNECTED", entity_type="integration", entity_id=str(st.id), summary=f"Connected {plat} store '{st.store_name}'")
    db.commit()
    db.refresh(st)
    return _serialize_store(st)


@app.delete("/api/integrations/{integration_id}")
def delete_integration(
    integration_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(require_roles("ADMIN")),
):
    st = db.query(StoreIntegration).filter(StoreIntegration.id == integration_id).first()
    if not st:
        raise HTTPException(status_code=404, detail="Integration not found")
    name = st.store_name
    db.delete(st)
    _record_audit(db, current_user, action="STORE_REMOVED", entity_type="integration", entity_id=str(integration_id), summary=f"Removed store connection '{name}'")
    db.commit()
    return {"deleted": True, "id": integration_id}


@app.post("/api/integrations/{integration_id}/pull-orders")
def trigger_pull_orders(
    integration_id: int,
    simulate: bool = Query(default=False),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(require_roles("ADMIN", "WAREHOUSE_MANAGER", "PROCUREMENT")),
):
    st = db.query(StoreIntegration).filter(StoreIntegration.id == integration_id).first()
    if not st:
        raise HTTPException(status_code=404, detail="Integration not found")
    try:
        res = pull_store_orders(db, st, simulate=simulate)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Store API error: {exc}") from exc
    _record_audit(db, current_user, action="STORE_PULL_ORDERS", entity_type="integration", entity_id=str(st.id), summary=f"{st.store_name}: {res.get('status')}")
    db.commit()
    return res


@app.post("/api/integrations/{integration_id}/push-stock")
def trigger_push_stock(
    integration_id: int,
    simulate: bool = Query(default=False),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(require_roles("ADMIN", "WAREHOUSE_MANAGER", "PROCUREMENT")),
):
    st = db.query(StoreIntegration).filter(StoreIntegration.id == integration_id).first()
    if not st:
        raise HTTPException(status_code=404, detail="Integration not found")
    res = push_stock_to_store(db, st, simulate=simulate)
    _record_audit(db, current_user, action="STORE_PUSH_STOCK", entity_type="integration", entity_id=str(st.id), summary=f"{st.store_name}: {res.get('status')}")
    db.commit()
    return res


@app.get("/api/backup/summary")
def backup_summary(db: Session = Depends(get_db)):
    return get_backup_summary(db)


@app.get("/api/backup/export")
def export_full_backup(
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    zip_bytes = build_full_backup_zip(db)
    fname = f"enivac_erp_backup_{_utcnow().strftime('%Y%m%d_%H%M')}.zip"
    _record_audit(db, current_user, action="BACKUP_EXPORTED", entity_type="backup", entity_id=fname, summary=f"Downloaded full JSON/CSV ZIP backup ({len(zip_bytes):,} bytes)")
    db.commit()
    return Response(
        content=zip_bytes,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )
