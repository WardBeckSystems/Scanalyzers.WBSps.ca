/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (1@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The page's side of the SCANALYZERS engine: every metered block (mono) goes to the worker (worker.ts), which
 * runs engine.ts; each window it sends back joins the history here. The page's thread only copies samples.
 * Lazy (user, 2026-12-04: "if not on screen … not consuming things"): the worker is made when the rack comes on
 * screen (start) and ended when it goes (stop); the history kept here grows only while it shows.
 * Nothing older than 5 minutes, ever (user, 2026-12-05: "no more than 5 min history ever"): each window is
 * stamped when it arrives and purged by the wall clock, on screen or off.
 */
import type { Key } from './glide';
import type { Win } from './engine';

const KEEP = 3000; // five minutes, as engine.ts
const MAX_AGE_MS = 5 * 60 * 1000;

class Scan {
  readonly history: Win[] = [];
  key: Key | null = null;
  bpm = 0;
  beatInBar = -1;
  private changed = new Set<() => void>();
  private worker: Worker | null = null;
  /** when each window in the history arrived (performance.now()) */
  private at: number[] = [];
  constructor() { setInterval(() => this.purge(), 5000); }
  /** Drops every window older than 5 minutes (the worker's audio clock restarts each start, so the wall clock rules) */
  private purge(): void {
    const old = performance.now() - MAX_AGE_MS;
    let n = 0;
    while (n < this.at.length && this.at[n]! < old) n++;
    if (this.history.length > KEEP) n = Math.max(n, this.history.length - KEEP);
    if (!n) return;
    this.history.splice(0, n);
    this.at.splice(0, n);
    this.changed.forEach((fn) => fn());
  }
  /** The analysis on: the worker made */
  start(): void {
    if (this.worker) return;
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (m: MessageEvent<{ win: Win; key: Key | null; bpm: number; beatInBar: number }>) => {
      const d = m.data;
      this.history.push(d.win);
      this.at.push(performance.now());
      this.purge();
      this.key = d.key; this.bpm = d.bpm; this.beatInBar = d.beatInBar;
      this.changed.forEach((fn) => fn());
    };
  }
  /** The analysis off: the worker ended (nothing runs; the history left is purged as it ages) */
  stop(): void {
    this.worker?.terminate();
    this.worker = null;
    this.beatInBar = -1;
  }
  onChange(fn: () => void): void { this.changed.add(fn); }
  /** A metered block: L and R summed to one, handed over (transferred, not copied twice) */
  push(l: Float32Array, r: Float32Array, rate: number): void {
    if (!this.worker) return;
    const x = new Float32Array(l.length);
    const both = r && r.length === l.length && r !== l;
    for (let i = 0; i < x.length; i++) x[i] = both ? (l[i]! + r[i]!) * 0.5 : l[i]!;
    this.worker.postMessage({ x, rate }, [x.buffer]);
  }
}

export const scan = new Scan();
