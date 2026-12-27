import base64
import csv
import io
import re
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from models import InventoryLevel, Product, PurchaseOrder, StockMovement, Supplier, Warehouse
from schemas import BulkImportResult, ImportRowError


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _norm_header(h: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", (h or "").strip().lower()).strip("_")


def _col_letters_to_index(col_ref: str) -> int:
    letters = "".join(ch for ch in col_ref if ch.isalpha()).upper()
    idx = 0
    for ch in letters:
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return max(0, idx - 1)


def _parse_xlsx_bytes(raw: bytes) -> Tuple[List[str], List[Dict[str, str]]]:
    """Minimal dependency-free .xlsx parser using stdlib zipfile + ElementTree."""
    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        shared_strings: List[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in ss_root.iter():
                if si.tag.endswith("}si") or si.tag == "si":
                    parts = []
                    for t in si.iter():
                        if (t.tag.endswith("}t") or t.tag == "t") and t.text:
                            parts.append(t.text)
                    shared_strings.append("".join(parts))

        sheet_name = None
        for candidate in zf.namelist():
            if candidate.startswith("xl/worksheets/sheet") and candidate.endswith(".xml"):
                sheet_name = candidate
                break
        if not sheet_name:
            raise ValueError("No worksheet found inside .xlsx file")

        sheet_root = ET.fromstring(zf.read(sheet_name))
        grid: List[List[str]] = []
        for row_el in sheet_root.iter():
            if not (row_el.tag.endswith("}row") or row_el.tag == "row"):
                continue
            row_vals: Dict[int, str] = {}
            max_col = -1
            for c_el in row_el:
                if not (c_el.tag.endswith("}c") or c_el.tag == "c"):
                    continue
                ref = c_el.attrib.get("r", "")
                col_idx = _col_letters_to_index(ref) if ref else (max_col + 1)
                max_col = max(max_col, col_idx)
                cell_type = c_el.attrib.get("t", "")
                val = ""
                if cell_type == "inlineStr":
                    parts = []
                    for t in c_el.iter():
                        if (t.tag.endswith("}t") or t.tag == "t") and t.text:
                            parts.append(t.text)
                    val = "".join(parts)
                else:
                    v_el = next((ch for ch in c_el if ch.tag.endswith("}v") or ch.tag == "v"), None)
                    if v_el is not None and v_el.text is not None:
                        if cell_type == "s":
                            s_idx = int(v_el.text)
                            val = shared_strings[s_idx] if 0 <= s_idx < len(shared_strings) else ""
                        else:
                            val = v_el.text
                row_vals[col_idx] = val.strip()
            if max_col >= 0:
                row_list = [row_vals.get(i, "") for i in range(max_col + 1)]
                if any(cell != "" for cell in row_list):
                    grid.append(row_list)

    if not grid:
        return [], []
    headers = [_norm_header(h) for h in grid[0]]
    rows: List[Dict[str, str]] = []
    for raw_row in grid[1:]:
        rec: Dict[str, str] = {}
        for i, h in enumerate(headers):
            if not h:
                continue
            rec[h] = raw_row[i].strip() if i < len(raw_row) else ""
        if any(v != "" for v in rec.values()):
            rows.append(rec)
    return [h for h in headers if h], rows


def _parse_csv_bytes(raw: bytes) -> Tuple[List[str], List[Dict[str, str]]]:
    text = raw.decode("utf-8-sig", errors="replace")
    reader = csv.reader(io.StringIO(text))
    raw_rows = [r for r in reader if any(cell.strip() != "" for cell in r)]
    if not raw_rows:
        return [], []
    headers = [_norm_header(h) for h in raw_rows[0]]
    rows: List[Dict[str, str]] = []
    for r in raw_rows[1:]:
        rec: Dict[str, str] = {}
        for i, h in enumerate(headers):
            if not h:
                continue
            rec[h] = r[i].strip() if i < len(r) else ""
        if any(v != "" for v in rec.values()):
            rows.append(rec)
    return [h for h in headers if h], rows


def parse_tabular_file(filename: str, content_base64: str) -> Tuple[List[str], List[Dict[str, str]]]:
    try:
        raw = base64.b64decode(content_base64)
    except Exception as exc:
        raise ValueError(f"Invalid base64 file content: {exc}") from exc

    lower = (filename or "").lower()
    if lower.endswith(".xlsx"):
        return _parse_xlsx_bytes(raw)
    if lower.endswith(".xls"):
        raise ValueError("Legacy binary .xls is not supported. Please save as .xlsx or .csv.")
    return _parse_csv_bytes(raw)


def _parse_float(val: str, field: str, default: Optional[float] = None, min_val: Optional[float] = None, max_val: Optional[float] = None) -> float:
    if val == "" or val is None:
        if default is not None:
            return default
        raise ValueError(f"{field} is required")
    cleaned = str(val).replace("$", "").replace(",", "").strip()
    num = float(cleaned)
    if min_val is not None and num < min_val:
        raise ValueError(f"{field} must be >= {min_val}")
    if max_val is not None and num > max_val:
        raise ValueError(f"{field} must be <= {max_val}")
    return num


def _parse_int(val: str, field: str, default: Optional[int] = None, min_val: Optional[int] = None) -> int:
    if val == "" or val is None:
        if default is not None:
            return default
        raise ValueError(f"{field} is required")
    cleaned = str(val).replace(",", "").strip()
    num = int(round(float(cleaned)))
    if min_val is not None and num < min_val:
        raise ValueError(f"{field} must be >= {min_val}")
    return num


def _get_or_create_level(db: Session, product_id: int, warehouse_id: int, bin_location: Optional[str] = None) -> InventoryLevel:
    lvl = (
        db.query(InventoryLevel)
        .filter(InventoryLevel.product_id == product_id, InventoryLevel.warehouse_id == warehouse_id)
        .first()
    )
    if not lvl:
        lvl = InventoryLevel(
            product_id=product_id,
            warehouse_id=warehouse_id,
            quantity_on_hand=0,
            bin_location=bin_location or "A-01",
        )
        db.add(lvl)
        db.flush()
    elif bin_location:
        lvl.bin_location = bin_location
    return lvl


def import_products(
    db: Session,
    columns: List[str],
    rows: List[Dict[str, str]],
    dry_run: bool = False,
    update_existing: bool = True,
) -> BulkImportResult:
    required = {"sku", "name", "category", "unit_cost", "selling_price"}
    missing_cols = sorted(required - set(columns))
    if missing_cols:
        return BulkImportResult(
            entity="products",
            dry_run=dry_run,
            total_rows=len(rows),
            valid_rows=0,
            created=0,
            updated=0,
            skipped=len(rows),
            errors=[ImportRowError(row=1, field="columns", message=f"Missing required column(s): {', '.join(missing_cols)}")],
            preview=[],
            columns=columns,
        )

    existing_products = {p.sku.lower(): p for p in db.query(Product).all()}
    suppliers_by_name = {s.name.lower(): s for s in db.query(Supplier).all()}
    warehouses_by_code = {w.code.lower(): w for w in db.query(Warehouse).all()}
    default_wh = db.query(Warehouse).filter(Warehouse.is_archived == False).first()  # noqa: E712

    errors: List[ImportRowError] = []
    preview: List[Dict[str, Any]] = []
    valid_count = 0
    created = 0
    updated = 0
    skipped = 0

    for idx, row in enumerate(rows, start=2):
        row_errors: List[ImportRowError] = []
        sku = row.get("sku", "").strip()
        name = row.get("name", "").strip()
        category = row.get("category", "").strip()
        description = row.get("description", "").strip()
        if not sku:
            row_errors.append(ImportRowError(row=idx, field="sku", message="SKU is required"))
        if not name:
            row_errors.append(ImportRowError(row=idx, field="name", message="Product name is required"))
        if not category:
            row_errors.append(ImportRowError(row=idx, field="category", message="Category is required"))

        unit_cost = 0.0
        selling_price = 0.0
        reorder_point = 25
        safety_stock = 10
        initial_stock = 0
        try:
            unit_cost = _parse_float(row.get("unit_cost", ""), "unit_cost", min_val=0.0)
        except ValueError as e:
            row_errors.append(ImportRowError(row=idx, field="unit_cost", message=str(e)))
        try:
            selling_price = _parse_float(row.get("selling_price", ""), "selling_price", min_val=0.0)
        except ValueError as e:
            row_errors.append(ImportRowError(row=idx, field="selling_price", message=str(e)))
        try:
            reorder_point = _parse_int(row.get("reorder_point", ""), "reorder_point", default=25, min_val=0)
        except ValueError as e:
            row_errors.append(ImportRowError(row=idx, field="reorder_point", message=str(e)))
        try:
            safety_stock = _parse_int(row.get("safety_stock", ""), "safety_stock", default=10, min_val=0)
        except ValueError as e:
            row_errors.append(ImportRowError(row=idx, field="safety_stock", message=str(e)))
        try:
            initial_stock = _parse_int(row.get("initial_stock", ""), "initial_stock", default=0, min_val=0)
        except ValueError as e:
            row_errors.append(ImportRowError(row=idx, field="initial_stock", message=str(e)))

        sup_name = row.get("supplier_name", "").strip()
        supplier_id = None
        if sup_name:
            sup = suppliers_by_name.get(sup_name.lower())
            if not sup:
                row_errors.append(ImportRowError(row=idx, field="supplier_name", message=f"Unknown supplier '{sup_name}'"))
            else:
                supplier_id = sup.id

        wh_code = row.get("warehouse_code", "").strip()
        wh_id = default_wh.id if default_wh else None
        if wh_code:
            wh = warehouses_by_code.get(wh_code.lower())
            if not wh:
                row_errors.append(ImportRowError(row=idx, field="warehouse_code", message=f"Unknown warehouse code '{wh_code}'"))
            else:
                wh_id = wh.id

        bin_loc = row.get("bin_location", "").strip() or "A-01"

        if row_errors:
            errors.extend(row_errors)
            skipped += 1
            continue

        valid_count += 1
        existing = existing_products.get(sku.lower())
        action = "UPDATE" if existing else "CREATE"
        if existing and not update_existing:
            action = "SKIP"
            skipped += 1
        elif existing:
            updated += 1
        else:
            created += 1

        if len(preview) < 15:
            preview.append(
                {
                    "row": idx,
                    "action": action,
                    "sku": sku,
                    "name": name,
                    "category": category,
                    "unit_cost": unit_cost,
                    "selling_price": selling_price,
                    "initial_stock": initial_stock,
                    "bin_location": bin_loc,
                }
            )

        if dry_run or action == "SKIP":
            continue

        if existing:
            existing.name = name
            existing.category = category
            if description:
                existing.description = description
            existing.unit_cost = unit_cost
            existing.selling_price = selling_price
            existing.reorder_point = reorder_point
            existing.safety_stock = safety_stock
            if supplier_id is not None:
                existing.supplier_id = supplier_id
            existing.is_archived = False
            if wh_id is not None and row.get("bin_location", "").strip():
                _get_or_create_level(db, existing.id, wh_id, bin_location=bin_loc)
        else:
            prod = Product(
                sku=sku,
                name=name,
                category=category,
                description=description,
                unit_cost=unit_cost,
                selling_price=selling_price,
                reorder_point=reorder_point,
                safety_stock=safety_stock,
                supplier_id=supplier_id,
                is_archived=False,
            )
            db.add(prod)
            db.flush()
            existing_products[sku.lower()] = prod
            if wh_id is not None:
                lvl = _get_or_create_level(db, prod.id, wh_id, bin_location=bin_loc)
                lvl.quantity_on_hand = initial_stock
                if initial_stock > 0:
                    db.add(
                        StockMovement(
                            product_id=prod.id,
                            warehouse_id=wh_id,
                            movement_type="IN",
                            quantity=initial_stock,
                            unit_price=unit_cost,
                            reference="BULK-IMPORT",
                            notes="Imported initial stock",
                        )
                    )

    if not dry_run:
        db.commit()

    return BulkImportResult(
        entity="products",
        dry_run=dry_run,
        total_rows=len(rows),
        valid_rows=valid_count,
        created=created,
        updated=updated,
        skipped=skipped,
        errors=errors[:100],
        preview=preview,
        columns=columns,
    )


def import_stock_counts(
    db: Session,
    columns: List[str],
    rows: List[Dict[str, str]],
    dry_run: bool = False,
) -> BulkImportResult:
    required = {"sku", "warehouse_code", "counted_qty"}
    missing_cols = sorted(required - set(columns))
    if missing_cols:
        return BulkImportResult(
            entity="stock-counts",
            dry_run=dry_run,
            total_rows=len(rows),
            valid_rows=0,
            created=0,
            updated=0,
            skipped=len(rows),
            errors=[ImportRowError(row=1, field="columns", message=f"Missing required column(s): {', '.join(missing_cols)}")],
            preview=[],
            columns=columns,
        )

    products_by_sku = {p.sku.lower(): p for p in db.query(Product).all()}
    warehouses_by_code = {w.code.lower(): w for w in db.query(Warehouse).all()}

    errors: List[ImportRowError] = []
    preview: List[Dict[str, Any]] = []
    valid_count = 0
    updated = 0
    skipped = 0

    for idx, row in enumerate(rows, start=2):
        row_errors: List[ImportRowError] = []
        sku = row.get("sku", "").strip()
        wh_code = row.get("warehouse_code", "").strip()
        bin_loc = row.get("bin_location", "").strip()
        notes = row.get("notes", "").strip() or "Bulk stock count reconciliation"

        prod = products_by_sku.get(sku.lower()) if sku else None
        if not prod:
            row_errors.append(ImportRowError(row=idx, field="sku", message=f"Product SKU '{sku}' not found"))
        wh = warehouses_by_code.get(wh_code.lower()) if wh_code else None
        if not wh:
            row_errors.append(ImportRowError(row=idx, field="warehouse_code", message=f"Warehouse code '{wh_code}' not found"))

        counted_qty = 0
        try:
            counted_qty = _parse_int(row.get("counted_qty", ""), "counted_qty", min_val=0)
        except ValueError as e:
            row_errors.append(ImportRowError(row=idx, field="counted_qty", message=str(e)))

        if row_errors:
            errors.extend(row_errors)
            skipped += 1
            continue

        assert prod is not None and wh is not None
        lvl = (
            db.query(InventoryLevel)
            .filter(InventoryLevel.product_id == prod.id, InventoryLevel.warehouse_id == wh.id)
            .first()
        )
        current_qty = lvl.quantity_on_hand if lvl else 0
        delta = counted_qty - current_qty
        valid_count += 1
        updated += 1

        if len(preview) < 15:
            preview.append(
                {
                    "row": idx,
                    "action": "ADJUST" if delta != 0 else "MATCH",
                    "sku": prod.sku,
                    "warehouse_code": wh.code,
                    "current_qty": current_qty,
                    "counted_qty": counted_qty,
                    "delta": delta,
                    "bin_location": bin_loc or (lvl.bin_location if lvl else "A-01"),
                }
            )

        if dry_run:
            continue

        lvl = _get_or_create_level(db, prod.id, wh.id, bin_location=bin_loc or None)
        lvl.quantity_on_hand = counted_qty
        if delta != 0:
            db.add(
                StockMovement(
                    product_id=prod.id,
                    warehouse_id=wh.id,
                    movement_type="ADJUSTMENT",
                    quantity=delta,
                    unit_price=prod.unit_cost,
                    reference=f"COUNT-{_utcnow().strftime('%Y%m%d')}",
                    notes=notes,
                )
            )

    if not dry_run:
        db.commit()

    return BulkImportResult(
        entity="stock-counts",
        dry_run=dry_run,
        total_rows=len(rows),
        valid_rows=valid_count,
        created=0,
        updated=updated,
        skipped=skipped,
        errors=errors[:100],
        preview=preview,
        columns=columns,
    )


def import_suppliers(
    db: Session,
    columns: List[str],
    rows: List[Dict[str, str]],
    dry_run: bool = False,
    update_existing: bool = True,
) -> BulkImportResult:
    required = {"name"}
    missing_cols = sorted(required - set(columns))
    if missing_cols:
        return BulkImportResult(
            entity="suppliers",
            dry_run=dry_run,
            total_rows=len(rows),
            valid_rows=0,
            created=0,
            updated=0,
            skipped=len(rows),
            errors=[ImportRowError(row=1, field="columns", message=f"Missing required column(s): {', '.join(missing_cols)}")],
            preview=[],
            columns=columns,
        )

    existing_sups = {s.name.lower(): s for s in db.query(Supplier).all()}
    errors: List[ImportRowError] = []
    preview: List[Dict[str, Any]] = []
    valid_count = 0
    created = 0
    updated = 0
    skipped = 0

    for idx, row in enumerate(rows, start=2):
        row_errors: List[ImportRowError] = []
        name = row.get("name", "").strip()
        email = row.get("email", "").strip() or None
        phone = row.get("phone", "").strip() or None
        if not name:
            row_errors.append(ImportRowError(row=idx, field="name", message="Supplier name is required"))

        lead_time = 7
        reliability = 0.95
        try:
            lead_time = _parse_int(row.get("lead_time_days", ""), "lead_time_days", default=7, min_val=1)
        except ValueError as e:
            row_errors.append(ImportRowError(row=idx, field="lead_time_days", message=str(e)))
        try:
            reliability = _parse_float(row.get("reliability_score", ""), "reliability_score", default=0.95, min_val=0.0, max_val=1.0)
        except ValueError as e:
            row_errors.append(ImportRowError(row=idx, field="reliability_score", message=str(e)))

        if row_errors:
            errors.extend(row_errors)
            skipped += 1
            continue

        valid_count += 1
        existing = existing_sups.get(name.lower())
        action = "UPDATE" if existing else "CREATE"
        if existing and not update_existing:
            action = "SKIP"
            skipped += 1
        elif existing:
            updated += 1
        else:
            created += 1

        if len(preview) < 15:
            preview.append(
                {
                    "row": idx,
                    "action": action,
                    "name": name,
                    "email": email or "",
                    "phone": phone or "",
                    "lead_time_days": lead_time,
                    "reliability_score": reliability,
                }
            )

        if dry_run or action == "SKIP":
            continue

        if existing:
            if email is not None:
                existing.email = email
            if phone is not None:
                existing.phone = phone
            existing.lead_time_days = lead_time
            existing.reliability_score = reliability
            existing.is_archived = False
        else:
            sup = Supplier(
                name=name,
                email=email,
                phone=phone,
                lead_time_days=lead_time,
                reliability_score=reliability,
                is_archived=False,
            )
            db.add(sup)
            db.flush()
            existing_sups[name.lower()] = sup

    if not dry_run:
        db.commit()

    return BulkImportResult(
        entity="suppliers",
        dry_run=dry_run,
        total_rows=len(rows),
        valid_rows=valid_count,
        created=created,
        updated=updated,
        skipped=skipped,
        errors=errors[:100],
        preview=preview,
        columns=columns,
    )


def rows_to_csv_bytes(headers: List[str], rows: List[List[Any]]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(headers)
    for r in rows:
        writer.writerow(r)
    # UTF-8 BOM ensures Excel opens UTF-8 CSV cleanly without garbled characters
    return ("\ufeff" + buf.getvalue()).encode("utf-8")


TEMPLATES: Dict[str, Tuple[List[str], List[List[Any]]]] = {
    "products": (
        [
            "sku",
            "name",
            "category",
            "unit_cost",
            "selling_price",
            "reorder_point",
            "safety_stock",
            "initial_stock",
            "warehouse_code",
            "bin_location",
            "supplier_name",
            "description",
        ],
        [
            [
                "SKU-1001",
                "Wireless Barcode Scanner",
                "Hardware",
                "28.50",
                "69.99",
                "25",
                "10",
                "60",
                "WH-01",
                "A-01",
                "",
                "2.4GHz USB + Bluetooth handheld scanner",
            ]
        ],
    ),
    "stock-counts": (
        ["sku", "warehouse_code", "counted_qty", "bin_location", "notes"],
        [["SKU-1001", "WH-01", "58", "A-01", "Q4 physical cycle count"]],
    ),
    "suppliers": (
        ["name", "email", "phone", "lead_time_days", "reliability_score"],
        [["Global Parts Supply Co.", "orders@globalparts.example", "+1-555-0199", "5", "0.97"]],
    ),
}


def build_po_csv(po: PurchaseOrder) -> bytes:
    headers = [
        "PO Number",
        "Status",
        "Supplier",
        "Warehouse",
        "Expected Date",
        "SKU",
        "Product Name",
        "Quantity",
        "Unit Cost",
        "Line Total",
        "Notes",
    ]
    rows: List[List[Any]] = []
    exp = po.expected_date.strftime("%Y-%m-%d") if po.expected_date else ""
    sup_name = po.supplier.name if po.supplier else ""
    wh_name = po.warehouse.name if po.warehouse else ""
    for it in po.items:
        rows.append(
            [
                po.po_number,
                po.status,
                sup_name,
                wh_name,
                exp,
                it.product.sku if it.product else "",
                it.product.name if it.product else "",
                it.quantity,
                f"{it.unit_cost:.2f}",
                f"{it.quantity * it.unit_cost:.2f}",
                po.notes or "",
            ]
        )
    return rows_to_csv_bytes(headers, rows)
