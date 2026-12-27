"use client";

import React, { useState, useMemo } from "react";
import { X, Plus, Trash2, ShoppingCart, Calendar } from "lucide-react";
import { api, type Product, type Supplier, type Warehouse, type PurchaseOrder } from "@/lib/api";

interface LineItem {
  product_id: string;
  quantity: string;
  unit_cost: string;
}

interface Props {
  products: Product[];
  suppliers: Supplier[];
  warehouses: Warehouse[];
  onClose: () => void;
  onCreated: (po: PurchaseOrder) => void;
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + Math.max(1, days));
  return d.toISOString().slice(0, 10);
}

export function ManualPOModal({ products, suppliers, warehouses, onClose, onCreated }: Props) {
  const activeSuppliers = useMemo(() => suppliers.filter((s) => !s.is_archived), [suppliers]);
  const activeWarehouses = useMemo(() => warehouses.filter((w) => !w.is_archived), [warehouses]);
  const activeProducts = useMemo(() => products.filter((p) => !p.is_archived), [products]);

  const defaultSup = activeSuppliers[0];
  const [supplierId, setSupplierId] = useState(defaultSup ? String(defaultSup.id) : "");
  const [warehouseId, setWarehouseId] = useState(activeWarehouses[0] ? String(activeWarehouses[0].id) : "");
  const [expectedDate, setExpectedDate] = useState(addDaysIso(defaultSup?.lead_time_days ?? 7));
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<LineItem[]>(() => {
    const first = activeProducts[0];
    return first
      ? [{ product_id: String(first.id), quantity: "25", unit_cost: String(first.unit_cost) }]
      : [];
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSupplierChange = (newSupId: string) => {
    setSupplierId(newSupId);
    const sup = activeSuppliers.find((s) => String(s.id) === newSupId);
    if (sup) {
      setExpectedDate(addDaysIso(sup.lead_time_days));
    }
  };

  const handleAddRow = () => {
    const usedIds = new Set(items.map((i) => i.product_id));
    const nextProd = activeProducts.find((p) => !usedIds.has(String(p.id))) || activeProducts[0];
    if (!nextProd) return;
    setItems((prev) => [
      ...prev,
      { product_id: String(nextProd.id), quantity: "10", unit_cost: String(nextProd.unit_cost) },
    ]);
  };

  const handleRowProductChange = (idx: number, prodId: string) => {
    const prod = activeProducts.find((p) => String(p.id) === prodId);
    setItems((prev) =>
      prev.map((row, i) =>
        i === idx
          ? { ...row, product_id: prodId, unit_cost: prod ? String(prod.unit_cost) : row.unit_cost }
          : row
      )
    );
  };

  const handleRowChange = (idx: number, field: "quantity" | "unit_cost", val: string) => {
    setItems((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: val } : row)));
  };

  const handleRemoveRow = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const grandTotal = items.reduce((acc, it) => {
    const q = Number(it.quantity) || 0;
    const c = Number(it.unit_cost) || 0;
    return acc + q * c;
  }, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!supplierId || !warehouseId) {
      setError("Please select both a supplier and a destination warehouse.");
      return;
    }
    if (items.length === 0) {
      setError("Add at least one SKU line item.");
      return;
    }
    const parsedItems = items.map((it) => ({
      product_id: Number(it.product_id),
      quantity: Math.max(1, Math.round(Number(it.quantity) || 0)),
      unit_cost: Math.max(0, Number(it.unit_cost) || 0),
    }));

    setSubmitting(true);
    try {
      const po = await api.createPurchaseOrder({
        supplier_id: Number(supplierId),
        warehouse_id: Number(warehouseId),
        expected_date: expectedDate ? `${expectedDate}T00:00:00` : null,
        notes: notes.trim(),
        items: parsedItems,
      });
      onCreated(po);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create Purchase Order");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white text-slate-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <ShoppingCart className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-950">Manual Purchase Order Builder</h3>
              <p className="text-[11px] text-slate-500">Create multi-SKU POs with custom delivery dates & pricing</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-600 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">{error}</div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block font-semibold text-slate-800">Supplier</span>
              <select
                required
                value={supplierId}
                onChange={(e) => handleSupplierChange(e.target.value)}
                className="input-cls"
              >
                {activeSuppliers.length === 0 && <option value="">No suppliers</option>}
                {activeSuppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.lead_time_days}d lead)
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-1 block font-semibold text-slate-800">Destination Warehouse</span>
              <select
                required
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                className="input-cls"
              >
                {activeWarehouses.length === 0 && <option value="">No warehouses</option>}
                {activeWarehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-1 flex items-center gap-1 font-semibold text-slate-800">
                <Calendar className="h-3 w-3 text-indigo-600" /> Expected Delivery
              </span>
              <input
                type="date"
                required
                value={expectedDate}
                onChange={(e) => setExpectedDate(e.target.value)}
                className="input-cls"
              />
            </label>
          </div>

          {/* Multi-SKU Line Items */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="font-bold text-slate-900">Line Items ({items.length} SKUs)</span>
              <button
                type="button"
                onClick={handleAddRow}
                disabled={activeProducts.length === 0}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                <Plus className="h-3 w-3" /> Add SKU Row
              </button>
            </div>

            {items.length === 0 ? (
              <div className="py-6 text-center text-slate-500">
                No line items yet. Click &ldquo;Add SKU Row&rdquo; to build this purchase order.
              </div>
            ) : (
              <div className="space-y-2">
                <div className="grid grid-cols-12 gap-2 px-1 text-[10px] font-bold uppercase text-slate-500">
                  <span className="col-span-5">Product / SKU</span>
                  <span className="col-span-2 text-right">Qty</span>
                  <span className="col-span-2 text-right">Unit Cost ($)</span>
                  <span className="col-span-2 text-right">Line Total</span>
                  <span className="col-span-1" />
                </div>
                {items.map((row, idx) => {
                  const lineTotal = (Number(row.quantity) || 0) * (Number(row.unit_cost) || 0);
                  return (
                    <div key={idx} className="grid grid-cols-12 items-center gap-2">
                      <select
                        value={row.product_id}
                        onChange={(e) => handleRowProductChange(idx, e.target.value)}
                        className="input-cls col-span-5"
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
                        required
                        value={row.quantity}
                        onChange={(e) => handleRowChange(idx, "quantity", e.target.value)}
                        className="input-cls col-span-2 text-right"
                      />
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={row.unit_cost}
                        onChange={(e) => handleRowChange(idx, "unit_cost", e.target.value)}
                        className="input-cls col-span-2 text-right"
                      />
                      <div className="col-span-2 text-right font-mono font-bold text-slate-900">
                        ${lineTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                      <div className="col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(idx)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Remove row"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-2.5">
              <span className="text-slate-600">
                Total Units: <strong className="text-slate-900">{items.reduce((a, b) => a + (Number(b.quantity) || 0), 0)}</strong>
              </span>
              <span className="text-sm font-extrabold text-indigo-700">
                Order Total: ${grandTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          <label className="block">
            <span className="mb-1 block font-semibold text-slate-800">PO Notes / Shipping Instructions</span>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Consolidate pallet shipment, include packing slip"
              className="input-cls"
            />
          </label>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || items.length === 0}
              className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {submitting ? "Creating PO..." : "Create Draft Purchase Order"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
