"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  RotateCcw,
  Boxes,
  Plus,
  Printer,
  ShoppingBag,
  Trash2,
  X,
  Archive,
} from "lucide-react";
import {
  api,
  type Product,
  type Warehouse,
  type ReturnsResponse,
  type ProductBundle,
  type BusinessSettings,
} from "@/lib/api";
import { printCreditNote } from "@/lib/barcode";

interface Props {
  products: Product[];
  warehouses: Warehouse[];
  settings?: BusinessSettings | null;
  onDataChanged: (msg: string) => void;
}

export function ReturnsBundlesPanel({ products, warehouses, settings, onDataChanged }: Props) {
  const sym = settings?.currency_symbol || "$";
  const activeProducts = useMemo(() => products.filter((p) => !p.is_archived), [products]);
  const activeWarehouses = useMemo(() => warehouses.filter((w) => !w.is_archived), [warehouses]);

  const [subTab, setSubTab] = useState<"returns" | "bundles">("returns");
  const [returnsData, setReturnsData] = useState<ReturnsResponse | null>(null);
  const [bundles, setBundles] = useState<ProductBundle[]>([]);

  // New RMA Modal
  const [showNewRma, setShowNewRma] = useState(false);
  const [rmaForm, setRmaForm] = useState({
    return_type: "CUSTOMER" as "CUSTOMER" | "SUPPLIER",
    party_name: "",
    product_id: "",
    warehouse_id: "",
    quantity: "1",
    disposition: "RESTOCK" as "RESTOCK" | "DAMAGED",
    reason: "",
    reference: "",
  });

  // New Bundle Modal
  const [showNewBundle, setShowNewBundle] = useState(false);
  const [bundleForm, setBundleForm] = useState({
    sku: "",
    name: "",
    description: "",
    bundle_price: "299.00",
    items: [] as { product_id: string; quantity: string }[],
  });

  // Sell Bundle Modal
  const [sellModal, setSellModal] = useState<{
    bundle: ProductBundle;
    warehouse_id: string;
    quantity: string;
    customer_name: string;
  } | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [ret, bnd] = await Promise.all([api.getReturns(), api.getBundles()]);
      setReturnsData(ret);
      setBundles(bnd);
    } catch {
      // handled gracefully
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateRma = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const rma = await api.createReturn({
        return_type: rmaForm.return_type,
        party_name: rmaForm.party_name.trim(),
        product_id: Number(rmaForm.product_id),
        warehouse_id: Number(rmaForm.warehouse_id),
        quantity: Number(rmaForm.quantity),
        disposition: rmaForm.disposition,
        reason: rmaForm.reason.trim(),
        reference: rmaForm.reference.trim(),
      });
      setShowNewRma(false);
      onDataChanged(
        `Logged ${rma.rma_number} (${rma.disposition}) — Credit Note ${sym}${rma.credit_amount.toLocaleString()}`
      );
      await loadAll();
    } catch (err) {
      onDataChanged(err instanceof Error ? err.message : "Failed to log return");
    }
  };

  const handleCreateBundle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bundleForm.items.length === 0) return;
    try {
      const created = await api.createBundle({
        sku: bundleForm.sku.trim(),
        name: bundleForm.name.trim(),
        description: bundleForm.description.trim(),
        bundle_price: Number(bundleForm.bundle_price),
        items: bundleForm.items.map((it) => ({
          product_id: Number(it.product_id),
          quantity: Math.max(1, Math.round(Number(it.quantity) || 1)),
        })),
      });
      setShowNewBundle(false);
      onDataChanged(`Created bundle ${created.sku} (${created.name})`);
      await loadAll();
    } catch (err) {
      onDataChanged(err instanceof Error ? err.message : "Failed to create bundle");
    }
  };

  const handleSellBundle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sellModal) return;
    try {
      const res = await api.sellBundle(sellModal.bundle.id, {
        warehouse_id: Number(sellModal.warehouse_id),
        quantity: Math.max(1, Number(sellModal.quantity) || 1),
        customer_name: sellModal.customer_name.trim(),
      });
      setSellModal(null);
      onDataChanged(
        `Sold ${res.kits_sold}× ${res.bundle_name} (${sym}${res.total_amount.toLocaleString()}) — auto-deducted ${res.deducted_components.length} component SKUs`
      );
      await loadAll();
    } catch (err) {
      onDataChanged(err instanceof Error ? err.message : "Could not sell bundle");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setSubTab("returns")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
            subTab === "returns"
              ? "bg-slate-950 text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <RotateCcw className="h-4 w-4" /> Returns & Damaged Goods (RMA)
        </button>
        <button
          onClick={() => setSubTab("bundles")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
            subTab === "bundles"
              ? "bg-slate-950 text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <Boxes className="h-4 w-4" /> Product Bundles / Kits ({bundles.length})
        </button>
      </div>

      {/* 1. RETURNS & DAMAGED GOODS (RMA) */}
      {subTab === "returns" && (
        <div className="space-y-5">
          {returnsData && (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-xs font-semibold text-slate-600">Total Returns (RMA)</div>
                <div className="mt-1 text-2xl font-extrabold text-slate-950">{returnsData.summary.total_rmas}</div>
              </div>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-sm">
                <div className="text-xs font-semibold text-emerald-800">Restocked to Shelf</div>
                <div className="mt-1 text-2xl font-extrabold text-emerald-700">
                  {returnsData.summary.restocked_units} units
                </div>
              </div>
              <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4 shadow-sm">
                <div className="text-xs font-semibold text-rose-800">Written Off (Damaged)</div>
                <div className="mt-1 text-2xl font-extrabold text-rose-700">
                  {returnsData.summary.damaged_units} units
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-xs font-semibold text-slate-600">Total Credit Notes</div>
                <div className="mt-1 text-2xl font-extrabold text-indigo-800">
                  {sym}
                  {returnsData.summary.total_credits_issued.toLocaleString()}
                </div>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-950">Returns & Credit Notes (RMA)</h2>
                <p className="text-xs text-slate-600">
                  Log customer or supplier returns, choose Restock or Write Off as Damaged, and print instant Credit Notes
                </p>
              </div>
              <button
                onClick={() => {
                  setRmaForm({
                    return_type: "CUSTOMER",
                    party_name: "",
                    product_id: activeProducts[0] ? String(activeProducts[0].id) : "",
                    warehouse_id: activeWarehouses[0] ? String(activeWarehouses[0].id) : "",
                    quantity: "1",
                    disposition: "RESTOCK",
                    reason: "",
                    reference: "",
                  });
                  setShowNewRma(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <Plus className="h-3.5 w-3.5" /> Log Return (RMA)
              </button>
            </div>

            {!returnsData || returnsData.items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                No returns logged yet. Click &ldquo;Log Return (RMA)&rdquo; to process a customer or supplier return.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-700">
                    <tr>
                      <th className="py-2 pr-4">RMA #</th>
                      <th className="py-2 pr-4">Type & Party</th>
                      <th className="py-2 pr-4">Product</th>
                      <th className="py-2 pr-4">Disposition</th>
                      <th className="py-2 pr-4 text-right">Qty</th>
                      <th className="py-2 pr-4 text-right">Credit</th>
                      <th className="py-2 text-right">Credit Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {returnsData.items.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 pr-4 font-mono font-bold text-slate-900">
                          {r.rma_number}
                          <div className="text-[10px] font-normal text-slate-500">{r.created_at.slice(0, 10)}</div>
                        </td>
                        <td className="py-2.5 pr-4">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                              r.return_type === "CUSTOMER"
                                ? "bg-indigo-50 text-indigo-700"
                                : "bg-cyan-50 text-cyan-700"
                            }`}
                          >
                            {r.return_type}
                          </span>
                          <div className="mt-0.5 font-semibold text-slate-900">{r.party_name}</div>
                        </td>
                        <td className="py-2.5 pr-4">
                          <div className="font-semibold text-slate-900">{r.product_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {r.product_sku} • {r.warehouse_code}
                          </div>
                        </td>
                        <td className="py-2.5 pr-4">
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                              r.disposition === "RESTOCK"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-rose-50 text-rose-700"
                            }`}
                          >
                            {r.disposition}
                          </span>
                          {r.reason && <div className="mt-0.5 text-[10px] text-slate-500">{r.reason}</div>}
                        </td>
                        <td className="py-2.5 pr-4 text-right font-bold text-slate-900">{r.quantity}</td>
                        <td className="py-2.5 pr-4 text-right font-mono font-bold text-indigo-700">
                          {sym}
                          {r.credit_amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            onClick={() => printCreditNote(r, settings)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Printer className="h-3 w-3" /> Credit Note
                          </button>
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

      {/* 2. PRODUCT BUNDLES / KITS */}
      {subTab === "bundles" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-950">Product Bundles & Kits</h2>
              <p className="text-xs text-slate-600">
                Group multiple SKUs into one combo kit — selling a kit automatically deducts every component from warehouse stock
              </p>
            </div>
            <button
              onClick={() => {
                setBundleForm({
                  sku: `KIT-${Math.floor(100 + Math.random() * 900)}`,
                  name: "",
                  description: "",
                  bundle_price: "299.00",
                  items: activeProducts.slice(0, 2).map((p) => ({ product_id: String(p.id), quantity: "1" })),
                });
                setShowNewBundle(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" /> Create Kit / Bundle
            </button>
          </div>

          {bundles.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
              No product bundles yet. Click &ldquo;Create Kit / Bundle&rdquo; to combine items into a sellable kit.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {bundles.map((b) => {
                const savings = Math.max(0, b.separate_retail_total - b.bundle_price);
                return (
                  <div key={b.id} className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="rounded bg-indigo-100 px-2 py-0.5 font-mono text-[10px] font-bold text-indigo-800">
                              {b.sku}
                            </span>
                            <span className="text-sm font-bold text-slate-950">{b.name}</span>
                          </div>
                          {b.description && <p className="mt-1 text-[11px] text-slate-600">{b.description}</p>}
                        </div>
                        <button
                          onClick={async () => {
                            await api.archiveBundle(b.id);
                            onDataChanged(`Archived bundle ${b.sku}`);
                            await loadAll();
                          }}
                          className="rounded p-1 text-slate-400 hover:bg-amber-50 hover:text-amber-700"
                          title="Archive Bundle"
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="mt-3 space-y-1.5 rounded-xl border border-slate-200 bg-white p-2.5">
                        <div className="text-[10px] font-bold uppercase text-slate-500">Included Components</div>
                        {b.items.map((it) => (
                          <div key={it.id} className="flex items-center justify-between text-[11px]">
                            <span>
                              <strong className="text-indigo-700">{it.quantity}×</strong> {it.product_name}{" "}
                              <span className="font-mono text-slate-400">({it.product_sku})</span>
                            </span>
                            <span className="text-slate-500">Stock: {it.total_stock}u</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
                      <div>
                        <div className="flex items-baseline gap-2">
                          <span className="text-base font-extrabold text-slate-950">
                            {sym}
                            {b.bundle_price.toFixed(2)}
                          </span>
                          {savings > 0 && (
                            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                              Saves {sym}
                              {savings.toFixed(2)}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Buildable Kits: <strong className="text-slate-900">{b.buildable_qty}</strong>
                        </div>
                      </div>
                      <button
                        onClick={() =>
                          setSellModal({
                            bundle: b,
                            warehouse_id: activeWarehouses[0] ? String(activeWarehouses[0].id) : "",
                            quantity: "1",
                            customer_name: "",
                          })
                        }
                        disabled={b.buildable_qty === 0}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-40"
                      >
                        <ShoppingBag className="h-3.5 w-3.5" /> Sell Kit
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal: Log Return (RMA) */}
      {showNewRma && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 text-slate-950 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-bold">Log Return / Damaged Goods (RMA)</h3>
              <button onClick={() => setShowNewRma(false)} className="rounded-lg p-1 text-slate-600 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateRma} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Return Type</span>
                  <select
                    value={rmaForm.return_type}
                    onChange={(e) => setRmaForm({ ...rmaForm, return_type: e.target.value as "CUSTOMER" | "SUPPLIER" })}
                    className="input-cls"
                  >
                    <option value="CUSTOMER">Customer Return</option>
                    <option value="SUPPLIER">Return to Supplier</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Action / Disposition</span>
                  <select
                    value={rmaForm.disposition}
                    onChange={(e) => setRmaForm({ ...rmaForm, disposition: e.target.value as "RESTOCK" | "DAMAGED" })}
                    className="input-cls"
                  >
                    <option value="RESTOCK">Restock to Sellable Inventory</option>
                    <option value="DAMAGED">Write Off as Damaged</option>
                  </select>
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-800">
                  {rmaForm.return_type === "CUSTOMER" ? "Customer Name" : "Supplier Name"}
                </span>
                <input
                  required
                  value={rmaForm.party_name}
                  onChange={(e) => setRmaForm({ ...rmaForm, party_name: e.target.value })}
                  placeholder={rmaForm.return_type === "CUSTOMER" ? "Northstar Retail Group" : "Apex Electronics"}
                  className="input-cls"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Product</span>
                  <select
                    required
                    value={rmaForm.product_id}
                    onChange={(e) => setRmaForm({ ...rmaForm, product_id: e.target.value })}
                    className="input-cls"
                  >
                    {activeProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku} — {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Warehouse</span>
                  <select
                    required
                    value={rmaForm.warehouse_id}
                    onChange={(e) => setRmaForm({ ...rmaForm, warehouse_id: e.target.value })}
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
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Quantity</span>
                  <input
                    type="number"
                    min="1"
                    required
                    value={rmaForm.quantity}
                    onChange={(e) => setRmaForm({ ...rmaForm, quantity: e.target.value })}
                    className="input-cls"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Original SO / PO # (optional)</span>
                  <input
                    value={rmaForm.reference}
                    onChange={(e) => setRmaForm({ ...rmaForm, reference: e.target.value })}
                    placeholder="SO-20261227-001"
                    className="input-cls"
                  />
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-800">Return Reason</span>
                <input
                  value={rmaForm.reason}
                  onChange={(e) => setRmaForm({ ...rmaForm, reason: e.target.value })}
                  placeholder="Crushed outer box in transit / Wrong model ordered"
                  className="input-cls"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewRma(false)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-700"
                >
                  Cancel
                </button>
                <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-1.5 font-semibold text-white">
                  Process RMA & Credit Note
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Create Bundle / Kit */}
      {showNewBundle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 text-slate-950 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-bold">Create Product Bundle / Kit</h3>
              <button onClick={() => setShowNewBundle(false)} className="rounded-lg p-1 text-slate-600 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateBundle} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Kit SKU</span>
                  <input
                    required
                    value={bundleForm.sku}
                    onChange={(e) => setBundleForm({ ...bundleForm, sku: e.target.value })}
                    className="input-cls"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Bundle Price ({sym})</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={bundleForm.bundle_price}
                    onChange={(e) => setBundleForm({ ...bundleForm, bundle_price: e.target.value })}
                    className="input-cls"
                  />
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-800">Kit Name</span>
                <input
                  required
                  value={bundleForm.name}
                  onChange={(e) => setBundleForm({ ...bundleForm, name: e.target.value })}
                  placeholder="Starter Warehouse Kit"
                  className="input-cls"
                />
              </label>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">Components</span>
                  <button
                    type="button"
                    onClick={() => {
                      const p = activeProducts[0];
                      if (!p) return;
                      setBundleForm((f) => ({
                        ...f,
                        items: [...f.items, { product_id: String(p.id), quantity: "1" }],
                      }));
                    }}
                    className="rounded-lg bg-indigo-600 px-2 py-1 text-[10px] font-bold text-white"
                  >
                    + Add Item
                  </button>
                </div>
                {bundleForm.items.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 items-center gap-2">
                    <select
                      value={row.product_id}
                      onChange={(e) =>
                        setBundleForm((f) => ({
                          ...f,
                          items: f.items.map((it, i) => (i === idx ? { ...it, product_id: e.target.value } : it)),
                        }))
                      }
                      className="input-cls col-span-8"
                    >
                      {activeProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sku} — {p.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="1"
                      value={row.quantity}
                      onChange={(e) =>
                        setBundleForm((f) => ({
                          ...f,
                          items: f.items.map((it, i) => (i === idx ? { ...it, quantity: e.target.value } : it)),
                        }))
                      }
                      className="input-cls col-span-3 text-right"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setBundleForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== idx) }))
                      }
                      className="col-span-1 flex justify-end text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewBundle(false)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-700"
                >
                  Cancel
                </button>
                <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-1.5 font-semibold text-white">
                  Save Bundle
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Sell Bundle / Kit */}
      {sellModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-950 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-bold">Sell Kit — {sellModal.bundle.name}</h3>
              <button onClick={() => setSellModal(null)} className="rounded-lg p-1 text-slate-600 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSellBundle} className="space-y-3 text-xs">
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 text-[11px] text-slate-700">
                Selling <strong>{sellModal.quantity}</strong> kit(s) will automatically deduct:{" "}
                {sellModal.bundle.items
                  .map((it) => `${it.quantity * (Number(sellModal.quantity) || 1)}× ${it.product_sku}`)
                  .join(", ")}
                .
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Fulfill From Warehouse</span>
                  <select
                    value={sellModal.warehouse_id}
                    onChange={(e) => setSellModal({ ...sellModal, warehouse_id: e.target.value })}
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
                  <span className="mb-1 block font-semibold text-slate-800">Kits to Sell</span>
                  <input
                    type="number"
                    min="1"
                    required
                    value={sellModal.quantity}
                    onChange={(e) => setSellModal({ ...sellModal, quantity: e.target.value })}
                    className="input-cls"
                  />
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-800">Customer Name (optional)</span>
                <input
                  value={sellModal.customer_name}
                  onChange={(e) => setSellModal({ ...sellModal, customer_name: e.target.value })}
                  placeholder="Walk-in / Retail Buyer"
                  className="input-cls"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSellModal(null)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-700"
                >
                  Cancel
                </button>
                <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-1.5 font-bold text-white">
                  Confirm Kit Sale ({sym}
                  {(sellModal.bundle.bundle_price * (Number(sellModal.quantity) || 1)).toFixed(2)})
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
