"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  DollarSign,
  FileText,
  TrendingUp,
  TrendingDown,
  Printer,
  Mail,
  AlertTriangle,
  Minus,
} from "lucide-react";
import {
  api,
  type BusinessSettings,
  type ProfitabilityResponse,
  type ExecutiveSummaryResponse,
  type SupplierPriceHistoryResponse,
} from "@/lib/api";
import { printExecutiveDigest } from "@/lib/barcode";

interface Props {
  settings?: BusinessSettings | null;
  onNotify: (msg: string) => void;
}

export function BusinessInsightsPanel({ settings, onNotify }: Props) {
  const sym = settings?.currency_symbol || "$";
  const [subTab, setSubTab] = useState<"profit" | "digest" | "prices">("profit");

  // 1. Profitability
  const [profitDays, setProfitDays] = useState<30 | 90 | 365>(90);
  const [profitData, setProfitData] = useState<ProfitabilityResponse | null>(null);
  const [profitView, setProfitView] = useState<"products" | "categories" | "customers">("products");

  // 2. Executive Summary Digest
  const [digestPeriod, setDigestPeriod] = useState<"daily" | "weekly">("weekly");
  const [digest, setDigest] = useState<ExecutiveSummaryResponse | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);

  // 3. Supplier Price History
  const [priceData, setPriceData] = useState<SupplierPriceHistoryResponse | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [prof, dig, prices] = await Promise.all([
        api.getProfitability(profitDays),
        api.getExecutiveSummary(digestPeriod),
        api.getSupplierPriceHistory(),
      ]);
      setProfitData(prof);
      setDigest(dig);
      setPriceData(prices);
    } catch {
      // handled gracefully
    }
  }, [profitDays, digestPeriod]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSendDigestEmail = async () => {
    setSendingEmail(true);
    try {
      const res = await api.emailExecutiveSummary(digestPeriod);
      onNotify(`Executive Digest (${res.period}): ${res.status}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to send digest");
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setSubTab("profit")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
            subTab === "profit"
              ? "bg-slate-950 text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <DollarSign className="h-4 w-4" /> Profit & Margin Dashboard
        </button>
        <button
          onClick={() => setSubTab("digest")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
            subTab === "digest"
              ? "bg-slate-950 text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <FileText className="h-4 w-4" /> Daily / Weekly Summary Report
        </button>
        <button
          onClick={() => setSubTab("prices")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
            subTab === "prices"
              ? "bg-slate-950 text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <TrendingUp className="h-4 w-4" /> Supplier Price History
          {priceData && priceData.summary.price_hikes_detected > 0 && (
            <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] text-white">
              {priceData.summary.price_hikes_detected}
            </span>
          )}
        </button>
      </div>

      {/* 1. PROFIT & MARGIN DASHBOARD */}
      {subTab === "profit" && profitData && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-semibold text-slate-600">Total Revenue ({profitDays}d)</div>
              <div className="mt-1 text-2xl font-extrabold text-slate-950">
                {sym}
                {profitData.summary.total_revenue.toLocaleString()}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-semibold text-slate-600">Total Cost (COGS)</div>
              <div className="mt-1 text-2xl font-extrabold text-slate-700">
                {sym}
                {profitData.summary.total_cost.toLocaleString()}
              </div>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 shadow-sm">
              <div className="text-xs font-semibold text-emerald-800">Net Profit (Revenue − Cost)</div>
              <div className="mt-1 text-2xl font-extrabold text-emerald-700">
                {sym}
                {profitData.summary.total_net_profit.toLocaleString()}
              </div>
            </div>
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 shadow-sm">
              <div className="text-xs font-semibold text-indigo-800">Overall Profit Margin</div>
              <div className="mt-1 text-2xl font-extrabold text-indigo-700">
                {profitData.summary.overall_margin_pct}%
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5 text-xs">
                {(
                  [
                    { id: "products", label: "By Product" },
                    { id: "categories", label: "By Category" },
                    { id: "customers", label: "By Customer" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setProfitView(t.id)}
                    className={`rounded-lg px-3 py-1.5 font-bold transition ${
                      profitView === t.id
                        ? "bg-indigo-600 text-white"
                        : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs">
                {([30, 90, 365] as const).map((d) => (
                  <button
                    key={d}
                    onClick={() => setProfitDays(d)}
                    className={`rounded-lg px-2.5 py-1 font-semibold ${
                      profitDays === d ? "bg-slate-900 text-white" : "text-slate-600"
                    }`}
                  >
                    {d}d
                  </button>
                ))}
              </div>
            </div>

            {profitView === "products" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-700">
                    <tr>
                      <th className="py-2 pr-4">Product</th>
                      <th className="py-2 pr-4">Category</th>
                      <th className="py-2 pr-4 text-right">Units</th>
                      <th className="py-2 pr-4 text-right">Revenue</th>
                      <th className="py-2 pr-4 text-right">Cost</th>
                      <th className="py-2 pr-4 text-right">Net Profit</th>
                      <th className="py-2 text-right">Margin %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {profitData.by_product.map((p) => (
                      <tr key={p.product_id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 pr-4">
                          <div className="font-semibold text-slate-900">{p.product_name}</div>
                          <div className="font-mono text-[11px] text-slate-500">{p.sku}</div>
                        </td>
                        <td className="py-2.5 pr-4 text-slate-600">{p.category}</td>
                        <td className="py-2.5 pr-4 text-right text-slate-700">{p.units_sold}</td>
                        <td className="py-2.5 pr-4 text-right text-slate-700">
                          {sym}
                          {p.revenue.toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-4 text-right text-slate-500">
                          {sym}
                          {p.cost.toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-4 text-right font-extrabold text-emerald-700">
                          {sym}
                          {p.net_profit.toLocaleString()}
                        </td>
                        <td className="py-2.5 text-right">
                          <span
                            className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold ${
                              p.margin_pct >= 50
                                ? "bg-emerald-50 text-emerald-700"
                                : p.margin_pct >= 30
                                ? "bg-cyan-50 text-cyan-700"
                                : "bg-amber-50 text-amber-800"
                            }`}
                          >
                            {p.margin_pct}%
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {profitView === "categories" && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-700">
                    <tr>
                      <th className="py-2 pr-4">Category</th>
                      <th className="py-2 pr-4 text-right">Units Sold</th>
                      <th className="py-2 pr-4 text-right">Revenue</th>
                      <th className="py-2 pr-4 text-right">Cost</th>
                      <th className="py-2 pr-4 text-right">Net Profit</th>
                      <th className="py-2 text-right">Margin %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {profitData.by_category.map((c) => (
                      <tr key={c.category}>
                        <td className="py-2.5 pr-4 font-bold text-slate-900">{c.category}</td>
                        <td className="py-2.5 pr-4 text-right text-slate-700">{c.units_sold}</td>
                        <td className="py-2.5 pr-4 text-right text-slate-700">
                          {sym}
                          {c.revenue.toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-4 text-right text-slate-500">
                          {sym}
                          {c.cost.toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-4 text-right font-extrabold text-emerald-700">
                          {sym}
                          {c.net_profit.toLocaleString()}
                        </td>
                        <td className="py-2.5 text-right font-mono font-bold text-indigo-700">{c.margin_pct}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {profitView === "customers" && (
              profitData.by_customer.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500">
                  No customer sales orders recorded in the last {profitDays} days.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-700">
                      <tr>
                        <th className="py-2 pr-4">Customer</th>
                        <th className="py-2 pr-4 text-right">Orders</th>
                        <th className="py-2 pr-4 text-right">Revenue</th>
                        <th className="py-2 pr-4 text-right">Cost</th>
                        <th className="py-2 pr-4 text-right">Net Profit</th>
                        <th className="py-2 text-right">Margin %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {profitData.by_customer.map((c) => (
                        <tr key={c.customer_id}>
                          <td className="py-2.5 pr-4">
                            <div className="font-bold text-slate-900">{c.customer_name}</div>
                            <div className="text-[11px] text-slate-500">{c.email || "—"}</div>
                          </td>
                          <td className="py-2.5 pr-4 text-right text-slate-700">{c.order_count}</td>
                          <td className="py-2.5 pr-4 text-right text-slate-700">
                            {sym}
                            {c.revenue.toLocaleString()}
                          </td>
                          <td className="py-2.5 pr-4 text-right text-slate-500">
                            {sym}
                            {c.cost.toLocaleString()}
                          </td>
                          <td className="py-2.5 pr-4 text-right font-extrabold text-emerald-700">
                            {sym}
                            {c.net_profit.toLocaleString()}
                          </td>
                          <td className="py-2.5 text-right font-mono font-bold text-indigo-700">{c.margin_pct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}
          </div>
        </div>
      )}

      {/* 2. AUTOMATED DAILY / WEEKLY EXECUTIVE SUMMARY DIGEST */}
      {subTab === "digest" && digest && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-950">{digest.period_label}</h2>
              <p className="text-xs text-slate-600">
                1-page executive digest of sales, top 5 movers, low-stock warnings, and pending inbound deliveries
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-1">
                <button
                  onClick={() => setDigestPeriod("daily")}
                  className={`rounded-lg px-3 py-1 font-bold ${
                    digestPeriod === "daily" ? "bg-slate-900 text-white" : "text-slate-600"
                  }`}
                >
                  Daily (24h)
                </button>
                <button
                  onClick={() => setDigestPeriod("weekly")}
                  className={`rounded-lg px-3 py-1 font-bold ${
                    digestPeriod === "weekly" ? "bg-slate-900 text-white" : "text-slate-600"
                  }`}
                >
                  Weekly (7d)
                </button>
              </div>
              <button
                onClick={() => printExecutiveDigest(digest, settings)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 font-bold text-white hover:bg-indigo-500"
              >
                <Printer className="h-3.5 w-3.5" /> Print 1-Page PDF
              </button>
              <button
                onClick={handleSendDigestEmail}
                disabled={sendingEmail}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Mail className="h-3.5 w-3.5" /> {sendingEmail ? "Sending..." : "Email Digest"}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-semibold text-slate-600">Period Sales</div>
              <div className="mt-1 text-lg font-extrabold text-slate-950">
                {sym}
                {digest.kpis.revenue.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-500">{digest.kpis.units_sold} units dispatched</div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
              <div className="text-[11px] font-semibold text-emerald-800">Period Net Profit</div>
              <div className="mt-1 text-lg font-extrabold text-emerald-700">
                {sym}
                {digest.kpis.net_profit.toLocaleString()}
              </div>
              <div className="text-[11px] text-emerald-700">{digest.kpis.margin_pct}% margin</div>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3">
              <div className="text-[11px] font-semibold text-rose-800">Critical Stockouts</div>
              <div className="mt-1 text-lg font-extrabold text-rose-700">{digest.kpis.critical_stockouts}</div>
              <div className="text-[11px] text-rose-700">{digest.kpis.expiring_lots_30d} expiring lots (30d)</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-semibold text-slate-600">Pending Deliveries</div>
              <div className="mt-1 text-lg font-extrabold text-indigo-800">{digest.kpis.pending_deliveries} POs</div>
              <div className="text-[11px] text-slate-500">{digest.kpis.total_movements} movements logged</div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Top 5 Movers */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-700">Top 5 Movers</h3>
              {digest.top_movers.length === 0 ? (
                <div className="text-xs text-slate-500">No sales in this period.</div>
              ) : (
                <div className="space-y-2 text-xs">
                  {digest.top_movers.map((m, idx) => (
                    <div key={m.sku} className="flex items-center justify-between rounded-lg bg-white px-3 py-2 shadow-sm">
                      <span>
                        <strong className="text-indigo-700">#{idx + 1}</strong> {m.product_name}{" "}
                        <span className="font-mono text-[10px] text-slate-400">({m.sku})</span>
                      </span>
                      <span className="font-bold text-slate-900">
                        {m.units_sold}u • {sym}
                        {m.revenue.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Pending Deliveries */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-700">
                Pending Inbound Deliveries
              </h3>
              {digest.pending_deliveries.length === 0 ? (
                <div className="text-xs text-slate-500">No pending purchase orders.</div>
              ) : (
                <div className="space-y-2 text-xs">
                  {digest.pending_deliveries.map((d) => (
                    <div key={d.po_number} className="flex items-center justify-between rounded-lg bg-white px-3 py-2 shadow-sm">
                      <div>
                        <span className="font-mono font-bold text-slate-900">{d.po_number}</span>{" "}
                        <span className="text-slate-600">• {d.supplier_name}</span>
                        <div className="text-[10px] text-slate-500">
                          ETA: {d.expected_date}
                          {d.overdue && <span className="ml-1 font-bold text-rose-600">(OVERDUE)</span>}
                        </div>
                      </div>
                      <span className="font-mono font-bold text-indigo-700">
                        {sym}
                        {d.total_cost.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. SUPPLIER PRICE HISTORY TRACKER */}
      {subTab === "prices" && priceData && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-semibold text-slate-600">Tracked Supplier-SKU Pairs</div>
              <div className="mt-1 text-2xl font-extrabold text-slate-950">{priceData.summary.tracked_pairs}</div>
            </div>
            <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4 shadow-sm">
              <div className="text-xs font-semibold text-rose-800">Supplier Price Hikes Flagged</div>
              <div className="mt-1 text-2xl font-extrabold text-rose-700">
                {priceData.summary.price_hikes_detected}
              </div>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 shadow-sm">
              <div className="text-xs font-semibold text-emerald-800">Price Reductions Spotted</div>
              <div className="mt-1 text-2xl font-extrabold text-emerald-700">
                {priceData.summary.price_drops_detected}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4">
              <h2 className="text-base font-bold text-slate-950">Supplier Price History Tracker</h2>
              <p className="text-xs text-slate-600">
                Compares what each supplier charged on past Purchase Orders and automatically highlights silent price increases
              </p>
            </div>
            {priceData.items.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                No purchase order price history recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-700">
                    <tr>
                      <th className="py-2 pr-4">Trend</th>
                      <th className="py-2 pr-4">Supplier</th>
                      <th className="py-2 pr-4">SKU / Product</th>
                      <th className="py-2 pr-4 text-right">Prev Cost</th>
                      <th className="py-2 pr-4 text-right">Latest Cost</th>
                      <th className="py-2 pr-4 text-right">Change</th>
                      <th className="py-2">PO History</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {priceData.items.map((row) => (
                      <tr
                        key={`${row.supplier_id}-${row.product_id}`}
                        className={row.status === "INCREASED" ? "bg-rose-50/40" : ""}
                      >
                        <td className="py-2.5 pr-4">
                          {row.status === "INCREASED" ? (
                            <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                              <AlertTriangle className="h-3 w-3" /> HIKE +{row.change_pct}%
                            </span>
                          ) : row.status === "DECREASED" ? (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              <TrendingDown className="h-3 w-3" /> DROP {row.change_pct}%
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                              <Minus className="h-3 w-3" /> STABLE
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-4 font-semibold text-slate-900">{row.supplier_name}</td>
                        <td className="py-2.5 pr-4">
                          <div className="font-semibold text-slate-900">{row.product_name}</div>
                          <div className="font-mono text-[11px] text-slate-500">{row.sku}</div>
                        </td>
                        <td className="py-2.5 pr-4 text-right font-mono text-slate-500">
                          {sym}
                          {row.previous_price.toFixed(2)}
                        </td>
                        <td className="py-2.5 pr-4 text-right font-mono font-bold text-slate-950">
                          {sym}
                          {row.latest_price.toFixed(2)}
                        </td>
                        <td
                          className={`py-2.5 pr-4 text-right font-mono font-bold ${
                            row.change_amount > 0
                              ? "text-rose-700"
                              : row.change_amount < 0
                              ? "text-emerald-700"
                              : "text-slate-400"
                          }`}
                        >
                          {row.change_amount > 0
                            ? `+${sym}${row.change_amount.toFixed(2)}`
                            : row.change_amount < 0
                            ? `-${sym}${Math.abs(row.change_amount).toFixed(2)}`
                            : "—"}
                        </td>
                        <td className="py-2.5">
                          <div className="flex flex-wrap gap-1">
                            {row.history.map((h, i) => (
                              <span
                                key={i}
                                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600"
                              >
                                {h.date.slice(5)}: {sym}
                                {h.unit_cost.toFixed(2)}
                              </span>
                            ))}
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
    </div>
  );
}
