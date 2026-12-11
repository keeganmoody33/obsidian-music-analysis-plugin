// types/essentia.d.ts — Minimal declarations for essentia.js ES modules

declare module "essentia.js/dist/essentia.js-extractor.es.js" {
  interface VectorFloat {
    delete(): void;
  }

  export default class EssentiaExtractor {
    constructor(wasm: unknown, debug?: boolean);
    arrayToVector(samples: Float32Array): VectorFloat;
    PercivalBpmEstimator(
      signal: VectorFloat, frameSize?: number, frameSizeOSS?: number,
      hopSize?: number, hopSizeOSS?: number, maxBpm?: number, minBpm?: number,
      sampleRate?: number,
    ): { bpm: number };
    KeyExtractor(
      signal: VectorFloat, averageDetuningCorrection?: boolean, frameSize?: number,
      hopSize?: number, hpcpSize?: number, maxFrequency?: number,
      maximumSpectralPeaks?: number, minFrequency?: number, pcpThreshold?: number,
      profileType?: string, sampleRate?: number,
    ): { key: string; scale: string; strength: number };
  }
}

declare module "essentia.js/dist/essentia-wasm.web.js" {
  export default function initWasm(options: { wasmBinary: Uint8Array }): Promise<unknown>;
}

declare module "essentia.js/dist/essentia-wasm.web.wasm" {
  const wasmBinary: Uint8Array;
  export default wasmBinary;
}

declare module "music-analysis-worker" {
  const source: string;
  export default source;
}
