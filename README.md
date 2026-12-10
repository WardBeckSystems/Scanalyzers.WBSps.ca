# Scanalyzers.WBSps.ca

SCANALYZERS, two racks of the Ward-Beck XTM's data tools (the SCIENCE drop-up): the Scanalyzer's song analyzer (Song Glide) and its spectrum, waterfall and song assay, live on whatever the XTM meters
(sound card, browser tab or an MXL flow from the TAP). Song Glide's rows are each a module, and a guitar tuner makes
the first rack ten wide; SPECTRUM, WATERFALL and ASSAY the second. Every module has a red dot-matrix screen and a history beneath it, a window in the theme's meter
face (lamp-lit, its ink and its red, `--sz-*` per theme): newest at the top, 0.1 s a step, five minutes kept and never more (older windows purged, on screen or off); the
wheel goes back; Ctrl+wheel (a trackpad pinch) zooms in: time on all four together, and across NOTES (the keys, named
when wide enough) and the GUITAR cents about the pointer; a double-click returns to now, unzoomed.

| Module | Units | Screen | History |
|---|---|---|---|
| **CM-1 CHORDS** | 3 | the key (Krumhansl-Schmuckler over the last ≈ 20 s), the chord now | the 12 pitch classes lit by their share; each chord where it holds. SLOW (a key, remembered): a chord guess each 2 s, the likeliest three with their probabilities (the screen: the first and its %) |
| **CM-2 NOTES** | 3 | the sounding notes | up to five voice lines over a keyboard, E1 … E7 |
| **CM-3 RHYTHM** | 2 | the tempo; four lamps for the beat in the bar | the attacks, a rule on every beat, red on each downbeat |
| **CM-4 GUITAR** | 2 | the nearest note and its cents | the six strings and a ±50 cent needle; the cents, green within ±5; the chord now as a chord box |
| **CM-5 SPECTRUM** | 4 | the loudest note and its frequency | the spectrum now (120 log bands, 30 Hz … 16 kHz, −96 … 0 dBFS), its peak held over 3 s red, the loudest frequency marked, an A on every octave (the Scanalyzer Examiner's spectrum, live) |
| **CM-6 WATERFALL** | 4 | the loudest band's level, dBFS | the spectra down the window in the Scanalyzer's Sunset colours (its waterfall freq); 3D: the same as ridgelines, the newest at the front (its 3d spectrum) |
| **CM-7 ASSAY** | 2 | the crest factor | the spectral centroid (a log frequency line), the flatness (red, tonal … noise) and the crest factor (a bar), the Scanalyzer's song assay |

`web/scan.ts` hands every metered block (`XtmAudioEngine.blockTaps`) to a Web Worker (`web/worker.ts`), off the page's
thread; there `web/engine.ts` analyses a window of 8192 samples every 0.1 s. The worker runs only while the rack is on
screen; the history kept stays. `web/glide.ts` is the analysis; each module its own repo, mounted here as `CM-1.WBSps.ca/` CHORDS … `CM-7.WBSps.ca/` ASSAY (CM = Computer Module, software only; its drawing in `web/CM-n.ts`), the parts they share in `web/kit.ts`; `web/index.ts` assembles the rack; `web/scanalyzers.css`.

Test procedure and link check: [TEST.md](TEST.md).

Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version
2.0 (http://www.apache.org/licenses/LICENSE-2.0), except the parts ported from APK.audio under the MIT licence, which keep it: `web/chords.js` (AUDIO.GuitarChordTab) and, in `web/glide.ts`,
the Song Glide and song assay analysis (SCANALYZER.Like.audio), the FFT (AUDIO.PitchClass-SongAnalyzer) and the pitch
detector (WEB.Frontend-Assets `pitch-detect.js`).
