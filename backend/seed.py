import random
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session
from models import Warehouse, Supplier, Product, InventoryLevel, StockMovement, PurchaseOrder, PurchaseOrderItem


def seed_database(db: Session) -> bool:
    """Seeds realistic 90-day SMB retail/wholesale data if the database is empty."""
    if db.query(Product).count() > 0:
        return False

    rng = random.Random(42)
    now = datetime.now(timezone.utc).replace(tzinfo=None)

    warehouses = [
        Warehouse(name="Main Distribution Hub", code="WH-MAIN", location="Chicago, IL", capacity=12000),
        Warehouse(name="Downtown Retail Store", code="WH-DTN", location="Chicago Downtown, IL", capacity=3500),
        Warehouse(name="Westside Fulfillment", code="WH-WEST", location="Naperville, IL", capacity=6000),
    ]
    db.add_all(warehouses)
    db.flush()

    suppliers = [
        Supplier(name="Apex Electronics Wholesale", email="orders@apexelec.example", phone="+1-312-555-0101", lead_time_days=10, reliability_score=0.96),
        Supplier(name="Nordic Home Goods Co.", email="supply@nordichome.example", phone="+1-312-555-0102", lead_time_days=7, reliability_score=0.93),
        Supplier(name="Pacific Apparel Imports", email="sales@pacificapparel.example", phone="+1-312-555-0103", lead_time_days=14, reliability_score=0.89),
        Supplier(name="Midwest Office & Supply", email="desk@midwestoffice.example", phone="+1-312-555-0104", lead_time_days=4, reliability_score=0.98),
        Supplier(name="GreenLeaf Packaging & Essentials", email="orders@greenleaf.example", phone="+1-312-555-0105", lead_time_days=5, reliability_score=0.95),
    ]
    db.add_all(suppliers)
    db.flush()

    # (sku, name, category, unit_cost, selling_price, supplier_idx, base_daily_demand, trend, volatility, target_days_stock)
    catalog = [
        ("EL-1001", "Wireless Noise-Canceling Headphones", "Electronics", 68.0, 149.99, 0, 9.5, 0.04, 0.25, 5),     # CRITICAL stockout risk
        ("EL-1002", "USB-C 65W Fast Charger", "Electronics", 14.5, 34.99, 0, 18.0, 0.03, 0.20, 7),                 # CRITICAL stockout risk
        ("EL-1003", "Mechanical Keyboard RGB", "Electronics", 42.0, 94.99, 0, 5.2, 0.01, 0.35, 22),
        ("EL-1004", "27-inch 4K Office Monitor", "Electronics", 185.0, 329.99, 0, 2.4, 0.02, 0.45, 11),            # WARNING
        ("EL-1005", "Ergonomic Wireless Mouse", "Electronics", 16.0, 39.99, 0, 11.5, 0.0, 0.22, 26),
        ("HM-2001", "Stainless Thermal Tumbler 32oz", "Home & Kitchen", 9.5, 27.99, 1, 15.0, 0.05, 0.28, 6),         # CRITICAL
        ("HM-2002", "Smart LED Desk Lamp", "Home & Kitchen", 19.0, 44.99, 1, 6.0, 0.01, 0.30, 18),
        ("HM-2003", "Ceramic Pour-Over Coffee Set", "Home & Kitchen", 22.0, 54.99, 1, 4.1, 0.0, 0.40, 28),
        ("HM-2004", "Bamboo Desk Organizer", "Home & Kitchen", 11.0, 29.99, 1, 7.5, -0.01, 0.30, 35),
        ("AP-3001", "Heavyweight Cotton Hoodie", "Apparel", 18.5, 54.99, 2, 8.8, 0.04, 0.35, 10),                  # CRITICAL (14d lead time!)
        ("AP-3002", "Merino Wool Crew Socks (3-Pack)", "Apparel", 8.0, 24.99, 2, 13.0, 0.01, 0.25, 24),
        ("AP-3003", "Waterproof Commuter Backpack", "Apparel", 31.0, 79.99, 2, 4.5, 0.02, 0.50, 16),               # WARNING
        ("AP-3004", "Canvas Tote Bag", "Apparel", 4.5, 16.99, 2, 10.0, -0.01, 0.30, 45),
        ("OF-4001", "A5 Hardcover Dot Notebook", "Office", 4.2, 14.99, 3, 14.0, 0.0, 0.22, 20),
        ("OF-4002", "Gel Ink Pen Set (12-Pack)", "Office", 3.5, 11.99, 3, 16.5, 0.01, 0.20, 8),                     # WARNING
        ("OF-4003", "Adjustable Aluminum Laptop Stand", "Office", 17.5, 42.99, 3, 5.8, 0.02, 0.32, 19),
        ("OF-4004", "Whiteboard Starter Kit", "Office", 12.0, 29.99, 3, 2.0, -0.01, 0.85, 50),                     # Slow / erratic
        ("PK-5001", "Corrugated Shipping Boxes (25-Pk)", "Packaging", 13.0, 28.00, 4, 12.0, 0.02, 0.18, 15),
        ("PK-5002", "Biodegradable Packing Tape (6-Pk)", "Packaging", 6.5, 16.50, 4, 9.0, 0.01, 0.25, 4),          # CRITICAL
        ("PK-5003", "Thermal Shipping Labels (500ct)", "Packaging", 7.8, 19.99, 4, 11.0, 0.03, 0.22, 25),
    ]

    products = []
    for sku, name, cat, cost, price, sup_idx, base_d, _, _, _ in catalog:
        sup = suppliers[sup_idx]
        rop = max(15, int(round(base_d * (sup.lead_time_days + 4))))
        safety = max(8, int(round(base_d * 3)))
        p = Product(
            sku=sku,
            name=name,
            category=cat,
            description=f"SMB retail/wholesale {cat.lower()} SKU: {name}.",
            unit_cost=cost,
            selling_price=price,
            reorder_point=rop,
            safety_stock=safety,
            supplier_id=sup.id,
        )
        db.add(p)
        products.append(p)
    db.flush()

    # Create InventoryLevel rows and 90 days of historical movements
    movements = []
    for idx, p in enumerate(products):
        _, _, _, cost, price, _, base_d, trend, vol, target_days = catalog[idx]
        total_current = max(6, int(round(base_d * target_days)))
        # Distribute across 3 warehouses (60% Main, 25% Downtown, 15% Westside)
        q_main = int(round(total_current * 0.60))
        q_dtn = int(round(total_current * 0.25))
        q_west = max(0, total_current - q_main - q_dtn)

        for wh_i, qty in enumerate([q_main, q_dtn, q_west]):
            db.add(
                InventoryLevel(
                    product_id=p.id,
                    warehouse_id=warehouses[wh_i].id,
                    quantity_on_hand=qty,
                    reserved_qty=min(qty, rng.randint(0, 4)) if qty > 8 else 0,
                    bin_location=f"{chr(65 + (idx % 6))}-{idx + 1:02d}",
                )
            )

        # Generate 90 days of realistic sales (OUT) and periodic restocks (IN)
        for day_offset in range(89, -1, -1):
            day_dt = now - timedelta(days=day_offset)
            dow = day_dt.weekday()
            # Mild weekend boost for retail items
            season = 1.22 if dow in (4, 5) else (0.85 if dow == 6 else 1.0)
            trend_mult = max(0.5, 1.0 + trend * ((90 - day_offset) / 30.0))
            expected = base_d * season * trend_mult
            qty_out = max(0, int(round(rng.gauss(expected, max(1.0, expected * vol)))))

            if qty_out > 0:
                wh = warehouses[0] if rng.random() < 0.65 else (warehouses[1] if rng.random() < 0.7 else warehouses[2])
                movements.append(
                    StockMovement(
                        product_id=p.id,
                        warehouse_id=wh.id,
                        movement_type="OUT",
                        quantity=-qty_out,
                        unit_price=price,
                        reference=f"SO-{day_dt.strftime('%Y%m%d')}-{idx+1:02d}",
                        notes="Daily sales fulfillment",
                        created_at=day_dt.replace(hour=rng.randint(9, 18), minute=rng.randint(0, 59)),
                    )
                )

            # Periodic restock every ~21 days
            if day_offset % 21 == (idx % 21) and day_offset > 3:
                restock_qty = max(25, int(round(base_d * 21)))
                movements.append(
                    StockMovement(
                        product_id=p.id,
                        warehouse_id=warehouses[0].id,
                        movement_type="IN",
                        quantity=restock_qty,
                        unit_price=cost,
                        reference=f"RCV-{day_dt.strftime('%Y%m%d')}-{idx+1:02d}",
                        notes="Scheduled supplier replenishment",
                        created_at=day_dt.replace(hour=10, minute=15),
                    )
                )

    # Inject 4 realistic anomalies so IsolationForest immediately showcases value
    anomaly_events = [
        # 1. Sudden massive outbound spike (unusual bulk order or data-entry error)
        StockMovement(
            product_id=products[0].id,
            warehouse_id=warehouses[0].id,
            movement_type="OUT",
            quantity=-92,
            unit_price=products[0].selling_price,
            reference="SO-ANOM-01",
            notes="Unverified bulk dispatch — check invoice",
            created_at=(now - timedelta(days=4)).replace(hour=22, minute=40),
        ),
        # 2. Negative inventory shrinkage adjustment
        StockMovement(
            product_id=products[1].id,
            warehouse_id=warehouses[1].id,
            movement_type="ADJUSTMENT",
            quantity=-48,
            unit_price=products[1].unit_cost,
            reference="ADJ-AUDIT-19",
            notes="Cycle count variance — missing cartons",
            created_at=(now - timedelta(days=2)).replace(hour=21, minute=15),
        ),
        # 3. Sudden spike in thermal tumblers
        StockMovement(
            product_id=products[5].id,
            warehouse_id=warehouses[0].id,
            movement_type="OUT",
            quantity=-125,
            unit_price=products[5].selling_price,
            reference="SO-ANOM-02",
            notes="Unexpected corporate promo order",
            created_at=(now - timedelta(days=6)).replace(hour=16, minute=5),
        ),
        # 4. Negative adjustment on hoodies
        StockMovement(
            product_id=products[9].id,
            warehouse_id=warehouses[2].id,
            movement_type="ADJUSTMENT",
            quantity=-35,
            unit_price=products[9].unit_cost,
            reference="ADJ-DMG-07",
            notes="Water damage write-off in Westside bay",
            created_at=(now - timedelta(days=9)).replace(hour=19, minute=30),
        ),
    ]
    movements.extend(anomaly_events)
    db.bulk_save_objects(movements)

    # Add 2 sample Purchase Orders
    po1 = PurchaseOrder(
        po_number="PO-2026-001",
        supplier_id=suppliers[0].id,
        warehouse_id=warehouses[0].id,
        status="ORDERED",
        expected_date=now + timedelta(days=5),
        notes="Urgent electronics restock",
        created_at=now - timedelta(days=5),
    )
    db.add(po1)
    db.flush()
    db.add_all(
        [
            PurchaseOrderItem(purchase_order_id=po1.id, product_id=products[0].id, quantity=120, unit_cost=products[0].unit_cost),
            PurchaseOrderItem(purchase_order_id=po1.id, product_id=products[1].id, quantity=200, unit_cost=products[1].unit_cost),
        ]
    )

    po2 = PurchaseOrder(
        po_number="PO-2026-002",
        supplier_id=suppliers[1].id,
        warehouse_id=warehouses[0].id,
        status="DRAFT",
        expected_date=now + timedelta(days=7),
        notes="Draft home goods replenishment",
        created_at=now - timedelta(days=1),
    )
    db.add(po2)
    db.flush()
    db.add(
        PurchaseOrderItem(purchase_order_id=po2.id, product_id=products[5].id, quantity=180, unit_cost=products[5].unit_cost)
    )

    db.commit()
    return True
