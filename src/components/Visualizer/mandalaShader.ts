import type { MandalaState, VisualizerFrame } from './renderers';
import {
  COMMON_FRAGMENT_HEADER,
  MANDALA_STYLE_OPTIONS,
  MANDALA_WORLD_IDS,
  WORLD_FRAGMENT_BODIES,
  type MandalaStyle,
  type MandalaWorldId,
} from './mandalaWorlds';

export { MANDALA_STYLE_OPTIONS, type MandalaStyle, type MandalaWorldId };

const VERTEX_SHADER_SRC = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const MIX_FRAGMENT_SRC = `
precision highp float;
uniform sampler2D uTexA;
uniform sampler2D uTexB;
uniform vec2 uResolution;
uniform float uMix;
void main() {
  vec2 uv = gl_FragCoord.xy / max(vec2(1.0), uResolution);
  vec4 a = texture2D(uTexA, uv);
  vec4 b = texture2D(uTexB, uv);
  gl_FragColor = mix(a, b, clamp(uMix, 0.0, 1.0));
}
`;

interface WorldProgram {
  program: WebGLProgram;
  aPos: number;
  uResolution: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uDepth: WebGLUniformLocation | null;
  uSpin: WebGLUniformLocation | null;
  uHue: WebGLUniformLocation | null;
  uMorph: WebGLUniformLocation | null;
  uBass: WebGLUniformLocation | null;
  uMid: WebGLUniformLocation | null;
  uHigh: WebGLUniformLocation | null;
  uReactivity: WebGLUniformLocation | null;
  uAudioTex: WebGLUniformLocation | null;
}

interface MixProgram {
  program: WebGLProgram;
  aPos: number;
  uTexA: WebGLUniformLocation | null;
  uTexB: WebGLUniformLocation | null;
  uResolution: WebGLUniformLocation | null;
  uMix: WebGLUniformLocation | null;
}

interface RenderTarget {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
}

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error('Failed to create WebGL shader');
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
    gl.deleteShader(shader);
    throw new Error(`Mandala shader compile error: ${log}`);
  }
  return shader;
}

function linkProgram(
  gl: WebGLRenderingContext,
  vsSource: string,
  fsSource: string
): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    throw new Error('Failed to create WebGL program');
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) || 'Unknown link error';
    gl.deleteProgram(program);
    throw new Error(`Mandala shader link error: ${log}`);
  }
  return program;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export class MandalaWebGLRenderer {
  private gl: WebGLRenderingContext;
  private vertexBuffer: WebGLBuffer;
  private audioTexture: WebGLTexture;
  private audioData = new Uint8Array(32 * 4);
  private worldPrograms = new Map<MandalaWorldId, WorldProgram>();
  private mixProgram: MixProgram;
  private targetA: RenderTarget | null = null;
  private targetB: RenderTarget | null = null;
  private disposed = false;

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl', {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('WebGL context unavailable');
    }
    this.gl = gl;

    const buffer = gl.createBuffer();
    if (!buffer) {
      throw new Error('Failed to create WebGL vertex buffer');
    }
    this.vertexBuffer = buffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );

    const tex = gl.createTexture();
    if (!tex) {
      throw new Error('Failed to create WebGL audio texture');
    }
    this.audioTexture = tex;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      32,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      this.audioData
    );

    const mixProg = linkProgram(gl, VERTEX_SHADER_SRC, MIX_FRAGMENT_SRC);
    this.mixProgram = {
      program: mixProg,
      aPos: gl.getAttribLocation(mixProg, 'aPos'),
      uTexA: gl.getUniformLocation(mixProg, 'uTexA'),
      uTexB: gl.getUniformLocation(mixProg, 'uTexB'),
      uResolution: gl.getUniformLocation(mixProg, 'uResolution'),
      uMix: gl.getUniformLocation(mixProg, 'uMix'),
    };

    // Pre-compile default starting world to validate WebGL immediately
    this.getOrCompileWorldProgram('lotus');
  }

  private getOrCompileWorldProgram(worldId: MandalaWorldId): WorldProgram {
    const existing = this.worldPrograms.get(worldId);
    if (existing) return existing;

    const { gl } = this;
    const fsSource = `${COMMON_FRAGMENT_HEADER}\n${WORLD_FRAGMENT_BODIES[worldId]}`;
    const program = linkProgram(gl, VERTEX_SHADER_SRC, fsSource);
    const compiled: WorldProgram = {
      program,
      aPos: gl.getAttribLocation(program, 'aPos'),
      uResolution: gl.getUniformLocation(program, 'uResolution'),
      uTime: gl.getUniformLocation(program, 'uTime'),
      uDepth: gl.getUniformLocation(program, 'uDepth'),
      uSpin: gl.getUniformLocation(program, 'uSpin'),
      uHue: gl.getUniformLocation(program, 'uHue'),
      uMorph: gl.getUniformLocation(program, 'uMorph'),
      uBass: gl.getUniformLocation(program, 'uBass'),
      uMid: gl.getUniformLocation(program, 'uMid'),
      uHigh: gl.getUniformLocation(program, 'uHigh'),
      uReactivity: gl.getUniformLocation(program, 'uReactivity'),
      uAudioTex: gl.getUniformLocation(program, 'uAudioTex'),
    };
    this.worldPrograms.set(worldId, compiled);
    return compiled;
  }

  private ensureRenderTarget(existing: RenderTarget | null, width: number, height: number): RenderTarget {
    const { gl } = this;
    let target = existing;
    if (!target) {
      const fbo = gl.createFramebuffer();
      const tex = gl.createTexture();
      if (!fbo || !tex) {
        throw new Error('Failed to create WebGL framebuffer');
      }
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      target = { fbo, tex };
    }
    gl.bindTexture(gl.TEXTURE_2D, target.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return target;
  }

  resize(cssWidth: number, cssHeight: number): void {
    if (this.disposed) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const targetW = Math.max(1, Math.floor(cssWidth * dpr));
    const targetH = Math.max(1, Math.floor(cssHeight * dpr));
    const sizeChanged = this.canvas.width !== targetW || this.canvas.height !== targetH;
    if (sizeChanged) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
    if (sizeChanged || !this.targetA || !this.targetB) {
      this.targetA = this.ensureRenderTarget(this.targetA, targetW, targetH);
      this.targetB = this.ensureRenderTarget(this.targetB, targetW, targetH);
    }
    this.gl.viewport(0, 0, targetW, targetH);
  }

  private drawWorld(
    worldId: MandalaWorldId,
    targetFbo: WebGLFramebuffer | null,
    frame: VisualizerFrame,
    state: MandalaState
  ): void {
    const { gl } = this;
    const wp = this.getOrCompileWorldProgram(worldId);

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(wp.program);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.vertexBuffer);
    gl.enableVertexAttribArray(wp.aPos);
    gl.vertexAttribPointer(wp.aPos, 2, gl.FLOAT, false, 0, 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.audioTexture);

    gl.uniform1i(wp.uAudioTex, 0);
    gl.uniform2f(wp.uResolution, this.canvas.width, this.canvas.height);
    gl.uniform1f(wp.uTime, frame.timeSec);
    gl.uniform1f(wp.uDepth, state.depth);
    gl.uniform1f(wp.uSpin, state.spinPhase);
    gl.uniform1f(wp.uHue, state.huePhase);
    gl.uniform1f(wp.uMorph, state.morphPhase);
    const combinedBass = Math.min(1.6, state.smoothBass * 0.95 + state.bassPunch * 0.85);
    gl.uniform1f(wp.uBass, combinedBass);
    gl.uniform1f(wp.uMid, state.smoothMid);
    gl.uniform1f(wp.uHigh, state.smoothHigh);
    gl.uniform1f(wp.uReactivity, frame.reactivity);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  render(frame: VisualizerFrame, state: MandalaState, style: MandalaStyle): void {
    if (this.disposed) return;
    const { gl } = this;

    const bands = state.smoothBands;
    for (let i = 0; i < 32; i++) {
      const val = Math.max(0, Math.min(255, Math.round((bands[i] ?? 0) * 255)));
      const off = i * 4;
      this.audioData[off] = val;
      this.audioData[off + 1] = val;
      this.audioData[off + 2] = val;
      this.audioData[off + 3] = 255;
    }

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.audioTexture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 32, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.audioData);

    if (style !== 'auto') {
      this.drawWorld(style, null, frame, state);
      return;
    }

    const total = MANDALA_WORLD_IDS.length;
    const cycle = (state.morphPhase * 0.20) % total;
    const idxA = Math.floor(cycle) % total;
    const idxB = (idxA + 1) % total;
    const frac = cycle - Math.floor(cycle);
    const blend = smoothstep(0.74, 1.0, frac);

    if (blend <= 0.001 || !this.targetA || !this.targetB) {
      this.drawWorld(MANDALA_WORLD_IDS[idxA], null, frame, state);
      return;
    }

    this.drawWorld(MANDALA_WORLD_IDS[idxA], this.targetA.fbo, frame, state);
    this.drawWorld(MANDALA_WORLD_IDS[idxB], this.targetB.fbo, frame, state);

    // Composite smooth crossfade to screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.mixProgram.program);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.vertexBuffer);
    gl.enableVertexAttribArray(this.mixProgram.aPos);
    gl.vertexAttribPointer(this.mixProgram.aPos, 2, gl.FLOAT, false, 0, 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.targetA.tex);
    gl.uniform1i(this.mixProgram.uTexA, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.targetB.tex);
    gl.uniform1i(this.mixProgram.uTexB, 1);

    gl.uniform2f(this.mixProgram.uResolution, this.canvas.width, this.canvas.height);
    gl.uniform1f(this.mixProgram.uMix, blend);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const { gl } = this;

    for (const wp of this.worldPrograms.values()) {
      gl.deleteProgram(wp.program);
    }
    this.worldPrograms.clear();
    gl.deleteProgram(this.mixProgram.program);

    if (this.targetA) {
      gl.deleteFramebuffer(this.targetA.fbo);
      gl.deleteTexture(this.targetA.tex);
      this.targetA = null;
    }
    if (this.targetB) {
      gl.deleteFramebuffer(this.targetB.fbo);
      gl.deleteTexture(this.targetB.tex);
      this.targetB = null;
    }

    gl.deleteTexture(this.audioTexture);
    gl.deleteBuffer(this.vertexBuffer);
  }
}
