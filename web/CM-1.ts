/*! Copyright (c) 2016 Tony Kuzub. All rights reserved. Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). Distribution and reuse, in part or in any form, is strictly frowned upon; usage and permissions: 1@like.audio */
/** CM-1 CHORDS: the pitch classes and each chord change; SLOW, a chord guess each 2 s with how likely it is */
import type { Win } from './engine';
import { NOTE_NAMES, chordOdds } from './glide';
import { Z, clamp, LABEL, type G } from './kit';

/** SLOW: windows (0.1 s) a guess */
export const BLOCK = 20;

/** The pitch classes of windows [a, b) summed */
export function sumChroma(h: Win[], a: number, b: number): Float32Array {
  const c = new Float32Array(12);
  for (let i = a; i < b; i++) for (let k = 0; k < 12; k++) c[k] += h[i]!.chroma[k]!;
  return c;
}

/** SLOW: a row each 2 s (on the history's own clock, so rows hold still), newest at the top: the likeliest chord and
 *  its probability as a bar, the next two smaller under it */
export function drawGuesses(g: G, h: Win[], end: number): void {
  const { ctx, w } = g;
  const rowH = Math.max(34, BLOCK * Z.row);
  const last = Math.floor((end - 1) / BLOCK);
  ctx.textBaseline = 'alphabetic';
  for (let b = last, y = 2; b >= 0 && y < g.h; b--, y += rowH) {
    const a = b * BLOCK, z = Math.min(end, a + BLOCK);
    const odds = chordOdds(sumChroma(h, a, z));
    ctx.fillStyle = g.dim; ctx.fillRect(0, y + rowH - 1, w, 1);
    if (!odds.length) { ctx.fillStyle = g.ink; ctx.globalAlpha = 0.4; ctx.font = LABEL; ctx.fillText('—', 6, y + 14); ctx.globalAlpha = 1; continue; }
    odds.forEach((o, i) => {
      const big = i === 0, lh = big ? Math.min(rowH * 0.5, 22) : (rowH - Math.min(rowH * 0.5, 22) - 4) / 2;
      const yy = big ? y + 2 : y + 2 + Math.min(rowH * 0.5, 22) + 2 + (i - 1) * lh;
      const bw = (w - 120) * o.p;
      ctx.fillStyle = g.mark; ctx.globalAlpha = big ? 0.85 : 0.4;
      ctx.fillRect(110, yy + 2, Math.max(1, bw), lh - 4);
      ctx.globalAlpha = big ? 1 : 0.65;
      ctx.fillStyle = g.ink;
      ctx.font = `${big ? 800 : 600} ${Math.round(clamp(lh * 0.8, 8, 18))}px Helvetica Neue, Helvetica, Arial, sans-serif`;
      ctx.textAlign = 'left'; ctx.fillText(o.name, 6, yy + lh * 0.8);
      ctx.font = `600 ${Math.round(clamp(lh * 0.55, 8, 12))}px ui-monospace, monospace`;
      ctx.textAlign = 'right'; ctx.fillText(`${Math.round(o.p * 100)}%`, 104, yy + lh * 0.75);
      ctx.globalAlpha = 1;
    });
  }
  ctx.textAlign = 'left';
}

/** 12 pitch-class columns (C … B) lit by their share; the chord names where they change */
export function drawChords(g: G, rows: Win[]): void {
  const { ctx, w, h } = g;
  const top = 12, cw = (w * 0.62) / 12, lx = cw * 12 + 6;
  ctx.font = LABEL; ctx.textAlign = 'center'; ctx.fillStyle = g.ink;
  NOTE_NAMES.forEach((n, i) => ctx.fillText(n, i * cw + cw / 2, 9));
  rows.forEach((r, k) => {
    const y = top + k * Z.row;
    if (y > h) return;
    let mx = 0;
    for (const v of r.chroma) if (v > mx) mx = v;
    if (mx <= 0) return;
    for (let i = 0; i < 12; i++) {
      const a = r.chroma[i]! / mx;
      if (a < 0.08) continue;
      ctx.fillStyle = g.mark; ctx.globalAlpha = a * a;
      ctx.fillRect(i * cw + 0.5, y, cw - 1, Math.max(2, Z.row));
      ctx.globalAlpha = 1;
    }
  });
  // a chord's name at its newest step; a rule where it began
  ctx.textAlign = 'left'; ctx.font = '700 11px Helvetica Neue, Helvetica, Arial, sans-serif';
  let k = 0;
  while (k < rows.length && top + k * Z.row < h) {
    const c = rows[k]!.chord;
    let j = k;
    while (j + 1 < rows.length && rows[j + 1]!.chord === c) j++;
    if (c) {
      ctx.fillStyle = g.mark; ctx.globalAlpha = 0.12;
      ctx.fillRect(lx - 3, top + k * Z.row, w - lx + 3, (j - k + 1) * Z.row - 1);
      ctx.globalAlpha = 1;
      if ((j - k + 1) * Z.row >= 10) { ctx.fillStyle = g.ink; ctx.fillText(c, lx, top + k * Z.row + 10); }
    }
    k = j + 1;
  }
}
