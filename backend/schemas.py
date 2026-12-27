from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


# --- Warehouses ---
class WarehouseCreate(BaseModel):
    name: str
    code: str
    location: str
    capacity: int = 10000


class WarehouseUpdate(BaseModel):
    name: Optional[str] = None
    code: Optional[str] = None
    location: Optional[str] = None
    capacity: Optional[int] = Field(default=None, ge=1)
    is_archived: Optional[bool] = None


class WarehouseOut(WarehouseCreate):
    id: int
    is_archived: bool = False
    total_units: int = 0
    total_value: float = 0.0
    utilization_pct: float = 0.0

    class Config:
        from_attributes = True


# --- Suppliers ---
class SupplierCreate(BaseModel):
    name: str
    email: Optional[str] = None
    phone: Optional[str] = None
    lead_time_days: int = Field(default=7, ge=1)
    reliability_score: float = Field(default=0.95, ge=0.0, le=1.0)


class SupplierUpdate(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    lead_time_days: Optional[int] = Field(default=None, ge=1)
    reliability_score: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    is_archived: Optional[bool] = None


class SupplierOut(SupplierCreate):
    id: int
    is_archived: bool = False

    class Config:
        from_attributes = True


# --- Products & Inventory ---
class ProductCreate(BaseModel):
    sku: str
    name: str
    category: str
    description: str = ""
    unit_cost: float = Field(ge=0)
    selling_price: float = Field(ge=0)
    reorder_point: int = Field(default=25, ge=0)
    safety_stock: int = Field(default=10, ge=0)
    supplier_id: Optional[int] = None
    initial_stock: int = Field(default=0, ge=0)
    initial_warehouse_id: Optional[int] = None


class ProductUpdate(BaseModel):
    sku: Optional[str] = None
    name: Optional[str] = None
    category: Optional[str] = None
    description: Optional[str] = None
    unit_cost: Optional[float] = Field(default=None, ge=0)
    selling_price: Optional[float] = Field(default=None, ge=0)
    reorder_point: Optional[int] = Field(default=None, ge=0)
    safety_stock: Optional[int] = Field(default=None, ge=0)
    supplier_id: Optional[int] = None
    is_archived: Optional[bool] = None
    bin_location: Optional[str] = None
    warehouse_id: Optional[int] = None


class WarehouseStockOut(BaseModel):
    warehouse_id: int
    warehouse_name: str
    warehouse_code: str
    quantity_on_hand: int
    reserved_qty: int
    bin_location: str


class ProductOut(BaseModel):
    id: int
    sku: str
    name: str
    category: str
    description: str
    unit_cost: float
    selling_price: float
    reorder_point: int
    safety_stock: int
    supplier_id: Optional[int]
    supplier_name: Optional[str] = None
    lead_time_days: int = 7
    total_stock: int = 0
    inventory_value: float = 0.0
    status: str = "HEALTHY"
    is_archived: bool = False
    warehouse_stocks: List[WarehouseStockOut] = []


# --- Stock Movements ---
class StockMovementCreate(BaseModel):
    product_id: int
    warehouse_id: int
    movement_type: str  # IN, OUT, TRANSFER, ADJUSTMENT
    quantity: int  # positive for IN/OUT/TRANSFER; signed or positive for ADJUSTMENT
    destination_warehouse_id: Optional[int] = None
    unit_price: Optional[float] = None
    reference: str = ""
    notes: str = ""
    lot_number: Optional[str] = None
    expiry_date: Optional[datetime] = None


class StockMovementOut(BaseModel):
    id: int
    product_id: int
    product_sku: str
    product_name: str
    warehouse_id: int
    warehouse_name: str
    movement_type: str
    quantity: int
    unit_price: float
    reference: str
    notes: str
    performed_by: str = "System"
    created_at: datetime


# --- Purchase Orders ---
class PurchaseOrderItemCreate(BaseModel):
    product_id: int
    quantity: int = Field(gt=0)
    unit_cost: Optional[float] = None


class PurchaseOrderCreate(BaseModel):
    supplier_id: int
    warehouse_id: int
    expected_date: Optional[datetime] = None
    notes: str = ""
    items: List[PurchaseOrderItemCreate]


class PurchaseOrderItemOut(BaseModel):
    id: int
    product_id: int
    product_sku: str
    product_name: str
    quantity: int
    unit_cost: float
    line_total: float


class PurchaseOrderOut(BaseModel):
    id: int
    po_number: str
    supplier_id: int
    supplier_name: str
    warehouse_id: int
    warehouse_name: str
    status: str
    expected_date: Optional[datetime]
    notes: str
    approved_by: str = ""
    created_at: datetime
    received_at: Optional[datetime]
    total_cost: float
    items: List[PurchaseOrderItemOut] = []


class PurchaseOrderStatusUpdate(BaseModel):
    status: str  # DRAFT, ORDERED, RECEIVED, CANCELLED


# --- Offline AI Query ---
class QueryRequest(BaseModel):
    query: str


# --- Bulk Import / Export ---
class BulkImportRequest(BaseModel):
    filename: str
    content_base64: str
    dry_run: bool = False
    update_existing: bool = True


class ImportRowError(BaseModel):
    row: int
    field: str
    message: str


class BulkImportResult(BaseModel):
    entity: str
    dry_run: bool
    total_rows: int
    valid_rows: int
    created: int
    updated: int
    skipped: int
    errors: List[ImportRowError] = []
    preview: List[Dict[str, Any]] = []
    columns: List[str] = []


# --- Smarter Offline AI ---
class RebalanceExecuteRequest(BaseModel):
    product_id: int
    source_warehouse_id: int
    destination_warehouse_id: int
    quantity: int = Field(gt=0)


class WhatIfRequest(BaseModel):
    demand_change_pct: float = Field(default=0.0, ge=-80.0, le=300.0)
    lead_time_multiplier: float = Field(default=1.0, ge=0.25, le=4.0)
    service_level_z: float = Field(default=1.65, ge=1.0, le=2.58)


class SupplierCalibrateRequest(BaseModel):
    supplier_id: Optional[int] = None


# --- Customers & Sales Orders ---
class CustomerCreate(BaseModel):
    name: str
    email: Optional[str] = None
    phone: Optional[str] = None
    address: str = ""


class CustomerUpdate(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    is_archived: Optional[bool] = None


class CustomerOut(CustomerCreate):
    id: int
    is_archived: bool = False
    order_count: int = 0
    total_revenue: float = 0.0

    class Config:
        from_attributes = True


class SalesOrderItemCreate(BaseModel):
    product_id: int
    quantity: int = Field(gt=0)
    unit_price: Optional[float] = None


class SalesOrderCreate(BaseModel):
    customer_id: int
    warehouse_id: int
    due_date: Optional[datetime] = None
    notes: str = ""
    items: List[SalesOrderItemCreate]


class SalesOrderItemOut(BaseModel):
    id: int
    product_id: int
    product_sku: str
    product_name: str
    quantity: int
    unit_price: float
    line_total: float


class SalesOrderOut(BaseModel):
    id: int
    so_number: str
    customer_id: int
    customer_name: str
    customer_email: Optional[str] = None
    customer_address: str = ""
    warehouse_id: int
    warehouse_name: str
    warehouse_code: str = ""
    status: str
    due_date: Optional[datetime]
    notes: str
    created_at: datetime
    shipped_at: Optional[datetime]
    total_amount: float
    items: List[SalesOrderItemOut] = []


class SalesOrderStatusUpdate(BaseModel):
    status: str  # DRAFT, CONFIRMED, SHIPPED, CANCELLED


# --- Batch / Lot & FEFO Expiry Tracking ---
class BatchCreate(BaseModel):
    product_id: int
    warehouse_id: int
    lot_number: str
    quantity: int = Field(gt=0)
    expiry_date: Optional[datetime] = None
    notes: str = ""


class BatchConsumeRequest(BaseModel):
    quantity: int = Field(gt=0)
    movement_type: str = "OUT"  # OUT or ADJUSTMENT (write-off)
    notes: str = ""


class BatchOut(BaseModel):
    id: int
    product_id: int
    product_sku: str
    product_name: str
    category: str
    unit_cost: float
    warehouse_id: int
    warehouse_name: str
    warehouse_code: str
    lot_number: str
    quantity: int
    batch_value: float
    expiry_date: Optional[datetime]
    days_until_expiry: Optional[int]
    expiry_status: str  # EXPIRED, EXPIRING_SOON, OK, NO_EXPIRY
    received_at: datetime
    notes: str


# --- Cycle Counting & Physical Audit ---
class CycleCountEntry(BaseModel):
    product_id: int
    counted_qty: int = Field(ge=0)
    bin_location: Optional[str] = None
    reason: Optional[str] = None


class CycleCountReconcileRequest(BaseModel):
    warehouse_id: int
    audit_reason: str = "Routine Cycle Count"
    notes: str = ""
    counts: List[CycleCountEntry]


# --- RBAC, Users, Audit Trail & Alert Center ---
class LoginRequest(BaseModel):
    username: str
    password: str


class FirebaseLoginRequest(BaseModel):
    id_token: str


class UserCreate(BaseModel):
    username: str
    full_name: str
    email: Optional[str] = None
    role: str = "VIEWER"
    password: str = Field(min_length=4)


class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    role: Optional[str] = None
    is_active: Optional[bool] = None
    password: Optional[str] = Field(default=None, min_length=4)


class UserOut(BaseModel):
    id: int
    username: str
    full_name: str
    email: Optional[str] = None
    role: str
    is_active: bool
    created_at: datetime

    class Config:
        from_attributes = True


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class AuditLogOut(BaseModel):
    id: int
    username: str
    user_role: str
    action: str
    entity_type: str
    entity_id: str
    summary: str
    created_at: datetime

    class Config:
        from_attributes = True


class AlertConfigUpdate(BaseModel):
    stockout_critical_days: Optional[int] = Field(default=None, ge=1, le=90)
    anomaly_score_threshold: Optional[float] = Field(default=None, ge=10.0, le=100.0)
    expiry_warning_days: Optional[int] = Field(default=None, ge=1, le=365)
    webhook_url: Optional[str] = None
    email_recipients: Optional[str] = None


class AlertConfigOut(BaseModel):
    stockout_critical_days: int
    anomaly_score_threshold: float
    expiry_warning_days: int
    webhook_url: str
    email_recipients: str

    class Config:
        from_attributes = True


# --- Returns & Damaged Goods (RMA) ---
class ReturnCreate(BaseModel):
    return_type: str = "CUSTOMER"  # CUSTOMER or SUPPLIER
    party_name: str
    product_id: int
    warehouse_id: int
    quantity: int = Field(gt=0)
    unit_amount: Optional[float] = None
    disposition: str = "RESTOCK"  # RESTOCK or DAMAGED
    reason: str = ""
    reference: str = ""


class ReturnOut(BaseModel):
    id: int
    rma_number: str
    return_type: str
    party_name: str
    product_id: int
    product_sku: str
    product_name: str
    warehouse_id: int
    warehouse_name: str
    warehouse_code: str
    quantity: int
    unit_amount: float
    credit_amount: float
    disposition: str
    reason: str
    reference: str
    status: str
    performed_by: str
    created_at: datetime


# --- Product Bundles / Kits ---
class BundleItemCreate(BaseModel):
    product_id: int
    quantity: int = Field(gt=0)


class BundleCreate(BaseModel):
    sku: str
    name: str
    description: str = ""
    bundle_price: float = Field(ge=0)
    items: List[BundleItemCreate]


class BundleSellRequest(BaseModel):
    warehouse_id: int
    quantity: int = Field(default=1, gt=0)
    customer_name: str = ""
    notes: str = ""


class BundleItemOut(BaseModel):
    id: int
    product_id: int
    product_sku: str
    product_name: str
    quantity: int
    unit_cost: float
    selling_price: float
    total_stock: int


class BundleOut(BaseModel):
    id: int
    sku: str
    name: str
    description: str
    bundle_price: float
    component_cost_total: float
    separate_retail_total: float
    buildable_qty: int
    items: List[BundleItemOut] = []


# --- Multi-Currency & Tax Settings ---
class BusinessSettingsUpdate(BaseModel):
    company_name: Optional[str] = None
    currency_code: Optional[str] = None
    currency_symbol: Optional[str] = None
    tax_name: Optional[str] = None
    default_tax_rate: Optional[float] = Field(default=None, ge=0.0, le=50.0)


class BusinessSettingsOut(BaseModel):
    company_name: str
    currency_code: str
    currency_symbol: str
    tax_name: str
    default_tax_rate: float

    class Config:
        from_attributes = True


# --- Integrations (Shopify / WooCommerce) ---
class StoreIntegrationCreate(BaseModel):
    platform: str  # SHOPIFY or WOOCOMMERCE
    store_name: str
    store_url: str
    api_key: str = ""
    api_secret: str = ""
    default_warehouse_id: Optional[int] = None
    auto_sync_enabled: bool = True


class StoreIntegrationOut(BaseModel):
    id: int
    platform: str
    store_name: str
    store_url: str
    has_credentials: bool
    default_warehouse_id: Optional[int]
    warehouse_code: str = ""
    auto_sync_enabled: bool
    last_synced_at: Optional[datetime]
    last_sync_status: str
    created_at: datetime
