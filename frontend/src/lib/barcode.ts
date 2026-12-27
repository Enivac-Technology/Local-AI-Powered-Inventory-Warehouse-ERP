import type {
  PurchaseOrder,
  SalesOrder,
  BusinessSettings,
  PickListResponse,
  ReturnOrderItem,
  ExecutiveSummaryResponse,
} from "@/lib/api";

// ============================================================
// 1. Pure-TypeScript Code 128B Barcode Generator (SVG)
// ============================================================
const CODE128_PATTERNS: string[] = [
  "212222","222122","222221","121223","121322","131222","122213","122312","132212","221213",
  "221312","231212","112232","122132","122231","113222","123122","123221","223211","221132",
  "221231","213212","223112","312131","311222","321122","321221","312212","322112","322211",
  "212123","212321","232121","111323","131123","131321","112313","132113","132311","211313",
  "231113","231311","112133","112331","132131","113123","113321","133121","313121","211331",
  "231131","213113","213311","213131","311123","311321","331121","312113","312311","332111",
  "314111","221411","431111","111224","111422","121124","121421","141122","141221","112214",
  "112412","122114","122411","142112","142211","241211","221114","413111","241112","134111",
  "111242","121142","121241","114212","124112","124211","411212","421112","421211","212141",
  "214121","412121","111143","111341","131141","114113","114311","411113","411311","113141",
  "114131","311141","411131","211412","211214","211232","2331112",
];

export function generateCode128Svg(text: string, height = 44, barWidth = 1.6): string {
  const safe = (text || "SKU").replace(/[^\x20-\x7E]/g, "").slice(0, 48) || "SKU";
  const codes: number[] = [104]; // START B
  for (let i = 0; i < safe.length; i++) {
    codes.push(safe.charCodeAt(i) - 32);
  }
  let checksum = codes[0];
  for (let i = 1; i < codes.length; i++) {
    checksum += codes[i] * i;
  }
  codes.push(checksum % 103);
  codes.push(106); // STOP

  const quiet = 10;
  let x = quiet;
  const rects: string[] = [];
  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code];
    for (let i = 0; i < pattern.length; i++) {
      const w = Number(pattern[i]) * barWidth;
      if (i % 2 === 0) {
        rects.push(`<rect x="${x.toFixed(2)}" y="0" width="${w.toFixed(2)}" height="${height}" fill="#000"/>`);
      }
      x += w;
    }
  }
  const totalWidth = x + quiet;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth.toFixed(1)} ${height}" width="100%" height="${height}" preserveAspectRatio="xMidYMid meet"><rect width="100%" height="100%" fill="#fff"/>${rects.join("")}</svg>`;
}

// ============================================================
// 2. Pure-TypeScript QR Code Generator (Version 1-4, ECC-L, Byte)
// ============================================================
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data: number[], ecCount: number): number[] {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Array<number>(ecCount).fill(0);
  for (const byte of data) {
    const factor = byte ^ res[0];
    res.shift();
    res.push(0);
    for (let i = 0; i < ecCount; i++) {
      res[i] ^= gfMul(gen[i + 1], factor);
    }
  }
  return res;
}

// Version 1..4 ECC-L specs: [size, dataCodewords, ecCodewords, alignmentCoords]
const QR_SPECS: Record<number, { size: number; dataCW: number; ecCW: number; align: number[] }> = {
  1: { size: 21, dataCW: 19, ecCW: 7, align: [] },
  2: { size: 25, dataCW: 34, ecCW: 10, align: [6, 18] },
  3: { size: 29, dataCW: 55, ecCW: 15, align: [6, 22] },
  4: { size: 33, dataCW: 80, ecCW: 20, align: [6, 26] },
};

// Precomputed 15-bit format info for ECC-L (01) and masks 0..7
const FORMAT_BITS_L = [
  0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976,
];

function buildQrMatrix(text: string): boolean[][] {
  const bytes = Array.from(new TextEncoder().encode((text || "SKU").slice(0, 76)));
  let version = 1;
  for (let v = 1; v <= 4; v++) {
    if (bytes.length + 2 <= QR_SPECS[v].dataCW) {
      version = v;
      break;
    }
    version = v;
  }
  const spec = QR_SPECS[version];
  const n = spec.size;

  // Encode bitstream: 0100 (byte mode) + 8-bit length + bytes + terminator
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);
  const maxBits = spec.dataCW * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCW: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    dataCW.push(byte);
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (dataCW.length < spec.dataCW) {
    dataCW.push(padBytes[padIdx % 2]);
    padIdx++;
  }
  const ecCW = rsEncode(dataCW, spec.ecCW);
  const allCW = [...dataCW, ...ecCW];
  const allBits: number[] = [];
  for (const cw of allCW) {
    for (let i = 7; i >= 0; i--) allBits.push((cw >> i) & 1);
  }

  const mat: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));
  const reserved: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));

  const setMod = (r: number, c: number, val: boolean) => {
    if (r >= 0 && r < n && c >= 0 && c < n) {
      mat[r][c] = val;
      reserved[r][c] = true;
    }
  };

  const drawFinder = (tr: number, tc: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = tr + r;
        const cc = tc + c;
        if (rr < 0 || rr >= n || cc < 0 || cc >= n) continue;
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const onBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const inCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        setMod(rr, cc, inOuter && (onBorder || inCenter));
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    setMod(6, i, i % 2 === 0);
    setMod(i, 6, i % 2 === 0);
  }

  // Alignment pattern (version >= 2)
  if (spec.align.length >= 2) {
    const center = spec.align[1];
    for (let r = -2; r <= 2; r++) {
      for (let c = -2; c <= 2; c++) {
        const dark = Math.max(Math.abs(r), Math.abs(c)) !== 1;
        setMod(center + r, center + c, dark);
      }
    }
  }

  // Dark module
  setMod(n - 8, 8, true);

  // Reserve format info cells
  for (let i = 0; i < 9; i++) {
    reserved[8][i] = true;
    reserved[i][8] = true;
  }
  for (let i = n - 8; i < n; i++) {
    reserved[8][i] = true;
    reserved[i][8] = true;
  }

  // Place data bits in zigzag
  let bitIdx = 0;
  let upward = true;
  for (let col = n - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < n; i++) {
      const row = upward ? n - 1 - i : i;
      for (let dx = 0; dx < 2; dx++) {
        const c = col - dx;
        if (!reserved[row][c]) {
          const bit = bitIdx < allBits.length ? allBits[bitIdx++] === 1 : false;
          // Apply mask 0: (row + col) % 2 === 0
          mat[row][c] = (row + c) % 2 === 0 ? !bit : bit;
        }
      }
    }
    upward = !upward;
  }

  // Write format info for ECC-L, mask 0
  const fmt = FORMAT_BITS_L[0];
  const fbit = (i: number) => ((fmt >> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) mat[8][i] = fbit(14 - i);
  mat[8][7] = fbit(8);
  mat[8][8] = fbit(7);
  mat[7][8] = fbit(6);
  for (let i = 0; i <= 5; i++) mat[5 - i][8] = fbit(5 - i);
  for (let i = 0; i < 7; i++) mat[n - 1 - i][8] = fbit(14 - i);
  for (let i = 0; i < 8; i++) mat[8][n - 8 + i] = fbit(7 - i);

  return mat;
}

export function generateQrSvg(text: string, sizePx = 76): string {
  const mat = buildQrMatrix(text);
  const n = mat.length;
  const quiet = 2;
  const total = n + quiet * 2;
  const rects: string[] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (mat[r][c]) {
        rects.push(`<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1" fill="#000"/>`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#fff"/>${rects.join("")}</svg>`;
}

// ============================================================
// 3. Scanner Audio Feedback (Web Audio API)
// ============================================================
export function playScanBeep(success = true): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = success ? 1046.5 : 280;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (success ? 0.09 : 0.22));
  } catch {
    // ignore audio errors
  }
}

const PRINT_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="34" height="34" fill="none"><defs><linearGradient id="pBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#4f46e5"/><stop offset="52%" stop-color="#7c3aed"/><stop offset="100%" stop-color="#06b6d4"/></linearGradient></defs><rect width="64" height="64" rx="16" fill="url(#pBg)"/><path d="M32 13L50 23.2L32 33.4L14 23.2L32 13Z" fill="#ffffff"/><path d="M14 23.2L32 33.4V51.5L14 41.3V23.2Z" fill="#ffffff" fill-opacity="0.28"/><path d="M50 23.2L32 33.4V51.5L50 41.3V23.2Z" fill="#ffffff" fill-opacity="0.5"/><path d="M32 13L50 23.2V41.3L32 51.5L14 41.3V23.2L32 13Z" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"/><circle cx="32" cy="23.2" r="3" fill="#4f46e5"/></svg>`;

// ============================================================
// 4. Printable Purchase Order PDF / HTML View
// ============================================================
export function printPurchaseOrder(po: PurchaseOrder, settings?: BusinessSettings | null): void {
  const w = window.open("", "_blank", "width=900,height=720");
  if (!w) return;
  const esc = (s: string) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  const sym = settings?.currency_symbol || "$";
  const taxRate = settings?.default_tax_rate || 0;
  const taxName = settings?.tax_name || "VAT";
  const companyName = settings?.company_name || "ENIVAC ERP";
  const taxAmt = po.total_cost * (taxRate / 100);
  const grandTotal = po.total_cost + taxAmt;
  const fmt = (n: number) => `${sym}${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const barcode = generateCode128Svg(po.po_number, 38, 1.5);
  const created = po.created_at ? po.created_at.slice(0, 10) : "";
  const expected = po.expected_date ? po.expected_date.slice(0, 10) : "TBD";

  const rowsHtml = po.items
    .map(
      (it, i) => `
      <tr>
        <td>${i + 1}</td>
        <td style="font-family:monospace;font-weight:600">${esc(it.product_sku)}</td>
        <td>${esc(it.product_name)}</td>
        <td style="text-align:right">${it.quantity}</td>
        <td style="text-align:right">${fmt(it.unit_cost)}</td>
        <td style="text-align:right;font-weight:600">${fmt(it.line_total)}</td>
      </tr>`
    )
    .join("");

  w.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${esc(po.po_number)} — ${esc(companyName)} Purchase Order</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 32px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 16px; }
    .brand { font-size: 22px; font-weight: 800; letter-spacing: -0.5px; }
    .sub { font-size: 12px; color: #475569; margin-top: 2px; }
    .po-meta { text-align: right; }
    .po-num { font-size: 20px; font-weight: 800; font-family: monospace; }
    .badge { display: inline-block; padding: 3px 10px; border-radius: 6px; font-size: 11px; font-weight: 700; background: #f1f5f9; border: 1px solid #cbd5e1; margin-top: 4px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-top: 20px; }
    .box { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px 14px; font-size: 13px; }
    .box h4 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; color: #64748b; letter-spacing: 0.5px; }
    table { width: 100%; border-collapse: collapse; margin-top: 24px; font-size: 13px; }
    th { background: #f8fafc; border-bottom: 2px solid #cbd5e1; text-align: left; padding: 9px 10px; font-size: 11px; text-transform: uppercase; color: #475569; }
    td { border-bottom: 1px solid #e2e8f0; padding: 9px 10px; }
    .totals { margin-top: 18px; display: flex; justify-content: flex-end; }
    .totals-stack { width: 280px; font-size: 13px; }
    .trow { display: flex; justify-content: space-between; padding: 4px 0; color: #475569; }
    .total-box { border-top: 2px solid #0f172a; margin-top: 6px; padding-top: 10px; display: flex; justify-content: space-between; font-size: 16px; font-weight: 800; color: #0f172a; }
    .notes { margin-top: 24px; padding: 12px; background: #f8fafc; border-radius: 8px; font-size: 12px; color: #334155; }
    .footer { margin-top: 40px; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; border-top: 1px solid #e2e8f0; padding-top: 10px; }
    @media print { body { margin: 14mm; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div style="display:flex;align-items:center;gap:10px">${PRINT_LOGO_SVG}<div><div class="brand">${esc(companyName)}</div><div class="sub">Purchase Order Document</div></div></div>
      <div style="width:180px;margin-top:8px">${barcode}</div>
    </div>
    <div class="po-meta">
      <div class="po-num">${esc(po.po_number)}</div>
      <div class="badge">${esc(po.status)}</div>
      <div class="sub" style="margin-top:8px">Issued: <strong>${esc(created)}</strong></div>
      <div class="sub">Expected Delivery: <strong>${esc(expected)}</strong></div>
    </div>
  </div>

  <div class="grid">
    <div class="box">
      <h4>Vendor / Supplier</h4>
      <div style="font-weight:700;font-size:15px">${esc(po.supplier_name)}</div>
    </div>
    <div class="box">
      <h4>Ship To Warehouse</h4>
      <div style="font-weight:700;font-size:15px">${esc(po.warehouse_name)}</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:36px">#</th>
        <th>SKU</th>
        <th>Description</th>
        <th style="text-align:right">Qty</th>
        <th style="text-align:right">Unit Cost</th>
        <th style="text-align:right">Line Total</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <div class="totals">
    <div class="totals-stack">
      <div class="trow"><span>Subtotal</span><span>${fmt(po.total_cost)}</span></div>
      ${taxRate > 0 ? `<div class="trow"><span>${esc(taxName)} (${taxRate}%)</span><span>${fmt(taxAmt)}</span></div>` : ""}
      <div class="total-box"><span>Grand Total</span><span>${fmt(grandTotal)}</span></div>
    </div>
  </div>

  ${po.notes ? `<div class="notes"><strong>Notes:</strong> ${esc(po.notes)}</div>` : ""}

  <div class="footer">
    <span>Generated by ${esc(companyName)}</span>
    <span>Authorized Signature: ____________________________</span>
  </div>
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`);
  w.document.close();
}

// ============================================================
// 5. Printable Customer Sales Invoice (PDF / Print)
// ============================================================
export function printSalesInvoice(so: SalesOrder, settings?: BusinessSettings | null): void {
  const w = window.open("", "_blank", "width=900,height=720");
  if (!w) return;
  const esc = (s: string) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  const sym = settings?.currency_symbol || "$";
  const taxRate = settings?.default_tax_rate || 0;
  const taxName = settings?.tax_name || "VAT";
  const companyName = settings?.company_name || "ENIVAC ERP";
  const taxAmt = so.total_amount * (taxRate / 100);
  const grandTotal = so.total_amount + taxAmt;
  const fmt = (n: number) => `${sym}${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const barcode = generateCode128Svg(so.so_number, 38, 1.5);
  const issued = so.created_at ? so.created_at.slice(0, 10) : "";
  const due = so.due_date ? so.due_date.slice(0, 10) : "Upon Receipt";

  const rowsHtml = so.items
    .map(
      (it, i) => `
      <tr>
        <td>${i + 1}</td>
        <td style="font-family:monospace;font-weight:600">${esc(it.product_sku)}</td>
        <td>${esc(it.product_name)}</td>
        <td style="text-align:right">${it.quantity}</td>
        <td style="text-align:right">${fmt(it.unit_price)}</td>
        <td style="text-align:right;font-weight:600">${fmt(it.line_total)}</td>
      </tr>`
    )
    .join("");

  w.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Invoice ${esc(so.so_number)} — ${esc(companyName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 32px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 16px; }
    .brand { font-size: 22px; font-weight: 800; letter-spacing: -0.5px; }
    .sub { font-size: 12px; color: #475569; margin-top: 2px; }
    .meta { text-align: right; }
    .inv-num { font-size: 20px; font-weight: 800; font-family: monospace; }
    .badge { display: inline-block; padding: 3px 10px; border-radius: 6px; font-size: 11px; font-weight: 700; background: #ecfdf5; color: #065f46; border: 1px solid #a7f3d0; margin-top: 4px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-top: 20px; }
    .box { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px 14px; font-size: 13px; }
    .box h4 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; color: #64748b; letter-spacing: 0.5px; }
    table { width: 100%; border-collapse: collapse; margin-top: 24px; font-size: 13px; }
    th { background: #f8fafc; border-bottom: 2px solid #cbd5e1; text-align: left; padding: 9px 10px; font-size: 11px; text-transform: uppercase; color: #475569; }
    td { border-bottom: 1px solid #e2e8f0; padding: 9px 10px; }
    .totals { margin-top: 18px; display: flex; justify-content: flex-end; }
    .totals-stack { width: 280px; font-size: 13px; }
    .trow { display: flex; justify-content: space-between; padding: 4px 0; color: #475569; }
    .total-box { border-top: 2px solid #0f172a; margin-top: 6px; padding-top: 10px; display: flex; justify-content: space-between; font-size: 17px; font-weight: 800; color: #0f172a; }
    .notes { margin-top: 24px; padding: 12px; background: #f8fafc; border-radius: 8px; font-size: 12px; color: #334155; }
    .footer { margin-top: 40px; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; border-top: 1px solid #e2e8f0; padding-top: 10px; }
    @media print { body { margin: 14mm; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div style="display:flex;align-items:center;gap:10px">${PRINT_LOGO_SVG}<div><div class="brand">${esc(companyName)}</div><div class="sub">Sales Invoice & Dispatch Slip</div></div></div>
      <div style="width:180px;margin-top:8px">${barcode}</div>
    </div>
    <div class="meta">
      <div class="inv-num">${esc(so.so_number)}</div>
      <div class="badge">${esc(so.status)}</div>
      <div class="sub" style="margin-top:8px">Invoice Date: <strong>${esc(issued)}</strong></div>
      <div class="sub">Due Date: <strong>${esc(due)}</strong></div>
    </div>
  </div>

  <div class="grid">
    <div class="box">
      <h4>Bill To Customer</h4>
      <div style="font-weight:700;font-size:15px">${esc(so.customer_name)}</div>
      ${so.customer_email ? `<div class="sub">${esc(so.customer_email)}</div>` : ""}
      ${so.customer_address ? `<div class="sub">${esc(so.customer_address)}</div>` : ""}
    </div>
    <div class="box">
      <h4>Fulfilled From Warehouse</h4>
      <div style="font-weight:700;font-size:15px">${esc(so.warehouse_name)} (${esc(so.warehouse_code)})</div>
      ${so.shipped_at ? `<div class="sub">Shipped: ${esc(so.shipped_at.slice(0, 10))}</div>` : ""}
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:36px">#</th>
        <th>SKU</th>
        <th>Item</th>
        <th style="text-align:right">Qty</th>
        <th style="text-align:right">Unit Price</th>
        <th style="text-align:right">Amount</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <div class="totals">
    <div class="totals-stack">
      <div class="trow"><span>Subtotal</span><span>${fmt(so.total_amount)}</span></div>
      ${taxRate > 0 ? `<div class="trow"><span>${esc(taxName)} (${taxRate}%)</span><span>${fmt(taxAmt)}</span></div>` : ""}
      <div class="total-box"><span>Total Due</span><span>${fmt(grandTotal)}</span></div>
    </div>
  </div>

  ${so.notes ? `<div class="notes"><strong>Notes:</strong> ${esc(so.notes)}</div>` : ""}

  <div class="footer">
    <span>Thank you for your business — ${esc(companyName)}</span>
    <span>Received By: ____________________________</span>
  </div>
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`);
  w.document.close();
}

// ============================================================
// 6. Printable Warehouse Pick & Pack List (Sorted by Bin)
// ============================================================
export function printPickList(pickList: PickListResponse, settings?: BusinessSettings | null): void {
  const w = window.open("", "_blank", "width=900,height=720");
  if (!w) return;
  const esc = (s: string) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  const companyName = settings?.company_name || "ENIVAC ERP";
  const barcode = generateCode128Svg(pickList.so_number, 38, 1.5);

  const rowsHtml = pickList.items
    .map(
      (it, idx) => `
      <tr>
        <td style="text-align:center;font-size:18px">☐</td>
        <td><span class="bin">${esc(it.bin_location)}</span></td>
        <td style="font-family:monospace;font-weight:700">${esc(it.sku)}</td>
        <td>
          <div style="font-weight:600">${esc(it.product_name)}</div>
          ${it.fefo_lot ? `<div style="font-size:11px;color:#b45309">FEFO Lot: <strong>${esc(it.fefo_lot)}</strong>${it.fefo_expiry ? ` (Exp: ${esc(it.fefo_expiry)})` : ""}</div>` : ""}
        </td>
        <td style="text-align:right;font-size:16px;font-weight:800">${it.pick_qty}</td>
        <td style="text-align:right;color:#64748b">${it.on_hand_qty}</td>
        <td style="text-align:center;color:#94a3b8">____ / ${it.pick_qty}</td>
      </tr>`
    )
    .join("");

  w.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Pick List ${esc(pickList.so_number)} — ${esc(companyName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 28px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 14px; }
    .brand { font-size: 20px; font-weight: 800; }
    .sub { font-size: 12px; color: #475569; margin-top: 2px; }
    .bin { display: inline-block; background: #e0e7ff; color: #3730a3; border: 1px solid #a5b4fc; border-radius: 6px; padding: 3px 9px; font-family: monospace; font-weight: 800; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 13px; }
    th { background: #f8fafc; border-bottom: 2px solid #cbd5e1; text-align: left; padding: 9px 10px; font-size: 11px; text-transform: uppercase; color: #475569; }
    td { border-bottom: 1px solid #e2e8f0; padding: 10px; vertical-align: middle; }
    .summary { margin-top: 16px; display: flex; justify-content: space-between; font-size: 13px; font-weight: 700; background: #f8fafc; padding: 10px 14px; border-radius: 8px; }
    .signoff { margin-top: 36px; display: grid; grid-template-columns: 1fr 1fr; gap: 24px; font-size: 12px; color: #475569; }
    @media print { body { margin: 12mm; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div style="display:flex;align-items:center;gap:10px">${PRINT_LOGO_SVG}<div><div class="brand">WAREHOUSE PICK & PACK LIST</div><div class="sub">Sorted by Bin Location (A → Z) for single-pass picking</div></div></div>
      <div style="width:180px;margin-top:8px">${barcode}</div>
    </div>
    <div style="text-align:right">
      <div style="font-size:20px;font-weight:800;font-family:monospace">${esc(pickList.so_number)}</div>
      <div class="sub">Warehouse: <strong>${esc(pickList.warehouse_code)} — ${esc(pickList.warehouse_name)}</strong></div>
      <div class="sub">Customer: <strong>${esc(pickList.customer_name)}</strong></div>
      ${pickList.due_date ? `<div class="sub">Due: <strong>${esc(pickList.due_date)}</strong></div>` : ""}
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:40px;text-align:center">Done</th>
        <th>Bin Location</th>
        <th>SKU</th>
        <th>Item / FEFO Lot</th>
        <th style="text-align:right">Pick Qty</th>
        <th style="text-align:right">In Bin</th>
        <th style="text-align:center">Picked</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <div class="summary">
    <span>Total Lines: ${pickList.items.length}</span>
    <span>Total Units to Pick: ${pickList.total_units}</span>
  </div>

  <div class="signoff">
    <div>Picked By: _________________________ Date/Time: __________</div>
    <div>Packed & Verified By: ___________________ Boxes: ______</div>
  </div>
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`);
  w.document.close();
}

// ============================================================
// 7. Printable RMA Credit Note (PDF / Print)
// ============================================================
export function printCreditNote(rma: ReturnOrderItem, settings?: BusinessSettings | null): void {
  const w = window.open("", "_blank", "width=820,height=640");
  if (!w) return;
  const esc = (s: string) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  const sym = settings?.currency_symbol || "$";
  const taxRate = settings?.default_tax_rate || 0;
  const taxName = settings?.tax_name || "VAT";
  const companyName = settings?.company_name || "ENIVAC ERP";
  const taxAmt = rma.credit_amount * (taxRate / 100);
  const totalCredit = rma.credit_amount + taxAmt;
  const fmt = (n: number) => `${sym}${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const barcode = generateCode128Svg(rma.rma_number, 36, 1.5);

  w.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Credit Note ${esc(rma.rma_number)} — ${esc(companyName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 32px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 14px; }
    .brand { font-size: 20px; font-weight: 800; }
    .sub { font-size: 12px; color: #475569; margin-top: 2px; }
    .badge { display: inline-block; padding: 3px 10px; border-radius: 6px; font-size: 11px; font-weight: 700; background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; margin-top: 22px; font-size: 13px; }
    th { background: #f8fafc; border-bottom: 2px solid #cbd5e1; text-align: left; padding: 9px 10px; font-size: 11px; text-transform: uppercase; color: #475569; }
    td { border-bottom: 1px solid #e2e8f0; padding: 10px; }
    .totals { margin-top: 18px; display: flex; justify-content: flex-end; }
    .totals-stack { width: 260px; font-size: 13px; }
    .trow { display: flex; justify-content: space-between; padding: 4px 0; color: #475569; }
    .total-box { border-top: 2px solid #0f172a; margin-top: 6px; padding-top: 10px; display: flex; justify-content: space-between; font-size: 16px; font-weight: 800; color: #0f172a; }
    @media print { body { margin: 14mm; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div style="display:flex;align-items:center;gap:10px">${PRINT_LOGO_SVG}<div><div class="brand">${esc(companyName)}</div><div class="sub">${rma.return_type === "CUSTOMER" ? "Customer Credit Note (RMA)" : "Supplier Debit / Return Note (RMA)"}</div></div></div>
      <div style="width:180px;margin-top:8px">${barcode}</div>
    </div>
    <div style="text-align:right">
      <div style="font-size:20px;font-weight:800;font-family:monospace">${esc(rma.rma_number)}</div>
      <div class="badge">${esc(rma.disposition)}</div>
      <div class="sub" style="margin-top:6px">Date: <strong>${esc(rma.created_at.slice(0, 10))}</strong></div>
      ${rma.reference ? `<div class="sub">Ref: <strong>${esc(rma.reference)}</strong></div>` : ""}
    </div>
  </div>

  <div style="margin-top:18px;font-size:13px">
    <div><strong>${rma.return_type === "CUSTOMER" ? "Customer" : "Supplier"}:</strong> ${esc(rma.party_name)}</div>
    <div class="sub">Warehouse: ${esc(rma.warehouse_name)} (${esc(rma.warehouse_code)}) • Processed by: ${esc(rma.performed_by)}</div>
    ${rma.reason ? `<div class="sub">Reason: ${esc(rma.reason)}</div>` : ""}
  </div>

  <table>
    <thead>
      <tr>
        <th>SKU</th>
        <th>Item</th>
        <th>Disposition</th>
        <th style="text-align:right">Qty</th>
        <th style="text-align:right">Unit Amount</th>
        <th style="text-align:right">Credit</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td style="font-family:monospace;font-weight:700">${esc(rma.product_sku)}</td>
        <td>${esc(rma.product_name)}</td>
        <td><strong>${esc(rma.disposition)}</strong></td>
        <td style="text-align:right">${rma.quantity}</td>
        <td style="text-align:right">${fmt(rma.unit_amount)}</td>
        <td style="text-align:right;font-weight:700">${fmt(rma.credit_amount)}</td>
      </tr>
    </tbody>
  </table>

  <div class="totals">
    <div class="totals-stack">
      <div class="trow"><span>Subtotal Credit</span><span>${fmt(rma.credit_amount)}</span></div>
      ${taxRate > 0 ? `<div class="trow"><span>${esc(taxName)} (${taxRate}%)</span><span>${fmt(taxAmt)}</span></div>` : ""}
      <div class="total-box"><span>Total Credit</span><span>${fmt(totalCredit)}</span></div>
    </div>
  </div>

  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`);
  w.document.close();
}

// ============================================================
// 8. Printable 1-Page Executive Summary Digest (Daily / Weekly)
// ============================================================
export function printExecutiveDigest(
  digest: ExecutiveSummaryResponse,
  settings?: BusinessSettings | null
): void {
  const w = window.open("", "_blank", "width=920,height=740");
  if (!w) return;
  const esc = (s: string) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  const sym = settings?.currency_symbol || "$";
  const company = settings?.company_name || "ENIVAC ERP";
  const fmt = (n: number) => `${sym}${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const k = digest.kpis;

  const moversRows = digest.top_movers
    .map(
      (m, i) => `
      <tr>
        <td>${i + 1}</td>
        <td style="font-family:monospace;font-weight:700">${esc(m.sku)}</td>
        <td>${esc(m.product_name)}</td>
        <td style="text-align:right;font-weight:700">${m.units_sold}</td>
        <td style="text-align:right">${fmt(m.revenue)}</td>
        <td style="text-align:right;color:#047857;font-weight:700">${fmt(m.net_profit)}</td>
      </tr>`
    )
    .join("");

  const lowRows = digest.low_stock_warnings
    .map(
      (r) => `
      <tr>
        <td style="font-family:monospace;font-weight:700">${esc(r.sku)}</td>
        <td>${esc(r.product_name)}</td>
        <td style="text-align:right">${r.current_stock}</td>
        <td style="text-align:right;font-weight:700;color:#b91c1c">${r.days_until_stockout > 365 ? "365+" : `${r.days_until_stockout}d`}</td>
        <td><span class="pill ${r.risk_level === "CRITICAL" ? "crit" : "warn"}">${esc(r.risk_level)}</span></td>
      </tr>`
    )
    .join("");

  const poRows = digest.pending_deliveries
    .map(
      (d) => `
      <tr>
        <td style="font-family:monospace;font-weight:700">${esc(d.po_number)}</td>
        <td>${esc(d.supplier_name)}</td>
        <td>${esc(d.warehouse_name)}</td>
        <td>${esc(d.expected_date)}${d.overdue ? ' <strong style="color:#b91c1c">(OVERDUE)</strong>' : ""}</td>
        <td style="text-align:right;font-weight:700">${fmt(d.total_cost)}</td>
      </tr>`
    )
    .join("");

  w.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${esc(digest.period_label)} — ${esc(company)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 24px; font-size: 12px; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: 12px; }
    .brand { font-size: 18px; font-weight: 800; }
    .sub { font-size: 11px; color: #475569; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 14px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; background: #f8fafc; }
    .kpi-l { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .kpi-v { font-size: 17px; font-weight: 800; margin-top: 4px; }
    h3 { margin: 18px 0 6px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.4px; color: #334155; }
    table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
    th { background: #f1f5f9; border-bottom: 1.5px solid #cbd5e1; text-align: left; padding: 6px 8px; font-size: 10px; text-transform: uppercase; color: #475569; }
    td { border-bottom: 1px solid #e2e8f0; padding: 6px 8px; }
    .pill { padding: 2px 6px; border-radius: 4px; font-size: 9px; font-weight: 800; }
    .crit { background: #fee2e2; color: #991b1b; }
    .warn { background: #fef3c7; color: #92400e; }
    @media print { body { margin: 10mm; } }
  </style>
</head>
<body>
  <div class="header">
    <div style="display:flex;align-items:center;gap:10px">
      ${PRINT_LOGO_SVG}
      <div>
        <div class="brand">${esc(company)} — ${esc(digest.period_label)}</div>
        <div class="sub">Generated ${esc(digest.generated_at.slice(0, 16).replace("T", " "))} UTC</div>
      </div>
    </div>
    <div class="sub" style="text-align:right">
      <div>High Anomalies (30d): <strong>${k.high_anomalies_30d}</strong></div>
      <div>Expiring Lots (30d): <strong>${k.expiring_lots_30d}</strong></div>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi"><div class="kpi-l">Sales Revenue</div><div class="kpi-v">${fmt(k.revenue)}</div></div>
    <div class="kpi"><div class="kpi-l">Net Profit (${k.margin_pct}%)</div><div class="kpi-v" style="color:#047857">${fmt(k.net_profit)}</div></div>
    <div class="kpi"><div class="kpi-l">Units Dispatched</div><div class="kpi-v">${k.units_sold.toLocaleString()}</div></div>
    <div class="kpi"><div class="kpi-l">Critical Stockouts</div><div class="kpi-v" style="color:#b91c1c">${k.critical_stockouts}</div></div>
  </div>

  <h3>Top 5 Movers</h3>
  ${moversRows ? `<table><thead><tr><th>#</th><th>SKU</th><th>Product</th><th style="text-align:right">Units</th><th style="text-align:right">Revenue</th><th style="text-align:right">Net Profit</th></tr></thead><tbody>${moversRows}</tbody></table>` : '<div class="sub">No outbound sales recorded in this period.</div>'}

  <h3>Low-Stock & Reorder Warnings</h3>
  ${lowRows ? `<table><thead><tr><th>SKU</th><th>Product</th><th style="text-align:right">Stock</th><th style="text-align:right">Days Left</th><th>Risk</th></tr></thead><tbody>${lowRows}</tbody></table>` : '<div class="sub">All tracked SKUs are healthy.</div>'}

  <h3>Pending Inbound Deliveries (${digest.pending_deliveries.length})</h3>
  ${poRows ? `<table><thead><tr><th>PO #</th><th>Supplier</th><th>Warehouse</th><th>Expected Date</th><th style="text-align:right">Total</th></tr></thead><tbody>${poRows}</tbody></table>` : '<div class="sub">No pending purchase orders.</div>'}

  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`);
  w.document.close();
}
