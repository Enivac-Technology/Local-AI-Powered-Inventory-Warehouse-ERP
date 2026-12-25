from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, Field


# --- Warehouses ---
class WarehouseCreate(BaseModel):
    name: str
    code: str
    location: str
    capacity: int = 10000


class WarehouseOut(WarehouseCreate):
    id: int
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


class SupplierOut(SupplierCreate):
    id: int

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
    name: Optional[str] = None
    category: Optional[str] = None
    description: Optional[str] = None
    unit_cost: Optional[float] = Field(default=None, ge=0)
    selling_price: Optional[float] = Field(default=None, ge=0)
    reorder_point: Optional[int] = Field(default=None, ge=0)
    safety_stock: Optional[int] = Field(default=None, ge=0)
    supplier_id: Optional[int] = None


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
    created_at: datetime


# --- Purchase Orders ---
class PurchaseOrderItemCreate(BaseModel):
    product_id: int
    quantity: int = Field(gt=0)
    unit_cost: Optional[float] = None


class PurchaseOrderCreate(BaseModel):
    supplier_id: int
    warehouse_id: int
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
    created_at: datetime
    received_at: Optional[datetime]
    total_cost: float
    items: List[PurchaseOrderItemOut] = []


class PurchaseOrderStatusUpdate(BaseModel):
    status: str  # DRAFT, ORDERED, RECEIVED, CANCELLED


# --- Offline AI Query ---
class QueryRequest(BaseModel):
    query: str
