/*! Copyright (c) 2016 Tony Kuzub. All rights reserved. Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). Distribution and reuse, in part or in any form, is strictly frowned upon; usage and permissions: 1@like.audio */
/** CM-5 SPECTRUM: the spectrum now, its peak held, the loudest note marked */
import { BANDS, DB_FLOOR, type Win } from './engine';
import { LABEL, fx, octaveMarks, type G } from './kit';

/** 440 → "440HZ", 4210 → "4.2KHZ" */
export function hzText(hz: number): string {
  return hz >= 10000 ? `${(hz / 1000).toFixed(0)}KHZ` : hz >= 1000 ? `${(hz / 1000).toFixed(1)}KHZ` : `${Math.round(hz)}HZ`;
}

/** CM-5: the spectrum now, filled, and its peak held over the last 3 s; the loudest note marked */
export function drawSpectrum(g: G, rows: Win[]): void {
  const { ctx, w, h } = g;
  const now = rows[0];
  const top = 4, bot = h - 12, ph = bot - top;
  // dB rules every 12 dB, labelled at the right
  ctx.font = LABEL; ctx.textAlign = 'right';
  for (let d = 0; d >= DB_FLOOR; d -= 12) {
    const y = top + (d / DB_FLOOR) * ph;
    ctx.fillStyle = g.dim; ctx.fillRect(0, Math.round(y), w, 1);
    if (d > DB_FLOOR) { ctx.fillStyle = g.ink; ctx.fillText(`${d}`, w - 2, y + 9); }
  }
  octaveMarks(g, top, bot);
  if (!now) return;
  const y = (v: number) => bot - (v / 255) * ph;
  const bx = (b: number) => ((b + 0.5) / BANDS) * w;
  // the held peak: the loudest of each band over the last 30 windows
  const hold = new Uint8Array(BANDS);
  for (const r of rows.slice(0, 30)) for (let b = 0; b < BANDS; b++) if (r.spec[b]! > hold[b]!) hold[b] = r.spec[b]!;
  ctx.beginPath(); ctx.moveTo(0, bot);
  for (let b = 0; b < BANDS; b++) ctx.lineTo(bx(b), y(now.spec[b]!));
  ctx.lineTo(w, bot); ctx.closePath();
  ctx.fillStyle = g.mark; ctx.globalAlpha = 0.35; ctx.fill(); ctx.globalAlpha = 1;
  ctx.strokeStyle = g.mark; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath();
  for (let b = 0; b < BANDS; b++) (b ? ctx.lineTo : ctx.moveTo).call(ctx, bx(b), y(hold[b]!));
  ctx.strokeStyle = g.red; ctx.lineWidth = 1; ctx.stroke();
  if (now.peakHz > 0) { ctx.fillStyle = g.red; ctx.fillRect(Math.round(fx(now.peakHz) * w) - 1, top, 2, ph); }
}
