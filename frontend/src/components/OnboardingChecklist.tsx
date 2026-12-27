"use client";

import React from "react";
import {
  CheckCircle2,
  Circle,
  Warehouse as WarehouseIcon,
  FileSpreadsheet,
  Tag,
  ShoppingCart,
  X,
  ArrowRight,
  Sparkles,
} from "lucide-react";

interface Props {
  hasWarehouse: boolean;
  hasProducts: boolean;
  hasPrintedLabels: boolean;
  hasOrders: boolean;
  onAddWarehouse: () => void;
  onImportProducts: () => void;
  onPrintLabels: () => void;
  onCreateOrder: () => void;
  onDismiss: () => void;
}

export function OnboardingChecklist({
  hasWarehouse,
  hasProducts,
  hasPrintedLabels,
  hasOrders,
  onAddWarehouse,
  onImportProducts,
  onPrintLabels,
  onCreateOrder,
  onDismiss,
}: Props) {
  const steps = [
    {
      num: 1,
      title: "Add Warehouse",
      desc: "Set up your storage location & capacity",
      done: hasWarehouse,
      actionLabel: "Add Warehouse",
      icon: <WarehouseIcon className="h-4 w-4 text-cyan-600" />,
      onClick: onAddWarehouse,
    },
    {
      num: 2,
      title: "Import Products",
      desc: "Upload a CSV/Excel sheet or add SKUs",
      done: hasProducts,
      actionLabel: "Import / Add SKUs",
      icon: <FileSpreadsheet className="h-4 w-4 text-emerald-600" />,
      onClick: onImportProducts,
    },
    {
      num: 3,
      title: "Print Labels",
      desc: "Generate scannable SKU & bin barcodes",
      done: hasPrintedLabels,
      actionLabel: "Open Label Studio",
      icon: <Tag className="h-4 w-4 text-violet-600" />,
      onClick: onPrintLabels,
    },
    {
      num: 4,
      title: "Create First Order",
      desc: "Build a Purchase Order or Sales Order",
      done: hasOrders,
      actionLabel: "Create Order",
      icon: <ShoppingCart className="h-4 w-4 text-indigo-600" />,
      onClick: onCreateOrder,
    },
  ];

  const completed = steps.filter((s) => s.done).length;
  const pct = Math.round((completed / steps.length) * 100);

  return (
    <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/70 via-white to-cyan-50/40 p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-600" />
            <h2 className="text-sm font-extrabold text-slate-950">Quick Start Setup Guide</h2>
            <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[10px] font-bold text-indigo-800">
              {completed} of {steps.length} Complete ({pct}%)
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            Follow these 4 simple steps to get your warehouse running in minutes
          </p>
        </div>
        <button
          onClick={onDismiss}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-white hover:text-slate-800"
          title="Hide setup checklist"
        >
          Dismiss <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Progress Bar */}
      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
        <div
          className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-cyan-500 transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* 4 Step Cards */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((s) => (
          <div
            key={s.num}
            className={`flex flex-col justify-between rounded-xl border p-3.5 transition ${
              s.done
                ? "border-emerald-200 bg-emerald-50/40"
                : "border-slate-200 bg-white hover:border-indigo-300 shadow-sm"
            }`}
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  {s.done ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <Circle className="h-4 w-4 text-slate-300" />
                  )}
                  {s.num}. {s.title}
                </span>
                {s.icon}
              </div>
              <p className="mt-1.5 text-[11px] text-slate-600">{s.desc}</p>
            </div>
            <button
              onClick={s.onClick}
              className={`mt-3 inline-flex items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                s.done
                  ? "border border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50"
                  : "bg-indigo-600 text-white hover:bg-indigo-500"
              }`}
            >
              {s.done ? "Open Again" : s.actionLabel}
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
