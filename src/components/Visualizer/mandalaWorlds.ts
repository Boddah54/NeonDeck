export type MandalaWorldId =
  | 'lotus'
  | 'thermal'
  | 'nebula'
  | 'filigree'
  | 'biocrystal'
  | 'solar'
  | 'sunburst'
  | 'eye'
  | 'julia'
  | 'baroque';

export type MandalaStyle = 'auto' | MandalaWorldId;

export const MANDALA_WORLD_IDS: MandalaWorldId[] = [
  'lotus',
  'thermal',
  'nebula',
  'filigree',
  'biocrystal',
  'solar',
  'sunburst',
  'eye',
  'julia',
  'baroque',
];

export const MANDALA_STYLE_OPTIONS: Array<{ id: MandalaStyle; label: string }> = [
  { id: 'auto', label: 'Auto (10 Estilos)' },
  { id: 'lotus', label: 'Lótus Fractal' },
  { id: 'thermal', label: 'Neon Abissal' },
  { id: 'nebula', label: 'Nebulosa Cósmica' },
  { id: 'filigree', label: 'Filigrana Sagrada' },
  { id: 'biocrystal', label: 'Mosaico Bioluminescente' },
  { id: 'solar', label: 'Estrela Solar' },
  { id: 'sunburst', label: 'Raios Cósmicos' },
  { id: 'eye', label: 'Olho Místico' },
  { id: 'julia', label: 'Fractal Espiral' },
  { id: 'baroque', label: 'Vitral Barroco' },
];

export const COMMON_FRAGMENT_HEADER = `
precision highp float;

uniform vec2 uResolution;
uniform float uTime;
uniform float uDepth;
uniform float uSpin;
uniform float uHue;
uniform float uMorph;
uniform float uBass;
uniform float uMid;
uniform float uHigh;
uniform float uReactivity;
uniform sampler2D uAudioTex;

const float PI = 3.14159265359;
const float TAU = 6.28318530718;

mat2 rot2(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

vec2 kaleido(vec2 p, float n) {
  float r = length(p);
  float a = atan(p.y, p.x);
  float sector = TAU / n;
  a = mod(a + PI, sector);
  a = abs(a - sector * 0.5);
  return vec2(cos(a), sin(a)) * r;
}

vec3 cosPalette(float t, vec3 a, vec3 b, vec3 c, vec3 d) {
  return a + b * cos(TAU * (c * t + d));
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    sum += amp * vnoise(p);
    p = m * p * 2.03 + vec2(17.1, 31.7);
    amp *= 0.5;
  }
  return sum;
}

float sampleAudio(float x) {
  return texture2D(uAudioTex, vec2(clamp(x, 0.0, 1.0), 0.5)).r;
}

vec3 filmicToneMap(vec3 x) {
  x = max(vec3(0.0), x);
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

// Physical bass kick zoom + shockwave ripple applied across all worlds
vec2 bassPulseUv(vec2 uv, float bass) {
  float r = length(uv);
  float zoom = 1.0 - clamp(bass * 0.14, 0.0, 0.26);
  float ripple = 1.0 + sin(r * 6.5 - uDepth * 2.8) * clamp(bass * 0.042, 0.0, 0.075);
  return uv * zoom * ripple;
}

// 3-layer deep cosmic nebula + twinkling starfield backdrop
vec3 cosmicUniverse(vec2 uv, float spin, float depth, float high) {
  vec2 p = uv * rot2(spin * 0.04);

  // Subtle diagonal cosmic dust cloud / Milky Way nebula band
  vec2 dustP = p * rot2(0.42);
  float n1 = fbm(dustP * 1.4 + vec2(depth * 0.02, -depth * 0.015));
  float n2 = fbm(dustP * 2.9 + vec2(n1 * 1.6, depth * 0.025));
  float band = exp(-pow(dustP.y * 1.35 + (n1 - 0.5) * 0.45, 2.0) * 2.2);

  vec3 col = vec3(0.008, 0.007, 0.020);
  col += vec3(0.06, 0.03, 0.14) * n1 * (0.45 + 0.65 * band);
  col += vec3(0.02, 0.10, 0.20) * pow(n2, 1.8) * (0.35 + 0.75 * band);
  col += vec3(0.11, 0.04, 0.16) * smoothstep(0.55, 0.92, n1 * n2 * 1.55) * band;

  // 3 depth layers of sharp twinkling stars
  for (int layer = 0; layer < 3; layer++) {
    float scale = 14.0 + float(layer) * 14.0;
    vec2 sp = p * scale + vec2(float(layer) * 37.2, depth * (0.04 + float(layer) * 0.025));
    vec2 cell = floor(sp);
    vec2 gv = fract(sp) - 0.5;
    float rnd = hash21(cell + float(layer) * 19.7);
    if (rnd > 0.76) {
      vec2 jitter = vec2(hash21(cell + 3.1), hash21(cell + 8.7)) - 0.5;
      float d = length(gv - jitter * 0.68);
      float size = (0.045 + 0.065 * fract(rnd * 31.3)) / (1.0 + float(layer) * 0.25);
      float twinkle = 0.65 + 0.35 * sin(uTime * (1.8 + fract(rnd * 17.0) * 2.5) + rnd * 40.0);
      float star = smoothstep(size, size * 0.12, d) * twinkle * (0.8 + high * 0.35);
      vec3 starTint = mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.88, 0.72), fract(rnd * 53.1));
      if (rnd > 0.965) {
        starTint = mix(starTint, vec3(0.65, 0.85, 1.0), 0.5);
        star += exp(-d * 18.0) * 0.32 * twinkle;
      }
      col += starTint * star * (0.85 - float(layer) * 0.18);
    }
  }
  return col;
}

// Dynamic sacred medallion with continuously flowing rings & counter-rotating gears
vec3 sacredMedallion(vec2 p, float spin, float depth, float bass, vec3 colInner, vec3 colRing, vec3 colLace) {
  float r = length(p);
  float a = atan(p.y, p.x);

  float pupilMask = 1.0 - smoothstep(0.015, 0.036 + bass * 0.008, r);
  float flow = log(max(r, 0.012)) * 9.0 - depth * 2.4;
  float flowRings = pow(0.5 + 0.5 * cos(flow * 2.0), 6.0) * smoothstep(0.025, 0.19, r);

  float midRing = smoothstep(0.007, 0.0, abs(r - (0.095 + 0.008 * sin(depth * 2.0))));
  float outerBorder = smoothstep(0.008, 0.0, abs(r - (0.175 + bass * 0.012)));

  float gearA = 0.5 + 0.5 * cos(a * 12.0 + r * 62.0 - spin * 2.4 - depth * 1.4);
  float gearB = 0.5 + 0.5 * cos(a * 12.0 - r * 62.0 + spin * 3.1 + depth * 1.2);
  float laceGrid = pow(gearA * gearB, 1.4);

  float beads = smoothstep(0.70, 0.95, cos(a * 18.0 - spin * 2.2) * cos((r - 0.132) * 140.0));
  float spokes = pow(0.5 + 0.5 * cos(a * 24.0 + spin * 2.0), 4.0) * smoothstep(0.028, 0.16, r);

  vec3 col = vec3(0.015, 0.01, 0.035);
  col += colInner * (spokes * 0.45 + flowRings * 0.55);
  col = mix(col, colLace, laceGrid * 0.68 * smoothstep(0.025, 0.16, r));
  col += colRing * (midRing * 0.68 + outerBorder * 0.80 + beads * 0.62);
  col *= (1.0 - pupilMask * 0.90);
  return col;
}
`;

export const WORLD_FRAGMENT_BODIES: Record<MandalaWorldId, string> = {
  // 0. Lótus Fractal — centro muito mais vivo + pétalas ogivais esculpidas
  lotus: `
void main() {
  float minDim = max(1.0, min(uResolution.x, uResolution.y));
  vec2 rawUv = (gl_FragCoord.xy - 0.5 * uResolution) / (0.5 * minDim);

  float bass = uBass * uReactivity;
  float mid = uMid * uReactivity;
  float high = uHigh * uReactivity;
  vec2 uv = rawUv * (1.0 - clamp(bass * 0.14, 0.0, 0.25));
  float r = length(uv);
  float spec = sampleAudio(fract(r * 0.45));

  float swirl = sin(r * 1.4 - uDepth * 0.22) * (0.018 + mid * 0.015);
  vec2 p = uv * rot2(uSpin * 0.24 + swirl);
  float ang = atan(p.y, p.x);
  float sectorPos = (ang / TAU + 0.5) * 12.0;
  float tier = log(max(r, 0.018)) * 3.55 - uDepth * 0.42 - bass * 0.12;

  vec3 cEmerald = vec3(0.06, 0.86, 0.66);
  vec3 cCyan = vec3(0.06, 0.74, 0.98);
  vec3 cGold = vec3(1.00, 0.78, 0.16);
  vec3 cOrange = vec3(0.98, 0.36, 0.10);
  vec3 cMagenta = vec3(0.94, 0.18, 0.68);
  vec3 cViolet = vec3(0.46, 0.16, 0.92);

  vec3 lotusCol = vec3(0.02, 0.01, 0.05);
  float hueShift = sin(uHue * 0.01745) * 0.06;

  for (int j = 1; j >= -1; j--) {
    float rowIdx = floor(tier * 2.0) + float(j);
    float localV = tier * 2.0 - rowIdx;
    float shiftU = mod(rowIdx, 2.0) * 0.5;
    float u = abs(fract(sectorPos + shiftU) - 0.5) * 2.0;

    float edge = 1.52 - 1.12 * pow(u, 0.80) + 0.14 * sin((1.0 - u) * PI);
    float inside = smoothstep(edge + 0.04, edge - 0.055, localV) * smoothstep(-0.10, 0.12, localV);

    float underShadow = 1.0 - 0.74 * exp(-max(0.0, localV - edge) * 5.8) * step(-0.08, localV);
    lotusCol *= mix(1.0, underShadow, 0.92);

    float uCurved = u / max(0.24, 1.0 - clamp(localV, 0.0, 1.2) * 0.25);
    float veins = 0.5 + 0.5 * cos(uCurved * 24.0 - localV * 5.0);
    float midRib = exp(-u * 6.5) * smoothstep(0.0, 0.3, localV);
    float rimGlow = exp(-abs(localV - edge) * 20.0) * step(-0.02, localV);
    float baseCupShade = smoothstep(-0.05, 0.75, localV) * (1.0 - 0.25 * pow(u, 1.6));

    float rowFrac = fract(rowIdx * 0.17 + hueShift);
    vec3 ringTint = mix(cGold, cOrange, smoothstep(0.22, 0.48, rowFrac));
    ringTint = mix(ringTint, cMagenta, smoothstep(0.48, 0.70, rowFrac));
    ringTint = mix(ringTint, cViolet, smoothstep(0.70, 0.86, rowFrac));
    ringTint = mix(ringTint, cCyan, smoothstep(0.86, 1.0, rowFrac));

    float zone = clamp(r * 0.78 + hueShift * 0.5, 0.0, 1.2);
    vec3 zoneTint = mix(cEmerald, cGold, smoothstep(0.14, 0.30, zone));
    zoneTint = mix(zoneTint, cOrange, smoothstep(0.32, 0.52, zone));
    zoneTint = mix(zoneTint, cMagenta, smoothstep(0.50, 0.72, zone));
    zoneTint = mix(zoneTint, mix(cViolet, cCyan, 0.45 * sin(rowIdx * 1.7) + 0.45), smoothstep(0.72, 1.05, zone));
    vec3 petalBase = mix(zoneTint, ringTint, 0.34);

    vec3 petalShaded = petalBase * (0.48 + 0.52 * baseCupShade) * mix(0.74, 1.18, pow(veins, 1.6));
    petalShaded += mix(cGold, cCyan, smoothstep(0.45, 0.95, zone)) * midRib * (0.26 + 0.22 * spec);
    petalShaded += mix(cGold, cCyan, zone) * rimGlow * (0.40 + 0.28 * high);

    lotusCol = mix(lotusCol, petalShaded, inside);
  }

  // Peacock-eye medallions in outer corners
  vec2 wing = vec2(abs(uv.x) - 1.14, abs(uv.y) - 0.36);
  float wingR = length(wing);
  float wingRings = 0.5 + 0.5 * cos(wingR * 36.0 - uDepth * 1.6);
  float wingMask = (1.0 - smoothstep(0.18, 0.36, wingR)) * smoothstep(0.72, 1.05, r);
  vec3 wingEyeCol = mix(cViolet, mix(cMagenta, cGold, wingRings), 0.72);
  wingEyeCol *= 1.0 - 0.7 * (1.0 - smoothstep(0.03, 0.11, wingR));
  lotusCol = mix(lotusCol, wingEyeCol, wingMask * 0.65);

  // Highly dynamic sacred vortex core blending organically with inner lotus petals
  vec2 pCenter = uv * rot2(-uSpin * 0.75);
  float centerSpiral = 0.5 + 0.5 * cos(atan(pCenter.y, pCenter.x) * 12.0 + log(max(r, 0.015)) * 11.0 - uDepth * 3.4);
  vec3 center = sacredMedallion(pCenter, uSpin, uDepth, bass, cCyan, cGold, cEmerald);
  center += mix(cEmerald, cGold, centerSpiral) * pow(centerSpiral, 2.5) * 0.28 * smoothstep(0.02, 0.16, r);

  float centerRadius = 0.15 + 0.022 * sin(uDepth * 1.6) + bass * 0.035;
  float centerMask = 1.0 - smoothstep(centerRadius - 0.04, centerRadius + 0.055, r);
  vec3 col = mix(lotusCol, center, centerMask);

  vec2 screenUv = (gl_FragCoord.xy - 0.5 * uResolution) / uResolution;
  col *= 1.0 - smoothstep(0.45, 0.94, length(screenUv)) * 0.32;
  gl_FragColor = vec4(filmicToneMap(col * 0.98), 1.0);
}
`,

  // 1. Neon Abissal — fiel à Ref. 2 (arcos pretos com borda térmica + colar azul cobalto + luas laterais)
  thermal: `
void main() {
  float minDim = max(1.0, min(uResolution.x, uResolution.y));
  vec2 rawUv = (gl_FragCoord.xy - 0.5 * uResolution) / (0.5 * minDim);

  float bass = uBass * uReactivity;
  float mid = uMid * uReactivity;
  float high = uHigh * uReactivity;
  vec2 uv = bassPulseUv(rawUv, bass);
  float r = length(uv);

  vec2 p = uv * rot2(uSpin * 0.24);
  vec2 kp = kaleido(p, 16.0);
  float secA = atan(kp.y, kp.x);

  // 1. Central dark ruby/indigo filigree mandala (r < 0.27)
  float sanctuaryRing = smoothstep(0.014, 0.0, abs(r - 0.268));
  float innerWeb = pow(0.5 + 0.5 * cos(secA * 32.0 + r * 54.0 - uSpin * 2.2), 2.4);
  float microRing = pow(0.5 + 0.5 * cos(r * 66.0 - uDepth * 1.5), 3.0);
  vec3 innerSanctum = mix(vec3(0.012, 0.004, 0.020), vec3(0.56, 0.07, 0.24), innerWeb * 0.72 * smoothstep(0.04, 0.25, r));
  innerSanctum += vec3(0.32, 0.12, 0.78) * microRing * 0.42 * smoothstep(0.03, 0.24, r);
  innerSanctum += vec3(0.86, 0.12, 0.14) * sanctuaryRing * (0.72 + 0.30 * high);

  // 2. Electric cobalt-blue lacy collar (r = 0.27..0.44)
  float collarMask = smoothstep(0.26, 0.30, r) * (1.0 - smoothstep(0.41, 0.48, r));
  float collarLace = pow(0.5 + 0.5 * cos(secA * 32.0 - r * 42.0), 1.8) * (0.55 + 0.45 * sin(r * 60.0 - uDepth * 1.8));
  vec3 collarCol = vec3(0.06, 0.24, 0.96) * collarLace * collarMask * (0.95 + 0.35 * mid);

  // 3. 16 Horseshoe dark-cored arches with crisp spectral rim (r = 0.40..0.90)
  float archCenterR = 0.62 + bass * 0.045;
  vec2 lobePos = vec2((r - archCenterR) * 1.95, kp.y * 3.15);
  float dHole = length(lobePos);
  float audioMod = sampleAudio(clamp((r - 0.28) * 1.35, 0.0, 1.0)) * (0.06 + 0.06 * bass);

  // Large dark hollow cavity (d < 0.20) + thin vivid thermal rim (0.20..0.38)
  float distToRim = abs(dHole - (0.25 + audioMod * 0.5));
  float bandT = clamp(1.0 - distToRim * 7.2, 0.0, 1.0);
  float innerVoidMask = 1.0 - smoothstep(0.14, 0.22, dHole - audioMod * 0.3);

  // Thermal rainbow along rim: cobalt blue outer -> cyan -> acid green -> solar yellow -> fiery red inner
  float rimPos = clamp((dHole - (0.17 + audioMod * 0.3)) / 0.17, 0.0, 1.0);
  vec3 thermalCol = mix(vec3(1.00, 0.16, 0.04), vec3(1.00, 0.90, 0.08), smoothstep(0.08, 0.35, rimPos));
  thermalCol = mix(thermalCol, vec3(0.24, 0.98, 0.18), smoothstep(0.35, 0.62, rimPos));
  thermalCol = mix(thermalCol, vec3(0.04, 0.78, 0.98), smoothstep(0.62, 0.85, rimPos));
  thermalCol = mix(thermalCol, vec3(0.05, 0.18, 0.88), smoothstep(0.85, 1.0, rimPos));
  thermalCol *= bandT;

  // Outer scalloped dark-navy petals + small fiery red/green tips (0.86..0.99)
  float outerEdgeR = 0.90 + 0.075 * cos(secA * 16.0) + audioMod * 0.55;
  float petalBody = smoothstep(0.38, 0.44, r) * (1.0 - smoothstep(outerEdgeR - 0.02, outerEdgeR + 0.03, r));
  vec3 navyPetal = vec3(0.02, 0.04, 0.22) * petalBody * (1.0 - innerVoidMask * 0.95);
  float flameTips = smoothstep(0.055, 0.008, abs(r - outerEdgeR));
  vec3 tipCol = mix(vec3(0.22, 0.96, 0.18), vec3(0.98, 0.18, 0.05), smoothstep(0.3, 0.9, flameTips)) * flameTips * 0.78;

  // 4. Open crescent flame arcs "(" and ")" on left/right sides (Ref. 2)
  float sideNoise = fbm(vec2(uv.y * 6.5, abs(uv.x) * 5.0 - uDepth * 0.35));
  vec2 cPos = vec2((abs(uv.x) - 1.72) * 1.12, uv.y * 0.90);
  float cDist = abs(length(cPos) - (0.56 + (sideNoise - 0.5) * 0.10));
  float cCrescent = smoothstep(0.15, 0.015, cDist) * smoothstep(1.68, 1.46, abs(uv.x)) * smoothstep(0.76, 0.48, abs(uv.y));
  float cSpec = sampleAudio(clamp(abs(uv.y) * 0.85, 0.0, 1.0));
  float striation = 0.65 + 0.35 * sin(uv.y * 64.0 + sideNoise * 8.0);
  vec3 cCol = mix(vec3(0.04, 0.22, 0.90), vec3(0.24, 0.98, 0.18), smoothstep(0.15, 0.45, cCrescent));
  cCol = mix(cCol, vec3(1.00, 0.88, 0.08), smoothstep(0.45, 0.72, cCrescent));
  cCol = mix(cCol, vec3(0.98, 0.18, 0.05), smoothstep(0.72, 0.96, cCrescent));
  cCol *= cCrescent * striation * (0.68 + cSpec * 0.80);

  vec3 crown = max(navyPetal, thermalCol * petalBody) + tipCol + collarCol;
  vec3 col = mix(innerSanctum, crown, smoothstep(0.26, 0.30, r)) + cCol;
  col = max(col, vec3(0.004, 0.003, 0.010));

  gl_FragColor = vec4(filmicToneMap(col), 1.0);
}
`,

  // 2. Nebulosa Cósmica — sobre fundo de universo estrelado
  nebula: `
void main() {
  float minDim = max(1.0, min(uResolution.x, uResolution.y));
  vec2 rawUv = (gl_FragCoord.xy - 0.5 * uResolution) / (0.5 * minDim);

  float bass = uBass * uReactivity;
  float mid = uMid * uReactivity;
  float high = uHigh * uReactivity;
  vec3 universe = cosmicUniverse(rawUv, uSpin, uDepth, high);

  vec2 uv = bassPulseUv(rawUv, bass);
  float r = length(uv);
  float spec = sampleAudio(fract(r * 0.5));

  vec2 p = uv * rot2(uSpin * 0.20);
  vec2 kp = kaleido(p, 8.0);

  vec2 q = kp * (1.72 - bass * 0.10);
  vec2 warp1 = vec2(
    fbm(q + vec2(uDepth * 0.18, -uMorph * 0.16)),
    fbm(q + vec2(4.7, -uDepth * 0.15))
  );
  vec2 warp2 = vec2(
    fbm(q * 1.9 + warp1 * (1.35 + mid * 0.35)),
    fbm(q * 1.9 - warp1 * 1.25 + vec2(2.3, uDepth * 0.20))
  );

  float ridgedA = pow(1.0 - abs(fbm(q * 1.85 + warp2) * 2.0 - 1.0), 1.85);
  float ridgedB = pow(1.0 - abs(fbm(q * 3.85 - warp1 * 1.15) * 2.0 - 1.0), 2.25);
  float flame = ridgedA * 0.78 + ridgedB * 0.56;
  float mist = fbm(q * 2.2 + warp2 * 0.95);

  vec3 cLilac = vec3(0.94, 0.58, 0.98);
  vec3 cMagenta = vec3(0.84, 0.18, 0.80);
  vec3 cTeal = vec3(0.14, 0.92, 0.86);
  vec3 cEmerald = vec3(0.20, 0.90, 0.38);
  vec3 cAmber = vec3(0.96, 0.56, 0.14);

  vec3 nebCol = mix(cLilac, cMagenta, smoothstep(0.16, 0.42, r));
  nebCol = mix(nebCol, cTeal, smoothstep(0.32, 0.58, r + mist * 0.14));
  nebCol = mix(nebCol, cEmerald, smoothstep(0.54, 0.82, r + warp1.x * 0.10));
  nebCol = mix(nebCol, cAmber, smoothstep(0.82, 1.10, r));

  float starEdge = 1.02 + 0.14 * cos(atan(kp.y, kp.x) * 8.0) + bass * 0.08;
  float mask = 1.0 - smoothstep(starEdge * 0.68, starEdge * 1.15, r);

  float coreAngle = atan(p.y, p.x);
  float starCore = 0.13 + 0.06 * cos(coreAngle * 4.0 + uSpin * 0.4);
  float darkCoreMask = 1.0 - smoothstep(starCore * 0.55, starCore * 1.32, r);
  vec3 darkHeart = mix(vec3(0.02, 0.004, 0.014), vec3(0.44, 0.07, 0.14), flame * 0.62);

  float intensity = (mist * 0.62 + flame * (0.72 + high * 0.35 + spec * 0.25)) * 1.25;
  vec3 cloud = nebCol * intensity * mask;
  vec3 mandala = mix(cloud, darkHeart, darkCoreMask * 0.90 * mask);

  vec3 col = universe * (1.0 - mask * 0.65) + mandala;
  gl_FragColor = vec4(filmicToneMap(col), 1.0);
}
`,

  // 3. Filigrana Sagrada — sobre fundo cósmico escuro
  filigree: `
void main() {
  float minDim = max(1.0, min(uResolution.x, uResolution.y));
  vec2 rawUv = (gl_FragCoord.xy - 0.5 * uResolution) / (0.5 * minDim);

  float bass = uBass * uReactivity;
  float mid = uMid * uReactivity;
  float high = uHigh * uReactivity;
  vec3 universe = cosmicUniverse(rawUv, uSpin, uDepth, high) * 0.72;

  vec2 uv = bassPulseUv(rawUv, bass);
  float r = length(uv);
  float spec = sampleAudio(fract(r * 0.65));

  vec2 p = uv * rot2(uSpin * 0.22);
  float rawA = atan(p.y, p.x);
  vec2 kp10 = kaleido(p, 10.0);
  float a10 = atan(kp10.y, kp10.x);

  float sunRays = pow(0.5 + 0.5 * cos(rawA * 36.0 - uSpin * 1.8), 2.5);
  vec3 cLime = vec3(0.46, 0.96, 0.18);
  vec3 cEmerald = vec3(0.06, 0.72, 0.40);
  vec3 cGold = vec3(0.98, 0.80, 0.22);

  float chainLoop = smoothstep(0.028, 0.006, abs(length(vec2(r - 0.245, sin(rawA * 10.0) * 0.032)) - 0.022));
  float chainBraid = 0.5 + 0.5 * cos(rawA * 20.0 + r * 90.0 - uDepth * 2.0);
  vec3 zone1 = mix(vec3(0.02, 0.06, 0.03), cLime, sunRays * 0.74 * (1.0 - smoothstep(0.08, 0.19, r)));
  zone1 += mix(cEmerald, cGold, chainBraid) * (chainLoop * 0.92 + smoothstep(0.014, 0.0, abs(r - 0.185)) * 0.78);
  zone1 *= (1.0 - smoothstep(0.0, 0.026, 0.026 - r) * 0.86);

  float starTip = 0.47 + 0.11 * cos(a10 * 10.0) + bass * 0.04;
  float starMask = smoothstep(0.25, 0.29, r) * (1.0 - smoothstep(starTip - 0.028, starTip + 0.02, r));
  float starRibs = 0.5 + 0.5 * cos(a10 * 40.0 + r * 20.0);
  float starShadow = smoothstep(0.0, 0.18, abs(sin(a10 * 5.0)));
  vec3 zone2 = mix(vec3(0.68, 0.06, 0.04), vec3(1.0, 0.46, 0.08), starRibs * starShadow) * starMask * (0.88 + spec * 0.32);

  float logR = log(max(r, 0.12)) * 2.5 - uDepth * 0.24;
  float aWrap = (rawA / TAU + 0.5) * 10.0;
  float dArch1 = abs(fract(aWrap * 0.5 + logR * 0.65) - 0.5);
  float dArch2 = abs(fract(-aWrap * 0.5 + logR * 0.65) - 0.5);
  float ribbon1 = smoothstep(0.11, 0.018, dArch1);
  float ribbon2 = smoothstep(0.11, 0.018, dArch2);
  float edge1 = smoothstep(0.030, 0.006, abs(dArch1 - 0.085));
  float edge2 = smoothstep(0.030, 0.006, abs(dArch2 - 0.085));
  float pillars = smoothstep(0.16, 0.035, abs(fract(aWrap) - 0.5)) * (0.45 + 0.55 * cos(r * 45.0));

  float zone3Mask = smoothstep(0.34, 0.46, r) * (1.0 - smoothstep(0.86, 1.08, r));
  vec3 zone3 = (vec3(0.56, 0.14, 0.92) * (ribbon1 + ribbon2) * 0.52 + vec3(0.92, 0.18, 0.76) * pillars * 0.58) * zone3Mask * (0.78 + 0.30 * mid);
  zone3 += vec3(0.95, 0.62, 0.98) * (edge1 + edge2) * 0.44 * zone3Mask;

  vec2 kp8 = kaleido(uv * rot2(-uSpin * 0.14), 8.0);
  float triA = abs(fract(kp8.x * 3.8 + kp8.y * 2.2 - uDepth * 0.12) - 0.5);
  float triB = abs(fract(kp8.x * 3.8 - kp8.y * 2.2) - 0.5);
  float triC = abs(fract(kp8.y * 4.4) - 0.5);
  float triLine = smoothstep(0.055, 0.010, min(triA, min(triB, triC)));
  float facetId = hash21(vec2(floor(kp8.x * 3.8 + kp8.y * 2.2), floor(kp8.x * 3.8 - kp8.y * 2.2)));
  float wingLobe = pow(0.5 + 0.5 * cos(atan(kp8.y, kp8.x) * 8.0), 1.35);
  float zone4Mask = smoothstep(0.56, 0.90, r) * (0.28 + 0.72 * wingLobe);

  vec3 cCrystal = mix(vec3(0.03, 0.44, 0.64), vec3(0.08, 0.90, 0.80), facetId);
  vec3 zone4 = cCrystal * (0.34 + 0.42 * spec) * zone4Mask * (1.0 - triLine * 0.55);
  zone4 += vec3(0.45, 0.96, 0.92) * triLine * 0.32 * zone4Mask;

  vec3 col = universe + zone4 + zone3 + zone2;
  float innerMask = 1.0 - smoothstep(0.25, 0.30, r);
  col = mix(col, zone1, innerMask);
  gl_FragColor = vec4(filmicToneMap(col), 1.0);
}
`,

  // 4. Mosaico Bioluminescente (Ref. 729dd353.jpg)
  biocrystal: `
float dropletCell(vec2 p, float scale, float depth) {
  vec2 sp = p * scale;
  vec2 id = floor(sp);
  vec2 gv = fract(sp) - 0.5;
  float minD = 8.0;
  float secD = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 offs = vec2(float(x), float(y));
      float h = hash21(id + offs);
      vec2 pt = offs + 0.42 * vec2(sin(h * TAU + depth * 0.6), cos(h * 11.3 - depth * 0.5));
      float d = length(gv - pt);
      if (d < minD) {
        secD = minD;
        minD = d;
      } else if (d < secD) {
        secD = d;
      }
    }
  }
  return clamp((secD - minD) * 2.2, 0.0, 1.0);
}

void main() {
  float minDim = max(1.0, min(uResolution.x, uResolution.y));
  vec2 rawUv = (gl_FragCoord.xy - 0.5 * uResolution) / (0.5 * minDim);

  float bass = uBass * uReactivity;
  float mid = uMid * uReactivity;
  float high = uHigh * uReactivity;
  vec2 uv = bassPulseUv(rawUv, bass);

  vec2 p = uv * rot2(sin(uSpin * 0.25) * 0.12);
  vec2 q4 = abs(p);
  if (q4.y > q4.x) q4 = q4.yx;

  // 4 diagonal bioluminescent crowns + center octagon + side satellites
  vec2 diagCenter = vec2(0.76, 0.76);
  vec2 sideCenter = vec2(1.92, 0.0);
  float dHub = length(p) - (0.36 + bass * 0.025 + 0.025 * cos(atan(q4.y, q4.x) * 8.0));
  float dCrown = length(abs(p) - diagCenter) - (0.54 + bass * 0.03 + 0.04 * cos(atan(abs(p.y) - diagCenter.y, abs(p.x) - diagCenter.x) * 10.0));
  float dSide = length(vec2(abs(p.x) - sideCenter.x, p.y)) - 0.48;

  // Smooth union connects central hub to diagonal lobes while keeping N/S/E/W deep black channels
  float field = min(dHub, min(dCrown, dSide));
  float bodyMask = 1.0 - smoothstep(-0.04, 0.06, field);
  float glassRim = exp(-abs(field) * 22.0);

  // Local folded kaleidoscope inside each bioluminescent cluster
  vec2 localP = dCrown < dHub ? (abs(p) - diagCenter) : (dSide < dHub ? vec2(abs(p.x) - sideCenter.x, p.y) : p);
  vec2 kl = kaleido(localP * rot2(uSpin * 0.18), 8.0);
  float lr = length(kl);

  float cellA = dropletCell(kl, 6.5 - bass * 0.4, uDepth);
  float cellB = dropletCell(kl * rot2(0.5), 11.5, uDepth * 1.2);
  float orb = smoothstep(0.18, 0.65, cellA) * (0.65 + 0.35 * cellB);
  float rimDroplet = exp(-abs(cellA - 0.22) * 14.0);

  // Jewel palette: cobalt sapphire, luminous lime-green, cyan, amber gold & icy glass highlights
  vec3 cSapphire = vec3(0.12, 0.30, 0.92);
  vec3 cLime = vec3(0.48, 0.98, 0.18);
  vec3 cCyan = vec3(0.08, 0.88, 0.94);
  vec3 cAmber = vec3(0.98, 0.72, 0.16);

  float hueMix = 0.5 + 0.5 * sin(lr * 8.0 - uDepth * 0.8 + cellB * 4.0);
  vec3 dropletCol = mix(cSapphire, cCyan, smoothstep(0.15, 0.55, hueMix));
  dropletCol = mix(dropletCol, cLime, smoothstep(0.45, 0.85, orb + mid * 0.15));
  dropletCol = mix(dropletCol, cAmber, smoothstep(0.72, 0.98, cellB) * 0.75);

  float spec = sampleAudio(fract(lr * 0.8));
  vec3 col = vec3(0.008, 0.010, 0.022);
  vec3 cluster = mix(vec3(0.02, 0.04, 0.12), dropletCol, orb * (0.85 + spec * 0.35));
  cluster += vec3(0.70, 0.95, 1.0) * rimDroplet * (0.38 + 0.28 * high);
  cluster += vec3(0.32, 0.86, 0.96) * glassRim * 0.52;

  col = mix(col, cluster, bodyMask);
  col += vec3(0.28, 0.72, 0.95) * glassRim * 0.32;
  gl_FragColor = vec4(filmicToneMap(col), 1.0);
}
`,

  // 5. Estrela Solar (Ref. 7684f3f1.jpg) — partes verdes e rosa com movimento intenso nos graves
  solar: `
void main() {
  float minDim = max(1.0, min(uResolution.x, uResolution.y));
  vec2 rawUv = (gl_FragCoord.xy - 0.5 * uResolution) / (0.5 * minDim);

  float bass = uBass * uReactivity;
  float mid = uMid * uReactivity;
  float high = uHigh * uReactivity;
  vec2 uv = bassPulseUv(rawUv, bass);
  float r = length(uv);
  float spec = sampleAudio(fract(r * 0.55));

  vec2 p = uv * rot2(uSpin * 0.22);
  vec2 kp = kaleido(p, 12.0);
  float secA = atan(kp.y, kp.x);

  // 1. Intricate gold & crimson lacy center (r < 0.36)
  float coreFiligree = pow(0.5 + 0.5 * cos(secA * 24.0 + r * 48.0 - uDepth * 2.2), 1.8);
  float coreRings = 0.5 + 0.5 * cos(r * 58.0 - uDepth * 2.8);
  vec3 coreCol = mix(vec3(0.76, 0.12, 0.06), vec3(1.0, 0.82, 0.22), coreFiligree * coreRings);
  coreCol += vec3(0.18, 0.86, 0.74) * exp(-abs(r - (0.24 + bass * 0.03)) * 42.0) * 0.65;

  // 2. Counter-rotating emerald-green lacy star collar & animated pink/magenta jewels
  vec2 pGreen = uv * rot2(-uSpin * 0.58);
  vec2 kpGreen = kaleido(pGreen, 12.0);
  float secAGreen = atan(kpGreen.y, kpGreen.x);

  float starInnerR = 0.56 + (0.14 + bass * 0.09) * cos(secAGreen * 12.0 + sin(uDepth * 1.9) * 0.40) + bass * 0.075;
  float emeraldMask = smoothstep(0.28, 0.35, r) * (1.0 - smoothstep(starInnerR - 0.03, starInnerR + 0.035, r));
  float glitter = pow(hash21(floor(kpGreen * 105.0 + vec2(uDepth * 2.2, -uDepth * 1.6))), 3.5) * 0.50 +
                  pow(0.5 + 0.5 * cos(secAGreen * 48.0 - r * 38.0 + uDepth * 3.6), 2.0);
  vec3 emeraldCol = mix(vec3(0.03, 0.38, 0.09), vec3(0.24, 0.98, 0.28), clamp(glitter * 0.92, 0.0, 1.0));
  emeraldCol += vec3(0.08, 0.24, 0.92) * exp(-abs(r - (0.42 + bass * 0.04)) * 32.0) * 0.85;

  // Inner dancing hot-pink filigree ring counter-rotating inside emerald collar
  float pinkWaveR = 0.43 + 0.035 * cos(uDepth * 3.0) + 0.03 * cos(secAGreen * 24.0 - uDepth * 2.6);
  float pinkInnerPetal = exp(-abs(r - pinkWaveR) * 34.0) * (0.55 + 0.45 * sin(secAGreen * 12.0 + uDepth * 2.4));
  emeraldCol += vec3(0.96, 0.16, 0.68) * pinkInnerPetal * (0.78 + bass * 0.55 + mid * 0.25);

  // Orbiting magenta jewel nodes pulsing on star tips
  vec2 pPink = uv * rot2(uSpin * 0.72);
  vec2 kpPink = kaleido(pPink, 12.0);
  float pinkOrbitR = 0.56 + 0.065 * sin(uDepth * 2.6) + bass * 0.09;
  float jewelSize = 0.058 + bass * 0.032 + high * 0.015;
  float jewelNode = smoothstep(jewelSize, jewelSize * 0.22, length(kpPink - vec2(pinkOrbitR, 0.0)));
  vec3 pinkOrbitGlow = vec3(0.96, 0.14, 0.68) * jewelNode * (0.95 + bass * 0.45);

  // 3. Sharp 12-point crimson/orange star rays + contained golden triangles in valleys
  float secNorm = secA / (PI / 12.0); // 0 = ray tip spine, 1 = valley
  float rayEdgeR = 1.24 - secNorm * 0.48 + bass * 0.07;
  float inStar = 1.0 - smoothstep(rayEdgeR - 0.025, rayEdgeR + 0.025, r);
  float rayRim = exp(-abs(r - rayEdgeR) * 32.0);

  vec2 kpValley = kaleido(p * rot2(PI / 12.0), 12.0);
  vec2 triP = kpValley - vec2(1.06, 0.0);
  float triDist = max(abs(triP.y) * 1.45 - triP.x * 0.72 - 0.15, triP.x - 0.14);
  float goldTri = (1.0 - smoothstep(-0.015, 0.015, triDist)) * smoothstep(0.76, 0.84, r) * (1.0 - smoothstep(1.22, 1.32, r));

  float radialStripes = 0.5 + 0.5 * cos(r * 28.0 - uDepth * 2.2 + secA * 12.0);
  float outerBeams = pow(0.5 + 0.5 * cos(secNorm * PI * 3.0), 2.0);
  vec3 outerFrame = mix(vec3(0.18, 0.03, 0.03), vec3(0.68, 0.14, 0.06), radialStripes * outerBeams);
  vec3 starCol = mix(vec3(0.42, 0.04, 0.04), vec3(0.95, 0.24, 0.06), radialStripes * (0.72 + 0.30 * spec));

  vec3 outerCol = mix(outerFrame, starCol, inStar * 0.92);
  outerCol = mix(outerCol, vec3(0.16, 0.78, 0.22), smoothstep(0.62, 0.92, secNorm) * (1.0 - smoothstep(0.65, 1.04, r)) * (0.65 + 0.25 * bass));
  outerCol = mix(outerCol, vec3(0.98, 0.84, 0.14), goldTri);
  outerCol += vec3(0.98, 0.72, 0.22) * rayRim * (0.48 + 0.35 * high);

  vec3 col = mix(outerCol, emeraldCol, emeraldMask);
  col = mix(col, coreCol, 1.0 - smoothstep(0.28, 0.34, r));
  col += pinkOrbitGlow * smoothstep(0.32, 0.42, r);

  vec2 screenUv = (gl_FragCoord.xy - 0.5 * uResolution) / uResolution;
  col *= 1.0 - smoothstep(0.55, 1.0, length(screenUv)) * 0.28;
  gl_FragColor = vec4(filmicToneMap(col), 1.0);
}
`,

  // 6. Raios Cósmicos (Ref. 451be6ce.jpg)
  sunburst: `
void main() {
  float minDim = max(1.0, min(uResolution.x, uResolution.y));
  vec2 rawUv = (gl_FragCoord.xy - 0.5 * uResolution) / (0.5 * minDim);

  float bass = uBass * uReactivity;
  float mid = uMid * uReactivity;
  float high = uHigh * uReactivity;
  vec2 uv = bassPulseUv(rawUv, bass);
  float r = length(uv);
  float spec = sampleAudio(fract(r * 0.5));

  vec2 p = uv * rot2(uSpin * 0.12);
  vec2 kp = kaleido(p, 12.0);
  float secA = atan(kp.y, kp.x);

  // 1. Deep twilight sky + fine organic branch filigree (no heavy zebra stripes)
  float branchNoise = fbm(vec2(secA * 22.0, r * 5.2 - uDepth * 0.15));
  float fineTwigs = pow(1.0 - abs(branchNoise * 2.0 - 1.0), 4.5);
  float horizonGlow = exp(-pow(uv.y * 1.8, 2.0)) * smoothstep(0.85, 1.75, abs(uv.x));
  vec3 twilight = mix(vec3(0.05, 0.09, 0.08), vec3(0.32, 0.14, 0.34), smoothstep(0.42, 0.95, r) * (1.0 - smoothstep(0.95, 1.55, r)));
  twilight += vec3(0.68, 0.48, 0.36) * horizonGlow * 0.72;
  twilight *= mix(1.0, 0.28, fineTwigs * smoothstep(0.40, 0.82, r));

  // 2. Central crimson/orange/gold mandala (r < 0.48)
  float innerLace = pow(0.5 + 0.5 * cos(secA * 36.0 + r * 48.0 - uDepth * 1.4), 2.0);
  float innerRing = smoothstep(0.015, 0.0, abs(r - 0.16));
  float midCrown = 0.42 + 0.06 * cos(secA * 24.0) + bass * 0.03;
  float coreMask = 1.0 - smoothstep(midCrown - 0.03, midCrown + 0.04, r);

  vec3 rubyCore = mix(vec3(0.32, 0.04, 0.04), vec3(0.94, 0.26, 0.06), innerLace * (0.75 + 0.35 * spec));
  rubyCore = mix(rubyCore, vec3(1.00, 0.78, 0.18), (1.0 - smoothstep(0.06, 0.16, r)) * 0.85 + innerRing * 0.7);

  // Dark scalloped frame ring (0.42..0.72)
  float darkFrame = smoothstep(0.40, 0.48, r) * (1.0 - smoothstep(0.68, 0.76, r));
  vec3 frameCol = mix(vec3(0.12, 0.05, 0.04), vec3(0.62, 0.26, 0.12), branchNoise) * (0.7 + 0.3 * mid);

  vec3 baseCol = mix(twilight, frameCol, darkFrame * 0.78);
  baseCol = mix(baseCol, rubyCore, coreMask);

  // 3. 12 Razor-sharp silver-white/ice-blue piercing needles
  float needleHalfAngle = mix(0.085, 0.008, smoothstep(0.24, 1.65, r));
  float needleMask = smoothstep(needleHalfAngle + 0.012, needleHalfAngle * 0.35, secA) * smoothstep(0.22, 0.32, r);
  float needleSheen = 0.65 + 0.35 * cos(r * 10.0 - uDepth * 1.2);
  vec3 needleCol = mix(vec3(0.42, 0.56, 0.92), vec3(0.92, 0.94, 1.00), smoothstep(needleHalfAngle, 0.0, secA)) * needleSheen;
  vec3 needleBorder = vec3(0.22, 0.18, 0.55) * smoothstep(0.015, 0.0, abs(secA - needleHalfAngle));

  vec3 col = mix(baseCol, needleCol * (0.85 + 0.25 * high), needleMask * 0.92) + needleBorder * smoothstep(0.24, 0.45, r);
  gl_FragColor = vec4(filmicToneMap(col), 1.0);
}
`,

  // 7. Olho Místico (Ref. 0c7769d5.jpg) — piscada natural, mandala contraindo/girando e brilho suave sem cortes
  eye: `
void main() {
  float minDim = max(1.0, min(uResolution.x, uResolution.y));
  vec2 rawUv = (gl_FragCoord.xy - 0.5 * uResolution) / (0.5 * minDim);

  float bass = uBass * uReactivity;
  float mid = uMid * uReactivity;
  float high = uHigh * uReactivity;

  vec3 col = cosmicUniverse(rawUv, uSpin * 0.5, uDepth, high);

  // Bass pulse + dynamic rhythmic contraction for the golden sacred geometry around the eye
  vec2 uv = bassPulseUv(rawUv, bass);
  float contract = 1.0 + 0.065 * sin(uTime * 1.55 + uDepth * 0.5) - clamp(bass * 0.14, 0.0, 0.22);
  vec2 mUv = uv * contract;
  float r = length(mUv);
  float spec = sampleAudio(fract(r * 0.7));

  vec3 gold = vec3(0.88, 0.75, 0.52);

  // Outer rotating layer (petals + outer zodiac ring)
  vec2 pOuter = mUv * rot2(uSpin * 0.45);
  vec2 kpOuter = kaleido(pOuter, 8.0);
  float aOuter = atan(kpOuter.y, kpOuter.x);

  // Counter-rotating middle rings & dotted zodiac crescent band
  vec2 pMid = mUv * rot2(-uSpin * 0.62);
  vec2 kpMid = kaleido(pMid, 8.0);
  float aMid = atan(kpMid.y, kpMid.x);

  float rings =
    smoothstep(0.007, 0.0, abs(r - 0.385)) +
    smoothstep(0.006, 0.0, abs(r - 0.415)) +
    smoothstep(0.006, 0.0, abs(r - 0.74)) +
    smoothstep(0.007, 0.0, abs(r - 0.88));

  float dotBand = smoothstep(0.75, 0.79, r) * (1.0 - smoothstep(0.84, 0.87, r));
  float moonDots = smoothstep(0.82, 0.98, cos(aMid * 24.0)) * dotBand;

  float petalEdge = 0.78 + 0.14 * cos(aOuter * 8.0);
  float petalLine = smoothstep(0.009, 0.0, abs(r - petalEdge)) * smoothstep(0.40, 0.46, r);
  float innerPetalLine = smoothstep(0.008, 0.0, abs(r - (0.64 + 0.11 * cos(aOuter * 8.0 + 0.35)))) * smoothstep(0.40, 0.46, r);
  float starBursts = pow(0.5 + 0.5 * cos(aMid * 40.0), 12.0) * smoothstep(0.42, 0.62, r) * (1.0 - smoothstep(0.62, 0.75, r));

  // Counter-rotating inscribed sacred triangles
  vec2 kp3 = kaleido(mUv * rot2(PI / 6.0 + uSpin * 0.68), 3.0);
  float triUp = smoothstep(0.007, 0.0, abs(kp3.x - 0.195)) * (1.0 - smoothstep(0.37, 0.39, r));
  vec2 kp3b = kaleido(mUv * rot2(-PI / 6.0 - uSpin * 0.54), 3.0);
  float triDn = smoothstep(0.007, 0.0, abs(kp3b.x - 0.195)) * (1.0 - smoothstep(0.37, 0.39, r));

  float lineSum = clamp(rings + moonDots + petalLine + innerPetalLine + starBursts * 0.55 + triUp + triDn, 0.0, 1.4);
  col += gold * lineSum * (0.75 + 0.25 * mid);

  // Dark purple translucent inner sanctum circle
  float sanctumMask = 1.0 - smoothstep(0.37, 0.39, r);
  col = mix(col, max(col, vec3(0.08, 0.03, 0.15)), sanctumMask * 0.72);

  // Center Mystic Eye stays horizontally aligned & breathes with bass + natural blink cycle
  vec2 eyeUv = rawUv / (1.0 + clamp(bass * 0.14, 0.0, 0.24));
  float eyeR = length(eyeUv);
  float eyeA = atan(eyeUv.y, eyeUv.x);

  float blinkCycle = mod(uTime * 0.19, 1.0);
  float blinkAmt = smoothstep(0.87, 0.935, blinkCycle) * (1.0 - smoothstep(0.935, 1.0, blinkCycle));
  float openAmt = 1.0 - blinkAmt * 0.94;

  float eyeW = 0.255 + bass * 0.020;
  float eyeH = (0.125 + bass * 0.025) * openAmt;

  // Continuous 2D almond SDF — zero horizontal line outside eye & zero hard vertical cutoff
  float xNorm = abs(eyeUv.x) / max(eyeW, 0.001);
  float archY = eyeH * pow(max(0.0, 1.0 - xNorm * xNorm), 0.85);
  float dxOut = max(0.0, abs(eyeUv.x) - eyeW);
  float dLid = length(vec2(dxOut, abs(eyeUv.y) - archY));

  float eyeInside =
    (1.0 - smoothstep(-0.006, 0.010, abs(eyeUv.y) - archY)) *
    (1.0 - smoothstep(eyeW - 0.016, eyeW + 0.002, abs(eyeUv.x)));
  float lidGlow =
    exp(-dLid * 30.0) * (0.95 + high * 0.35) +
    exp(-length(vec2(eyeUv.x * 0.78, eyeUv.y * 1.25)) * 5.8) * (0.38 + bass * 0.32);

  // Glowing radial violet iris + black pupil + crisp crescent glint
  float irisR = 0.105 + bass * 0.010;
  float irisFibers = 0.65 + 0.35 * cos(eyeA * 32.0 + eyeR * 20.0 - uDepth * 1.4);
  float irisRing = smoothstep(irisR + 0.015, irisR - 0.015, eyeR) * smoothstep(0.038, 0.062, eyeR);
  vec3 cViolet = vec3(0.68, 0.30, 1.00);
  vec3 cGlowLilac = vec3(0.88, 0.72, 1.00);

  vec3 eyeCol = vec3(0.03, 0.01, 0.07);
  eyeCol += cViolet * irisRing * irisFibers * (1.15 + spec * 0.45);
  eyeCol += cGlowLilac * exp(-abs(eyeR - irisR) * 65.0) * 0.75;

  float pupil = 1.0 - smoothstep(0.042, 0.056, eyeR);
  eyeCol *= (1.0 - pupil * 0.94);
  float glint = smoothstep(0.018, 0.004, length(eyeUv - vec2(0.026, 0.022)));
  eyeCol += vec3(0.95, 0.88, 1.0) * glint * 0.9;

  // Soft corner glints smoothly fading around eye corners
  float sideStars = exp(-length(vec2(abs(eyeUv.x) - (eyeW + 0.035), eyeUv.y)) * 38.0);
  col = mix(col, eyeCol, eyeInside);
  col += cViolet * lidGlow;
  col += cGlowLilac * sideStars * (0.65 + high * 0.4);

  gl_FragColor = vec4(filmicToneMap(col), 1.0);
}
`,

  // 8. Fractal Espiral (Ref. f709e7b4.jpg)
  julia: `
void main() {
  float minDim = max(1.0, min(uResolution.x, uResolution.y));
  vec2 rawUv = (gl_FragCoord.xy - 0.5 * uResolution) / (0.5 * minDim);

  float bass = uBass * uReactivity;
  float mid = uMid * uReactivity;
  float high = uHigh * uReactivity;
  vec3 col = cosmicUniverse(rawUv, uSpin * 0.4, uDepth, high) * 0.45;

  vec2 uv = bassPulseUv(rawUv, bass);
  float r = length(uv);
  float spec = sampleAudio(fract(r * 0.6));

  vec2 p = uv * rot2(uSpin * 0.18);

  // Real complex Julia-set Distance Estimator over 16 polar spiral folds
  float logR = log(max(r, 0.02)) * 1.15 - uDepth * 0.14;
  float a16 = atan(p.y, p.x) * 16.0;
  vec2 z = vec2(cos(a16 + logR * 2.2), sin(a16 + logR * 2.2)) * (0.68 + 0.24 * sin(logR * 1.6));
  vec2 dz = vec2(1.0, 0.0);
  vec2 c = vec2(-0.745 + 0.028 * cos(uMorph * 0.8), 0.186 + 0.025 * sin(uMorph * 0.6) + mid * 0.02);

  float m2 = 0.0;
  for (int i = 0; i < 16; i++) {
    dz = 2.0 * vec2(z.x * dz.x - z.y * dz.y, z.x * dz.y + z.y * dz.x);
    z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
    m2 = dot(z, z);
    if (m2 > 64.0) break;
  }

  float escaped = step(4.0, m2);
  float dist = 0.5 * sqrt(max(m2, 0.0)) * log(max(m2, 1.0001)) / max(length(dz), 0.0001);
  float lace = smoothstep(0.065, 0.002, dist) * escaped;
  float glow = exp(-dist * 16.0) * 0.35 * escaped;
  float coral = clamp(lace + glow, 0.0, 1.35);

  // Lime green concentric rings & electric blue fractal spiral tentacles (Ref. f709e7b4.jpg)
  vec3 cLime = vec3(0.42, 0.96, 0.18);
  vec3 cCyan = vec3(0.08, 0.88, 0.96);
  vec3 cBlue = vec3(0.12, 0.42, 1.00);
  vec3 cMagenta = vec3(0.86, 0.14, 0.68);

  float innerCoralRing = exp(-pow((r - (0.30 + bass * 0.02)) * 8.5, 2.0));
  float outerCoralRing = exp(-pow((r - (0.62 + bass * 0.03)) * 5.8, 2.0));
  float sideCluster = smoothstep(1.25, 1.75, abs(uv.x));

  vec3 fracCol = mix(cBlue, cCyan, smoothstep(0.25, 0.95, coral));
  fracCol = mix(fracCol, cLime, clamp(innerCoralRing * 0.88 + outerCoralRing * 0.82, 0.0, 0.94));
  fracCol = mix(fracCol, mix(cLime, cMagenta, 0.5 + 0.5 * sin(uv.y * 4.5)), sideCluster * 0.72);

  float ringFade = 1.0 - smoothstep(1.2, 2.5, r);
  col += fracCol * coral * (0.85 + spec * 0.35 + high * 0.25) * (0.42 + 0.58 * ringFade);

  // Crisp inner concentric fractal eye
  float centerRings = pow(0.5 + 0.5 * cos(log(max(r, 0.01)) * 14.0 - uDepth * 2.2), 3.0) * (1.0 - smoothstep(0.09, 0.19, r));
  col += mix(cCyan, cLime, centerRings) * centerRings * 0.65;

  gl_FragColor = vec4(filmicToneMap(col), 1.0);
}
`,

  // 9. Vitral Barroco (Ref. 1e104abe.jpg)
  baroque: `
void main() {
  float minDim = max(1.0, min(uResolution.x, uResolution.y));
  vec2 rawUv = (gl_FragCoord.xy - 0.5 * uResolution) / (0.5 * minDim);

  float bass = uBass * uReactivity;
  float mid = uMid * uReactivity;
  float high = uHigh * uReactivity;
  vec2 uv = bassPulseUv(rawUv, bass);
  float r = length(uv);
  float spec = sampleAudio(fract(r * 0.6));

  // Ornate 4- & 8-fold dihedral baroque tapestry filling frame
  vec2 p = uv * rot2(sin(uSpin * 0.14) * 0.10);
  vec2 kp = kaleido(p, 8.0);
  vec2 q = kp * (2.4 - bass * 0.12) + vec2(uDepth * 0.12, uMorph * 0.10);

  vec2 w1 = vec2(fbm(q + vec2(1.2, 3.4)), fbm(q + vec2(7.8, 2.1)));
  vec2 w2 = vec2(fbm(q * 1.9 + w1 * (1.45 + mid * 0.25)), fbm(q * 1.9 - w1 * 1.3));
  float ridgeA = pow(1.0 - abs(fbm(q * 1.7 + w2) * 2.0 - 1.0), 2.4);
  float ridgeB = pow(1.0 - abs(fbm(q * 3.3 - w1 * 1.2) * 2.0 - 1.0), 2.8);
  float scroll = ridgeA * 0.72 + ridgeB * 0.48;
  float valley = smoothstep(0.12, 0.68, fbm(q * 2.1 + w2 * 0.8));

  // Rich baroque stained-glass palette: deep forest emerald, plum/burgundy, slate teal, burnished gold
  vec3 cEmerald = vec3(0.05, 0.46, 0.30);
  vec3 cPlum = vec3(0.46, 0.09, 0.36);
  vec3 cTeal = vec3(0.10, 0.30, 0.48);
  vec3 cGold = vec3(0.84, 0.68, 0.28);

  float zoneMix = 0.5 + 0.5 * sin(w1.x * 7.5 + r * 3.2 - uDepth * 0.4);
  vec3 tapestry = mix(cEmerald, cPlum, smoothstep(0.22, 0.76, zoneMix));
  tapestry = mix(tapestry, cTeal, smoothstep(0.55, 0.92, w2.y) * 0.55);

  // Dark carved shadow valleys + golden filigree scroll highlights
  vec3 col = tapestry * (0.28 + 0.72 * valley) * (0.82 + 0.28 * spec);
  col += cGold * pow(scroll, 2.0) * (0.72 + 0.28 * high);

  // Central 4-pointed amethyst diamond core
  vec2 p4 = abs(p);
  float diamond = p4.x + p4.y;
  float coreMask = 1.0 - smoothstep(0.32, 0.42, diamond);
  float coreRim = exp(-abs(diamond - 0.36) * 32.0);
  vec3 centerAmethyst = mix(vec3(0.08, 0.02, 0.10), cPlum * 1.15, scroll);
  col = mix(col, centerAmethyst, coreMask * 0.78);
  col += cGold * coreRim * 0.65;

  vec2 screenUv = (gl_FragCoord.xy - 0.5 * uResolution) / uResolution;
  col *= 1.0 - smoothstep(0.52, 0.98, length(screenUv)) * 0.35;
  gl_FragColor = vec4(filmicToneMap(col), 1.0);
}
`,
};
