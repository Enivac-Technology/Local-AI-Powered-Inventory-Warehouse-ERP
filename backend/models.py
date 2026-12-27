from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    Integer,
    String,
    Float,
    DateTime,
    ForeignKey,
    UniqueConstraint,
    Text,
)
from sqlalchemy.orm import relationship
from database import Base


def utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Warehouse(Base):
    __tablename__ = "warehouses"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    code = Column(String(32), unique=True, nullable=False, index=True)
    location = Column(String(200), nullable=False)
    capacity = Column(Integer, default=10000)
    is_archived = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=utcnow)

    inventory_levels = relationship("InventoryLevel", back_populates="warehouse", cascade="all, delete-orphan")
    movements = relationship("StockMovement", back_populates="warehouse")


class Supplier(Base):
    __tablename__ = "suppliers"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(150), nullable=False)
    email = Column(String(150), nullable=True)
    phone = Column(String(50), nullable=True)
    lead_time_days = Column(Integer, default=7, nullable=False)
    reliability_score = Column(Float, default=0.95, nullable=False)
    is_archived = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=utcnow)

    products = relationship("Product", back_populates="supplier")
    purchase_orders = relationship("PurchaseOrder", back_populates="supplier")


class Product(Base):
    __tablename__ = "products"

    id = Column(Integer, primary_key=True, index=True)
    sku = Column(String(64), unique=True, nullable=False, index=True)
    name = Column(String(200), nullable=False)
    category = Column(String(100), nullable=False, index=True)
    description = Column(Text, default="")
    unit_cost = Column(Float, nullable=False)
    selling_price = Column(Float, nullable=False)
    reorder_point = Column(Integer, default=25, nullable=False)
    safety_stock = Column(Integer, default=10, nullable=False)
    supplier_id = Column(Integer, ForeignKey("suppliers.id"), nullable=True)
    is_archived = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=utcnow)

    supplier = relationship("Supplier", back_populates="products")
    inventory_levels = relationship("InventoryLevel", back_populates="product", cascade="all, delete-orphan")
    movements = relationship("StockMovement", back_populates="product")


class InventoryLevel(Base):
    __tablename__ = "inventory_levels"
    __table_args__ = (UniqueConstraint("product_id", "warehouse_id", name="uq_product_warehouse"),)

    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False, index=True)
    warehouse_id = Column(Integer, ForeignKey("warehouses.id"), nullable=False, index=True)
    quantity_on_hand = Column(Integer, default=0, nullable=False)
    reserved_qty = Column(Integer, default=0, nullable=False)
    bin_location = Column(String(50), default="A-01")
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow)

    product = relationship("Product", back_populates="inventory_levels")
    warehouse = relationship("Warehouse", back_populates="inventory_levels")


class StockMovement(Base):
    __tablename__ = "stock_movements"

    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False, index=True)
    warehouse_id = Column(Integer, ForeignKey("warehouses.id"), nullable=False, index=True)
    # IN, OUT, TRANSFER_IN, TRANSFER_OUT, ADJUSTMENT
    movement_type = Column(String(32), nullable=False, index=True)
    # Signed delta: positive for IN/TRANSFER_IN, negative for OUT/TRANSFER_OUT, signed for ADJUSTMENT
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Float, default=0.0)
    reference = Column(String(100), default="")
    notes = Column(Text, default="")
    performed_by = Column(String(100), default="System")
    created_at = Column(DateTime, default=utcnow, index=True)

    product = relationship("Product", back_populates="movements")
    warehouse = relationship("Warehouse", back_populates="movements")


class PurchaseOrder(Base):
    __tablename__ = "purchase_orders"

    id = Column(Integer, primary_key=True, index=True)
    po_number = Column(String(50), unique=True, nullable=False, index=True)
    supplier_id = Column(Integer, ForeignKey("suppliers.id"), nullable=False)
    warehouse_id = Column(Integer, ForeignKey("warehouses.id"), nullable=False)
    status = Column(String(32), default="DRAFT", nullable=False)  # DRAFT, ORDERED, RECEIVED, CANCELLED
    expected_date = Column(DateTime, nullable=True)
    notes = Column(Text, default="")
    approved_by = Column(String(100), default="")
    created_at = Column(DateTime, default=utcnow)
    received_at = Column(DateTime, nullable=True)

    supplier = relationship("Supplier", back_populates="purchase_orders")
    warehouse = relationship("Warehouse")
    items = relationship("PurchaseOrderItem", back_populates="purchase_order", cascade="all, delete-orphan")


class PurchaseOrderItem(Base):
    __tablename__ = "purchase_order_items"

    id = Column(Integer, primary_key=True, index=True)
    purchase_order_id = Column(Integer, ForeignKey("purchase_orders.id"), nullable=False, index=True)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_cost = Column(Float, nullable=False)

    purchase_order = relationship("PurchaseOrder", back_populates="items")
    product = relationship("Product")


class Customer(Base):
    __tablename__ = "customers"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(150), nullable=False)
    email = Column(String(150), nullable=True)
    phone = Column(String(50), nullable=True)
    address = Column(String(250), default="")
    is_archived = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=utcnow)

    sales_orders = relationship("SalesOrder", back_populates="customer")


class SalesOrder(Base):
    __tablename__ = "sales_orders"

    id = Column(Integer, primary_key=True, index=True)
    so_number = Column(String(50), unique=True, nullable=False, index=True)
    customer_id = Column(Integer, ForeignKey("customers.id"), nullable=False)
    warehouse_id = Column(Integer, ForeignKey("warehouses.id"), nullable=False)
    # DRAFT -> CONFIRMED (reserves stock) -> SHIPPED (deducts stock) | CANCELLED
    status = Column(String(32), default="DRAFT", nullable=False)
    due_date = Column(DateTime, nullable=True)
    notes = Column(Text, default="")
    created_at = Column(DateTime, default=utcnow)
    shipped_at = Column(DateTime, nullable=True)

    customer = relationship("Customer", back_populates="sales_orders")
    warehouse = relationship("Warehouse")
    items = relationship("SalesOrderItem", back_populates="sales_order", cascade="all, delete-orphan")


class SalesOrderItem(Base):
    __tablename__ = "sales_order_items"

    id = Column(Integer, primary_key=True, index=True)
    sales_order_id = Column(Integer, ForeignKey("sales_orders.id"), nullable=False, index=True)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Float, nullable=False)

    sales_order = relationship("SalesOrder", back_populates="items")
    product = relationship("Product")


class InventoryBatch(Base):
    __tablename__ = "inventory_batches"

    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False, index=True)
    warehouse_id = Column(Integer, ForeignKey("warehouses.id"), nullable=False, index=True)
    lot_number = Column(String(64), nullable=False, index=True)
    quantity = Column(Integer, default=0, nullable=False)
    expiry_date = Column(DateTime, nullable=True, index=True)
    received_at = Column(DateTime, default=utcnow)
    notes = Column(Text, default="")

    product = relationship("Product")
    warehouse = relationship("Warehouse")


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    firebase_uid = Column(String(128), unique=True, nullable=True, index=True)
    username = Column(String(64), unique=True, nullable=False, index=True)
    full_name = Column(String(120), nullable=False)
    email = Column(String(150), nullable=True)
    # ADMIN, WAREHOUSE_MANAGER, PROCUREMENT, VIEWER
    role = Column(String(32), default="VIEWER", nullable=False)
    password_hash = Column(String(256), nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    username = Column(String(64), default="System", nullable=False, index=True)
    user_role = Column(String(32), default="SYSTEM", nullable=False)
    action = Column(String(64), nullable=False, index=True)
    entity_type = Column(String(64), nullable=False)
    entity_id = Column(String(64), default="")
    summary = Column(Text, default="")
    created_at = Column(DateTime, default=utcnow, index=True)


class AlertConfig(Base):
    __tablename__ = "alert_configs"

    id = Column(Integer, primary_key=True, index=True)
    stockout_critical_days = Column(Integer, default=7, nullable=False)
    anomaly_score_threshold = Column(Float, default=65.0, nullable=False)
    expiry_warning_days = Column(Integer, default=30, nullable=False)
    webhook_url = Column(String(400), default="")
    email_recipients = Column(String(400), default="")
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow)


class AlertAck(Base):
    __tablename__ = "alert_acks"

    id = Column(Integer, primary_key=True, index=True)
    alert_key = Column(String(120), unique=True, nullable=False, index=True)
    acknowledged_by = Column(String(100), default="System")
    acknowledged_at = Column(DateTime, default=utcnow)


class ReturnOrder(Base):
    __tablename__ = "return_orders"

    id = Column(Integer, primary_key=True, index=True)
    rma_number = Column(String(50), unique=True, nullable=False, index=True)
    # CUSTOMER or SUPPLIER
    return_type = Column(String(20), default="CUSTOMER", nullable=False)
    party_name = Column(String(150), nullable=False)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False)
    warehouse_id = Column(Integer, ForeignKey("warehouses.id"), nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_amount = Column(Float, default=0.0, nullable=False)
    credit_amount = Column(Float, default=0.0, nullable=False)
    # RESTOCK or DAMAGED
    disposition = Column(String(20), default="RESTOCK", nullable=False)
    reason = Column(String(250), default="")
    reference = Column(String(100), default="")
    status = Column(String(20), default="COMPLETED", nullable=False)
    performed_by = Column(String(100), default="System")
    created_at = Column(DateTime, default=utcnow, index=True)

    product = relationship("Product")
    warehouse = relationship("Warehouse")


class ProductBundle(Base):
    __tablename__ = "product_bundles"

    id = Column(Integer, primary_key=True, index=True)
    sku = Column(String(64), unique=True, nullable=False, index=True)
    name = Column(String(200), nullable=False)
    description = Column(Text, default="")
    bundle_price = Column(Float, nullable=False)
    is_archived = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=utcnow)

    items = relationship("ProductBundleItem", back_populates="bundle", cascade="all, delete-orphan")


class ProductBundleItem(Base):
    __tablename__ = "product_bundle_items"

    id = Column(Integer, primary_key=True, index=True)
    bundle_id = Column(Integer, ForeignKey("product_bundles.id"), nullable=False, index=True)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False)
    quantity = Column(Integer, nullable=False)

    bundle = relationship("ProductBundle", back_populates="items")
    product = relationship("Product")


class BusinessSettings(Base):
    __tablename__ = "business_settings"

    id = Column(Integer, primary_key=True, index=True)
    company_name = Column(String(150), default="Enivac ERP", nullable=False)
    currency_code = Column(String(10), default="USD", nullable=False)
    currency_symbol = Column(String(10), default="$", nullable=False)
    tax_name = Column(String(40), default="VAT", nullable=False)
    default_tax_rate = Column(Float, default=0.0, nullable=False)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow)


class StoreIntegration(Base):
    __tablename__ = "store_integrations"

    id = Column(Integer, primary_key=True, index=True)
    # SHOPIFY or WOOCOMMERCE
    platform = Column(String(32), nullable=False)
    store_name = Column(String(150), nullable=False)
    store_url = Column(String(300), nullable=False)
    api_key = Column(String(300), default="")
    api_secret = Column(String(300), default="")
    default_warehouse_id = Column(Integer, ForeignKey("warehouses.id"), nullable=True)
    auto_sync_enabled = Column(Boolean, default=True, nullable=False)
    last_synced_at = Column(DateTime, nullable=True)
    last_sync_status = Column(Text, default="Not synced yet")
    created_at = Column(DateTime, default=utcnow)

    warehouse = relationship("Warehouse")
