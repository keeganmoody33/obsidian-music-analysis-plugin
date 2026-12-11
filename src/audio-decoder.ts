export const ANALYSIS_SAMPLE_RATE = 44100;

export async function decodeToMonoFloat32(
  audioBuffer: ArrayBuffer,
  sampleRate = ANALYSIS_SAMPLE_RATE,
): Promise<Float32Array> {
  if (typeof OfflineAudioContext === "undefined") {
    throw new Error("OfflineAudioContext not available");
  }

  const ctx = new OfflineAudioContext(1, 1, sampleRate);
  const decoded = await ctx.decodeAudioData(audioBuffer);
  if (decoded.numberOfChannels === 1) return decoded.getChannelData(0).slice();

  const mono = new Float32Array(decoded.length);
  for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
    const samples = decoded.getChannelData(ch);
    for (let i = 0; i < mono.length; i++) {
      mono[i] += samples[i] / decoded.numberOfChannels;
    }
  }
  return mono;
}
