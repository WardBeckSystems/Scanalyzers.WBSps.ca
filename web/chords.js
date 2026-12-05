// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
/**
 * Guitar chord theory, pure functions (no DOM): the page (app.js) draws what
 * these return and the tests (test/chords.test.js) hold them.
 *
 *   parseChord('Am7/G')         → { root, quality, bass, ... } or null
 *   chordTones(chord)           → pitch classes with their degree names
 *   voicings(chord, bassPc)     → playable EADGBE shapes, best first
 *   inversionBasses(chord)      → [{ n, label, pc }] root, 1st, 2nd, 3rd…
 *   identify(frets)             → what the chord under the fingers could be
 *   tabColumn / tabSheet        → plain-text tab
 *
 * A shape is six frets, low E to high E: a number (0 = open) or null (muted).
 */

/** Standard tuning, low to high, as MIDI note numbers: E2 A2 D3 G3 B3 E4. */
export const TUNING = [40, 45, 50, 55, 59, 64];
export const STRING_NAMES = ['E', 'A', 'D', 'G', 'B', 'e'];

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** The twelve roots the picker offers, in the spelling a guitarist reads. */
export const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

/**
 * Chord qualities. `iv` is in stacking order (root, third, fifth, seventh,
 * extension) — that order is what an inversion counts: 1st = iv[1] in the bass.
 * `deg` names each interval for the dot labels. `opt` = tones a voicing may drop.
 */
export const QUALITIES = [
    { suffix: '',      name: 'major',            iv: [0, 4, 7],         deg: ['R', '3', '5'] },
    { suffix: 'm',     name: 'minor',            iv: [0, 3, 7],         deg: ['R', 'b3', '5'] },
    { suffix: '7',     name: 'dominant 7th',     iv: [0, 4, 7, 10],     deg: ['R', '3', '5', 'b7'], opt: [7] },
    { suffix: 'maj7',  name: 'major 7th',        iv: [0, 4, 7, 11],     deg: ['R', '3', '5', '7'], opt: [7] },
    { suffix: 'm7',    name: 'minor 7th',        iv: [0, 3, 7, 10],     deg: ['R', 'b3', '5', 'b7'], opt: [7] },
    { suffix: 'sus4',  name: 'suspended 4th',    iv: [0, 5, 7],         deg: ['R', '4', '5'] },
    { suffix: 'sus2',  name: 'suspended 2nd',    iv: [0, 2, 7],         deg: ['R', '2', '5'] },
    { suffix: '5',     name: 'power chord',      iv: [0, 7],            deg: ['R', '5'] },
    { suffix: '6',     name: 'major 6th',        iv: [0, 4, 7, 9],      deg: ['R', '3', '5', '6'], opt: [7] },
    { suffix: 'm6',    name: 'minor 6th',        iv: [0, 3, 7, 9],      deg: ['R', 'b3', '5', '6'], opt: [7] },
    { suffix: 'add9',  name: 'added 9th',        iv: [0, 4, 7, 2],      deg: ['R', '3', '5', '9'], opt: [7] },
    { suffix: 'madd9', name: 'minor added 9th',  iv: [0, 3, 7, 2],      deg: ['R', 'b3', '5', '9'], opt: [7] },
    { suffix: '7sus4', name: '7th suspended 4th', iv: [0, 5, 7, 10],    deg: ['R', '4', '5', 'b7'], opt: [7] },
    { suffix: 'dim',   name: 'diminished',       iv: [0, 3, 6],         deg: ['R', 'b3', 'b5'] },
    { suffix: 'aug',   name: 'augmented',        iv: [0, 4, 8],         deg: ['R', '3', '#5'] },
    { suffix: 'm7b5',  name: 'half-diminished',  iv: [0, 3, 6, 10],     deg: ['R', 'b3', 'b5', 'b7'] },
    { suffix: 'dim7',  name: 'diminished 7th',   iv: [0, 3, 6, 9],      deg: ['R', 'b3', 'b5', 'bb7'] },
    { suffix: 'mMaj7', name: 'minor-major 7th',  iv: [0, 3, 7, 11],     deg: ['R', 'b3', '5', '7'], opt: [7] },
    { suffix: '9',     name: 'dominant 9th',     iv: [0, 4, 7, 10, 2],  deg: ['R', '3', '5', 'b7', '9'], opt: [7] },
    { suffix: 'maj9',  name: 'major 9th',        iv: [0, 4, 7, 11, 2],  deg: ['R', '3', '5', '7', '9'], opt: [7] },
    { suffix: 'm9',    name: 'minor 9th',        iv: [0, 3, 7, 10, 2],  deg: ['R', 'b3', '5', 'b7', '9'], opt: [7] },
    { suffix: '6/9',   name: 'six-nine',         iv: [0, 4, 7, 9, 2],   deg: ['R', '3', '5', '6', '9'], opt: [7] },
    // Tune of Day's 11th: 1-5-b7-9-11, the third left out.
    { suffix: '11',    name: 'dominant 11th',    iv: [0, 7, 10, 2, 5],  deg: ['R', '5', 'b7', '9', '11'], opt: [7] }
];

/** Other spellings people (and Tune of Day) write, folded onto the table's suffixes. */
const ALIASES = {
    'M': '', 'maj': '', 'major': '', 'min': 'm', 'mi': 'm', '-': 'm', 'minor': 'm',
    'M7': 'maj7', 'Maj7': 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7', 'ma7': 'maj7',
    'min7': 'm7', '-7': 'm7', 'mi7': 'm7', 'dom7': '7',
    '°': 'dim', 'o': 'dim', '°7': 'dim7', 'o7': 'dim7', 'ø': 'm7b5', 'ø7': 'm7b5', 'm7♭5': 'm7b5', 'min7b5': 'm7b5',
    '+': 'aug', '#5': 'aug', 'sus': 'sus4', '7sus': '7sus4', 'add2': 'add9', '2': 'sus2', '4': 'sus4',
    '69': '6/9', 'M9': 'maj9', 'min9': 'm9', 'mmaj7': 'mMaj7', 'm(maj7)': 'mMaj7', 'mM7': 'mMaj7',
    'min6': 'm6', 'madd2': 'madd9'
};

const mod12 = (n) => ((n % 12) + 12) % 12;

/** 'C#' / 'Db' / 'B♭' → pitch class, or null. */
export function notePc(name) {
    const m = /^([A-Ga-g])([#♯b♭]*)$/.exec(String(name || '').trim());
    if (!m) return null;
    let pc = LETTER_PC[m[1].toUpperCase()];
    for (const a of m[2]) pc += (a === '#' || a === '♯') ? 1 : -1;
    return mod12(pc);
}

/** Flats for roots spelled with b and for F, Bb, Eb… keys; sharps otherwise. */
export function prefersFlats(rootName) {
    return /[b♭]/.test(rootName) || rootName === 'F' || rootName === 'Dm' || rootName === 'Gm';
}

export function pcName(pc, flats = false) {
    return (flats ? FLATS : SHARPS)[mod12(pc)];
}

/**
 * 'Am7', 'F#m7b5', 'Cmaj9', 'Bb6/9', 'D/F#', 'G°7' → a chord, or null when the
 * name is not one this table knows.
 */
export function parseChord(text) {
    const s = String(text || '').trim().replace(/♭/g, 'b').replace(/♯/g, '#');
    const m = /^([A-G](?:#|b)?)(.*)$/.exec(s);
    if (!m) return null;
    let rest = m[2].trim();
    let bassName = null;
    // A slash bass names a note; the slash inside '6/9' does not, so it stays.
    const slash = /^(.*)\/([A-G](?:#|b)?)$/.exec(rest);
    if (slash) { rest = slash[1]; bassName = slash[2]; }
    const suffix = Object.prototype.hasOwnProperty.call(ALIASES, rest) ? ALIASES[rest] : rest;
    const quality = QUALITIES.find(q => q.suffix === suffix);
    if (!quality) return null;
    return makeChord(m[1], quality, bassName);
}

/** A chord from a root spelling, a QUALITIES row (or its suffix) and an optional bass. */
export function makeChord(rootName, quality, bassName = null) {
    const q = typeof quality === 'string' ? QUALITIES.find(x => x.suffix === quality) : quality;
    const rootPc = notePc(rootName);
    if (!q || rootPc === null) return null;
    const flats = prefersFlats(rootName);
    const bassPc = bassName === null || bassName === undefined ? null : notePc(bassName);
    const chord = {
        root: rootName, rootPc, quality: q, flats,
        bassPc: bassPc === null ? rootPc : bassPc,
        tones: q.iv.map((iv, i) => ({ pc: mod12(rootPc + iv), deg: q.deg[i], iv }))
    };
    chord.name = chordName(chord);
    return chord;
}

/** 'Am', 'Am/C' — the slash only when the bass is not the root. */
export function chordName(chord, bassPc = chord.bassPc) {
    const base = chord.root + chord.quality.suffix;
    return bassPc === chord.rootPc ? base : `${base}/${pcName(bassPc, chord.flats)}`;
}

/** The degree a pitch class plays in this chord ('R', 'b3', '5'…), or ''. */
export function degreeOf(chord, pc) {
    const t = chord.tones.find(x => x.pc === mod12(pc));
    return t ? t.deg : '';
}

const ORDINALS = ['Root position', '1st inversion', '2nd inversion', '3rd inversion', '4th inversion'];

/** Each inversion the chord has: n = 0 root position, 1 = third in the bass… */
export function inversionBasses(chord) {
    return chord.tones.map((t, n) => ({ n, label: ORDINALS[n] || `${n}th inversion`, short: n === 0 ? 'Root' : ORDINALS[n].split(' ')[0], pc: t.pc, deg: t.deg }));
}

/** Which inversion a bass note makes (0…), or -1 when the bass is not a chord tone. */
export function inversionOf(chord, bassPc) {
    return chord.tones.findIndex(t => t.pc === mod12(bassPc));
}

export function inversionLabel(chord, bassPc) {
    const n = inversionOf(chord, bassPc);
    return n < 0 ? `${pcName(bassPc, chord.flats)} in the bass` : (ORDINALS[n] || `${n}th inversion`);
}

/** The sounding MIDI notes of a shape, low to high (muted strings left out). */
export function shapeNotes(frets) {
    return frets.map((f, s) => f === null || f === undefined ? null : TUNING[s] + f).filter(n => n !== null);
}

/** Fretting fingers a shape needs, counting a barre at its lowest fret as one. */
export function fingering(frets) {
    const fretted = frets.map((f, s) => ({ f, s })).filter(x => x.f !== null && x.f > 0);
    if (!fretted.length) return { fingers: 0, barre: null };
    const low = Math.min(...fretted.map(x => x.f));
    const atLow = fretted.filter(x => x.f === low);
    if (fretted.length <= 4 && atLow.length < 2) return { fingers: fretted.length, barre: null };
    if (atLow.length >= 2) {
        // A barre at `low` from its lowest string up to the top string it covers;
        // every sounding string under it must be at or above the barre fret.
        const from = atLow[0].s, to = atLow[atLow.length - 1].s;
        let ok = true;
        for (let s = from; s <= to; s++) if (frets[s] === 0) ok = false;
        if (ok) {
            const above = fretted.filter(x => x.f > low).length;
            const asBarre = 1 + above;
            if (fretted.length <= 4 && fretted.length <= asBarre) return { fingers: fretted.length, barre: null };
            return { fingers: asBarre, barre: { fret: low, from, to } };
        }
    }
    return { fingers: fretted.length, barre: null };
}

/**
 * Every playable shape of `chord` with `bassPc` as its lowest note, best first.
 * Playable: fretted notes within four frets, at most four fingers (a barre is
 * one), at least four strings sounding (three for a two-note power chord), each
 * chord tone present (an optional perfect fifth may be dropped), muted strings
 * only from the low side plus at most one more.
 */
export function voicings(chord, bassPc = chord.bassPc, { maxFret = 15, span = 3, limit = 40 } = {}) {
    const pcs = new Set(chord.tones.map(t => t.pc));
    const optional = new Set((chord.quality.opt || []).map(iv => mod12(chord.rootPc + iv)));
    const required = [...pcs].filter(pc => !optional.has(pc));
    const minStrings = chord.tones.length <= 2 ? 2 : 4;
    const found = new Map();

    for (let base = 0; base <= maxFret - span; base++) {
        const lo = Math.max(1, base), hi = base + span;
        const options = TUNING.map((open) => {
            const opts = [null];
            if (pcs.has(mod12(open))) opts.push(0);
            for (let f = lo; f <= hi; f++) if (pcs.has(mod12(open + f))) opts.push(f);
            return opts;
        });
        const frets = new Array(6);
        const walk = (s) => {
            if (s === 6) { consider(frets.slice()); return; }
            for (const o of options[s]) { frets[s] = o; walk(s + 1); }
        };
        walk(0);
    }

    function consider(frets) {
        const sounding = frets.filter(f => f !== null).length;
        if (sounding < minStrings) return;
        const first = frets.findIndex(f => f !== null);
        if (mod12(TUNING[first] + frets[first]) !== mod12(bassPc)) return;
        // Mutes: the low-side run is free; anything above the bass costs.
        const innerMutes = frets.slice(first).filter(f => f === null).length;
        if (innerMutes > 1) return;
        const fretted = frets.filter(f => f !== null && f > 0);
        if (fretted.length && Math.max(...fretted) - Math.min(...fretted) > span) return;
        const have = new Set(frets.map((f, s) => f === null ? null : mod12(TUNING[s] + f)).filter(x => x !== null));
        if (!required.every(pc => have.has(pc))) return;
        const { fingers, barre } = fingering(frets);
        if (fingers > 4) return;
        const key = frets.map(f => f === null ? 'x' : f).join(',');
        if (found.has(key)) return;
        const low = fretted.length ? Math.min(...fretted) : 0;
        const opens = frets.filter(f => f === 0).length;
        const missing = [...pcs].filter(pc => !have.has(pc)).length;
        const topMuted = frets[5] === null ? 1 : 0;
        // Lower is better: near the nut, many strings, few fingers, open strings,
        // no muted string in the middle, every chord tone present.
        const score = low * 0.9 + fingers * 0.8 + (barre ? 1.5 : 0) - sounding * 0.7 - opens * 0.4
            + innerMutes * 3 + topMuted * 2 + missing * 1.5
            // Ties: the tighter hand, then the lower frets.
            + (fretted.length ? (Math.max(...fretted) - low) * 0.3 : 0)
            + fretted.reduce((a, f) => a + f, 0) * 0.05;
        found.set(key, { frets, score, fingers, barre, position: low });
    }

    return [...found.values()].sort((a, b) => a.score - b.score || a.position - b.position).slice(0, limit);
}

/** The first fret a five-fret diagram should show so the whole shape fits. */
export function windowStart(frets, rows = 5) {
    const fretted = frets.filter(f => f !== null && f > 0);
    if (!fretted.length) return 1;
    const hi = Math.max(...fretted), lo = Math.min(...fretted);
    if (hi <= rows) return 1;
    return lo;
}

/**
 * What a shape could be: every reading of its notes as a chord in the table,
 * best first. The lowest note decides root position, inversion or slash bass.
 */
export function identify(frets, opts = {}) {
    return identifyNotes(frets.map((f, s) => f === null || f === undefined ? null : TUNING[s] + f), opts);
}

/** The same reading for MIDI notes (Tune of Day's chord): the lowest is the bass. */
export function identifyNotes(notes, { flats = null } = {}) {
    const sounding = notes.filter(n => n !== null && n !== undefined).sort((a, b) => a - b);
    if (sounding.length < 2) return [];
    const bassPc = mod12(sounding[0]);
    const have = new Set(sounding.map(mod12));
    const out = [];
    const tryReadings = (pcs, slashPenalty) => {
        for (const rootPc of pcs) {
            for (let qi = 0; qi < QUALITIES.length; qi++) {
                const q = QUALITIES[qi];
                const tones = q.iv.map(iv => mod12(rootPc + iv));
                const toneSet = new Set(tones);
                if (![...pcs].every(pc => toneSet.has(pc))) continue;
                const missing = tones.filter(pc => !pcs.has(pc));
                const optional = new Set((q.opt || []).map(iv => mod12(rootPc + iv)));
                if (missing.some(pc => !optional.has(pc))) continue;
                if (!missing.length && toneSet.size !== pcs.size) continue;
                const useFlats = flats === null ? false : flats;
                const rootName = useFlats ? FLATS[rootPc] : ROOTS[rootPc];
                const chord = makeChord(rootName, q, pcName(bassPc, prefersFlats(rootName)));
                const inv = inversionOf(chord, bassPc);
                const score = qi * 0.15 + missing.length * 2 + (inv > 0 ? 1 + inv * 0.3 : 0) + slashPenalty;
                out.push({ chord, name: chord.name, inversion: inversionLabel(chord, bassPc), omitted: missing.map(pc => degreeOf(chord, pc)), score });
            }
        }
    };
    tryReadings(have, 0);
    // Nothing fits all the notes: read the upper notes as a chord over a foreign bass.
    if (!out.length && have.size > 2) {
        const upper = new Set([...have].filter(pc => pc !== bassPc));
        if (sounding.slice(1).some(n => mod12(n) === bassPc)) upper.add(bassPc);
        tryReadings(upper, 4);
    }
    const seen = new Set();
    return out.sort((a, b) => a.score - b.score).filter(r => !seen.has(r.name) && seen.add(r.name));
}

/** '0 2 2 1 0 x' style compact shape, low E first: 'x02210'. Frets ≥ 10 get dashes. */
export function shapeCode(frets) {
    const wide = frets.some(f => f !== null && f >= 10);
    return frets.map(f => f === null ? 'x' : String(f)).join(wide ? '-' : '');
}

/** Note names a shape sounds, low to high, one per string ('' for muted). */
export function shapeNoteNames(frets, flats = false) {
    return frets.map((f, s) => f === null ? '' : pcName(TUNING[s] + f, flats));
}

/**
 * Plain-text tab for a list of { name, frets } columns, high e on top as tab is
 * read: a name line, then e B G D A E.
 */
export function tabSheet(columns) {
    if (!columns.length) return '';
    const cells = columns.map(c => {
        const marks = c.frets.map(f => f === null ? 'x' : String(f));
        const w = Math.max(c.name.length, ...marks.map(m => m.length)) + 2;
        return { name: c.name, marks, w };
    });
    const nameLine = '  ' + cells.map(c => (' ' + c.name).padEnd(c.w + 1, ' ')).join('');
    const lines = [nameLine.trimEnd()];
    for (let s = 5; s >= 0; s--) {
        const label = STRING_NAMES[s];
        lines.push(label + '|' + cells.map(c => ('-' + c.marks[s]).padEnd(c.w, '-') + '-').join('') + '|');
    }
    return lines.join('\n');
}
