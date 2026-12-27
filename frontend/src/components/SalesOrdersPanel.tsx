"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Users,
  Receipt,
  Plus,
  Printer,
  Trash2,
  Pencil,
  Archive,
  CheckCircle2,
  Truck,
  X,
  Lock,
  ClipboardList,
} from "lucide-react";
import {
  api,
  type Customer,
  type SalesOrder,
  type Product,
  type Warehouse,
  type BusinessSettings,
} from "@/lib/api";
import { printSalesInvoice, printPickList } from "@/lib/barcode";

interface Props {
  products: Product[];
  warehouses: Warehouse[];
  settings?: BusinessSettings | null;
  onDataChanged: (msg: string) => void;
}

interface SOLine {
  product_id: string;
  quantity: string;
  unit_price: string;
}

export function SalesOrdersPanel({ products, warehouses, settings, onDataChanged }: Props) {
  const sym = settings?.currency_symbol || "$";
  const activeProducts = useMemo(() => products.filter((p) => !p.is_archived), [products]);
  const activeWarehouses = useMemo(() => warehouses.filter((w) => !w.is_archived), [warehouses]);

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [salesOrders, setSalesOrders] = useState<SalesOrder[]>([]);
  const [loading, setLoading] = useState(true);

  // New / Edit Customer modal
  const [customerModal, setCustomerModal] = useState<{
    id?: number;
    name: string;
    email: string;
    phone: string;
    address: string;
  } | null>(null);

  // New Sales Order modal
  const [showNewSO, setShowNewSO] = useState(false);
  const [soCustomerId, setSoCustomerId] = useState("");
  const [soWarehouseId, setSoWarehouseId] = useState("");
  const [soDueDate, setSoDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  });
  const [soNotes, setSoNotes] = useState("");
  const [soItems, setSoItems] = useState<SOLine[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [custs, orders] = await Promise.all([api.getCustomers(), api.getSalesOrders()]);
      setCustomers(custs);
      setSalesOrders(orders);
      if (custs.length > 0 && !soCustomerId) setSoCustomerId(String(custs[0].id));
      if (activeWarehouses.length > 0 && !soWarehouseId) setSoWarehouseId(String(activeWarehouses[0].id));
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }, [activeWarehouses, soCustomerId, soWarehouseId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openNewSOModal = () => {
    setFormError(null);
    if (!soCustomerId && customers[0]) setSoCustomerId(String(customers[0].id));
    if (!soWarehouseId && activeWarehouses[0]) setSoWarehouseId(String(activeWarehouses[0].id));
    if (soItems.length === 0 && activeProducts[0]) {
      setSoItems([{ product_id: String(activeProducts[0].id), quantity: "5", unit_price: String(activeProducts[0].selling_price) }]);
    }
    setShowNewSO(true);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerModal) return;
    try {
      if (customerModal.id) {
        await api.updateCustomer(customerModal.id, {
          name: customerModal.name.trim(),
          email: customerModal.email.trim() || null,
          phone: customerModal.phone.trim() || null,
          address: customerModal.address.trim(),
        });
        onDataChanged("Customer updated");
      } else {
        await api.createCustomer({
          name: customerModal.name.trim(),
          email: customerModal.email.trim() || null,
          phone: customerModal.phone.trim() || null,
          address: customerModal.address.trim(),
        });
        onDataChanged("Customer created");
      }
      setCustomerModal(null);
      await loadData();
    } catch (err) {
      onDataChanged(err instanceof Error ? err.message : "Failed to save customer");
    }
  };

  const handleArchiveCustomer = async (c: Customer) => {
    try {
      await api.deleteCustomer(c.id);
      onDataChanged(`Archived customer ${c.name}`);
      await loadData();
    } catch (err) {
      onDataChanged(err instanceof Error ? err.message : "Failed to archive customer");
    }
  };

  const handleCreateSO = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!soCustomerId || !soWarehouseId || soItems.length === 0) {
      setFormError("Select a customer, warehouse, and at least one SKU.");
      return;
    }
    setSubmitting(true);
    try {
      const so = await api.createSalesOrder({
        customer_id: Number(soCustomerId),
        warehouse_id: Number(soWarehouseId),
        due_date: soDueDate ? `${soDueDate}T00:00:00` : null,
        notes: soNotes.trim(),
        items: soItems.map((it) => ({
          product_id: Number(it.product_id),
          quantity: Math.max(1, Math.round(Number(it.quantity) || 1)),
          unit_price: Math.max(0, Number(it.unit_price) || 0),
        })),
      });
      setShowNewSO(false);
      setSoNotes("");
      setSoItems([]);
      onDataChanged(`Created Sales Order ${so.so_number} ($${so.total_amount.toLocaleString()})`);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to create Sales Order");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSOStatus = async (so: SalesOrder, status: string) => {
    try {
      const updated = await api.updateSOStatus(so.id, status);
      const actionText =
        status === "CONFIRMED"
          ? "confirmed & stock reserved"
          : status === "SHIPPED"
          ? "shipped (stock & FEFO lots deducted)"
          : status.toLowerCase();
      onDataChanged(`${updated.so_number} ${actionText}`);
      await loadData();
    } catch (err) {
      onDataChanged(err instanceof Error ? err.message : "Failed to update Sales Order");
    }
  };

  const handleDeleteSO = async (so: SalesOrder) => {
    try {
      await api.deleteSalesOrder(so.id);
      onDataChanged(`Deleted ${so.so_number}`);
      await loadData();
    } catch (err) {
      onDataChanged(err instanceof Error ? err.message : "Failed to delete Sales Order");
    }
  };

  const getUnreservedQty = (productId: string, warehouseId: string): number | null => {
    const p = activeProducts.find((x) => String(x.id) === productId);
    if (!p) return null;
    const ws = p.warehouse_stocks.find((w) => String(w.warehouse_id) === warehouseId);
    return ws ? Math.max(0, ws.quantity_on_hand - ws.reserved_qty) : 0;
  };

  const totalReservedOrders = salesOrders.filter((s) => s.status === "CONFIRMED").length;
  const totalShippedRev = salesOrders
    .filter((s) => s.status === "SHIPPED")
    .reduce((a, b) => a + b.total_amount, 0);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-600">Active Customers</div>
          <div className="mt-1 text-2xl font-extrabold text-slate-950">{customers.length}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-600">Confirmed (Stock Reserved)</div>
          <div className="mt-1 text-2xl font-extrabold text-indigo-700">{totalReservedOrders} Orders</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-600">Shipped Sales Revenue</div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-700">
            {sym}{totalShippedRev.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </div>
      </div>

      {/* Sales Orders List */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-950">
              <Receipt className="h-4 w-4 text-indigo-600" />
              Sales Orders & Reserved Stock
            </h2>
            <p className="text-xs text-slate-600">
              Lifecycle: Draft → Confirmed (reserves warehouse stock) → Shipped (deducts stock & FEFO batches) + Printable PDF Invoices
            </p>
          </div>
          <button
            onClick={openNewSOModal}
            disabled={customers.length === 0 || activeProducts.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" /> New Sales Order
          </button>
        </div>

        {loading && salesOrders.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">Loading sales orders...</div>
        ) : salesOrders.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
            No sales orders yet. Add a customer below and click &ldquo;New Sales Order&rdquo;.
          </div>
        ) : (
          <div className="space-y-3">
            {salesOrders.map((so) => (
              <div key={so.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-950">{so.so_number}</span>
                      <span
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold ${
                          so.status === "SHIPPED"
                            ? "bg-emerald-50 text-emerald-700"
                            : so.status === "CONFIRMED"
                            ? "bg-indigo-50 text-indigo-700"
                            : so.status === "CANCELLED"
                            ? "bg-slate-200 text-slate-600"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {so.status === "CONFIRMED" && <Lock className="h-2.5 w-2.5" />}
                        {so.status === "CONFIRMED" ? "CONFIRMED (RESERVED)" : so.status}
                      </span>
                      {so.due_date && (
                        <span className="text-[11px] text-slate-500">Due: {so.due_date.slice(0, 10)}</span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-slate-600">
                      <strong>{so.customer_name}</strong> • From {so.warehouse_name} • Total:{" "}
                      <strong className="text-slate-950">${so.total_amount.toLocaleString()}</strong>
                    </div>
                    {so.notes && <div className="mt-1 text-[11px] text-slate-500">{so.notes}</div>}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(so.status === "DRAFT" || so.status === "CONFIRMED") && (
                      <button
                        onClick={async () => {
                          try {
                            const pl = await api.getSalesOrderPickList(so.id);
                            printPickList(pl, settings);
                          } catch (err) {
                            onDataChanged(err instanceof Error ? err.message : "Failed to load pick list");
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-violet-300 bg-violet-50 px-2.5 py-1.5 text-[11px] font-semibold text-violet-800 hover:bg-violet-100"
                        title="Print Bin-Sorted Warehouse Picking Checklist"
                      >
                        <ClipboardList className="h-3.5 w-3.5" /> Pick List
                      </button>
                    )}
                    <button
                      onClick={() => printSalesInvoice(so, settings)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      title="Print or Save PDF Invoice"
                    >
                      <Printer className="h-3.5 w-3.5" /> Invoice PDF
                    </button>
                    {so.status === "DRAFT" && (
                      <button
                        onClick={() => handleSOStatus(so, "CONFIRMED")}
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Confirm & Reserve
                      </button>
                    )}
                    {(so.status === "DRAFT" || so.status === "CONFIRMED") && (
                      <button
                        onClick={() => handleSOStatus(so, "SHIPPED")}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                      >
                        <Truck className="h-3.5 w-3.5" /> Ship Order
                      </button>
                    )}
                    {so.status === "CONFIRMED" && (
                      <button
                        onClick={() => handleSOStatus(so, "CANCELLED")}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                      >
                        Cancel
                      </button>
                    )}
                    {(so.status === "DRAFT" || so.status === "CANCELLED") && (
                      <button
                        onClick={() => handleDeleteSO(so)}
                        className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100"
                        title="Delete Sales Order"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-200 pt-2.5 text-[11px] text-slate-600">
                  {so.items.map((it) => (
                    <span key={it.id} className="rounded border border-slate-200 bg-white px-2 py-1">
                      {it.product_name} ({it.product_sku}): <strong className="text-slate-900">{it.quantity}</strong> × $
                      {it.unit_price.toFixed(2)}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Customers Directory */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-950">
            <Users className="h-4 w-4 text-cyan-600" /> Customers Directory
          </h3>
          <button
            onClick={() => setCustomerModal({ name: "", email: "", phone: "", address: "" })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" /> Add Customer
          </button>
        </div>

        {customers.length === 0 ? (
          <div className="text-xs text-slate-500">No customers added yet.</div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {customers.map((c) => (
              <div key={c.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-950">{c.name}</div>
                    <div className="mt-0.5 text-slate-500">{c.email || "No email"}</div>
                    {c.phone && <div className="text-[11px] text-slate-500">{c.phone}</div>}
                    {c.address && <div className="mt-0.5 text-[11px] text-slate-500">{c.address}</div>}
                  </div>
                  <div className="flex gap-1">
                    <button
                      onClick={() =>
                        setCustomerModal({
                          id: c.id,
                          name: c.name,
                          email: c.email || "",
                          phone: c.phone || "",
                          address: c.address || "",
                        })
                      }
                      className="rounded p-1 text-slate-400 hover:bg-indigo-50 hover:text-indigo-700"
                      title="Edit Customer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => handleArchiveCustomer(c)}
                      className="rounded p-1 text-slate-400 hover:bg-amber-50 hover:text-amber-700"
                      title="Archive Customer"
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2 text-[11px]">
                  <span className="text-slate-600">{c.order_count} Orders</span>
                  <span className="font-bold text-emerald-700">${c.total_revenue.toLocaleString()}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal: Add / Edit Customer */}
      {customerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-950 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-bold">{customerModal.id ? "Edit Customer" : "Add Customer"}</h3>
              <button onClick={() => setCustomerModal(null)} className="rounded-lg p-1 text-slate-600 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveCustomer} className="space-y-3 text-xs">
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-800">Customer / Company Name</span>
                <input
                  required
                  value={customerModal.name}
                  onChange={(e) => setCustomerModal({ ...customerModal, name: e.target.value })}
                  placeholder="Northstar Retail Group"
                  className="input-cls"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Email</span>
                  <input
                    type="email"
                    value={customerModal.email}
                    onChange={(e) => setCustomerModal({ ...customerModal, email: e.target.value })}
                    placeholder="billing@customer.com"
                    className="input-cls"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Phone</span>
                  <input
                    value={customerModal.phone}
                    onChange={(e) => setCustomerModal({ ...customerModal, phone: e.target.value })}
                    placeholder="+1-555-0140"
                    className="input-cls"
                  />
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-800">Billing / Shipping Address</span>
                <input
                  value={customerModal.address}
                  onChange={(e) => setCustomerModal({ ...customerModal, address: e.target.value })}
                  placeholder="420 Commerce Blvd, Austin, TX"
                  className="input-cls"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCustomerModal(null)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-700"
                >
                  Cancel
                </button>
                <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-1.5 font-semibold text-white">
                  Save Customer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: New Multi-SKU Sales Order */}
      {showNewSO && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white text-slate-950 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h3 className="text-sm font-bold">Create Sales Order</h3>
              <button onClick={() => setShowNewSO(false)} className="rounded-lg p-1 text-slate-600 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSO} className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              {formError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">{formError}</div>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Customer</span>
                  <select required value={soCustomerId} onChange={(e) => setSoCustomerId(e.target.value)} className="input-cls">
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Fulfill From Warehouse</span>
                  <select required value={soWarehouseId} onChange={(e) => setSoWarehouseId(e.target.value)} className="input-cls">
                    {activeWarehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.code} — {w.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Due Date</span>
                  <input type="date" value={soDueDate} onChange={(e) => setSoDueDate(e.target.value)} className="input-cls" />
                </label>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-bold text-slate-900">Order Line Items</span>
                  <button
                    type="button"
                    onClick={() => {
                      const nextP = activeProducts[0];
                      if (!nextP) return;
                      setSoItems((prev) => [
                        ...prev,
                        { product_id: String(nextP.id), quantity: "2", unit_price: String(nextP.selling_price) },
                      ]);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                  >
                    <Plus className="h-3 w-3" /> Add SKU
                  </button>
                </div>
                <div className="space-y-2">
                  {soItems.map((row, idx) => {
                    const avail = getUnreservedQty(row.product_id, soWarehouseId);
                    const total = (Number(row.quantity) || 0) * (Number(row.unit_price) || 0);
                    return (
                      <div key={idx} className="grid grid-cols-12 items-center gap-2">
                        <div className="col-span-5">
                          <select
                            value={row.product_id}
                            onChange={(e) => {
                              const p = activeProducts.find((x) => String(x.id) === e.target.value);
                              setSoItems((prev) =>
                                prev.map((it, i) =>
                                  i === idx
                                    ? { ...it, product_id: e.target.value, unit_price: p ? String(p.selling_price) : it.unit_price }
                                    : it
                                )
                              );
                            }}
                            className="input-cls"
                          >
                            {activeProducts.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.sku} — {p.name}
                              </option>
                            ))}
                          </select>
                          {avail !== null && (
                            <div className={`mt-0.5 text-[10px] font-medium ${avail < Number(row.quantity) ? "text-rose-600" : "text-slate-500"}`}>
                              Unreserved in warehouse: {avail}u
                            </div>
                          )}
                        </div>
                        <input
                          type="number"
                          min="1"
                          required
                          value={row.quantity}
                          onChange={(e) =>
                            setSoItems((prev) => prev.map((it, i) => (i === idx ? { ...it, quantity: e.target.value } : it)))
                          }
                          className="input-cls col-span-2 text-right"
                        />
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          required
                          value={row.unit_price}
                          onChange={(e) =>
                            setSoItems((prev) => prev.map((it, i) => (i === idx ? { ...it, unit_price: e.target.value } : it)))
                          }
                          className="input-cls col-span-2 text-right"
                        />
                        <div className="col-span-2 text-right font-mono font-bold text-slate-900">
                          ${total.toFixed(2)}
                        </div>
                        <div className="col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => setSoItems((prev) => prev.filter((_, i) => i !== idx))}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-3 flex justify-end border-t border-slate-200 pt-2 text-sm font-extrabold text-indigo-700">
                  Order Total: $
                  {soItems
                    .reduce((a, b) => a + (Number(b.quantity) || 0) * (Number(b.unit_price) || 0), 0)
                    .toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              </div>

              <label className="block">
                <span className="mb-1 block font-semibold text-slate-800">Notes</span>
                <input
                  value={soNotes}
                  onChange={(e) => setSoNotes(e.target.value)}
                  placeholder="Net 15 terms, priority courier"
                  className="input-cls"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewSO(false)}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || soItems.length === 0}
                  className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {submitting ? "Creating..." : "Create Draft Sales Order"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
