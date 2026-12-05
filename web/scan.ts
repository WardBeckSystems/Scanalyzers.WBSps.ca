/*! Copyright (c) 2026 Ward-Beck Systems (Ward-Beck.com - Ward-Beck.ca). All rights reserved. */
/**
 * The page's side of the SCANALYZERS engine: every metered block (mono) goes to the worker (worker.ts), which
 * runs engine.ts; each window it sends back joins the history here. The page's thread only copies samples.
 * Lazy (user, 2026-12-04: "if not on screen … not consuming things"): the worker is made when the rack comes on
 * screen (start) and ended when it goes (stop); the history kept here stays, and grows only while it shows.
 */
import type { Key } from './glide';
import type { Win } from './engine';

const KEEP = 3000; // five minutes, as engine.ts

class Scan {
  readonly history: Win[] = [];
  key: Key | null = null;
  bpm = 0;
  beatInBar = -1;
  private changed = new Set<() => void>();
  private worker: Worker | null = null;
  /** The analysis on: the worker made */
  start(): void {
    if (this.worker) return;
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (m: MessageEvent<{ win: Win; key: Key | null; bpm: number; beatInBar: number }>) => {
      const d = m.data;
      this.history.push(d.win);
      if (this.history.length > KEEP) this.history.splice(0, this.history.length - KEEP);
      this.key = d.key; this.bpm = d.bpm; this.beatInBar = d.beatInBar;
      this.changed.forEach((fn) => fn());
    };
  }
  /** The analysis off: the worker ended (nothing runs, nothing is held but the history) */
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
