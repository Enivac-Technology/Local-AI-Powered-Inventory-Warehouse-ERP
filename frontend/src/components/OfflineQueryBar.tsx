"use client";

import React, { useState } from "react";
import { Sparkles, Search, X, Cpu } from "lucide-react";
import { api, type OfflineQueryResponse } from "@/lib/api";

const SUGGESTIONS = [
  "Which items will run out soon?",
  "Show anomalies",
  "Top revenue products",
  "Warehouse capacity",
  "Slow movers",
];

export function OfflineQueryBar() {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<OfflineQueryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runQuery = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setQuery(trimmed);
    setLoading(true);
    setError(null);
    try {
      const res = await api.askOfflineAI(trimmed);
      setResult(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Query failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runQuery(query);
        }}
        className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 shadow-sm transition focus-within:border-indigo-500 focus-within:bg-white"
      >
        <Sparkles className="h-4 w-4 shrink-0 text-indigo-600" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ask local AI (no API): e.g. 'which items will run out soon?' or 'show anomalies'..."
          className="w-full bg-transparent text-sm font-medium text-slate-950 placeholder-slate-500 focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setResult(null);
              setError(null);
            }}
            className="text-slate-400 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        )}
        <button
          type="submit"
          disabled={loading}
          className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          <Search className="h-3.5 w-3.5" />
          {loading ? "Thinking..." : "Ask"}
        </button>
      </form>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
          <Cpu className="h-3.5 w-3.5 text-emerald-600" />
          100% Offline TF-IDF:
        </span>
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => runQuery(s)}
            className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-xs font-medium text-slate-700 transition hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-800"
          >
            {s}
          </button>
        ))}
      </div>

      {error && (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      {result && (
        <div className="mt-3 rounded-xl border border-indigo-200 bg-white p-4 shadow-lg">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-indigo-700">
                  Intent: {result.intent}
                </span>
                <span className="text-[11px] text-slate-500">
                  Confidence: {Math.round(result.confidence * 100)}%
                </span>
              </div>
              <p className="mt-1.5 text-sm font-medium text-slate-900">{result.summary}</p>
            </div>
            <button
              onClick={() => setResult(null)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {result.items.length > 0 && (
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {result.items.map((item, i) => (
                <div
                  key={i}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-700"
                >
                  <div className="font-semibold text-slate-900">
                    {String(item.product_name || item.warehouse || item.sku || `Result #${i + 1}`)}
                  </div>
                  <div className="mt-1 space-y-0.5 text-[11px] text-slate-500">
                    {item.sku ? <div>SKU: {String(item.sku)}</div> : null}
                    {item.days_until_stockout !== undefined ? (
                      <div>
                        Stock: <strong className="text-slate-900">{String(item.current_stock)}</strong> | Stockout in{" "}
                        <strong className="text-amber-700">{String(item.days_until_stockout)}d</strong>
                      </div>
                    ) : null}
                    {item.recommended_order_qty ? (
                      <div>
                        Suggested PO: <strong className="text-indigo-700">{String(item.recommended_order_qty)} units</strong>
                      </div>
                    ) : null}
                    {item.explanation ? <div className="text-rose-600">{String(item.explanation)}</div> : null}
                    {item.revenue_90d !== undefined ? (
                      <div>
                        90d Rev: <strong className="text-emerald-700">${Number(item.revenue_90d).toLocaleString()}</strong> ({String(item.segment)})
                      </div>
                    ) : null}
                    {item.utilization_pct !== undefined ? (
                      <div>
                        Units: {String(item.units)} / {String(item.capacity)} ({String(item.utilization_pct)}%)
                      </div>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
