// analysis-engine.ts — Audio analysis pipeline using essentia.js
import { correctTempo } from "./tempo-correction";
import { formatKey } from "./key-formatter";
import type { EssentiaExtractorInstance } from "./essentia-factory";

export interface AnalysisResult {
  tempo: number;
  rawTempo: number;
  wasCorrected: boolean;
  alternateTempo?: number;
  key: string;
  scale: string;
  keyConfidence: number;
  relativeKey?: string;
  duration: number;
  analysisConfidence: number;
  tempoConfirmed: boolean;  // false until user explicitly confirms
  keyConfirmed: boolean;    // false until user explicitly confirms
  error?: string;
}

/**
 * Run full analysis on decoded mono audio.
 * Requires essentia.js extractor (lazy-loaded in browser; mocked in Node tests).
 */
export async function analyzeAudio(
  monoAudio: Float32Array,
  sampleRate = 44100,
  extractorOverride?: EssentiaExtractorInstance,
): Promise<AnalysisResult> {
  try {
    const extractor = extractorOverride ?? await (await import("./essentia-factory")).getExtractorAsync();
    const duration = monoAudio.length / sampleRate;

    const { bpm: rawTempo, ...keyResult } = extractor.analyze(monoAudio, "edma", sampleRate);
    if (!Number.isFinite(rawTempo)) throw new Error("Could not estimate tempo");
    const corrected = correctTempo(rawTempo);

    const formattedKey = formatKey(keyResult.key, keyResult.scale, keyResult.strength);

    // --- Confidence ---
    let analysisConfidence = keyResult.strength;
    if (corrected.wasCorrected) {
      analysisConfidence *= 0.85; // penalize octave correction
    }

    return {
      tempo: corrected.tempo,
      rawTempo: corrected.rawTempo,
      wasCorrected: corrected.wasCorrected,
      alternateTempo: corrected.alternateTempo,
      key: formattedKey.key,
      scale: formattedKey.scale,
      relativeKey: formattedKey.relativeKey,
      keyConfidence: formattedKey.confidence,
      duration: Math.round(duration * 100) / 100,
      analysisConfidence: Math.round(analysisConfidence * 100) / 100,
      tempoConfirmed: false,
      keyConfirmed: false,
    };
  } catch (err: any) {
    return {
      tempo: 0,
      rawTempo: 0,
      wasCorrected: false,
      key: "",
      scale: "",
      keyConfidence: 0,
      duration: 0,
      analysisConfidence: 0,
      tempoConfirmed: false,
      keyConfirmed: false,
      error: err?.message || String(err),
    };
  }
}
