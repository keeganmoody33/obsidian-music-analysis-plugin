// worker.ts — Web Worker for audio analysis (never blocks UI thread)
// Loaded by the plugin as a URL via URL.createObjectURL or bundled.

import { analyzeAudio, type AnalysisResult } from "./analysis-engine";

// Type-only shim for postMessage in worker context
declare function postMessage(msg: WorkerResponse): void;

export interface WorkerRequest {
  id: number;
  samples: Float32Array;
  sampleRate: number;
}

export type WorkerResponse =
  | { id: number; result: AnalysisResult }
  | { id: number; error: string };

// --- Worker message handler ---
self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  const { id, samples, sampleRate } = data;
  const result = await analyzeAudio(samples, sampleRate);
  postMessage(result.error === undefined ? { id, result } : { id, error: result.error });
};
