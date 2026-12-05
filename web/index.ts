/*! Copyright (c) 2026 Ward-Beck Systems (Ward-Beck.com - Ward-Beck.ca). All rights reserved. */
/**
 * SCANALYZERS: the Scanalyzer's song analyzer (APK.audio SCANALYZER.Like.audio, Song Glide) as a rack, live,
 * on what the XTM meters. Song Glide's rows each get a module, and the guitar tuner one more (a rack of ten):
 *   CM-1 CHORDS  3 units  the key, the chord now; history: the 12 pitch classes and each chord change
 *   CM-2 NOTES   3 units  the sounding notes; history: up to five voice lines over a keyboard
 *   CM-3 RHYTHM  2 units  the tempo and the beat in the bar; history: the attacks, beats and bars
 *   CM-4 GUITAR  2 units  the tuner (nearest note, cents) and the chord's shape; history: the cents
 * SLOW on CM-1 (user, 2026-12-04: "a slower version or less detailed drawing one … with a probability"): the
 * history a chord guess each 2 s (the windows' pitch classes summed), the likeliest three and how likely each is.
 * Each history runs down from the top (newest), 0.1 s a step; the wheel goes back through 5 minutes,
 * Ctrl+wheel (a trackpad pinch) zooms: time on all four together, and across NOTES (the keys) and the
 * GUITAR cents about the pointer; a double-click comes back to now, unzoomed. The analysis is engine.ts / glide.ts.
 */
import { audio } from '../../src/audio/audio-engine';
import { renderDotMatrix } from '../../src/views/xtm/lib/dot-matrix';
import { BANDS, F_LO, F_HI, DB_FLOOR, type Win } from './engine';
import { scan } from './scan';
import { onShown, ShownFrames } from '../../src/modules/visible-loop';
import { MIDI_LO, MIDI_HI, NOTE_NAMES, VOICES, chordOdds, noteName } from './glide';
import { parseChord, voicings, windowStart, TUNING, STRING_NAMES, type Frets, type Voicing } from './chords.js';

const DM_ON = '#ff3b2f', DM_OFF = 'rgba(255, 59, 47, 0.08)';
const dotMatrix = (text: string, cols = text.length): string => {
  const t = text.slice(0, cols).padEnd(cols);
  return `<svg viewBox="-0.8 -0.8 ${(cols * 6.2 - 1.2 + 1.6).toFixed(1)} 7.6" preserveAspectRatio="xMidYMid meet">${renderDotMatrix(t, 0, 0, 1, DM_ON, DM_OFF)}</svg>`;
};
/** dot-matrix spelling: the font has # and b, not ♯ ♭ */
const ascii = (s: string) => s.replace(/♯/g, '#').replace(/♭/g, 'b').toUpperCase();

/** the zoom: px a window (0.1 s), the NOTES keys shown, the GUITAR cents either side */
const Z0 = { row: 2, lo: MIDI_LO - 0.5, hi: MIDI_HI + 0.5, cents: 50 };
const Z = { ...Z0 };
/** SLOW: windows (0.1 s) a guess */
const BLOCK = 20;
const SLOW_KEY = 'xtm.sz.slow';
let slow = (() => { try { return localStorage.getItem(SLOW_KEY) === '1'; } catch { return false; } })();
/** CM-6: the waterfall flat (the Scanalyzer's Sunset spectrogram) or as ridgelines (its 3d spectrum) */
const RIDGE_KEY = 'xtm.sz.3d';
let ridge = (() => { try { return localStorage.getItem(RIDGE_KEY) === '1'; } catch { return false; } })();
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

type ModId = 'chords' | 'notes' | 'rhythm' | 'guitar' | 'spectrum' | 'waterfall' | 'assay';
const MODS: { id: ModId; model: string; does: string; units: number; screens: number[] }[] = [
  { id: 'chords', model: 'CM-1', does: 'CHORDS', units: 3, screens: [8, 8] },
  { id: 'notes', model: 'CM-2', does: 'NOTES', units: 3, screens: [17] },
  { id: 'rhythm', model: 'CM-3', does: 'RHYTHM', units: 2, screens: [9] },
  { id: 'guitar', model: 'CM-4', does: 'GUITAR', units: 2, screens: [9] },
  // the Scanalyzer's other data tools (user, 2026-12-05: "all of them in the data scanalizers"), a second rack of ten
  { id: 'spectrum', model: 'CM-5', does: 'SPECTRUM', units: 4, screens: [9] },
  { id: 'waterfall', model: 'CM-6', does: 'WATERFALL', units: 4, screens: [9] },
  { id: 'assay', model: 'CM-7', does: 'ASSAY', units: 2, screens: [9] },
];

export class ScanalyzersView {
  /** windows back from now (the wheel); 0 = live */
  private back = 0;
  private dirty = true;
  private screens = new Map<string, string>();
  /** what is on the beat lamps, the tuner and the chord box now (drawn again only on a change) */
  private beat = -2;
  private drawn = { tuner: '', shape: '' };
  constructor(private el: HTMLElement) {}

  build(): this {
    // lazy: the metered blocks go to the analysis only while the rack is on screen (the tap off, the worker ended)
    const tap = (l: Float32Array, r: Float32Array, rate: number) => scan.push(l, r, rate);
    const frames = new ShownFrames(() => { if (!this.dirty) return; this.dirty = false; this.paint(); });
    onShown(this.el, (on) => {
      if (on) { scan.start(); audio.blockTaps.add(tap); this.dirty = true; }
      else { audio.blockTaps.delete(tap); scan.stop(); }
    });
    frames.watch(this.el);
    scan.onChange(() => { this.dirty = true; });
    this.el.innerHTML = `<div class="wbs-bay ir-bay sz-bay">${MODS.map((m) => this.slot(m)).join('')}</div>`;
    this.el.addEventListener('wheel', (e) => {
      if (!(e.target as HTMLElement).closest('.sz-hist')) return;
      e.preventDefault();
      if (e.ctrlKey) this.zoom(e);
      else this.back = clamp(this.back + Math.sign(e.deltaY) * Math.max(1, Math.round(20 / Z.row)), 0, Math.max(0, scan.history.length - 10));
      this.dirty = true;
    }, { passive: false });
    this.el.addEventListener('click', (e) => {
      const k = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-sz-slow], [data-sz-3d]');
      if (!k) return;
      const isSlow = k.hasAttribute('data-sz-slow');
      const on = isSlow ? (slow = !slow) : (ridge = !ridge);
      try { localStorage.setItem(isSlow ? SLOW_KEY : RIDGE_KEY, on ? '1' : '0'); } catch {}
      k.classList.toggle('active', on);
      k.setAttribute('aria-pressed', String(on));
      this.dirty = true;
    });
    this.el.addEventListener('dblclick', (e) => { if ((e.target as HTMLElement).closest('.sz-hist')) { this.back = 0; Object.assign(Z, Z0); this.dirty = true; } });
    return this;
  }

  /** Ctrl+wheel / pinch: in (up, apart) or out; time everywhere, the keys or the cents about the pointer */
  private zoom(e: WheelEvent): void {
    const f = Math.exp(-clamp(e.deltaY, -60, 60) * 0.01);
    Z.row = clamp(Z.row * f, 0.5, 24);
    const c = e.target as HTMLCanvasElement;
    const fx = clamp(e.offsetX / (c.clientWidth || 1), 0, 1);
    if (c.dataset.szHist === 'notes') {
      const mid = Z.lo + fx * (Z.hi - Z.lo);
      const span = clamp((Z.hi - Z.lo) / f, 6, Z0.hi - Z0.lo);
      Z.lo = clamp(mid - fx * span, Z0.lo, Z0.hi - span);
      Z.hi = Z.lo + span;
    } else if (c.dataset.szHist === 'guitar') Z.cents = clamp(Z.cents / f, 5, 50);
    this.dirty = true;
  }

  private slot(m: (typeof MODS)[number]): string {
    const w = 175 * m.units;
    const lamps = m.id === 'rhythm' ? `<div class="sz-lamps">${[1, 2, 3, 4].map((n) => `<i data-sz-beat="${n - 1}"><b>${n}</b></i>`).join('')}</div>` : '';
    const keys = m.id === 'chords' ? `<div class="sz-keys"><button type="button" class="wbs-key${slow ? ' active' : ''}" data-sz-slow aria-pressed="${slow}" title="A chord guess each 2 s, with how likely it is">SLOW</button></div>`
      : m.id === 'waterfall' ? `<div class="sz-keys"><button type="button" class="wbs-key${ridge ? ' active' : ''}" data-sz-3d aria-pressed="${ridge}" title="The spectra as ridgelines, the newest at the front">3D</button></div>` : '';
    const box = m.id === 'guitar' ? '<canvas class="sz-tuner" data-sz-tuner></canvas>' : '';
    const shape = m.id === 'guitar' ? '<canvas class="sz-shape" data-sz-shape></canvas>' : '';
    return `<div class="ir-slot sz-slot" data-rack-units="${m.units}" style="width:${w}px;min-width:${w}px">
      <section class="wbs-mod ir-mod sz-mod" data-sz="${m.id}" style="--rack-units:${m.units}" aria-label="${m.model} ${m.does}">
        <div class="wbs-mod-top"><span>WBS</span><i class="wbs-screw"></i><span>${m.model}</span></div>
        <div class="wbs-mod-grp sz-face">
          <div class="sz-screens">${m.screens.map((c, i) => `<div class="sz-screen" data-sz-screen="${m.id}${i}" style="flex:${c}"></div>`).join('')}</div>
          ${lamps}${keys}${box}
          <canvas class="sz-hist" data-sz-hist="${m.id}"></canvas>
          ${shape}
        </div>
        <div class="wbs-mod-does">${m.does}</div>
        <i class="wbs-screw"></i>
      </section></div>`;
  }

  private screen(key: string, text: string, cols: number): void {
    if (this.screens.get(key) === text) return;
    this.screens.set(key, text);
    const el = this.el.querySelector(`[data-sz-screen="${key}"]`);
    if (el) el.innerHTML = dotMatrix(text, cols);
  }

  private paint(): void {
    const h = scan.history;
    this.back = Math.min(this.back, Math.max(0, h.length - 10)); // the history purged under a scroll-back
    const live = this.back === 0;
    const end = h.length - this.back;
    const now = h[end - 1];
    const ago = live ? '' : `-${((this.back * 0.1) | 0)}S`;
    // the screens: now, or the moment at the top of the history when scrolled back
    this.screen('chords0', ago || ascii(scan.key?.name ?? '--'), 8);
    // SLOW: the guess of the 2 s up to the top of the history, and how likely
    const guess = slow ? chordOdds(sumChroma(h, Math.max(0, end - BLOCK), end))[0] : undefined;
    this.screen('chords1', slow ? (guess ? `${ascii(guess.name)} ${Math.round(guess.p * 100)}%` : '--') : ascii(now?.chord ?? '--'), slow ? 10 : 8);
    // every voice in its own place, three characters each (user, 2026-12-05: "always be 3 chars so they dont bounce
    // around"): D3 and C#3 the same width, a quiet voice blank
    const voices = now ? [...now.voices] : [];
    const notes = Array.from({ length: VOICES }, (_, k) => { const v = voices[k]; return (v === undefined || isNaN(v) ? '' : ascii(noteName(v))).padEnd(3).slice(0, 3); });
    this.screen('notes0', notes.some((n) => n.trim()) ? notes.join(' ') : '--', VOICES * 4 - 1);
    this.screen('rhythm0', scan.bpm > 0 ? `${scan.bpm.toFixed(1)} BPM` : '--- BPM', 9);
    const t = tuning(now?.hz ?? -1);
    this.screen('guitar0', t ? `${ascii(t.note)} ${t.cents >= 0 ? '+' : ''}${t.cents}C` : '--', 9);
    const pk = now && now.peakHz > 0 ? now : null;
    this.screen('spectrum0', pk ? `${ascii(noteName(Math.round(69 + 12 * Math.log2(pk.peakHz / 440))))} ${hzText(pk.peakHz)}` : '--', 9);
    this.screen('waterfall0', pk ? `${Math.round(pk.peakDb)} DBFS` : '-- DBFS', 9);
    this.screen('assay0', now && now.crest > 0 ? `CF ${now.crest.toFixed(1)}DB` : 'CF --', 9);
    const beat = live ? scan.beatInBar : -1;
    if (beat !== this.beat) {
      this.beat = beat;
      this.el.querySelectorAll<HTMLElement>('[data-sz-beat]').forEach((b) => b.classList.toggle('sz-on', Number(b.dataset.szBeat) === beat));
    }
    const rows = h.slice(Math.max(0, end - Math.ceil(800 / Z.row)), end).reverse(); // newest first
    for (const c of this.el.querySelectorAll<HTMLCanvasElement>('canvas[data-sz-hist]')) {
      const g = sized(c);
      if (!g) continue;
      const id = c.dataset.szHist as ModId;
      if (id === 'chords') { if (slow) drawGuesses(g, h, end); else drawChords(g, rows); }
      else if (id === 'notes') drawNotes(g, rows);
      else if (id === 'rhythm') drawRhythm(g, rows);
      else if (id === 'spectrum') drawSpectrum(g, rows);
      else if (id === 'waterfall') { if (ridge) drawRidges(g, rows); else drawWaterfall(g, rows); }
      else if (id === 'assay') drawAssay(g, rows);
      else drawCents(g, rows);
    }
    // the tuner and the chord box drawn again only when what they show (or their size, or the theme) changed
    const look = `${document.documentElement.className}|${document.body.className}`;
    const tuner = this.el.querySelector<HTMLCanvasElement>('canvas[data-sz-tuner]');
    const tk = tuner && `${look}|${tuner.clientWidth}x${tuner.clientHeight}|${t ? `${t.note}${t.cents}/${t.string}` : ''}`;
    if (tuner && tk !== this.drawn.tuner) { this.drawn.tuner = tk!; const tg = sized(tuner); if (tg) drawTuner(tg, t); }
    const shape = this.el.querySelector<HTMLCanvasElement>('canvas[data-sz-shape]');
    const sk = shape && `${look}|${shape.clientWidth}x${shape.clientHeight}|${now?.chord ?? ''}`;
    if (shape && sk !== this.drawn.shape) { this.drawn.shape = sk!; const sg = sized(shape); if (sg) drawShape(sg, now?.chord ?? null); }
  }
}

/** The theme's meter face colours (--sz-*, css/themes/<theme>.css): lettering, the traces, the red, in tune, the grid */
interface G { ctx: CanvasRenderingContext2D; w: number; h: number; ink: string; mark: string; mark2: string; red: string; ok: string; dim: string }
const tok = (cs: CSSStyleDeclaration, k: string, d: string) => cs.getPropertyValue(k).trim() || d;
/** The canvas at the device's pixels, in CSS pixels; null while it has no size */
function sized(c: HTMLCanvasElement): G | null {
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

const LABEL = '600 9px ui-monospace, monospace';

/** The pitch classes of windows [a, b) summed */
function sumChroma(h: Win[], a: number, b: number): Float32Array {
  const c = new Float32Array(12);
  for (let i = a; i < b; i++) for (let k = 0; k < 12; k++) c[k] += h[i]!.chroma[k]!;
  return c;
}

/** SLOW: a row each 2 s (on the history's own clock, so rows hold still), newest at the top: the likeliest chord and
 *  its probability as a bar, the next two smaller under it */
function drawGuesses(g: G, h: Win[], end: number): void {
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
function drawChords(g: G, rows: Win[]): void {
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

/** The voice lines over a keyboard, MIDI 28 (E1) … 100 (E7) across */
function drawNotes(g: G, rows: Win[]): void {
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

/** The attacks as bars from the left; a beat a faint rule, a bar's downbeat a bright one */
function drawRhythm(g: G, rows: Win[]): void {
  const { ctx, w, h } = g;
  let bar = 0;
  rows.forEach((r, k) => {
    const y = k * Z.row;
    if (y > h) return;
    if (r.beat) {
      ctx.fillStyle = r.beat === 2 ? g.red : g.dim;
      ctx.fillRect(0, y, w, r.beat === 2 ? 2 : 1);
      if (r.beat === 2 && ++bar) { ctx.fillStyle = g.ink; ctx.font = LABEL; ctx.textAlign = 'right'; ctx.fillText('▸', w - 2, y + 9); }
    }
    if (r.onset > 0) { ctx.fillStyle = g.mark; ctx.fillRect(0, y, Math.max(3, r.onset * w * 0.85), Math.max(4, Z.row)); }
  });
}

interface Tune { note: string; cents: number; string: number }
/** nearest note and cents; the string when the note is an open string's (E2 A2 D3 G3 B3 E4) */
function tuning(hz: number): Tune | null {
  if (!(hz > 0)) return null;
  const m = 69 + 12 * Math.log2(hz / 440);
  const r = Math.round(m);
  if (r < 28 || r > 100) return null;
  return { note: noteName(r), cents: Math.round((m - r) * 100), string: TUNING.indexOf(r) };
}

const IN_TUNE = 5;
/** the cents of each step, ±50 across, the in-tune band down the middle */
function drawCents(g: G, rows: Win[]): void {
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
function drawTuner(g: G, t: Tune | null): void {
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
function drawShape(g: G, chord: string | null): void {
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


/* ---- CM-5 SPECTRUM, CM-6 WATERFALL, CM-7 ASSAY: the Scanalyzer's Examiner layers (spectrum, waterfall freq, 3d
   spectrum) and its song assay, live. Frequency across on a log scale, F_LO … F_HI, as the Scanalyzer draws it. ---- */

/** 440 → "440HZ", 4210 → "4.2KHZ" */
function hzText(hz: number): string {
  return hz >= 10000 ? `${(hz / 1000).toFixed(0)}KHZ` : hz >= 1000 ? `${(hz / 1000).toFixed(1)}KHZ` : `${Math.round(hz)}HZ`;
}
const LOG_SPAN = Math.log(F_HI / F_LO);
/** Hz onto 0 … 1 across */
const fx = (hz: number) => Math.log(hz / F_LO) / LOG_SPAN;

/** The A of each octave (A1 55 Hz … A9) and its name, the Scanalyzer's axis marks; a rule down the window */
function octaveMarks(g: G, top: number, bottom: number, labels = true): void {
  const { ctx, w } = g;
  ctx.font = LABEL; ctx.textAlign = 'center';
  for (let o = 1, hz = 55; hz <= F_HI; o++, hz *= 2) {
    const x = fx(hz) * w;
    ctx.fillStyle = g.dim; ctx.fillRect(Math.round(x), top, 1, bottom - top);
    if (labels) { ctx.fillStyle = g.ink; ctx.fillText(`A${o}`, x, bottom + 9); }
  }
}

/** CM-5: the spectrum now, filled, and its peak held over the last 3 s; the loudest note marked */
function drawSpectrum(g: G, rows: Win[]): void {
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
function drawWaterfall(g: G, rows: Win[]): void {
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
function drawRidges(g: G, rows: Win[]): void {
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

/** CM-7: the song assay over time (newest at the top): the spectral centroid as a line on the log frequency scale,
 *  the flatness (tonal … noise) red, the crest factor as a bar from the left */
function drawAssay(g: G, rows: Win[]): void {
  const { ctx, w, h } = g;
  const top = 12;
  ctx.font = LABEL; ctx.textAlign = 'left'; ctx.fillStyle = g.ink; ctx.fillText('CENTROID', 2, 9);
  ctx.textAlign = 'right'; ctx.fillStyle = g.red; ctx.fillText('FLAT', w - 2, 9);
  for (const hz of [100, 1000, 10000]) { ctx.fillStyle = g.dim; ctx.fillRect(Math.round(fx(hz) * w), top, 1, h - top); }
  rows.forEach((r, k) => {
    const y = top + k * Z.row;
    if (y > h || r.crest <= 0) return;
    ctx.fillStyle = g.mark; ctx.globalAlpha = 0.18;
    ctx.fillRect(0, y, Math.min(1, r.crest / 24) * w, Math.max(1, Z.row));
    ctx.globalAlpha = 1;
  });
  const line = (val: (r: Win) => number, col: string) => {
    ctx.beginPath(); let pen = false;
    rows.forEach((r, k) => {
      const y = top + k * Z.row + Z.row / 2;
      if (y > h) return;
      if (r.crest <= 0) { pen = false; return; }
      const x = val(r) * w;
      if (pen) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      pen = true;
    });
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke();
  };
  line((r) => clamp(fx(Math.max(F_LO, r.centroid)), 0, 1), g.mark);
  line((r) => clamp(Math.sqrt(r.flatness), 0, 1), g.red); // √: music sits low on the flatness
}
