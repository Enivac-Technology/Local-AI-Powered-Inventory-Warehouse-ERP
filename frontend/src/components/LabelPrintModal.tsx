"use client";

import React, { useState, useMemo } from "react";
import { X, Printer, Tag, CheckSquare, Square } from "lucide-react";
import type { Product } from "@/lib/api";
import { generateCode128Svg, generateQrSvg } from "@/lib/barcode";

type LabelSize = "thermal_2x1" | "shelf_4x2" | "a4_grid";

interface Props {
  products: Product[];
  initialSelectedIds?: number[];
  onClose: () => void;
}

export function LabelPrintModal({ products, initialSelectedIds, onClose }: Props) {
  const activeProducts = useMemo(() => products.filter((p) => !p.is_archived), [products]);
  const [selectedIds, setSelectedIds] = useState<number[]>(() =>
    initialSelectedIds && initialSelectedIds.length > 0
      ? initialSelectedIds
      : activeProducts.slice(0, 3).map((p) => p.id)
  );
  const [search, setSearch] = useState("");
  const [labelSize, setLabelSize] = useState<LabelSize>("shelf_4x2");
  const [copies, setCopies] = useState(1);
  const [showBarcode, setShowBarcode] = useState(true);
  const [showQr, setShowQr] = useState(true);
  const [showPrice, setShowPrice] = useState(true);
  const [showBin, setShowBin] = useState(true);

  const filtered = activeProducts.filter((p) => {
    const q = search.toLowerCase();
    return !q || p.sku.toLowerCase().includes(q) || p.name.toLowerCase().includes(q);
  });

  const toggleId = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const selectedProducts = activeProducts.filter((p) => selectedIds.includes(p.id));

  const getPrimaryBin = (p: Product) => {
    const first = p.warehouse_stocks[0];
    return {
      whCode: first?.warehouse_code || "WH-01",
      bin: first?.bin_location || "A-01",
    };
  };

  const handlePrint = () => {
    if (selectedProducts.length === 0) return;
    const w = window.open("", "_blank", "width=920,height=740");
    if (!w) return;
    const esc = (s: string) =>
      String(s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

    const cardsHtml: string[] = [];
    for (const p of selectedProducts) {
      const { whCode, bin } = getPrimaryBin(p);
      const qrPayload = `${p.sku}|${whCode}|${bin}`;
      const barcodeSvg = showBarcode ? generateCode128Svg(p.sku, labelSize === "thermal_2x1" ? 28 : 40, 1.4) : "";
      const qrSvg = showQr ? generateQrSvg(qrPayload, labelSize === "thermal_2x1" ? 44 : 68) : "";

      const card = `
        <div class="label ${labelSize}">
          <div class="top">
            <div class="meta">
              <div class="sku">${esc(p.sku)}</div>
              <div class="name">${esc(p.name)}</div>
              <div class="sub">
                ${showBin ? `<span class="bin">BIN: ${esc(whCode)} / ${esc(bin)}</span>` : ""}
                ${showPrice ? `<span class="price">$${p.selling_price.toFixed(2)}</span>` : ""}
              </div>
            </div>
            ${showQr ? `<div class="qr">${qrSvg}</div>` : ""}
          </div>
          ${showBarcode ? `<div class="barcode">${barcodeSvg}</div>` : ""}
        </div>`;

      for (let c = 0; c < Math.max(1, Math.min(copies, 20)); c++) {
        cardsHtml.push(card);
      }
    }

    w.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Enivac ERP — Printable SKU & Bin Labels</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 16px; color: #000; }
    .sheet { display: flex; flex-wrap: wrap; gap: 10px; }
    .sheet.a4_grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .label { border: 1px dashed #64748b; border-radius: 6px; padding: 8px 10px; background: #fff; page-break-inside: avoid; break-inside: avoid; display: flex; flex-direction: column; justify-content: space-between; }
    .label.thermal_2x1 { width: 2.2in; min-height: 1.15in; padding: 5px 7px; }
    .label.shelf_4x2 { width: 3.8in; min-height: 1.85in; }
    .label.a4_grid { width: 100%; min-height: 1.4in; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
    .meta { min-width: 0; flex: 1; }
    .sku { font-family: monospace; font-size: 13px; font-weight: 800; letter-spacing: 0.3px; }
    .thermal_2x1 .sku { font-size: 11px; }
    .name { font-size: 11px; font-weight: 600; margin-top: 2px; line-height: 1.25; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
    .thermal_2x1 .name { font-size: 9px; -webkit-line-clamp: 1; }
    .sub { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; font-size: 10px; font-weight: 700; }
    .bin { background: #f1f5f9; border: 1px solid #94a3b8; border-radius: 4px; padding: 1px 5px; font-family: monospace; }
    .price { color: #0f172a; }
    .qr { flex-shrink: 0; }
    .barcode { margin-top: 6px; width: 100%; }
    @media print {
      body { margin: 6mm; }
      .label { border: 1px solid #cbd5e1; }
    }
  </style>
</head>
<body>
  <div class="sheet ${labelSize}">${cardsHtml.join("")}</div>
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`);
    w.document.close();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-2xl border border-slate-200 bg-white text-slate-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
              <Tag className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-950">Printable SKU & Bin Label Studio</h3>
              <p className="text-[11px] text-slate-500">
                Generate scannable Code 128 barcodes + QR bin labels for thermal printers or A4 sheets
              </p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-600 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-5 text-xs lg:grid-cols-12">
          {/* Left: Product Selector */}
          <div className="flex flex-col space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 lg:col-span-5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">Select SKUs ({selectedIds.length})</span>
              <div className="flex gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setSelectedIds(filtered.map((p) => p.id))}
                  className="font-semibold text-indigo-600 hover:underline"
                >
                  Select all
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="font-semibold text-slate-500 hover:underline"
                >
                  Clear
                </button>
              </div>
            </div>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter SKUs..."
              className="input-cls"
            />
            <div className="max-h-72 flex-1 space-y-1 overflow-y-auto pr-1">
              {filtered.map((p) => {
                const checked = selectedIds.includes(p.id);
                const { whCode, bin } = getPrimaryBin(p);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggleId(p.id)}
                    className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left transition ${
                      checked
                        ? "border-indigo-400 bg-indigo-50/80 text-indigo-950"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {checked ? (
                        <CheckSquare className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                      ) : (
                        <Square className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      )}
                      <span className="truncate">
                        <strong className="font-mono">{p.sku}</strong> — {p.name}
                      </span>
                    </span>
                    <span className="ml-2 shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                      {whCode}/{bin}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Options & Live Preview */}
          <div className="flex flex-col space-y-3 lg:col-span-7">
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-800">Label Format</span>
                <select
                  value={labelSize}
                  onChange={(e) => setLabelSize(e.target.value as LabelSize)}
                  className="input-cls"
                >
                  <option value="shelf_4x2">Shelf / Bin Label (4&quot; × 2&quot;)</option>
                  <option value="thermal_2x1">Compact Thermal (2&quot; × 1&quot;)</option>
                  <option value="a4_grid">A4 Label Sheet (3-Column Grid)</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-800">Copies per SKU</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={copies}
                  onChange={(e) => setCopies(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                  className="input-cls"
                />
              </label>
              <div className="col-span-2 flex flex-wrap gap-4 pt-1 text-[11px] font-medium text-slate-700">
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={showBarcode} onChange={(e) => setShowBarcode(e.target.checked)} />
                  Code 128 Barcode
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={showQr} onChange={(e) => setShowQr(e.target.checked)} />
                  QR Code (SKU|WH|BIN)
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={showBin} onChange={(e) => setShowBin(e.target.checked)} />
                  Bin Location
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} />
                  Selling Price
                </label>
              </div>
            </div>

            {/* Live Label Preview */}
            <div className="flex-1 rounded-xl border border-slate-200 bg-slate-100/70 p-3">
              <div className="mb-2 text-[11px] font-bold uppercase text-slate-600">
                Live Label Preview ({selectedProducts.length * copies} total labels)
              </div>
              {selectedProducts.length === 0 ? (
                <div className="py-12 text-center text-slate-500">Select at least one SKU on the left to preview labels.</div>
              ) : (
                <div className="grid max-h-64 grid-cols-1 gap-2.5 overflow-y-auto sm:grid-cols-2">
                  {selectedProducts.slice(0, 6).map((p) => {
                    const { whCode, bin } = getPrimaryBin(p);
                    const qrSvg = showQr ? generateQrSvg(`${p.sku}|${whCode}|${bin}`, 58) : "";
                    const barSvg = showBarcode ? generateCode128Svg(p.sku, 34, 1.4) : "";
                    return (
                      <div
                        key={p.id}
                        className="rounded-lg border border-dashed border-slate-400 bg-white p-2.5 shadow-sm"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-mono text-xs font-extrabold text-slate-950">{p.sku}</div>
                            <div className="truncate text-[11px] font-semibold text-slate-800">{p.name}</div>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                              {showBin && (
                                <span className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-slate-800">
                                  {whCode} / {bin}
                                </span>
                              )}
                              {showPrice && <span className="text-emerald-700">${p.selling_price.toFixed(2)}</span>}
                            </div>
                          </div>
                          {showQr && (
                            <div
                              className="shrink-0"
                              dangerouslySetInnerHTML={{ __html: qrSvg }}
                            />
                          )}
                        </div>
                        {showBarcode && (
                          <div className="mt-2" dangerouslySetInnerHTML={{ __html: barSvg }} />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3.5 text-xs">
          <span className="text-slate-500">
            Tip: In the print dialog, choose your thermal printer or &ldquo;Save as PDF&rdquo;.
          </span>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-medium text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
            <button
              onClick={handlePrint}
              disabled={selectedProducts.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Printer className="h-3.5 w-3.5" /> Print {selectedProducts.length * copies} Label
              {selectedProducts.length * copies === 1 ? "" : "s"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
