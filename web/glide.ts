/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (1@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The Scanalyzer's song analysis, for a live input. Ported from APK.audio (MIT, Anthony Kuzub):
 *   SCANALYZER.Like.audio Web_Front/src/components/SongTab/songGlide.ts  chords, voices (Song Glide)
 *   SCANALYZER.Like.audio Web_Front/src/components/SongTab/songAssay.ts  key (Krumhansl-Schmuckler), tempo
 *   AUDIO.PitchClass-SongAnalyzer/src/fftEngine.ts                       the radix-2 FFT
 *   WEB.Frontend-Assets/SRC/FrontEnd/shared/pitch-detect.js              one pitch by autocorrelation (the tuner)
 * Pure functions, no DOM: engine.ts feeds them a window at a time.
 */

export const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export const MIDI_LO = 28; // E1
export const MIDI_HI = 100; // E7
export const NB = MIDI_HI - MIDI_LO + 1;
export const VOICES = 5;

export function noteName(midi: number): string {
  const m = Math.round(midi);
  return `${NOTE_NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
}

/** Radix-2 FFT, in place. */
export class Fft {
  readonly n: number;
  private rev: Uint32Array;
  private cos: Float64Array;
  private sin: Float64Array;
  constructor(n: number) {
    this.n = n;
    const levels = Math.round(Math.log2(n));
    this.rev = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      let x = i, r = 0;
      for (let j = 0; j < levels; j++) { r = (r << 1) | (x & 1); x >>= 1; }
      this.rev[i] = r >>> 0;
    }
    this.cos = new Float64Array(n >> 1);
    this.sin = new Float64Array(n >> 1);
    for (let k = 0; k < n >> 1; k++) { this.cos[k] = Math.cos((2 * Math.PI * k) / n); this.sin[k] = Math.sin((2 * Math.PI * k) / n); }
  }
  transform(re: Float64Array, im: Float64Array): void {
    const n = this.n, rev = this.rev, co = this.cos, si = this.sin;
    for (let i = 0; i < n; i++) {
      const j = rev[i]!;
      if (j > i) { let t = re[i]!; re[i] = re[j]!; re[j] = t; t = im[i]!; im[i] = im[j]!; im[j] = t; }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = i, k = 0; j < i + half; j++, k += step) {
          const l = j + half, c = co[k]!, s = si[k]!;
          const tre = re[l]! * c + im[l]! * s, tim = -re[l]! * s + im[l]! * c;
          re[l] = re[j]! - tre; im[l] = im[j]! - tim; re[j] = re[j]! + tre; im[j] = im[j]! + tim;
        }
      }
    }
  }
}

// ── Chords (Song Glide) ─────────────────────────────────────────────────────────
export const CHORD_TYPES: { suffix: string; iv: number[]; prior: number }[] = [
  { suffix: '', iv: [0, 4, 7], prior: 1.0 },
  { suffix: 'm', iv: [0, 3, 7], prior: 1.0 },
  { suffix: '7', iv: [0, 4, 7, 10], prior: 0.97 },
  { suffix: 'maj7', iv: [0, 4, 7, 11], prior: 0.97 },
  { suffix: 'm7', iv: [0, 3, 7, 10], prior: 0.97 },
  { suffix: 'm9', iv: [0, 3, 7, 10, 2], prior: 0.94 },
  { suffix: '9', iv: [0, 4, 7, 10, 2], prior: 0.94 },
  { suffix: '7(♭9)', iv: [0, 4, 7, 10, 1], prior: 0.93 },
  { suffix: 'dim', iv: [0, 3, 6], prior: 0.95 },
  { suffix: 'sus4', iv: [0, 5, 7], prior: 0.95 },
  { suffix: 'sus2', iv: [0, 2, 7], prior: 0.95 },
];

export interface Chord { root: number; suffix: string; score: number }

/** Best chord for a 12-bin chroma (C = 0); null when there is nothing to name. */
export function detectChord(chroma: ArrayLike<number>): Chord | null {
  let norm = 0;
  for (let i = 0; i < 12; i++) norm += chroma[i]! * chroma[i]!;
  if (!(norm > 0)) return null;
  norm = Math.sqrt(norm);
  let best: Chord | null = null;
  for (let r = 0; r < 12; r++) {
    for (const ct of CHORD_TYPES) {
      let dot = 0;
      for (const iv of ct.iv) dot += chroma[(r + iv) % 12]!;
      const score = (dot / (norm * Math.sqrt(ct.iv.length))) * ct.prior;
      if (!best || score > best.score) best = { root: r, suffix: ct.suffix, score };
    }
  }
  return best && best.score > 0.45 ? best : null;
}

/** The likeliest chords for a chroma, with their probabilities (a softmax of the match scores; the n shown share
 *  what the whole set gives them, so a clear chord reads high and an unclear one spreads out). */
export function chordOdds(chroma: ArrayLike<number>, n = 3): { name: string; p: number }[] {
  let norm = 0;
  for (let i = 0; i < 12; i++) norm += chroma[i]! * chroma[i]!;
  if (!(norm > 0)) return [];
  norm = Math.sqrt(norm);
  const all: { name: string; s: number }[] = [];
  for (let r = 0; r < 12; r++) for (const ct of CHORD_TYPES) {
    let dot = 0;
    for (const iv of ct.iv) dot += chroma[(r + iv) % 12]!;
    all.push({ name: NOTE_NAMES[r] + ct.suffix, s: (dot / (norm * Math.sqrt(ct.iv.length))) * ct.prior });
  }
  const T = 0.035, top = Math.max(...all.map((c) => c.s));
  let sum = 0;
  for (const c of all) sum += Math.exp((c.s - top) / T);
  return all.sort((a, b) => b.s - a.s).slice(0, n).filter((c) => c.s > 0.45).map((c) => ({ name: c.name, p: Math.exp((c.s - top) / T) / sum }));
}

export const chordLabel = (c: { root: number; suffix: string }) => NOTE_NAMES[c.root] + c.suffix;

// ── Voices (Song Glide) ─────────────────────────────────────────────────────────
/** Sounding pitches in one window's MIDI magnitudes: greedy peaks, each pick taking its expected harmonics out. */
export function pickPitches(energy: Float32Array, maxVoices = VOICES, rel = 0.03): number[] {
  const e = Float32Array.from(energy);
  let top = 0;
  for (let i = 0; i < e.length; i++) if (e[i]! > top) top = e[i]!;
  if (!(top > 0)) return [];
  const picks: number[] = [];
  const HARM = [12, 19, 24, 28, 31];
  const HW = [0.6, 0.45, 0.35, 0.3, 0.25];
  while (picks.length < maxVoices) {
    let bi = -1, bv = top * rel;
    for (let i = 0; i < e.length; i++) {
      if (e[i]! > bv && (i === 0 || e[i]! >= e[i - 1]!) && (i === e.length - 1 || e[i]! >= e[i + 1]!)) { bv = e[i]!; bi = i; }
    }
    if (bi < 0) break;
    picks.push(MIDI_LO + bi);
    e[bi] = 0;
    if (bi > 0) e[bi - 1] = Math.max(0, e[bi - 1]! - bv * 0.8);
    if (bi < e.length - 1) e[bi + 1] = Math.max(0, e[bi + 1]! - bv * 0.8);
    HARM.forEach((h, n) => { const j = bi + h; if (j < e.length) e[j] = Math.max(0, e[j]! - bv * HW[n]!); });
  }
  return picks.sort((a, b) => a - b);
}

/** Which voice line each sorted pitch goes on: increasing slots, nearest each line's last note (Song Glide's bestSubset). */
export function voiceSlots(p: number[], prev: number[], voices = VOICES): number[] {
  if (p.length >= voices) return p.slice(-voices).map((_, k) => k);
  let best: number[] = [], bestCost = Infinity;
  const pick: number[] = [];
  const rec = (k: number, from: number) => {
    if (k === p.length) {
      let c = 0;
      for (let j = 0; j < p.length; j++) {
        const pv = prev[pick[j]!]!;
        c += isNaN(pv) ? 6 + Math.abs(pick[j]! - (j + (voices - p.length) / 2)) : Math.abs(pv - p[j]!);
      }
      if (c < bestCost) { bestCost = c; best = pick.slice(); }
      return;
    }
    for (let s = from; s <= voices - (p.length - k); s++) { pick.push(s); rec(k + 1, s + 1); pick.pop(); }
  };
  rec(0, 0);
  return best;
}

// ── Key and tempo (song assay) ──────────────────────────────────────────────────
const KS_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KS_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

export interface Key { pc: number; minor: boolean; conf: number; name: string }

export function detectKey(chroma: ArrayLike<number>): Key | null {
  let tot = 0;
  for (let i = 0; i < 12; i++) tot += chroma[i]!;
  if (!(tot > 0)) return null;
  const mean = tot / 12;
  let best: { c: number; pc: number; m: number } | null = null;
  for (let r = 0; r < 12; r++) {
    for (let m = 0; m < 2; m++) {
      const prof = m ? KS_MINOR : KS_MAJOR;
      const pm = prof.reduce((a, b) => a + b, 0) / 12;
      let sn = 0, d1 = 0, d2 = 0;
      for (let i = 0; i < 12; i++) {
        const x = chroma[(r + i) % 12]! - mean, y = prof[i]! - pm;
        sn += x * y; d1 += x * x; d2 += y * y;
      }
      const c = d1 > 0 && d2 > 0 ? sn / Math.sqrt(d1 * d2) : 0;
      if (!best || c > best.c) best = { c, pc: r, m };
    }
  }
  if (!best) return null;
  return { pc: best.pc, minor: !!best.m, conf: Math.max(0, Math.min(1, best.c)), name: `${NOTE_NAMES[best.pc]} ${best.m ? 'MIN' : 'MAJ'}` };
}

/** Tempo from the autocorrelation of the onset (flux) envelope, folded into 65–185 BPM. */
export function detectTempo(flux: ArrayLike<number>, frameRate: number): { bpm: number; conf: number } | null {
  const n = flux.length;
  if (n < 60 || !(frameRate > 0)) return null;
  const pre = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) pre[i + 1] = pre[i]! + flux[i]!;
  const w = Math.max(4, Math.round(frameRate * 0.5));
  const env = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - w), b = Math.min(n, i + w + 1);
    env[i] = Math.max(0, flux[i]! - (pre[b]! - pre[a]!) / (b - a));
  }
  const lagLo = Math.max(2, Math.round((frameRate * 60) / 210));
  const lagHi = Math.min(n - 4, Math.round((frameRate * 60) / 55));
  if (lagHi <= lagLo) return null;
  let best = -1, bestLag = 0, tot = 0, cnt = 0;
  for (let lag = lagLo; lag <= lagHi; lag++) {
    let sum = 0;
    for (let i = 0; i + lag < n; i++) sum += env[i]! * env[i + lag]!;
    sum /= n - lag;
    tot += sum; cnt++;
    if (sum > best) { best = sum; bestLag = lag; }
  }
  if (bestLag <= 0 || best <= 0) return null;
  let bpm = (60 * frameRate) / bestLag;
  while (bpm < 65) bpm *= 2;
  while (bpm > 185) bpm /= 2;
  const avg = cnt ? tot / cnt : 1;
  return { bpm: Math.round(bpm * 10) / 10, conf: Math.min(1, Math.max(0, (best / (avg || 1) - 1) / 3)) };
}

// ── One pitch (the guitar tuner's detector) ─────────────────────────────────────
/** Autocorrelation with parabolic peak interpolation, lags limited to the guitar's range (≈ 60 Hz … 1.4 kHz). */
export function autoCorrelate(buf: Float32Array, rate: number): number {
  const SIZE = buf.length;
  let rms = 0;
  for (let i = 0; i < SIZE; i++) rms += buf[i]! * buf[i]!;
  rms = Math.sqrt(rms / SIZE);
  if (rms < 0.01) return -1;
  let r1 = 0, r2 = SIZE - 1;
  for (let i = 0; i < SIZE / 2; i++) if (Math.abs(buf[i]!) < 0.2) { r1 = i; break; }
  for (let i = 1; i < SIZE / 2; i++) if (Math.abs(buf[SIZE - i]!) < 0.2) { r2 = SIZE - i; break; }
  const s = buf.subarray(r1, r2);
  const L = s.length;
  const maxLag = Math.min(L - 1, Math.ceil(rate / 60));
  if (maxLag < 4) return -1;
  const c = new Float32Array(maxLag + 1);
  for (let tau = 0; tau <= maxLag; tau++) {
    let sum = 0;
    for (let i = 0; i < L - tau; i++) sum += s[i]! * s[i + tau]!;
    c[tau] = sum / (L - tau); // per overlapping sample: an unscaled sum leans to short lags (reads sharp)
  }
  let d = 0;
  while (d < maxLag && c[d]! > c[d + 1]!) d++;
  let maxval = -1, maxpos = -1;
  for (let i = d; i <= maxLag; i++) if (c[i]! > maxval) { maxval = c[i]!; maxpos = i; }
  if (maxpos <= 0) return -1;
  let T0 = maxpos;
  if (maxpos < maxLag) {
    const y1 = c[maxpos - 1]!, y2 = c[maxpos]!, y3 = c[maxpos + 1]!;
    const a = (y1 + y3 - 2 * y2) / 2, b = (y3 - y1) / 2;
    if (a !== 0) T0 = maxpos - b / (2 * a);
  }
  return rate / T0;
}
