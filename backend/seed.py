"""Deterministic realistic demo data seeder for Enivac ERP.

Populates warehouses, suppliers, multi-category products with bin locations,
75 days of seasonal stock movements (plus shrinkage/spike anomalies for
IsolationForest), and multi-SKU purchase orders.

Usage:
    python backend/seed.py           # Seed only if DB is empty
    python backend/seed.py --reset   # Clear existing data and re-seed fresh
"""

import math
import random
import sys
from datetime import datetime, timedelta, timezone
from typing import Dict, Any

from sqlalchemy.orm import Session

from database import Base, engine, SessionLocal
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
    ReturnOrder,
    ProductBundle,
    ProductBundleItem,
)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def seed_demo_data(db: Session, reset: bool = False) -> Dict[str, Any]:
    if reset:
        db.query(ReturnOrder).delete()
        db.query(ProductBundleItem).delete()
        db.query(ProductBundle).delete()
        db.query(SalesOrderItem).delete()
        db.query(SalesOrder).delete()
        db.query(Customer).delete()
        db.query(InventoryBatch).delete()
        db.query(PurchaseOrderItem).delete()
        db.query(PurchaseOrder).delete()
        db.query(StockMovement).delete()
        db.query(InventoryLevel).delete()
        db.query(Product).delete()
        db.query(Supplier).delete()
        db.query(Warehouse).delete()
        db.commit()
    elif db.query(Product).count() > 0:
        return {
            "seeded": False,
            "message": "Database already contains products. Pass reset=true to replace with fresh demo data.",
            "counts": {
                "warehouses": db.query(Warehouse).count(),
                "suppliers": db.query(Supplier).count(),
                "products": db.query(Product).count(),
                "movements": db.query(StockMovement).count(),
                "purchase_orders": db.query(PurchaseOrder).count(),
            },
        }

    rng = random.Random(42)
    now = _utcnow()

    # 1. Warehouses
    warehouses_data = [
        {"name": "East Coast Hub", "code": "WH-EAST", "location": "Newark, NJ", "capacity": 4000},
        {"name": "West Coast Fulfillment", "code": "WH-WEST", "location": "Ontario, CA", "capacity": 3500},
        {"name": "Midwest Distribution", "code": "WH-CENT", "location": "Chicago, IL", "capacity": 2500},
    ]
    warehouses = [Warehouse(**w) for w in warehouses_data]
    db.add_all(warehouses)
    db.flush()
    wh_east, wh_west, wh_cent = warehouses

    # 2. Suppliers
    suppliers_data = [
        {"name": "Apex Electronics Wholesale", "email": "orders@apexelectronics.example", "phone": "+1-800-555-0142", "lead_time_days": 5, "reliability_score": 0.97},
        {"name": "Pacific Hardware & Industrial", "email": "supply@pacifichardware.example", "phone": "+1-800-555-0188", "lead_time_days": 8, "reliability_score": 0.93},
        {"name": "MetroPack Logistics Supply", "email": "sales@metropack.example", "phone": "+1-800-555-0124", "lead_time_days": 3, "reliability_score": 0.99},
        {"name": "GlobalTech Components Ltd.", "email": "po@globaltech.example", "phone": "+1-800-555-0195", "lead_time_days": 12, "reliability_score": 0.89},
    ]
    suppliers = [Supplier(**s) for s in suppliers_data]
    db.add_all(suppliers)
    db.flush()
    sup_apex, sup_pac, sup_metro, sup_global = suppliers

    # 3. Products (mix of ABC revenue tiers, XYZ variability, and Healthy/Warning/Critical stock)
    # tuple: sku, name, category, cost, price, rop, safety, supplier, stock_map [(wh, qty, bin)], daily_demand, trend, volatility
    products_spec = [
        ("EL-1001", "Pro Wireless Barcode Scanner", "Electronics", 42.00, 119.99, 40, 18, sup_apex,
         [(wh_east, 12, "A-01"), (wh_west, 8, "A-02")], 6.5, 0.03, 0.22),  # CRITICAL, A-X, growing
        ("EL-1002", "Thermal Shipping Label Printer 4x6", "Electronics", 95.00, 219.00, 25, 10, sup_apex,
         [(wh_east, 18, "A-04"), (wh_west, 11, "A-05"), (wh_cent, 6, "B-01")], 3.4, 0.02, 0.28),  # WARNING, A-X
        ("EL-1003", "Industrial Handheld RFID Reader", "Electronics", 165.00, 349.00, 15, 6, sup_global,
         [(wh_east, 5, "A-08"), (wh_west, 4, "A-09")], 1.8, 0.01, 0.65),  # CRITICAL, A-Y
        ("EL-1004", "USB-C Multi-Port Dock Station", "Electronics", 24.50, 59.99, 45, 20, sup_apex,
         [(wh_east, 6, "A-12"), (wh_west, 118, "A-14")], 4.8, 0.00, 0.30),  # REBALANCE: WH-EAST low, WH-WEST surplus
        ("HW-2001", "Heavy-Duty Steel Shelving Unit", "Hardware", 68.00, 149.00, 20, 8, sup_pac,
         [(wh_east, 22, "C-01"), (wh_cent, 14, "C-02")], 1.9, 0.01, 0.45),  # HEALTHY, B-X
        ("HW-2002", "Hydraulic Pallet Jack 5500lb", "Hardware", 240.00, 489.00, 8, 3, sup_pac,
         [(wh_east, 4, "D-01"), (wh_west, 3, "D-02")], 0.6, 0.00, 0.85),  # WARNING, B-Y
        ("HW-2003", "Digital Bench Scale 150lb", "Hardware", 38.00, 89.50, 25, 10, sup_pac,
         [(wh_west, 42, "C-06"), (wh_cent, 4, "C-07")], 2.1, -0.01, 0.35),  # REBALANCE: WH-CENT low, WH-WEST surplus
        ("AC-3001", "2x1 Direct Thermal Labels (1000/Roll)", "Accessories", 4.20, 12.99, 120, 50, sup_metro,
         [(wh_east, 38, "E-01"), (wh_west, 24, "E-02"), (wh_cent, 18, "E-03")], 14.0, 0.04, 0.25),  # CRITICAL, B-X
        ("AC-3002", "4x6 Shipping Labels Fanfold (500pk)", "Accessories", 6.50, 17.50, 100, 40, sup_metro,
         [(wh_east, 145, "E-04"), (wh_west, 110, "E-05")], 11.5, 0.02, 0.22),  # HEALTHY, B-X
        ("AC-3003", "Scanner Replacement Battery Pack", "Accessories", 11.00, 29.99, 30, 12, sup_global,
         [(wh_east, 22, "E-09"), (wh_west, 10, "E-10")], 0.0, 0.00, 0.0),  # DEAD STOCK (90+ days zero sales)
        ("PK-4001", "Corrugated Shipping Boxes 12x9x6 (25pk)", "Packaging", 14.00, 32.00, 80, 30, sup_metro,
         [(wh_east, 190, "F-01"), (wh_west, 160, "F-02"), (wh_cent, 95, "F-03")], 9.2, 0.01, 0.30),  # HEALTHY, A-X
        ("PK-4002", "Heavy-Duty Packing Tape (36 Rolls)", "Packaging", 22.00, 48.00, 40, 15, sup_metro,
         [(wh_east, 65, "F-06"), (wh_cent, 48, "F-07")], 3.5, 0.00, 0.40),  # HEALTHY, B-X
        ("SF-5001", "High-Vis ANSI Class 2 Safety Vest", "Safety Gear", 5.80, 16.50, 50, 20, sup_pac,
         [(wh_east, 95, "G-01"), (wh_west, 70, "G-02")], 0.0, 0.00, 0.0),  # DEAD STOCK (65+ days zero sales)
        ("SF-5002", "Cut-Resistant Warehouse Gloves (12pr)", "Safety Gear", 15.50, 36.00, 35, 15, sup_pac,
         [(wh_east, 14, "G-04"), (wh_west, 11, "G-05")], 2.4, 0.02, 0.55),  # WARNING, C-Y
    ]

    products = []
    prod_meta = []
    for sku, name, cat, cost, price, rop, safety, sup, stock_map, daily, trend, vol in products_spec:
        p = Product(
            sku=sku,
            name=name,
            category=cat,
            description=f"Commercial-grade {name.lower()} for warehouse and retail operations.",
            unit_cost=cost,
            selling_price=price,
            reorder_point=rop,
            safety_stock=safety,
            supplier_id=sup.id,
            is_archived=False,
        )
        db.add(p)
        db.flush()
        products.append(p)
        prod_meta.append((p, stock_map, daily, trend, vol))

        for wh, qty, bin_loc in stock_map:
            db.add(
                InventoryLevel(
                    product_id=p.id,
                    warehouse_id=wh.id,
                    quantity_on_hand=qty,
                    reserved_qty=min(qty // 6, 8),
                    bin_location=bin_loc,
                )
            )

    # 4. Historical Stock Movements (75 days of seasonal sales + restocks + transfers)
    movements = []
    days_back = 75
    for p, stock_map, base_daily, trend, vol in prod_meta:
        primary_wh = stock_map[0][0]
        secondary_wh = stock_map[1][0] if len(stock_map) > 1 else primary_wh

        for d_offset in range(days_back, 0, -1):
            if base_daily <= 0:
                continue
            day_dt = (now - timedelta(days=d_offset)).replace(hour=rng.randint(9, 17), minute=rng.randint(0, 59))
            dow = day_dt.weekday()
            # Weekday higher demand, weekend softer
            dow_factor = 1.18 if dow < 5 else 0.55
            # Linear trend over the 75-day window
            trend_factor = 1.0 + trend * ((days_back - d_offset) / 30.0)
            # Mild monthly seasonality
            season_factor = 1.0 + 0.12 * math.sin(2 * math.pi * day_dt.day / 30.0)
            mean_q = max(0.0, base_daily * dow_factor * trend_factor * season_factor)

            qty_out = int(round(max(0.0, rng.gauss(mean_q, max(0.5, mean_q * vol)))))
            if qty_out > 0:
                wh = primary_wh if rng.random() < 0.72 else secondary_wh
                movements.append(
                    StockMovement(
                        product_id=p.id,
                        warehouse_id=wh.id,
                        movement_type="OUT",
                        quantity=-qty_out,
                        unit_price=p.selling_price,
                        reference=f"SO-{day_dt.strftime('%Y%m%d')}-{rng.randint(100, 999)}",
                        notes="Customer order dispatch",
                        created_at=day_dt,
                    )
                )

            # Periodic replenishment every ~14 days
            if d_offset % 14 == 0:
                restock_qty = max(10, int(round(base_daily * 14)))
                movements.append(
                    StockMovement(
                        product_id=p.id,
                        warehouse_id=primary_wh.id,
                        movement_type="IN",
                        quantity=restock_qty,
                        unit_price=p.unit_cost,
                        reference=f"RCV-{day_dt.strftime('%Y%m%d')}",
                        notes="Scheduled supplier replenishment",
                        created_at=day_dt - timedelta(hours=2),
                    )
                )

    # Add a couple of warehouse transfers
    for idx in range(3):
        p = products[idx]
        trf_dt = (now - timedelta(days=5 + idx * 4)).replace(hour=11, minute=15)
        ref = f"TRF-{trf_dt.strftime('%Y%m%d')}-{idx + 1}"
        movements.append(
            StockMovement(
                product_id=p.id,
                warehouse_id=wh_east.id,
                movement_type="TRANSFER_OUT",
                quantity=-10,
                unit_price=p.unit_cost,
                reference=ref,
                notes=f"Transfer to {wh_west.name}",
                created_at=trf_dt,
            )
        )
        movements.append(
            StockMovement(
                product_id=p.id,
                warehouse_id=wh_west.id,
                movement_type="TRANSFER_IN",
                quantity=10,
                unit_price=p.unit_cost,
                reference=ref,
                notes=f"Transfer from {wh_east.name}",
                created_at=trf_dt,
            )
        )

    # Inject 4 realistic anomalies so IsolationForest flags HIGH & MEDIUM alerts
    anomaly_events = [
        # Late-night negative adjustment (potential shrinkage)
        StockMovement(
            product_id=products[0].id,
            warehouse_id=wh_east.id,
            movement_type="ADJUSTMENT",
            quantity=-26,
            unit_price=products[0].unit_cost,
            reference="ADJ-AUDIT-01",
            notes="Unexplained cycle count variance (after-hours audit)",
            created_at=(now - timedelta(days=3)).replace(hour=23, minute=40),
        ),
        # Sudden 5x outbound spike
        StockMovement(
            product_id=products[1].id,
            warehouse_id=wh_west.id,
            movement_type="OUT",
            quantity=-32,
            unit_price=products[1].selling_price,
            reference="SO-BULK-991",
            notes="Unusually large single-order dispatch",
            created_at=(now - timedelta(days=6)).replace(hour=16, minute=20),
        ),
        # Negative shrinkage adjustment on RFID readers
        StockMovement(
            product_id=products[2].id,
            warehouse_id=wh_east.id,
            movement_type="ADJUSTMENT",
            quantity=-18,
            unit_price=products[2].unit_cost,
            reference="ADJ-DMG-04",
            notes="Missing units flagged during bin inspection",
            created_at=(now - timedelta(days=9)).replace(hour=2, minute=10),
        ),
        # Large outbound spike on thermal labels
        StockMovement(
            product_id=products[7].id,
            warehouse_id=wh_east.id,
            movement_type="OUT",
            quantity=-85,
            unit_price=products[7].selling_price,
            reference="SO-PROMO-404",
            notes="Unscheduled wholesale pickup",
            created_at=(now - timedelta(days=12)).replace(hour=19, minute=5),
        ),
    ]
    movements.extend(anomaly_events)
    db.add_all(movements)

    # 5. Purchase Orders (multi-SKU DRAFT, ORDERED, RECEIVED)
    po1 = PurchaseOrder(
        po_number=f"PO-{now.strftime('%Y%m%d')}-001",
        supplier_id=sup_apex.id,
        warehouse_id=wh_east.id,
        status="DRAFT",
        expected_date=now + timedelta(days=5),
        notes="Urgent multi-SKU restock for critical electronics SKUs",
        created_at=now - timedelta(hours=6),
    )
    db.add(po1)
    db.flush()
    db.add_all([
        PurchaseOrderItem(purchase_order_id=po1.id, product_id=products[0].id, quantity=60, unit_cost=products[0].unit_cost),
        PurchaseOrderItem(purchase_order_id=po1.id, product_id=products[1].id, quantity=25, unit_cost=products[1].unit_cost),
    ])

    po2 = PurchaseOrder(
        po_number=f"PO-{now.strftime('%Y%m%d')}-002",
        supplier_id=sup_metro.id,
        warehouse_id=wh_east.id,
        status="ORDERED",
        expected_date=now + timedelta(days=2),
        notes="Expedited thermal label & box replenishment",
        created_at=now - timedelta(days=2),
    )
    db.add(po2)
    db.flush()
    db.add_all([
        PurchaseOrderItem(purchase_order_id=po2.id, product_id=products[7].id, quantity=200, unit_cost=products[7].unit_cost),
        PurchaseOrderItem(purchase_order_id=po2.id, product_id=products[10].id, quantity=80, unit_cost=products[10].unit_cost),
    ])

    po3 = PurchaseOrder(
        po_number=f"PO-{(now - timedelta(days=10)).strftime('%Y%m%d')}-003",
        supplier_id=sup_pac.id,
        warehouse_id=wh_west.id,
        status="RECEIVED",
        expected_date=now - timedelta(days=3),
        received_at=now - timedelta(days=3),
        notes="Received in full at West Coast dock",
        created_at=now - timedelta(days=10),
    )
    db.add(po3)
    db.flush()
    db.add_all([
        PurchaseOrderItem(purchase_order_id=po3.id, product_id=products[4].id, quantity=15, unit_cost=products[4].unit_cost),
        PurchaseOrderItem(purchase_order_id=po3.id, product_id=products[13].id, quantity=40, unit_cost=products[13].unit_cost),
    ])

    # Add historical received POs with real on-time / late variance AND realistic price history
    hist_pos = [
        # Apex: fast & on-time, previously $38.00 vs current $42.00 (+10.5% price hike!)
        (sup_apex, wh_east, 30, 25, 26, products[0], 40, 38.00, "On-time electronics delivery"),
        (sup_apex, wh_west, 18, 13, 14, products[3], 50, 24.50, "Early dock arrival"),
        # GlobalTech: late AND raised price from $150 -> $165 (+10% hike!)
        (sup_global, wh_east, 45, 33, 29, products[2], 12, 150.00, "Customs delay (+4d late)"),
        (sup_global, wh_west, 24, 12, 8, products[2], 10, 165.00, "Port congestion (+4d late, price increased)"),
        # MetroPack: super reliable and lowered price from $4.60 -> $4.20 (-8.7% drop!)
        (sup_metro, wh_east, 20, 17, 18, products[7], 150, 4.60, "Express pallet delivery"),
    ]
    for idx, (s, wh, created_ago, exp_ago, rcv_ago, prod, qty, unit_cost_override, note) in enumerate(hist_pos, start=4):
        hpo = PurchaseOrder(
            po_number=f"PO-{(now - timedelta(days=created_ago)).strftime('%Y%m%d')}-{idx:03d}",
            supplier_id=s.id,
            warehouse_id=wh.id,
            status="RECEIVED",
            expected_date=now - timedelta(days=exp_ago),
            received_at=now - timedelta(days=rcv_ago),
            notes=note,
            created_at=now - timedelta(days=created_ago),
        )
        db.add(hpo)
        db.flush()
        db.add(
            PurchaseOrderItem(
                purchase_order_id=hpo.id,
                product_id=prod.id,
                quantity=qty,
                unit_cost=unit_cost_override,
            )
        )

    # 6. Customers & Sales Orders (DRAFT, CONFIRMED/Reserved, SHIPPED)
    customers = [
        Customer(name="Northstar Retail Group", email="ap@northstarretail.example", phone="+1-555-0210", address="420 Commerce Blvd, Austin, TX"),
        Customer(name="Summit Logistics Partners", email="orders@summitlogistics.example", phone="+1-555-0244", address="88 Harbor Way, Seattle, WA"),
        Customer(name="Harbor Medical & Lab Supply", email="purchasing@harbormed.example", phone="+1-555-0299", address="1900 Beacon St, Boston, MA"),
    ]
    db.add_all(customers)
    db.flush()

    so1 = SalesOrder(
        so_number=f"SO-{now.strftime('%Y%m%d')}-001",
        customer_id=customers[0].id,
        warehouse_id=wh_east.id,
        status="CONFIRMED",
        due_date=now + timedelta(days=5),
        notes="Stock reserved for Friday pickup",
        created_at=now - timedelta(hours=8),
    )
    db.add(so1)
    db.flush()
    db.add_all([
        SalesOrderItem(sales_order_id=so1.id, product_id=products[3].id, quantity=4, unit_price=products[3].selling_price),
        SalesOrderItem(sales_order_id=so1.id, product_id=products[10].id, quantity=10, unit_price=products[10].selling_price),
    ])

    so2 = SalesOrder(
        so_number=f"SO-{now.strftime('%Y%m%d')}-002",
        customer_id=customers[1].id,
        warehouse_id=wh_west.id,
        status="DRAFT",
        due_date=now + timedelta(days=10),
        notes="Awaiting customer PO confirmation",
        created_at=now - timedelta(hours=3),
    )
    db.add(so2)
    db.flush()
    db.add(SalesOrderItem(sales_order_id=so2.id, product_id=products[1].id, quantity=3, unit_price=products[1].selling_price))

    so3 = SalesOrder(
        so_number=f"SO-{(now - timedelta(days=4)).strftime('%Y%m%d')}-003",
        customer_id=customers[2].id,
        warehouse_id=wh_east.id,
        status="SHIPPED",
        due_date=now - timedelta(days=1),
        shipped_at=now - timedelta(days=2),
        notes="Dispatched via FedEx Freight",
        created_at=now - timedelta(days=4),
    )
    db.add(so3)
    db.flush()
    db.add_all([
        SalesOrderItem(sales_order_id=so3.id, product_id=products[0].id, quantity=5, unit_price=products[0].selling_price),
        SalesOrderItem(sales_order_id=so3.id, product_id=products[8].id, quantity=20, unit_price=products[8].selling_price),
    ])

    # 7. FEFO Inventory Batches / Lots (mix of EXPIRED, EXPIRING_SOON, and OK)
    batches = [
        InventoryBatch(
            product_id=products[7].id,
            warehouse_id=wh_east.id,
            lot_number="LOT-LBL-2409",
            quantity=12,
            expiry_date=now - timedelta(days=5),  # EXPIRED (adhesive shelf life)
            notes="Thermal adhesive shelf-life exceeded",
        ),
        InventoryBatch(
            product_id=products[9].id,
            warehouse_id=wh_east.id,
            lot_number="LOT-BAT-2501",
            quantity=14,
            expiry_date=now + timedelta(days=14),  # EXPIRING SOON
            notes="Lithium battery batch — prioritize FEFO",
        ),
        InventoryBatch(
            product_id=products[11].id,
            warehouse_id=wh_east.id,
            lot_number="LOT-TPE-2504",
            quantity=25,
            expiry_date=now + timedelta(days=22),  # EXPIRING SOON
            notes="Acrylic packing tape batch",
        ),
        InventoryBatch(
            product_id=products[8].id,
            warehouse_id=wh_west.id,
            lot_number="LOT-FAN-2601",
            quantity=60,
            expiry_date=now + timedelta(days=140),  # OK
            notes="Fresh stock received",
        ),
    ]
    db.add_all(batches)

    # 8. Product Bundles / Kits
    kit1 = ProductBundle(
        sku="KIT-START-01",
        name="Starter Warehouse Scanning Kit",
        description="Complete receiving station: 1 Wireless Scanner + 1 Thermal Printer + 5 Thermal Label Rolls",
        bundle_price=349.00,
    )
    kit2 = ProductBundle(
        sku="KIT-PACK-02",
        name="Fulfillment Packing Station Bundle",
        description="Ready-to-ship bundle: 2 Box Packs + 2 Packing Tape Packs + 1 Safety Vest",
        bundle_price=159.00,
    )
    db.add_all([kit1, kit2])
    db.flush()
    db.add_all([
        ProductBundleItem(bundle_id=kit1.id, product_id=products[0].id, quantity=1),
        ProductBundleItem(bundle_id=kit1.id, product_id=products[1].id, quantity=1),
        ProductBundleItem(bundle_id=kit1.id, product_id=products[7].id, quantity=5),
        ProductBundleItem(bundle_id=kit2.id, product_id=products[10].id, quantity=2),
        ProductBundleItem(bundle_id=kit2.id, product_id=products[11].id, quantity=2),
        ProductBundleItem(bundle_id=kit2.id, product_id=products[12].id, quantity=1),
    ])

    # 9. Sample Returns (RMA)
    db.add_all([
        ReturnOrder(
            rma_number=f"RMA-{now.strftime('%Y%m%d')}-001",
            return_type="CUSTOMER",
            party_name="Northstar Retail Group",
            product_id=products[3].id,
            warehouse_id=wh_east.id,
            quantity=2,
            unit_amount=products[3].selling_price,
            credit_amount=round(products[3].selling_price * 2, 2),
            disposition="RESTOCK",
            reason="Ordered extra units by mistake — unopened boxes",
            reference=so1.so_number,
            performed_by="warehouse",
        ),
        ReturnOrder(
            rma_number=f"RMA-{now.strftime('%Y%m%d')}-002",
            return_type="CUSTOMER",
            party_name="Harbor Medical & Lab Supply",
            product_id=products[0].id,
            warehouse_id=wh_east.id,
            quantity=1,
            unit_amount=products[0].selling_price,
            credit_amount=products[0].selling_price,
            disposition="DAMAGED",
            reason="Cracked housing during courier transit",
            reference=so3.so_number,
            performed_by="warehouse",
        ),
    ])

    db.commit()

    return {
        "seeded": True,
        "message": "Demo data loaded successfully!",
        "counts": {
            "warehouses": len(warehouses),
            "suppliers": len(suppliers),
            "products": len(products),
            "movements": len(movements),
            "purchase_orders": 3 + len(hist_pos),
            "customers": len(customers),
            "sales_orders": 3,
            "batches": len(batches),
        },
    }


def seed_daily_demo_data(db: Session, force: bool = False) -> Dict[str, Any]:
    """Generate one fresh day of realistic ERP activity (idempotent per UTC day).

    Safe to call from a daily GitHub Actions cron or scheduler:
    - Skips if today's DAILY-YYYYMMDD movements already exist (unless force=True).
    - Seeds full demo dataset first if the database is empty.
    - Adds realistic outbound sales, auto-replenishment for low-stock SKUs, and keeps
      forecast & KPI charts live every single day.
    """
    if db.query(Product).filter(Product.is_archived == False).count() == 0:  # noqa: E712
        return seed_demo_data(db, reset=False)

    now = _utcnow()
    day_tag = now.strftime("%Y%m%d")
    ref_prefix = f"DAILY-{day_tag}"

    if not force:
        already = (
            db.query(StockMovement)
            .filter(StockMovement.reference.like(f"{ref_prefix}%"))
            .first()
        )
        if already is not None:
            return {
                "ran": False,
                "date": now.strftime("%Y-%m-%d"),
                "message": f"Daily demo data already generated for {now.strftime('%Y-%m-%d')}.",
                "movements_added": 0,
            }

    rng = random.Random(int(day_tag))
    products = (
        db.query(Product)
        .filter(Product.is_archived == False)  # noqa: E712
        .order_by(Product.sku.asc())
        .all()
    )
    # Keep our 2 dead-stock demo SKUs idle so Dead Stock Analyzer stays realistic
    dead_skus = {"AC-3003", "SF-5001"}
    active_prods = [p for p in products if p.sku not in dead_skus and len(p.inventory_levels) > 0]
    if not active_prods:
        return {"ran": False, "date": now.strftime("%Y-%m-%d"), "message": "No active stocked products", "movements_added": 0}

    sample_count = min(len(active_prods), rng.randint(6, 9))
    chosen = rng.sample(active_prods, k=sample_count)
    added = 0
    restocked = 0

    for idx, p in enumerate(chosen, start=1):
        # Pick warehouse with highest stock for this SKU
        levels = sorted(p.inventory_levels, key=lambda l: l.quantity_on_hand, reverse=True)
        lvl = levels[0]
        available = max(0, lvl.quantity_on_hand - lvl.reserved_qty)

        # If stock is very low, simulate an inbound supplier replenishment first
        if available < max(6, p.safety_stock // 2):
            in_qty = max(15, p.reorder_point)
            lvl.quantity_on_hand += in_qty
            db.add(
                StockMovement(
                    product_id=p.id,
                    warehouse_id=lvl.warehouse_id,
                    movement_type="IN",
                    quantity=in_qty,
                    unit_price=p.unit_cost,
                    reference=f"{ref_prefix}-RCV-{idx}",
                    notes="Auto daily demo replenishment",
                    performed_by="System",
                    created_at=now.replace(hour=8, minute=rng.randint(0, 55)),
                )
            )
            added += 1
            restocked += 1
            available = max(0, lvl.quantity_on_hand - lvl.reserved_qty)

        if available > 0:
            max_sell = min(available, max(2, int(round(p.reorder_point * 0.22))))
            sell_qty = rng.randint(1, max(1, max_sell))
            lvl.quantity_on_hand -= sell_qty
            db.add(
                StockMovement(
                    product_id=p.id,
                    warehouse_id=lvl.warehouse_id,
                    movement_type="OUT",
                    quantity=-sell_qty,
                    unit_price=p.selling_price,
                    reference=f"{ref_prefix}-SO-{idx}",
                    notes="Auto daily demo customer dispatch",
                    performed_by="System",
                    created_at=now.replace(hour=rng.randint(9, 17), minute=rng.randint(0, 59)),
                )
            )
            added += 1

    db.commit()
    return {
        "ran": True,
        "date": now.strftime("%Y-%m-%d"),
        "message": f"Generated {added} daily demo movements ({restocked} auto-restocks) for {now.strftime('%Y-%m-%d')}.",
        "movements_added": added,
        "restocks_added": restocked,
    }


if __name__ == "__main__":
    from sqlalchemy import inspect as sa_inspect, text as sa_text

    reset_flag = "--reset" in sys.argv
    Base.metadata.create_all(bind=engine)
    inspector = sa_inspect(engine)
    default_expr = "0" if engine.dialect.name == "sqlite" else "FALSE"
    for tbl in ("warehouses", "suppliers", "products"):
        if inspector.has_table(tbl):
            cols = {c["name"] for c in inspector.get_columns(tbl)}
            if "is_archived" not in cols:
                with engine.begin() as conn:
                    conn.execute(sa_text(f"ALTER TABLE {tbl} ADD COLUMN is_archived BOOLEAN NOT NULL DEFAULT {default_expr}"))
    session = SessionLocal()
    try:
        result = seed_demo_data(session, reset=reset_flag)
        print(result)
    finally:
        session.close()
