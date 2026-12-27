"use client";

import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import {
  Camera,
  CameraOff,
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowRightLeft,
  ClipboardCheck,
  CheckCircle2,
  Monitor,
  Search,
} from "lucide-react";
import { api, type Product, type Warehouse } from "@/lib/api";
import { playScanBeep } from "@/lib/barcode";
import { EnivacLogoMark } from "@/components/EnivacLogo";

type MobileAction = "IN" | "OUT" | "TRANSFER" | "COUNT";

interface Props {
  products: Product[];
  warehouses: Warehouse[];
  onExit: () => void;
  onLogged: (msg: string) => void;
}

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}

export function MobileWarehouseMode({ products, warehouses, onExit, onLogged }: Props) {
  const activeWarehouses = useMemo(() => warehouses.filter((w) => !w.is_archived), [warehouses]);
  const [mode, setMode] = useState<MobileAction>("IN");
  const [warehouseId, setWarehouseId] = useState(activeWarehouses[0] ? String(activeWarehouses[0].id) : "");
  const [destWarehouseId, setDestWarehouseId] = useState(
    activeWarehouses[1] ? String(activeWarehouses[1].id) : activeWarehouses[0] ? String(activeWarehouses[0].id) : ""
  );

  const [scanCode, setScanCode] = useState("");
  const [selectedProd, setSelectedProd] = useState<Product | null>(null);
  const [qty, setQty] = useState("1");
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Camera scanner
  const [camOn, setCamOn] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScanRef = useRef<{ code: string; ts: number }>({ code: "", ts: 0 });

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCamOn(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const handleLookup = useCallback(
    async (raw: string) => {
      const cleaned = raw.trim();
      if (!cleaned) return;
      const sku = cleaned.split("|")[0].trim();
      let found = products.find((p) => p.sku.toLowerCase() === sku.toLowerCase()) || null;
      if (!found) {
        try {
          found = await api.lookupProductByCode(cleaned);
        } catch {
          found = null;
        }
      }
      if (!found) {
        playScanBeep(false);
        setSelectedProd(null);
        setStatusMsg({ ok: false, text: `SKU "${sku}" not found` });
        return;
      }
      playScanBeep(true);
      setSelectedProd(found);
      setScanCode(found.sku);
      setStatusMsg(null);
      if (mode === "COUNT") {
        const ws = found.warehouse_stocks.find((w) => String(w.warehouse_id) === warehouseId);
        setQty(String(ws ? ws.quantity_on_hand : 0));
      } else {
        setQty("1");
      }
    },
    [products, mode, warehouseId]
  );

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatusMsg({ ok: false, text: "Camera unavailable here. Tap a SKU or type below." });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setCamOn(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);

      const DetectorCtor = (window as unknown as { BarcodeDetector?: new (opts?: { formats: string[] }) => BarcodeDetectorLike })
        .BarcodeDetector;
      if (!DetectorCtor) {
        setStatusMsg({ ok: false, text: "Live camera active (auto-detect requires Chrome/Edge/Android)." });
        return;
      }
      const detector = new DetectorCtor({
        formats: ["code_128", "ean_13", "upc_a", "qr_code", "code_39"],
      });
      const loop = async () => {
        if (!streamRef.current) return;
        const vid = videoRef.current;
        if (vid && vid.readyState >= 2) {
          try {
            const found = await detector.detect(vid);
            if (found.length > 0 && found[0].rawValue) {
              const code = found[0].rawValue.trim();
              const now = Date.now();
              if (code !== lastScanRef.current.code || now - lastScanRef.current.ts > 2000) {
                lastScanRef.current = { code, ts: now };
                handleLookup(code);
              }
            }
          } catch {
            // ignore
          }
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch {
      setStatusMsg({ ok: false, text: "Camera permission denied." });
      stopCamera();
    }
  };

  const handleConfirm = async () => {
    if (!selectedProd || !warehouseId) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const numQty = Math.max(0, Math.round(Number(qty) || 0));
      if (mode === "COUNT") {
        const res = await api.reconcileCycleCount({
          warehouse_id: Number(warehouseId),
          audit_reason: "Mobile Warehouse Quick Count",
          counts: [{ product_id: selectedProd.id, counted_qty: numQty }],
        });
        playScanBeep(true);
        const msg =
          res.variances_found > 0
            ? `Count saved: ${selectedProd.sku} adjusted by ${res.net_unit_variance > 0 ? `+${res.net_unit_variance}` : res.net_unit_variance}u`
            : `Count matched: ${selectedProd.sku} (${numQty}u)`;
        setStatusMsg({ ok: true, text: msg });
        onLogged(msg);
      } else {
        await api.createMovement({
          product_id: selectedProd.id,
          warehouse_id: Number(warehouseId),
          destination_warehouse_id: mode === "TRANSFER" ? Number(destWarehouseId) : null,
          movement_type: mode,
          quantity: Math.max(1, numQty),
          reference: `MOB-${mode}`,
          notes: "Logged via Mobile Warehouse Mode",
        });
        playScanBeep(true);
        const msg = `${mode}: ${Math.max(1, numQty)}× ${selectedProd.sku}`;
        setStatusMsg({ ok: true, text: msg });
        onLogged(msg);
      }
      setSelectedProd(null);
      setScanCode("");
      setQty("1");
    } catch (err) {
      playScanBeep(false);
      setStatusMsg({ ok: false, text: err instanceof Error ? err.message : "Action failed" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-100 text-slate-950">
      {/* Mobile Top Bar */}
      <header className="flex items-center justify-between bg-black px-4 py-3 text-white shadow-md">
        <div className="flex items-center gap-2.5">
          <EnivacLogoMark size={32} />
          <div>
            <div className="text-sm font-extrabold tracking-tight">Mobile Warehouse Mode</div>
            <div className="text-[10px] text-emerald-400">Scan → Pick → Receive → Count</div>
          </div>
        </div>
        <button
          onClick={() => {
            stopCamera();
            onExit();
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 text-xs font-bold text-white hover:bg-white/25"
        >
          <Monitor className="h-4 w-4" /> Desktop View
        </button>
      </header>

      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col space-y-4 overflow-y-auto p-4">
        {/* 4 Giant Action Tiles */}
        <div className="grid grid-cols-2 gap-2.5">
          {(
            [
              { id: "IN", label: "RECEIVE", sub: "Add to shelf", icon: <ArrowDownToLine className="h-6 w-6" />, active: "bg-emerald-600 text-white border-emerald-700" },
              { id: "OUT", label: "PICK / OUT", sub: "Dispatch order", icon: <ArrowUpFromLine className="h-6 w-6" />, active: "bg-rose-600 text-white border-rose-700" },
              { id: "TRANSFER", label: "TRANSFER", sub: "Move warehouse", icon: <ArrowRightLeft className="h-6 w-6" />, active: "bg-cyan-600 text-white border-cyan-700" },
              { id: "COUNT", label: "QUICK COUNT", sub: "Audit bin qty", icon: <ClipboardCheck className="h-6 w-6" />, active: "bg-indigo-600 text-white border-indigo-700" },
            ] as const
          ).map((tile) => (
            <button
              key={tile.id}
              onClick={() => setMode(tile.id)}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 py-4 shadow-sm transition ${
                mode === tile.id ? tile.active : "border-slate-200 bg-white text-slate-800"
              }`}
            >
              {tile.icon}
              <span className="mt-1.5 text-sm font-extrabold">{tile.label}</span>
              <span className={`text-[10px] ${mode === tile.id ? "text-white/85" : "text-slate-500"}`}>{tile.sub}</span>
            </button>
          ))}
        </div>

        {/* Warehouse Selector */}
        <div className={`grid gap-2.5 ${mode === "TRANSFER" ? "grid-cols-2" : "grid-cols-1"}`}>
          <select
            value={warehouseId}
            onChange={(e) => setWarehouseId(e.target.value)}
            className="rounded-xl border-2 border-slate-200 bg-white px-3 py-3 text-sm font-bold text-slate-900"
          >
            {activeWarehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {mode === "TRANSFER" ? `From: ${w.code}` : `${w.code} — ${w.name}`}
              </option>
            ))}
          </select>
          {mode === "TRANSFER" && (
            <select
              value={destWarehouseId}
              onChange={(e) => setDestWarehouseId(e.target.value)}
              className="rounded-xl border-2 border-slate-200 bg-white px-3 py-3 text-sm font-bold text-slate-900"
            >
              {activeWarehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  To: {w.code}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Giant Camera Scan Button + SKU Input */}
        <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <button
            onClick={camOn ? stopCamera : startCamera}
            className={`flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-extrabold shadow-sm transition ${
              camOn ? "bg-rose-100 text-rose-800" : "bg-slate-950 text-white"
            }`}
          >
            {camOn ? <CameraOff className="h-5 w-5" /> : <Camera className="h-5 w-5" />}
            {camOn ? "Stop Phone Camera" : "Tap to Scan Barcode / QR"}
          </button>

          {camOn && (
            <div className="relative overflow-hidden rounded-xl bg-black">
              <video ref={videoRef} playsInline muted className="h-44 w-full object-cover" />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-20 w-56 rounded-lg border-2 border-cyan-400" />
              </div>
            </div>
          )}

          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
              <input
                value={scanCode}
                onChange={(e) => setScanCode(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleLookup(scanCode)}
                placeholder="Or enter SKU..."
                className="w-full rounded-xl border-2 border-slate-200 py-3 pl-9 pr-3 text-sm font-bold text-slate-950 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <button
              onClick={() => handleLookup(scanCode)}
              className="rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white"
            >
              Find
            </button>
          </div>

          {!selectedProd && products.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {products.slice(0, 6).map((p) => (
                <button
                  key={p.id}
                  onClick={() => handleLookup(p.sku)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs font-bold text-slate-700"
                >
                  {p.sku}
                </button>
              ))}
            </div>
          )}
        </div>

        {statusMsg && (
          <div
            className={`rounded-2xl border px-4 py-3 text-sm font-bold ${
              statusMsg.ok
                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                : "border-rose-300 bg-rose-50 text-rose-800"
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        {/* Active Item Confirmation Card */}
        {selectedProd && (
          <div className="space-y-4 rounded-2xl border-2 border-indigo-300 bg-white p-4 shadow-md">
            <div>
              <span className="rounded bg-indigo-600 px-2 py-0.5 font-mono text-xs font-bold text-white">
                {selectedProd.sku}
              </span>
              <h3 className="mt-1 text-base font-extrabold text-slate-950">{selectedProd.name}</h3>
              <div className="mt-1 text-xs text-slate-600">
                Total Stock: <strong className="text-slate-950">{selectedProd.total_stock}u</strong>
                {selectedProd.warehouse_stocks
                  .filter((w) => String(w.warehouse_id) === warehouseId)
                  .map((w) => (
                    <span key={w.warehouse_id} className="ml-2 font-mono font-bold text-indigo-700">
                      Bin {w.bin_location} ({w.quantity_on_hand}u)
                    </span>
                  ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-xs font-bold uppercase text-slate-600">
                {mode === "COUNT" ? "Physical Shelf Count" : "Quantity"}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setQty(String(Math.max(0, (Number(qty) || 0) - 1)))}
                  className="h-12 w-12 rounded-xl border-2 border-slate-300 bg-slate-50 text-xl font-extrabold"
                >
                  −
                </button>
                <input
                  type="number"
                  min={0}
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="h-12 flex-1 rounded-xl border-2 border-indigo-300 text-center text-xl font-extrabold text-slate-950"
                />
                <button
                  onClick={() => setQty(String((Number(qty) || 0) + 1))}
                  className="h-12 w-12 rounded-xl border-2 border-slate-300 bg-slate-50 text-xl font-extrabold"
                >
                  +
                </button>
              </div>
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {[5, 10, 25, 50].map((n) => (
                  <button
                    key={n}
                    onClick={() => setQty(String((Number(qty) || 0) + n))}
                    className="rounded-lg border border-slate-200 bg-slate-50 py-2 text-xs font-bold text-slate-700"
                  >
                    +{n}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={handleConfirm}
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 py-4 text-base font-extrabold text-white shadow-lg hover:bg-indigo-500 disabled:opacity-50"
            >
              <CheckCircle2 className="h-5 w-5" />
              {busy ? "Saving..." : `Confirm ${mode} (${qty}u)`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
