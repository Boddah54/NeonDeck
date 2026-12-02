/**
 * Synthesizes a lush stereo 80s Synthwave plate/hall impulse response buffer.
 */
export function createSynthwaveImpulse(ctx: BaseAudioContext, decaySeconds: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const clampedDecay = Math.max(0.4, Math.min(8.0, decaySeconds));
  const length = Math.floor(sampleRate * clampedDecay);
  const impulse = ctx.createBuffer(2, length, sampleRate);

  const left = impulse.getChannelData(0);
  const right = impulse.getChannelData(1);

  // Short pre-delay (~18ms) gives classic 80s gated/hall separation
  const preDelaySamples = Math.floor(sampleRate * 0.018);

  let lpL = 0;
  let lpR = 0;

  for (let i = 0; i < length; i++) {
    if (i < preDelaySamples) {
      left[i] = 0;
      right[i] = 0;
      continue;
    }

    const t = (i - preDelaySamples) / (length - preDelaySamples);
    // Exponential tail envelope with gentle attack fade-in
    const attack = Math.min(1, (i - preDelaySamples) / (sampleRate * 0.015));
    const env = attack * Math.pow(1 - t, 2.4);

    // Stereo decorrelated white noise smoothed with progressive high-frequency damping
    const noiseL = Math.random() * 2 - 1;
    const noiseR = Math.random() * 2 - 1;
    const damp = 0.25 + 0.55 * (1 - t);

    lpL = lpL + damp * (noiseL - lpL);
    lpR = lpR + damp * (noiseR - lpR);

    left[i] = lpL * env * 0.65;
    right[i] = lpR * env * 0.65;
  }

  return impulse;
}
