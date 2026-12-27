"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  X,
  ScanBarcode,
  Camera,
  CameraOff,
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowRightLeft,
  SlidersHorizontal,
  CheckCircle2,
  Search,
} from "lucide-react";
import { api, type Product, type Warehouse } from "@/lib/api";
import { playScanBeep } from "@/lib/barcode";

interface Props {
  products: Product[];
  warehouses: Warehouse[];
  onClose: () => void;
  onMovementLogged: (msg: string) => void;
}

interface ScanLogItem {
  time: string;
  sku: string;
  name: string;
  type: string;
  qty: number;
  warehouse: string;
}

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}

export function ScannerModal({ products, warehouses, onClose, onMovementLogged }: Props) {
  const activeWarehouses = warehouses.filter((w) => !w.is_archived);
  const [scanInput, setScanInput] = useState("");
  const [matchedProduct, setMatchedProduct] = useState<Product | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [moveType, setMoveType] = useState<"IN" | "OUT" | "TRANSFER" | "ADJUSTMENT">("IN");
  const [warehouseId, setWarehouseId] = useState(activeWarehouses[0] ? String(activeWarehouses[0].id) : "");
  const [destWarehouseId, setDestWarehouseId] = useState(
    activeWarehouses[1] ? String(activeWarehouses[1].id) : activeWarehouses[0] ? String(activeWarehouses[0].id) : ""
  );
  const [quantity, setQuantity] = useState("1");
  const [reference, setReference] = useState("");
  const [continuousMode, setContinuousMode] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [sessionLog, setSessionLog] = useState<ScanLogItem[]>([]);

  // Webcam state
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScanRef = useRef<{ code: string; ts: number }>({ code: "", ts: 0 });
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOn(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const handleLookup = useCallback(
    async (rawCode: string) => {
      const cleaned = rawCode.trim();
      if (!cleaned) return;
      setLookupError(null);

      // Parse QR payload "SKU|WH|BIN" or plain SKU
      const parts = cleaned.split("|");
      const skuPart = parts[0].trim();
      const whCodePart = parts.length >= 2 ? parts[1].trim() : "";

      // Try local match first for zero-latency USB scanning, then backend lookup
      let found: Product | null =
        products.find((p) => p.sku.toLowerCase() === skuPart.toLowerCase()) || null;
      if (!found) {
        try {
          found = await api.lookupProductByCode(cleaned);
        } catch {
          found = null;
        }
      }

      if (!found) {
        playScanBeep(false);
        setMatchedProduct(null);
        setLookupError(`No SKU found matching "${skuPart}".`);
        return;
      }

      playScanBeep(true);
      setMatchedProduct(found);
      setScanInput(found.sku);

      // Auto-select warehouse if encoded in QR or from product's primary warehouse
      if (whCodePart) {
        const wh = activeWarehouses.find((w) => w.code.toLowerCase() === whCodePart.toLowerCase());
        if (wh) setWarehouseId(String(wh.id));
      } else if (found.warehouse_stocks.length > 0 && !warehouseId) {
        setWarehouseId(String(found.warehouse_stocks[0].warehouse_id));
      }
    },
    [products, activeWarehouses, warehouseId]
  );

  const startCamera = async () => {
    setCameraStatus(null);
    const DetectorCtor = (window as unknown as { BarcodeDetector?: new (opts?: { formats: string[] }) => BarcodeDetectorLike })
      .BarcodeDetector;

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStatus("Webcam access is unavailable in this browser context (requires HTTPS or localhost). USB scanner input still works below.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setCameraOn(true);

      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 50);

      if (!DetectorCtor) {
        setCameraStatus(
          "Camera preview active, but native BarcodeDetector is not enabled in this browser (supported in Chrome/Edge/Android). You can still use a USB barcode scanner or type the SKU below."
        );
        return;
      }

      const detector = new DetectorCtor({
        formats: ["code_128", "ean_13", "ean_8", "upc_a", "upc_e", "qr_code", "code_39"],
      });

      const scanLoop = async () => {
        if (!streamRef.current) return;
        const vid = videoRef.current;
        if (vid && vid.readyState >= 2) {
          try {
            const barcodes = await detector.detect(vid);
            if (barcodes.length > 0 && barcodes[0].rawValue) {
              const code = barcodes[0].rawValue.trim();
              const now = Date.now();
              if (code !== lastScanRef.current.code || now - lastScanRef.current.ts > 2000) {
                lastScanRef.current = { code, ts: now };
                handleLookup(code);
              }
            }
          } catch {
            // ignore transient frame decode errors
          }
        }
        rafRef.current = requestAnimationFrame(scanLoop);
      };
      rafRef.current = requestAnimationFrame(scanLoop);
    } catch (err) {
      setCameraStatus(
        err instanceof Error
          ? `Could not access camera: ${err.message}. Use USB scanner input below.`
          : "Camera permission denied."
      );
      stopCamera();
    }
  };

  const handleLogMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchedProduct || !warehouseId) return;
    setSubmitting(true);
    setLookupError(null);
    try {
      const qtyNum = Number(quantity);
      await api.createMovement({
        product_id: matchedProduct.id,
        warehouse_id: Number(warehouseId),
        destination_warehouse_id:
          moveType === "TRANSFER" && destWarehouseId ? Number(destWarehouseId) : null,
        movement_type: moveType,
        quantity: qtyNum,
        reference: reference.trim() || `SCAN-${moveType}`,
        notes: "Logged via Barcode/QR Scanner",
      });
      playScanBeep(true);
      const whName = activeWarehouses.find((w) => String(w.id) === warehouseId)?.code || "";
      setSessionLog((prev) => [
        {
          time: new Date().toLocaleTimeString(),
          sku: matchedProduct.sku,
          name: matchedProduct.name,
          type: moveType,
          qty: qtyNum,
          warehouse: whName,
        },
        ...prev,
      ]);
      onMovementLogged(`Scanned ${matchedProduct.sku}: ${moveType} ${qtyNum} units`);
      if (continuousMode) {
        setScanInput("");
        setMatchedProduct(null);
        setQuantity("1");
        setReference("");
        setTimeout(() => inputRef.current?.focus(), 50);
      } else {
        onClose();
      }
    } catch (err) {
      playScanBeep(false);
      setLookupError(err instanceof Error ? err.message : "Failed to log movement");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white text-slate-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-50 text-cyan-600">
              <ScanBarcode className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-950">Barcode & QR Quick Scanner</h3>
              <p className="text-[11px] text-slate-500">
                Scan with a USB barcode scanner or webcam to look up SKUs & log IN / OUT / TRANSFER instantly
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="rounded-lg p-1 text-slate-600 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* USB Scanner / Manual Input + Webcam Toggle */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                ref={inputRef}
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleLookup(scanInput);
                  }
                }}
                placeholder="Focus here & scan USB barcode, or type SKU + press Enter..."
                className="w-full rounded-xl border-2 border-indigo-200 bg-indigo-50/30 py-2 pl-9 pr-3 text-xs font-semibold text-slate-950 placeholder-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => handleLookup(scanInput)}
              className="rounded-xl bg-indigo-600 px-3.5 py-2 font-semibold text-white hover:bg-indigo-500"
            >
              Lookup
            </button>
            <button
              type="button"
              onClick={cameraOn ? stopCamera : startCamera}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 font-semibold transition ${
                cameraOn
                  ? "border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {cameraOn ? <CameraOff className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5" />}
              {cameraOn ? "Stop Camera" : "Webcam Scan"}
            </button>
          </div>

          {cameraStatus && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
              {cameraStatus}
            </div>
          )}

          {cameraOn && (
            <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-black">
              <video ref={videoRef} playsInline muted className="h-48 w-full object-cover" />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-24 w-64 rounded-xl border-2 border-cyan-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
              </div>
              <div className="absolute bottom-2 left-3 rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-cyan-300">
                Align barcode or QR code inside frame
              </div>
            </div>
          )}

          {lookupError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
              {lookupError}
            </div>
          )}

          {/* Scanned Product Action Card */}
          {matchedProduct ? (
            <form
              onSubmit={handleLogMovement}
              className="space-y-3.5 rounded-2xl border border-indigo-200 bg-indigo-50/30 p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-indigo-100 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-indigo-600 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                      {matchedProduct.sku}
                    </span>
                    <span className="text-sm font-bold text-slate-950">{matchedProduct.name}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1.5 text-[11px] text-slate-600">
                    <span>{matchedProduct.category}</span>
                    <span>•</span>
                    <span>
                      Total Stock: <strong className="text-slate-950">{matchedProduct.total_stock}</strong>
                    </span>
                    {matchedProduct.warehouse_stocks.map((ws) => (
                      <span
                        key={ws.warehouse_id}
                        className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px]"
                      >
                        {ws.warehouse_code}: <strong>{ws.quantity_on_hand}</strong> (Bin {ws.bin_location})
                      </span>
                    ))}
                  </div>
                </div>
                <span className="font-mono text-xs font-bold text-emerald-700">
                  ${matchedProduct.selling_price.toFixed(2)}
                </span>
              </div>

              {/* Movement Type Quick Pills */}
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    { id: "IN", label: "IN (Receive)", icon: <ArrowDownToLine className="h-3.5 w-3.5" />, cls: "border-emerald-500 bg-emerald-50 text-emerald-800" },
                    { id: "OUT", label: "OUT (Pick)", icon: <ArrowUpFromLine className="h-3.5 w-3.5" />, cls: "border-rose-500 bg-rose-50 text-rose-800" },
                    { id: "TRANSFER", label: "TRANSFER", icon: <ArrowRightLeft className="h-3.5 w-3.5" />, cls: "border-cyan-500 bg-cyan-50 text-cyan-800" },
                    { id: "ADJUSTMENT", label: "ADJUST", icon: <SlidersHorizontal className="h-3.5 w-3.5" />, cls: "border-amber-500 bg-amber-50 text-amber-800" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setMoveType(t.id)}
                    className={`flex items-center justify-center gap-1 rounded-xl border py-2 font-bold transition ${
                      moveType === t.id ? t.cls : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {t.icon} {t.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">
                    {moveType === "TRANSFER" ? "From Warehouse" : "Warehouse"}
                  </span>
                  <select
                    value={warehouseId}
                    onChange={(e) => setWarehouseId(e.target.value)}
                    className="input-cls"
                  >
                    {activeWarehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.code} — {w.name}
                      </option>
                    ))}
                  </select>
                </label>

                {moveType === "TRANSFER" ? (
                  <label className="block">
                    <span className="mb-1 block font-semibold text-slate-800">To Warehouse</span>
                    <select
                      value={destWarehouseId}
                      onChange={(e) => setDestWarehouseId(e.target.value)}
                      className="input-cls"
                    >
                      {activeWarehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.code} — {w.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label className="block">
                    <span className="mb-1 block font-semibold text-slate-800">Reference (optional)</span>
                    <input
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                      placeholder="SCAN-001"
                      className="input-cls"
                    />
                  </label>
                )}

                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-800">Quantity</span>
                  <div className="flex gap-1">
                    <input
                      type="number"
                      required
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      className="input-cls text-center font-bold"
                    />
                    {[1, 5, 10].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setQuantity(String((Number(quantity) || 0) + n))}
                        className="rounded-lg border border-slate-300 bg-white px-2 font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        +{n}
                      </button>
                    ))}
                  </div>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="inline-flex items-center gap-2 text-[11px] font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={continuousMode}
                    onChange={(e) => setContinuousMode(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  Continuous scan mode (auto-clear & refocus for next barcode)
                </label>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {submitting ? "Logging..." : `Log ${moveType} Movement`}
                </button>
              </div>
            </form>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center text-slate-500">
              Scan a product barcode or QR code (or pick a quick SKU below) to log stock movements without typing.
              {products.length > 0 && (
                <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                  {products.slice(0, 6).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleLookup(p.sku)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-700 hover:border-indigo-400 hover:text-indigo-700"
                    >
                      {p.sku}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Session Scan Log */}
          {sessionLog.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="mb-2 text-[11px] font-bold uppercase text-slate-600">
                Logged This Session ({sessionLog.length})
              </div>
              <div className="max-h-32 space-y-1.5 overflow-y-auto">
                {sessionLog.map((item, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-[11px] shadow-sm"
                  >
                    <span>
                      <strong className="font-mono text-indigo-700">{item.sku}</strong> — {item.name}
                    </span>
                    <span className="font-semibold text-slate-700">
                      {item.type} ({item.qty}) • {item.warehouse} • {item.time}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
