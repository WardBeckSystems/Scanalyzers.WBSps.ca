/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (1@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/** The SCANALYZERS' analysis off the page's thread: blocks in, each 0.1 s window (and the key, tempo, beat) out. */
import { ScanEngine } from './engine';

const e = new ScanEngine();
e.onChange(() => {
  const win = e.history[e.history.length - 1];
  (self as unknown as Worker).postMessage({ win, key: e.key, bpm: e.bpm, beatInBar: e.beatInBar });
  e.history.length = 0; // the page keeps the history (scan.ts); the worker holds no second copy
});
self.onmessage = (m: MessageEvent<{ x: Float32Array; rate: number }>) => e.push(m.data.x, m.data.x, m.data.rate);
