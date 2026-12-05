/*! Copyright (c) 2026 Ward-Beck Systems (Ward-Beck.com - Ward-Beck.ca). All rights reserved. */
/** Types for chords.js (APK.audio AUDIO.GuitarChordTab, MIT): only what the GUITAR module uses. */
export type Frets = (number | null)[];
export interface GuitarChord { name: string; root: string; rootPc: number; bassPc: number; flats: boolean; tones: { pc: number; deg: string; iv: number }[] }
export interface Voicing { frets: Frets; score: number; fingers: number; barre: unknown; position: number }
export const TUNING: number[];
export const STRING_NAMES: string[];
export function parseChord(text: string): GuitarChord | null;
export function voicings(chord: GuitarChord, bassPc?: number, opts?: { maxFret?: number; span?: number; limit?: number }): Voicing[];
export function windowStart(frets: Frets, rows?: number): number;
