"use client";

import React from "react";
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from "recharts";
import type { CategoryBreakdown } from "@/lib/api";

const COLORS = ["#6366f1", "#06b6d4", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#38bdf8"];

export function CategoryValueChart({ data }: { data: CategoryBreakdown[] }) {
  if (!data || data.length === 0) {
    return (
      <div className="flex h-48 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center text-xs font-medium text-slate-700">
        <p>No category inventory yet</p>
        <p className="mt-1 text-[11px] text-slate-600">Add products to visualize stock value by category</p>
      </div>
    );
  }

  const totalVal = data.reduce((sum, item) => sum + item.inventory_value, 0) || 1;

  return (
    <div className="space-y-4">
      <div className="h-44 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="inventory_value"
              nameKey="category"
              cx="50%"
              cy="50%"
              innerRadius={48}
              outerRadius={72}
              paddingAngle={3}
              stroke="none"
            >
              {data.map((entry, idx) => (
                <Cell key={entry.category} fill={COLORS[idx % COLORS.length]} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value: number) => [`$${Number(value).toLocaleString()}`, "Cost Value"]}
              contentStyle={{
                backgroundColor: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "10px",
                color: "#0f172a",
                fontSize: "12px",
                boxShadow: "0 4px 12px rgba(15, 23, 42, 0.08)",
              }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>

      <div className="space-y-2">
        {data.slice(0, 5).map((item, idx) => {
          const pct = Math.round((item.inventory_value / totalVal) * 100);
          return (
            <div key={item.category} className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 truncate">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: COLORS[idx % COLORS.length] }}
                />
                <span className="truncate font-semibold text-slate-900">{item.category}</span>
                <span className="text-[11px] font-medium text-slate-600">({item.sku_count} SKUs)</span>
              </div>
              <div className="flex items-center gap-2 shrink-0 tabular-nums">
                <span className="font-bold text-slate-950">${item.inventory_value.toLocaleString()}</span>
                <span className="w-8 text-right text-[11px] font-semibold text-slate-700">{pct}%</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
