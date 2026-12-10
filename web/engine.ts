/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (1@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The SCANALYZERS' live engine: the Scanalyzer's Song Glide and song assay (glide.ts) run on what the XTM
 * meters, as it is metered. Every 0.1 s (a Song Glide window) it takes the last 8192 samples (≈ 5 Hz bins,
 * enough to tell E2 from F2) and keeps a window in the history: the sounding notes as up to five lines, the
 * chord, the beat, one pitch for the tuner. Between windows, every 1024 samples, the spectral flux finds the
 * attacks; from them the tempo and the beat grid. The key comes from the chroma of the last ≈ 20 s.
 *
 * The samples come from XtmAudioEngine.blockTaps: every source the meters show (sound card, browser tab,
 * an MXL flow from the TAP) passes there.
 */
import { Fft, MIDI_LO, MIDI_HI, NB, VOICES, detectChord, chordLabel, pickPitches, voiceSlots, detectKey, detectTempo, autoCorrelate, type Key } from './glide';

export const HOP_S = 0.1;
/** five minutes of history */
const KEEP = 3000;
const N = 8192;
const FLUX_N = 2048, FLUX_HOP = 1024;
const SILENT_RMS = 0.003; // ≈ −50 dBFS: below it a window is silence
/** CM-5 SPECTRUM / CM-6 WATERFALL: the window's spectrum in BANDS log bands, F_LO … F_HI, each a byte: 0 = DB_FLOOR
 *  dBFS or under, 255 = 0 dBFS (the Scanalyzer's spectrum: log bands, each the loudest bin in it) */
export const BANDS = 120, F_LO = 30, F_HI = 16000, DB_FLOOR = -96;
/** a band's centre, Hz */
export const bandHz = (b: number) => F_LO * Math.pow(F_HI / F_LO, (b + 0.5) / BANDS);

export interface Win {
  /** the engine's clock, seconds */
  t: number;
  /** five voice lines, MIDI (NaN: not sounding), low to high */
  voices: Float32Array;
  chord: string | null;
  /** the strongest attack in the window, 0…1 */
  onset: number;
  beat: 0 | 1 | 2; // 0 none, 1 beat, 2 bar downbeat
  /** one pitch, Hz (−1: none), for the tuner */
  hz: number;
  rms: number;
  /** the window's pitch classes, C = 0, summing to 1 (all 0: silence) */
  chroma: Float32Array;
  /** the spectrum, BANDS log bands (bytes, DB_FLOOR … 0 dBFS); all 0: silence */
  spec: Uint8Array;
  /** the loudest band's centre, Hz (−1: silence), and its level, dBFS */
  peakHz: number;
  peakDb: number;
  /** the song assay (SCANALYZER songAssay): spectral centroid, Hz; flatness 0 (tonal) … 1 (noise); crest factor, dB */
  centroid: number;
  flatness: number;
  crest: number;
}

export class ScanEngine {
  readonly history: Win[] = [];
  key: Key | null = null;
  bpm = 0;
  /** the chord now (held until another one lasts 0.3 s) */
  chord: string | null = null;
  /** beat in the bar, 0…3, while there is a tempo */
  beatInBar = -1;
  private changed = new Set<() => void>();

  private rate = 48000;
  private ring = new Float32Array(16384);
  private wpos = 0;
  private total = 0;
  private sinceWin = 0;
  private sinceFlux = 0;
  private fft = new Fft(N);
  private re = new Float64Array(N);
  private im = new Float64Array(N);
  private han = new Float64Array(N);
  private fluxFft = new Fft(FLUX_N);
  private fre = new Float64Array(FLUX_N);
  private fim = new Float64Array(FLUX_N);
  private fhan = new Float64Array(FLUX_N);
  private prevMag = new Float64Array(FLUX_N >> 1);
  private binMidi = new Int16Array(N >> 1);
  /** each band's first and last bin (at least one) */
  private bandLo = new Int32Array(BANDS);
  private bandHi = new Int32Array(BANDS);
  private binRate = 0;
  private prevVoices = new Array<number>(VOICES).fill(NaN);
  private gap = new Array<number>(VOICES).fill(0);
  private chroma = new Float64Array(12);
  private labels: (string | null)[] = [];
  /** flux at ≈ 47 Hz over the last 10 s, and the attacks in it (seconds) */
  private flux: number[] = [];
  private onsets: { t: number; s: number }[] = [];
  private pendingOnset = 0;
  private beatT0 = 0; // a beat on the grid, seconds
  private downOffset = 0; // which beat of the grid is a downbeat
  private lastTempoAt = 0;

  constructor() {
    for (let i = 0; i < N; i++) this.han[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
    for (let i = 0; i < FLUX_N; i++) this.fhan[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FLUX_N);
  }

  onChange(fn: () => void): void { this.changed.add(fn); }

  /** The engine's clock now, seconds of audio heard */
  get now(): number { return this.total / this.rate; }

  /** A block of the metered input (XtmAudioEngine.blockTaps) */
  push(l: Float32Array, r: Float32Array, rate: number): void {
    if (rate !== this.rate) { this.rate = rate; this.binRate = 0; }
    const ring = this.ring, n = ring.length;
    for (let i = 0; i < l.length; i++) {
      ring[this.wpos] = r && r.length === l.length ? (l[i]! + r[i]!) * 0.5 : l[i]!;
      this.wpos = (this.wpos + 1) % n;
    }
    this.total += l.length;
    this.sinceFlux += l.length;
    this.sinceWin += l.length;
    while (this.sinceFlux >= FLUX_HOP) { this.sinceFlux -= FLUX_HOP; this.fluxStep(); }
    const hop = Math.round(this.rate * HOP_S);
    if (this.sinceWin >= hop) {
      this.sinceWin %= hop;
      if (this.total >= N) this.window();
    }
  }

  /** the last `len` samples, oldest first */
  private last(len: number, out: Float32Array): Float32Array {
    const n = this.ring.length;
    let p = (this.wpos - len + n) % n;
    for (let i = 0; i < len; i++) { out[i] = this.ring[p]!; p = (p + 1) % n; }
    return out;
  }

  private fluxBuf = new Float32Array(FLUX_N);
  private fluxStep(): void {
    const b = this.last(FLUX_N, this.fluxBuf);
    for (let i = 0; i < FLUX_N; i++) { this.fre[i] = b[i]! * this.fhan[i]!; this.fim[i] = 0; }
    this.fluxFft.transform(this.fre, this.fim);
    let f = 0;
    for (let k = 1; k < FLUX_N >> 1; k++) {
      const m = Math.log1p(Math.hypot(this.fre[k]!, this.fim[k]!));
      const d = m - this.prevMag[k]!;
      if (d > 0) f += d;
      this.prevMag[k] = m;
    }
    const fr = this.rate / FLUX_HOP;
    this.flux.push(f);
    if (this.flux.length > fr * 10) this.flux.shift();
    // an attack: the frame before last a peak, above the local mean + 1.4 σ, 60 ms after the last
    const F = this.flux, i = F.length - 2;
    if (i < 3) return;
    const v = F[i]!;
    if (v < F[i - 1]! || v < F[i + 1]!) return;
    const w = Math.max(3, Math.round(fr * 0.25));
    let s = 0, s2 = 0, c = 0, top = 0;
    for (let j = Math.max(0, i - w); j < F.length; j++) { s += F[j]!; s2 += F[j]! * F[j]!; c++; }
    for (const x of F) if (x > top) top = x;
    const mean = s / c, sd = Math.sqrt(Math.max(0, s2 / c - mean * mean));
    if (v <= mean + 1.4 * sd || v < top * 0.05) return;
    const t = (this.total - FLUX_HOP * 1.5) / this.rate;
    const lastOn = this.onsets[this.onsets.length - 1];
    if (lastOn && t - lastOn.t < 0.06) return;
    const strength = top > 0 ? v / top : 0;
    this.onsets.push({ t, s: strength });
    while (this.onsets.length && this.onsets[0]!.t < t - 10) this.onsets.shift();
    this.pendingOnset = Math.max(this.pendingOnset, strength);
  }

  private winBuf = new Float32Array(N);
  private window(): void {
    const sr = this.rate, half = N >> 1;
    if (this.binRate !== sr) {
      this.binRate = sr;
      this.binMidi.fill(-1);
      for (let k = 1; k < half; k++) {
        const m = Math.round(69 + 12 * Math.log2((k * sr) / N / 440));
        if (m >= MIDI_LO && m <= MIDI_HI) this.binMidi[k] = m - MIDI_LO;
      }
      for (let b = 0; b < BANDS; b++) {
        const lo = F_LO * Math.pow(F_HI / F_LO, b / BANDS), hi = F_LO * Math.pow(F_HI / F_LO, (b + 1) / BANDS);
        const k0 = Math.max(1, Math.round((lo * N) / sr)), k1 = Math.min(half - 1, Math.round((hi * N) / sr) - 1);
        this.bandLo[b] = Math.min(k0, half - 1); this.bandHi[b] = Math.max(this.bandLo[b]!, k1);
      }
    }
    const b = this.last(N, this.winBuf);
    let sq = 0, pk = 0;
    for (let i = 0; i < N; i++) { const v = b[i]!; sq += v * v; if (Math.abs(v) > pk) pk = Math.abs(v); this.re[i] = v * this.han[i]!; this.im[i] = 0; }
    const rms = Math.sqrt(sq / N);
    const spec = new Uint8Array(BANDS);
    let peakHz = -1, peakDb = DB_FLOOR, centroid = 0, flatness = 0;
    const crest = rms > 0 ? 20 * Math.log10(pk / rms) : 0;
    const t = this.now;
    const voices = new Float32Array(VOICES).fill(NaN);
    let label: string | null = null, hz = -1;
    const wc = new Float32Array(12);
    if (rms >= SILENT_RMS) {
      this.fft.transform(this.re, this.im);
      // the spectrum in log bands (a full-scale sine: |X| = N / 4, 0 dBFS), the centroid and the flatness
      const toDb = 4 / N;
      let top = 0, topK = -1, fs = 0, ms = 0, lg = 0, pw = 0, nb = 0;
      for (let k = 1; k < half; k++) {
        const mg = Math.hypot(this.re[k]!, this.im[k]!);
        const f = (k * sr) / N;
        fs += f * mg; ms += mg;
        if (f >= F_LO && f <= F_HI) { const p2 = mg * mg + 1e-20; lg += Math.log(p2); pw += p2; nb++; }
      }
      for (let bd = 0; bd < BANDS; bd++) {
        let m = 0, mk = -1;
        for (let k = this.bandLo[bd]!; k <= this.bandHi[bd]!; k++) { const v = Math.hypot(this.re[k]!, this.im[k]!); if (v > m) { m = v; mk = k; } }
        const db = 20 * Math.log10(m * toDb + 1e-12);
        spec[bd] = Math.max(0, Math.min(255, Math.round(((db - DB_FLOOR) / -DB_FLOOR) * 255)));
        if (m > top) { top = m; topK = mk; }
      }
      if (topK > 0) { peakHz = (topK * sr) / N; peakDb = 20 * Math.log10(top * toDb + 1e-12); }
      centroid = ms > 0 ? fs / ms : 0;
      flatness = nb && pw > 0 ? Math.exp(lg / nb) / (pw / nb) : 0;
      const e = new Float32Array(NB);
      for (let k = 1; k < half; k++) {
        const bin = this.binMidi[k]!;
        if (bin < 0) continue;
        const mg = Math.hypot(this.re[k]!, this.im[k]!);
        if (mg > e[bin]!) e[bin] = mg;
      }
      // the notes, each on the line nearest its last note (Song Glide), a line held through 3 empty windows
      const p = pickPitches(e);
      const slots = voiceSlots(p, this.prevVoices);
      const got = new Array<number>(VOICES).fill(NaN);
      p.slice(-VOICES).forEach((m, k) => { got[slots[k]!] = m; });
      for (let v = 0; v < VOICES; v++) {
        if (!isNaN(got[v]!)) { voices[v] = got[v]!; this.prevVoices[v] = got[v]!; this.gap[v] = 0; }
        else if (!isNaN(this.prevVoices[v]!) && p.length > 0 && ++this.gap[v]! <= 3) voices[v] = this.prevVoices[v]!;
        else { this.gap[v] = 99; this.prevVoices[v] = NaN; }
      }
      const chroma = new Float64Array(12);
      for (let bin = 0; bin < NB; bin++) {
        const m = MIDI_LO + bin;
        if (m >= 40 && m <= 88) chroma[m % 12] = chroma[m % 12]! + e[bin]!;
      }
      const c = detectChord(chroma);
      label = c ? chordLabel(c) : null;
      // the key: the chroma of about the last 20 s, normalised per window so a loud passage does not rule
      let cs = 0;
      for (let i = 0; i < 12; i++) cs += chroma[i]!;
      for (let i = 0; i < 12; i++) { const v = cs > 0 ? chroma[i]! / cs : 0; wc[i] = v; this.chroma[i] = this.chroma[i]! * 0.995 + v; }
      hz = autoCorrelate(b.subarray(N - 4096), sr);
    } else {
      this.prevVoices.fill(NaN);
      this.chroma.forEach((v, i) => { this.chroma[i] = v * 0.995; });
    }
    this.key = detectKey(this.chroma) ?? this.key;
    // the chord now: a new one must hold 3 windows (0.3 s) to take over (Song Glide's steadying, live)
    this.labels.push(label);
    if (this.labels.length > 3) this.labels.shift();
    if (this.labels.length === 3 && this.labels.every((x) => x === label)) this.chord = label;
    if (rms < SILENT_RMS) this.chord = null;
    // tempo and the beat grid, once a second from the last 10 s of attacks
    if (t - this.lastTempoAt >= 1) { this.lastTempoAt = t; this.fitTempo(t); }
    let beat: 0 | 1 | 2 = 0;
    if (this.bpm > 0) {
      const per = 60 / this.bpm;
      const k0 = Math.ceil((t - HOP_S - this.beatT0) / per), k1 = Math.floor((t - this.beatT0) / per);
      if (k1 >= k0) {
        const k = k1;
        this.beatInBar = ((k - this.downOffset) % 4 + 4) % 4;
        beat = this.beatInBar === 0 ? 2 : 1;
      }
    } else this.beatInBar = -1;
    this.history.push({ t, voices, chord: this.chord, onset: this.pendingOnset, beat, hz, rms, chroma: wc, spec, peakHz, peakDb, centroid, flatness, crest: rms >= SILENT_RMS ? crest : 0 });
    this.pendingOnset = 0;
    if (this.history.length > KEEP) this.history.splice(0, this.history.length - KEEP);
    this.changed.forEach((fn) => fn());
  }

  private fitTempo(t: number): void {
    const fr = this.rate / FLUX_HOP;
    const tempo = this.onsets.length >= 6 ? detectTempo(this.flux, fr) : null;
    if (!tempo || tempo.conf < 0.05) { if (!this.onsets.length || t - this.onsets[this.onsets.length - 1]!.t > 4) this.bpm = 0; return; }
    // steady: follow a new tempo slowly unless it is far off
    this.bpm = this.bpm && Math.abs(tempo.bpm - this.bpm) < 4 ? this.bpm * 0.8 + tempo.bpm * 0.2 : tempo.bpm;
    const p = 60 / this.bpm;
    // the grid's phase: the one the attacks fit best (Song Glide's beatGrid)
    let bestPh = 0, bestS = -1;
    for (let k = 0; k < 40; k++) {
      const ph = (k / 40) * p;
      let s = 0;
      for (const o of this.onsets) {
        const d = (((o.t - ph) % p) + p) % p;
        const e = Math.min(d, p - d) / p;
        s += o.s * Math.exp(-(e * e) / 0.004);
      }
      if (s > bestS) { bestS = s; bestPh = ph; }
    }
    // the downbeat: the beat of four carrying the most attack
    const slot = [0, 0, 0, 0];
    for (const o of this.onsets) {
      const i = Math.round((o.t - bestPh) / p);
      if (Math.abs(o.t - (bestPh + i * p)) < p * 0.2) slot[((i % 4) + 4) % 4] = slot[((i % 4) + 4) % 4]! + o.s;
    }
    this.beatT0 = bestPh;
    this.downOffset = slot.indexOf(Math.max(...slot));
  }
}

