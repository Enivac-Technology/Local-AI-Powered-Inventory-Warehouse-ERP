"use client";

import React from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import type { ForecastResponse } from "@/lib/api";

interface Props {
  data: ForecastResponse;
  height?: number;
}

export function ForecastChart({ data, height = 300 }: Props) {
  const combined = [
    ...data.history.map((h) => ({
      date: h.date.slice(5),
      actual: h.actual,
      predicted: null as number | null,
      upper: null as number | null,
      lower: null as number | null,
    })),
    ...data.forecast.map((f) => ({
      date: f.date.slice(5),
      actual: null as number | null,
      predicted: f.predicted,
      upper: f.upper,
      lower: f.lower,
    })),
  ];

  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={combined} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="ciFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#6366f1" stopOpacity={0.28} />
              <stop offset="95%" stopColor="#6366f1" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis
            dataKey="date"
            stroke="#64748b"
            tick={{ fill: "#334155", fontSize: 11, fontWeight: 500 }}
            interval="preserveStartEnd"
          />
          <YAxis stroke="#64748b" tick={{ fill: "#334155", fontSize: 11, fontWeight: 500 }} />
          <Tooltip
            contentStyle={{
              backgroundColor: "#ffffff",
              border: "1px solid #cbd5e1",
              borderRadius: "10px",
              color: "#020617",
              fontSize: "12px",
              fontWeight: 500,
              boxShadow: "0 4px 12px rgba(15, 23, 42, 0.08)",
            }}
          />
          <Legend wrapperStyle={{ fontSize: "12px", fontWeight: 600, color: "#1e293b" }} />
          <Bar dataKey="actual" name="Actual Units Sold" fill="#0ea5e9" opacity={0.85} radius={[3, 3, 0, 0]} />
          <Area
            type="monotone"
            dataKey="upper"
            name="90% Upper Bound"
            stroke="none"
            fill="url(#ciFill)"
            connectNulls
          />
          <Line
            type="monotone"
            dataKey="predicted"
            name="ML Forecast (Local Ridge)"
            stroke="#4f46e5"
            strokeWidth={2.5}
            dot={{ r: 2, fill: "#4f46e5" }}
            connectNulls
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
