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
  ShoppingCart,
  ArrowRightLeft,
  Layers,
  X,
  DollarSign,
  BarChart3,
  Activity,
  PieChart as PieChartIcon,
  Sparkles,
  Pencil,
  Archive,
  ArchiveRestore,
  Trash2,
  Download,
  Upload,
  ScanBarcode,
  Tag,
  Printer,
  FileDown,
  Sliders,
  Receipt,
  ClipboardCheck,
  Bell,
  ShieldCheck,
  UserCircle,
  Check,
  LogOut,
  RotateCcw,
  Search,
  Smartphone,
  Store,
} from "lucide-react";
import {
  api,
  downloadFile,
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
  type UserProfile,
  type AlertsResponse,
  type BusinessSettings,
} from "@/lib/api";
import { ForecastChart } from "@/components/ForecastChart";
import { CategoryValueChart } from "@/components/CategoryValueChart";
import { OfflineQueryBar } from "@/components/OfflineQueryBar";
import { ManualPOModal } from "@/components/ManualPOModal";
import { BulkImportExportModal } from "@/components/BulkImportExportModal";
import { ScannerModal } from "@/components/ScannerModal";
import { LabelPrintModal } from "@/components/LabelPrintModal";
import { SmarterAIStudio } from "@/components/SmarterAIStudio";
import { SalesOrdersPanel } from "@/components/SalesOrdersPanel";
import { BatchesAuditPanel } from "@/components/BatchesAuditPanel";
import { ReturnsBundlesPanel } from "@/components/ReturnsBundlesPanel";
import { BusinessInsightsPanel } from "@/components/BusinessInsightsPanel";
import { IntegrationsBackupPanel } from "@/components/IntegrationsBackupPanel";
import { GovernancePanel } from "@/components/GovernancePanel";
import { LoginView } from "@/components/LoginView";
import { EnivacLogoMark } from "@/components/EnivacLogo";
import { OnboardingChecklist } from "@/components/OnboardingChecklist";
import { CommandPalette, type CommandAction } from "@/components/CommandPalette";
import { MobileWarehouseMode } from "@/components/MobileWarehouseMode";
import { printPurchaseOrder } from "@/lib/barcode";
import { subscribeFirebaseAuth, firebaseSignOut, getSavedFirebaseProfile } from "@/lib/firebase";
import { getStoredToken, setStoredToken } from "@/lib/api";

type TabId = "overview" | "inventory" | "sales" | "returns" | "audit" | "insights" | "forecast" | "intelligence" | "strategy" | "operations" | "integrations" | "governance";

export default function ErpApp() {
  const [mounted, setMounted] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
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

  // Auth & Alert Center
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [alertsData, setAlertsData] = useState<AlertsResponse | null>(null);
  const [showAlertDrawer, setShowAlertDrawer] = useState(false);
  const [bizSettings, setBizSettings] = useState<BusinessSettings | null>(null);
  const curSym = bizSettings?.currency_symbol || "$";

  // Inventory filters
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [showArchived, setShowArchived] = useState(false);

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
  const [showManualPO, setShowManualPO] = useState(false);
  const [importExportModal, setImportExportModal] = useState<{
    open: boolean;
    mode: "import" | "export";
    entity: "products" | "stock-counts" | "suppliers";
  }>({ open: false, mode: "import", entity: "products" });
  const [showScanner, setShowScanner] = useState(false);
  const [labelModal, setLabelModal] = useState<{ open: boolean; selectedIds?: number[] }>({ open: false });
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [mobileMode, setMobileMode] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [hasPrintedLabels, setHasPrintedLabels] = useState(false);

  // Inline Edit Modals
  const [editingProduct, setEditingProduct] = useState<{
    id: number;
    sku: string;
    name: string;
    category: string;
    unit_cost: string;
    selling_price: string;
    reorder_point: string;
    safety_stock: string;
    supplier_id: string;
    bin_location: string;
    warehouse_id: string;
  } | null>(null);
  const [editingWarehouse, setEditingWarehouse] = useState<{
    id: number;
    name: string;
    code: string;
    location: string;
    capacity: string;
  } | null>(null);
  const [editingSupplier, setEditingSupplier] = useState<{
    id: number;
    name: string;
    email: string;
    phone: string;
    lead_time_days: string;
    reliability_score: string;
  } | null>(null);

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
      const [ov, prods, whs, sups, mvs, pos, recs, anoms, abc, me, al, bset] = await Promise.all([
        api.getOverview(),
        api.getProducts(undefined, undefined, showArchived),
        api.getWarehouses(showArchived),
        api.getSuppliers(showArchived),
        api.getMovements(50),
        api.getPurchaseOrders(),
        api.getReorderRecommendations(),
        api.getAnomalies(),
        api.getAbcXyz(),
        api.getMe().catch(() => null),
        api.getAlerts().catch(() => null),
        api.getSettings().catch(() => null),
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
      setCurrentUser(me);
      setAlertsData(al);
      setBizSettings(bset);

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
  }, [showArchived]);

  useEffect(() => {
    setMounted(true);
    if (typeof window !== "undefined") {
      setOnboardingDismissed(window.localStorage.getItem("enivac_onboarding_dismissed") === "1");
      setHasPrintedLabels(window.localStorage.getItem("enivac_labels_printed") === "1");
    }
    let cancelled = false;

    const checkSession = async () => {
      const token = getStoredToken();
      if (!token) {
        if (!cancelled) {
          setAuthChecked(true);
        }
        return;
      }
      try {
        const me = await api.getMe();
        if (!cancelled) {
          if (!me) {
            const fbProf = getSavedFirebaseProfile();
            if (fbProf) {
              setCurrentUser({
                id: 0,
                username: (fbProf.email || fbProf.uid).split("@")[0],
                full_name: fbProf.displayName || fbProf.email || "Firebase User",
                email: fbProf.email,
                role: "ADMIN",
                is_active: true,
                created_at: new Date().toISOString(),
              });
              setAuthChecked(true);
              loadAll();
            } else {
              setStoredToken(null);
              setAuthChecked(true);
            }
          } else {
            setCurrentUser(me);
            setAuthChecked(true);
            loadAll();
          }
        }
      } catch {
        if (!cancelled) {
          const fbProf = getSavedFirebaseProfile();
          if (fbProf) {
            setCurrentUser({
              id: 0,
              username: (fbProf.email || fbProf.uid).split("@")[0],
              full_name: fbProf.displayName || fbProf.email || "Firebase User",
              email: fbProf.email,
              role: "ADMIN",
              is_active: true,
              created_at: new Date().toISOString(),
            });
            setAuthChecked(true);
            loadAll();
          } else {
            setStoredToken(null);
            setAuthChecked(true);
          }
        }
      }
    };

    checkSession();
    return () => {
      cancelled = true;
    };
  }, [loadAll]);

  // Keep Firebase Auth session synced with backend RBAC token across reloads
  useEffect(() => {
    return subscribeFirebaseAuth(async (fbUser) => {
      if (fbUser && !getStoredToken()) {
        try {
          const idToken = await fbUser.getIdToken();
          const res = await api.loginWithFirebase(idToken);
          setStoredToken(res.access_token);
          setCurrentUser(res.user);
          setAuthChecked(true);
          loadAll();
        } catch {
          // handled gracefully if backend Firebase key isn't set yet
        }
      }
    });
  }, [loadAll]);

  // Global Ctrl+K / Cmd+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowCommandPalette((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleLogout = async () => {
    await firebaseSignOut().catch(() => {});
    setStoredToken(null);
    setCurrentUser(null);
  };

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

  const handleDeletePO = async (po: PurchaseOrder) => {
    try {
      await api.deletePurchaseOrder(po.id);
      showToast(`Deleted ${po.po_number}`);
      await loadAll();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Failed to delete PO");
    }
  };

  const [seedingDemo, setSeedingDemo] = useState(false);

  const handleLoadDemoData = async (reset = false) => {
    setSeedingDemo(true);
    try {
      const res = await api.seedDemoData(reset);
      if (res.seeded) {
        showToast(
          `Loaded demo data: ${res.counts.products} SKUs, ${res.counts.warehouses} warehouses, ${res.counts.movements} movements & ${res.counts.purchase_orders} POs`
        );
      } else {
        showToast(res.message);
      }
      await loadAll();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Failed to load demo data");
    } finally {
      setSeedingDemo(false);
    }
  };

  const handleExportCsv = async (path: string, fallback: string, label: string) => {
    try {
      await downloadFile(path, fallback);
      showToast(`Exported ${label}`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Export failed");
    }
  };

  const handleSaveEditProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    try {
      await api.updateProduct(editingProduct.id, {
        sku: editingProduct.sku.trim(),
        name: editingProduct.name.trim(),
        category: editingProduct.category.trim(),
        unit_cost: Number(editingProduct.unit_cost),
        selling_price: Number(editingProduct.selling_price),
        reorder_point: Number(editingProduct.reorder_point),
        safety_stock: Number(editingProduct.safety_stock),
        supplier_id: editingProduct.supplier_id ? Number(editingProduct.supplier_id) : null,
        bin_location: editingProduct.bin_location.trim() || undefined,
        warehouse_id: editingProduct.warehouse_id ? Number(editingProduct.warehouse_id) : undefined,
      });
      setEditingProduct(null);
      showToast("Product updated");
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to update product");
    }
  };

  const handleArchiveToggleProduct = async (p: Product) => {
    try {
      if (p.is_archived) {
        await api.updateProduct(p.id, { is_archived: false });
        showToast(`Restored ${p.sku}`);
      } else {
        await api.deleteProduct(p.id, false);
        showToast(`Archived ${p.sku}`);
      }
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to update product status");
    }
  };

  const handleSaveEditWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWarehouse) return;
    try {
      await api.updateWarehouse(editingWarehouse.id, {
        name: editingWarehouse.name.trim(),
        code: editingWarehouse.code.trim().toUpperCase(),
        location: editingWarehouse.location.trim(),
        capacity: Number(editingWarehouse.capacity),
      });
      setEditingWarehouse(null);
      showToast("Warehouse updated");
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to update warehouse");
    }
  };

  const handleArchiveToggleWarehouse = async (wh: Warehouse) => {
    try {
      if (wh.is_archived) {
        await api.updateWarehouse(wh.id, { is_archived: false });
        showToast(`Restored ${wh.name}`);
      } else {
        await api.deleteWarehouse(wh.id, false);
        showToast(`Archived ${wh.name}`);
      }
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to update warehouse");
    }
  };

  const handleSaveEditSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSupplier) return;
    try {
      await api.updateSupplier(editingSupplier.id, {
        name: editingSupplier.name.trim(),
        email: editingSupplier.email.trim() || null,
        phone: editingSupplier.phone.trim() || null,
        lead_time_days: Number(editingSupplier.lead_time_days),
        reliability_score: Number(editingSupplier.reliability_score),
      });
      setEditingSupplier(null);
      showToast("Supplier updated");
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to update supplier");
    }
  };

  const handleArchiveToggleSupplier = async (s: Supplier) => {
    try {
      if (s.is_archived) {
        await api.updateSupplier(s.id, { is_archived: false });
        showToast(`Restored ${s.name}`);
      } else {
        await api.deleteSupplier(s.id, false);
        showToast(`Archived ${s.name}`);
      }
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to update supplier");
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
    { id: "sales", label: "Sales & Customers", icon: <Receipt className="h-4 w-4" /> },
    { id: "returns", label: "Returns & Kits", icon: <RotateCcw className="h-4 w-4" /> },
    { id: "audit", label: "Lots & Cycle Audit", icon: <ClipboardCheck className="h-4 w-4" /> },
    { id: "insights", label: "Money & Insights", icon: <DollarSign className="h-4 w-4" /> },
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
    { id: "strategy", label: "AI Strategy & Sim", icon: <Sliders className="h-4 w-4" /> },
    { id: "operations", label: "Warehouses & POs", icon: <WarehouseIcon className="h-4 w-4" /> },
    { id: "integrations", label: "Integrations & Backup", icon: <Store className="h-4 w-4" /> },
    { id: "governance", label: "Governance & Audit", icon: <ShieldCheck className="h-4 w-4" /> },
  ];

  if (!mounted || !authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-medium text-slate-600">
        Verifying session...
      </div>
    );
  }

  if (!currentUser) {
    return (
      <LoginView
        onSuccess={(user) => {
          setCurrentUser(user);
          loadAll();
        }}
      />
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-50/70 text-slate-900">
      {/* Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-neutral-800 bg-black text-neutral-200 md:flex">
        <div className="flex items-center gap-3 border-b border-neutral-800 px-5 py-5">
          <EnivacLogoMark size={40} className="shadow-lg shadow-indigo-500/30 rounded-2xl" />
          <div>
            <div className="flex items-center gap-1.5 text-base font-extrabold tracking-tight text-white">
              Enivac <span className="bg-gradient-to-r from-indigo-400 to-cyan-300 bg-clip-text text-transparent">ERP</span>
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
                    ? "bg-white/15 text-white ring-1 ring-white/20"
                    : "text-neutral-400 hover:bg-white/5 hover:text-white"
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
                        ? "bg-rose-500/25 text-rose-300"
                        : "bg-neutral-800 text-neutral-300"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-neutral-800 p-4">
          <div className="rounded-xl border border-neutral-800 bg-neutral-950 p-3 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" /> Offline ML Engine Active
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-neutral-400">
              Ridge Forecasting, IsolationForest & TF-IDF run locally in Python scikit-learn. Zero external API calls.
            </p>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="border-b border-slate-200 bg-white px-4 py-4 md:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5">
                <EnivacLogoMark size={28} className="md:hidden" />
                <h1 className="text-xl font-extrabold tracking-tight text-slate-950">Enivac ERP Command Center</h1>
              </div>
              <p className="mt-0.5 text-xs font-medium text-slate-700">Real-Time Inventory, Multi-Warehouse Operations & Offline Predictive Intelligence</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setShowCommandPalette(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                title="Quick Jump & Shortcuts (Ctrl + K)"
              >
                <Search className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Quick Jump</span>
                <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-500">
                  Ctrl K
                </kbd>
              </button>
              <button
                onClick={() => setMobileMode(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-800 transition hover:bg-indigo-100"
                title="Big-Button Mobile Warehouse Mode"
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Mobile Mode</span>
              </button>
              {products.length === 0 && (
                <button
                  onClick={() => handleLoadDemoData(false)}
                  disabled={seedingDemo}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50"
                  title="Populate realistic demo warehouses, SKUs, 75-day sales history, anomalies & POs"
                >
                  <Sparkles className="h-3.5 w-3.5" /> {seedingDemo ? "Loading Demo..." : "Load Demo Data"}
                </button>
              )}
              <button
                onClick={() => setShowScanner(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-300 bg-cyan-50 px-3 py-1.5 text-xs font-semibold text-cyan-800 transition hover:bg-cyan-100"
                title="Scan USB Barcode or Webcam QR"
              >
                <ScanBarcode className="h-3.5 w-3.5" /> Scan Barcode / QR
              </button>
              <button
                onClick={() => setImportExportModal({ open: true, mode: "import", entity: "products" })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                title="Bulk CSV/Excel Import & Report Exports"
              >
                <Upload className="h-3.5 w-3.5 text-indigo-600" /> Import / Export
              </button>

              {/* Notification Bell & Alert Center Popover */}
              <div className="relative">
                <button
                  onClick={() => setShowAlertDrawer((v) => !v)}
                  className="relative rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 transition hover:bg-slate-50"
                  title="Alert Center & Threshold Notifications"
                >
                  <Bell className="h-4 w-4" />
                  {alertsData && alertsData.unread_count > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-extrabold text-white">
                      {alertsData.unread_count}
                    </span>
                  )}
                </button>
                {showAlertDrawer && (
                  <div className="absolute right-0 z-40 mt-2 w-96 max-w-[92vw] rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl">
                    <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
                      <div>
                        <div className="text-xs font-bold text-slate-950">Alert Center</div>
                        <div className="text-[11px] text-slate-500">
                          {alertsData?.unread_count ?? 0} unread of {alertsData?.total_count ?? 0} alerts
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => {
                            setShowAlertDrawer(false);
                            setActiveTab("governance");
                          }}
                          className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-50"
                        >
                          Rules
                        </button>
                        <button
                          onClick={() => setShowAlertDrawer(false)}
                          className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    {!alertsData || alertsData.alerts.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-500">
                        All clear — no active stockout, anomaly, overdue PO, or expiry alerts.
                      </div>
                    ) : (
                      <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                        {alertsData.alerts.map((al) => (
                          <div
                            key={al.key}
                            className={`rounded-xl border p-2.5 text-xs ${
                              al.acknowledged
                                ? "border-slate-200 bg-slate-50 opacity-60"
                                : al.severity === "CRITICAL"
                                ? "border-rose-200 bg-rose-50/50"
                                : "border-amber-200 bg-amber-50/50"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <button
                                onClick={() => {
                                  setShowAlertDrawer(false);
                                  setActiveTab(al.target_tab as TabId);
                                }}
                                className="text-left"
                              >
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                                      al.severity === "CRITICAL"
                                        ? "bg-rose-600 text-white"
                                        : al.severity === "HIGH"
                                        ? "bg-amber-500 text-white"
                                        : "bg-slate-600 text-white"
                                    }`}
                                  >
                                    {al.severity}
                                  </span>
                                  <span className="font-bold text-slate-900">{al.title}</span>
                                </div>
                                <p className="mt-1 text-[11px] text-slate-600">{al.detail}</p>
                              </button>
                              {!al.acknowledged && (
                                <button
                                  onClick={async () => {
                                    await api.acknowledgeAlert(al.key);
                                    const refreshed = await api.getAlerts();
                                    setAlertsData(refreshed);
                                  }}
                                  className="shrink-0 rounded-md border border-slate-300 bg-white p-1 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700"
                                  title="Acknowledge alert"
                                >
                                  <Check className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Signed-in User Badge + Logout */}
              <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
                <UserCircle className="h-3.5 w-3.5 text-indigo-600" />
                <span className="font-semibold text-slate-900">{currentUser.username}</span>
                <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800">
                  {currentUser.role.replace("_", " ")}
                </span>
                <button
                  onClick={handleLogout}
                  className="ml-1 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                  title="Sign out to login page"
                >
                  <LogOut className="h-3 w-3" /> Logout
                </button>
              </div>

              <button
                onClick={loadAll}
                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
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
                  activeTab === item.id ? "bg-black text-white" : "bg-slate-100 text-slate-600"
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
          <div className="fixed bottom-5 right-5 z-50 rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-2xl">
            {toast}
          </div>
        )}

        <main className="flex-1 p-4 md:p-8">
          {error ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
              <div className="font-semibold">Backend Connection Error</div>
              <p className="mt-1 text-rose-700">{error}</p>
              <button
                onClick={loadAll}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry Connection
              </button>
            </div>
          ) : loading && !overview ? (
            <div className="flex h-64 items-center justify-center text-sm text-slate-500">
              Running local scikit-learn models on inventory ledger...
            </div>
          ) : (
            <>
              {/* TAB 1: OVERVIEW */}
              {activeTab === "overview" && overview && (
                <div className="space-y-6">
                  {!onboardingDismissed && (
                    <OnboardingChecklist
                      hasWarehouse={warehouses.length > 0}
                      hasProducts={products.length > 0}
                      hasPrintedLabels={hasPrintedLabels}
                      hasOrders={purchaseOrders.length > 0}
                      onAddWarehouse={() => setShowAddWarehouse(true)}
                      onImportProducts={() =>
                        setImportExportModal({ open: true, mode: "import", entity: "products" })
                      }
                      onPrintLabels={() => {
                        setHasPrintedLabels(true);
                        window.localStorage.setItem("enivac_labels_printed", "1");
                        setLabelModal({ open: true });
                      }}
                      onCreateOrder={() => setShowManualPO(true)}
                      onDismiss={() => {
                        setOnboardingDismissed(true);
                        window.localStorage.setItem("enivac_onboarding_dismissed", "1");
                      }}
                    />
                  )}
                  {/* 6 Rich Executive KPI Cards */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    <KpiCard
                      label="Inventory Cost Value"
                      value={`${curSym}${overview.kpis.total_inventory_value.toLocaleString()}`}
                      sub={`${overview.kpis.total_units.toLocaleString()} units across ${overview.kpis.total_skus} active SKUs`}
                      accent="cyan"
                      icon={<DollarSign className="h-4 w-4 text-cyan-600" />}
                    />
                    <KpiCard
                      label="Est. Retail Value & Gross Margin"
                      value={`${curSym}${overview.kpis.total_retail_value.toLocaleString()}`}
                      sub={`Potential Margin: ${curSym}${overview.kpis.potential_gross_margin.toLocaleString()} (${overview.kpis.avg_margin_pct}%)`}
                      accent="emerald"
                      icon={<BarChart3 className="h-4 w-4 text-emerald-600" />}
                    />
                    <KpiCard
                      label="14-Day ML Demand Forecast"
                      value={`${Math.round(overview.kpis.predicted_14d_units).toLocaleString()} units`}
                      sub={`30-Day Projection: ${Math.round(overview.kpis.predicted_30d_units).toLocaleString()} units (Ridge ML)`}
                      accent="indigo"
                      icon={<TrendingUp className="h-4 w-4 text-indigo-600" />}
                    />
                    <KpiCard
                      label="Stockout Risk Monitor"
                      value={`${overview.kpis.critical_stockout_risks} Critical`}
                      sub={`${overview.kpis.warning_stockout_risks} warning SKUs • ${overview.stock_health.healthy} healthy`}
                      accent="rose"
                      icon={<AlertTriangle className="h-4 w-4 text-rose-600" />}
                    />
                    <KpiCard
                      label="Anomaly & Shrinkage Shield"
                      value={`${overview.kpis.anomalies_detected} Flagged`}
                      sub={`${overview.kpis.high_severity_anomalies} high-severity (Local IsolationForest)`}
                      accent="amber"
                      icon={<ShieldAlert className="h-4 w-4 text-amber-600" />}
                    />
                    <KpiCard
                      label="Operations Pulse"
                      value={`${overview.kpis.warehouses_count} Warehouses`}
                      sub={`${overview.kpis.open_purchase_orders} open POs • ${overview.kpis.suppliers_count} suppliers • ${overview.kpis.recent_movements_7d} moves (7d)`}
                      accent="violet"
                      icon={<Activity className="h-4 w-4 text-violet-600" />}
                    />
                  </div>

                  {/* Main Analytics Row: Demand Forecast (8 cols) + Category & Health (4 cols) */}
                  <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm xl:col-span-8">
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-base font-bold tracking-tight text-slate-950">Aggregate Demand Forecast (All SKUs)</h2>
                          <p className="text-xs font-medium text-slate-600">
                            {overview.aggregate_forecast.model_name} • MAE: {overview.aggregate_forecast.summary.model_mae} units/day
                          </p>
                        </div>
                        <TrendBadge trend={overview.aggregate_forecast.summary.trend_direction} />
                      </div>
                      <ForecastChart data={overview.aggregate_forecast} height={310} />
                    </div>

                    <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm xl:col-span-4">
                      <div>
                        <div className="mb-3 flex items-center justify-between">
                          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-950">
                            <PieChartIcon className="h-4 w-4 text-indigo-600" />
                            Inventory Value by Category
                          </h2>
                          <span className="text-[11px] font-semibold text-slate-600">Cost Basis</span>
                        </div>
                        <CategoryValueChart data={overview.category_breakdown} />
                      </div>

                      {/* Stock Health Breakdown Bar */}
                      <div className="mt-5 border-t border-slate-100 pt-4">
                        <div className="mb-2 flex items-center justify-between text-xs">
                          <span className="font-bold text-slate-900">Catalog Stock Health</span>
                          <span className="text-[11px] font-semibold text-slate-700">{overview.kpis.total_skus} SKUs</span>
                        </div>
                        {overview.kpis.total_skus > 0 ? (
                          <>
                            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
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
                              <span className="font-medium text-emerald-600">Healthy: {overview.stock_health.healthy}</span>
                              <span className="font-medium text-amber-600">Warning: {overview.stock_health.warning}</span>
                              <span className="font-medium text-rose-600">Critical: {overview.stock_health.critical}</span>
                            </div>
                          </>
                        ) : (
                          <div className="text-[11px] font-medium text-slate-600">No SKUs tracked yet.</div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* 3-Column Operational Insights Row */}
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                    {/* Warehouse Utilization Live Widget */}
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                      <div className="mb-4 flex items-center justify-between">
                        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                          <WarehouseIcon className="h-4 w-4 text-cyan-600" />
                          Warehouse Utilization
                        </h3>
                        <button
                          onClick={() => setActiveTab("operations")}
                          className="text-xs font-medium text-indigo-600 hover:text-indigo-500"
                        >
                          Manage →
                        </button>
                      </div>
                      {overview.warehouse_summary.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs font-medium text-slate-600">
                          No warehouses added yet.
                        </div>
                      ) : (
                        <div className="space-y-3.5">
                          {overview.warehouse_summary.map((wh) => (
                            <div key={wh.id} className="rounded-xl border border-slate-200/80 bg-slate-50 p-3">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold text-slate-900">{wh.name}</span>
                                <span className="font-mono text-[11px] font-semibold text-cyan-700">
                                  ${wh.total_value.toLocaleString()}
                                </span>
                              </div>
                              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                                <div
                                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-500"
                                  style={{ width: `${Math.min(100, wh.utilization_pct)}%` }}
                                />
                              </div>
                              <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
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
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                      <div className="mb-4 flex items-center justify-between">
                        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                          <AlertTriangle className="h-4 w-4 text-rose-600" />
                          AI Smart Reorder Alerts
                        </h3>
                        <button
                          onClick={() => setActiveTab("forecast")}
                          className="text-xs font-medium text-indigo-600 hover:text-indigo-500"
                        >
                          View all →
                        </button>
                      </div>
                      {overview.urgent_reorders.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs font-medium text-slate-600">
                          All tracked SKUs are healthy or awaiting demand history.
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {overview.urgent_reorders.map((rec) => (
                            <div
                              key={rec.product_id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50 p-3"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="truncate text-xs font-bold text-slate-900">{rec.product_name}</span>
                                  <RiskBadge risk={rec.risk_level} />
                                </div>
                                <div className="mt-1 text-[11px] text-slate-500">
                                  Stock: <strong className="text-slate-800">{rec.current_stock}</strong> • Out in{" "}
                                  <strong className="text-rose-600">{rec.days_until_stockout}d</strong>
                                </div>
                              </div>
                              <button
                                onClick={() => handleAutoPO(rec.product_id, rec.product_name)}
                                className="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-indigo-500"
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
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                      <div className="mb-4 flex items-center justify-between">
                        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                          <ShieldAlert className="h-4 w-4 text-amber-600" />
                          IsolationForest Anomalies
                        </h3>
                        <button
                          onClick={() => setActiveTab("intelligence")}
                          className="text-xs font-medium text-indigo-600 hover:text-indigo-500"
                        >
                          Inspect all →
                        </button>
                      </div>
                      {overview.recent_anomalies.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs font-medium text-slate-600">
                          No anomalies detected yet. IsolationForest activates automatically after 10+ movements.
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {overview.recent_anomalies.map((a) => (
                            <div
                              key={a.movement_id}
                              className="rounded-xl border border-slate-200/80 bg-slate-50 p-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-xs font-semibold text-slate-900">
                                  {a.product_name}
                                </span>
                                <span
                                  className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-bold ${
                                    a.severity === "HIGH"
                                      ? "bg-rose-50 text-rose-700"
                                      : "bg-amber-50 text-amber-700"
                                  }`}
                                >
                                  {a.severity} • {a.anomaly_score}
                                </span>
                              </div>
                              <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{a.explanation}</p>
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
                        className="w-64 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none"
                      />
                      <select
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
                      >
                        {categories.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={showArchived}
                          onChange={(e) => setShowArchived(e.target.checked)}
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        Show Archived
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-slate-500">Showing {filteredProducts.length} SKUs</span>
                      <button
                        onClick={() => setLabelModal({ open: true })}
                        className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Tag className="h-3.5 w-3.5 text-violet-600" />
                        Print Labels
                      </button>
                      <button
                        onClick={() =>
                          handleExportCsv(
                            `/api/export/inventory${showArchived ? "?include_archived=true" : ""}`,
                            "enivac_inventory.csv",
                            "Inventory CSV"
                          )
                        }
                        className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5 text-emerald-600" />
                        Export CSV
                      </button>
                      <button
                        onClick={() => setShowMoveModal(true)}
                        className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <ArrowRightLeft className="h-3.5 w-3.5 text-cyan-600" />
                        Record Movement
                      </button>
                      <button
                        onClick={() => setShowAddProduct(true)}
                        className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-cyan-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:from-indigo-500 hover:to-cyan-500"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Product
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-700">
                        <tr>
                          <th className="px-4 py-3">SKU / Product</th>
                          <th className="px-4 py-3">Category</th>
                          <th className="px-4 py-3">Warehouse Breakdown</th>
                          <th className="px-4 py-3 text-right">Total Stock</th>
                          <th className="px-4 py-3 text-right">Cost / Price</th>
                          <th className="px-4 py-3 text-right">Value</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredProducts.map((p) => (
                          <tr
                            key={p.id}
                            className={`hover:bg-slate-50/80 ${p.is_archived ? "bg-slate-50/60 opacity-65" : ""}`}
                          >
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                                {p.name}
                                {p.is_archived && (
                                  <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-600">
                                    Archived
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {p.sku} • {p.supplier_name || "No supplier"}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-slate-600">{p.category}</td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap gap-1.5">
                                {p.warehouse_stocks.map((ws) => (
                                  <span
                                    key={ws.warehouse_id}
                                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600"
                                  >
                                    {ws.warehouse_code}: <strong className="text-slate-900">{ws.quantity_on_hand}</strong>{" "}
                                    <span className="text-[10px] text-slate-400">({ws.bin_location})</span>
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-slate-900">{p.total_stock}</td>
                            <td className="px-4 py-3 text-right text-slate-600">
                              ${p.unit_cost.toFixed(2)} / ${p.selling_price.toFixed(2)}
                            </td>
                            <td className="px-4 py-3 text-right font-medium text-cyan-700">
                              ${p.inventory_value.toLocaleString()}
                            </td>
                            <td className="px-4 py-3">
                              <RiskBadge risk={p.status} />
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center justify-end gap-1">
                                <button
                                  onClick={() =>
                                    setEditingProduct({
                                      id: p.id,
                                      sku: p.sku,
                                      name: p.name,
                                      category: p.category,
                                      unit_cost: String(p.unit_cost),
                                      selling_price: String(p.selling_price),
                                      reorder_point: String(p.reorder_point),
                                      safety_stock: String(p.safety_stock),
                                      supplier_id: p.supplier_id ? String(p.supplier_id) : "",
                                      bin_location: p.warehouse_stocks[0]?.bin_location || "A-01",
                                      warehouse_id: p.warehouse_stocks[0]
                                        ? String(p.warehouse_stocks[0].warehouse_id)
                                        : warehouses[0]
                                        ? String(warehouses[0].id)
                                        : "",
                                    })
                                  }
                                  className="rounded-md p-1.5 text-slate-500 hover:bg-indigo-50 hover:text-indigo-700"
                                  title="Edit Product"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  onClick={() => setLabelModal({ open: true, selectedIds: [p.id] })}
                                  className="rounded-md p-1.5 text-slate-500 hover:bg-violet-50 hover:text-violet-700"
                                  title="Print SKU / Bin Label"
                                >
                                  <Tag className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  onClick={() => handleArchiveToggleProduct(p)}
                                  className="rounded-md p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                                  title={p.is_archived ? "Restore Product" : "Archive Product"}
                                >
                                  {p.is_archived ? (
                                    <ArchiveRestore className="h-3.5 w-3.5 text-emerald-600" />
                                  ) : (
                                    <Archive className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Recent Movements */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-900">Recent Stock Movements Ledger</h3>
                      <button
                        onClick={() => handleExportCsv("/api/export/ledger", "enivac_ledger.csv", "Ledger CSV")}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-3 w-3 text-emerald-600" /> Export Ledger CSV
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-700">
                          <tr>
                            <th className="py-2 pr-4">Date</th>
                            <th className="py-2 pr-4">Product</th>
                            <th className="py-2 pr-4">Warehouse</th>
                            <th className="py-2 pr-4">Type</th>
                            <th className="py-2 pr-4 text-right">Qty</th>
                            <th className="py-2">Ref / Notes</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {movements.slice(0, 20).map((m) => (
                            <tr key={m.id}>
                              <td className="py-2.5 pr-4 text-slate-500">{m.created_at.slice(0, 16).replace("T", " ")}</td>
                              <td className="py-2.5 pr-4 font-medium text-slate-900">
                                {m.product_name} <span className="text-slate-400">({m.product_sku})</span>
                              </td>
                              <td className="py-2.5 pr-4 text-slate-600">{m.warehouse_name}</td>
                              <td className="py-2.5 pr-4">
                                <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                                  {m.movement_type}
                                </span>
                              </td>
                              <td
                                className={`py-2.5 pr-4 text-right font-bold ${
                                  m.quantity >= 0 ? "text-emerald-600" : "text-rose-600"
                                }`}
                              >
                                {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                              </td>
                              <td className="py-2.5 text-slate-500">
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

              {/* TAB: SALES ORDERS & CUSTOMERS */}
              {activeTab === "sales" && (
                <SalesOrdersPanel
                  products={products}
                  warehouses={warehouses}
                  settings={bizSettings}
                  onDataChanged={async (msg) => {
                    showToast(msg);
                    await loadAll();
                  }}
                />
              )}

              {/* TAB: RETURNS (RMA) & PRODUCT BUNDLES / KITS */}
              {activeTab === "returns" && (
                <ReturnsBundlesPanel
                  products={products}
                  warehouses={warehouses}
                  settings={bizSettings}
                  onDataChanged={async (msg) => {
                    showToast(msg);
                    await loadAll();
                  }}
                />
              )}

              {/* TAB: FEFO BATCHES & CYCLE COUNT AUDIT */}
              {activeTab === "audit" && (
                <BatchesAuditPanel
                  products={products}
                  warehouses={warehouses}
                  onDataChanged={async (msg) => {
                    showToast(msg);
                    await loadAll();
                  }}
                />
              )}

              {/* TAB: MONEY & BUSINESS INSIGHTS */}
              {activeTab === "insights" && (
                <BusinessInsightsPanel
                  settings={bizSettings}
                  onNotify={(msg) => showToast(msg)}
                />
              )}

              {/* TAB 3: AI FORECASTING & REORDER STUDIO */}
              {activeTab === "forecast" && (
                <div className="space-y-6">
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-semibold text-slate-900">Local Product Demand Forecasting Studio</h2>
                        <p className="text-xs text-slate-500">
                          Trained live on your SQLite/Postgres ledger with scikit-learn Ridge Seasonal Regression
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={selectedProductId ?? ""}
                          onChange={(e) => setSelectedProductId(Number(e.target.value))}
                          className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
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
                          className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                        >
                          <option value={14}>Next 14 Days</option>
                          <option value={30}>Next 30 Days</option>
                          <option value={60}>Next 60 Days</option>
                        </select>
                      </div>
                    </div>

                    {forecastLoading || !productForecast ? (
                      <div className="flex h-64 items-center justify-center text-xs text-slate-500">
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
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Smart Reorder & Stockout Predictor (All SKUs)
                      </h3>
                      <button
                        onClick={() => handleExportCsv("/api/export/reorders", "enivac_reorders.csv", "Reorder Report CSV")}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-3 w-3 text-emerald-600" /> Export Reorder CSV
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-700">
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
                        <tbody className="divide-y divide-slate-100">
                          {reorders.map((r) => (
                            <tr key={r.product_id} className="hover:bg-slate-50/80">
                              <td className="py-2.5 pr-4">
                                <button
                                  onClick={() => setSelectedProductId(r.product_id)}
                                  className="text-left font-semibold text-slate-900 hover:text-indigo-600"
                                >
                                  {r.product_name}
                                </button>
                                <div className="text-[11px] text-slate-500">
                                  {r.sku} • {r.supplier_name} ({r.lead_time_days}d lead)
                                </div>
                              </td>
                              <td className="py-2.5 pr-4 text-right font-semibold text-slate-900">{r.current_stock}</td>
                              <td className="py-2.5 pr-4 text-right text-slate-600">{r.avg_daily_demand}</td>
                              <td className="py-2.5 pr-4 text-right font-medium text-indigo-700">{r.predicted_30d_demand}</td>
                              <td className="py-2.5 pr-4 text-right font-bold text-amber-600">
                                {r.days_until_stockout > 365 ? "365+" : `${r.days_until_stockout}d`}
                              </td>
                              <td className="py-2.5 pr-4 text-right text-slate-500">{r.dynamic_safety_stock}</td>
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
                                  <span className="text-[11px] text-slate-400">Stock OK</span>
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
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="mb-4">
                      <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                        <ShieldAlert className="h-4 w-4 text-amber-600" />
                        Anomaly & Shrinkage Monitor (Local IsolationForest)
                      </h2>
                      <p className="text-xs text-slate-500">
                        Automatically flags unusual outbound spikes, after-hours adjustments, and potential inventory shrinkage
                      </p>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-700">
                          <tr>
                            <th className="py-2.5 pr-4">Severity</th>
                            <th className="py-2.5 pr-4">Product & Warehouse</th>
                            <th className="py-2.5 pr-4">Movement</th>
                            <th className="py-2.5 pr-4">ML Explanation</th>
                            <th className="py-2.5 pr-4 text-right">Score</th>
                            <th className="py-2.5 text-right">Impact</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {anomalies.map((a) => (
                            <tr key={a.movement_id} className="hover:bg-slate-50/80">
                              <td className="py-3 pr-4">
                                <span
                                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                    a.severity === "HIGH"
                                      ? "bg-rose-50 text-rose-700"
                                      : "bg-amber-50 text-amber-700"
                                  }`}
                                >
                                  {a.severity}
                                </span>
                              </td>
                              <td className="py-3 pr-4">
                                <div className="font-semibold text-slate-900">{a.product_name}</div>
                                <div className="text-[11px] text-slate-500">
                                  {a.sku} • {a.warehouse_name} • {a.created_at.slice(0, 10)}
                                </div>
                              </td>
                              <td className="py-3 pr-4">
                                <span className="font-mono font-semibold text-rose-600">
                                  {a.movement_type} ({a.quantity})
                                </span>
                              </td>
                              <td className="max-w-md py-3 pr-4 text-slate-600">{a.explanation}</td>
                              <td className="py-3 pr-4 text-right font-mono font-medium text-amber-700">{a.anomaly_score}/100</td>
                              <td className="py-3 text-right font-semibold text-slate-900">
                                ${a.impact_value.toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* ABC / XYZ Matrix */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                          <Layers className="h-4 w-4 text-cyan-600" />
                          ABC / XYZ Inventory Classification
                        </h2>
                        <p className="text-xs text-slate-500">
                          ABC = 90-day Pareto revenue tier (A: top 70%, B: next 20%, C: bottom 10%) • XYZ = demand predictability
                        </p>
                      </div>
                      <button
                        onClick={() => handleExportCsv("/api/export/abc-xyz", "enivac_abc_xyz.csv", "ABC/XYZ Report CSV")}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-3 w-3 text-emerald-600" /> Export ABC/XYZ CSV
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-700">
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
                        <tbody className="divide-y divide-slate-100">
                          {abcXyz.map((row) => (
                            <tr key={row.product_id} className="hover:bg-slate-50/80">
                              <td className="py-2.5 pr-4">
                                <span
                                  className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-bold ${
                                    row.abc === "A"
                                      ? "bg-emerald-50 text-emerald-700"
                                      : row.abc === "B"
                                      ? "bg-cyan-50 text-cyan-700"
                                      : "bg-slate-100 text-slate-700"
                                  }`}
                                >
                                  {row.segment}
                                </span>
                              </td>
                              <td className="py-2.5 pr-4 font-semibold text-slate-900">
                                {row.product_name} <span className="font-normal text-slate-400">({row.sku})</span>
                              </td>
                              <td className="py-2.5 pr-4 text-right text-slate-600">{row.units_sold_90d}</td>
                              <td className="py-2.5 pr-4 text-right font-semibold text-emerald-700">
                                ${row.revenue_90d.toLocaleString()}
                              </td>
                              <td className="py-2.5 pr-4 text-right text-slate-600">{row.revenue_share_pct}%</td>
                              <td className="py-2.5 pr-4 text-right text-slate-500">{row.cv ?? "—"}</td>
                              <td className="py-2.5 text-slate-500">{row.strategy}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 5: SMARTER OFFLINE AI (REBALANCING, WHAT-IF, DEAD STOCK, SUPPLIER SCORECARD) */}
              {activeTab === "strategy" && (
                <SmarterAIStudio
                  onActionComplete={async (msg) => {
                    showToast(msg);
                    await loadAll();
                  }}
                />
              )}

              {/* TAB: INTEGRATIONS (SHOPIFY/WOOCOMMERCE) & BACKUPS */}
              {activeTab === "integrations" && (
                <IntegrationsBackupPanel
                  warehouses={warehouses}
                  onDataChanged={async (msg) => {
                    showToast(msg);
                    await loadAll();
                  }}
                />
              )}

              {/* TAB: GOVERNANCE, RBAC, AUDIT TRAIL & ALERT SETTINGS */}
              {activeTab === "governance" && (
                <GovernancePanel
                  currentUser={currentUser}
                  onNotify={async (msg) => {
                    showToast(msg);
                    await loadAll();
                  }}
                />
              )}

              {/* TAB 6: WAREHOUSES & PURCHASE ORDERS */}
              {activeTab === "operations" && (
                <div className="space-y-6">
                  {/* Warehouses */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <h2 className="text-sm font-semibold text-slate-900">Warehouses</h2>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600">
                        <input
                          type="checkbox"
                          checked={showArchived}
                          onChange={(e) => setShowArchived(e.target.checked)}
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        Show Archived
                      </label>
                    </div>
                    <button
                      onClick={() => setShowAddWarehouse(true)}
                      className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Warehouse
                    </button>
                  </div>
                  {warehouses.length === 0 ? (
                    <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500 shadow-sm">
                      No warehouses yet. Click &ldquo;Add Warehouse&rdquo; to create your first location.
                    </div>
                  ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    {warehouses.map((wh) => (
                      <div
                        key={wh.id}
                        className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-sm ${
                          wh.is_archived ? "opacity-65" : ""
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="rounded bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-700">
                              {wh.code}
                            </span>
                            {wh.is_archived && (
                              <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-600">
                                Archived
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() =>
                                setEditingWarehouse({
                                  id: wh.id,
                                  name: wh.name,
                                  code: wh.code,
                                  location: wh.location,
                                  capacity: String(wh.capacity),
                                })
                              }
                              className="rounded p-1 text-slate-400 hover:bg-indigo-50 hover:text-indigo-700"
                              title="Edit Warehouse"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => handleArchiveToggleWarehouse(wh)}
                              className="rounded p-1 text-slate-400 hover:bg-amber-50 hover:text-amber-700"
                              title={wh.is_archived ? "Restore Warehouse" : "Archive Warehouse"}
                            >
                              {wh.is_archived ? (
                                <ArchiveRestore className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Archive className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                        <h3 className="mt-2 text-base font-semibold text-slate-900">{wh.name}</h3>
                        <div className="text-[11px] text-slate-500">{wh.location}</div>
                        <div className="mt-3 flex items-baseline justify-between text-xs">
                          <span className="text-slate-500">
                            {wh.total_units.toLocaleString()} / {wh.capacity.toLocaleString()} units
                          </span>
                          <span className="font-bold text-cyan-700">${wh.total_value.toLocaleString()}</span>
                        </div>
                        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-500"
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
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">Purchase Orders</h3>
                      <button
                        onClick={() => setShowManualPO(true)}
                        className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                      >
                        <Plus className="h-3.5 w-3.5" /> New Manual PO
                      </button>
                    </div>
                    {purchaseOrders.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                        No purchase orders yet. Create a Manual Multi-SKU PO or generate an AI Auto-PO from the Forecast tab.
                      </div>
                    ) : (
                    <div className="space-y-3">
                      {purchaseOrders.map((po) => (
                        <div
                          key={po.id}
                          className="rounded-xl border border-slate-200 bg-slate-50 p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-sm font-bold text-slate-900">{po.po_number}</span>
                                <span
                                  className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                                    po.status === "RECEIVED"
                                      ? "bg-emerald-50 text-emerald-700"
                                      : po.status === "ORDERED"
                                      ? "bg-cyan-50 text-cyan-700"
                                      : po.status === "CANCELLED"
                                      ? "bg-slate-200 text-slate-600"
                                      : "bg-amber-50 text-amber-700"
                                  }`}
                                >
                                  {po.status}
                                </span>
                                {po.expected_date && (
                                  <span className="text-[11px] text-slate-500">
                                    ETA: <strong className="text-slate-700">{po.expected_date.slice(0, 10)}</strong>
                                  </span>
                                )}
                              </div>
                              <div className="mt-1 text-xs text-slate-500">
                                {po.supplier_name} → {po.warehouse_name} • Total:{" "}
                                <strong className="text-slate-900">${po.total_cost.toLocaleString()}</strong>
                              </div>
                              {po.notes && <div className="mt-1 text-[11px] text-slate-500">{po.notes}</div>}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                onClick={() => printPurchaseOrder(po, bizSettings)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                title="Print or Save PO as PDF"
                              >
                                <Printer className="h-3.5 w-3.5" /> PDF
                              </button>
                              <button
                                onClick={() =>
                                  handleExportCsv(
                                    `/api/export/purchase-order/${po.id}`,
                                    `${po.po_number}.csv`,
                                    `${po.po_number} CSV`
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                title="Export PO as CSV"
                              >
                                <FileDown className="h-3.5 w-3.5" /> CSV
                              </button>
                              {po.status === "DRAFT" && (
                                <button
                                  onClick={() => handlePOStatus(po.id, "ORDERED")}
                                  className="rounded-lg border border-cyan-300 bg-cyan-50 px-3 py-1.5 text-xs font-medium text-cyan-700 hover:bg-cyan-100"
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
                              {(po.status === "DRAFT" || po.status === "CANCELLED") && (
                                <button
                                  onClick={() => handleDeletePO(po)}
                                  className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100"
                                  title="Delete PO"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-200 pt-2.5 text-[11px] text-slate-600">
                            {po.items.map((it) => (
                              <span key={it.id} className="rounded border border-slate-200 bg-white px-2 py-1">
                                {it.product_name} ({it.product_sku}): <strong className="text-slate-900">{it.quantity}</strong> × $
                                {it.unit_cost.toFixed(2)}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                    )}
                  </div>

                  {/* Suppliers */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">Suppliers Directory</h3>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() =>
                            setImportExportModal({ open: true, mode: "import", entity: "suppliers" })
                          }
                          className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Upload className="h-3.5 w-3.5 text-indigo-600" /> Import CSV/Excel
                        </button>
                        <button
                          onClick={() => setShowAddSupplier(true)}
                          className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Plus className="h-3.5 w-3.5" /> Add Supplier
                        </button>
                      </div>
                    </div>
                    {suppliers.length === 0 ? (
                      <div className="text-xs text-slate-500">No suppliers added yet.</div>
                    ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {suppliers.map((s) => (
                        <div
                          key={s.id}
                          className={`rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs ${
                            s.is_archived ? "opacity-65" : ""
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                                {s.name}
                                {s.is_archived && (
                                  <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-600">
                                    Archived
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 text-slate-500">{s.email || "No email"}</div>
                              {s.phone && <div className="text-[11px] text-slate-500">{s.phone}</div>}
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() =>
                                  setEditingSupplier({
                                    id: s.id,
                                    name: s.name,
                                    email: s.email || "",
                                    phone: s.phone || "",
                                    lead_time_days: String(s.lead_time_days),
                                    reliability_score: String(s.reliability_score),
                                  })
                                }
                                className="rounded p-1 text-slate-400 hover:bg-indigo-50 hover:text-indigo-700"
                                title="Edit Supplier"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() => handleArchiveToggleSupplier(s)}
                                className="rounded p-1 text-slate-400 hover:bg-amber-50 hover:text-amber-700"
                                title={s.is_archived ? "Restore Supplier" : "Archive Supplier"}
                              >
                                {s.is_archived ? (
                                  <ArchiveRestore className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Archive className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                          <div className="mt-2 flex items-center justify-between text-[11px]">
                            <span className="text-slate-500">Lead Time: {s.lead_time_days} days</span>
                            <span className="font-medium text-emerald-600">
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
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-700 hover:bg-slate-50"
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
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-700 hover:bg-slate-50"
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
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-700 hover:bg-slate-50"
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
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-700 hover:bg-slate-50"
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

      {/* Modal: Edit Product */}
      {editingProduct && (
        <Modal title={`Edit Product — ${editingProduct.sku}`} onClose={() => setEditingProduct(null)}>
          <form onSubmit={handleSaveEditProduct} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <Field label="SKU">
                <input
                  required
                  value={editingProduct.sku}
                  onChange={(e) => setEditingProduct({ ...editingProduct, sku: e.target.value })}
                  className="input-cls"
                />
              </Field>
              <Field label="Category">
                <input
                  required
                  value={editingProduct.category}
                  onChange={(e) => setEditingProduct({ ...editingProduct, category: e.target.value })}
                  className="input-cls"
                />
              </Field>
            </div>
            <Field label="Product Name">
              <input
                required
                value={editingProduct.name}
                onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                className="input-cls"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Unit Cost ($)">
                <input
                  type="number"
                  step="0.01"
                  required
                  value={editingProduct.unit_cost}
                  onChange={(e) => setEditingProduct({ ...editingProduct, unit_cost: e.target.value })}
                  className="input-cls"
                />
              </Field>
              <Field label="Selling Price ($)">
                <input
                  type="number"
                  step="0.01"
                  required
                  value={editingProduct.selling_price}
                  onChange={(e) => setEditingProduct({ ...editingProduct, selling_price: e.target.value })}
                  className="input-cls"
                />
              </Field>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Reorder Point">
                <input
                  type="number"
                  required
                  value={editingProduct.reorder_point}
                  onChange={(e) => setEditingProduct({ ...editingProduct, reorder_point: e.target.value })}
                  className="input-cls"
                />
              </Field>
              <Field label="Safety Stock">
                <input
                  type="number"
                  required
                  value={editingProduct.safety_stock}
                  onChange={(e) => setEditingProduct({ ...editingProduct, safety_stock: e.target.value })}
                  className="input-cls"
                />
              </Field>
              <Field label="Bin Location">
                <input
                  value={editingProduct.bin_location}
                  onChange={(e) => setEditingProduct({ ...editingProduct, bin_location: e.target.value })}
                  placeholder="A-01"
                  className="input-cls"
                />
              </Field>
            </div>
            <Field label="Supplier">
              <select
                value={editingProduct.supplier_id}
                onChange={(e) => setEditingProduct({ ...editingProduct, supplier_id: e.target.value })}
                className="input-cls"
              >
                <option value="">Unassigned</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-1.5 font-medium text-white">
                Save Changes
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Edit Warehouse */}
      {editingWarehouse && (
        <Modal title={`Edit Warehouse — ${editingWarehouse.code}`} onClose={() => setEditingWarehouse(null)}>
          <form onSubmit={handleSaveEditWarehouse} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Warehouse Name">
                <input
                  required
                  value={editingWarehouse.name}
                  onChange={(e) => setEditingWarehouse({ ...editingWarehouse, name: e.target.value })}
                  className="input-cls"
                />
              </Field>
              <Field label="Code">
                <input
                  required
                  value={editingWarehouse.code}
                  onChange={(e) => setEditingWarehouse({ ...editingWarehouse, code: e.target.value })}
                  className="input-cls"
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Location">
                <input
                  required
                  value={editingWarehouse.location}
                  onChange={(e) => setEditingWarehouse({ ...editingWarehouse, location: e.target.value })}
                  className="input-cls"
                />
              </Field>
              <Field label="Capacity (units)">
                <input
                  type="number"
                  min="1"
                  required
                  value={editingWarehouse.capacity}
                  onChange={(e) => setEditingWarehouse({ ...editingWarehouse, capacity: e.target.value })}
                  className="input-cls"
                />
              </Field>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingWarehouse(null)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-1.5 font-medium text-white">
                Save Changes
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Edit Supplier */}
      {editingSupplier && (
        <Modal title={`Edit Supplier — ${editingSupplier.name}`} onClose={() => setEditingSupplier(null)}>
          <form onSubmit={handleSaveEditSupplier} className="space-y-3 text-xs">
            <Field label="Supplier Name">
              <input
                required
                value={editingSupplier.name}
                onChange={(e) => setEditingSupplier({ ...editingSupplier, name: e.target.value })}
                className="input-cls"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Email">
                <input
                  type="email"
                  value={editingSupplier.email}
                  onChange={(e) => setEditingSupplier({ ...editingSupplier, email: e.target.value })}
                  className="input-cls"
                />
              </Field>
              <Field label="Phone">
                <input
                  value={editingSupplier.phone}
                  onChange={(e) => setEditingSupplier({ ...editingSupplier, phone: e.target.value })}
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
                  value={editingSupplier.lead_time_days}
                  onChange={(e) => setEditingSupplier({ ...editingSupplier, lead_time_days: e.target.value })}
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
                  value={editingSupplier.reliability_score}
                  onChange={(e) => setEditingSupplier({ ...editingSupplier, reliability_score: e.target.value })}
                  className="input-cls"
                />
              </Field>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingSupplier(null)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-1.5 font-medium text-white">
                Save Changes
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Manual Multi-SKU Purchase Order Builder */}
      {showManualPO && (
        <ManualPOModal
          products={products}
          suppliers={suppliers}
          warehouses={warehouses}
          onClose={() => setShowManualPO(false)}
          onCreated={async (po) => {
            setShowManualPO(false);
            showToast(`Created ${po.po_number} (${po.items.length} SKUs • $${po.total_cost.toLocaleString()})`);
            await loadAll();
          }}
        />
      )}

      {/* Modal: CSV / Excel Bulk Import & Report Exports */}
      {importExportModal.open && (
        <BulkImportExportModal
          initialMode={importExportModal.mode}
          initialEntity={importExportModal.entity}
          onClose={() => setImportExportModal((s) => ({ ...s, open: false }))}
          onImported={async (msg) => {
            setImportExportModal((s) => ({ ...s, open: false }));
            showToast(msg);
            await loadAll();
          }}
        />
      )}

      {/* Modal: USB & Webcam Barcode / QR Scanner */}
      {showScanner && (
        <ScannerModal
          products={products}
          warehouses={warehouses}
          onClose={() => setShowScanner(false)}
          onMovementLogged={async (msg) => {
            showToast(msg);
            await loadAll();
          }}
        />
      )}

      {/* Modal: Printable SKU & Bin Labels */}
      {labelModal.open && (
        <LabelPrintModal
          products={products}
          initialSelectedIds={labelModal.selectedIds}
          onClose={() => setLabelModal({ open: false })}
        />
      )}

      {/* Command Palette (Ctrl + K) */}
      <CommandPalette
        open={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
        products={products}
        purchaseOrders={purchaseOrders}
        warehouses={warehouses}
        suppliers={suppliers}
        onSelectProduct={(sku) => {
          setSearch(sku);
          setActiveTab("inventory");
        }}
        onJumpTab={(tab) => setActiveTab(tab as TabId)}
        quickActions={[
          { id: "act-scan", label: "Scan Barcode / QR Code", sub: "USB scanner or webcam", group: "Action", run: () => setShowScanner(true) },
          { id: "act-mobile", label: "Open Mobile Warehouse Mode", sub: "Big-button phone floor view", group: "Action", run: () => setMobileMode(true) },
          { id: "act-add-prod", label: "Add New Product", sub: "Create SKU in catalog", group: "Action", run: () => setShowAddProduct(true) },
          { id: "act-move", label: "Record Stock Movement", sub: "IN / OUT / TRANSFER / ADJUST", group: "Action", run: () => setShowMoveModal(true) },
          { id: "act-po", label: "Build Manual Purchase Order", sub: "Multi-SKU supplier order", group: "Action", run: () => setShowManualPO(true) },
          { id: "act-import", label: "Bulk Import CSV / Excel", sub: "Upload products, counts, suppliers", group: "Action", run: () => setImportExportModal({ open: true, mode: "import", entity: "products" }) },
          { id: "act-labels", label: "Print SKU & Bin Labels", sub: "Code 128 + QR thermal/A4", group: "Action", run: () => { setHasPrintedLabels(true); window.localStorage.setItem("enivac_labels_printed", "1"); setLabelModal({ open: true }); } },
          { id: "act-guide", label: "Show Setup Onboarding Checklist", sub: "4-step quick start guide", group: "Action", run: () => { setOnboardingDismissed(false); window.localStorage.removeItem("enivac_onboarding_dismissed"); setActiveTab("overview"); } },
          ...navItems.map<CommandAction>((n) => ({
            id: `nav-${n.id}`,
            label: `Go to ${n.label}`,
            group: "Navigate",
            run: () => setActiveTab(n.id),
          })),
        ]}
      />

      {/* Full-Screen Mobile Warehouse Mode */}
      {mobileMode && (
        <MobileWarehouseMode
          products={products}
          warehouses={warehouses}
          onExit={() => setMobileMode(false)}
          onLogged={async (msg) => {
            showToast(msg);
            await loadAll();
          }}
        />
      )}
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
    cyan: "border-slate-200 hover:border-cyan-300 from-cyan-50/70",
    emerald: "border-slate-200 hover:border-emerald-300 from-emerald-50/70",
    rose: "border-slate-200 hover:border-rose-300 from-rose-50/70",
    indigo: "border-slate-200 hover:border-indigo-300 from-indigo-50/70",
    amber: "border-slate-200 hover:border-amber-300 from-amber-50/70",
    violet: "border-slate-200 hover:border-violet-300 from-violet-50/70",
  }[accent];
  const valColor = {
    cyan: "text-cyan-800",
    emerald: "text-emerald-800",
    rose: "text-rose-700",
    indigo: "text-indigo-800",
    amber: "text-amber-800",
    violet: "text-violet-800",
  }[accent];

  return (
    <div
      className={`rounded-2xl border bg-gradient-to-br ${styles} via-white to-white p-5 shadow-sm transition`}
    >
      <div className="flex items-center justify-between">
        <div className="text-xs font-semibold text-slate-700">{label}</div>
        <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white shadow-sm">
          {icon}
        </div>
      </div>
      <div className={`mt-2.5 text-2xl font-extrabold tracking-tight tabular-nums ${valColor}`}>{value}</div>
      <div className="mt-1.5 text-xs font-medium text-slate-600">{sub}</div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="text-[11px] font-semibold text-slate-700">{label}</div>
      <div className="mt-1 text-sm font-extrabold tabular-nums text-slate-950">{value}</div>
    </div>
  );
}

function RiskBadge({ risk }: { risk: string }) {
  const cls =
    risk === "CRITICAL"
      ? "bg-rose-50 text-rose-800 border-rose-300"
      : risk === "WARNING"
      ? "bg-amber-50 text-amber-800 border-amber-300"
      : "bg-emerald-50 text-emerald-800 border-emerald-300";
  return <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${cls}`}>{risk}</span>;
}

function TrendBadge({ trend }: { trend: "UP" | "DOWN" | "STABLE" }) {
  if (trend === "UP") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
        <ArrowUpRight className="h-3.5 w-3.5" /> Growing Demand
      </span>
    );
  }
  if (trend === "DOWN") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800">
        <ArrowDownRight className="h-3.5 w-3.5" /> Softening Demand
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800">
      Stable Demand
    </span>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 text-slate-950 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-950">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-600 hover:bg-slate-100 hover:text-slate-950">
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
      <span className="mb-1 block text-xs font-semibold text-slate-800">{label}</span>
      {children}
    </label>
  );
}
