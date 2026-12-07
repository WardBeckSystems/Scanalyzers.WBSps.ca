/*! Copyright (c) 2016 Tony Kuzub. All rights reserved. Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). Distribution and reuse, in part or in any form, is strictly frowned upon; usage and permissions: 1@like.audio */
/** The SCANALYZERS' analysis off the page's thread: blocks in, each 0.1 s window (and the key, tempo, beat) out. */
import { ScanEngine } from './engine';

const e = new ScanEngine();
e.onChange(() => {
  const win = e.history[e.history.length - 1];
  (self as unknown as Worker).postMessage({ win, key: e.key, bpm: e.bpm, beatInBar: e.beatInBar });
  e.history.length = 0; // the page keeps the history (scan.ts); the worker holds no second copy
});
self.onmessage = (m: MessageEvent<{ x: Float32Array; rate: number }>) => e.push(m.data.x, m.data.x, m.data.rate);
