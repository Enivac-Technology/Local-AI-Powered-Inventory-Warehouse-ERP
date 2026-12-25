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
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
          <XAxis
            dataKey="date"
            stroke="#64748b"
            tick={{ fill: "#94a3b8", fontSize: 11 }}
            interval="preserveStartEnd"
          />
          <YAxis stroke="#64748b" tick={{ fill: "#94a3b8", fontSize: 11 }} />
          <Tooltip
            contentStyle={{
              backgroundColor: "#0f172a",
              border: "1px solid #334155",
              borderRadius: "10px",
              color: "#f1f5f9",
              fontSize: "12px",
            }}
          />
          <Legend wrapperStyle={{ fontSize: "12px", color: "#cbd5e1" }} />
          <Bar dataKey="actual" name="Actual Units Sold" fill="#38bdf8" opacity={0.75} radius={[3, 3, 0, 0]} />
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
            stroke="#818cf8"
            strokeWidth={2.5}
            dot={{ r: 2, fill: "#818cf8" }}
            connectNulls
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
