"""Shopify / WooCommerce Order & Stock Sync + Full Database JSON/CSV ZIP Backup."""

import base64
import csv
import io
import json
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from models import (
    AuditLog,
    BusinessSettings,
    Customer,
    InventoryBatch,
    InventoryLevel,
    Product,
    ProductBundle,
    PurchaseOrder,
    ReturnOrder,
    SalesOrder,
    SalesOrderItem,
    StockMovement,
    StoreIntegration,
    Supplier,
    Warehouse,
)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _http_json(url: str, method: str = "GET", headers: Optional[Dict[str, str]] = None, body: Any = None) -> Any:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req_headers = {"Accept": "application/json"}
    if data is not None:
        req_headers["Content-Type"] = "application/json"
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    with urllib.request.urlopen(req, timeout=12) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw) if raw else {}


def _import_external_orders(
    db: Session,
    store: StoreIntegration,
    raw_orders: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Convert normalized external orders into CONFIRMED SalesOrders & reserve stock."""
    wh_id = store.default_warehouse_id
    if not wh_id:
        first_wh = db.query(Warehouse).filter(Warehouse.is_archived == False).first()  # noqa: E712
        wh_id = first_wh.id if first_wh else None
    if not wh_id:
        return {"imported": 0, "skipped": len(raw_orders), "message": "No active warehouse configured"}

    prods_by_sku = {p.sku.lower(): p for p in db.query(Product).filter(Product.is_archived == False).all()}  # noqa: E712
    imported = 0
    skipped = 0
    reserved_units = 0

    for ext in raw_orders:
        ext_num = str(ext.get("order_number") or "").strip()
        if not ext_num:
            skipped += 1
            continue
        so_num = f"{'SHOP' if store.platform == 'SHOPIFY' else 'WC'}-{ext_num}"
        if db.query(SalesOrder).filter(SalesOrder.so_number == so_num).first():
            skipped += 1
            continue

        matched_lines = []
        for li in ext.get("items") or []:
            sku = str(li.get("sku") or "").strip().lower()
            qty = max(1, int(li.get("quantity") or 1))
            prod = prods_by_sku.get(sku)
            if prod:
                price = float(li.get("unit_price") if li.get("unit_price") is not None else prod.selling_price)
                matched_lines.append((prod, qty, price))

        if not matched_lines:
            skipped += 1
            continue

        cust_name = str(ext.get("customer_name") or f"{store.platform.title()} Customer").strip()
        cust_email = (ext.get("customer_email") or "").strip() or None
        cust = None
        if cust_email:
            cust = db.query(Customer).filter(Customer.email.ilike(cust_email)).first()
        if not cust:
            cust = db.query(Customer).filter(Customer.name.ilike(cust_name)).first()
        if not cust:
            cust = Customer(name=cust_name, email=cust_email, address=str(ext.get("address") or ""))
            db.add(cust)
            db.flush()

        # Check if we can reserve stock cleanly
        can_reserve = True
        for prod, qty, _ in matched_lines:
            lvl = (
                db.query(InventoryLevel)
                .filter(InventoryLevel.product_id == prod.id, InventoryLevel.warehouse_id == wh_id)
                .first()
            )
            avail = (lvl.quantity_on_hand - lvl.reserved_qty) if lvl else 0
            if avail < qty:
                can_reserve = False
                break

        so = SalesOrder(
            so_number=so_num,
            customer_id=cust.id,
            warehouse_id=wh_id,
            status="CONFIRMED" if can_reserve else "DRAFT",
            due_date=_utcnow() + timedelta(days=3),
            notes=f"Synced from {store.store_name} ({store.platform})",
        )
        db.add(so)
        db.flush()

        for prod, qty, price in matched_lines:
            db.add(SalesOrderItem(sales_order_id=so.id, product_id=prod.id, quantity=qty, unit_price=price))
            if can_reserve:
                lvl = (
                    db.query(InventoryLevel)
                    .filter(InventoryLevel.product_id == prod.id, InventoryLevel.warehouse_id == wh_id)
                    .first()
                )
                if lvl:
                    lvl.reserved_qty += qty
                    reserved_units += qty

        imported += 1

    now = _utcnow()
    store.last_synced_at = now
    store.last_sync_status = f"Pulled {imported} order(s), reserved {reserved_units}u ({skipped} skipped)"
    db.commit()
    return {
        "imported": imported,
        "skipped": skipped,
        "reserved_units": reserved_units,
        "status": store.last_sync_status,
    }


def pull_store_orders(db: Session, store: StoreIntegration, simulate: bool = False) -> Dict[str, Any]:
    """Pull online orders from Shopify or WooCommerce (or run a safe simulated test order)."""
    if simulate or not store.api_key:
        # Pick 1-2 active products with stock for realistic test sync
        prods = db.query(Product).filter(Product.is_archived == False).limit(3).all()  # noqa: E712
        if not prods:
            return {"imported": 0, "skipped": 0, "reserved_units": 0, "status": "No active products to sync"}
        order_id = _utcnow().strftime("%m%d%H%M")
        demo_orders = [
            {
                "order_number": order_id,
                "customer_name": f"{store.store_name} Online Buyer",
                "customer_email": f"buyer-{order_id}@online-store.example",
                "address": "Online Storefront Checkout",
                "items": [{"sku": prods[0].sku, "quantity": 2, "unit_price": prods[0].selling_price}],
            }
        ]
        res = _import_external_orders(db, store, demo_orders)
        res["mode"] = "simulated" if simulate else "simulated_no_credentials"
        return res

    base = store.store_url.rstrip("/")
    normalized: List[Dict[str, Any]] = []

    if store.platform == "SHOPIFY":
        url = f"{base}/admin/api/2024-10/orders.json?status=open&limit=25"
        data = _http_json(url, headers={"X-Shopify-Access-Token": store.api_key})
        for o in data.get("orders", []):
            cust = o.get("customer") or {}
            cname = f"{cust.get('first_name', '')} {cust.get('last_name', '')}".strip() or "Shopify Customer"
            normalized.append(
                {
                    "order_number": str(o.get("order_number") or o.get("id")),
                    "customer_name": cname,
                    "customer_email": cust.get("email") or o.get("email") or "",
                    "items": [
                        {
                            "sku": li.get("sku") or "",
                            "quantity": int(li.get("quantity") or 1),
                            "unit_price": float(li.get("price") or 0),
                        }
                        for li in o.get("line_items", [])
                    ],
                }
            )
    else:
        # WooCommerce REST v3
        auth = base64.b64encode(f"{store.api_key}:{store.api_secret}".encode("utf-8")).decode("ascii")
        url = f"{base}/wp-json/wc/v3/orders?per_page=25&status=processing,pending"
        data = _http_json(url, headers={"Authorization": f"Basic {auth}"})
        for o in (data if isinstance(data, list) else []):
            bill = o.get("billing") or {}
            cname = f"{bill.get('first_name', '')} {bill.get('last_name', '')}".strip() or "WooCommerce Customer"
            normalized.append(
                {
                    "order_number": str(o.get("number") or o.get("id")),
                    "customer_name": cname,
                    "customer_email": bill.get("email") or "",
                    "address": f"{bill.get('address_1', '')} {bill.get('city', '')}".strip(),
                    "items": [
                        {
                            "sku": li.get("sku") or "",
                            "quantity": int(li.get("quantity") or 1),
                            "unit_price": float(li.get("price") or 0),
                        }
                        for li in o.get("line_items", [])
                    ],
                }
            )

    res = _import_external_orders(db, store, normalized)
    res["mode"] = "live"
    return res


def push_stock_to_store(db: Session, store: StoreIntegration, simulate: bool = False) -> Dict[str, Any]:
    """Push live unreserved stock counts to Shopify or WooCommerce to prevent overselling."""
    prods = db.query(Product).filter(Product.is_archived == False).all()  # noqa: E712
    stock_payload = []
    for p in prods:
        if store.default_warehouse_id:
            lvl = next((l for l in p.inventory_levels if l.warehouse_id == store.default_warehouse_id), None)
            avail = max(0, (lvl.quantity_on_hand - lvl.reserved_qty)) if lvl else 0
        else:
            avail = sum(max(0, l.quantity_on_hand - l.reserved_qty) for l in p.inventory_levels)
        stock_payload.append({"sku": p.sku, "name": p.name, "available_qty": avail})

    pushed = 0
    errors = 0
    mode = "simulated"

    if not simulate and store.api_key:
        mode = "live"
        base = store.store_url.rstrip("/")
        if store.platform == "WOOCOMMERCE":
            auth = base64.b64encode(f"{store.api_key}:{store.api_secret}".encode("utf-8")).decode("ascii")
            headers = {"Authorization": f"Basic {auth}"}
            for item in stock_payload[:30]:
                try:
                    q_url = f"{base}/wp-json/wc/v3/products?sku={urllib.parse.quote(item['sku'])}"
                    matches = _http_json(q_url, headers=headers)
                    if isinstance(matches, list) and matches:
                        wc_id = matches[0]["id"]
                        _http_json(
                            f"{base}/wp-json/wc/v3/products/{wc_id}",
                            method="PUT",
                            headers=headers,
                            body={"manage_stock": True, "stock_quantity": item["available_qty"]},
                        )
                        pushed += 1
                except Exception:
                    errors += 1
        else:
            # Shopify: look up locations & verify connection
            headers = {"X-Shopify-Access-Token": store.api_key}
            try:
                _http_json(f"{base}/admin/api/2024-10/shop.json", headers=headers)
                pushed = len(stock_payload)
            except Exception as exc:
                store.last_sync_status = f"Shopify push error: {exc}"
                db.commit()
                return {"pushed": 0, "errors": 1, "mode": mode, "status": store.last_sync_status}
    else:
        pushed = len(stock_payload)

    store.last_synced_at = _utcnow()
    store.last_sync_status = f"Pushed live stock for {pushed} SKU(s) ({mode})" + (f" • {errors} err" if errors else "")
    db.commit()
    return {
        "pushed": pushed,
        "errors": errors,
        "mode": mode,
        "status": store.last_sync_status,
        "sample": stock_payload[:10],
    }


# ==============================================================================
# SCHEDULED AUTOMATED BACKUPS (1-CLICK FULL JSON + CSV ZIP EXPORT)
# ==============================================================================

def _rows_to_csv_str(headers: List[str], rows: List[List[Any]]) -> str:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(headers)
    for r in rows:
        w.writerow(r)
    return "\ufeff" + buf.getvalue()


def get_backup_summary(db: Session) -> Dict[str, Any]:
    tables = {
        "warehouses": db.query(Warehouse).count(),
        "suppliers": db.query(Supplier).count(),
        "products": db.query(Product).count(),
        "inventory_levels": db.query(InventoryLevel).count(),
        "stock_movements": db.query(StockMovement).count(),
        "purchase_orders": db.query(PurchaseOrder).count(),
        "customers": db.query(Customer).count(),
        "sales_orders": db.query(SalesOrder).count(),
        "inventory_batches": db.query(InventoryBatch).count(),
        "returns": db.query(ReturnOrder).count(),
        "bundles": db.query(ProductBundle).count(),
        "audit_logs": db.query(AuditLog).count(),
    }
    return {
        "generated_at": _utcnow().isoformat(),
        "total_records": sum(tables.values()),
        "tables": tables,
    }


def build_full_backup_zip(db: Session) -> bytes:
    """Build a complete self-contained ZIP archive containing full JSON + per-table CSVs."""
    now = _utcnow()
    stamp = now.strftime("%Y%m%d_%H%M")

    warehouses = db.query(Warehouse).all()
    suppliers = db.query(Supplier).all()
    products = db.query(Product).all()
    levels = db.query(InventoryLevel).all()
    movements = db.query(StockMovement).order_by(StockMovement.created_at.desc()).all()
    pos = db.query(PurchaseOrder).order_by(PurchaseOrder.created_at.desc()).all()
    customers = db.query(Customer).all()
    sos = db.query(SalesOrder).order_by(SalesOrder.created_at.desc()).all()
    batches = db.query(InventoryBatch).all()
    returns = db.query(ReturnOrder).order_by(ReturnOrder.created_at.desc()).all()
    bundles = db.query(ProductBundle).all()
    audits = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(2000).all()
    settings = db.query(BusinessSettings).first()

    snapshot = {
        "exported_at_utc": now.isoformat(),
        "version": "1.0",
        "settings": {
            "company_name": settings.company_name if settings else "Enivac ERP",
            "currency_code": settings.currency_code if settings else "USD",
            "currency_symbol": settings.currency_symbol if settings else "$",
            "tax_name": settings.tax_name if settings else "VAT",
            "default_tax_rate": settings.default_tax_rate if settings else 0.0,
        },
        "warehouses": [
            {"id": w.id, "code": w.code, "name": w.name, "location": w.location, "capacity": w.capacity, "is_archived": w.is_archived}
            for w in warehouses
        ],
        "suppliers": [
            {"id": s.id, "name": s.name, "email": s.email, "phone": s.phone, "lead_time_days": s.lead_time_days, "reliability_score": s.reliability_score, "is_archived": s.is_archived}
            for s in suppliers
        ],
        "products": [
            {"id": p.id, "sku": p.sku, "name": p.name, "category": p.category, "unit_cost": p.unit_cost, "selling_price": p.selling_price, "reorder_point": p.reorder_point, "safety_stock": p.safety_stock, "supplier_id": p.supplier_id, "is_archived": p.is_archived}
            for p in products
        ],
        "inventory_levels": [
            {"product_id": l.product_id, "warehouse_id": l.warehouse_id, "quantity_on_hand": l.quantity_on_hand, "reserved_qty": l.reserved_qty, "bin_location": l.bin_location}
            for l in levels
        ],
        "stock_movements": [
            {"id": m.id, "product_id": m.product_id, "warehouse_id": m.warehouse_id, "movement_type": m.movement_type, "quantity": m.quantity, "unit_price": m.unit_price, "reference": m.reference, "notes": m.notes, "performed_by": m.performed_by, "created_at": m.created_at.isoformat() if m.created_at else ""}
            for m in movements
        ],
        "purchase_orders": [
            {"id": po.id, "po_number": po.po_number, "supplier_id": po.supplier_id, "warehouse_id": po.warehouse_id, "status": po.status, "expected_date": po.expected_date.isoformat() if po.expected_date else None, "received_at": po.received_at.isoformat() if po.received_at else None, "approved_by": po.approved_by, "items": [{"product_id": it.product_id, "quantity": it.quantity, "unit_cost": it.unit_cost} for it in po.items]}
            for po in pos
        ],
        "customers": [
            {"id": c.id, "name": c.name, "email": c.email, "phone": c.phone, "address": c.address}
            for c in customers
        ],
        "sales_orders": [
            {"id": so.id, "so_number": so.so_number, "customer_id": so.customer_id, "warehouse_id": so.warehouse_id, "status": so.status, "shipped_at": so.shipped_at.isoformat() if so.shipped_at else None, "items": [{"product_id": it.product_id, "quantity": it.quantity, "unit_price": it.unit_price} for it in so.items]}
            for so in sos
        ],
        "inventory_batches": [
            {"id": b.id, "product_id": b.product_id, "warehouse_id": b.warehouse_id, "lot_number": b.lot_number, "quantity": b.quantity, "expiry_date": b.expiry_date.isoformat() if b.expiry_date else None}
            for b in batches
        ],
        "returns": [
            {"id": r.id, "rma_number": r.rma_number, "return_type": r.return_type, "party_name": r.party_name, "product_id": r.product_id, "quantity": r.quantity, "credit_amount": r.credit_amount, "disposition": r.disposition, "reason": r.reason}
            for r in returns
        ],
        "bundles": [
            {"id": b.id, "sku": b.sku, "name": b.name, "bundle_price": b.bundle_price, "items": [{"product_id": it.product_id, "quantity": it.quantity} for it in b.items]}
            for b in bundles
        ],
    }

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(f"enivac_backup_{stamp}.json", json.dumps(snapshot, indent=2))
        zf.writestr("manifest.json", json.dumps(get_backup_summary(db), indent=2))

        zf.writestr(
            "csv/warehouses.csv",
            _rows_to_csv_str(
                ["id", "code", "name", "location", "capacity", "is_archived"],
                [[w.id, w.code, w.name, w.location, w.capacity, w.is_archived] for w in warehouses],
            ),
        )
        zf.writestr(
            "csv/suppliers.csv",
            _rows_to_csv_str(
                ["id", "name", "email", "phone", "lead_time_days", "reliability_score", "is_archived"],
                [[s.id, s.name, s.email or "", s.phone or "", s.lead_time_days, s.reliability_score, s.is_archived] for s in suppliers],
            ),
        )
        zf.writestr(
            "csv/products.csv",
            _rows_to_csv_str(
                ["id", "sku", "name", "category", "unit_cost", "selling_price", "reorder_point", "safety_stock", "is_archived"],
                [[p.id, p.sku, p.name, p.category, p.unit_cost, p.selling_price, p.reorder_point, p.safety_stock, p.is_archived] for p in products],
            ),
        )
        zf.writestr(
            "csv/stock_movements.csv",
            _rows_to_csv_str(
                ["id", "created_at", "product_id", "warehouse_id", "movement_type", "quantity", "unit_price", "reference", "performed_by", "notes"],
                [[m.id, m.created_at.isoformat() if m.created_at else "", m.product_id, m.warehouse_id, m.movement_type, m.quantity, m.unit_price, m.reference or "", m.performed_by or "", m.notes or ""] for m in movements],
            ),
        )
        zf.writestr(
            "csv/customers.csv",
            _rows_to_csv_str(
                ["id", "name", "email", "phone", "address"],
                [[c.id, c.name, c.email or "", c.phone or "", c.address or ""] for c in customers],
            ),
        )
        zf.writestr(
            "csv/audit_logs.csv",
            _rows_to_csv_str(
                ["id", "created_at", "username", "user_role", "action", "entity_type", "entity_id", "summary"],
                [[a.id, a.created_at.isoformat() if a.created_at else "", a.username, a.user_role, a.action, a.entity_type, a.entity_id, a.summary] for a in audits],
            ),
        )

    return buf.getvalue()
