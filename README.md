# Scanalyzers.WBSps.ca

SCANALYZERS, a rack of the Ward-Beck XTM: the Scanalyzer's song analyzer (Song Glide), live on whatever the XTM meters
(sound card, browser tab or an MXL flow from the TAP). Song Glide's rows are each a module, and a guitar tuner makes
the rack ten wide. Every module has a red dot-matrix screen and a history beneath it, a window in the theme's meter
face (lamp-lit, its ink and its red, `--sz-*` per theme): newest at the top, 0.1 s a step, five minutes kept; the
wheel goes back; Ctrl+wheel (a trackpad pinch) zooms in: time on all four together, and across NOTES (the keys, named
when wide enough) and the GUITAR cents about the pointer; a double-click returns to now, unzoomed.

| Module | Units | Screen | History |
|---|---|---|---|
| **CM-1 CHORDS** | 3 | the key (Krumhansl-Schmuckler over the last ≈ 20 s), the chord now | the 12 pitch classes lit by their share; each chord where it holds. SLOW (a key, remembered): a chord guess each 2 s, the likeliest three with their probabilities (the screen: the first and its %) |
| **CM-2 NOTES** | 3 | the sounding notes | up to five voice lines over a keyboard, E1 … E7 |
| **CM-3 RHYTHM** | 2 | the tempo; four lamps for the beat in the bar | the attacks, a rule on every beat, red on each downbeat |
| **CM-4 GUITAR** | 2 | the nearest note and its cents | the six strings and a ±50 cent needle; the cents, green within ±5; the chord now as a chord box |

`web/scan.ts` hands every metered block (`XtmAudioEngine.blockTaps`) to a Web Worker (`web/worker.ts`), off the page's
thread; there `web/engine.ts` analyses a window of 8192 samples every 0.1 s. The worker runs only while the rack is on
screen; the history kept stays. `web/glide.ts` is the analysis; `web/index.ts` draws the rack; `web/scanalyzers.css`.

Copyright (c) 2026 Ward-Beck Systems (Ward-Beck.com - Ward-Beck.ca). All rights reserved, except the parts ported
from APK.audio under the MIT licence, which keep it: `web/chords.js` (AUDIO.GuitarChordTab) and, in `web/glide.ts`,
the Song Glide and song assay analysis (SCANALYZER.Like.audio), the FFT (AUDIO.PitchClass-SongAnalyzer) and the pitch
detector (WEB.Frontend-Assets `pitch-detect.js`).
