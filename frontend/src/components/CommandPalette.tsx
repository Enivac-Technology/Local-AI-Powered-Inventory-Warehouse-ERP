"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Search,
  Package,
  ShoppingCart,
  Warehouse as WarehouseIcon,
  Zap,
  CornerDownLeft,
  X,
} from "lucide-react";
import type { Product, PurchaseOrder, Warehouse, Supplier } from "@/lib/api";

export interface CommandAction {
  id: string;
  label: string;
  sub?: string;
  group: "Action" | "Navigate" | "Product" | "Purchase Order" | "Warehouse" | "Supplier";
  keywords?: string;
  run: () => void;
}

interface Props {
  open: boolean;
  onClose: () => void;
  products: Product[];
  purchaseOrders: PurchaseOrder[];
  warehouses: Warehouse[];
  suppliers: Supplier[];
  quickActions: CommandAction[];
  onSelectProduct: (sku: string) => void;
  onJumpTab: (tab: string) => void;
}

export function CommandPalette({
  open,
  onClose,
  products,
  purchaseOrders,
  warehouses,
  suppliers,
  quickActions,
  onSelectProduct,
  onJumpTab,
}: Props) {
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const allItems = useMemo<CommandAction[]>(() => {
    const items: CommandAction[] = [...quickActions];

    for (const p of products.slice(0, 40)) {
      items.push({
        id: `prod-${p.id}`,
        label: `${p.sku} — ${p.name}`,
        sub: `${p.category} • Stock: ${p.total_stock}u`,
        group: "Product",
        keywords: `${p.sku} ${p.name} ${p.category}`,
        run: () => onSelectProduct(p.sku),
      });
    }
    for (const po of purchaseOrders.slice(0, 20)) {
      items.push({
        id: `po-${po.id}`,
        label: `${po.po_number} (${po.status})`,
        sub: `${po.supplier_name} → ${po.warehouse_name}`,
        group: "Purchase Order",
        keywords: `${po.po_number} ${po.supplier_name} ${po.status}`,
        run: () => onJumpTab("operations"),
      });
    }
    for (const wh of warehouses) {
      items.push({
        id: `wh-${wh.id}`,
        label: `${wh.code} — ${wh.name}`,
        sub: `${wh.location} • ${wh.total_units}u`,
        group: "Warehouse",
        keywords: `${wh.code} ${wh.name} ${wh.location}`,
        run: () => onJumpTab("operations"),
      });
    }
    for (const s of suppliers) {
      items.push({
        id: `sup-${s.id}`,
        label: s.name,
        sub: `Lead time: ${s.lead_time_days}d`,
        group: "Supplier",
        keywords: `${s.name} ${s.email || ""}`,
        run: () => onJumpTab("operations"),
      });
    }
    return items;
  }, [quickActions, products, purchaseOrders, warehouses, suppliers, onSelectProduct, onJumpTab]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.slice(0, 14);
    return allItems
      .filter((it) => {
        const hay = `${it.label} ${it.sub || ""} ${it.group} ${it.keywords || ""}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 16);
  }, [allItems, query]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  if (!open) return null;

  const execute = (item: CommandAction | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };

  const groupIcon = (g: CommandAction["group"]) => {
    if (g === "Product") return <Package className="h-3.5 w-3.5 text-indigo-600" />;
    if (g === "Purchase Order") return <ShoppingCart className="h-3.5 w-3.5 text-emerald-600" />;
    if (g === "Warehouse") return <WarehouseIcon className="h-3.5 w-3.5 text-cyan-600" />;
    return <Zap className="h-3.5 w-3.5 text-amber-600" />;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-[12vh] backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-slate-200 px-4 py-3">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelectedIdx((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelectedIdx((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                execute(filtered[selectedIdx]);
              } else if (e.key === "Escape") {
                onClose();
              }
            }}
            placeholder="Jump to any SKU, PO, warehouse, tab, or action..."
            className="flex-1 bg-transparent text-sm font-medium text-slate-950 placeholder-slate-400 focus:outline-none"
          />
          <button onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No matching products, orders, or actions for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                onMouseEnter={() => setSelectedIdx(idx)}
                onClick={() => execute(item)}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs transition ${
                  idx === selectedIdx ? "bg-indigo-50 text-indigo-950" : "text-slate-700 hover:bg-slate-50"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {groupIcon(item.group)}
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-950">{item.label}</div>
                    {item.sub && <div className="truncate text-[11px] text-slate-500">{item.sub}</div>}
                  </div>
                </div>
                <span className="ml-2 shrink-0 rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                  {item.group}
                </span>
              </button>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-4 py-2 text-[10px] text-slate-500">
          <span className="inline-flex items-center gap-2">
            <span>↑↓ Navigate</span>
            <span className="inline-flex items-center gap-0.5">
              <CornerDownLeft className="h-3 w-3" /> Open
            </span>
            <span>Esc Close</span>
          </span>
          <span className="font-mono font-semibold text-slate-600">Ctrl + K</span>
        </div>
      </div>
    </div>
  );
}
