"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Store,
  HardDriveDownload,
  Plus,
  RefreshCw,
  ArrowDownToLine,
  ArrowUpFromLine,
  Trash2,
  X,
  CheckCircle2,
  Database,
  Play,
} from "lucide-react";
import {
  api,
  downloadFile,
  type StoreIntegration,
  type BackupSummary,
  type Warehouse,
} from "@/lib/api";

interface Props {
  warehouses: Warehouse[];
  onDataChanged: (msg: string) => void;
}

export function IntegrationsBackupPanel({ warehouses, onDataChanged }: Props) {
  const activeWarehouses = useMemo(() => warehouses.filter((w) => !w.is_archived), [warehouses]);
  const [stores, setStores] = useState<StoreIntegration[]>([]);
  const [backupSummary, setBackupSummary] = useState<BackupSummary | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [downloadingBackup, setDownloadingBackup] = useState(false);

  const [showAddStore, setShowAddStore] = useState(false);
  const [storeForm, setStoreForm] = useState({
    platform: "SHOPIFY" as "SHOPIFY" | "WOOCOMMERCE",
    store_name: "",
    store_url: "",
    api_key: "",
    api_secret: "",
    default_warehouse_id: "",
  });

  const loadAll = useCallback(async () => {
    try {
      const [st, bk] = await Promise.all([api.getIntegrations(), api.getBackupSummary()]);
      setStores(st);
      setBackupSummary(bk);
    } catch {
      // handled gracefully
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleAddStore = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createIntegration({
        platform: storeForm.platform,
        store_name: storeForm.store_name.trim(),
        store_url: storeForm.store_url.trim(),
        api_key: storeForm.api_key.trim(),
        api_secret: storeForm.api_secret.trim(),
        default_warehouse_id: storeForm.default_warehouse_id ? Number(storeForm.default_warehouse_id) : null,
      });
      setShowAddStore(false);
      onDataChanged(`Connected ${created.platform} store "${created.store_name}"`);
      await loadAll();
    } catch (err) {
      onDataChanged(err instanceof Error ? err.message : "Failed to connect store");
    }
  };

  const handlePull = async (st: StoreIntegration, simulate = false) => {
    setBusyId(`pull-${st.id}-${simulate}`);
    try {
      const res = await api.pullStoreOrders(st.id, simulate);
      onDataChanged(`${st.store_name}: ${res.status}`);
      await loadAll();
    } catch (err) {
      onDataChanged(err instanceof Error ? err.message : "Pull orders failed");
    } finally {
      setBusyId(null);
    }
  };

  const handlePush = async (st: StoreIntegration, simulate = false) => {
    setBusyId(`push-${st.id}`);
    try {
      const res = await api.pushStoreStock(st.id, simulate);
      onDataChanged(`${st.store_name}: ${res.status}`);
      await loadAll();
    } catch (err) {
      onDataChanged(err instanceof Error ? err.message : "Push stock failed");
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadBackup = async () => {
    setDownloadingBackup(true);
    try {
      await downloadFile("/api/backup/export", "enivac_erp_backup.zip");
      onDataChanged("Full JSON + CSV ZIP backup downloaded!");
      await loadAll();
    } catch (err) {
      onDataChanged(err instanceof Error ? err.message : "Backup download failed");
    } finally {
      setDownloadingBackup(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. SHOPIFY / WOOCOMMERCE ORDER & STOCK SYNC */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-950">
              <Store className="h-4 w-4 text-indigo-600" />
              Shopify & WooCommerce Store Sync
            </h2>
            <p className="text-xs text-slate-600">
              Pull online orders straight into Enivac ERP (auto-reserving stock) and push live inventory counts back so you never oversell
            </p>
          </div>
          <button
            onClick={() => {
              setStoreForm({
                platform: "SHOPIFY",
                store_name: "",
                store_url: "",
                api_key: "",
                api_secret: "",
                default_warehouse_id: activeWarehouses[0] ? String(activeWarehouses[0].id) : "",
              });
              setShowAddStore(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-500"
          >
            <Plus className="h-3.5 w-3.5" /> Connect Store
          </button>
        </div>

        {stores.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center text-xs text-slate-600">
            No online stores connected yet. Click <strong>Connect Store</strong> to link Shopify or WooCommerce (you can also test with simulated orders before adding live API keys).
          </div>
        ) : (
          <div className="space-y-3">
            {stores.map((st) => (
              <div
                key={st.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-4 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-extrabold ${
                        st.platform === "SHOPIFY"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-violet-100 text-violet-800"
                      }`}
                    >
                      {st.platform}
                    </span>
                    <span className="text-sm font-bold text-slate-950">{st.store_name}</span>
                    {st.warehouse_code && (
                      <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                        WH: {st.warehouse_code}
                      </span>
                    )}
                    <span className="text-[10px] text-slate-500">
                      {st.has_credentials ? "Live API Key Set" : "Sandbox / Test Mode"}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">{st.store_url}</div>
                  <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-700">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    <span>{st.last_sync_status}</span>
                    {st.last_synced_at && (
                      <span className="text-slate-400">
                        ({st.last_synced_at.slice(0, 16).replace("T", " ")} UTC)
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    onClick={() => handlePull(st, !st.has_credentials)}
                    disabled={busyId !== null}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                  >
                    <ArrowDownToLine className="h-3.5 w-3.5" />
                    {busyId === `pull-${st.id}-${!st.has_credentials}` ? "Pulling..." : "Pull Orders"}
                  </button>
                  <button
                    onClick={() => handlePush(st, !st.has_credentials)}
                    disabled={busyId !== null}
                    className="inline-flex items-center gap-1 rounded-lg border border-cyan-300 bg-cyan-50 px-3 py-1.5 font-semibold text-cyan-800 hover:bg-cyan-100 disabled:opacity-50"
                  >
                    <ArrowUpFromLine className="h-3.5 w-3.5" />
                    {busyId === `push-${st.id}` ? "Pushing..." : "Push Stock"}
                  </button>
                  <button
                    onClick={() => handlePull(st, true)}
                    disabled={busyId !== null}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                    title="Simulate an incoming online order to test stock reservation"
                  >
                    <Play className="h-3 w-3 text-emerald-600" /> Test Order
                  </button>
                  <button
                    onClick={async () => {
                      await api.deleteIntegration(st.id);
                      onDataChanged(`Removed ${st.store_name}`);
                      await loadAll();
                    }}
                    className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100"
                    title="Disconnect store"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 2. SCHEDULED AUTOMATED BACKUPS (1-CLICK FULL ZIP EXPORT) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-950">
              <Database className="h-4 w-4 text-emerald-600" />
              Automated Backups & Full Data Ownership
            </h2>
            <p className="text-xs text-slate-600">
              Download a complete local snapshot (full JSON + per-table Excel-ready CSVs in one `.zip`) anytime — plus automatic weekly backups via GitHub Actions
            </p>
          </div>
          <button
            onClick={handleDownloadBackup}
            disabled={downloadingBackup}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-500 disabled:opacity-50"
          >
            {downloadingBackup ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : (
              <HardDriveDownload className="h-4 w-4" />
            )}
            {downloadingBackup ? "Building ZIP..." : "Download Full Backup (.ZIP)"}
          </button>
        </div>

        {backupSummary && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/50 px-4 py-2.5 text-xs">
              <span className="font-semibold text-emerald-900">
                Total ERP Records Included: <strong>{backupSummary.total_records.toLocaleString()}</strong> across{" "}
                {Object.keys(backupSummary.tables).length} tables
              </span>
              <span className="text-[11px] text-emerald-800">
                Weekly auto-backup scheduled every Sunday 02:00 UTC (90-day retention)
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              {Object.entries(backupSummary.tables).map(([tbl, cnt]) => (
                <div key={tbl} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs">
                  <div className="font-mono text-[10px] font-semibold uppercase text-slate-500">
                    {tbl.replace(/_/g, " ")}
                  </div>
                  <div className="mt-0.5 text-base font-extrabold text-slate-950">{cnt.toLocaleString()}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Modal: Connect Shopify / WooCommerce Store */}
      {showAddStore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-950 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-bold">Connect Online Store</h3>
              <button onClick={() => setShowAddStore(false)} className="rounded-lg p-1 text-slate-600 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAddStore} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Platform</span>
                  <select
                    value={storeForm.platform}
                    onChange={(e) =>
                      setStoreForm({ ...storeForm, platform: e.target.value as "SHOPIFY" | "WOOCOMMERCE" })
                    }
                    className="input-cls"
                  >
                    <option value="SHOPIFY">Shopify</option>
                    <option value="WOOCOMMERCE">WooCommerce</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Fulfillment Warehouse</span>
                  <select
                    value={storeForm.default_warehouse_id}
                    onChange={(e) => setStoreForm({ ...storeForm, default_warehouse_id: e.target.value })}
                    className="input-cls"
                  >
                    {activeWarehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.code} — {w.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-800">Store Name</span>
                <input
                  required
                  value={storeForm.store_name}
                  onChange={(e) => setStoreForm({ ...storeForm, store_name: e.target.value })}
                  placeholder="My Online Shop"
                  className="input-cls"
                />
              </label>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-800">Store URL</span>
                <input
                  required
                  value={storeForm.store_url}
                  onChange={(e) => setStoreForm({ ...storeForm, store_url: e.target.value })}
                  placeholder={
                    storeForm.platform === "SHOPIFY"
                      ? "https://my-shop.myshopify.com"
                      : "https://my-woocommerce-site.com"
                  }
                  className="input-cls"
                />
              </label>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-800">
                  {storeForm.platform === "SHOPIFY"
                    ? "Admin API Access Token (leave blank for test mode)"
                    : "Consumer Key (leave blank for test mode)"}
                </span>
                <input
                  value={storeForm.api_key}
                  onChange={(e) => setStoreForm({ ...storeForm, api_key: e.target.value })}
                  placeholder={storeForm.platform === "SHOPIFY" ? "shpat_..." : "ck_..."}
                  className="input-cls"
                />
              </label>
              {storeForm.platform === "WOOCOMMERCE" && (
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Consumer Secret</span>
                  <input
                    type="password"
                    value={storeForm.api_secret}
                    onChange={(e) => setStoreForm({ ...storeForm, api_secret: e.target.value })}
                    placeholder="cs_..."
                    className="input-cls"
                  />
                </label>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddStore(false)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-700"
                >
                  Cancel
                </button>
                <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-1.5 font-bold text-white">
                  Save Store
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
