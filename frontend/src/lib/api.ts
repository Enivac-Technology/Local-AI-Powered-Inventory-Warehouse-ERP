const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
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
  warehouse_stocks: WarehouseStock[];
}

export interface Warehouse {
  id: number;
  name: string;
  code: string;
  location: string;
  capacity: number;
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

export const api = {
  getOverview: () => request<DashboardOverview>("/api/dashboard/overview"),
  getProducts: (search?: string, category?: string) => {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (category && category !== "ALL") params.set("category", category);
    const qs = params.toString();
    return request<Product[]>(`/api/products${qs ? `?${qs}` : ""}`);
  },
  createProduct: (payload: Record<string, unknown>) =>
    request<Product>("/api/products", { method: "POST", body: JSON.stringify(payload) }),
  getWarehouses: () => request<Warehouse[]>("/api/warehouses"),
  createWarehouse: (payload: Record<string, unknown>) =>
    request<Warehouse>("/api/warehouses", { method: "POST", body: JSON.stringify(payload) }),
  getSuppliers: () => request<Supplier[]>("/api/suppliers"),
  createSupplier: (payload: Record<string, unknown>) =>
    request<Supplier>("/api/suppliers", { method: "POST", body: JSON.stringify(payload) }),
  getMovements: (limit = 60) => request<StockMovement[]>(`/api/movements?limit=${limit}`),
  createMovement: (payload: Record<string, unknown>) =>
    request<StockMovement>("/api/movements", { method: "POST", body: JSON.stringify(payload) }),
  getPurchaseOrders: () => request<PurchaseOrder[]>("/api/purchase-orders"),
  updatePOStatus: (poId: number, status: string) =>
    request<PurchaseOrder>(`/api/purchase-orders/${poId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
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
};
