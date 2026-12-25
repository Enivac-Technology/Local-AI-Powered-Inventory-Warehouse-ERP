"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  LayoutDashboard,
  Package,
  TrendingUp,
  ShieldAlert,
  Warehouse as WarehouseIcon,
  Plus,
  RefreshCw,
  ArrowUpRight,
  ArrowDownRight,
  CheckCircle2,
  AlertTriangle,
  Cpu,
  ShoppingCart,
  ArrowRightLeft,
  Layers,
  X,
  DollarSign,
  BarChart3,
  Activity,
  PieChart as PieChartIcon,
  Sparkles,
} from "lucide-react";
import {
  api,
  type DashboardOverview,
  type Product,
  type Warehouse,
  type Supplier,
  type StockMovement,
  type PurchaseOrder,
  type ReorderRec,
  type AnomalyItem,
  type AbcXyzItem,
  type ForecastResponse,
} from "@/lib/api";
import { ForecastChart } from "@/components/ForecastChart";
import { CategoryValueChart } from "@/components/CategoryValueChart";
import { OfflineQueryBar } from "@/components/OfflineQueryBar";

type TabId = "overview" | "inventory" | "forecast" | "intelligence" | "operations";

export default function ErpApp() {
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [reorders, setReorders] = useState<ReorderRec[]>([]);
  const [anomalies, setAnomalies] = useState<AnomalyItem[]>([]);
  const [abcXyz, setAbcXyz] = useState<AbcXyzItem[]>([]);

  // Inventory filters
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");

  // Forecast studio state
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);
  const [horizonDays, setHorizonDays] = useState(30);
  const [productForecast, setProductForecast] = useState<ForecastResponse | null>(null);
  const [forecastLoading, setForecastLoading] = useState(false);

  // Modals
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [showAddWarehouse, setShowAddWarehouse] = useState(false);
  const [showAddSupplier, setShowAddSupplier] = useState(false);

  // Forms
  const [newWarehouse, setNewWarehouse] = useState({
    name: "",
    code: "",
    location: "",
    capacity: "5000",
  });

  const [newSupplier, setNewSupplier] = useState({
    name: "",
    email: "",
    phone: "",
    lead_time_days: "7",
    reliability_score: "0.95",
  });
  const [newProduct, setNewProduct] = useState({
    sku: "",
    name: "",
    category: "Electronics",
    unit_cost: "20",
    selling_price: "49.99",
    reorder_point: "30",
    safety_stock: "12",
    supplier_id: "",
    initial_stock: "50",
    initial_warehouse_id: "",
  });

  const [newMove, setNewMove] = useState({
    product_id: "",
    warehouse_id: "",
    destination_warehouse_id: "",
    movement_type: "IN",
    quantity: "10",
    reference: "",
    notes: "",
  });

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, prods, whs, sups, mvs, pos, recs, anoms, abc] = await Promise.all([
        api.getOverview(),
        api.getProducts(),
        api.getWarehouses(),
        api.getSuppliers(),
        api.getMovements(50),
        api.getPurchaseOrders(),
        api.getReorderRecommendations(),
        api.getAnomalies(),
        api.getAbcXyz(),
      ]);
      setOverview(ov);
      setProducts(prods);
      setWarehouses(whs);
      setSuppliers(sups);
      setMovements(mvs);
      setPurchaseOrders(pos);
      setReorders(recs);
      setAnomalies(anoms);
      setAbcXyz(abc);

      if (prods.length > 0) {
        setSelectedProductId((prev) => prev ?? prods[0].id);
        setNewMove((prev) => ({
          ...prev,
          product_id: prev.product_id || String(prods[0].id),
          warehouse_id: prev.warehouse_id || (whs[0] ? String(whs[0].id) : ""),
          destination_warehouse_id: prev.destination_warehouse_id || (whs[1] ? String(whs[1].id) : ""),
        }));
      }
      if (sups.length > 0 && whs.length > 0) {
        setNewProduct((prev) => ({
          ...prev,
          supplier_id: prev.supplier_id || String(sups[0].id),
          initial_warehouse_id: prev.initial_warehouse_id || String(whs[0].id),
        }));
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? `${e.message}. Make sure the FastAPI backend is running on http://127.0.0.1:8000.`
          : "Failed to load ERP data"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!selectedProductId) return;
    setForecastLoading(true);
    api
      .getProductForecast(selectedProductId, horizonDays)
      .then((res) => setProductForecast(res))
      .catch(() => {})
      .finally(() => setForecastLoading(false));
  }, [selectedProductId, horizonDays]);

  const handleAutoPO = async (productId: number, productName: string) => {
    try {
      const po = await api.createAutoPO(productId);
      showToast(`Created AI Draft ${po.po_number} for ${productName} ($${po.total_cost.toLocaleString()})`);
      await loadAll();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Failed to create PO");
    }
  };

  const handlePOStatus = async (poId: number, status: string) => {
    try {
      const po = await api.updatePOStatus(poId, status);
      showToast(`${po.po_number} marked as ${po.status}`);
      await loadAll();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Failed to update PO");
    }
  };

  const handleCreateWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createWarehouse({
        name: newWarehouse.name.trim(),
        code: newWarehouse.code.trim().toUpperCase(),
        location: newWarehouse.location.trim(),
        capacity: Number(newWarehouse.capacity),
      });
      setShowAddWarehouse(false);
      setNewWarehouse({ name: "", code: "", location: "", capacity: "5000" });
      showToast("Warehouse created");
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not add warehouse");
    }
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createSupplier({
        name: newSupplier.name.trim(),
        email: newSupplier.email.trim() || null,
        phone: newSupplier.phone.trim() || null,
        lead_time_days: Number(newSupplier.lead_time_days),
        reliability_score: Number(newSupplier.reliability_score),
      });
      setShowAddSupplier(false);
      setNewSupplier({ name: "", email: "", phone: "", lead_time_days: "7", reliability_score: "0.95" });
      showToast("Supplier added");
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not add supplier");
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createProduct({
        sku: newProduct.sku.trim(),
        name: newProduct.name.trim(),
        category: newProduct.category,
        unit_cost: Number(newProduct.unit_cost),
        selling_price: Number(newProduct.selling_price),
        reorder_point: Number(newProduct.reorder_point),
        safety_stock: Number(newProduct.safety_stock),
        supplier_id: newProduct.supplier_id ? Number(newProduct.supplier_id) : null,
        initial_stock: Number(newProduct.initial_stock),
        initial_warehouse_id: newProduct.initial_warehouse_id ? Number(newProduct.initial_warehouse_id) : null,
      });
      setShowAddProduct(false);
      setNewProduct((p) => ({ ...p, sku: "", name: "" }));
      showToast("Product added to catalog");
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not add product");
    }
  };

  const handleCreateMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createMovement({
        product_id: Number(newMove.product_id),
        warehouse_id: Number(newMove.warehouse_id),
        destination_warehouse_id:
          newMove.movement_type === "TRANSFER" && newMove.destination_warehouse_id
            ? Number(newMove.destination_warehouse_id)
            : null,
        movement_type: newMove.movement_type,
        quantity: Number(newMove.quantity),
        reference: newMove.reference,
        notes: newMove.notes,
      });
      setShowMoveModal(false);
      setNewMove((m) => ({ ...m, reference: "", notes: "" }));
      showToast("Stock movement recorded & ML metrics updated");
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not record movement");
    }
  };

  const categories = ["ALL", ...Array.from(new Set(products.map((p) => p.category)))];
  const filteredProducts = products.filter((p) => {
    const matchesCat = categoryFilter === "ALL" || p.category === categoryFilter;
    const q = search.toLowerCase();
    const matchesSearch =
      !q || p.sku.toLowerCase().includes(q) || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
    return matchesCat && matchesSearch;
  });

  const navItems: { id: TabId; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: "overview", label: "Overview", icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: "inventory", label: "Inventory & Ledger", icon: <Package className="h-4 w-4" />, badge: products.length },
    {
      id: "forecast",
      label: "AI Forecast & Reorder",
      icon: <TrendingUp className="h-4 w-4" />,
      badge: overview?.kpis.critical_stockout_risks || undefined,
    },
    {
      id: "intelligence",
      label: "Anomalies & ABC/XYZ",
      icon: <ShieldAlert className="h-4 w-4" />,
      badge: overview?.kpis.anomalies_detected || undefined,
    },
    { id: "operations", label: "Warehouses & POs", icon: <WarehouseIcon className="h-4 w-4" /> },
  ];

  return (
    <div className="flex min-h-screen bg-[#090d16] text-slate-200">
      {/* Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-800/80 bg-[#0b111e] md:flex">
        <div className="flex items-center gap-3 border-b border-slate-800/80 px-5 py-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 text-white shadow-lg shadow-indigo-500/30 ring-1 ring-white/15">
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-base font-extrabold tracking-tight text-white">
              Enivac <span className="bg-gradient-to-r from-indigo-400 to-cyan-300 bg-clip-text text-transparent">ERP</span>
            </div>
            <div className="flex items-center gap-1 text-[11px] font-medium text-emerald-400">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Local AI • Zero APIs
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition ${
                  active
                    ? "bg-indigo-600/20 text-indigo-300 ring-1 ring-indigo-500/40"
                    : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  {item.label}
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      item.id === "forecast" || item.id === "intelligence"
                        ? "bg-rose-500/20 text-rose-300"
                        : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-800/80 p-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" /> Offline ML Engine Active
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              Ridge Forecasting, IsolationForest & TF-IDF run locally in Python scikit-learn. Zero external API calls.
            </p>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-[#090d16]/85 px-4 py-4 backdrop-blur-xl md:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl font-bold tracking-tight text-white">Enivac ERP Command Center</h1>
                <span className="hidden rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300 sm:inline-flex items-center gap-1">
                  <Sparkles className="h-3 w-3" /> Local ML Active
                </span>
              </div>
              <p className="text-xs text-slate-400">Real-Time Inventory, Multi-Warehouse Operations & Offline Predictive Intelligence</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowAddWarehouse(true)}
                className="hidden items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600 hover:bg-slate-800 sm:flex"
              >
                <WarehouseIcon className="h-3.5 w-3.5 text-indigo-400" />
                + Warehouse
              </button>
              <button
                onClick={() => setShowMoveModal(true)}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600 hover:bg-slate-800"
              >
                <ArrowRightLeft className="h-3.5 w-3.5 text-cyan-400" />
                Record Movement
              </button>
              <button
                onClick={() => setShowAddProduct(true)}
                className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-cyan-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 hover:from-indigo-500 hover:to-cyan-500"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Product
              </button>
              <button
                onClick={loadAll}
                className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:text-white"
                title="Refresh & Recompute Local ML"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>

          {/* Mobile Nav */}
          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 md:hidden">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium ${
                  activeTab === item.id ? "bg-indigo-600 text-white" : "bg-slate-900 text-slate-400"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Offline AI Query Bar */}
          <div className="mt-4">
            <OfflineQueryBar />
          </div>
        </header>

        {/* Toast */}
        {toast && (
          <div className="fixed bottom-5 right-5 z-50 rounded-xl border border-indigo-500/40 bg-slate-900 px-4 py-3 text-sm font-medium text-indigo-200 shadow-2xl">
            {toast}
          </div>
        )}

        <main className="flex-1 p-4 md:p-8">
          {error ? (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-6 text-sm text-rose-200">
              <div className="font-semibold">Backend Connection Error</div>
              <p className="mt-1 text-rose-300/90">{error}</p>
              <button
                onClick={loadAll}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry Connection
              </button>
            </div>
          ) : loading && !overview ? (
            <div className="flex h-64 items-center justify-center text-sm text-slate-400">
              Running local scikit-learn models on inventory ledger...
            </div>
          ) : (
            <>
              {/* TAB 1: OVERVIEW */}
              {activeTab === "overview" && overview && (
                <div className="space-y-6">
                  {/* Guided Setup Stepper (shown until first warehouse, supplier, product & movement exist) */}
                  {(overview.kpis.warehouses_count === 0 ||
                    overview.kpis.suppliers_count === 0 ||
                    overview.kpis.total_skus === 0) && (
                    <div className="relative overflow-hidden rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-indigo-950/50 via-[#0e1525] to-cyan-950/30 p-6 shadow-xl">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-indigo-300">
                            Quick Setup Guide
                          </span>
                          <h2 className="mt-2 text-lg font-bold text-white">Welcome to Enivac ERP</h2>
                          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-300">
                            Your local database is clean and ready for live business operations. Complete these 4 quick steps and the offline scikit-learn engine will automatically compute demand forecasts, safety stocks, ABC/XYZ tiers, and anomaly alerts.
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <SetupStepCard
                          step="01"
                          title="Add Warehouse"
                          done={overview.kpis.warehouses_count > 0}
                          desc={overview.kpis.warehouses_count > 0 ? `${overview.kpis.warehouses_count} active` : "Create storage location"}
                          onClick={() => setShowAddWarehouse(true)}
                        />
                        <SetupStepCard
                          step="02"
                          title="Add Supplier"
                          done={overview.kpis.suppliers_count > 0}
                          desc={overview.kpis.suppliers_count > 0 ? `${overview.kpis.suppliers_count} configured` : "Set vendor lead times"}
                          onClick={() => setShowAddSupplier(true)}
                        />
                        <SetupStepCard
                          step="03"
                          title="Add Product SKU"
                          done={overview.kpis.total_skus > 0}
                          desc={overview.kpis.total_skus > 0 ? `${overview.kpis.total_skus} SKUs tracked` : "Add catalog items"}
                          onClick={() => setShowAddProduct(true)}
                        />
                        <SetupStepCard
                          step="04"
                          title="Record Movement"
                          done={overview.kpis.recent_movements_7d > 0}
                          desc={overview.kpis.recent_movements_7d > 0 ? `${overview.kpis.recent_movements_7d} logged (7d)` : "Log IN/OUT sales"}
                          onClick={() => setShowMoveModal(true)}
                        />
                      </div>
                    </div>
                  )}

                  {/* 6 Rich Executive KPI Cards */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    <KpiCard
                      label="Inventory Cost Value"
                      value={`$${overview.kpis.total_inventory_value.toLocaleString()}`}
                      sub={`${overview.kpis.total_units.toLocaleString()} units across ${overview.kpis.total_skus} active SKUs`}
                      accent="cyan"
                      icon={<DollarSign className="h-4 w-4 text-cyan-400" />}
                    />
                    <KpiCard
                      label="Est. Retail Value & Gross Margin"
                      value={`$${overview.kpis.total_retail_value.toLocaleString()}`}
                      sub={`Potential Margin: $${overview.kpis.potential_gross_margin.toLocaleString()} (${overview.kpis.avg_margin_pct}%)`}
                      accent="emerald"
                      icon={<BarChart3 className="h-4 w-4 text-emerald-400" />}
                    />
                    <KpiCard
                      label="14-Day ML Demand Forecast"
                      value={`${Math.round(overview.kpis.predicted_14d_units).toLocaleString()} units`}
                      sub={`30-Day Projection: ${Math.round(overview.kpis.predicted_30d_units).toLocaleString()} units (Ridge ML)`}
                      accent="indigo"
                      icon={<TrendingUp className="h-4 w-4 text-indigo-400" />}
                    />
                    <KpiCard
                      label="Stockout Risk Monitor"
                      value={`${overview.kpis.critical_stockout_risks} Critical`}
                      sub={`${overview.kpis.warning_stockout_risks} warning SKUs • ${overview.stock_health.healthy} healthy`}
                      accent="rose"
                      icon={<AlertTriangle className="h-4 w-4 text-rose-400" />}
                    />
                    <KpiCard
                      label="Anomaly & Shrinkage Shield"
                      value={`${overview.kpis.anomalies_detected} Flagged`}
                      sub={`${overview.kpis.high_severity_anomalies} high-severity (Local IsolationForest)`}
                      accent="amber"
                      icon={<ShieldAlert className="h-4 w-4 text-amber-400" />}
                    />
                    <KpiCard
                      label="Operations Pulse"
                      value={`${overview.kpis.warehouses_count} Warehouses`}
                      sub={`${overview.kpis.open_purchase_orders} open POs • ${overview.kpis.suppliers_count} suppliers • ${overview.kpis.recent_movements_7d} moves (7d)`}
                      accent="violet"
                      icon={<Activity className="h-4 w-4 text-violet-400" />}
                    />
                  </div>

                  {/* Main Analytics Row: Demand Forecast (8 cols) + Category & Health (4 cols) */}
                  <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                    <div className="rounded-2xl border border-slate-800/90 bg-[#0e1525] p-5 shadow-lg xl:col-span-8">
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-base font-semibold text-white">Aggregate Demand Forecast (All SKUs)</h2>
                          <p className="text-xs text-slate-400">
                            {overview.aggregate_forecast.model_name} • MAE: {overview.aggregate_forecast.summary.model_mae} units/day
                          </p>
                        </div>
                        <TrendBadge trend={overview.aggregate_forecast.summary.trend_direction} />
                      </div>
                      <ForecastChart data={overview.aggregate_forecast} height={310} />
                    </div>

                    <div className="flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-[#0e1525] p-5 shadow-lg xl:col-span-4">
                      <div>
                        <div className="mb-3 flex items-center justify-between">
                          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                            <PieChartIcon className="h-4 w-4 text-indigo-400" />
                            Inventory Value by Category
                          </h2>
                          <span className="text-[11px] text-slate-500">Cost Basis</span>
                        </div>
                        <CategoryValueChart data={overview.category_breakdown} />
                      </div>

                      {/* Stock Health Breakdown Bar */}
                      <div className="mt-5 border-t border-slate-800/80 pt-4">
                        <div className="mb-2 flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-200">Catalog Stock Health</span>
                          <span className="text-[11px] text-slate-400">{overview.kpis.total_skus} SKUs</span>
                        </div>
                        {overview.kpis.total_skus > 0 ? (
                          <>
                            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                              <div
                                className="bg-emerald-500"
                                style={{
                                  width: `${(overview.stock_health.healthy / overview.kpis.total_skus) * 100}%`,
                                }}
                              />
                              <div
                                className="bg-amber-400"
                                style={{
                                  width: `${(overview.stock_health.warning / overview.kpis.total_skus) * 100}%`,
                                }}
                              />
                              <div
                                className="bg-rose-500"
                                style={{
                                  width: `${(overview.stock_health.critical / overview.kpis.total_skus) * 100}%`,
                                }}
                              />
                            </div>
                            <div className="mt-2 flex items-center justify-between text-[11px]">
                              <span className="text-emerald-400">Healthy: {overview.stock_health.healthy}</span>
                              <span className="text-amber-300">Warning: {overview.stock_health.warning}</span>
                              <span className="text-rose-400">Critical: {overview.stock_health.critical}</span>
                            </div>
                          </>
                        ) : (
                          <div className="text-[11px] text-slate-500">No SKUs tracked yet.</div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* 3-Column Operational Insights Row */}
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                    {/* Warehouse Utilization Live Widget */}
                    <div className="rounded-2xl border border-slate-800/90 bg-[#0e1525] p-5 shadow-lg">
                      <div className="mb-4 flex items-center justify-between">
                        <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                          <WarehouseIcon className="h-4 w-4 text-cyan-400" />
                          Warehouse Utilization
                        </h3>
                        <button
                          onClick={() => setActiveTab("operations")}
                          className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
                        >
                          Manage →
                        </button>
                      </div>
                      {overview.warehouse_summary.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-800 p-5 text-center text-xs text-slate-500">
                          No warehouses added yet.
                        </div>
                      ) : (
                        <div className="space-y-3.5">
                          {overview.warehouse_summary.map((wh) => (
                            <div key={wh.id} className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold text-white">{wh.name}</span>
                                <span className="font-mono text-[11px] text-cyan-300">
                                  ${wh.total_value.toLocaleString()}
                                </span>
                              </div>
                              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                                <div
                                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400"
                                  style={{ width: `${Math.min(100, wh.utilization_pct)}%` }}
                                />
                              </div>
                              <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                                <span>
                                  {wh.total_units.toLocaleString()} / {wh.capacity.toLocaleString()} units
                                </span>
                                <span>{wh.utilization_pct}% full</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Urgent Stockouts */}
                    <div className="rounded-2xl border border-slate-800/90 bg-[#0e1525] p-5 shadow-lg">
                      <div className="mb-4 flex items-center justify-between">
                        <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                          <AlertTriangle className="h-4 w-4 text-rose-400" />
                          AI Smart Reorder Alerts
                        </h3>
                        <button
                          onClick={() => setActiveTab("forecast")}
                          className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
                        >
                          View all →
                        </button>
                      </div>
                      {overview.urgent_reorders.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-800 p-5 text-center text-xs text-slate-500">
                          All tracked SKUs are healthy or awaiting demand history.
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {overview.urgent_reorders.map((rec) => (
                            <div
                              key={rec.product_id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-950/60 p-3"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="truncate text-xs font-bold text-white">{rec.product_name}</span>
                                  <RiskBadge risk={rec.risk_level} />
                                </div>
                                <div className="mt-1 text-[11px] text-slate-400">
                                  Stock: <strong className="text-slate-200">{rec.current_stock}</strong> • Out in{" "}
                                  <strong className="text-rose-300">{rec.days_until_stockout}d</strong>
                                </div>
                              </div>
                              <button
                                onClick={() => handleAutoPO(rec.product_id, rec.product_name)}
                                className="flex items-center gap-1 rounded-lg bg-indigo-600/90 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-indigo-500"
                              >
                                <ShoppingCart className="h-3 w-3" />
                                PO +{rec.recommended_order_qty}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Recent Anomalies */}
                    <div className="rounded-2xl border border-slate-800/90 bg-[#0e1525] p-5 shadow-lg">
                      <div className="mb-4 flex items-center justify-between">
                        <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                          <ShieldAlert className="h-4 w-4 text-amber-400" />
                          IsolationForest Anomalies
                        </h3>
                        <button
                          onClick={() => setActiveTab("intelligence")}
                          className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
                        >
                          Inspect all →
                        </button>
                      </div>
                      {overview.recent_anomalies.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-800 p-5 text-center text-xs text-slate-500">
                          No anomalies detected yet. IsolationForest activates automatically after 10+ movements.
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {overview.recent_anomalies.map((a) => (
                            <div
                              key={a.movement_id}
                              className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-xs font-semibold text-white">
                                  {a.product_name}
                                </span>
                                <span
                                  className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-bold ${
                                    a.severity === "HIGH"
                                      ? "bg-rose-500/20 text-rose-300"
                                      : "bg-amber-500/20 text-amber-300"
                                  }`}
                                >
                                  {a.severity} • {a.anomaly_score}
                                </span>
                              </div>
                              <p className="mt-1 text-[11px] leading-relaxed text-slate-300">{a.explanation}</p>
                              <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
                                <span>{a.warehouse_name}</span>
                                <span>Impact: ${a.impact_value.toLocaleString()}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: INVENTORY & MOVEMENTS */}
              {activeTab === "inventory" && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search SKU, name, or category..."
                        className="w-64 rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                      />
                      <select
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                        className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                      >
                        {categories.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="text-xs text-slate-400">Showing {filteredProducts.length} SKUs</div>
                  </div>

                  <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#0e1525]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-800 bg-slate-900/70 text-[11px] uppercase tracking-wider text-slate-400">
                        <tr>
                          <th className="px-4 py-3">SKU / Product</th>
                          <th className="px-4 py-3">Category</th>
                          <th className="px-4 py-3">Warehouse Breakdown</th>
                          <th className="px-4 py-3 text-right">Total Stock</th>
                          <th className="px-4 py-3 text-right">Cost / Price</th>
                          <th className="px-4 py-3 text-right">Value</th>
                          <th className="px-4 py-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {filteredProducts.map((p) => (
                          <tr key={p.id} className="hover:bg-slate-800/30">
                            <td className="px-4 py-3">
                              <div className="font-semibold text-white">{p.name}</div>
                              <div className="text-[11px] text-slate-500">
                                {p.sku} • {p.supplier_name || "No supplier"}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-slate-300">{p.category}</td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap gap-1.5">
                                {p.warehouse_stocks.map((ws) => (
                                  <span
                                    key={ws.warehouse_id}
                                    className="rounded-md border border-slate-800 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300"
                                  >
                                    {ws.warehouse_code}: <strong className="text-white">{ws.quantity_on_hand}</strong>
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-white">{p.total_stock}</td>
                            <td className="px-4 py-3 text-right text-slate-300">
                              ${p.unit_cost.toFixed(2)} / ${p.selling_price.toFixed(2)}
                            </td>
                            <td className="px-4 py-3 text-right font-medium text-cyan-300">
                              ${p.inventory_value.toLocaleString()}
                            </td>
                            <td className="px-4 py-3">
                              <RiskBadge risk={p.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Recent Movements */}
                  <div className="rounded-2xl border border-slate-800 bg-[#0e1525] p-5">
                    <h3 className="mb-3 text-sm font-semibold text-white">Recent Stock Movements Ledger</h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                          <tr>
                            <th className="py-2 pr-4">Date</th>
                            <th className="py-2 pr-4">Product</th>
                            <th className="py-2 pr-4">Warehouse</th>
                            <th className="py-2 pr-4">Type</th>
                            <th className="py-2 pr-4 text-right">Qty</th>
                            <th className="py-2">Ref / Notes</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/50">
                          {movements.slice(0, 20).map((m) => (
                            <tr key={m.id}>
                              <td className="py-2.5 pr-4 text-slate-400">{m.created_at.slice(0, 16).replace("T", " ")}</td>
                              <td className="py-2.5 pr-4 font-medium text-slate-200">
                                {m.product_name} <span className="text-slate-500">({m.product_sku})</span>
                              </td>
                              <td className="py-2.5 pr-4 text-slate-400">{m.warehouse_name}</td>
                              <td className="py-2.5 pr-4">
                                <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-200">
                                  {m.movement_type}
                                </span>
                              </td>
                              <td
                                className={`py-2.5 pr-4 text-right font-bold ${
                                  m.quantity >= 0 ? "text-emerald-400" : "text-rose-400"
                                }`}
                              >
                                {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                              </td>
                              <td className="py-2.5 text-slate-400">
                                {m.reference} {m.notes ? `— ${m.notes}` : ""}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: AI FORECASTING & REORDER STUDIO */}
              {activeTab === "forecast" && (
                <div className="space-y-6">
                  <div className="rounded-2xl border border-slate-800 bg-[#0e1525] p-5">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-semibold text-white">Local Product Demand Forecasting Studio</h2>
                        <p className="text-xs text-slate-400">
                          Trained live on your SQLite/Postgres ledger with scikit-learn Ridge Seasonal Regression
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={selectedProductId ?? ""}
                          onChange={(e) => setSelectedProductId(Number(e.target.value))}
                          className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                        >
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.sku} — {p.name}
                            </option>
                          ))}
                        </select>
                        <select
                          value={horizonDays}
                          onChange={(e) => setHorizonDays(Number(e.target.value))}
                          className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                        >
                          <option value={14}>Next 14 Days</option>
                          <option value={30}>Next 30 Days</option>
                          <option value={60}>Next 60 Days</option>
                        </select>
                      </div>
                    </div>

                    {forecastLoading || !productForecast ? (
                      <div className="flex h-64 items-center justify-center text-xs text-slate-400">
                        Computing local demand forecast...
                      </div>
                    ) : (
                      <>
                        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                          <MiniStat label="Avg Daily Demand" value={`${productForecast.summary.avg_daily_demand} u/day`} />
                          <MiniStat label="Predicted 7d" value={`${productForecast.summary.predicted_7d} units`} />
                          <MiniStat label="Predicted 30d" value={`${productForecast.summary.predicted_30d} units`} />
                          <MiniStat label="Model MAE" value={`±${productForecast.summary.model_mae} u/day`} />
                        </div>
                        <ForecastChart data={productForecast} height={310} />
                      </>
                    )}
                  </div>

                  {/* Smart Reorder Table */}
                  <div className="rounded-2xl border border-slate-800 bg-[#0e1525] p-5">
                    <h3 className="mb-3 text-sm font-semibold text-white">
                      Smart Reorder & Stockout Predictor (All SKUs)
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                          <tr>
                            <th className="py-2.5 pr-4">Product</th>
                            <th className="py-2.5 pr-4 text-right">Available</th>
                            <th className="py-2.5 pr-4 text-right">Avg/Day</th>
                            <th className="py-2.5 pr-4 text-right">30d Forecast</th>
                            <th className="py-2.5 pr-4 text-right">Days Left</th>
                            <th className="py-2.5 pr-4 text-right">Dyn. Safety</th>
                            <th className="py-2.5 pr-4">Risk</th>
                            <th className="py-2.5 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60">
                          {reorders.map((r) => (
                            <tr key={r.product_id} className="hover:bg-slate-800/30">
                              <td className="py-2.5 pr-4">
                                <button
                                  onClick={() => setSelectedProductId(r.product_id)}
                                  className="text-left font-semibold text-white hover:text-indigo-300"
                                >
                                  {r.product_name}
                                </button>
                                <div className="text-[11px] text-slate-500">
                                  {r.sku} • {r.supplier_name} ({r.lead_time_days}d lead)
                                </div>
                              </td>
                              <td className="py-2.5 pr-4 text-right font-semibold text-white">{r.current_stock}</td>
                              <td className="py-2.5 pr-4 text-right text-slate-300">{r.avg_daily_demand}</td>
                              <td className="py-2.5 pr-4 text-right text-indigo-300">{r.predicted_30d_demand}</td>
                              <td className="py-2.5 pr-4 text-right font-bold text-amber-300">
                                {r.days_until_stockout > 365 ? "365+" : `${r.days_until_stockout}d`}
                              </td>
                              <td className="py-2.5 pr-4 text-right text-slate-400">{r.dynamic_safety_stock}</td>
                              <td className="py-2.5 pr-4">
                                <RiskBadge risk={r.risk_level} />
                              </td>
                              <td className="py-2.5 text-right">
                                {r.recommended_order_qty > 0 ? (
                                  <button
                                    onClick={() => handleAutoPO(r.product_id, r.product_name)}
                                    className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
                                  >
                                    Draft PO ({r.recommended_order_qty}u • ${r.estimated_po_cost.toLocaleString()})
                                  </button>
                                ) : (
                                  <span className="text-[11px] text-slate-500">Stock OK</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: ANOMALIES & ABC/XYZ */}
              {activeTab === "intelligence" && (
                <div className="space-y-6">
                  {/* Anomalies */}
                  <div className="rounded-2xl border border-slate-800 bg-[#0e1525] p-5">
                    <div className="mb-4">
                      <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                        <ShieldAlert className="h-4 w-4 text-amber-400" />
                        Anomaly & Shrinkage Monitor (Local IsolationForest)
                      </h2>
                      <p className="text-xs text-slate-400">
                        Automatically flags unusual outbound spikes, after-hours adjustments, and potential inventory shrinkage
                      </p>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                          <tr>
                            <th className="py-2.5 pr-4">Severity</th>
                            <th className="py-2.5 pr-4">Product & Warehouse</th>
                            <th className="py-2.5 pr-4">Movement</th>
                            <th className="py-2.5 pr-4">ML Explanation</th>
                            <th className="py-2.5 pr-4 text-right">Score</th>
                            <th className="py-2.5 text-right">Impact</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60">
                          {anomalies.map((a) => (
                            <tr key={a.movement_id} className="hover:bg-slate-800/30">
                              <td className="py-3 pr-4">
                                <span
                                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                    a.severity === "HIGH"
                                      ? "bg-rose-500/20 text-rose-300"
                                      : "bg-amber-500/20 text-amber-300"
                                  }`}
                                >
                                  {a.severity}
                                </span>
                              </td>
                              <td className="py-3 pr-4">
                                <div className="font-semibold text-white">{a.product_name}</div>
                                <div className="text-[11px] text-slate-500">
                                  {a.sku} • {a.warehouse_name} • {a.created_at.slice(0, 10)}
                                </div>
                              </td>
                              <td className="py-3 pr-4">
                                <span className="font-mono font-semibold text-rose-300">
                                  {a.movement_type} ({a.quantity})
                                </span>
                              </td>
                              <td className="max-w-md py-3 pr-4 text-slate-300">{a.explanation}</td>
                              <td className="py-3 pr-4 text-right font-mono text-amber-300">{a.anomaly_score}/100</td>
                              <td className="py-3 text-right font-semibold text-white">
                                ${a.impact_value.toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* ABC / XYZ Matrix */}
                  <div className="rounded-2xl border border-slate-800 bg-[#0e1525] p-5">
                    <div className="mb-4">
                      <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                        <Layers className="h-4 w-4 text-cyan-400" />
                        ABC / XYZ Inventory Classification
                      </h2>
                      <p className="text-xs text-slate-400">
                        ABC = 90-day Pareto revenue tier (A: top 70%, B: next 20%, C: bottom 10%) • XYZ = demand predictability
                      </p>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                          <tr>
                            <th className="py-2.5 pr-4">Segment</th>
                            <th className="py-2.5 pr-4">Product</th>
                            <th className="py-2.5 pr-4 text-right">90d Units</th>
                            <th className="py-2.5 pr-4 text-right">90d Revenue</th>
                            <th className="py-2.5 pr-4 text-right">Share</th>
                            <th className="py-2.5 pr-4 text-right">CV</th>
                            <th className="py-2.5">Recommended Strategy</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60">
                          {abcXyz.map((row) => (
                            <tr key={row.product_id} className="hover:bg-slate-800/30">
                              <td className="py-2.5 pr-4">
                                <span
                                  className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-bold ${
                                    row.abc === "A"
                                      ? "bg-emerald-500/20 text-emerald-300"
                                      : row.abc === "B"
                                      ? "bg-cyan-500/20 text-cyan-300"
                                      : "bg-slate-700/60 text-slate-300"
                                  }`}
                                >
                                  {row.segment}
                                </span>
                              </td>
                              <td className="py-2.5 pr-4 font-semibold text-white">
                                {row.product_name} <span className="font-normal text-slate-500">({row.sku})</span>
                              </td>
                              <td className="py-2.5 pr-4 text-right text-slate-300">{row.units_sold_90d}</td>
                              <td className="py-2.5 pr-4 text-right font-semibold text-emerald-300">
                                ${row.revenue_90d.toLocaleString()}
                              </td>
                              <td className="py-2.5 pr-4 text-right text-slate-300">{row.revenue_share_pct}%</td>
                              <td className="py-2.5 pr-4 text-right text-slate-400">{row.cv ?? "—"}</td>
                              <td className="py-2.5 text-slate-400">{row.strategy}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 5: WAREHOUSES & PURCHASE ORDERS */}
              {activeTab === "operations" && (
                <div className="space-y-6">
                  {/* Warehouses */}
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-white">Warehouses</h2>
                    <button
                      onClick={() => setShowAddWarehouse(true)}
                      className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Warehouse
                    </button>
                  </div>
                  {warehouses.length === 0 ? (
                    <div className="rounded-2xl border border-slate-800 bg-[#0e1525] p-6 text-center text-xs text-slate-400">
                      No warehouses yet. Click &ldquo;Add Warehouse&rdquo; to create your first location.
                    </div>
                  ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    {warehouses.map((wh) => (
                      <div key={wh.id} className="rounded-2xl border border-slate-800 bg-[#0e1525] p-5">
                        <div className="flex items-center justify-between">
                          <span className="rounded bg-indigo-500/20 px-2 py-0.5 font-mono text-[11px] text-indigo-300">
                            {wh.code}
                          </span>
                          <span className="text-xs text-slate-400">{wh.location}</span>
                        </div>
                        <h3 className="mt-2 text-base font-semibold text-white">{wh.name}</h3>
                        <div className="mt-3 flex items-baseline justify-between text-xs">
                          <span className="text-slate-400">
                            {wh.total_units.toLocaleString()} / {wh.capacity.toLocaleString()} units
                          </span>
                          <span className="font-bold text-cyan-300">${wh.total_value.toLocaleString()}</span>
                        </div>
                        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400"
                            style={{ width: `${Math.min(100, wh.utilization_pct)}%` }}
                          />
                        </div>
                        <div className="mt-1 text-right text-[11px] text-slate-500">
                          {wh.utilization_pct}% capacity used
                        </div>
                      </div>
                    ))}
                  </div>
                  )}

                  {/* Purchase Orders */}
                  <div className="rounded-2xl border border-slate-800 bg-[#0e1525] p-5">
                    <h3 className="mb-4 text-sm font-semibold text-white">Purchase Orders</h3>
                    <div className="space-y-3">
                      {purchaseOrders.map((po) => (
                        <div
                          key={po.id}
                          className="rounded-xl border border-slate-800 bg-slate-950/60 p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-sm font-bold text-white">{po.po_number}</span>
                                <span
                                  className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                                    po.status === "RECEIVED"
                                      ? "bg-emerald-500/20 text-emerald-300"
                                      : po.status === "ORDERED"
                                      ? "bg-cyan-500/20 text-cyan-300"
                                      : "bg-amber-500/20 text-amber-300"
                                  }`}
                                >
                                  {po.status}
                                </span>
                              </div>
                              <div className="mt-1 text-xs text-slate-400">
                                {po.supplier_name} → {po.warehouse_name} • Total:{" "}
                                <strong className="text-white">${po.total_cost.toLocaleString()}</strong>
                              </div>
                              {po.notes && <div className="mt-1 text-[11px] text-slate-500">{po.notes}</div>}
                            </div>

                            <div className="flex items-center gap-2">
                              {po.status === "DRAFT" && (
                                <button
                                  onClick={() => handlePOStatus(po.id, "ORDERED")}
                                  className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20"
                                >
                                  Mark Ordered
                                </button>
                              )}
                              {(po.status === "DRAFT" || po.status === "ORDERED") && (
                                <button
                                  onClick={() => handlePOStatus(po.id, "RECEIVED")}
                                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                                >
                                  Receive into Stock
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-800/70 pt-2.5 text-[11px] text-slate-300">
                            {po.items.map((it) => (
                              <span key={it.id} className="rounded bg-slate-900 px-2 py-1">
                                {it.product_name} ({it.product_sku}): <strong>{it.quantity}</strong> × $
                                {it.unit_cost.toFixed(2)}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Suppliers */}
                  <div className="rounded-2xl border border-slate-800 bg-[#0e1525] p-5">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-white">Suppliers Directory</h3>
                      <button
                        onClick={() => setShowAddSupplier(true)}
                        className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Supplier
                      </button>
                    </div>
                    {suppliers.length === 0 ? (
                      <div className="text-xs text-slate-400">No suppliers added yet.</div>
                    ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {suppliers.map((s) => (
                        <div key={s.id} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 text-xs">
                          <div className="font-semibold text-white">{s.name}</div>
                          <div className="mt-1 text-slate-400">{s.email}</div>
                          <div className="mt-2 flex items-center justify-between text-[11px]">
                            <span className="text-slate-400">Lead Time: {s.lead_time_days} days</span>
                            <span className="text-emerald-400">
                              Reliability: {Math.round(s.reliability_score * 100)}%
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Modal: Add Warehouse */}
      {showAddWarehouse && (
        <Modal title="Add New Warehouse" onClose={() => setShowAddWarehouse(false)}>
          <form onSubmit={handleCreateWarehouse} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Warehouse Name">
                <input
                  required
                  value={newWarehouse.name}
                  onChange={(e) => setNewWarehouse({ ...newWarehouse, name: e.target.value })}
                  placeholder="Main Warehouse"
                  className="input-cls"
                />
              </Field>
              <Field label="Code">
                <input
                  required
                  value={newWarehouse.code}
                  onChange={(e) => setNewWarehouse({ ...newWarehouse, code: e.target.value })}
                  placeholder="WH-01"
                  className="input-cls"
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Location">
                <input
                  required
                  value={newWarehouse.location}
                  onChange={(e) => setNewWarehouse({ ...newWarehouse, location: e.target.value })}
                  placeholder="City, State"
                  className="input-cls"
                />
              </Field>
              <Field label="Capacity (units)">
                <input
                  type="number"
                  required
                  value={newWarehouse.capacity}
                  onChange={(e) => setNewWarehouse({ ...newWarehouse, capacity: e.target.value })}
                  className="input-cls"
                />
              </Field>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddWarehouse(false)}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-300"
              >
                Cancel
              </button>
              <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-1.5 font-medium text-white">
                Save Warehouse
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Add Supplier */}
      {showAddSupplier && (
        <Modal title="Add New Supplier" onClose={() => setShowAddSupplier(false)}>
          <form onSubmit={handleCreateSupplier} className="space-y-3 text-xs">
            <Field label="Supplier Name">
              <input
                required
                value={newSupplier.name}
                onChange={(e) => setNewSupplier({ ...newSupplier, name: e.target.value })}
                placeholder="Acme Wholesale Supply"
                className="input-cls"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Email">
                <input
                  type="email"
                  value={newSupplier.email}
                  onChange={(e) => setNewSupplier({ ...newSupplier, email: e.target.value })}
                  placeholder="orders@supplier.com"
                  className="input-cls"
                />
              </Field>
              <Field label="Phone">
                <input
                  value={newSupplier.phone}
                  onChange={(e) => setNewSupplier({ ...newSupplier, phone: e.target.value })}
                  placeholder="+1-555-0100"
                  className="input-cls"
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Lead Time (days)">
                <input
                  type="number"
                  min="1"
                  required
                  value={newSupplier.lead_time_days}
                  onChange={(e) => setNewSupplier({ ...newSupplier, lead_time_days: e.target.value })}
                  className="input-cls"
                />
              </Field>
              <Field label="Reliability (0 - 1)">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="1"
                  required
                  value={newSupplier.reliability_score}
                  onChange={(e) => setNewSupplier({ ...newSupplier, reliability_score: e.target.value })}
                  className="input-cls"
                />
              </Field>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddSupplier(false)}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-300"
              >
                Cancel
              </button>
              <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-1.5 font-medium text-white">
                Save Supplier
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Add Product */}
      {showAddProduct && (
        <Modal title="Add New Product" onClose={() => setShowAddProduct(false)}>
          <form onSubmit={handleCreateProduct} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <Field label="SKU">
                <input
                  required
                  value={newProduct.sku}
                  onChange={(e) => setNewProduct({ ...newProduct, sku: e.target.value })}
                  placeholder="EL-1099"
                  className="input-cls"
                />
              </Field>
              <Field label="Category">
                <input
                  required
                  value={newProduct.category}
                  onChange={(e) => setNewProduct({ ...newProduct, category: e.target.value })}
                  className="input-cls"
                />
              </Field>
            </div>
            <Field label="Product Name">
              <input
                required
                value={newProduct.name}
                onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })}
                placeholder="Smart Bluetooth Barcode Scanner"
                className="input-cls"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Unit Cost ($)">
                <input
                  type="number"
                  step="0.01"
                  required
                  value={newProduct.unit_cost}
                  onChange={(e) => setNewProduct({ ...newProduct, unit_cost: e.target.value })}
                  className="input-cls"
                />
              </Field>
              <Field label="Selling Price ($)">
                <input
                  type="number"
                  step="0.01"
                  required
                  value={newProduct.selling_price}
                  onChange={(e) => setNewProduct({ ...newProduct, selling_price: e.target.value })}
                  className="input-cls"
                />
              </Field>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Initial Stock">
                <input
                  type="number"
                  required
                  value={newProduct.initial_stock}
                  onChange={(e) => setNewProduct({ ...newProduct, initial_stock: e.target.value })}
                  className="input-cls"
                />
              </Field>
              <Field label="Reorder Point">
                <input
                  type="number"
                  required
                  value={newProduct.reorder_point}
                  onChange={(e) => setNewProduct({ ...newProduct, reorder_point: e.target.value })}
                  className="input-cls"
                />
              </Field>
              <Field label="Safety Stock">
                <input
                  type="number"
                  required
                  value={newProduct.safety_stock}
                  onChange={(e) => setNewProduct({ ...newProduct, safety_stock: e.target.value })}
                  className="input-cls"
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Supplier">
                <select
                  value={newProduct.supplier_id}
                  onChange={(e) => setNewProduct({ ...newProduct, supplier_id: e.target.value })}
                  className="input-cls"
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Initial Warehouse">
                <select
                  value={newProduct.initial_warehouse_id}
                  onChange={(e) => setNewProduct({ ...newProduct, initial_warehouse_id: e.target.value })}
                  className="input-cls"
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddProduct(false)}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-300"
              >
                Cancel
              </button>
              <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-1.5 font-medium text-white">
                Save Product
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Record Stock Movement */}
      {showMoveModal && (
        <Modal title="Record Stock Movement" onClose={() => setShowMoveModal(false)}>
          <form onSubmit={handleCreateMovement} className="space-y-3 text-xs">
            <Field label="Product">
              <select
                value={newMove.product_id}
                onChange={(e) => setNewMove({ ...newMove, product_id: e.target.value })}
                className="input-cls"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku} — {p.name} (Stock: {p.total_stock})
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Movement Type">
                <select
                  value={newMove.movement_type}
                  onChange={(e) => setNewMove({ ...newMove, movement_type: e.target.value })}
                  className="input-cls"
                >
                  <option value="IN">IN (Receive Stock)</option>
                  <option value="OUT">OUT (Sale / Dispatch)</option>
                  <option value="TRANSFER">TRANSFER (Warehouse to Warehouse)</option>
                  <option value="ADJUSTMENT">ADJUSTMENT (Audit +/-)</option>
                </select>
              </Field>
              <Field label="Quantity">
                <input
                  type="number"
                  required
                  value={newMove.quantity}
                  onChange={(e) => setNewMove({ ...newMove, quantity: e.target.value })}
                  className="input-cls"
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label={newMove.movement_type === "TRANSFER" ? "Source Warehouse" : "Warehouse"}>
                <select
                  value={newMove.warehouse_id}
                  onChange={(e) => setNewMove({ ...newMove, warehouse_id: e.target.value })}
                  className="input-cls"
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </Field>
              {newMove.movement_type === "TRANSFER" && (
                <Field label="Destination Warehouse">
                  <select
                    value={newMove.destination_warehouse_id}
                    onChange={(e) => setNewMove({ ...newMove, destination_warehouse_id: e.target.value })}
                    className="input-cls"
                  >
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
            </div>
            <Field label="Reference (optional)">
              <input
                value={newMove.reference}
                onChange={(e) => setNewMove({ ...newMove, reference: e.target.value })}
                placeholder="INV-2026-102"
                className="input-cls"
              />
            </Field>
            <Field label="Notes">
              <input
                value={newMove.notes}
                onChange={(e) => setNewMove({ ...newMove, notes: e.target.value })}
                placeholder="Reason or order note"
                className="input-cls"
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowMoveModal(false)}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-300"
              >
                Cancel
              </button>
              <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-1.5 font-medium text-white">
                Record Movement
              </button>
            </div>
          </form>
        </Modal>
      )}

      <style jsx global>{`
        .input-cls {
          width: 100%;
          border-radius: 0.6rem;
          border: 1px solid #334155;
          background-color: #0f172a;
          padding: 0.45rem 0.65rem;
          color: #f1f5f9;
          outline: none;
        }
        .input-cls:focus {
          border-color: #6366f1;
        }
      `}</style>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  accent,
  icon,
}: {
  label: string;
  value: string;
  sub: string;
  accent: "cyan" | "emerald" | "rose" | "indigo" | "amber" | "violet";
  icon: React.ReactNode;
}) {
  const styles = {
    cyan: "border-cyan-500/25 hover:border-cyan-400/40 from-cyan-500/10",
    emerald: "border-emerald-500/25 hover:border-emerald-400/40 from-emerald-500/10",
    rose: "border-rose-500/25 hover:border-rose-400/40 from-rose-500/10",
    indigo: "border-indigo-500/25 hover:border-indigo-400/40 from-indigo-500/10",
    amber: "border-amber-500/25 hover:border-amber-400/40 from-amber-500/10",
    violet: "border-violet-500/25 hover:border-violet-400/40 from-violet-500/10",
  }[accent];
  const valColor = {
    cyan: "text-cyan-300",
    emerald: "text-emerald-300",
    rose: "text-rose-300",
    indigo: "text-indigo-300",
    amber: "text-amber-300",
    violet: "text-violet-300",
  }[accent];

  return (
    <div
      className={`rounded-2xl border bg-gradient-to-br ${styles} via-[#0e1525] to-[#0e1525] p-5 shadow-lg transition`}
    >
      <div className="flex items-center justify-between">
        <div className="text-xs font-medium text-slate-400">{label}</div>
        <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-800 bg-slate-950/70">
          {icon}
        </div>
      </div>
      <div className={`mt-2.5 text-2xl font-bold tracking-tight ${valColor}`}>{value}</div>
      <div className="mt-1.5 text-[11px] text-slate-400">{sub}</div>
    </div>
  );
}

function SetupStepCard({
  step,
  title,
  desc,
  done,
  onClick,
}: {
  step: string;
  title: string;
  desc: string;
  done: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
        done
          ? "border-emerald-500/30 bg-emerald-950/20 hover:bg-emerald-950/30"
          : "border-slate-800 bg-slate-950/60 hover:border-indigo-500/50 hover:bg-slate-900"
      }`}
    >
      <div className="flex w-full items-center justify-between">
        <span className="font-mono text-[10px] font-bold text-indigo-400">STEP {step}</span>
        {done ? (
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
        ) : (
          <Plus className="h-3.5 w-3.5 text-slate-500" />
        )}
      </div>
      <div className="mt-1.5 text-xs font-semibold text-white">{title}</div>
      <div className="mt-0.5 text-[11px] text-slate-400">{desc}</div>
    </button>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
      <div className="text-[11px] text-slate-400">{label}</div>
      <div className="mt-1 text-sm font-bold text-white">{value}</div>
    </div>
  );
}

function RiskBadge({ risk }: { risk: string }) {
  const cls =
    risk === "CRITICAL"
      ? "bg-rose-500/20 text-rose-300 border-rose-500/30"
      : risk === "WARNING"
      ? "bg-amber-500/20 text-amber-300 border-amber-500/30"
      : "bg-emerald-500/20 text-emerald-300 border-emerald-500/30";
  return <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${cls}`}>{risk}</span>;
}

function TrendBadge({ trend }: { trend: "UP" | "DOWN" | "STABLE" }) {
  if (trend === "UP") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-300">
        <ArrowUpRight className="h-3.5 w-3.5" /> Growing Demand
      </span>
    );
  }
  if (trend === "DOWN") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-1 text-xs font-medium text-rose-300">
        <ArrowDownRight className="h-3.5 w-3.5" /> Softening Demand
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300">
      Stable Demand
    </span>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#0e1525] p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-medium text-slate-400">{label}</span>
      {children}
    </label>
  );
}
