const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
const TOKEN_KEY = "enivac_auth_token";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    window.localStorage.setItem(TOKEN_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_KEY);
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);
  const token = getStoredToken();
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options?.headers || {}),
      },
      cache: "no-store",
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("Request timed out (60s). Backend may still be waking up or stopped — click Retry.");
    }
    throw new Error(`Cannot reach backend API (${API_BASE}). Make sure FastAPI is running.`);
  } finally {
    clearTimeout(timeout);
  }
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) detail = typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail);
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export interface DashboardKPIs {
  total_skus: number;
  total_units: number;
  total_inventory_value: number;
  total_retail_value: number;
  potential_gross_margin: number;
  avg_margin_pct: number;
  warehouses_count: number;
  suppliers_count: number;
  open_purchase_orders: number;
  recent_movements_7d: number;
  critical_stockout_risks: number;
  warning_stockout_risks: number;
  predicted_14d_units: number;
  predicted_30d_units: number;
  anomalies_detected: number;
  high_severity_anomalies: number;
}

export interface CategoryBreakdown {
  category: string;
  sku_count: number;
  total_units: number;
  inventory_value: number;
  retail_value: number;
}

export interface StockHealth {
  healthy: number;
  warning: number;
  critical: number;
}

export interface ForecastPoint {
  date: string;
  actual?: number;
  predicted?: number;
  lower?: number;
  upper?: number;
}

export interface ForecastResponse {
  model_name: string;
  product_id?: number;
  sku?: string;
  product_name?: string;
  history: { date: string; actual: number }[];
  forecast: { date: string; predicted: number; lower: number; upper: number }[];
  summary: {
    avg_daily_demand: number;
    std_daily_demand: number;
    predicted_7d: number;
    predicted_14d: number;
    predicted_30d: number;
    trend_direction: "UP" | "DOWN" | "STABLE";
    model_mae: number;
  };
}

export interface ReorderRec {
  product_id: number;
  sku: string;
  product_name: string;
  category: string;
  supplier_id: number | null;
  supplier_name: string;
  primary_warehouse_id: number | null;
  current_stock: number;
  lead_time_days: number;
  avg_daily_demand: number;
  predicted_30d_demand: number;
  trend_direction: "UP" | "DOWN" | "STABLE";
  dynamic_safety_stock: number;
  dynamic_reorder_point: number;
  days_until_stockout: number;
  recommended_order_qty: number;
  estimated_po_cost: number;
  risk_level: "CRITICAL" | "WARNING" | "HEALTHY";
}

export interface AnomalyItem {
  movement_id: number;
  product_id: number;
  sku: string;
  product_name: string;
  warehouse_name: string;
  movement_type: string;
  quantity: number;
  unit_price: number;
  impact_value: number;
  anomaly_score: number;
  severity: "HIGH" | "MEDIUM";
  explanation: string;
  reference: string;
  created_at: string;
}

export interface AbcXyzItem {
  product_id: number;
  sku: string;
  product_name: string;
  category: string;
  units_sold_90d: number;
  revenue_90d: number;
  revenue_share_pct: number;
  cv: number | null;
  abc: "A" | "B" | "C";
  xyz: "X" | "Y" | "Z";
  segment: string;
  strategy: string;
}

export interface WarehouseStock {
  warehouse_id: number;
  warehouse_name: string;
  warehouse_code: string;
  quantity_on_hand: number;
  reserved_qty: number;
  bin_location: string;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  category: string;
  description: string;
  unit_cost: number;
  selling_price: number;
  reorder_point: number;
  safety_stock: number;
  supplier_id: number | null;
  supplier_name: string | null;
  lead_time_days: number;
  total_stock: number;
  inventory_value: number;
  status: "CRITICAL" | "WARNING" | "HEALTHY";
  is_archived?: boolean;
  warehouse_stocks: WarehouseStock[];
}

export interface Warehouse {
  id: number;
  name: string;
  code: string;
  location: string;
  capacity: number;
  is_archived?: boolean;
  total_units: number;
  total_value: number;
  utilization_pct: number;
}

export interface Supplier {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  lead_time_days: number;
  reliability_score: number;
  is_archived?: boolean;
}

export interface StockMovement {
  id: number;
  product_id: number;
  product_sku: string;
  product_name: string;
  warehouse_id: number;
  warehouse_name: string;
  movement_type: string;
  quantity: number;
  unit_price: number;
  reference: string;
  notes: string;
  performed_by?: string;
  created_at: string;
}

export interface PurchaseOrder {
  id: number;
  po_number: string;
  supplier_id: number;
  supplier_name: string;
  warehouse_id: number;
  warehouse_name: string;
  status: "DRAFT" | "ORDERED" | "RECEIVED" | "CANCELLED";
  expected_date: string | null;
  notes: string;
  approved_by?: string;
  created_at: string;
  received_at: string | null;
  total_cost: number;
  items: {
    id: number;
    product_id: number;
    product_sku: string;
    product_name: string;
    quantity: number;
    unit_cost: number;
    line_total: number;
  }[];
}

export interface DashboardOverview {
  kpis: DashboardKPIs;
  stock_health: StockHealth;
  category_breakdown: CategoryBreakdown[];
  warehouse_summary: Warehouse[];
  aggregate_forecast: ForecastResponse;
  urgent_reorders: ReorderRec[];
  recent_anomalies: AnomalyItem[];
}

export interface OfflineQueryResponse {
  intent: string;
  confidence: number;
  summary: string;
  items: Record<string, unknown>[];
}

export interface ImportRowError {
  row: number;
  field: string;
  message: string;
}

export interface BulkImportResult {
  entity: string;
  dry_run: boolean;
  total_rows: number;
  valid_rows: number;
  created: number;
  updated: number;
  skipped: number;
  errors: ImportRowError[];
  preview: Record<string, unknown>[];
  columns: string[];
}

export interface RebalanceItem {
  product_id: number;
  sku: string;
  product_name: string;
  category: string;
  unit_cost: number;
  source_warehouse_id: number;
  source_warehouse_code: string;
  source_warehouse_name: string;
  source_stock: number;
  destination_warehouse_id: number;
  destination_warehouse_code: string;
  destination_warehouse_name: string;
  destination_stock: number;
  recommended_transfer_qty: number;
  cash_saved: number;
  urgency: "CRITICAL" | "WARNING";
  reason: string;
}

export interface RebalanceResponse {
  recommendations: RebalanceItem[];
  total_cash_saved: number;
  total_units_rebalanceable: number;
}

export interface DeadStockItem {
  product_id: number;
  sku: string;
  product_name: string;
  category: string;
  total_stock: number;
  unit_cost: number;
  selling_price: number;
  trapped_capital: number;
  trapped_retail_value: number;
  days_since_last_sale: number;
  last_sale_date: string | null;
  tier: "SEVERE" | "HIGH" | "MODERATE";
  recommended_discount_pct: number;
  clearance_price: number;
  estimated_recovery: number;
  strategy: string;
}

export interface DeadStockResponse {
  inactive_days_threshold: number;
  summary: {
    flagged_skus: number;
    total_trapped_units: number;
    total_trapped_capital: number;
    total_trapped_retail: number;
    estimated_clearance_recovery: number;
  };
  items: DeadStockItem[];
}

export interface WhatIfItem {
  product_id: number;
  sku: string;
  product_name: string;
  current_stock: number;
  baseline_days_left: number;
  simulated_days_left: number;
  baseline_risk: "CRITICAL" | "WARNING" | "HEALTHY";
  simulated_risk: "CRITICAL" | "WARNING" | "HEALTHY";
  risk_worsened: boolean;
  baseline_order_qty: number;
  simulated_order_qty: number;
  baseline_po_cost: number;
  simulated_po_cost: number;
  delta_capital: number;
  simulated_lead_time: number;
}

export interface WhatIfResponse {
  parameters: {
    demand_change_pct: number;
    lead_time_multiplier: number;
    service_level_z: number;
  };
  baseline: {
    critical_skus: number;
    warning_skus: number;
    working_capital_required: number;
  };
  simulated: {
    critical_skus: number;
    warning_skus: number;
    working_capital_required: number;
  };
  deltas: {
    critical_skus: number;
    warning_skus: number;
    working_capital_required: number;
    newly_at_risk_skus: number;
  };
  items: WhatIfItem[];
}

export interface SupplierScorecardItem {
  supplier_id: number;
  supplier_name: string;
  email: string | null;
  total_pos: number;
  received_pos: number;
  overdue_open_pos: number;
  total_spend: number;
  configured_lead_time: number;
  avg_actual_lead_time: number | null;
  recommended_lead_time: number;
  avg_delay_days: number;
  configured_reliability: number;
  on_time_rate_pct: number | null;
  recommended_reliability: number;
  needs_calibration: boolean;
  grade: "A" | "B" | "C" | "D" | "NEW";
}

export interface Customer {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  address: string;
  is_archived?: boolean;
  order_count: number;
  total_revenue: number;
}

export interface SalesOrder {
  id: number;
  so_number: string;
  customer_id: number;
  customer_name: string;
  customer_email: string | null;
  customer_address: string;
  warehouse_id: number;
  warehouse_name: string;
  warehouse_code: string;
  status: "DRAFT" | "CONFIRMED" | "SHIPPED" | "CANCELLED";
  due_date: string | null;
  notes: string;
  created_at: string;
  shipped_at: string | null;
  total_amount: number;
  items: {
    id: number;
    product_id: number;
    product_sku: string;
    product_name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
  }[];
}

export interface InventoryBatchItem {
  id: number;
  product_id: number;
  product_sku: string;
  product_name: string;
  category: string;
  unit_cost: number;
  warehouse_id: number;
  warehouse_name: string;
  warehouse_code: string;
  lot_number: string;
  quantity: number;
  batch_value: number;
  expiry_date: string | null;
  days_until_expiry: number | null;
  expiry_status: "EXPIRED" | "EXPIRING_SOON" | "OK" | "NO_EXPIRY";
  received_at: string;
  notes: string;
}

export interface BatchesResponse {
  warning_days: number;
  summary: {
    active_batches: number;
    expired_batches: number;
    expiring_soon_batches: number;
    at_risk_units: number;
    at_risk_value: number;
  };
  items: InventoryBatchItem[];
}

export interface AuditBinRow {
  product_id: number;
  sku: string;
  product_name: string;
  category: string;
  bin_location: string;
  system_qty: number;
  reserved_qty: number;
  unit_cost: number;
}

export interface AuditBinsResponse {
  warehouse_id: number;
  warehouse_code: string;
  warehouse_name: string;
  bins: AuditBinRow[];
}

export interface AuditReconcileResponse {
  reference: string;
  warehouse_code: string;
  items_counted: number;
  variances_found: number;
  net_unit_variance: number;
  net_value_impact: number;
  adjustments: {
    product_id: number;
    sku: string;
    product_name: string;
    bin_location: string;
    system_qty: number;
    counted_qty: number;
    variance: number;
    value_impact: number;
  }[];
}

export type UserRole = "ADMIN" | "WAREHOUSE_MANAGER" | "PROCUREMENT" | "VIEWER";

export interface UserProfile {
  id: number;
  username: string;
  full_name: string;
  email: string | null;
  role: UserRole;
  is_active: boolean;
  created_at: string;
}

export interface AuditLogEntry {
  id: number;
  username: string;
  user_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  created_at: string;
}

export interface AlertItem {
  key: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM";
  category: "STOCKOUT" | "ANOMALY" | "OVERDUE_PO" | "EXPIRY";
  title: string;
  detail: string;
  target_tab: string;
  acknowledged: boolean;
  acknowledged_by: string | null;
  created_at: string;
}

export interface AlertsResponse {
  unread_count: number;
  total_count: number;
  alerts: AlertItem[];
}

export interface AlertConfig {
  stockout_critical_days: number;
  anomaly_score_threshold: number;
  expiry_warning_days: number;
  webhook_url: string;
  email_recipients: string;
}

export interface BusinessSettings {
  company_name: string;
  currency_code: string;
  currency_symbol: string;
  tax_name: string;
  default_tax_rate: number;
}

export interface PickListResponse {
  so_id: number;
  so_number: string;
  status: string;
  customer_name: string;
  warehouse_code: string;
  warehouse_name: string;
  due_date: string | null;
  total_units: number;
  items: {
    product_id: number;
    sku: string;
    product_name: string;
    bin_location: string;
    pick_qty: number;
    on_hand_qty: number;
    fefo_lot: string | null;
    fefo_expiry: string | null;
  }[];
}

export interface ReturnOrderItem {
  id: number;
  rma_number: string;
  return_type: "CUSTOMER" | "SUPPLIER";
  party_name: string;
  product_id: number;
  product_sku: string;
  product_name: string;
  warehouse_id: number;
  warehouse_name: string;
  warehouse_code: string;
  quantity: number;
  unit_amount: number;
  credit_amount: number;
  disposition: "RESTOCK" | "DAMAGED";
  reason: string;
  reference: string;
  status: string;
  performed_by: string;
  created_at: string;
}

export interface ReturnsResponse {
  summary: {
    total_rmas: number;
    restocked_units: number;
    damaged_units: number;
    total_credits_issued: number;
  };
  items: ReturnOrderItem[];
}

export interface ProductBundle {
  id: number;
  sku: string;
  name: string;
  description: string;
  bundle_price: number;
  component_cost_total: number;
  separate_retail_total: number;
  buildable_qty: number;
  items: {
    id: number;
    product_id: number;
    product_sku: string;
    product_name: string;
    quantity: number;
    unit_cost: number;
    selling_price: number;
    total_stock: number;
  }[];
}

export interface ProfitabilityResponse {
  lookback_days: number;
  summary: {
    total_units_sold: number;
    total_revenue: number;
    total_cost: number;
    total_net_profit: number;
    overall_margin_pct: number;
  };
  by_product: {
    product_id: number;
    sku: string;
    product_name: string;
    category: string;
    units_sold: number;
    revenue: number;
    cost: number;
    net_profit: number;
    margin_pct: number;
  }[];
  by_category: {
    category: string;
    units_sold: number;
    revenue: number;
    cost: number;
    net_profit: number;
    margin_pct: number;
  }[];
  by_customer: {
    customer_id: number;
    customer_name: string;
    email: string | null;
    order_count: number;
    units_bought: number;
    revenue: number;
    cost: number;
    net_profit: number;
    margin_pct: number;
  }[];
}

export interface ExecutiveSummaryResponse {
  period: "daily" | "weekly";
  period_label: string;
  generated_at: string;
  kpis: {
    units_sold: number;
    revenue: number;
    net_profit: number;
    margin_pct: number;
    total_movements: number;
    critical_stockouts: number;
    pending_deliveries: number;
    high_anomalies_30d: number;
    expiring_lots_30d: number;
  };
  top_movers: {
    sku: string;
    product_name: string;
    category: string;
    units_sold: number;
    revenue: number;
    net_profit: number;
  }[];
  low_stock_warnings: {
    sku: string;
    product_name: string;
    current_stock: number;
    days_until_stockout: number;
    risk_level: string;
    recommended_order_qty: number;
  }[];
  pending_deliveries: {
    po_number: string;
    supplier_name: string;
    warehouse_name: string;
    status: string;
    expected_date: string;
    overdue: boolean;
    total_cost: number;
    item_count: number;
  }[];
}

export interface SupplierPriceHistoryResponse {
  summary: {
    tracked_pairs: number;
    price_hikes_detected: number;
    price_drops_detected: number;
  };
  items: {
    supplier_id: number;
    supplier_name: string;
    product_id: number;
    sku: string;
    product_name: string;
    po_count: number;
    first_price: number;
    previous_price: number;
    latest_price: number;
    change_amount: number;
    change_pct: number;
    status: "INCREASED" | "DECREASED" | "STABLE";
    history: { date: string; po_number: string; unit_cost: number; quantity: number }[];
  }[];
}

export interface StoreIntegration {
  id: number;
  platform: "SHOPIFY" | "WOOCOMMERCE";
  store_name: string;
  store_url: string;
  has_credentials: boolean;
  default_warehouse_id: number | null;
  warehouse_code: string;
  auto_sync_enabled: boolean;
  last_synced_at: string | null;
  last_sync_status: string;
  created_at: string;
}

export interface BackupSummary {
  generated_at: string;
  total_records: number;
  tables: Record<string, number>;
}

export function getExportUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export async function downloadFile(path: string, fallbackFilename: string): Promise<void> {
  const res = await fetch(`${API_BASE}${path}`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Export failed (${res.status})`);
  }
  const blob = await res.blob();
  const disp = res.headers.get("content-disposition") || "";
  const match = disp.match(/filename="?([^"]+)"?/i);
  const filename = match ? match[1] : fallbackFilename;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const api = {
  getOverview: () => request<DashboardOverview>("/api/dashboard/overview"),
  getProducts: (search?: string, category?: string, includeArchived = false) => {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (category && category !== "ALL") params.set("category", category);
    if (includeArchived) params.set("include_archived", "true");
    const qs = params.toString();
    return request<Product[]>(`/api/products${qs ? `?${qs}` : ""}`);
  },
  lookupProductByCode: (code: string) =>
    request<Product>(`/api/products/lookup/${encodeURIComponent(code)}`),
  createProduct: (payload: Record<string, unknown>) =>
    request<Product>("/api/products", { method: "POST", body: JSON.stringify(payload) }),
  updateProduct: (productId: number, payload: Record<string, unknown>) =>
    request<Product>(`/api/products/${productId}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteProduct: (productId: number, hard = false) =>
    request<{ archived?: boolean; deleted?: boolean; id: number }>(
      `/api/products/${productId}${hard ? "?hard=true" : ""}`,
      { method: "DELETE" }
    ),
  getWarehouses: (includeArchived = false) =>
    request<Warehouse[]>(`/api/warehouses${includeArchived ? "?include_archived=true" : ""}`),
  createWarehouse: (payload: Record<string, unknown>) =>
    request<Warehouse>("/api/warehouses", { method: "POST", body: JSON.stringify(payload) }),
  updateWarehouse: (warehouseId: number, payload: Record<string, unknown>) =>
    request<Warehouse>(`/api/warehouses/${warehouseId}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteWarehouse: (warehouseId: number, hard = false) =>
    request<{ archived?: boolean; deleted?: boolean; id: number }>(
      `/api/warehouses/${warehouseId}${hard ? "?hard=true" : ""}`,
      { method: "DELETE" }
    ),
  getSuppliers: (includeArchived = false) =>
    request<Supplier[]>(`/api/suppliers${includeArchived ? "?include_archived=true" : ""}`),
  createSupplier: (payload: Record<string, unknown>) =>
    request<Supplier>("/api/suppliers", { method: "POST", body: JSON.stringify(payload) }),
  updateSupplier: (supplierId: number, payload: Record<string, unknown>) =>
    request<Supplier>(`/api/suppliers/${supplierId}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteSupplier: (supplierId: number, hard = false) =>
    request<{ archived?: boolean; deleted?: boolean; id: number }>(
      `/api/suppliers/${supplierId}${hard ? "?hard=true" : ""}`,
      { method: "DELETE" }
    ),
  getMovements: (limit = 60) => request<StockMovement[]>(`/api/movements?limit=${limit}`),
  createMovement: (payload: Record<string, unknown>) =>
    request<StockMovement>("/api/movements", { method: "POST", body: JSON.stringify(payload) }),
  getPurchaseOrders: () => request<PurchaseOrder[]>("/api/purchase-orders"),
  createPurchaseOrder: (payload: {
    supplier_id: number;
    warehouse_id: number;
    expected_date?: string | null;
    notes?: string;
    items: { product_id: number; quantity: number; unit_cost?: number }[];
  }) =>
    request<PurchaseOrder>("/api/purchase-orders", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updatePOStatus: (poId: number, status: string) =>
    request<PurchaseOrder>(`/api/purchase-orders/${poId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  deletePurchaseOrder: (poId: number) =>
    request<{ deleted: boolean; id: number }>(`/api/purchase-orders/${poId}`, { method: "DELETE" }),
  bulkImport: (
    entity: "products" | "stock-counts" | "suppliers",
    payload: { filename: string; content_base64: string; dry_run: boolean; update_existing?: boolean }
  ) =>
    request<BulkImportResult>(`/api/import/${entity}`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getProductForecast: (productId: number, horizonDays = 30) =>
    request<ForecastResponse>(`/api/ai/forecast/${productId}?horizon_days=${horizonDays}`),
  getReorderRecommendations: () => request<ReorderRec[]>("/api/ai/reorder-recommendations"),
  createAutoPO: (productId: number) =>
    request<PurchaseOrder>(`/api/ai/auto-po/${productId}`, { method: "POST" }),
  getAnomalies: () => request<AnomalyItem[]>("/api/ai/anomalies"),
  getAbcXyz: () => request<AbcXyzItem[]>("/api/ai/abc-xyz"),
  askOfflineAI: (query: string) =>
    request<OfflineQueryResponse>("/api/ai/query", {
      method: "POST",
      body: JSON.stringify({ query }),
    }),
  seedDemoData: (reset = false) =>
    request<{ seeded: boolean; message: string; counts: Record<string, number> }>(
      `/api/demo/seed${reset ? "?reset=true" : ""}`,
      { method: "POST" }
    ),
  getWarehouseRebalancing: () => request<RebalanceResponse>("/api/ai/rebalancing"),
  executeRebalancing: (payload: {
    product_id: number;
    source_warehouse_id: number;
    destination_warehouse_id: number;
    quantity: number;
  }) =>
    request<StockMovement>("/api/ai/rebalancing/execute", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getDeadStock: (days = 60) => request<DeadStockResponse>(`/api/ai/dead-stock?days=${days}`),
  runWhatIfSimulation: (payload: {
    demand_change_pct: number;
    lead_time_multiplier: number;
    service_level_z: number;
  }) =>
    request<WhatIfResponse>("/api/ai/simulate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getSupplierScorecard: () => request<SupplierScorecardItem[]>("/api/ai/supplier-scorecard"),
  calibrateSuppliers: (supplierId?: number) =>
    request<{
      calibrated_count: number;
      calibrated_supplier_ids: number[];
      scorecards: SupplierScorecardItem[];
    }>("/api/ai/supplier-scorecard/calibrate", {
      method: "POST",
      body: JSON.stringify({ supplier_id: supplierId ?? null }),
    }),
  // Customers & Sales Orders
  getCustomers: (includeArchived = false) =>
    request<Customer[]>(`/api/customers${includeArchived ? "?include_archived=true" : ""}`),
  createCustomer: (payload: Record<string, unknown>) =>
    request<Customer>("/api/customers", { method: "POST", body: JSON.stringify(payload) }),
  updateCustomer: (id: number, payload: Record<string, unknown>) =>
    request<Customer>(`/api/customers/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteCustomer: (id: number) =>
    request<{ archived: boolean; id: number }>(`/api/customers/${id}`, { method: "DELETE" }),
  getSalesOrders: () => request<SalesOrder[]>("/api/sales-orders"),
  createSalesOrder: (payload: {
    customer_id: number;
    warehouse_id: number;
    due_date?: string | null;
    notes?: string;
    items: { product_id: number; quantity: number; unit_price?: number }[];
  }) =>
    request<SalesOrder>("/api/sales-orders", { method: "POST", body: JSON.stringify(payload) }),
  updateSOStatus: (soId: number, status: string) =>
    request<SalesOrder>(`/api/sales-orders/${soId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  deleteSalesOrder: (soId: number) =>
    request<{ deleted: boolean; id: number }>(`/api/sales-orders/${soId}`, { method: "DELETE" }),
  // Batches / FEFO
  getBatches: (warningDays = 30) => request<BatchesResponse>(`/api/batches?warning_days=${warningDays}`),
  createBatch: (payload: {
    product_id: number;
    warehouse_id: number;
    lot_number: string;
    quantity: number;
    expiry_date?: string | null;
    notes?: string;
  }) =>
    request<InventoryBatchItem>("/api/batches", { method: "POST", body: JSON.stringify(payload) }),
  consumeBatch: (batchId: number, payload: { quantity: number; movement_type: "OUT" | "ADJUSTMENT"; notes?: string }) =>
    request<InventoryBatchItem>(`/api/batches/${batchId}/consume`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  // Cycle Counting & Physical Audit
  getAuditBins: (warehouseId: number) =>
    request<AuditBinsResponse>(`/api/audit/bins?warehouse_id=${warehouseId}`),
  reconcileCycleCount: (payload: {
    warehouse_id: number;
    audit_reason: string;
    notes?: string;
    counts: { product_id: number; counted_qty: number; bin_location?: string; reason?: string }[];
  }) =>
    request<AuditReconcileResponse>("/api/audit/reconcile", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  // Auth, RBAC Users, Audit Trail & Alerts
  login: (username: string, password: string) =>
    request<{ access_token: string; token_type: string; user: UserProfile }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  loginWithFirebase: (idToken: string) =>
    request<{ access_token: string; token_type: string; user: UserProfile }>("/api/auth/firebase", {
      method: "POST",
      body: JSON.stringify({ id_token: idToken }),
    }),
  getMe: () => request<UserProfile | null>("/api/auth/me"),
  getUsers: () => request<UserProfile[]>("/api/users"),
  createUser: (payload: { username: string; full_name: string; email?: string | null; role: UserRole; password: string }) =>
    request<UserProfile>("/api/users", { method: "POST", body: JSON.stringify(payload) }),
  updateUser: (userId: number, payload: Record<string, unknown>) =>
    request<UserProfile>(`/api/users/${userId}`, { method: "PATCH", body: JSON.stringify(payload) }),
  getAuditLogs: (action?: string, username?: string, limit = 100) => {
    const p = new URLSearchParams();
    if (action && action !== "ALL") p.set("action", action);
    if (username) p.set("username", username);
    p.set("limit", String(limit));
    return request<AuditLogEntry[]>(`/api/audit-logs?${p.toString()}`);
  },
  getAlerts: () => request<AlertsResponse>("/api/alerts"),
  acknowledgeAlert: (alertKey: string) =>
    request<{ acknowledged: boolean; alert_key: string; acknowledged_by: string }>(
      `/api/alerts/${encodeURIComponent(alertKey)}/acknowledge`,
      { method: "POST" }
    ),
  getAlertConfig: () => request<AlertConfig>("/api/alerts/config"),
  updateAlertConfig: (payload: Partial<AlertConfig>) =>
    request<AlertConfig>("/api/alerts/config", { method: "PUT", body: JSON.stringify(payload) }),
  dispatchAlerts: () =>
    request<{ webhook: string; email: string; alert_count: number }>("/api/alerts/dispatch", { method: "POST" }),
  // Everyday Operations: Currency/Tax, Pick Lists, Returns (RMA), Bundles/Kits
  getSettings: () => request<BusinessSettings>("/api/settings"),
  updateSettings: (payload: Partial<BusinessSettings>) =>
    request<BusinessSettings>("/api/settings", { method: "PUT", body: JSON.stringify(payload) }),
  getSalesOrderPickList: (soId: number) =>
    request<PickListResponse>(`/api/sales-orders/${soId}/pick-list`),
  getReturns: () => request<ReturnsResponse>("/api/returns"),
  createReturn: (payload: {
    return_type: "CUSTOMER" | "SUPPLIER";
    party_name: string;
    product_id: number;
    warehouse_id: number;
    quantity: number;
    unit_amount?: number;
    disposition: "RESTOCK" | "DAMAGED";
    reason?: string;
    reference?: string;
  }) => request<ReturnOrderItem>("/api/returns", { method: "POST", body: JSON.stringify(payload) }),
  getBundles: () => request<ProductBundle[]>("/api/bundles"),
  createBundle: (payload: {
    sku: string;
    name: string;
    description?: string;
    bundle_price: number;
    items: { product_id: number; quantity: number }[];
  }) => request<ProductBundle>("/api/bundles", { method: "POST", body: JSON.stringify(payload) }),
  archiveBundle: (bundleId: number) =>
    request<{ archived: boolean; id: number }>(`/api/bundles/${bundleId}`, { method: "DELETE" }),
  sellBundle: (
    bundleId: number,
    payload: { warehouse_id: number; quantity: number; customer_name?: string; notes?: string }
  ) =>
    request<{
      reference: string;
      bundle_sku: string;
      bundle_name: string;
      kits_sold: number;
      total_amount: number;
      deducted_components: { sku: string; quantity_deducted: number }[];
    }>(`/api/bundles/${bundleId}/sell`, { method: "POST", body: JSON.stringify(payload) }),
  // Smarter Business Insights (Money View)
  getProfitability: (days = 90) =>
    request<ProfitabilityResponse>(`/api/insights/profitability?days=${days}`),
  getExecutiveSummary: (period: "daily" | "weekly" = "daily") =>
    request<ExecutiveSummaryResponse>(`/api/insights/executive-summary?period=${period}`),
  emailExecutiveSummary: (period: "daily" | "weekly" = "daily") =>
    request<{ status: string; period: string }>(`/api/insights/executive-summary/email?period=${period}`, {
      method: "POST",
    }),
  getSupplierPriceHistory: () =>
    request<SupplierPriceHistoryResponse>("/api/insights/supplier-prices"),
  // Integrations (Shopify / WooCommerce) & Backups
  getIntegrations: () => request<StoreIntegration[]>("/api/integrations"),
  createIntegration: (payload: {
    platform: "SHOPIFY" | "WOOCOMMERCE";
    store_name: string;
    store_url: string;
    api_key?: string;
    api_secret?: string;
    default_warehouse_id?: number | null;
    auto_sync_enabled?: boolean;
  }) => request<StoreIntegration>("/api/integrations", { method: "POST", body: JSON.stringify(payload) }),
  deleteIntegration: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/api/integrations/${id}`, { method: "DELETE" }),
  pullStoreOrders: (id: number, simulate = false) =>
    request<{ imported: number; skipped: number; reserved_units: number; status: string }>(
      `/api/integrations/${id}/pull-orders${simulate ? "?simulate=true" : ""}`,
      { method: "POST" }
    ),
  pushStoreStock: (id: number, simulate = false) =>
    request<{ pushed: number; errors: number; mode: string; status: string }>(
      `/api/integrations/${id}/push-stock${simulate ? "?simulate=true" : ""}`,
      { method: "POST" }
    ),
  getBackupSummary: () => request<BackupSummary>("/api/backup/summary"),
};
