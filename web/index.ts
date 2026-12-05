/*! Copyright (c) 2026 Ward-Beck Systems (Ward-Beck.com - Ward-Beck.ca). All rights reserved. */
/**
 * SCANALYZERS: the Scanalyzer's song analyzer (APK.audio SCANALYZER.Like.audio, Song Glide) as a rack, live,
 * on what the XTM meters. Song Glide's rows each get a module, and the guitar tuner one more (a rack of ten):
 *   SA-1 CHORDS  3 units  the key, the chord now; history: the 12 pitch classes and each chord change
 *   SA-2 NOTES   3 units  the sounding notes; history: up to five voice lines over a keyboard
 *   SA-3 RHYTHM  2 units  the tempo and the beat in the bar; history: the attacks, beats and bars
 *   SA-4 GUITAR  2 units  the tuner (nearest note, cents) and the chord's shape; history: the cents
 * Each history runs down from the top (newest), 0.1 s a step; the wheel goes back through 5 minutes,
 * a double-click comes back to now. The analysis is engine.ts / glide.ts.
 */
import { audio } from '../../src/audio/audio-engine';
import { renderDotMatrix } from '../../src/views/xtm/lib/dot-matrix';
import { scan, type Win } from './engine';
import { MIDI_LO, MIDI_HI, NOTE_NAMES, VOICES, noteName } from './glide';
import { parseChord, voicings, windowStart, TUNING, STRING_NAMES, type Frets, type Voicing } from './chords.js';

const DM_ON = '#ff3b2f', DM_OFF = 'rgba(255, 59, 47, 0.08)';
const dotMatrix = (text: string, cols = text.length): string => {
  const t = text.slice(0, cols).padEnd(cols);
  return `<svg viewBox="-0.8 -0.8 ${(cols * 6.2 - 1.2 + 1.6).toFixed(1)} 7.6" preserveAspectRatio="xMidYMid meet">${renderDotMatrix(t, 0, 0, 1, DM_ON, DM_OFF)}</svg>`;
};
/** dot-matrix spelling: the font has # and b, not ♯ ♭ */
const ascii = (s: string) => s.replace(/♯/g, '#').replace(/♭/g, 'b').toUpperCase();

/** Song Glide's voice colours, lowest line → highest */
const VOICE_COLOURS = ['#f5c542', '#ece27a', '#d6ec8c', '#7fe3f0', '#f4f4ef'];
const ROW = 2; // px a window (0.1 s)

type ModId = 'chords' | 'notes' | 'rhythm' | 'guitar';
const MODS: { id: ModId; model: string; does: string; units: number; screens: number[] }[] = [
  { id: 'chords', model: 'SA-1', does: 'CHORDS', units: 3, screens: [8, 8] },
  { id: 'notes', model: 'SA-2', does: 'NOTES', units: 3, screens: [17] },
  { id: 'rhythm', model: 'SA-3', does: 'RHYTHM', units: 2, screens: [9] },
  { id: 'guitar', model: 'SA-4', does: 'GUITAR', units: 2, screens: [9] },
];

export class ScanalyzersView {
  /** windows back from now (the wheel); 0 = live */
  private back = 0;
  private dirty = true;
  private screens = new Map<string, string>();
  constructor(private el: HTMLElement) {}

  build(): this {
    audio.blockTaps.add((l, r, rate) => scan.push(l, r, rate));
    scan.onChange(() => { this.dirty = true; });
    this.el.innerHTML = `<div class="wbs-bay ir-bay sz-bay">${MODS.map((m) => this.slot(m)).join('')}</div>`;
    this.el.addEventListener('wheel', (e) => {
      if (!(e.target as HTMLElement).closest('.sz-hist')) return;
      e.preventDefault();
      this.back = Math.max(0, Math.min(scan.history.length - 10, this.back + Math.sign(e.deltaY) * 10));
      this.dirty = true;
    }, { passive: false });
    this.el.addEventListener('dblclick', (e) => { if ((e.target as HTMLElement).closest('.sz-hist')) { this.back = 0; this.dirty = true; } });
    const tick = () => {
      requestAnimationFrame(tick);
      if (this.el.offsetParent == null || !this.dirty) return;
      this.dirty = false;
      this.paint();
    };
    tick();
    return this;
  }

  private slot(m: (typeof MODS)[number]): string {
    const w = 175 * m.units;
    const lamps = m.id === 'rhythm' ? `<div class="sz-lamps">${[1, 2, 3, 4].map((n) => `<i data-sz-beat="${n - 1}"><b>${n}</b></i>`).join('')}</div>` : '';
    const box = m.id === 'guitar' ? '<canvas class="sz-tuner" data-sz-tuner></canvas>' : '';
    const shape = m.id === 'guitar' ? '<canvas class="sz-shape" data-sz-shape></canvas>' : '';
    return `<div class="ir-slot sz-slot" data-rack-units="${m.units}" style="width:${w}px;min-width:${w}px">
      <section class="wbs-mod ir-mod sz-mod" data-sz="${m.id}" style="--rack-units:${m.units}" aria-label="${m.model} ${m.does}">
        <div class="wbs-mod-top"><span>WBS</span><i class="wbs-screw"></i><span>${m.model}</span></div>
        <div class="wbs-mod-grp sz-face">
          <div class="sz-screens">${m.screens.map((c, i) => `<div class="sz-screen" data-sz-screen="${m.id}${i}" style="flex:${c}"></div>`).join('')}</div>
          ${lamps}${box}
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
    const live = this.back === 0;
    const end = h.length - this.back;
    const now = h[end - 1];
    const ago = live ? '' : `-${((this.back * 0.1) | 0)}S`;
    // the screens: now, or the moment at the top of the history when scrolled back
    this.screen('chords0', ago || ascii(scan.key?.name ?? '--'), 8);
    this.screen('chords1', ascii(now?.chord ?? '--'), 8);
    const notes = now ? [...now.voices].filter((v) => !isNaN(v)).map((v) => ascii(noteName(v))) : [];
    this.screen('notes0', notes.length ? notes.join(' ') : '--', 17);
    this.screen('rhythm0', scan.bpm > 0 ? `${scan.bpm.toFixed(1)} BPM` : '--- BPM', 9);
    const t = tuning(now?.hz ?? -1);
    this.screen('guitar0', t ? `${ascii(t.note)} ${t.cents >= 0 ? '+' : ''}${t.cents}C` : '--', 9);
    this.el.querySelectorAll<HTMLElement>('[data-sz-beat]').forEach((b) => b.classList.toggle('sz-on', live && Number(b.dataset.szBeat) === scan.beatInBar));
    const rows = h.slice(Math.max(0, end - 400), end).reverse(); // newest first
    for (const c of this.el.querySelectorAll<HTMLCanvasElement>('canvas[data-sz-hist]')) {
      const g = sized(c);
      if (!g) continue;
      const id = c.dataset.szHist as ModId;
      if (id === 'chords') drawChords(g, rows);
      else if (id === 'notes') drawNotes(g, rows);
      else if (id === 'rhythm') drawRhythm(g, rows);
      else drawCents(g, rows);
    }
    const tuner = this.el.querySelector<HTMLCanvasElement>('canvas[data-sz-tuner]');
    const tg = tuner && sized(tuner);
    if (tg) drawTuner(tg, t);
    const shape = this.el.querySelector<HTMLCanvasElement>('canvas[data-sz-shape]');
    const sg = shape && sized(shape);
    if (sg) drawShape(sg, now?.chord ?? null);
  }
}

interface G { ctx: CanvasRenderingContext2D; w: number; h: number; ink: string; dim: string }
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
  return { ctx, w, h, ink: cs.color || '#e6eaee', dim: cs.getPropertyValue('--sz-grid').trim() || 'rgba(255,255,255,0.08)' };
}

const LABEL = '600 9px ui-monospace, monospace';

/** 12 pitch-class columns (C … B) lit by their share; the chord names where they change */
function drawChords(g: G, rows: Win[]): void {
  const { ctx, w, h } = g;
  const top = 12, cw = (w * 0.62) / 12, lx = cw * 12 + 6;
  ctx.font = LABEL; ctx.textAlign = 'center'; ctx.fillStyle = g.ink;
  NOTE_NAMES.forEach((n, i) => ctx.fillText(n, i * cw + cw / 2, 9));
  rows.forEach((r, k) => {
    const y = top + k * ROW;
    if (y > h) return;
    let mx = 0;
    for (const v of r.chroma) if (v > mx) mx = v;
    if (mx <= 0) return;
    for (let i = 0; i < 12; i++) {
      const a = r.chroma[i]! / mx;
      if (a < 0.08) continue;
      ctx.fillStyle = `rgba(255, 176, 46, ${(a * a).toFixed(3)})`;
      ctx.fillRect(i * cw + 0.5, y, cw - 1, ROW);
    }
  });
  // a chord's name at its newest step; a rule where it began
  ctx.textAlign = 'left'; ctx.font = '700 11px Helvetica Neue, Helvetica, Arial, sans-serif';
  let k = 0;
  while (k < rows.length && top + k * ROW < h) {
    const c = rows[k]!.chord;
    let j = k;
    while (j + 1 < rows.length && rows[j + 1]!.chord === c) j++;
    if (c) {
      ctx.fillStyle = 'rgba(255, 176, 46, 0.18)';
      ctx.fillRect(lx - 3, top + k * ROW, w - lx + 3, (j - k + 1) * ROW - 1);
      if ((j - k + 1) * ROW >= 10) { ctx.fillStyle = g.ink; ctx.fillText(c, lx, top + k * ROW + 10); }
    }
    k = j + 1;
  }
}

/** The voice lines over a keyboard, MIDI 28 (E1) … 100 (E7) across */
function drawNotes(g: G, rows: Win[]): void {
  const { ctx, w, h } = g;
  const top = 14, n = MIDI_HI - MIDI_LO + 1, kw = w / n;
  const x = (m: number) => (m - MIDI_LO + 0.5) * kw;
  for (let m = MIDI_LO; m <= MIDI_HI; m++) {
    const black = [1, 3, 6, 8, 10].includes(m % 12);
    ctx.fillStyle = black ? '#111' : '#e8e4d8';
    ctx.fillRect((m - MIDI_LO) * kw, 0, kw - 0.4, black ? 8 : 12);
    if (m % 12 === 0) { ctx.fillStyle = g.dim; ctx.fillRect(x(m) - 0.5, top, 1, h - top); }
  }
  ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (let v = 0; v < VOICES; v++) {
    ctx.strokeStyle = VOICE_COLOURS[v]!;
    ctx.beginPath();
    let pen = false, prev = NaN;
    rows.forEach((r, k) => {
      const y = top + k * ROW + ROW / 2;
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
    const y = k * ROW;
    if (y > h) return;
    if (r.beat) {
      ctx.fillStyle = r.beat === 2 ? 'rgba(255, 59, 47, 0.9)' : g.dim;
      ctx.fillRect(0, y, w, 1);
      if (r.beat === 2 && ++bar) { ctx.fillStyle = g.ink; ctx.font = LABEL; ctx.textAlign = 'right'; ctx.fillText('▸', w - 2, y + 9); }
    }
    if (r.onset > 0) { ctx.fillStyle = '#ffb02e'; ctx.fillRect(0, y, Math.max(2, r.onset * w * 0.85), ROW); }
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
  const x = (c: number) => w / 2 + (c / 50) * (w / 2 - 4);
  ctx.fillStyle = 'rgba(34, 197, 94, 0.14)';
  ctx.fillRect(x(-IN_TUNE), 0, x(IN_TUNE) - x(-IN_TUNE), h);
  ctx.fillStyle = g.dim;
  for (const c of [-25, 25]) ctx.fillRect(x(c), 0, 1, h);
  rows.forEach((r, k) => {
    const y = k * ROW;
    if (y > h) return;
    const t = tuning(r.hz);
    if (!t) return;
    ctx.fillStyle = Math.abs(t.cents) <= IN_TUNE ? '#4ade80' : t.string >= 0 ? '#ffb02e' : 'rgba(255, 176, 46, 0.45)';
    ctx.fillRect(x(t.cents) - 1.5, y, 3, ROW);
  });
}

/** the tuner: the six strings (the one sounding lit), a cents scale and its needle */
function drawTuner(g: G, t: Tune | null): void {
  const { ctx, w, h } = g;
  const sw = w / 6;
  ctx.font = '700 11px Helvetica Neue, Helvetica, Arial, sans-serif'; ctx.textAlign = 'center';
  STRING_NAMES.forEach((s, i) => {
    const on = t?.string === i;
    ctx.fillStyle = on ? (Math.abs(t!.cents) <= IN_TUNE ? '#4ade80' : '#ffb02e') : g.dim;
    ctx.beginPath(); ctx.arc(i * sw + sw / 2, 9, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = on ? '#111' : g.ink;
    ctx.fillText(s, i * sw + sw / 2, 13);
  });
  const y0 = 24, x = (c: number) => w / 2 + (c / 50) * (w / 2 - 6);
  ctx.fillStyle = g.ink; ctx.font = LABEL;
  for (let c = -50; c <= 50; c += 10) {
    const big = c % 50 === 0 || c === 0;
    ctx.fillRect(x(c), y0, 1, big ? 8 : 5);
    if (big) ctx.fillText(c > 0 ? `+${c}` : `${c}`, x(c), h - 2);
  }
  ctx.fillStyle = 'rgba(34, 197, 94, 0.3)';
  ctx.fillRect(x(-IN_TUNE), y0, x(IN_TUNE) - x(-IN_TUNE), h - y0 - 12);
  if (t) {
    ctx.fillStyle = Math.abs(t.cents) <= IN_TUNE ? '#4ade80' : '#ff3b2f';
    ctx.fillRect(x(Math.max(-50, Math.min(50, t.cents))) - 1.5, y0, 3, h - y0 - 12);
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
  ctx.strokeStyle = g.ink; ctx.lineWidth = 1;
  for (let s = 0; s < 6; s++) { ctx.beginPath(); ctx.moveTo(bx + s * sg, by); ctx.lineTo(bx + s * sg, by + bh); ctx.stroke(); }
  for (let f = 0; f <= 5; f++) { ctx.lineWidth = f === 0 && first === 1 ? 3 : 1; ctx.beginPath(); ctx.moveTo(bx, by + f * fg); ctx.lineTo(bx + bw, by + f * fg); ctx.stroke(); }
  if (first > 1) { ctx.textAlign = 'right'; ctx.font = LABEL; ctx.fillText(`${first}fr`, bx - 4, by + fg / 2 + 3); }
  ctx.textAlign = 'center'; ctx.font = LABEL;
  const low = frets.findIndex((f) => f !== null);
  frets.forEach((f, s) => {
    const sx = bx + s * sg;
    if (f === null) { ctx.fillStyle = g.ink; ctx.fillText('×', sx, by - 3); return; }
    if (f === 0) { ctx.strokeStyle = g.ink; ctx.beginPath(); ctx.arc(sx, by - 6, 3, 0, Math.PI * 2); ctx.stroke(); return; }
    ctx.fillStyle = s === low ? '#f5c542' : g.ink;
    ctx.beginPath(); ctx.arc(sx, by + (f - first + 0.5) * fg, Math.min(sg, fg) * 0.32, 0, Math.PI * 2); ctx.fill();
  });
}
