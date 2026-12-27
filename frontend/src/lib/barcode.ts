import type { PurchaseOrder, SalesOrder } from "@/lib/api";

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
export function printPurchaseOrder(po: PurchaseOrder): void {
  const w = window.open("", "_blank", "width=900,height=720");
  if (!w) return;
  const esc = (s: string) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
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
        <td style="text-align:right">$${it.unit_cost.toFixed(2)}</td>
        <td style="text-align:right;font-weight:600">$${it.line_total.toFixed(2)}</td>
      </tr>`
    )
    .join("");

  w.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${esc(po.po_number)} — Enivac ERP Purchase Order</title>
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
    .total-box { width: 260px; border-top: 2px solid #0f172a; padding-top: 10px; display: flex; justify-content: space-between; font-size: 16px; font-weight: 800; }
    .notes { margin-top: 24px; padding: 12px; background: #f8fafc; border-radius: 8px; font-size: 12px; color: #334155; }
    .footer { margin-top: 40px; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; border-top: 1px solid #e2e8f0; padding-top: 10px; }
    @media print { body { margin: 14mm; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div style="display:flex;align-items:center;gap:10px">${PRINT_LOGO_SVG}<div><div class="brand">ENIVAC ERP</div><div class="sub">Purchase Order Document</div></div></div>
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
    <div class="total-box">
      <span>Grand Total</span>
      <span>$${po.total_cost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
    </div>
  </div>

  ${po.notes ? `<div class="notes"><strong>Notes:</strong> ${esc(po.notes)}</div>` : ""}

  <div class="footer">
    <span>Generated by Enivac ERP</span>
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
export function printSalesInvoice(so: SalesOrder): void {
  const w = window.open("", "_blank", "width=900,height=720");
  if (!w) return;
  const esc = (s: string) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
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
        <td style="text-align:right">$${it.unit_price.toFixed(2)}</td>
        <td style="text-align:right;font-weight:600">$${it.line_total.toFixed(2)}</td>
      </tr>`
    )
    .join("");

  w.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Invoice ${esc(so.so_number)} — Enivac ERP</title>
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
    .total-box { width: 280px; border-top: 2px solid #0f172a; padding-top: 10px; display: flex; justify-content: space-between; font-size: 17px; font-weight: 800; }
    .notes { margin-top: 24px; padding: 12px; background: #f8fafc; border-radius: 8px; font-size: 12px; color: #334155; }
    .footer { margin-top: 40px; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; border-top: 1px solid #e2e8f0; padding-top: 10px; }
    @media print { body { margin: 14mm; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div style="display:flex;align-items:center;gap:10px">${PRINT_LOGO_SVG}<div><div class="brand">ENIVAC ERP</div><div class="sub">Sales Invoice & Dispatch Slip</div></div></div>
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
    <div class="total-box">
      <span>Total Due</span>
      <span>$${so.total_amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
    </div>
  </div>

  ${so.notes ? `<div class="notes"><strong>Notes:</strong> ${esc(so.notes)}</div>` : ""}

  <div class="footer">
    <span>Thank you for your business — Enivac ERP</span>
    <span>Received By: ____________________________</span>
  </div>
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`);
  w.document.close();
}
