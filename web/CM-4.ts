/*! Copyright (c) 2016 Tony Kuzub. All rights reserved. Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). Distribution and reuse, in part or in any form, is strictly frowned upon; usage and permissions: 1@like.audio */
/** CM-4 GUITAR: the tuner (nearest note, cents), the cents history and the chord's shape */
import type { Win } from './engine';
import { noteName } from './glide';
import { parseChord, voicings, windowStart, TUNING, STRING_NAMES, type Frets, type Voicing } from './chords.js';
import { Z, LABEL, type G } from './kit';

export interface Tune { note: string; cents: number; string: number }
/** nearest note and cents; the string when the note is an open string's (E2 A2 D3 G3 B3 E4) */
export function tuning(hz: number): Tune | null {
  if (!(hz > 0)) return null;
  const m = 69 + 12 * Math.log2(hz / 440);
  const r = Math.round(m);
  if (r < 28 || r > 100) return null;
  return { note: noteName(r), cents: Math.round((m - r) * 100), string: TUNING.indexOf(r) };
}

const IN_TUNE = 5;
/** the cents of each step, ±50 across, the in-tune band down the middle */
export function drawCents(g: G, rows: Win[]): void {
  const { ctx, w, h } = g;
  const x = (c: number) => w / 2 + (c / Z.cents) * (w / 2 - 4);
  ctx.fillStyle = g.ok; ctx.globalAlpha = 0.18;
  ctx.fillRect(x(-IN_TUNE), 0, x(IN_TUNE) - x(-IN_TUNE), h);
  ctx.globalAlpha = 1;
  ctx.fillStyle = g.dim;
  const step = Z.cents > 30 ? 25 : Z.cents > 12 ? 10 : 5;
  ctx.font = LABEL; ctx.textAlign = 'center';
  for (let c = -Math.floor(Z.cents / step) * step; c <= Z.cents; c += step) if (c && Math.abs(c) < Z.cents) { ctx.fillStyle = g.dim; ctx.fillRect(x(c), 0, 1, h); ctx.fillStyle = g.ink; ctx.fillText(c > 0 ? `+${c}` : `${c}`, x(c), h - 3); }
  rows.forEach((r, k) => {
    const y = k * Z.row;
    if (y > h) return;
    const t = tuning(r.hz);
    if (!t) return;
    ctx.fillStyle = Math.abs(t.cents) <= IN_TUNE ? g.ok : g.mark;
    ctx.globalAlpha = t.string >= 0 || Math.abs(t.cents) <= IN_TUNE ? 1 : 0.45;
    ctx.fillRect(x(t.cents) - 3, y, 6, Math.max(3, Z.row));
    ctx.globalAlpha = 1;
  });
}

/** the tuner: the six strings (the one sounding lit), a cents scale and its needle */
export function drawTuner(g: G, t: Tune | null): void {
  const { ctx, w, h } = g;
  const sw = w / 6;
  ctx.font = '700 11px Helvetica Neue, Helvetica, Arial, sans-serif'; ctx.textAlign = 'center';
  STRING_NAMES.forEach((s, i) => {
    const on = t?.string === i;
    ctx.fillStyle = on ? (Math.abs(t!.cents) <= IN_TUNE ? g.ok : g.red) : g.dim;
    ctx.beginPath(); ctx.arc(i * sw + sw / 2, 9, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = on ? '#fff' : g.ink;
    ctx.fillText(s, i * sw + sw / 2, 13);
  });
  const y0 = 24, x = (c: number) => w / 2 + (c / 50) * (w / 2 - 6);
  ctx.fillStyle = g.ink; ctx.font = LABEL;
  for (let c = -50; c <= 50; c += 10) {
    const big = c % 50 === 0 || c === 0;
    ctx.fillRect(x(c), y0, 1, big ? 8 : 5);
    if (big) ctx.fillText(c > 0 ? `+${c}` : `${c}`, x(c), h - 2);
  }
  ctx.fillStyle = g.ok; ctx.globalAlpha = 0.3;
  ctx.fillRect(x(-IN_TUNE), y0, x(IN_TUNE) - x(-IN_TUNE), h - y0 - 12);
  ctx.globalAlpha = 1;
  if (t) {
    ctx.fillStyle = Math.abs(t.cents) <= IN_TUNE ? g.ok : g.red;
    ctx.fillRect(x(Math.max(-50, Math.min(50, t.cents))) - 3, y0, 6, h - y0 - 12);
  }
}

const SHAPES = new Map<string, Voicing | undefined>();
/** the chord now as a guitar chord box: its easiest shape (AUDIO.GuitarChordTab's voicings) */
export function drawShape(g: G, chord: string | null): void {
  const { ctx, w, h } = g;
  const c = chord ? parseChord(chord.replace(/♯/g, '#').replace(/♭/g, 'b')) : null;
  let v = chord ? SHAPES.get(chord) : undefined;
  if (c && chord && !SHAPES.has(chord)) { v = voicings(c, c.bassPc, { limit: 1 })[0]; SHAPES.set(chord, v); }
  ctx.font = '700 11px Helvetica Neue, Helvetica, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = g.ink;
  if (!c || !v) { ctx.globalAlpha = 0.4; ctx.fillText(chord ? `${chord}: no shape` : 'no chord', w / 2, h / 2); ctx.globalAlpha = 1; return; }
  const frets: Frets = v.frets;
  const first = windowStart(frets);
  const bx = w * 0.2, bw = w * 0.6, by = 26, bh = h - by - 6, sg = bw / 5, fg = bh / 5;
  ctx.fillText(c.name, w / 2, 11);
  ctx.strokeStyle = g.mark; ctx.lineWidth = 1;
  for (let s = 0; s < 6; s++) { ctx.beginPath(); ctx.moveTo(bx + s * sg, by); ctx.lineTo(bx + s * sg, by + bh); ctx.stroke(); }
  for (let f = 0; f <= 5; f++) { ctx.lineWidth = f === 0 && first === 1 ? 3 : 1; ctx.beginPath(); ctx.moveTo(bx, by + f * fg); ctx.lineTo(bx + bw, by + f * fg); ctx.stroke(); }
  if (first > 1) { ctx.textAlign = 'right'; ctx.font = LABEL; ctx.fillText(`${first}fr`, bx - 4, by + fg / 2 + 3); }
  ctx.textAlign = 'center'; ctx.font = LABEL;
  const low = frets.findIndex((f) => f !== null);
  frets.forEach((f, s) => {
    const sx = bx + s * sg;
    if (f === null) { ctx.fillStyle = g.ink; ctx.fillText('×', sx, by - 3); return; }
    if (f === 0) { ctx.strokeStyle = g.ink; ctx.beginPath(); ctx.arc(sx, by - 6, 3, 0, Math.PI * 2); ctx.stroke(); return; }
    ctx.fillStyle = s === low ? g.red : g.mark;
    ctx.beginPath(); ctx.arc(sx, by + (f - first + 0.5) * fg, Math.min(sg, fg) * 0.32, 0, Math.PI * 2); ctx.fill();
  });
}
