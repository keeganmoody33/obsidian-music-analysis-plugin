/**
 * Formats key output from essentia.js KeyExtractor.
 * Uses the `edma` profile for electronic music.
 * When confidence is low and torn between a key and its relative,
 * surfaces both (e.g. "Cm / Eb").
 */

export interface KeyResult {
  key: string;           // e.g. "Cm"
  scale: string;         // e.g. "minor" or "major"
  relativeKey?: string;  // e.g. "Eb"
  confidence: number;    // 0.0–1.0
}

export const CHROMATIC = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

const FLAT_TO_SHARP: Record<string, string> = {
  Db: "C#", Eb: "D#", Gb: "F#", Ab: "G#", Bb: "A#",
};

export function chromaticIndex(key: string): number {
  return CHROMATIC.indexOf(FLAT_TO_SHARP[key] ?? key);
}

// Mapping of relative keys: minor → relative major
const RELATIVE_MAP: Record<string, string> = {
  "Am": "C",   "Em": "G",   "Bm": "D",   "F#m": "A",
  "C#m": "E",  "G#m": "B",  "D#m": "F#", "A#m": "C#",
  "Dm": "F",   "Gm": "Bb",  "Cm": "Eb",  "Fm": "Ab",
};
// Invert for major → relative minor
const RELATIVE_MAP_INV: Record<string, string> = Object.fromEntries(
  Object.entries(RELATIVE_MAP).map(([k, v]) => [v, k]),
);

export function getRelativeKey(note: string, scale: string): string | undefined {
  const minor = scale === "minor";
  const map = minor ? RELATIVE_MAP : RELATIVE_MAP_INV;
  const display = minor ? `${note}m` : note;
  if (map[display]) return map[display];
  const pitch = chromaticIndex(note);
  if (pitch === -1) return undefined;
  return Object.entries(map).find(([key]) =>
    chromaticIndex(key.replace(/m$/, "")) === pitch
  )?.[1];
}

export function formatKey(
  key: string,
  scale: string,
  rawConfidence: number,
): KeyResult {
  let confidence = rawConfidence;
  const note = key.replace(/m$/, "");
  const isMinor = scale.toLowerCase() === "minor" || key.endsWith("m");
  const display = isMinor ? `${note}m` : note;

  // Determine if torn between relative keys
  let relativeKey: string | undefined;
  if (confidence < 0.5 && confidence > 0.2) {
    relativeKey = getRelativeKey(note, isMinor ? "minor" : "major");
  }

  // Penalize confidence if relative ambiguity is high
  if (relativeKey) {
    confidence *= 0.8;
  }

  return {
    key: display,
    scale: isMinor ? "minor" : "major",
    relativeKey,
    confidence: Math.round(confidence * 100) / 100,
  };
}

export function parseDetectedKey(display: string) {
  const [primary, relativeKey] = display.split(" / ");
  const minor = primary.endsWith("m");
  return {
    key: minor ? primary.slice(0, -1) : primary,
    scale: minor ? "minor" : "major",
    relativeKey,
  };
}
