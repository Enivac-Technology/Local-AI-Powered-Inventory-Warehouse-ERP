"use client";

import React, { useState, useRef } from "react";
import {
  X,
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  FileDown,
} from "lucide-react";
import { api, downloadFile, type BulkImportResult } from "@/lib/api";

type EntityType = "products" | "stock-counts" | "suppliers";

interface Props {
  initialMode?: "import" | "export";
  initialEntity?: EntityType;
  onClose: () => void;
  onImported: (msg: string) => void;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

export function BulkImportExportModal({
  initialMode = "import",
  initialEntity = "products",
  onClose,
  onImported,
}: Props) {
  const [mode, setMode] = useState<"import" | "export">(initialMode);
  const [entity, setEntity] = useState<EntityType>(initialEntity);
  const [updateExisting, setUpdateExisting] = useState(true);
  const [selectedFile, setSelectedFile] = useState<{ name: string; b64: string } | null>(null);
  const [validation, setValidation] = useState<BulkImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFilePick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setValidation(null);
    setBusy(true);
    try {
      const b64 = await fileToBase64(file);
      setSelectedFile({ name: file.name, b64 });
      const dryRes = await api.bulkImport(entity, {
        filename: file.name,
        content_base64: b64,
        dry_run: true,
        update_existing: updateExisting,
      });
      setValidation(dryRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to parse file");
    } finally {
      setBusy(false);
    }
  };

  const handleRevalidate = async (nextEntity: EntityType, nextUpdateExisting: boolean) => {
    setEntity(nextEntity);
    setUpdateExisting(nextUpdateExisting);
    if (!selectedFile) return;
    setError(null);
    setBusy(true);
    try {
      const dryRes = await api.bulkImport(nextEntity, {
        filename: selectedFile.name,
        content_base64: selectedFile.b64,
        dry_run: true,
        update_existing: nextUpdateExisting,
      });
      setValidation(dryRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Validation failed");
    } finally {
      setBusy(false);
    }
  };

  const handleCommit = async () => {
    if (!selectedFile) return;
    setError(null);
    setBusy(true);
    try {
      const res = await api.bulkImport(entity, {
        filename: selectedFile.name,
        content_base64: selectedFile.b64,
        dry_run: false,
        update_existing: updateExisting,
      });
      onImported(
        `Imported ${res.entity}: ${res.created} created, ${res.updated} updated${
          res.skipped ? `, ${res.skipped} skipped` : ""
        }`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = async (path: string, fallback: string) => {
    setError(null);
    try {
      await downloadFile(path, fallback);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Download failed");
    }
  };

  const requiredColsHint: Record<EntityType, string> = {
    products: "Required: sku, name, category, unit_cost, selling_price. Optional: reorder_point, safety_stock, initial_stock, warehouse_code, bin_location, supplier_name, description.",
    "stock-counts": "Required: sku, warehouse_code, counted_qty. Optional: bin_location, notes. Automatically logs ADJUSTMENT movements for variances.",
    suppliers: "Required: name. Optional: email, phone, lead_time_days, reliability_score (0-1).",
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl border border-slate-200 bg-white text-slate-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <FileSpreadsheet className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-950">CSV / Excel Bulk Import & Reports</h3>
              <p className="text-[11px] text-slate-500">Upload .csv or .xlsx spreadsheets with column validation, or export 1-click ERP reports</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-600 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="flex gap-2 border-b border-slate-100 bg-slate-50/70 px-5 py-2.5">
          <button
            onClick={() => setMode("import")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              mode === "import" ? "bg-indigo-600 text-white shadow-sm" : "bg-white text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Upload className="h-3.5 w-3.5" /> Bulk Import (.csv / .xlsx)
          </button>
          <button
            onClick={() => setMode("export")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              mode === "export" ? "bg-indigo-600 text-white shadow-sm" : "bg-white text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Download className="h-3.5 w-3.5" /> 1-Click Report Exports
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">{error}</div>
          )}

          {mode === "import" ? (
            <>
              {/* Entity & Template Row */}
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { id: "products", label: "Products Catalog" },
                      { id: "stock-counts", label: "Stock Counts" },
                      { id: "suppliers", label: "Suppliers List" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => handleRevalidate(opt.id, updateExisting)}
                      className={`rounded-xl border px-3 py-1.5 font-semibold transition ${
                        entity === opt.id
                          ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() =>
                    handleDownload(`/api/import/template/${entity}`, `enivac_${entity}_template.csv`)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                >
                  <FileDown className="h-3.5 w-3.5 text-indigo-600" /> Download CSV Template
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-600">
                {requiredColsHint[entity]}
              </div>

              {/* Dropzone */}
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleFilePick(e.dataTransfer.files?.[0]);
                }}
                className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/50 px-4 py-7 text-center transition hover:border-indigo-400 hover:bg-indigo-50/30"
              >
                <Upload className="h-7 w-7 text-indigo-500" />
                <div className="mt-2 font-semibold text-slate-900">
                  {selectedFile ? selectedFile.name : "Click to upload or drag & drop a .csv or .xlsx file"}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  We validate every column & row before saving to your database
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx"
                  className="hidden"
                  onChange={(e) => handleFilePick(e.target.files?.[0])}
                />
              </div>

              {entity !== "stock-counts" && (
                <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={updateExisting}
                    onChange={(e) => handleRevalidate(entity, e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  Update existing records if SKU / Supplier name already exists
                </label>
              )}

              {/* Validation Summary */}
              {validation && (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-slate-900">
                      {validation.errors.length === 0 ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-amber-600" />
                      )}
                      Validation Summary ({validation.total_rows} rows)
                    </div>
                    <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                      <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-emerald-700">
                        Create: {validation.created}
                      </span>
                      <span className="rounded-md bg-cyan-50 px-2 py-0.5 text-cyan-700">
                        Update: {validation.updated}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700">
                        Skip/Err: {validation.skipped}
                      </span>
                    </div>
                  </div>

                  {validation.errors.length > 0 && (
                    <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-rose-200 bg-rose-50/70 p-2.5 text-[11px] text-rose-800">
                      {validation.errors.map((err, i) => (
                        <div key={i}>
                          <strong>Row {err.row}</strong> ({err.field}): {err.message}
                        </div>
                      ))}
                    </div>
                  )}

                  {validation.preview.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[11px]">
                        <thead className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase text-slate-600">
                          <tr>
                            {Object.keys(validation.preview[0]).map((col) => (
                              <th key={col} className="px-2 py-1.5">
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {validation.preview.slice(0, 8).map((row, idx) => (
                            <tr key={idx}>
                              {Object.values(row).map((val, cIdx) => (
                                <td key={cIdx} className="px-2 py-1.5 text-slate-700">
                                  {String(val ?? "")}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  onClick={onClose}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCommit}
                  disabled={busy || !validation || validation.valid_rows === 0}
                  className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {busy
                    ? "Processing..."
                    : `Import ${validation?.valid_rows ?? 0} Valid Row${validation?.valid_rows === 1 ? "" : "s"}`}
                </button>
              </div>
            </>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[
                {
                  title: "Inventory Catalog Report",
                  desc: "All active SKUs, warehouse stock breakdown, bin locations, unit cost, retail price, and valuation.",
                  path: "/api/export/inventory",
                  file: "enivac_inventory.csv",
                },
                {
                  title: "Stock Movements Ledger",
                  desc: "Complete audit trail of IN, OUT, TRANSFER, and ADJUSTMENT movements with timestamps & references.",
                  path: "/api/export/ledger",
                  file: "enivac_ledger.csv",
                },
                {
                  title: "AI Reorder & Stockout Report",
                  desc: "30-day Ridge ML demand forecasts, dynamic safety stock, days until stockout, and recommended PO quantities.",
                  path: "/api/export/reorders",
                  file: "enivac_reorders.csv",
                },
                {
                  title: "ABC / XYZ Segmentation Report",
                  desc: "90-day Pareto revenue tiers (A/B/C), demand predictability (X/Y/Z), CV scores, and replenishment strategies.",
                  path: "/api/export/abc-xyz",
                  file: "enivac_abc_xyz.csv",
                },
              ].map((rep) => (
                <div
                  key={rep.path}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                >
                  <div>
                    <div className="font-bold text-slate-900">{rep.title}</div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{rep.desc}</p>
                  </div>
                  <button
                    onClick={() => handleDownload(rep.path, rep.file)}
                    className="mt-3 inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                  >
                    <Download className="h-3.5 w-3.5" /> Export Excel-Ready CSV
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
