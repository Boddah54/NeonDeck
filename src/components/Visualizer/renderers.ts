export interface VisualizerFrame {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  timeSec: number;
  freq: Uint8Array;
  timeDomain: Uint8Array;
  leftWave: Float32Array;
  rightWave: Float32Array;
  bassEnergy: number;
  midEnergy: number;
  highEnergy: number;
  reactivity: number;
  isPlaying: boolean;
  peaks: Float32Array;
  coverImage: HTMLImageElement | null;
}

const STARS = Array.from({ length: 64 }, (_, i) => ({
  x: ((i * 197 + 31) % 1000) / 1000,
  y: ((i * 313 + 73) % 520) / 1000,
  size: 0.7 + ((i * 17) % 15) / 10,
  phase: i * 0.7,
}));

export function drawOutrunHorizon(frame: VisualizerFrame, gridOffsetRef: { value: number }): void {
  const { ctx, width, height, timeSec, freq, bassEnergy, reactivity, isPlaying } = frame;
  const horizonY = height * 0.54;

  // Sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
  sky.addColorStop(0, '#070312');
  sky.addColorStop(0.55, '#190836');
  sky.addColorStop(1, '#3d0b59');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, horizonY);

  // Twinkling stars
  for (const s of STARS) {
    const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(timeSec * 1.4 + s.phase));
    ctx.fillStyle = `rgba(220, 235, 255, ${twinkle * 0.65})`;
    ctx.fillRect(s.x * width, s.y * horizonY * 0.9, s.size, s.size);
  }

  // Synthwave pulsing sun
  const sunRadius = Math.min(width, height) * (0.24 + bassEnergy * 0.045 * reactivity);
  const sunX = width * 0.5;
  const sunY = horizonY - sunRadius * 0.28;

  ctx.save();
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunRadius, 0, Math.PI * 2);
  ctx.clip();

  const sunGrad = ctx.createLinearGradient(0, sunY - sunRadius, 0, sunY + sunRadius);
  sunGrad.addColorStop(0, '#ffe66d');
  sunGrad.addColorStop(0.45, '#ff7b00');
  sunGrad.addColorStop(0.85, '#ff2a85');
  sunGrad.addColorStop(1, '#9d4edd');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(sunX - sunRadius, sunY - sunRadius, sunRadius * 2, sunRadius * 2);

  // Horizontal retro cutouts on lower half of sun
  ctx.fillStyle = '#1b0739';
  for (let i = 0; i < 6; i++) {
    const sliceY = sunY + sunRadius * (0.1 + i * 0.14);
    const sliceH = 1.5 + i * 1.6;
    ctx.fillRect(sunX - sunRadius, sliceY, sunRadius * 2, sliceH);
  }
  ctx.restore();

  // Sun outer glow
  const glow = ctx.createRadialGradient(sunX, sunY, sunRadius * 0.6, sunX, sunY, sunRadius * 1.8);
  glow.addColorStop(0, `rgba(255, 42, 133, ${0.22 + bassEnergy * 0.2})`);
  glow.addColorStop(1, 'rgba(255, 42, 133, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, horizonY);

  // Wireframe FFT mountain silhouette on horizon
  const mountainPts = 72;
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  for (let i = 0; i <= mountainPts; i++) {
    const norm = i / mountainPts;
    const distFromCenter = Math.abs(norm - 0.5) * 2;
    const bin = Math.min(freq.length - 1, Math.floor(distFromCenter * 180));
    const amp = (freq[bin] / 255) * reactivity;
    const ridgeBase = Math.pow(distFromCenter, 1.35) * height * 0.16;
    const y = horizonY - ridgeBase - amp * height * 0.19 - Math.sin(norm * 24) * 3;
    ctx.lineTo(norm * width, y);
  }
  ctx.lineTo(width, horizonY);
  ctx.closePath();
  ctx.fillStyle = 'rgba(13, 6, 30, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.85)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Ground void
  const groundGrad = ctx.createLinearGradient(0, horizonY, 0, height);
  groundGrad.addColorStop(0, '#14062b');
  groundGrad.addColorStop(1, '#06030d');
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, horizonY, width, height - horizonY);

  // Perspective 3D grid accelerating with bass
  const speed = (isPlaying ? 0.55 + bassEnergy * 2.2 * reactivity : 0.18) * 0.016;
  gridOffsetRef.value = (gridOffsetRef.value + speed) % 1;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, horizonY, width, height - horizonY);
  ctx.clip();

  // Horizontal perspective lines
  const rows = 14;
  for (let r = 0; r < rows; r++) {
    const t = (r + gridOffsetRef.value) / rows;
    const persp = Math.pow(t, 2.35);
    const y = horizonY + persp * (height - horizonY);
    ctx.strokeStyle = `rgba(255, 42, 133, ${0.15 + persp * 0.55})`;
    ctx.lineWidth = 1 + persp * 0.8;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Radiating vertical lines
  const cols = 18;
  const vanishX = width * 0.5;
  for (let c = -cols; c <= cols; c++) {
    const bottomX = vanishX + c * (width / 11);
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.32)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(vanishX + c * 6, horizonY);
    ctx.lineTo(bottomX, height);
    ctx.stroke();
  }
  ctx.restore();

  // Horizon neon laser line
  ctx.strokeStyle = '#00f0ff';
  ctx.lineWidth = 2;
  ctx.shadowColor = '#00f0ff';
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  ctx.lineTo(width, horizonY);
  ctx.stroke();
  ctx.shadowBlur = 0;
}

export function drawNeonSpectrum(frame: VisualizerFrame): void {
  const { ctx, width, height, freq, reactivity, peaks } = frame;

  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#070312');
  bg.addColorStop(0.76, '#120729');
  bg.addColorStop(1, '#080414');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const baselineY = height * 0.78;
  const maxBarH = height * 0.64;
  const numBars = 64;
  const padX = 24;
  const usableW = width - padX * 2;
  const stepW = usableW / numBars;
  const barW = Math.max(3, stepW * 0.68);

  // Subtle horizontal dB grid
  ctx.strokeStyle = 'rgba(157, 78, 221, 0.14)';
  ctx.lineWidth = 1;
  for (let g = 1; g <= 4; g++) {
    const gy = baselineY - (maxBarH * g) / 4;
    ctx.beginPath();
    ctx.moveTo(padX, gy);
    ctx.lineTo(width - padX, gy);
    ctx.stroke();
  }

  const barGrad = ctx.createLinearGradient(0, baselineY - maxBarH, 0, baselineY);
  barGrad.addColorStop(0, '#ff2a85');
  barGrad.addColorStop(0.45, '#9d4edd');
  barGrad.addColorStop(1, '#00f0ff');

  for (let i = 0; i < numBars; i++) {
    // Logarithmic bin mapping across 20Hz..16kHz
    const t0 = i / numBars;
    const t1 = (i + 1) / numBars;
    const binStart = Math.floor(Math.pow(t0, 1.85) * (freq.length * 0.55));
    const binEnd = Math.max(binStart + 1, Math.floor(Math.pow(t1, 1.85) * (freq.length * 0.55)));

    let sum = 0;
    for (let b = binStart; b < binEnd && b < freq.length; b++) {
      sum += freq[b];
    }
    const avg = sum / Math.max(1, binEnd - binStart);
    const val = Math.min(1, (avg / 255) * reactivity);

    if (val > peaks[i]) {
      peaks[i] = val;
    } else {
      peaks[i] = Math.max(0, peaks[i] - 0.008);
    }

    const x = padX + i * stepW + (stepW - barW) * 0.5;
    const h = Math.max(2, val * maxBarH);

    ctx.fillStyle = barGrad;
    ctx.fillRect(x, baselineY - h, barW, h);

    // Floor reflection
    ctx.fillStyle = 'rgba(0, 240, 255, 0.16)';
    ctx.fillRect(x, baselineY + 2, barW, h * 0.24);

    // Peak-hold cap
    const peakY = baselineY - peaks[i] * maxBarH - 4;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, peakY, barW, 2.2);
  }

  // Horizon floor divider
  ctx.fillStyle = 'rgba(0, 240, 255, 0.35)';
  ctx.fillRect(padX, baselineY, usableW, 1.5);
}

export function drawCyberOscilloscope(frame: VisualizerFrame): void {
  const { ctx, width, height, leftWave, rightWave, reactivity } = frame;

  // Slight persistence trail for CRT phosphor feel
  ctx.fillStyle = 'rgba(7, 3, 18, 0.32)';
  ctx.fillRect(0, 0, width, height);

  // Subtle oscilloscope reticle
  ctx.strokeStyle = 'rgba(157, 78, 221, 0.16)';
  ctx.lineWidth = 1;
  const divsX = 10;
  const divsY = 6;
  for (let i = 1; i < divsX; i++) {
    const x = (width * i) / divsX;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let j = 1; j < divsY; j++) {
    const y = (height * j) / divsY;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  const drawTrace = (samples: Float32Array, color: string, yCenter: number, ampScale: number) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.beginPath();

    const step = Math.max(1, Math.floor(samples.length / 280));
    let first = true;
    for (let i = 0; i < samples.length; i += step) {
      const x = (i / (samples.length - 1)) * width;
      const y = yCenter + samples[i] * ampScale * reactivity;
      if (first) {
        ctx.moveTo(x, y);
        first = false;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
    ctx.restore();
  };

  drawTrace(leftWave, '#00f0ff', height * 0.38, height * 0.28);
  drawTrace(rightWave, '#ff2a85', height * 0.64, height * 0.28);
}

export function drawOrbitalRing(frame: VisualizerFrame): void {
  const { ctx, width, height, timeSec, freq, bassEnergy, reactivity, coverImage } = frame;

  ctx.fillStyle = '#070312';
  ctx.fillRect(0, 0, width, height);

  const cx = width * 0.5;
  const cy = height * 0.5;
  const baseRadius = Math.min(width, height) * 0.26;
  const pulseRadius = baseRadius + bassEnergy * 10 * reactivity;

  // Ambient halo
  const halo = ctx.createRadialGradient(cx, cy, pulseRadius * 0.5, cx, cy, pulseRadius * 2.2);
  halo.addColorStop(0, `rgba(0, 240, 255, ${0.18 + bassEnergy * 0.22})`);
  halo.addColorStop(0.5, `rgba(255, 42, 133, ${0.1 + bassEnergy * 0.15})`);
  halo.addColorStop(1, 'rgba(7, 3, 18, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, width, height);

  // Radial FFT spokes
  const spokes = 96;
  for (let i = 0; i < spokes; i++) {
    const angle = (i / spokes) * Math.PI * 2 - Math.PI / 2 + timeSec * 0.15;
    const bin = Math.floor(((i % (spokes / 2)) / (spokes / 2)) * (freq.length * 0.45));
    const amp = (freq[bin] / 255) * reactivity;
    const len = 6 + amp * Math.min(width, height) * 0.19;

    const x0 = cx + Math.cos(angle) * (pulseRadius + 4);
    const y0 = cy + Math.sin(angle) * (pulseRadius + 4);
    const x1 = cx + Math.cos(angle) * (pulseRadius + 4 + len);
    const y1 = cy + Math.sin(angle) * (pulseRadius + 4 + len);

    const mix = i / spokes;
    ctx.strokeStyle = mix < 0.5 ? '#00f0ff' : '#ff2a85';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  // Center album cover or synthwave disc
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, pulseRadius, 0, Math.PI * 2);
  ctx.clip();

  if (coverImage && coverImage.complete && coverImage.naturalWidth > 0) {
    ctx.drawImage(
      coverImage,
      cx - pulseRadius,
      cy - pulseRadius,
      pulseRadius * 2,
      pulseRadius * 2
    );
  } else {
    const disc = ctx.createLinearGradient(cx - pulseRadius, cy - pulseRadius, cx + pulseRadius, cy + pulseRadius);
    disc.addColorStop(0, '#ffb703');
    disc.addColorStop(0.5, '#ff2a85');
    disc.addColorStop(1, '#7b2cbf');
    ctx.fillStyle = disc;
    ctx.fillRect(cx - pulseRadius, cy - pulseRadius, pulseRadius * 2, pulseRadius * 2);
  }
  ctx.restore();

  // Glowing inner ring border
  ctx.strokeStyle = '#00f0ff';
  ctx.lineWidth = 2.2;
  ctx.shadowColor = '#00f0ff';
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.arc(cx, cy, pulseRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
}

export interface MandalaState {
  depth: number;
  spinPhase: number;
  huePhase: number;
  morphPhase: number;
  smoothBass: number;
  bassBaseline: number;
  bassPunch: number;
  smoothMid: number;
  smoothHigh: number;
  smoothBands: Float32Array;
  lastTimeSec: number;
}

export function createMandalaState(): MandalaState {
  return {
    depth: 0,
    spinPhase: 0,
    huePhase: 190,
    morphPhase: 0,
    smoothBass: 0,
    bassBaseline: 0,
    bassPunch: 0,
    smoothMid: 0,
    smoothHigh: 0,
    smoothBands: new Float32Array(32),
    lastTimeSec: 0,
  };
}

const SYMMETRIES = [6, 8, 10, 12, 16];

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function hsla(h: number, s: number, l: number, a: number): string {
  const hue = ((h % 360) + 360) % 360;
  return `hsla(${hue.toFixed(1)}, ${s}%, ${l}%, ${clamp01(a).toFixed(3)})`;
}

function sampleBand(bands: Float32Array, norm: number): number {
  const n = bands.length;
  if (n === 0) return 0;
  const wrapped = ((norm % 1) + 1) % 1;
  const pos = wrapped * (n - 1);
  const i0 = Math.floor(pos);
  const i1 = Math.min(n - 1, i0 + 1);
  const frac = pos - i0;
  return bands[i0] * (1 - frac) + bands[i1] * frac;
}

function emaStep(current: number, target: number, dt: number, attack: number, release: number): number {
  const rate = target >= current ? attack : release;
  const alpha = 1 - Math.exp(-dt * rate);
  return current + (target - current) * alpha;
}

function applyNeonStroke(
  ctx: CanvasRenderingContext2D,
  hue: number,
  sat: number,
  light: number,
  lineWidth: number,
  alpha: number,
  glowScale: number,
  path2d?: Path2D
): void {
  if (alpha <= 0.005) return;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.strokeStyle = hsla(hue, sat, Math.max(38, light - 10), alpha * 0.14);
  ctx.lineWidth = lineWidth * glowScale;
  if (path2d) ctx.stroke(path2d);
  else ctx.stroke();

  ctx.strokeStyle = hsla(hue, Math.min(100, sat + 4), Math.min(70, light + 2), alpha * 0.78);
  ctx.lineWidth = lineWidth;
  if (path2d) ctx.stroke(path2d);
  else ctx.stroke();
}

function strokeNeonPath(
  ctx: CanvasRenderingContext2D,
  hue: number,
  sat: number,
  light: number,
  lineWidth: number,
  alpha: number,
  glowScale = 2.1
): void {
  applyNeonStroke(ctx, hue, sat, light, lineWidth, alpha, glowScale);
}

function strokeNeonPath2D(
  ctx: CanvasRenderingContext2D,
  path: Path2D,
  hue: number,
  sat: number,
  light: number,
  lineWidth: number,
  alpha: number,
  glowScale = 2.1
): void {
  applyNeonStroke(ctx, hue, sat, light, lineWidth, alpha, glowScale, path);
}

function fillTranslucent(
  ctx: CanvasRenderingContext2D,
  fillStyle: string,
  path2d?: Path2D
): void {
  const prevOp = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = fillStyle;
  if (path2d) ctx.fill(path2d);
  else ctx.fill();
  ctx.globalCompositeOperation = prevOp;
}

function drawSeedOfLifeCore(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  phase: number,
  hue: number,
  bass: number,
  high: number
): void {
  const petalR = Math.max(8, radius * (0.48 + Math.min(0.14, bass * 0.11)));
  const bassCap = Math.min(0.10, bass * 0.08);
  const highCap = Math.min(0.10, high * 0.08);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, petalR, 0, Math.PI * 2);
  strokeNeonPath(ctx, hue + 25, 95, 58, 1.2, 0.20 + bassCap, 2.0);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + phase * 0.55;
    const px = cx + Math.cos(a) * petalR;
    const py = cy + Math.sin(a) * petalR;
    ctx.beginPath();
    ctx.arc(px, py, petalR, 0, Math.PI * 2);
    strokeNeonPath(ctx, hue + i * 18, 92, 56, 1.0, 0.14 + highCap, 1.9);
  }

  ctx.beginPath();
  ctx.arc(cx, cy, petalR * 2, 0, Math.PI * 2);
  strokeNeonPath(ctx, hue + 95, 95, 60, 1.1, 0.16 + bassCap, 2.0);
  ctx.restore();
}

interface AnchorPoint {
  x: number;
  y: number;
}

export function updateMandalaState(frame: VisualizerFrame, state: MandalaState): number {
  const { timeSec, freq, bassEnergy, midEnergy, highEnergy, reactivity, isPlaying } = frame;

  // Frame-rate independent delta time clamped to prevent jumps after tab switches
  const rawDt = state.lastTimeSec > 0 ? timeSec - state.lastTimeSec : 0.016;
  const dt = Math.min(0.05, Math.max(0.001, rawDt));
  state.lastTimeSec = timeSec;

  // Sub-bass / kick focus (bins 0..7) blended with overall bass for responsive punch
  let subSum = 0;
  const subCount = Math.min(8, freq.length);
  for (let i = 0; i < subCount; i++) {
    subSum += freq[i];
  }
  const subBass = subCount > 0 ? subSum / (subCount * 255) : bassEnergy;
  const rawBass = Math.min(1, subBass * 0.65 + bassEnergy * 0.55);

  // Fast-attack bass envelope + slow baseline for kick transient punch
  state.smoothBass = emaStep(state.smoothBass, rawBass, dt, 16.0, 4.8);
  state.bassBaseline = emaStep(state.bassBaseline, state.smoothBass, dt, 1.6, 1.6);
  state.bassPunch = Math.max(
    0,
    Math.min(1.2, (state.smoothBass - state.bassBaseline * 0.72) * 2.4)
  );
  state.smoothMid = emaStep(state.smoothMid, midEnergy, dt, 6.0, 2.5);
  state.smoothHigh = emaStep(state.smoothHigh, highEnergy, dt, 7.5, 3.0);

  const bandCount = state.smoothBands.length;
  const maxBin = Math.min(freq.length - 1, 180);
  for (let i = 0; i < bandCount; i++) {
    const t0 = i / bandCount;
    const t1 = (i + 1) / bandCount;
    const b0 = Math.floor(Math.pow(t0, 1.55) * maxBin);
    const b1 = Math.max(b0 + 1, Math.floor(Math.pow(t1, 1.55) * maxBin));
    let sum = 0;
    for (let b = b0; b < b1 && b < freq.length; b++) {
      sum += freq[b];
    }
    const target = sum / Math.max(1, b1 - b0) / 255;
    state.smoothBands[i] = emaStep(state.smoothBands[i], target, dt, 7.0, 3.2);
  }

  // Continuous phase integration (strongly driven by sustained bass + kick punch)
  const bassDrive = state.smoothBass * 0.9 + state.bassPunch * 0.85;
  state.depth += dt * (isPlaying ? 0.55 + bassDrive * 1.65 * reactivity : 0.22);
  state.spinPhase += dt * (isPlaying ? 0.14 + state.smoothMid * 0.38 * reactivity : 0.07);
  state.huePhase =
    (state.huePhase +
      dt * (isPlaying ? 14 + state.smoothHigh * 34 * reactivity + state.smoothBass * 14 : 6)) %
    360;
  state.morphPhase += dt * (isPlaying ? 0.08 + state.smoothMid * 0.12 : 0.035);

  return dt;
}

export function drawMandalaTunnel(
  frame: VisualizerFrame,
  state: MandalaState
): void {
  const { ctx, width, height, timeSec, reactivity } = frame;

  updateMandalaState(frame, state);

  const minDim = Math.min(width, height);
  const maxDim = Math.max(width, height);

  // Adaptive motion-trail decay prevents trail pile-up when music gets intense
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  const trailDecay = 0.28 + Math.min(0.14, (state.smoothBass + state.smoothHigh) * 0.09);
  ctx.fillStyle = `rgba(5, 2, 14, ${trailDecay.toFixed(3)})`;
  ctx.fillRect(0, 0, width, height);

  // Subtle Lissajous vanishing point drift
  const baseCx = width * 0.5 + Math.sin(timeSec * 0.23) * minDim * 0.025;
  const baseCy = height * 0.5 + Math.cos(timeSec * 0.19) * minDim * 0.02;

  // Deep iridescent 4-stop cosmic vortex nebula backdrop (kept rich without white-out)
  const coreRadius = minDim * (0.18 + Math.min(0.12, state.smoothBass * 0.10 * reactivity));
  const nebulaGrad = ctx.createRadialGradient(
    baseCx,
    baseCy,
    coreRadius * 0.06,
    baseCx,
    baseCy,
    maxDim * 0.72
  );
  nebulaGrad.addColorStop(
    0,
    hsla(state.huePhase, 90, 44, 0.13 + Math.min(0.06, state.smoothBass * 0.06))
  );
  nebulaGrad.addColorStop(
    0.3,
    hsla(state.huePhase + 55, 88, 38, 0.09 + Math.min(0.05, state.smoothMid * 0.05))
  );
  nebulaGrad.addColorStop(
    0.65,
    hsla(state.huePhase + 135, 84, 30, 0.05 + Math.min(0.03, state.smoothHigh * 0.03))
  );
  nebulaGrad.addColorStop(1, 'rgba(5, 2, 14, 0)');
  ctx.fillStyle = nebulaGrad;
  ctx.fillRect(0, 0, width, height);

  // Screen blending preserves vivid saturated colors without linear RGB white-out
  ctx.globalCompositeOperation = 'screen';

  const layerCount = 14;
  const headIndex = Math.floor(state.depth);
  let prevAnchors: AnchorPoint[] = [];

  for (let k = layerCount; k >= 1; k--) {
    const ringId = headIndex + k;
    const z = (ringId - state.depth) / layerCount; // continuous in (0, 1] per ringId
    const farFade = Math.pow(smoothstep(1.0, 0.42, z), 1.45);
    const nearFade = smoothstep(0.0, 0.14, z);
    const depthAlpha = farFade * nearFade;
    if (depthAlpha < 0.01) {
      prevAnchors = [];
      continue;
    }

    // Smooth curved 3D tunnel trajectory (near layers stay centered, deep layers snake gently)
    const layerCx =
      baseCx + Math.sin(ringId * 0.24 + state.spinPhase * 0.65) * minDim * 0.085 * z * z;
    const layerCy =
      baseCy + Math.cos(ringId * 0.21 - state.spinPhase * 0.52) * minDim * 0.075 * z * z;

    const baseRadius = maxDim * (0.044 / Math.pow(Math.max(0.055, z), 1.36));
    const chamber = Math.abs(Math.floor(ringId / 3));
    const folds = SYMMETRIES[chamber % SYMMETRIES.length];

    const twistDir = ringId % 2 === 0 ? 1 : -1;
    const rotation = state.spinPhase * (0.85 + (ringId % 3) * 0.18) * twistDir + ringId * 0.26;

    const ringHue = state.huePhase + ringId * 22 + z * 85;
    const accentHue = ringHue + 48 + Math.sin(state.morphPhase + ringId * 0.4) * 24;
    const prismHue = ringHue + 125;

    const lineW = Math.max(0.7, (1 - z) * 1.85 + Math.min(0.5, state.smoothBass * 0.45));
    const layerAlpha =
      depthAlpha * (0.38 + Math.min(0.18, state.smoothHigh * 0.12 + state.smoothBass * 0.07));
    const archetype = ((ringId % 6) + 6) % 6;

    const currAnchors: AnchorPoint[] = [];
    const bandShift = ((ringId * 0.13) % 1 + 1) % 1;

    switch (archetype) {
      case 0: {
        // Archetype 0: Sacred Bezier Lotus
        const petalsPath = new Path2D();
        const ribPath = new Path2D();
        for (let f = 0; f < folds; f++) {
          const frac = f / folds;
          const a = frac * Math.PI * 2 + rotation;
          const band = sampleBand(state.smoothBands, (frac + bandShift) % 1) * reactivity;
          const tipR =
            baseRadius * (1.02 + state.smoothBass * 0.24 * reactivity + band * 0.34);
          const rootR = baseRadius * (0.48 + state.smoothMid * 0.08);
          const halfSpread = (Math.PI / folds) * (0.92 + Math.sin(state.morphPhase + f) * 0.06);
          const ctrlR = tipR * (0.78 + band * 0.16);

          const x0 = layerCx + Math.cos(a) * rootR;
          const y0 = layerCy + Math.sin(a) * rootR;
          const xTip = layerCx + Math.cos(a) * tipR;
          const yTip = layerCy + Math.sin(a) * tipR;
          const cxL = layerCx + Math.cos(a - halfSpread) * ctrlR;
          const cyL = layerCy + Math.sin(a - halfSpread) * ctrlR;
          const cxR = layerCx + Math.cos(a + halfSpread) * ctrlR;
          const cyR = layerCy + Math.sin(a + halfSpread) * ctrlR;

          petalsPath.moveTo(x0, y0);
          petalsPath.quadraticCurveTo(cxL, cyL, xTip, yTip);
          petalsPath.quadraticCurveTo(cxR, cyR, x0, y0);

          ribPath.moveTo(x0, y0);
          ribPath.lineTo(xTip, yTip);
          currAnchors.push({ x: xTip, y: yTip });
        }

        fillTranslucent(
          ctx,
          hsla(ringHue, 88, 48, depthAlpha * (0.035 + Math.min(0.02, state.smoothMid * 0.02))),
          petalsPath
        );
        strokeNeonPath2D(ctx, petalsPath, ringHue, 96, 62, lineW, layerAlpha, 2.1);

        ctx.strokeStyle = hsla(accentHue, 92, 64, layerAlpha * 0.42);
        ctx.lineWidth = Math.max(0.6, lineW * 0.62);
        ctx.stroke(ribPath);
        break;
      }

      case 1: {
        // Archetype 1: Dual Counter-Rotated Polygram / Sacred Star + Circumscribed Polygon
        const step = folds >= 12 ? 5 : folds >= 8 ? 3 : 2;
        const starPts: AnchorPoint[] = [];

        // Circumscribed polygon
        ctx.beginPath();
        for (let f = 0; f <= folds; f++) {
          const idx = f % folds;
          const a = (idx / folds) * Math.PI * 2 + rotation;
          const band = sampleBand(state.smoothBands, (idx / folds + bandShift) % 1) * reactivity;
          const r = baseRadius * (1.04 + band * 0.22 + state.smoothBass * 0.14 * reactivity);
          const x = layerCx + Math.cos(a) * r;
          const y = layerCy + Math.sin(a) * r;
          if (f < folds) {
            starPts.push({ x, y });
            currAnchors.push({ x, y });
          }
          if (f === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        fillTranslucent(ctx, hsla(prismHue, 84, 44, depthAlpha * 0.04));
        strokeNeonPath(ctx, prismHue, 92, 58, lineW * 0.88, layerAlpha * 0.7, 2.0);

        // Star {folds / step}
        ctx.beginPath();
        for (let s = 0; s <= folds; s++) {
          const vIdx = (s * step) % folds;
          const pt = starPts[vIdx];
          if (s === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.closePath();
        strokeNeonPath(ctx, ringHue, 96, 60, lineW, layerAlpha * 0.88, 2.1);

        // Counter-rotated inner sacred star
        ctx.beginPath();
        const innerR = baseRadius * (0.64 + state.smoothMid * 0.16 * reactivity);
        for (let s = 0; s <= folds; s++) {
          const vIdx = (s * step) % folds;
          const a = (vIdx / folds) * Math.PI * 2 - rotation * 0.8 + Math.PI / folds;
          const ix = layerCx + Math.cos(a) * innerR;
          const iy = layerCy + Math.sin(a) * innerR;
          if (s === 0) ctx.moveTo(ix, iy);
          else ctx.lineTo(ix, iy);
        }
        ctx.closePath();
        strokeNeonPath(ctx, accentHue, 96, 62, lineW * 0.85, layerAlpha * 0.78, 2.0);
        break;
      }

      case 2: {
        // Archetype 2: Flower of Life / Overlapping Sacred Lenses
        const orbitR = baseRadius * (0.72 + state.smoothBass * 0.12 * reactivity);
        const lensR = baseRadius * (0.34 + state.smoothMid * 0.12 * reactivity);

        ctx.beginPath();
        for (let f = 0; f < folds; f++) {
          const frac = f / folds;
          const a = frac * Math.PI * 2 + rotation;
          const band = sampleBand(state.smoothBands, (frac + bandShift) % 1) * reactivity;
          const cxLens = layerCx + Math.cos(a) * (orbitR + band * baseRadius * 0.14);
          const cyLens = layerCy + Math.sin(a) * (orbitR + band * baseRadius * 0.14);
          const rLocal = lensR * (0.9 + band * 0.25);

          ctx.moveTo(cxLens + rLocal, cyLens);
          ctx.arc(cxLens, cyLens, rLocal, 0, Math.PI * 2);

          currAnchors.push({
            x: layerCx + Math.cos(a) * (orbitR + rLocal * 0.85),
            y: layerCy + Math.sin(a) * (orbitR + rLocal * 0.85),
          });
        }
        fillTranslucent(ctx, hsla(ringHue, 88, 46, depthAlpha * 0.035));
        strokeNeonPath(ctx, ringHue, 94, 58, lineW * 0.86, layerAlpha * 0.8, 2.0);

        // Outer binding halo circle
        ctx.beginPath();
        ctx.arc(layerCx, layerCy, orbitR + lensR * 0.92, 0, Math.PI * 2);
        strokeNeonPath(ctx, accentHue, 96, 62, lineW * 0.92, layerAlpha * 0.7, 2.0);
        break;
      }

      case 3: {
        // Archetype 3: Superformula Harmonic Spirograph + Chromatic Prism Echo
        const totalPts = folds * 6;
        const buildSuperCurve = (scale: number, phaseOffset: number, anchorOut?: AnchorPoint[]) => {
          ctx.beginPath();
          for (let p = 0; p <= totalPts; p++) {
            const idx = p % totalPts;
            const localA = (idx / totalPts) * Math.PI * 2;
            const a = localA + rotation + phaseOffset;
            const band =
              sampleBand(state.smoothBands, ((idx / totalPts) + bandShift) % 1) * reactivity;

            const h1 = Math.cos(folds * localA) * (0.14 + state.smoothBass * 0.14 * reactivity);
            const h2 =
              Math.cos(2 * folds * localA + state.morphPhase) *
              (0.08 + state.smoothMid * 0.09 * reactivity);
            const h3 =
              Math.sin(3 * folds * localA - state.morphPhase * 0.7) *
              (0.05 + state.smoothHigh * 0.07 * reactivity);

            const r = baseRadius * scale * (0.94 + h1 + h2 + h3 + band * 0.28);
            const x = layerCx + Math.cos(a) * r;
            const y = layerCy + Math.sin(a) * r;

            if (anchorOut && idx < totalPts && idx % 6 === 0) {
              anchorOut.push({ x, y });
            }
            if (p === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.closePath();
        };

        // Chromatic dispersion echo ring
        buildSuperCurve(1.035, 0.018);
        strokeNeonPath(ctx, prismHue, 96, 56, lineW * 0.82, layerAlpha * 0.45, 1.9);

        // Primary luminous curve
        buildSuperCurve(1.0, 0, currAnchors);
        fillTranslucent(
          ctx,
          hsla(ringHue, 88, 46, depthAlpha * (0.04 + Math.min(0.015, state.smoothBass * 0.02)))
        );
        strokeNeonPath(ctx, ringHue, 96, 62, lineW * 1.0, layerAlpha * 0.9, 2.1);
        break;
      }

      case 4: {
        // Archetype 4: Crystalline Lattice / Kaleidoscope Faceted Diamonds
        const facetPath = new Path2D();
        const innerFacetPath = new Path2D();
        const halfStep = Math.PI / folds;

        for (let f = 0; f < folds; f++) {
          const frac = f / folds;
          const a = frac * Math.PI * 2 + rotation;
          const band = sampleBand(state.smoothBands, (frac + bandShift) % 1) * reactivity;

          const rOuter = baseRadius * (1.08 + band * 0.3 + state.smoothBass * 0.18 * reactivity);
          const rSide = baseRadius * (0.74 + state.smoothMid * 0.12 * reactivity);
          const rInner = baseRadius * (0.44 + band * 0.1);

          const xOuter = layerCx + Math.cos(a) * rOuter;
          const yOuter = layerCy + Math.sin(a) * rOuter;
          const xLeft = layerCx + Math.cos(a - halfStep * 0.72) * rSide;
          const yLeft = layerCy + Math.sin(a - halfStep * 0.72) * rSide;
          const xRight = layerCx + Math.cos(a + halfStep * 0.72) * rSide;
          const yRight = layerCy + Math.sin(a + halfStep * 0.72) * rSide;
          const xInner = layerCx + Math.cos(a) * rInner;
          const yInner = layerCy + Math.sin(a) * rInner;

          facetPath.moveTo(xOuter, yOuter);
          facetPath.lineTo(xRight, yRight);
          facetPath.lineTo(xInner, yInner);
          facetPath.lineTo(xLeft, yLeft);
          facetPath.closePath();

          innerFacetPath.moveTo(xLeft, yLeft);
          innerFacetPath.lineTo(xRight, yRight);
          innerFacetPath.moveTo(xOuter, yOuter);
          innerFacetPath.lineTo(xInner, yInner);

          currAnchors.push({ x: xOuter, y: yOuter });
        }

        fillTranslucent(ctx, hsla(ringHue, 88, 48, depthAlpha * 0.05), facetPath);
        strokeNeonPath2D(ctx, facetPath, ringHue, 96, 62, lineW, layerAlpha, 2.1);

        ctx.strokeStyle = hsla(accentHue, 92, 64, layerAlpha * 0.52);
        ctx.lineWidth = Math.max(0.65, lineW * 0.7);
        ctx.stroke(innerFacetPath);
        break;
      }

      case 5:
      default: {
        // Archetype 5: Cosmic Filigree / Vesica Crescent Arcs & Eye Orbs
        const outerR = baseRadius * (1.0 + state.smoothBass * 0.16 * reactivity);
        const innerR = baseRadius * (0.62 + state.smoothMid * 0.12 * reactivity);
        const midR = (outerR + innerR) * 0.5;
        const orbR = Math.max(2, (outerR - innerR) * 0.24);
        const stepAngle = (Math.PI * 2) / folds;

        // Concentric outer & inner rings
        ctx.beginPath();
        ctx.arc(layerCx, layerCy, outerR, 0, Math.PI * 2);
        strokeNeonPath(ctx, ringHue, 94, 60, lineW * 0.88, layerAlpha * 0.75, 2.0);

        ctx.beginPath();
        ctx.arc(layerCx, layerCy, innerR, 0, Math.PI * 2);
        strokeNeonPath(ctx, prismHue, 94, 60, lineW * 0.84, layerAlpha * 0.72, 2.0);

        // Interlocking crescent filigree arcs
        ctx.beginPath();
        for (let f = 0; f < folds; f++) {
          const a0 = f * stepAngle + rotation;
          const aMid = a0 + stepAngle * 0.5;
          const a1 = a0 + stepAngle;
          const band = sampleBand(state.smoothBands, (f / folds + bandShift) % 1) * reactivity;

          const ox0 = layerCx + Math.cos(a0) * outerR;
          const oy0 = layerCy + Math.sin(a0) * outerR;
          const ixMid = layerCx + Math.cos(aMid) * (innerR * (0.94 - band * 0.12));
          const iyMid = layerCy + Math.sin(aMid) * (innerR * (0.94 - band * 0.12));
          const ox1 = layerCx + Math.cos(a1) * outerR;
          const oy1 = layerCy + Math.sin(a1) * outerR;

          ctx.moveTo(ox0, oy0);
          ctx.quadraticCurveTo(ixMid, iyMid, ox1, oy1);

          currAnchors.push({ x: ox0, y: oy0 });
        }
        strokeNeonPath(ctx, accentHue, 96, 62, lineW * 0.92, layerAlpha * 0.84, 2.1);

        // Sacred eye orbs in mid-fold pockets
        ctx.beginPath();
        for (let f = 0; f < folds; f++) {
          const aMid = (f + 0.5) * stepAngle + rotation;
          const ex = layerCx + Math.cos(aMid) * midR;
          const ey = layerCy + Math.sin(aMid) * midR;
          ctx.moveTo(ex + orbR, ey);
          ctx.arc(ex, ey, orbR, 0, Math.PI * 2);
        }
        fillTranslucent(ctx, hsla(prismHue, 90, 50, depthAlpha * 0.055));
        strokeNeonPath(ctx, prismHue, 96, 64, lineW * 0.74, layerAlpha * 0.72, 1.9);
        break;
      }
    }

    // Helical depth energy filaments linking consecutive layers with identical symmetry
    if (prevAnchors.length === currAnchors.length && currAnchors.length > 0) {
      ctx.beginPath();
      for (let i = 0; i < currAnchors.length; i++) {
        const p0 = prevAnchors[i];
        const p1 = currAnchors[i];
        const mx = (p0.x + p1.x) * 0.5;
        const my = (p0.y + p1.y) * 0.5;
        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        const bend = 0.22 * twistDir;
        const qx = mx - dy * bend;
        const qy = my + dx * bend;
        ctx.moveTo(p0.x, p0.y);
        ctx.quadraticCurveTo(qx, qy, p1.x, p1.y);
      }
      ctx.strokeStyle = hsla(
        accentHue,
        92,
        58,
        depthAlpha * (0.11 + Math.min(0.12, state.smoothMid * 0.12))
      );
      ctx.lineWidth = Math.max(0.6, lineW * 0.55);
      ctx.stroke();
    }

    // Luminous vertex gems on near & mid layers
    if (z < 0.65 && currAnchors.length > 0) {
      const gemRadius = Math.max(
        1.1,
        (1 - z) * 2.1 + Math.min(1.2, state.smoothHigh * 1.1 * reactivity)
      );
      ctx.beginPath();
      for (const pt of currAnchors) {
        ctx.moveTo(pt.x + gemRadius, pt.y);
        ctx.arc(pt.x, pt.y, gemRadius, 0, Math.PI * 2);
      }
      ctx.fillStyle = hsla(
        prismHue,
        96,
        66,
        depthAlpha * (0.26 + Math.min(0.22, state.smoothHigh * 0.22))
      );
      ctx.fill();
    }

    prevAnchors = currAnchors;
  }

  // Abyssal center vignette keeps the vanishing core crisp instead of piling into white
  ctx.globalCompositeOperation = 'source-over';
  const abyssGrad = ctx.createRadialGradient(
    baseCx,
    baseCy,
    0,
    baseCx,
    baseCy,
    minDim * 0.17
  );
  abyssGrad.addColorStop(0, 'rgba(5, 2, 14, 0.68)');
  abyssGrad.addColorStop(0.55, 'rgba(5, 2, 14, 0.26)');
  abyssGrad.addColorStop(1, 'rgba(5, 2, 14, 0)');
  ctx.fillStyle = abyssGrad;
  ctx.beginPath();
  ctx.arc(baseCx, baseCy, minDim * 0.17, 0, Math.PI * 2);
  ctx.fill();

  // Crisp sacred Seed of Life focal center floating over the dark portal
  ctx.globalCompositeOperation = 'screen';
  drawSeedOfLifeCore(
    ctx,
    baseCx,
    baseCy,
    minDim * 0.072,
    state.spinPhase,
    state.huePhase,
    state.smoothBass * reactivity,
    state.smoothHigh * reactivity
  );

  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}
