import base64
import io
import os
import zipfile
from datetime import datetime

# Use an isolated SQLite DB for tests so we never touch Neon/production DB
os.environ["DATABASE_URL"] = "sqlite:///./test_erp.db"

from database import Base, engine, SessionLocal
from main import (
    _ensure_schema_columns,
    create_warehouse,
    update_warehouse,
    list_warehouses,
    delete_warehouse,
    create_supplier,
    update_supplier,
    list_suppliers,
    create_product,
    update_product,
    list_products,
    delete_product,
    lookup_product_by_code,
    create_purchase_order,
    delete_purchase_order,
    bulk_import,
    download_import_template,
    export_inventory_csv,
    export_ledger_csv,
    export_reorders_csv,
    export_abc_xyz_csv,
    export_purchase_order_csv,
    get_warehouse_rebalancing,
    execute_warehouse_rebalancing,
    get_dead_stock_analysis,
    run_what_if_simulation,
    get_supplier_scorecard,
    calibrate_suppliers,
    create_customer,
    list_customers,
    create_sales_order,
    update_so_status,
    create_batch,
    list_batches,
    consume_batch,
    get_audit_bins,
    reconcile_cycle_count,
)
from schemas import (
    WarehouseCreate,
    WarehouseUpdate,
    SupplierCreate,
    SupplierUpdate,
    ProductCreate,
    ProductUpdate,
    PurchaseOrderCreate,
    PurchaseOrderItemCreate,
    BulkImportRequest,
    RebalanceExecuteRequest,
    WhatIfRequest,
    SupplierCalibrateRequest,
    CustomerCreate,
    SalesOrderCreate,
    SalesOrderItemCreate,
    SalesOrderStatusUpdate,
    BatchCreate,
    BatchConsumeRequest,
    CycleCountEntry,
    CycleCountReconcileRequest,
)
from ml_engine import (
    aggregate_demand_forecast,
    compute_reorder_recommendations,
    detect_anomalies,
    compute_abc_xyz_classification,
    answer_offline_query,
)


def _reset_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    _ensure_schema_columns()


def _make_minimal_xlsx(rows):
    """Build a valid minimal .xlsx in memory for testing the stdlib XLSX parser."""
    sheet_rows = []
    for r_idx, row in enumerate(rows, start=1):
        cells = []
        for c_idx, val in enumerate(row):
            col_letter = chr(ord("A") + c_idx)
            ref = f"{col_letter}{r_idx}"
            if isinstance(val, (int, float)):
                cells.append(f'<c r="{ref}"><v>{val}</v></c>')
            else:
                escaped = str(val).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                cells.append(f'<c r="{ref}" t="inlineStr"><is><t>{escaped}</t></is></c>')
        sheet_rows.append(f'<row r="{r_idx}">{"".join(cells)}</row>')

    sheet_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f"<sheetData>{''.join(sheet_rows)}</sheetData>"
        "</worksheet>"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("xl/worksheets/sheet1.xml", sheet_xml)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def test_empty_database_and_ml_engine():
    _reset_db()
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


def test_edit_archive_manual_po_import_export_and_scanner():
    _reset_db()
    db = SessionLocal()
    try:
        # 1. Create Warehouse, Supplier, Product
        wh = create_warehouse(
            WarehouseCreate(name="Main Hub", code="WH-01", location="Austin, TX", capacity=5000),
            db=db,
        )
        sup = create_supplier(
            SupplierCreate(
                name="Acme Supply",
                email="orders@acme.test",
                phone="555-0100",
                lead_time_days=5,
                reliability_score=0.96,
            ),
            db=db,
        )
        prod = create_product(
            ProductCreate(
                sku="EL-100",
                name="USB Scanner",
                category="Hardware",
                unit_cost=25.0,
                selling_price=59.99,
                reorder_point=20,
                safety_stock=8,
                supplier_id=sup.id,
                initial_stock=40,
                initial_warehouse_id=wh.id,
            ),
            db=db,
        )

        # 2. Inline Edit + Bin update + Archive + Restore
        upd_prod = update_product(
            prod.id,
            ProductUpdate(name="Pro USB Scanner", unit_cost=27.5, bin_location="B-14", warehouse_id=wh.id),
            db=db,
        )
        assert upd_prod.name == "Pro USB Scanner"
        assert upd_prod.warehouse_stocks[0].bin_location == "B-14"

        upd_wh = update_warehouse(wh.id, WarehouseUpdate(capacity=7500), db=db)
        assert upd_wh.capacity == 7500

        upd_sup = update_supplier(sup.id, SupplierUpdate(lead_time_days=4), db=db)
        assert upd_sup.lead_time_days == 4

        # Archive & verify hidden by default, visible with include_archived=True
        delete_product(prod.id, hard=False, db=db)
        assert len(list_products(search=None, category=None, include_archived=False, db=db)) == 0
        assert len(list_products(search=None, category=None, include_archived=True, db=db)) == 1
        update_product(prod.id, ProductUpdate(is_archived=False), db=db)
        assert len(list_products(search=None, category=None, include_archived=False, db=db)) == 1

        delete_warehouse(wh.id, hard=False, db=db)
        assert len(list_warehouses(include_archived=False, db=db)) == 0
        update_warehouse(wh.id, WarehouseUpdate(is_archived=False), db=db)
        assert len(list_warehouses(include_archived=False, db=db)) == 1

        # 3. Barcode / QR Lookup (plain SKU and SKU|BIN payload)
        lk1 = lookup_product_by_code("el-100", db=db)
        assert lk1.id == prod.id
        lk2 = lookup_product_by_code("EL-100|WH-01|B-14", db=db)
        assert lk2.sku == "EL-100"

        # 4. Bulk Import CSV (Suppliers) & XLSX (Products dry-run + commit) & Stock Counts
        csv_sup = "name,email,phone,lead_time_days,reliability_score\nApex Parts,sales@apex.test,555-0199,6,0.98\n"
        res_sup = bulk_import(
            "suppliers",
            BulkImportRequest(
                filename="sups.csv",
                content_base64=base64.b64encode(csv_sup.encode()).decode(),
                dry_run=False,
            ),
            db=db,
        )
        assert res_sup.created == 1
        assert len(list_suppliers(include_archived=False, db=db)) == 2

        xlsx_b64 = _make_minimal_xlsx([
            ["sku", "name", "category", "unit_cost", "selling_price", "initial_stock", "warehouse_code", "bin_location"],
            ["EL-200", "Thermal Label Printer", "Hardware", 85.0, 149.0, 15, "WH-01", "C-02"],
            ["BAD-ROW", "", "Hardware", -5, 10, 0, "NO-WH", "C-03"],
        ])
        dry = bulk_import(
            "products",
            BulkImportRequest(filename="catalog.xlsx", content_base64=xlsx_b64, dry_run=True),
            db=db,
        )
        assert dry.valid_rows == 1
        assert dry.skipped == 1
        assert len(dry.errors) >= 2

        commit_prod = bulk_import(
            "products",
            BulkImportRequest(filename="catalog.xlsx", content_base64=xlsx_b64, dry_run=False),
            db=db,
        )
        assert commit_prod.created == 1
        prod2 = lookup_product_by_code("EL-200", db=db)
        assert prod2.total_stock == 15

        csv_cnt = "sku,warehouse_code,counted_qty,bin_location,notes\nEL-200,WH-01,20,C-02,Cycle count\n"
        cnt_res = bulk_import(
            "stock-counts",
            BulkImportRequest(
                filename="counts.csv",
                content_base64=base64.b64encode(csv_cnt.encode()).decode(),
                dry_run=False,
            ),
            db=db,
        )
        assert cnt_res.updated == 1
        assert lookup_product_by_code("EL-200", db=db).total_stock == 20

        # 5. Manual Multi-SKU PO Builder with custom expected_date + CSV Export + Delete
        po = create_purchase_order(
            PurchaseOrderCreate(
                supplier_id=sup.id,
                warehouse_id=wh.id,
                expected_date=datetime(2027, 1, 15),
                notes="Q1 manual restock",
                items=[
                    PurchaseOrderItemCreate(product_id=prod.id, quantity=10, unit_cost=26.0),
                    PurchaseOrderItemCreate(product_id=prod2.id, quantity=5, unit_cost=80.0),
                ],
            ),
            db=db,
        )
        assert len(po.items) == 2
        assert po.total_cost == 660.0
        assert po.expected_date and po.expected_date.strftime("%Y-%m-%d") == "2027-01-15"

        po_csv = export_purchase_order_csv(po.id, db=db)
        po_text = po_csv.body.decode("utf-8")
        assert "EL-100" in po_text and "EL-200" in po_text

        del_res = delete_purchase_order(po.id, db=db)
        assert del_res["deleted"] is True

        # 6. One-Click Report Exports & Templates
        assert b"EL-100" in export_inventory_csv(include_archived=False, db=db).body
        assert b"COUNT-" in export_ledger_csv(limit=100, db=db).body
        assert b"EL-100" in export_reorders_csv(db=db).body
        assert b"EL-100" in export_abc_xyz_csv(db=db).body
        for ent in ("products", "stock-counts", "suppliers"):
            assert len(download_import_template(ent).body) > 10
    finally:
        db.close()


def test_seed_demo_data_and_ml_outputs():
    from seed import seed_demo_data

    _reset_db()
    db = SessionLocal()
    try:
        res = seed_demo_data(db, reset=True)
        assert res["seeded"] is True
        assert res["counts"]["warehouses"] == 3
        assert res["counts"]["suppliers"] == 4
        assert res["counts"]["products"] == 14
        assert res["counts"]["movements"] > 100
        assert res["counts"]["purchase_orders"] == 8

        # Verify ML models produce meaningful outputs on demo data
        recs = compute_reorder_recommendations(db)
        assert any(r["risk_level"] == "CRITICAL" for r in recs)

        anoms = detect_anomalies(db)
        assert len(anoms) >= 1

        abc = compute_abc_xyz_classification(db)
        assert len(abc) == 14

        # 1. Smart Warehouse Rebalancing + 1-click Execute Transfer
        reb = get_warehouse_rebalancing(db=db)
        assert len(reb["recommendations"]) >= 1
        assert reb["total_cash_saved"] > 0
        first_reb = reb["recommendations"][0]
        mv = execute_warehouse_rebalancing(
            RebalanceExecuteRequest(
                product_id=first_reb["product_id"],
                source_warehouse_id=first_reb["source_warehouse_id"],
                destination_warehouse_id=first_reb["destination_warehouse_id"],
                quantity=first_reb["recommended_transfer_qty"],
            ),
            db=db,
        )
        assert mv.movement_type == "TRANSFER_OUT"

        # 2. Dead Stock & Capital-Tied-Up Analyzer
        ds = get_dead_stock_analysis(days=60, db=db)
        assert ds["summary"]["flagged_skus"] >= 2
        assert ds["summary"]["total_trapped_capital"] > 0

        # 3. What-If Scenario Simulator (+30% demand, 2x lead time)
        sim = run_what_if_simulation(
            WhatIfRequest(demand_change_pct=30.0, lead_time_multiplier=2.0, service_level_z=1.65),
            db=db,
        )
        assert sim["simulated"]["working_capital_required"] >= sim["baseline"]["working_capital_required"]
        assert len(sim["items"]) == 14

        # 4. Dynamic Supplier Scorecard + Auto-Calibration
        cards = get_supplier_scorecard(db=db)
        assert len(cards) == 4
        assert any(c["needs_calibration"] for c in cards)
        cal = calibrate_suppliers(SupplierCalibrateRequest(supplier_id=None), db=db)
        assert cal["calibrated_count"] >= 1
    finally:
        db.close()


def test_sales_orders_fefo_batches_and_cycle_audit():
    from datetime import timedelta, timezone

    _reset_db()
    db = SessionLocal()
    try:
        wh = create_warehouse(
            WarehouseCreate(name="Audit Hub", code="WH-AUD", location="Denver, CO", capacity=2000),
            db=db,
        )
        prod = create_product(
            ProductCreate(
                sku="LOT-001",
                name="Thermal Adhesive Labels",
                category="Accessories",
                unit_cost=10.0,
                selling_price=24.0,
                reorder_point=10,
                safety_stock=5,
                initial_stock=0,
                initial_warehouse_id=wh.id,
            ),
            db=db,
        )

        # 1. Receive two batches with different expiry dates (FEFO)
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        b_early = create_batch(
            BatchCreate(
                product_id=prod.id,
                warehouse_id=wh.id,
                lot_number="LOT-EARLY",
                quantity=10,
                expiry_date=now + timedelta(days=10),
            ),
            db=db,
        )
        b_late = create_batch(
            BatchCreate(
                product_id=prod.id,
                warehouse_id=wh.id,
                lot_number="LOT-LATE",
                quantity=20,
                expiry_date=now + timedelta(days=90),
            ),
            db=db,
        )
        assert b_early.expiry_status == "EXPIRING_SOON"
        assert b_late.expiry_status == "OK"

        batches_resp = list_batches(warning_days=30, include_empty=False, db=db)
        assert batches_resp["summary"]["expiring_soon_batches"] == 1
        assert batches_resp["items"][0].lot_number == "LOT-EARLY"  # FEFO order

        # 2. Customer + Sales Order (DRAFT -> CONFIRMED reserves stock -> SHIPPED deducts FEFO!)
        cust = create_customer(
            CustomerCreate(name="Test Buyer LLC", email="buyer@test.local", address="100 Main St"),
            db=db,
        )
        assert len(list_customers(include_archived=False, db=db)) == 1

        so = create_sales_order(
            SalesOrderCreate(
                customer_id=cust.id,
                warehouse_id=wh.id,
                notes="Urgent order",
                items=[SalesOrderItemCreate(product_id=prod.id, quantity=12, unit_price=24.0)],
            ),
            db=db,
        )
        assert so.total_amount == 288.0

        so_conf = update_so_status(so.id, SalesOrderStatusUpdate(status="CONFIRMED"), db=db)
        assert so_conf.status == "CONFIRMED"
        p_after_conf = lookup_product_by_code("LOT-001", db=db)
        assert p_after_conf.warehouse_stocks[0].reserved_qty == 12
        assert p_after_conf.total_stock == 30

        so_ship = update_so_status(so.id, SalesOrderStatusUpdate(status="SHIPPED"), db=db)
        assert so_ship.status == "SHIPPED"
        p_after_ship = lookup_product_by_code("LOT-001", db=db)
        assert p_after_ship.warehouse_stocks[0].reserved_qty == 0
        assert p_after_ship.total_stock == 18

        # Verify FEFO deduction: LOT-EARLY (10u) fully consumed, LOT-LATE has 18u left!
        rem_batches = list_batches(warning_days=30, include_empty=False, db=db)["items"]
        assert len(rem_batches) == 1
        assert rem_batches[0].lot_number == "LOT-LATE"
        assert rem_batches[0].quantity == 18

        # Manual batch write-off
        after_wo = consume_batch(
            rem_batches[0].id,
            BatchConsumeRequest(quantity=3, movement_type="ADJUSTMENT", notes="Damaged box"),
            db=db,
        )
        assert after_wo.quantity == 15

        # 3. Cycle Counting & Physical Audit Mode
        bins = get_audit_bins(warehouse_id=wh.id, db=db)
        assert len(bins["bins"]) == 1
        assert bins["bins"][0]["system_qty"] == 15

        audit_res = reconcile_cycle_count(
            CycleCountReconcileRequest(
                warehouse_id=wh.id,
                audit_reason="Routine Cycle Count",
                notes="Q4 physical audit",
                counts=[CycleCountEntry(product_id=prod.id, counted_qty=13, bin_location="A-05")],
            ),
            db=db,
        )
        assert audit_res["variances_found"] == 1
        assert audit_res["net_unit_variance"] == -2
        assert audit_res["net_value_impact"] == -20.0
        assert lookup_product_by_code("LOT-001", db=db).total_stock == 13
    finally:
        db.close()
