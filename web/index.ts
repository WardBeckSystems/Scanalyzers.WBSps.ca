/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (1@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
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
 * One file per module (CM-1.ts … CM-7.ts), the parts they share in kit.ts; this file the rack.
 */
import { audio } from '../../src/audio/audio-engine';
import { scan } from './scan';
import { onShown, ShownFrames } from '../../src/modules/visible-loop';
import { chordOdds, noteName, VOICES } from './glide';
import { ascii, clamp, dotMatrix, sized, Z, Z0 } from './kit';
import { BLOCK, drawChords, drawGuesses, sumChroma } from '../CM-1.WBSps.ca/web/CM-1';
import { drawNotes } from '../CM-2.WBSps.ca/web/CM-2';
import { drawRhythm } from '../CM-3.WBSps.ca/web/CM-3';
import { FaceBall, faceBallFace } from '../../Visualizers.WBSps.ca/web/faceball';
import { drawCents, drawShape, drawTuner, tuning } from '../CM-4.WBSps.ca/web/CM-4';
import { drawSpectrum, hzText } from '../CM-5.WBSps.ca/web/CM-5';
import { drawRidges, drawWaterfall } from '../CM-6.WBSps.ca/web/CM-6';
import { drawAssay } from '../CM-7.WBSps.ca/web/CM-7';

const SLOW_KEY = 'xtm.sz.slow';
let slow = (() => { try { return localStorage.getItem(SLOW_KEY) === '1'; } catch { return false; } })();
/** CM-6: the waterfall flat (the Scanalyzer's Sunset spectrogram) or as ridgelines (its 3d spectrum) */
const RIDGE_KEY = 'xtm.sz.3d';
let ridge = (() => { try { return localStorage.getItem(RIDGE_KEY) === '1'; } catch { return false; } })();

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
    // CM-10 4D FACE BALL (Visualizers.WBSps.ca) beside the music modules whenever their rack has 3 blanks free
    // (user, 2026-12-08); a spare (rack-ratio.ts): it stands only in the blanks' room
    this.el.innerHTML = `<div class="wbs-bay ir-bay sz-bay">${MODS.map((m) => this.slot(m) + (m.id === 'guitar' ? `<div class="ir-slot sz-slot sz-spare" data-rack-spare data-rack-units="3" style="display:none;width:525px;min-width:525px">${faceBallFace()}</div>` : '')).join('')}</div>`;
    const ball = this.el.querySelector<HTMLCanvasElement>('.sz-spare canvas');
    if (ball) new FaceBall(ball);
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
