// essentia-factory.ts — lazy-loads essentia WASM + extractor
// Browser-only: instantiates in Web Worker (never on main thread).

import EssentiaExtractor from "essentia.js/dist/essentia.js-extractor.es.js";
import initWasm from "essentia.js/dist/essentia-wasm.web.js";
import wasmBinary from "essentia.js/dist/essentia-wasm.web.wasm";

export interface EssentiaExtractorInstance {
  analyze(signal: Float32Array, profile: string, sampleRate: number): {
    bpm: number;
    key: string;
    scale: string;
    strength: number;
  };
}

let extractorPromise: Promise<EssentiaExtractorInstance> | undefined;

export function getExtractorAsync(): Promise<EssentiaExtractorInstance> {
  extractorPromise ??= initWasm({ wasmBinary }).then((wasm): EssentiaExtractorInstance => {
    const extractor = new EssentiaExtractor(wasm, false);
    return {
      analyze(samples, profile, sampleRate) {
        const vector = extractor.arrayToVector(samples);
        try {
          const { bpm } = extractor.PercivalBpmEstimator(
            vector, undefined, undefined, undefined, undefined, undefined, undefined, sampleRate,
          );
          const key = extractor.KeyExtractor(
            vector, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, profile, sampleRate,
          );
          return { bpm, ...key };
        } finally {
          vector.delete();
        }
      },
    };
  }).catch((error) => {
    extractorPromise = undefined;
    throw error;
  });
  return extractorPromise;
}
