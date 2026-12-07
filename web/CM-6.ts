/*! Copyright (c) 2016 Tony Kuzub. All rights reserved. Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). Distribution and reuse, in part or in any form, is strictly frowned upon; usage and permissions: 1@like.audio */
/** CM-6 WATERFALL: the spectra down the window in Sunset; 3D, as ridgelines */
import { BANDS, DB_FLOOR, type Win } from './engine';
import { Z, octaveMarks, type G } from './kit';

/** The Scanalyzer's Sunset colour table (Sonic Visualiser): black, violet, red, orange, yellow, white */
const SUNSET: [number, number, number, number][] = [[0, 6, 2, 10], [0.3, 60, 15, 90], [0.55, 179, 32, 74], [0.75, 240, 96, 42], [0.9, 251, 192, 64], [1, 255, 251, 224]];
const LUT = (() => {
  const t = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const v = i / 255;
    let k = 0;
    while (k < SUNSET.length - 2 && v > SUNSET[k + 1]![0]) k++;
    const [a0, r0, g0, b0] = SUNSET[k]!, [a1, r1, g1, b1] = SUNSET[k + 1]!;
    const f = (v - a0) / (a1 - a0);
    t[i * 3] = r0 + (r1 - r0) * f; t[i * 3 + 1] = g0 + (g1 - g0) * f; t[i * 3 + 2] = b0 + (b1 - b0) * f;
  }
  return t;
})();
/** a band's byte onto the table: the bottom 30 dB of the range dark (the Scanalyzer's −80 dB floor) */
const shade = (v: number) => Math.max(0, Math.min(255, Math.round(((v / 255) * -DB_FLOOR - (-DB_FLOOR - 80)) / 80 * 255)));

let wfCanvas: HTMLCanvasElement | null = null;
/** CM-6: the waterfall, newest at the top, a row each 0.1 s (the zoom's row height), in Sunset */
export function drawWaterfall(g: G, rows: Win[]): void {
  const { ctx, w, h } = g;
  const n = Math.min(rows.length, Math.ceil(h / Z.row));
  ctx.fillStyle = `rgb(${SUNSET[0]![1]}, ${SUNSET[0]![2]}, ${SUNSET[0]![3]})`; ctx.fillRect(0, 0, w, h);
  if (n) {
    wfCanvas ??= document.createElement('canvas');
    if (wfCanvas.width !== BANDS || wfCanvas.height !== n) { wfCanvas.width = BANDS; wfCanvas.height = n; }
    const oc = wfCanvas.getContext('2d')!;
    const img = oc.createImageData(BANDS, n);
    for (let r = 0; r < n; r++) {
      const sp = rows[r]!.spec;
      for (let b = 0; b < BANDS; b++) {
        const i = (r * BANDS + b) * 4, c = shade(sp[b]!) * 3;
        img.data[i] = LUT[c]!; img.data[i + 1] = LUT[c + 1]!; img.data[i + 2] = LUT[c + 2]!; img.data[i + 3] = 255;
      }
    }
    oc.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(wfCanvas, 0, 0, BANDS, n, 0, 0, w, n * Z.row);
  }
  ctx.globalAlpha = 0.5; octaveMarks({ ...g, dim: 'rgba(255,255,255,0.25)', ink: '#fff' }, 0, h - 11); ctx.globalAlpha = 1;
}

/** CM-6 3D: the spectra as ridgelines (the Scanalyzer's 3d spectrum), the newest at the front (bottom), each hiding
 *  what is behind it, coloured along Sunset by how recent */
export function drawRidges(g: G, rows: Win[]): void {
  const { ctx, w, h } = g;
  const bg = `rgb(${SUNSET[0]![1]}, ${SUNSET[0]![2]}, ${SUNSET[0]![3]})`;
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  const LINES = 32, step = Math.max(1, Math.round(4 / Math.max(0.5, Z.row / 2)));
  const depth = (h - 30) / LINES, amp = h * 0.32;
  for (let i = LINES - 1; i >= 0; i--) {
    const r = rows[i * step];
    if (!r) continue;
    const base = h - 14 - i * depth, inset = (i / LINES) * w * 0.12;
    const x = (b: number) => inset + ((b + 0.5) / BANDS) * (w - 2 * inset);
    ctx.beginPath(); ctx.moveTo(inset, base);
    for (let b = 0; b < BANDS; b++) ctx.lineTo(x(b), base - (shade(r.spec[b]!) / 255) * amp);
    ctx.lineTo(w - inset, base); ctx.closePath();
    ctx.fillStyle = bg; ctx.fill();
    const c = Math.round(255 * (1 - i / LINES) * 0.85 + 30) * 3;
    ctx.strokeStyle = `rgb(${LUT[c]}, ${LUT[c + 1]}, ${LUT[c + 2]})`; ctx.lineWidth = i ? 1 : 1.6; ctx.stroke();
  }
  ctx.globalAlpha = 0.5; octaveMarks({ ...g, dim: 'rgba(255,255,255,0)', ink: '#fff' }, h - 12, h - 11); ctx.globalAlpha = 1;
}
