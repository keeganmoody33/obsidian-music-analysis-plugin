// essentia-factory.ts — lazy-loads essentia WASM + extractor
// Browser-only: instantiates in Web Worker (never on main thread).

import EssentiaExtractor from "essentia.js/dist/essentia.js-extractor.es.js";
import { EssentiaWASM } from "essentia.js/dist/essentia-wasm.es.js";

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
  extractorPromise ??= new Promise<void>((resolve, reject) => {
    // The self-contained ES build supports workers and initializes asynchronously.
    if (EssentiaWASM.calledRun) resolve();
    else {
      EssentiaWASM.onRuntimeInitialized = resolve;
      EssentiaWASM.onAbort = (reason) => reject(new Error(String(reason)));
    }
  }).then((): EssentiaExtractorInstance => {
    const extractor = new EssentiaExtractor(EssentiaWASM, false);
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
  });
  return extractorPromise;
}
