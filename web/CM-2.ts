/*! Copyright (c) 2016 Tony Kuzub. All rights reserved. Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). Distribution and reuse, in part or in any form, is strictly frowned upon; usage and permissions: 1@like.audio */
/** CM-2 NOTES: up to five voice lines over a keyboard */
import type { Win } from './engine';
import { VOICES, noteName } from './glide';
import { Z, LABEL, type G } from './kit';

/** The voice lines over a keyboard, MIDI 28 (E1) … 100 (E7) across */
export function drawNotes(g: G, rows: Win[]): void {
  const { ctx, w, h } = g;
  const top = 14, kw = w / (Z.hi - Z.lo);
  const x = (m: number) => (m - Z.lo) * kw;
  for (let m = Math.ceil(Z.lo); m <= Math.floor(Z.hi); m++) {
    const black = [1, 3, 6, 8, 10].includes(m % 12);
    ctx.fillStyle = black ? '#111' : '#e8e4d8';
    ctx.fillRect(x(m - 0.5), 0, kw - 0.4, black ? 8 : 12);
    if (m % 12 === 0) { ctx.fillStyle = g.dim; ctx.fillRect(x(m) - 0.5, top, 1, h - top); }
    // zoomed in far enough, every key carries its name
    if (kw >= 16 && !black) { ctx.fillStyle = g.ink; ctx.font = LABEL; ctx.textAlign = 'center'; ctx.fillText(noteName(m), x(m), top + 9); }
  }
  ctx.lineWidth = 4; ctx.lineCap = 'round';
  for (let v = 0; v < VOICES; v++) {
    ctx.strokeStyle = v % 2 ? g.mark2 : g.mark; // neighbouring lines told apart: ink, red, ink…
    ctx.beginPath();
    let pen = false, prev = NaN;
    rows.forEach((r, k) => {
      const y = top + k * Z.row + Z.row / 2;
      if (y > h) return;
      const m = r.voices[v]!;
      if (isNaN(m)) { pen = false; prev = NaN; return; }
      if (pen && Math.abs(m - prev) <= 2) ctx.lineTo(x(m), y);
      else { ctx.moveTo(x(m), y); ctx.lineTo(x(m), y + 0.5); }
      pen = true; prev = m;
    });
    ctx.stroke();
  }
}
