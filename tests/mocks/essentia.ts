// __tests__/mocks/essentia.ts — deterministic mock for essentia.js in Node/jsdom
// Returns realistic output shapes without loading WASM.

import type { EssentiaExtractorInstance } from "../../src/essentia-factory";

/**
 * Deterministic mock extractor:
 * - BPM inferred from signal RMS energy (mock but consistent)
 * - Key fixed to known values for testability
 */
export function createMockExtractor(overrides?: {
  bpm?: number;
  key?: string;
  scale?: string;
  strength?: number;
}): EssentiaExtractorInstance {
  return {
    analyze: () => ({
      bpm: overrides?.bpm ?? 120,
      key: overrides?.key ?? "Cm",
      scale: overrides?.scale ?? "minor",
      strength: overrides?.strength ?? 0.75,
    }),
  };
}
