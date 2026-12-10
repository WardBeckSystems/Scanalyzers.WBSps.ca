/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (1@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/** The parts the SCANALYZERS modules share: the red dot-matrix screen, the zoom, the canvas in the theme's meter face, the log frequency axis */
import { renderDotMatrix } from '../../src/views/xtm/lib/dot-matrix';
import { F_LO, F_HI } from './engine';
import { MIDI_LO, MIDI_HI } from './glide';

const DM_ON = '#ff3b2f', DM_OFF = 'rgba(255, 59, 47, 0.08)';
export const dotMatrix = (text: string, cols = text.length): string => {
  const t = text.slice(0, cols).padEnd(cols);
  return `<svg viewBox="-0.8 -0.8 ${(cols * 6.2 - 1.2 + 1.6).toFixed(1)} 7.6" preserveAspectRatio="xMidYMid meet">${renderDotMatrix(t, 0, 0, 1, DM_ON, DM_OFF)}</svg>`;
};
/** dot-matrix spelling: the font has # and b, not ♯ ♭ */
export const ascii = (s: string) => s.replace(/♯/g, '#').replace(/♭/g, 'b').toUpperCase();

/** the zoom: px a window (0.1 s), the NOTES keys shown, the GUITAR cents either side */
export const Z0 = { row: 2, lo: MIDI_LO - 0.5, hi: MIDI_HI + 0.5, cents: 50 };
export const Z = { ...Z0 };
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** The theme's meter face colours (--sz-*, css/themes/<theme>.css): lettering, the traces, the red, in tune, the grid */
export interface G { ctx: CanvasRenderingContext2D; w: number; h: number; ink: string; mark: string; mark2: string; red: string; ok: string; dim: string }
const tok = (cs: CSSStyleDeclaration, k: string, d: string) => cs.getPropertyValue(k).trim() || d;
/** The canvas at the device's pixels, in CSS pixels; null while it has no size */
export function sized(c: HTMLCanvasElement): G | null {
  const w = c.clientWidth, h = c.clientHeight;
  if (!w || !h) return null;
  const dpr = window.devicePixelRatio || 1;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  const ctx = c.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const cs = getComputedStyle(c);
  return { ctx, w, h, ink: tok(cs, '--sz-label', '#141008'), mark: tok(cs, '--sz-ink', '#141008'), mark2: tok(cs, '--sz-ink2', '#991b1b'),
    red: tok(cs, '--sz-red', '#c1121f'), ok: tok(cs, '--sz-ok', '#15803d'), dim: tok(cs, '--sz-grid', 'rgba(20, 16, 8, 0.28)') };
}

export const LABEL = '600 9px ui-monospace, monospace';

/* ---- CM-5 SPECTRUM, CM-6 WATERFALL, CM-7 ASSAY: the Scanalyzer's Examiner layers (spectrum, waterfall freq, 3d
   spectrum) and its song assay, live. Frequency across on a log scale, F_LO … F_HI, as the Scanalyzer draws it. ---- */

const LOG_SPAN = Math.log(F_HI / F_LO);
/** Hz onto 0 … 1 across */
export const fx = (hz: number) => Math.log(hz / F_LO) / LOG_SPAN;

/** The A of each octave (A1 55 Hz … A9) and its name, the Scanalyzer's axis marks; a rule down the window */
export function octaveMarks(g: G, top: number, bottom: number, labels = true): void {
  const { ctx, w } = g;
  ctx.font = LABEL; ctx.textAlign = 'center';
  for (let o = 1, hz = 55; hz <= F_HI; o++, hz *= 2) {
    const x = fx(hz) * w;
    ctx.fillStyle = g.dim; ctx.fillRect(Math.round(x), top, 1, bottom - top);
    if (labels) { ctx.fillStyle = g.ink; ctx.fillText(`A${o}`, x, bottom + 9); }
  }
}
