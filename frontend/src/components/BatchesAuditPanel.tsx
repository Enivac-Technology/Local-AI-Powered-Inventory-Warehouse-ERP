"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Boxes,
  ClipboardCheck,
  Plus,
  AlertTriangle,
  CheckCircle2,
  X,
  ArrowUpRight,
  Trash2,
} from "lucide-react";
import {
  api,
  type Product,
  type Warehouse,
  type BatchesResponse,
  type InventoryBatchItem,
  type AuditBinRow,
} from "@/lib/api";

interface Props {
  products: Product[];
  warehouses: Warehouse[];
  onDataChanged: (msg: string) => void;
}

export function BatchesAuditPanel({ products, warehouses, onDataChanged }: Props) {
  const activeProducts = useMemo(() => products.filter((p) => !p.is_archived), [products]);
  const activeWarehouses = useMemo(() => warehouses.filter((w) => !w.is_archived), [warehouses]);

  const [subTab, setSubTab] = useState<"batches" | "audit">("batches");

  // --- FEFO Batches state ---
  const [warningDays, setWarningDays] = useState(30);
  const [batchesData, setBatchesData] = useState<BatchesResponse | null>(null);
  const [showAddBatch, setShowAddBatch] = useState(false);
  const [newBatch, setNewBatch] = useState({
    product_id: "",
    warehouse_id: "",
    lot_number: "",
    quantity: "20",
    expiry_date: "",
    notes: "",
  });

  // --- Cycle Counting / Audit state ---
  const [auditWarehouseId, setAuditWarehouseId] = useState<string>(
    activeWarehouses[0] ? String(activeWarehouses[0].id) : ""
  );
  const [auditBins, setAuditBins] = useState<AuditBinRow[]>([]);
  const [countedMap, setCountedMap] = useState<Record<number, string>>({});
  const [auditReason, setAuditReason] = useState("Routine Cycle Count");
  const [auditNotes, setAuditNotes] = useState("");
  const [auditSearch, setAuditSearch] = useState("");
  const [reconciling, setReconciling] = useState(false);

  const loadBatches = useCallback(async () => {
    try {
      const res = await api.getBatches(warningDays);
      setBatchesData(res);
    } catch {
      // handled gracefully
    }
  }, [warningDays]);

  const loadAuditBins = useCallback(async () => {
    if (!auditWarehouseId) return;
    try {
      const res = await api.getAuditBins(Number(auditWarehouseId));
      setAuditBins(res.bins);
      const initial: Record<number, string> = {};
      for (const b of res.bins) initial[b.product_id] = String(b.system_qty);
      setCountedMap(initial);
    } catch {
      // handled gracefully
    }
  }, [auditWarehouseId]);

  useEffect(() => {
    loadBatches();
  }, [loadBatches]);

  useEffect(() => {
    if (!auditWarehouseId && activeWarehouses[0]) {
      setAuditWarehouseId(String(activeWarehouses[0].id));
    }
  }, [activeWarehouses, auditWarehouseId]);

  useEffect(() => {
    if (subTab === "audit") {
      loadAuditBins();
    }
  }, [subTab, loadAuditBins]);

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createBatch({
        product_id: Number(newBatch.product_id),
        warehouse_id: Number(newBatch.warehouse_id),
        lot_number: newBatch.lot_number.trim(),
        quantity: Number(newBatch.quantity),
        expiry_date: newBatch.expiry_date ? `${newBatch.expiry_date}T00:00:00` : null,
        notes: newBatch.notes.trim(),
      });
      setShowAddBatch(false);
      setNewBatch((b) => ({ ...b, lot_number: "", quantity: "20", expiry_date: "", notes: "" }));
      onDataChanged("Inbound batch/lot recorded & stock updated");
      await loadBatches();
    } catch (err) {
      onDataChanged(err instanceof Error ? err.message : "Could not add batch");
    }
  };

  const handleConsumeBatch = async (batch: InventoryBatchItem, mode: "OUT" | "ADJUSTMENT") => {
    const qty = mode === "ADJUSTMENT" ? batch.quantity : Math.min(5, batch.quantity);
    try {
      await api.consumeBatch(batch.id, {
        quantity: qty,
        movement_type: mode,
        notes:
          mode === "ADJUSTMENT"
            ? `Expired/damaged lot write-off (${batch.lot_number})`
            : `FEFO dispatch from lot ${batch.lot_number}`,
      });
      onDataChanged(
        mode === "ADJUSTMENT"
          ? `Wrote off ${qty}u from lot ${batch.lot_number}`
          : `Dispatched ${qty}u FEFO from lot ${batch.lot_number}`
      );
      await loadBatches();
    } catch (err) {
      onDataChanged(err instanceof Error ? err.message : "Failed to update batch");
    }
  };

  const filteredBins = auditBins.filter((b) => {
    const q = auditSearch.toLowerCase();
    return (
      !q ||
      b.bin_location.toLowerCase().includes(q) ||
      b.sku.toLowerCase().includes(q) ||
      b.product_name.toLowerCase().includes(q)
    );
  });

  const varianceRows = auditBins
    .map((b) => {
      const counted = Math.max(0, Math.round(Number(countedMap[b.product_id] ?? b.system_qty) || 0));
      const variance = counted - b.system_qty;
      return { ...b, counted, variance, valueImpact: variance * b.unit_cost };
    })
    .filter((r) => r.variance !== 0);

  const netUnitVar = varianceRows.reduce((a, b) => a + b.variance, 0);
  const netValVar = varianceRows.reduce((a, b) => a + b.valueImpact, 0);

  const handlePostAudit = async () => {
    if (!auditWarehouseId || varianceRows.length === 0) return;
    setReconciling(true);
    try {
      const res = await api.reconcileCycleCount({
        warehouse_id: Number(auditWarehouseId),
        audit_reason: auditReason,
        notes: auditNotes.trim(),
        counts: varianceRows.map((r) => ({
          product_id: r.product_id,
          counted_qty: r.counted,
          bin_location: r.bin_location,
        })),
      });
      setAuditNotes("");
      onDataChanged(
        `Posted ${res.variances_found} audit adjustment(s) (${res.reference}) • Net variance: ${
          res.net_unit_variance > 0 ? `+${res.net_unit_variance}` : res.net_unit_variance
        }u ($${res.net_value_impact.toLocaleString()})`
      );
      await loadAuditBins();
    } catch (err) {
      onDataChanged(err instanceof Error ? err.message : "Failed to post audit adjustments");
    } finally {
      setReconciling(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation Switcher */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setSubTab("batches")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
            subTab === "batches"
              ? "bg-slate-950 text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <Boxes className="h-4 w-4" /> Batch / Lot & FEFO Expiry
          {batchesData && batchesData.summary.expired_batches + batchesData.summary.expiring_soon_batches > 0 && (
            <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] text-white">
              {batchesData.summary.expired_batches + batchesData.summary.expiring_soon_batches}
            </span>
          )}
        </button>
        <button
          onClick={() => setSubTab("audit")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
            subTab === "audit"
              ? "bg-slate-950 text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <ClipboardCheck className="h-4 w-4" /> Cycle Counting & Physical Audit Mode
        </button>
      </div>

      {/* SECTION 1: BATCH / LOT & FEFO EXPIRY TRACKING */}
      {subTab === "batches" && (
        <div className="space-y-5">
          {batchesData && (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-xs font-semibold text-slate-600">Active Lots (FEFO)</div>
                <div className="mt-1 text-2xl font-extrabold text-slate-950">{batchesData.summary.active_batches}</div>
              </div>
              <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4 shadow-sm">
                <div className="text-xs font-semibold text-rose-800">Expired Lots</div>
                <div className="mt-1 text-2xl font-extrabold text-rose-700">{batchesData.summary.expired_batches}</div>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 shadow-sm">
                <div className="text-xs font-semibold text-amber-800">Expiring Within {warningDays}d</div>
                <div className="mt-1 text-2xl font-extrabold text-amber-700">
                  {batchesData.summary.expiring_soon_batches}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-xs font-semibold text-slate-600">At-Risk Lot Value</div>
                <div className="mt-1 text-2xl font-extrabold text-rose-700">
                  ${batchesData.summary.at_risk_value.toLocaleString()}
                </div>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-950">FEFO Batch & Lot Ledger (First Expired, First Out)</h2>
                <p className="text-xs text-slate-600">
                  Sorted automatically by earliest expiry date — Sales Orders automatically deduct from the oldest expiring lot first
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={warningDays}
                  onChange={(e) => setWarningDays(Number(e.target.value))}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                >
                  <option value={15}>Warn ≤ 15 days</option>
                  <option value={30}>Warn ≤ 30 days</option>
                  <option value={60}>Warn ≤ 60 days</option>
                </select>
                <button
                  onClick={() => {
                    setNewBatch({
                      product_id: activeProducts[0] ? String(activeProducts[0].id) : "",
                      warehouse_id: activeWarehouses[0] ? String(activeWarehouses[0].id) : "",
                      lot_number: `LOT-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}`,
                      quantity: "20",
                      expiry_date: "",
                      notes: "",
                    });
                    setShowAddBatch(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  <Plus className="h-3.5 w-3.5" /> Receive Lot
                </button>
              </div>
            </div>

            {!batchesData || batchesData.items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                No active batches tracked yet. Click &ldquo;Receive Lot&rdquo; to track lot numbers and expiration dates.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-700">
                    <tr>
                      <th className="py-2 pr-4">FEFO Status</th>
                      <th className="py-2 pr-4">Lot #</th>
                      <th className="py-2 pr-4">Product</th>
                      <th className="py-2 pr-4">Warehouse</th>
                      <th className="py-2 pr-4 text-right">Qty</th>
                      <th className="py-2 pr-4 text-right">Expiry Date</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {batchesData.items.map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 pr-4">
                          <span
                            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold ${
                              b.expiry_status === "EXPIRED"
                                ? "bg-rose-100 text-rose-800"
                                : b.expiry_status === "EXPIRING_SOON"
                                ? "bg-amber-100 text-amber-800"
                                : b.expiry_status === "OK"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {(b.expiry_status === "EXPIRED" || b.expiry_status === "EXPIRING_SOON") && (
                              <AlertTriangle className="h-3 w-3" />
                            )}
                            {b.expiry_status === "EXPIRED"
                              ? `EXPIRED (${Math.abs(b.days_until_expiry ?? 0)}d ago)`
                              : b.expiry_status === "EXPIRING_SOON"
                              ? `EXPIRES IN ${b.days_until_expiry}d`
                              : b.expiry_status === "OK"
                              ? `OK (${b.days_until_expiry}d)`
                              : "NO EXPIRY"}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 font-mono font-bold text-slate-900">{b.lot_number}</td>
                        <td className="py-2.5 pr-4">
                          <div className="font-semibold text-slate-900">{b.product_name}</div>
                          <div className="text-[11px] text-slate-500">{b.product_sku}</div>
                        </td>
                        <td className="py-2.5 pr-4 text-slate-600">{b.warehouse_code}</td>
                        <td className="py-2.5 pr-4 text-right font-bold text-slate-900">{b.quantity}</td>
                        <td className="py-2.5 pr-4 text-right font-mono text-slate-600">
                          {b.expiry_date ? b.expiry_date.slice(0, 10) : "—"}
                        </td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {b.expiry_status !== "EXPIRED" && (
                              <button
                                onClick={() => handleConsumeBatch(b, "OUT")}
                                className="inline-flex items-center gap-1 rounded-lg border border-cyan-300 bg-cyan-50 px-2 py-1 text-[11px] font-semibold text-cyan-800 hover:bg-cyan-100"
                                title="Dispatch up to 5 units FEFO"
                              >
                                <ArrowUpRight className="h-3 w-3" /> Pick {Math.min(5, b.quantity)}u
                              </button>
                            )}
                            <button
                              onClick={() => handleConsumeBatch(b, "ADJUSTMENT")}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                              title="Write off expired/damaged lot"
                            >
                              <Trash2 className="h-3 w-3" /> Write-Off
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 2: CYCLE COUNTING & PHYSICAL AUDIT MODE */}
      {subTab === "audit" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-950">
                <ClipboardCheck className="h-4 w-4 text-indigo-600" />
                Guided Bin-by-Bin Cycle Count & Physical Audit
              </h2>
              <p className="text-xs text-slate-600">
                Enter physical counts per bin below — variances are calculated live and posted as audited ADJUSTMENT movements in one click
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={auditWarehouseId}
                onChange={(e) => setAuditWarehouseId(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-900"
              >
                {activeWarehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
              <select
                value={auditReason}
                onChange={(e) => setAuditReason(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 font-medium text-slate-700"
              >
                <option value="Routine Cycle Count">Reason: Routine Cycle Count</option>
                <option value="Damaged Goods">Reason: Damaged Goods</option>
                <option value="Shrinkage / Missing">Reason: Shrinkage / Missing</option>
                <option value="Receiving Discrepancy">Reason: Receiving Discrepancy</option>
                <option value="Bin Re-organization">Reason: Bin Re-organization</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Filter by bin (e.g. A-01), SKU, or product..."
              className="w-72 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
            <input
              value={auditNotes}
              onChange={(e) => setAuditNotes(e.target.value)}
              placeholder="Optional auditor notes (e.g. Audited by Shift B)..."
              className="w-72 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {filteredBins.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
              No stocked bins found for this warehouse.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-700">
                  <tr>
                    <th className="px-3 py-2.5">Bin</th>
                    <th className="px-3 py-2.5">SKU / Product</th>
                    <th className="px-3 py-2.5 text-right">System Qty</th>
                    <th className="px-3 py-2.5 text-right">Reserved</th>
                    <th className="px-3 py-2.5 text-right">Physical Count</th>
                    <th className="px-3 py-2.5 text-right">Variance</th>
                    <th className="px-3 py-2.5 text-right">Value Impact</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredBins.map((b) => {
                    const rawVal = countedMap[b.product_id] ?? String(b.system_qty);
                    const counted = Math.max(0, Math.round(Number(rawVal) || 0));
                    const variance = counted - b.system_qty;
                    const impact = variance * b.unit_cost;
                    return (
                      <tr key={b.product_id} className={variance !== 0 ? "bg-amber-50/40" : ""}>
                        <td className="px-3 py-2 font-mono font-bold text-indigo-700">{b.bin_location}</td>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-900">{b.product_name}</div>
                          <div className="text-[11px] text-slate-500">{b.sku}</div>
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-700">{b.system_qty}</td>
                        <td className="px-3 py-2 text-right text-slate-500">{b.reserved_qty}</td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            value={rawVal}
                            onChange={(e) =>
                              setCountedMap((prev) => ({ ...prev, [b.product_id]: e.target.value }))
                            }
                            className="w-24 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right font-bold text-slate-950 focus:border-indigo-500 focus:outline-none"
                          />
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold">
                          {variance === 0 ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Match
                            </span>
                          ) : (
                            <span className={variance > 0 ? "text-emerald-700" : "text-rose-700"}>
                              {variance > 0 ? `+${variance}` : variance}
                            </span>
                          )}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-mono font-semibold ${
                            impact > 0 ? "text-emerald-700" : impact < 0 ? "text-rose-700" : "text-slate-400"
                          }`}
                        >
                          {impact === 0 ? "$0.00" : `${impact > 0 ? "+" : "-"}$${Math.abs(impact).toFixed(2)}`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Sticky Reconciliation Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span>
                Variances Found: <strong className="text-slate-950">{varianceRows.length}</strong>
              </span>
              <span>
                Net Units:{" "}
                <strong className={netUnitVar < 0 ? "text-rose-700" : netUnitVar > 0 ? "text-emerald-700" : "text-slate-900"}>
                  {netUnitVar > 0 ? `+${netUnitVar}` : netUnitVar}
                </strong>
              </span>
              <span>
                Financial Impact:{" "}
                <strong className={netValVar < 0 ? "text-rose-700" : netValVar > 0 ? "text-emerald-700" : "text-slate-900"}>
                  {netValVar >= 0 ? "+" : "-"}${Math.abs(netValVar).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </strong>
              </span>
            </div>
            <button
              onClick={handlePostAudit}
              disabled={reconciling || varianceRows.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50"
            >
              <ClipboardCheck className="h-4 w-4" />
              {reconciling ? "Posting Adjustments..." : `Post ${varianceRows.length} Audit Adjustment${varianceRows.length === 1 ? "" : "s"}`}
            </button>
          </div>
        </div>
      )}

      {/* Modal: Receive New Batch / Lot */}
      {showAddBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-950 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-bold">Receive New Batch / Lot</h3>
              <button onClick={() => setShowAddBatch(false)} className="rounded-lg p-1 text-slate-600 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateBatch} className="space-y-3 text-xs">
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-800">Product</span>
                <select
                  required
                  value={newBatch.product_id}
                  onChange={(e) => setNewBatch({ ...newBatch, product_id: e.target.value })}
                  className="input-cls"
                >
                  {activeProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Warehouse</span>
                  <select
                    required
                    value={newBatch.warehouse_id}
                    onChange={(e) => setNewBatch({ ...newBatch, warehouse_id: e.target.value })}
                    className="input-cls"
                  >
                    {activeWarehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.code} — {w.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Lot / Batch Number</span>
                  <input
                    required
                    value={newBatch.lot_number}
                    onChange={(e) => setNewBatch({ ...newBatch, lot_number: e.target.value })}
                    placeholder="LOT-2026-A1"
                    className="input-cls"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Quantity Received</span>
                  <input
                    type="number"
                    min="1"
                    required
                    value={newBatch.quantity}
                    onChange={(e) => setNewBatch({ ...newBatch, quantity: e.target.value })}
                    className="input-cls"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Expiry Date (FEFO)</span>
                  <input
                    type="date"
                    value={newBatch.expiry_date}
                    onChange={(e) => setNewBatch({ ...newBatch, expiry_date: e.target.value })}
                    className="input-cls"
                  />
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-800">Notes</span>
                <input
                  value={newBatch.notes}
                  onChange={(e) => setNewBatch({ ...newBatch, notes: e.target.value })}
                  placeholder="Supplier lot certificate #441"
                  className="input-cls"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddBatch(false)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-700"
                >
                  Cancel
                </button>
                <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-1.5 font-semibold text-white">
                  Receive Batch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
