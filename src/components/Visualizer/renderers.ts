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

const MANDALA_PALETTE = ['#00f0ff', '#9d4edd', '#ff2a85', '#ffb703'];

export function drawMandalaTunnel(
  frame: VisualizerFrame,
  tunnelOffsetRef: { value: number }
): void {
  const {
    ctx,
    width,
    height,
    timeSec,
    freq,
    timeDomain,
    bassEnergy,
    midEnergy,
    highEnergy,
    reactivity,
    isPlaying,
  } = frame;

  // Motion-trail persistence void
  ctx.fillStyle = 'rgba(6, 3, 16, 0.28)';
  ctx.fillRect(0, 0, width, height);

  const cx = width * 0.5;
  const cy = height * 0.5;
  const maxDim = Math.max(width, height);

  // Advance infinite tunnel depth speed with bass energy
  const speed = (isPlaying ? 0.48 + bassEnergy * 2.35 * reactivity : 0.16) * 0.016;
  tunnelOffsetRef.value = (tunnelOffsetRef.value + speed) % 1;

  // Dynamic geometric symmetry modulated by mid/high energy
  const symmetryOptions = [6, 8, 10, 12];
  const symIdx = Math.min(
    symmetryOptions.length - 1,
    Math.floor((midEnergy * 0.65 + highEnergy * 0.45) * reactivity * symmetryOptions.length)
  );
  const folds = symmetryOptions[Math.max(0, symIdx)];
  const pointsPerRing = folds * 4;
  const layerCount = 18;

  // Subtle radial vortex glow at tunnel vanishing center
  const coreRadius = Math.min(width, height) * (0.14 + bassEnergy * 0.16 * reactivity);
  const coreGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreRadius * 2.2);
  coreGlow.addColorStop(0, `rgba(0, 240, 255, ${0.32 + bassEnergy * 0.35})`);
  coreGlow.addColorStop(0.45, `rgba(255, 42, 133, ${0.18 + midEnergy * 0.25})`);
  coreGlow.addColorStop(1, 'rgba(6, 3, 16, 0)');
  ctx.fillStyle = coreGlow;
  ctx.fillRect(0, 0, width, height);

  const prevRingPts: Array<{ x: number; y: number }> = [];

  // Render layers back-to-front (deepest z -> closest z)
  for (let l = layerCount - 1; l >= 0; l--) {
    const rawZ = (l + (1 - tunnelOffsetRef.value)) / layerCount;
    const z = Math.max(0.06, rawZ);
    const baseRadius = maxDim * (0.048 / Math.pow(z, 1.32));
    const depthFade = Math.min(1, (1 - z * 0.85) * 1.15);

    const twistDir = l % 2 === 0 ? 1 : -1;
    const rotation =
      timeSec * 0.38 * twistDir + z * (1.8 + midEnergy * 1.9 * reactivity) * twistDir;

    const color = MANDALA_PALETTE[(l + Math.floor(timeSec * 0.8)) % MANDALA_PALETTE.length];
    const currentPts: Array<{ x: number; y: number }> = [];

    // Outer distorted geometric mandala polygon
    ctx.beginPath();
    for (let p = 0; p <= pointsPerRing; p++) {
      const idx = p % pointsPerRing;
      const theta = (idx / pointsPerRing) * Math.PI * 2 + rotation;

      // Mirror FFT across each mandala fold for crisp kaleidoscope symmetry
      const foldPos = (idx % (pointsPerRing / folds)) / (pointsPerRing / folds);
      const mirrored = foldPos <= 0.5 ? foldPos * 2 : (1 - foldPos) * 2;
      const bin = Math.min(freq.length - 1, Math.floor(mirrored * 96 + (l % 4) * 12));
      const fftAmp = (freq[bin] / 255) * reactivity;

      const waveIdx = Math.floor(mirrored * (timeDomain.length * 0.25)) % timeDomain.length;
      const waveOffset = ((timeDomain[waveIdx] - 128) / 128) * 0.26 * reactivity;

      // Sharp geometric star/polygon lobe modulation
      const petal = Math.cos(folds * (theta - rotation));
      const r =
        baseRadius *
        (1 +
          petal * (0.14 + bassEnergy * 0.28 * reactivity) +
          fftAmp * 0.42 +
          waveOffset);

      const x = cx + Math.cos(theta) * r;
      const y = cy + Math.sin(theta) * r;

      if (p < pointsPerRing) {
        currentPts.push({ x, y });
      }
      if (p === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();

    ctx.strokeStyle = color;
    ctx.globalAlpha = Math.max(0.08, depthFade * (0.55 + highEnergy * 0.45));
    ctx.lineWidth = Math.max(0.8, (1 - z) * 2.6 + bassEnergy * 1.1);
    ctx.stroke();

    // Inner counter-rotated geometric sacred star wireframe on foreground/mid layers
    if (l % 2 === 0 && z < 0.78) {
      ctx.beginPath();
      const innerSides = folds;
      const innerStep = Math.max(2, Math.floor(innerSides / 2) - 1);
      for (let s = 0; s <= innerSides; s++) {
        const vIdx = (s * innerStep) % innerSides;
        const angle = (vIdx / innerSides) * Math.PI * 2 - rotation * 0.85;
        const bin = Math.min(freq.length - 1, s * 6 + 10);
        const rInner = baseRadius * (0.58 + (freq[bin] / 255) * 0.24 * reactivity);
        const ix = cx + Math.cos(angle) * rInner;
        const iy = cy + Math.sin(angle) * rInner;
        if (s === 0) ctx.moveTo(ix, iy);
        else ctx.lineTo(ix, iy);
      }
      ctx.closePath();
      ctx.strokeStyle = MANDALA_PALETTE[(l + 2) % MANDALA_PALETTE.length];
      ctx.globalAlpha = Math.max(0.06, depthFade * 0.45);
      ctx.lineWidth = Math.max(0.7, (1 - z) * 1.5);
      ctx.stroke();
    }

    // Radial tunnel depth ribs linking symmetry vertices between consecutive layers
    if (prevRingPts.length === currentPts.length && currentPts.length > 0) {
      const stride = Math.max(1, Math.floor(pointsPerRing / folds));
      ctx.beginPath();
      for (let k = 0; k < currentPts.length; k += stride) {
        ctx.moveTo(prevRingPts[k].x, prevRingPts[k].y);
        ctx.lineTo(currentPts[k].x, currentPts[k].y);
      }
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.35)';
      ctx.globalAlpha = Math.max(0.05, depthFade * 0.32);
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }

    prevRingPts.length = 0;
    for (const pt of currentPts) prevRingPts.push(pt);
  }

  ctx.globalAlpha = 1;
}
