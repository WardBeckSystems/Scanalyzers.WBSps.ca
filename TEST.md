# Test: SCANALYZERS (MUSIC)

The song analyzer live on what the XTM meters: CM-1 CHORDS … CM-4 GUITAR, then CM-5 SPECTRUM, CM-6 WATERFALL, CM-7 ASSAY.

## Automated

From the XTM ([XTM.WBSps.ca](https://github.com/WardBeckSystems/XTM.WBSps.ca), where this repo is a submodule):

```sh
node tools/module-test.mjs Scanalyzers.WBSps.ca
```

It runs what [test/module-test.json](test/module-test.json) lists:

- links: every link in this repo's Markdown and HTML resolves, files tracked by git, `#anchors` on their headings
- browser: the XTM built and opened headless, ANALYZERS → MUSIC pressed: at least 4 modules; CM-1, CM-2, CM-3, CM-4 shown; `.sz-screen`; no part spilling out of a module, no script error

Exit 0: every part passed or was skipped. A failure says why under the summary table; the screenshot is in the scratch folder.

## By hand

Start the Audio Tap (`http://localhost:8467`) and open the XTM.

1. Play music into the meters and open ANALYZERS → MUSIC.
2. CM-1 shows the key and the chord now; CM-2 the notes on the keyboard; CM-3 the tempo with the beat lamps; CM-4 the nearest note and its cents (green within ±5).
3. Turn the wheel over a history: it goes back in time; Ctrl+wheel zooms; double-click: now, unzoomed.
4. On the second rack: CM-5 the spectrum with its red peak hold, CM-6 the waterfall (3D: ridgelines), CM-7 the crest factor.
5. Leave the view for more than five minutes and come back: nothing older than five minutes is kept.

## Links

[.github/workflows/links.yml](.github/workflows/links.yml) checks every Markdown link on each push, pull request and weekly
(two at a time; a 429 counts as fine). Outside links from here: add `--external` to the command above.
