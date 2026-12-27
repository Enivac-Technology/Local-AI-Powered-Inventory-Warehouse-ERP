"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  ArrowRightLeft,
  DollarSign,
  Sliders,
  Award,
  AlertTriangle,
  CheckCircle2,
  PackageX,
  RefreshCw,
  ArrowRight,
  RotateCcw,
} from "lucide-react";
import {
  api,
  type RebalanceResponse,
  type RebalanceItem,
  type DeadStockResponse,
  type WhatIfResponse,
  type SupplierScorecardItem,
} from "@/lib/api";

interface Props {
  onActionComplete: (msg: string) => void;
}

export function SmarterAIStudio({ onActionComplete }: Props) {
  // 1. Rebalancing
  const [rebalancing, setRebalancing] = useState<RebalanceResponse | null>(null);
  const [transferringId, setTransferringId] = useState<string | null>(null);

  // 2. Dead Stock
  const [deadStockDays, setDeadStockDays] = useState<30 | 60 | 90>(60);
  const [deadStock, setDeadStock] = useState<DeadStockResponse | null>(null);

  // 3. What-If Simulator
  const [demandPct, setDemandPct] = useState(30);
  const [leadTimeMult, setLeadTimeMult] = useState(1.0);
  const [serviceZ, setServiceZ] = useState(1.65);
  const [simResult, setSimResult] = useState<WhatIfResponse | null>(null);
  const [simLoading, setSimLoading] = useState(false);

  // 4. Supplier Scorecard
  const [scorecards, setScorecards] = useState<SupplierScorecardItem[]>([]);
  const [calibrating, setCalibrating] = useState(false);

  const [loading, setLoading] = useState(true);

  const loadStudio = useCallback(async () => {
    setLoading(true);
    try {
      const [reb, ds, sc] = await Promise.all([
        api.getWarehouseRebalancing(),
        api.getDeadStock(deadStockDays),
        api.getSupplierScorecard(),
      ]);
      setRebalancing(reb);
      setDeadStock(ds);
      setScorecards(sc);
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }, [deadStockDays]);

  useEffect(() => {
    loadStudio();
  }, [loadStudio]);

  // Debounced live What-If simulation whenever sliders move
  useEffect(() => {
    const timer = setTimeout(() => {
      setSimLoading(true);
      api
        .runWhatIfSimulation({
          demand_change_pct: demandPct,
          lead_time_multiplier: leadTimeMult,
          service_level_z: serviceZ,
        })
        .then((res) => setSimResult(res))
        .catch(() => {})
        .finally(() => setSimLoading(false));
    }, 180);
    return () => clearTimeout(timer);
  }, [demandPct, leadTimeMult, serviceZ]);

  const handleExecuteTransfer = async (item: RebalanceItem) => {
    const key = `${item.product_id}-${item.source_warehouse_id}-${item.destination_warehouse_id}`;
    setTransferringId(key);
    try {
      await api.executeRebalancing({
        product_id: item.product_id,
        source_warehouse_id: item.source_warehouse_id,
        destination_warehouse_id: item.destination_warehouse_id,
        quantity: item.recommended_transfer_qty,
      });
      onActionComplete(
        `Transferred ${item.recommended_transfer_qty}× ${item.sku} from ${item.source_warehouse_code} → ${item.destination_warehouse_code} (saved $${item.cash_saved.toLocaleString()})`
      );
      await loadStudio();
    } catch (err) {
      onActionComplete(err instanceof Error ? err.message : "Transfer failed");
    } finally {
      setTransferringId(null);
    }
  };

  const handleCalibrate = async (supplierId?: number) => {
    setCalibrating(true);
    try {
      const res = await api.calibrateSuppliers(supplierId);
      setScorecards(res.scorecards);
      onActionComplete(
        res.calibrated_count > 0
          ? `Calibrated ${res.calibrated_count} supplier(s) using real PO delivery performance`
          : "All suppliers are already calibrated"
      );
    } catch (err) {
      onActionComplete(err instanceof Error ? err.message : "Calibration failed");
    } finally {
      setCalibrating(false);
    }
  };

  const needsCalCount = scorecards.filter((s) => s.needs_calibration).length;

  return (
    <div className="space-y-6">
      {/* 1. SMART WAREHOUSE REBALANCING */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-950">
              <ArrowRightLeft className="h-4 w-4 text-cyan-600" />
              Smart Warehouse Rebalancing
            </h2>
            <p className="text-xs text-slate-600">
              Detects low-stock warehouses paired with surplus stock in sibling hubs — transfer internally before issuing a new supplier PO
            </p>
          </div>
          {rebalancing && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-bold text-emerald-800">
                Cash Saved: ${rebalancing.total_cash_saved.toLocaleString()}
              </span>
              <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-700">
                {rebalancing.recommendations.length} Transfer{rebalancing.recommendations.length === 1 ? "" : "s"} ({rebalancing.total_units_rebalanceable}u)
              </span>
            </div>
          )}
        </div>

        {loading && !rebalancing ? (
          <div className="py-8 text-center text-xs text-slate-500">Analyzing multi-warehouse stock balance...</div>
        ) : !rebalancing || rebalancing.recommendations.length === 0 ? (
          <div className="flex items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-5 text-xs text-slate-600">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            All multi-warehouse SKUs are well balanced — no inter-warehouse transfers needed right now.
          </div>
        ) : (
          <div className="space-y-2.5">
            {rebalancing.recommendations.map((rec) => {
              const key = `${rec.product_id}-${rec.source_warehouse_id}-${rec.destination_warehouse_id}`;
              return (
                <div
                  key={key}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          rec.urgency === "CRITICAL"
                            ? "bg-rose-50 text-rose-700 border border-rose-200"
                            : "bg-amber-50 text-amber-700 border border-amber-200"
                        }`}
                      >
                        {rec.urgency}
                      </span>
                      <span className="font-bold text-slate-950">{rec.product_name}</span>
                      <span className="font-mono text-[11px] text-slate-500">({rec.sku})</span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="rounded bg-white px-2 py-0.5 font-semibold text-slate-800 border border-slate-200">
                        {rec.source_warehouse_code}: {rec.source_stock}u (Surplus)
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-cyan-600" />
                      <span className="rounded bg-rose-50 px-2 py-0.5 font-semibold text-rose-800 border border-rose-200">
                        {rec.destination_warehouse_code}: {rec.destination_stock}u (Low)
                      </span>
                      <span className="font-semibold text-emerald-700">
                        Saves ${rec.cash_saved.toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600">{rec.reason}</p>
                  </div>

                  <button
                    onClick={() => handleExecuteTransfer(rec)}
                    disabled={transferringId === key}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-cyan-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-cyan-500 disabled:opacity-50"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" />
                    {transferringId === key
                      ? "Transferring..."
                      : `Transfer ${rec.recommended_transfer_qty}u Now`}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. WHAT-IF SCENARIO SIMULATOR */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-950">
              <Sliders className="h-4 w-4 text-indigo-600" />
              What-If Scenario Simulator
            </h2>
            <p className="text-xs text-slate-600">
              Stress-test demand spikes and supplier lead-time delays to preview stockout risk and working-capital requirements live
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {[
              { label: "Baseline", d: 0, lt: 1.0 },
              { label: "+30% Demand", d: 30, lt: 1.0 },
              { label: "2× Lead Time", d: 0, lt: 2.0 },
              { label: "+30% & 2× LT", d: 30, lt: 2.0 },
            ].map((p) => (
              <button
                key={p.label}
                onClick={() => {
                  setDemandPct(p.d);
                  setLeadTimeMult(p.lt);
                }}
                className={`rounded-lg border px-2.5 py-1 font-semibold transition ${
                  demandPct === p.d && leadTimeMult === p.lt
                    ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {p.label}
              </button>
            ))}
            <button
              onClick={() => {
                setDemandPct(0);
                setLeadTimeMult(1.0);
                setServiceZ(1.65);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-slate-500 hover:bg-slate-50"
              title="Reset sliders"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* Sliders */}
        <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 md:grid-cols-3">
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800">Demand Change</span>
              <span className={`font-mono font-bold ${demandPct > 0 ? "text-rose-700" : demandPct < 0 ? "text-emerald-700" : "text-slate-700"}`}>
                {demandPct > 0 ? `+${demandPct}%` : `${demandPct}%`}
              </span>
            </div>
            <input
              type="range"
              min={-50}
              max={100}
              step={5}
              value={demandPct}
              onChange={(e) => setDemandPct(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-500">
              <span>-50% Slowdown</span>
              <span>0%</span>
              <span>+100% 2× Surge</span>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800">Supplier Lead Time</span>
              <span className={`font-mono font-bold ${leadTimeMult > 1 ? "text-amber-700" : "text-slate-700"}`}>
                {leadTimeMult.toFixed(1)}×
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={3.0}
              step={0.1}
              value={leadTimeMult}
              onChange={(e) => setLeadTimeMult(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-500">
              <span>0.5× Faster</span>
              <span>1.0×</span>
              <span>3.0× Severe Delay</span>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800">Target Service Level</span>
              <span className="font-mono font-bold text-indigo-700">
                {serviceZ === 1.28 ? "90%" : serviceZ === 2.33 ? "99%" : "95%"}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 pt-1">
              {[
                { label: "90%", z: 1.28 },
                { label: "95%", z: 1.65 },
                { label: "99%", z: 2.33 },
              ].map((opt) => (
                <button
                  key={opt.label}
                  onClick={() => setServiceZ(opt.z)}
                  className={`rounded-lg border py-1.5 text-xs font-semibold transition ${
                    serviceZ === opt.z
                      ? "border-indigo-500 bg-indigo-600 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Live Simulation KPIs */}
        {simResult && (
          <div className={`mt-4 space-y-4 transition-opacity ${simLoading ? "opacity-60" : "opacity-100"}`}>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-[11px] font-semibold text-slate-600">Projected Critical SKUs</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-lg font-extrabold text-rose-700">{simResult.simulated.critical_skus}</span>
                  <span className="text-[11px] text-slate-500">
                    (Base: {simResult.baseline.critical_skus}
                    {simResult.deltas.critical_skus !== 0 && (
                      <strong className={simResult.deltas.critical_skus > 0 ? " text-rose-600" : " text-emerald-600"}>
                        {" "}
                        {simResult.deltas.critical_skus > 0 ? `+${simResult.deltas.critical_skus}` : simResult.deltas.critical_skus}
                      </strong>
                    )}
                    )
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-[11px] font-semibold text-slate-600">Newly At-Risk SKUs</div>
                <div className="mt-1 text-lg font-extrabold text-amber-700">
                  {simResult.deltas.newly_at_risk_skus}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-[11px] font-semibold text-slate-600">Projected Working Capital</div>
                <div className="mt-1 text-lg font-extrabold text-indigo-800">
                  ${simResult.simulated.working_capital_required.toLocaleString()}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-[11px] font-semibold text-slate-600">Additional Capital Needed</div>
                <div
                  className={`mt-1 text-lg font-extrabold ${
                    simResult.deltas.working_capital_required > 0 ? "text-rose-700" : "text-emerald-700"
                  }`}
                >
                  {simResult.deltas.working_capital_required >= 0 ? "+" : ""}$
                  {simResult.deltas.working_capital_required.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-700">
                  <tr>
                    <th className="py-2 pr-4">SKU / Product</th>
                    <th className="py-2 pr-4 text-right">Stock</th>
                    <th className="py-2 pr-4 text-right">Days Left (Base → Sim)</th>
                    <th className="py-2 pr-4">Risk Shift</th>
                    <th className="py-2 pr-4 text-right">Sim Order Qty</th>
                    <th className="py-2 text-right">Extra Capital</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {simResult.items.slice(0, 8).map((row) => (
                    <tr key={row.product_id} className={row.risk_worsened ? "bg-rose-50/40" : ""}>
                      <td className="py-2 pr-4 font-semibold text-slate-900">
                        {row.product_name} <span className="font-mono font-normal text-slate-400">({row.sku})</span>
                      </td>
                      <td className="py-2 pr-4 text-right text-slate-700">{row.current_stock}</td>
                      <td className="py-2 pr-4 text-right font-mono">
                        <span className="text-slate-400">
                          {row.baseline_days_left > 365 ? "365+" : `${row.baseline_days_left}d`}
                        </span>{" "}
                        →{" "}
                        <strong className={row.simulated_risk === "CRITICAL" ? "text-rose-600" : "text-slate-900"}>
                          {row.simulated_days_left > 365 ? "365+" : `${row.simulated_days_left}d`}
                        </strong>
                      </td>
                      <td className="py-2 pr-4">
                        <span className="text-[10px] font-bold text-slate-500">{row.baseline_risk}</span>
                        {" → "}
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            row.simulated_risk === "CRITICAL"
                              ? "bg-rose-100 text-rose-800"
                              : row.simulated_risk === "WARNING"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          {row.simulated_risk}
                        </span>
                      </td>
                      <td className="py-2 pr-4 text-right font-semibold text-indigo-700">
                        {row.simulated_order_qty > 0 ? `${row.simulated_order_qty}u` : "—"}
                      </td>
                      <td
                        className={`py-2 text-right font-mono font-bold ${
                          row.delta_capital > 0 ? "text-rose-600" : row.delta_capital < 0 ? "text-emerald-600" : "text-slate-400"
                        }`}
                      >
                        {row.delta_capital > 0
                          ? `+$${row.delta_capital.toLocaleString()}`
                          : row.delta_capital < 0
                          ? `-$${Math.abs(row.delta_capital).toLocaleString()}`
                          : "$0"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* 3. DEAD STOCK & CAPITAL-TIED-UP ANALYZER */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-950">
              <PackageX className="h-4 w-4 text-rose-600" />
              Dead Stock & Capital-Tied-Up Analyzer
            </h2>
            <p className="text-xs text-slate-600">
              Identifies zero-velocity SKUs with trapped working capital and recommends clearance pricing or bundle strategies
            </p>
          </div>
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs">
            {([30, 60, 90] as const).map((d) => (
              <button
                key={d}
                onClick={() => setDeadStockDays(d)}
                className={`rounded-lg px-3 py-1 font-semibold transition ${
                  deadStockDays === d ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {d}+ Days Idle
              </button>
            ))}
          </div>
        </div>

        {deadStock && (
          <>
            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3">
                <div className="text-[11px] font-semibold text-rose-800">Trapped Capital (Cost)</div>
                <div className="mt-1 text-lg font-extrabold text-rose-700">
                  ${deadStock.summary.total_trapped_capital.toLocaleString()}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-[11px] font-semibold text-slate-600">Flagged Dead SKUs</div>
                <div className="mt-1 text-lg font-extrabold text-slate-900">
                  {deadStock.summary.flagged_skus} ({deadStock.summary.total_trapped_units}u)
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-[11px] font-semibold text-slate-600">Retail Value Locked</div>
                <div className="mt-1 text-lg font-extrabold text-slate-900">
                  ${deadStock.summary.total_trapped_retail.toLocaleString()}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                <div className="text-[11px] font-semibold text-emerald-800">Est. Clearance Recovery</div>
                <div className="mt-1 text-lg font-extrabold text-emerald-700">
                  ${deadStock.summary.estimated_clearance_recovery.toLocaleString()}
                </div>
              </div>
            </div>

            {deadStock.items.length === 0 ? (
              <div className="flex items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-5 text-xs text-slate-600">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Zero dead stock found with {deadStockDays}+ days of inactivity!
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-700">
                    <tr>
                      <th className="py-2 pr-4">SKU / Product</th>
                      <th className="py-2 pr-4 text-right">Stock</th>
                      <th className="py-2 pr-4 text-right">Trapped Capital</th>
                      <th className="py-2 pr-4 text-right">Last Sale</th>
                      <th className="py-2 pr-4 text-right">Clearance Target</th>
                      <th className="py-2">Recommended Strategy</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {deadStock.items.map((item) => (
                      <tr key={item.product_id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 pr-4">
                          <div className="font-semibold text-slate-900">{item.product_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {item.sku} • {item.category}
                          </div>
                        </td>
                        <td className="py-2.5 pr-4 text-right font-semibold text-slate-800">{item.total_stock}</td>
                        <td className="py-2.5 pr-4 text-right font-bold text-rose-700">
                          ${item.trapped_capital.toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-4 text-right text-slate-600">
                          {item.last_sale_date || "Never"} ({item.days_since_last_sale}d)
                        </td>
                        <td className="py-2.5 pr-4 text-right">
                          <span className="rounded bg-amber-50 px-2 py-0.5 font-bold text-amber-800">
                            -{item.recommended_discount_pct}% (${item.clearance_price.toFixed(2)})
                          </span>
                        </td>
                        <td className="max-w-sm py-2.5 text-slate-600">{item.strategy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>

      {/* 4. DYNAMIC SUPPLIER SCORECARD */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-950">
              <Award className="h-4 w-4 text-amber-600" />
              Dynamic Supplier Scorecard & Auto-Calibration
            </h2>
            <p className="text-xs text-slate-600">
              Compares PO expected delivery dates vs. actual receipt timestamps to dynamically calibrate lead times & reliability scores
            </p>
          </div>
          <button
            onClick={() => handleCalibrate()}
            disabled={calibrating || needsCalCount === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${calibrating ? "animate-spin" : ""}`} />
            {needsCalCount > 0 ? `Calibrate ${needsCalCount} Supplier${needsCalCount === 1 ? "" : "s"}` : "All Suppliers Calibrated"}
          </button>
        </div>

        {scorecards.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500">
            No active suppliers found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-700">
                <tr>
                  <th className="py-2 pr-4">Grade & Supplier</th>
                  <th className="py-2 pr-4 text-right">POs (Rcvd / Total)</th>
                  <th className="py-2 pr-4 text-right">On-Time Rate</th>
                  <th className="py-2 pr-4 text-right">Lead Time (Cfg → Actual)</th>
                  <th className="py-2 pr-4 text-right">Reliability (Cfg → Rec)</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scorecards.map((s) => (
                  <tr key={s.supplier_id} className="hover:bg-slate-50/80">
                    <td className="py-2.5 pr-4">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center rounded-md font-mono text-xs font-extrabold ${
                            s.grade === "A"
                              ? "bg-emerald-100 text-emerald-800"
                              : s.grade === "B"
                              ? "bg-cyan-100 text-cyan-800"
                              : s.grade === "C"
                              ? "bg-amber-100 text-amber-800"
                              : s.grade === "D"
                              ? "bg-rose-100 text-rose-800"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {s.grade}
                        </span>
                        <div>
                          <div className="font-semibold text-slate-900">{s.supplier_name}</div>
                          <div className="text-[11px] text-slate-500">
                            Spend: ${s.total_spend.toLocaleString()}
                            {s.overdue_open_pos > 0 && (
                              <span className="ml-1.5 font-semibold text-rose-600">
                                • {s.overdue_open_pos} overdue PO
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 pr-4 text-right text-slate-600">
                      {s.received_pos} / {s.total_pos}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-bold">
                      {s.on_time_rate_pct !== null ? (
                        <span
                          className={
                            s.on_time_rate_pct >= 90
                              ? "text-emerald-700"
                              : s.on_time_rate_pct >= 75
                              ? "text-amber-700"
                              : "text-rose-700"
                          }
                        >
                          {s.on_time_rate_pct}%
                        </span>
                      ) : (
                        <span className="text-slate-400">No receipts</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono">
                      {s.configured_lead_time}d →{" "}
                      <strong className={s.recommended_lead_time > s.configured_lead_time ? "text-rose-600" : "text-emerald-700"}>
                        {s.avg_actual_lead_time !== null ? `${s.avg_actual_lead_time}d` : "—"}
                      </strong>
                      {s.needs_calibration && (
                        <div className="text-[10px] text-indigo-600">Rec: {s.recommended_lead_time}d</div>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono">
                      {Math.round(s.configured_reliability * 100)}% →{" "}
                      <strong className="text-slate-900">{Math.round(s.recommended_reliability * 100)}%</strong>
                    </td>
                    <td className="py-2.5 text-right">
                      {s.needs_calibration ? (
                        <button
                          onClick={() => handleCalibrate(s.supplier_id)}
                          disabled={calibrating}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-50 border border-amber-300 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                        >
                          <AlertTriangle className="h-3 w-3" /> Calibrate
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                          <DollarSign className="hidden" />
                          <CheckCircle2 className="h-3.5 w-3.5" /> Synced
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
