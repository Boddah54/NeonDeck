import Hls from 'hls.js';
import type { DspState, EqBand, Track } from '../types/audio';
import { DEFAULT_DSP_STATE, DEFAULT_EQ_BANDS, cloneBands } from './presets';
import { createSynthwaveImpulse } from './reverbImpulse';
import { buildTrackMediaUrl } from './waveformDecoder';

export interface MeterSnapshot {
  leftRms: number;
  rightRms: number;
  leftPeak: number;
  rightPeak: number;
  leftClip: boolean;
  rightClip: boolean;
  limiterReductionDb: number;
}

export interface AudioEngineCallbacks {
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  onTrackEnded?: () => void;
  onCrossfadeTrigger?: () => void;
  onPlayStateChange?: (isPlaying: boolean) => void;
  onError?: (message: string) => void;
}

type DeckId = 'A' | 'B';

interface Deck {
  id: DeckId;
  audio: HTMLAudioElement;
  source: MediaElementAudioSourceNode | null;
  gain: GainNode | null;
  hls: Hls | null;
  track: Track | null;
  crossfadeDispatched: boolean;
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private deckA: Deck;
  private deckB: Deck;
  private activeDeck: DeckId = 'A';

  private deckMerge: GainNode | null = null;
  private preampGain: GainNode | null = null;

  private eqDryGain: GainNode | null = null;
  private eqWetGain: GainNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private eqMerge: GainNode | null = null;

  // True Mid/Side stereo width nodes
  private widthSplitter: ChannelSplitterNode | null = null;
  private widthMidL: GainNode | null = null;
  private widthMidR: GainNode | null = null;
  private widthSideFromL: GainNode | null = null;
  private widthSideFromR: GainNode | null = null;
  private widthSideInv: GainNode | null = null;
  private widthSideAmount: GainNode | null = null;
  private widthMerger: ChannelMergerNode | null = null;

  private panner: StereoPannerNode | null = null;

  private reverbDryGain: GainNode | null = null;
  private reverbWetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private reverbOut: GainNode | null = null;

  private limiterDryGain: GainNode | null = null;
  private limiterWetGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private limiterOut: GainNode | null = null;

  private mainAnalyser: AnalyserNode | null = null;
  private vuSplitter: ChannelSplitterNode | null = null;
  private analyserL: AnalyserNode | null = null;
  private analyserR: AnalyserNode | null = null;
  private masterGain: GainNode | null = null;

  private bands: EqBand[] = cloneBands(DEFAULT_EQ_BANDS);
  private preampDb = 0;
  private eqBypass = false;
  private dsp: DspState = { ...DEFAULT_DSP_STATE };
  private callbacks: AudioEngineCallbacks = {};

  private crossfading = false;
  private crossfadeRafId: number | null = null;
  private isPlayingState = false;
  private playRequestSeq = 0;

  private freqDataBuffer = new Uint8Array(1024);
  private timeDataBuffer = new Uint8Array(2048);
  private waveLBuffer = new Float32Array(1024);
  private waveRBuffer = new Float32Array(1024);
  private freqRespMag = new Float32Array(180);
  private freqRespPhase = new Float32Array(180);

  constructor() {
    this.deckA = this.createDeck('A');
    this.deckB = this.createDeck('B');
  }

  private createDeck(id: DeckId): Deck {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.crossOrigin = 'anonymous';

    const deck: Deck = {
      id,
      audio,
      source: null,
      gain: null,
      hls: null,
      track: null,
      crossfadeDispatched: false,
    };

    audio.addEventListener('loadedmetadata', () => {
      if (this.activeDeck !== id) return;
      const dur = Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : (deck.track?.duration ?? 0);
      if (dur > 0) {
        this.callbacks.onTimeUpdate?.(audio.currentTime || 0, dur);
      }
    });

    audio.addEventListener('timeupdate', () => {
      if (this.activeDeck !== id) return;
      const cur = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
      const dur = Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : (deck.track?.duration ?? 0);

      this.callbacks.onTimeUpdate?.(cur, dur);

      const xf = this.dsp.crossfadeSeconds;
      if (
        xf > 0.25 &&
        dur > xf + 1.5 &&
        !deck.crossfadeDispatched &&
        !this.crossfading &&
        dur - cur <= xf &&
        !audio.paused
      ) {
        deck.crossfadeDispatched = true;
        this.callbacks.onCrossfadeTrigger?.();
      }
    });

    audio.addEventListener('ended', () => {
      if (this.activeDeck !== id) return;
      if (!deck.crossfadeDispatched) {
        this.callbacks.onTrackEnded?.();
      }
    });

    audio.addEventListener('play', () => {
      if (this.activeDeck === id) {
        this.isPlayingState = true;
        this.callbacks.onPlayStateChange?.(true);
      }
    });

    audio.addEventListener('pause', () => {
      if (this.activeDeck === id && !this.crossfading) {
        this.isPlayingState = false;
        this.callbacks.onPlayStateChange?.(false);
      }
    });

    audio.addEventListener('error', () => {
      const hasSrc = Boolean(audio.getAttribute('src')) || Boolean(deck.hls);
      if (this.activeDeck === id && deck.track !== null && hasSrc) {
        this.callbacks.onError?.(
          `Não foi possível reproduzir "${deck.track.title}".`
        );
      }
    });

    return deck;
  }

  public setCallbacks(cb: AudioEngineCallbacks): void {
    this.callbacks = cb;
  }

  private ensureGraph(): AudioContext {
    if (this.ctx) return this.ctx;

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx({ latencyHint: 'playback' });
    this.ctx = ctx;

    this.deckMerge = ctx.createGain();
    this.preampGain = ctx.createGain();

    // Deck A & B sources
    for (const deck of [this.deckA, this.deckB]) {
      deck.source = ctx.createMediaElementSource(deck.audio);
      deck.gain = ctx.createGain();
      deck.gain.gain.value = deck.id === this.activeDeck ? 1 : 0;
      deck.source.connect(deck.gain);
      deck.gain.connect(this.deckMerge);
    }

    this.deckMerge.connect(this.preampGain);

    // Parallel EQ Wet/Dry for click-free A/B bypass
    this.eqDryGain = ctx.createGain();
    this.eqWetGain = ctx.createGain();
    this.eqMerge = ctx.createGain();

    this.preampGain.connect(this.eqDryGain);
    this.eqDryGain.connect(this.eqMerge);

    this.eqFilters = this.bands.map((b) => {
      const filter = ctx.createBiquadFilter();
      filter.type = b.type;
      filter.frequency.value = b.frequency;
      filter.Q.value = b.q;
      filter.gain.value = b.gain;
      return filter;
    });

    this.preampGain.connect(this.eqWetGain);
    let prev: AudioNode = this.eqWetGain;
    for (const filter of this.eqFilters) {
      prev.connect(filter);
      prev = filter;
    }
    prev.connect(this.eqMerge);

    // True Mid/Side Stereo Width processor
    // M = 0.5*(L+R), S = 0.5*(L-R)*width
    // OutL = M + S, OutR = M - S
    this.widthSplitter = ctx.createChannelSplitter(2);
    this.widthMerger = ctx.createChannelMerger(2);

    this.widthMidL = ctx.createGain();
    this.widthMidR = ctx.createGain();
    this.widthMidL.gain.value = 0.5;
    this.widthMidR.gain.value = 0.5;

    this.widthSideFromL = ctx.createGain();
    this.widthSideFromR = ctx.createGain();
    this.widthSideFromL.gain.value = 0.5;
    this.widthSideFromR.gain.value = -0.5;

    this.widthSideAmount = ctx.createGain();
    this.widthSideInv = ctx.createGain();
    this.widthSideInv.gain.value = -1;

    this.eqMerge.connect(this.widthSplitter);

    // Mid bus -> both output channels
    this.widthSplitter.connect(this.widthMidL, 0);
    this.widthSplitter.connect(this.widthMidR, 1);
    this.widthMidL.connect(this.widthMerger, 0, 0);
    this.widthMidL.connect(this.widthMerger, 0, 1);
    this.widthMidR.connect(this.widthMerger, 0, 0);
    this.widthMidR.connect(this.widthMerger, 0, 1);

    // Side bus -> +Side to L, -Side to R
    this.widthSplitter.connect(this.widthSideFromL, 0);
    this.widthSplitter.connect(this.widthSideFromR, 1);
    this.widthSideFromL.connect(this.widthSideAmount);
    this.widthSideFromR.connect(this.widthSideAmount);

    this.widthSideAmount.connect(this.widthMerger, 0, 0);
    this.widthSideAmount.connect(this.widthSideInv);
    this.widthSideInv.connect(this.widthMerger, 0, 1);

    // Stereo Pan
    this.panner = ctx.createStereoPanner();
    this.widthMerger.connect(this.panner);

    // Synthwave Reverb (parallel dry/wet)
    this.reverbDryGain = ctx.createGain();
    this.reverbWetGain = ctx.createGain();
    this.convolver = ctx.createConvolver();
    this.convolver.buffer = createSynthwaveImpulse(ctx, this.dsp.reverbDecay);
    this.reverbOut = ctx.createGain();

    this.panner.connect(this.reverbDryGain);
    this.reverbDryGain.connect(this.reverbOut);

    this.panner.connect(this.reverbWetGain);
    this.reverbWetGain.connect(this.convolver);
    this.convolver.connect(this.reverbOut);

    // Limiter / Compressor (parallel dry/wet for clean toggle)
    this.limiterDryGain = ctx.createGain();
    this.limiterWetGain = ctx.createGain();
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.knee.value = 4;
    this.compressor.attack.value = 0.002;
    this.compressor.release.value = 0.14;
    this.limiterOut = ctx.createGain();

    this.reverbOut.connect(this.limiterDryGain);
    this.limiterDryGain.connect(this.limiterOut);

    this.reverbOut.connect(this.limiterWetGain);
    this.limiterWetGain.connect(this.compressor);
    this.compressor.connect(this.limiterOut);

    // Analysers (post-limiter, pre-masterGain so visualizer reacts even at low speaker volume)
    this.mainAnalyser = ctx.createAnalyser();
    this.mainAnalyser.fftSize = 2048;
    this.mainAnalyser.smoothingTimeConstant = 0.78;

    this.vuSplitter = ctx.createChannelSplitter(2);
    this.analyserL = ctx.createAnalyser();
    this.analyserR = ctx.createAnalyser();
    this.analyserL.fftSize = 1024;
    this.analyserR.fftSize = 1024;

    this.limiterOut.connect(this.mainAnalyser);
    this.limiterOut.connect(this.vuSplitter);
    this.vuSplitter.connect(this.analyserL, 0);
    this.vuSplitter.connect(this.analyserR, 1);

    // Master Gain -> Destination
    this.masterGain = ctx.createGain();
    this.limiterOut.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    // Apply all current parameters
    this.applyEqToNodes();
    this.applyDspToNodes();

    if (this.dsp.outputDeviceId && this.dsp.outputDeviceId !== 'default') {
      void this.setOutputDevice(this.dsp.outputDeviceId);
    }

    return ctx;
  }

  private getCurrentDeck(): Deck {
    return this.activeDeck === 'A' ? this.deckA : this.deckB;
  }

  private getStandbyDeck(): Deck {
    return this.activeDeck === 'A' ? this.deckB : this.deckA;
  }

  private applyDeckPlaybackRate(deck: Deck): void {
    const rate = Math.max(0.5, Math.min(2.0, this.dsp.playbackRate));
    deck.audio.playbackRate = rate;
    const el = deck.audio as HTMLAudioElement & {
      preservesPitch?: boolean;
      mozPreservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    el.preservesPitch = this.dsp.preservesPitch;
    el.webkitPreservesPitch = this.dsp.preservesPitch;
  }

  private detachDeckHls(deck: Deck): void {
    if (deck.hls) {
      try {
        deck.hls.destroy();
      } catch {
        // ignore
      }
      deck.hls = null;
    }
  }

  private async loadDeckSource(deck: Deck, track: Track): Promise<void> {
    this.detachDeckHls(deck);

    const isStream = track.source === 'youtube' || track.source === 'soundcloud';
    const sourceUrl = track.sourceUrl || track.filePath;

    if (isStream && window.neondeck?.resolveStreamInfo && Hls.isSupported()) {
      try {
        const info = await window.neondeck.resolveStreamInfo(sourceUrl);
        if (info.isHls) {
          const manifestUrl = `neondeck-media://hls-manifest?url=${encodeURIComponent(sourceUrl)}`;
          await new Promise<void>((resolve, reject) => {
            const hls = new Hls({
              enableWorker: false,
              lowLatencyMode: false,
              maxBufferLength: 30,
              maxMaxBufferLength: 60,
            });
            deck.hls = hls;

            let settled = false;
            let retried = false;

            hls.on(Hls.Events.MANIFEST_PARSED, () => {
              if (!settled) {
                settled = true;
                resolve();
              }
            });

            hls.on(Hls.Events.ERROR, (_evt, data) => {
              if (!data.fatal) return;
              if (!retried && data.type === Hls.ErrorTypes.NETWORK_ERROR) {
                retried = true;
                hls.startLoad();
                return;
              }
              if (!settled) {
                settled = true;
                reject(new Error(`HLS error: ${data.details}`));
              }
            });

            hls.loadSource(manifestUrl);
            hls.attachMedia(deck.audio);
          });
          return;
        }
      } catch (err) {
        console.warn('HLS resolve/load failed, falling back to direct stream:', err);
        this.detachDeckHls(deck);
      }
    }

    deck.audio.src = buildTrackMediaUrl(track);
  }

  public async playTrack(track: Track, useCrossfade = false): Promise<void> {
    const seq = ++this.playRequestSeq;
    const ctx = this.ensureGraph();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (seq !== this.playRequestSeq) return;

    const canCrossfade =
      useCrossfade &&
      this.dsp.crossfadeSeconds > 0.25 &&
      this.isPlayingState &&
      this.getCurrentDeck().track !== null;

    if (canCrossfade) {
      await this.crossfadeToTrack(track, seq);
      return;
    }

    this.cancelCrossfade();
    const standby = this.getStandbyDeck();
    this.detachDeckHls(standby);
    standby.audio.pause();
    standby.audio.removeAttribute('src');
    standby.track = null;
    if (standby.gain) {
      standby.gain.gain.setValueAtTime(0, ctx.currentTime);
    }

    const deck = this.getCurrentDeck();
    if (deck.gain) {
      deck.gain.gain.setValueAtTime(1, ctx.currentTime);
    }
    deck.track = track;
    deck.crossfadeDispatched = false;

    try {
      await this.loadDeckSource(deck, track);
      if (seq !== this.playRequestSeq) return;
      this.applyDeckPlaybackRate(deck);
      await deck.audio.play();
      if (seq !== this.playRequestSeq) return;
      this.isPlayingState = true;
      this.callbacks.onPlayStateChange?.(true);
    } catch (err) {
      if (seq !== this.playRequestSeq) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      console.error('playTrack error:', err);
      this.callbacks.onError?.(`Erro ao reproduzir "${track.title}".`);
    }
  }

  private cancelCrossfade(): void {
    if (this.crossfadeRafId !== null) {
      cancelAnimationFrame(this.crossfadeRafId);
      this.crossfadeRafId = null;
    }
    this.crossfading = false;
  }

  private async crossfadeToTrack(nextTrack: Track, seq = this.playRequestSeq): Promise<void> {
    const ctx = this.ensureGraph();
    this.cancelCrossfade();

    const outgoing = this.getCurrentDeck();
    const incoming = this.getStandbyDeck();
    const durationMs = Math.max(400, this.dsp.crossfadeSeconds * 1000);

    incoming.track = nextTrack;
    incoming.crossfadeDispatched = false;

    if (incoming.gain) {
      incoming.gain.gain.setValueAtTime(0, ctx.currentTime);
    }

    try {
      await this.loadDeckSource(incoming, nextTrack);
      if (seq !== this.playRequestSeq) return;
      this.applyDeckPlaybackRate(incoming);
      await incoming.audio.play();
      if (seq !== this.playRequestSeq) return;
    } catch (err) {
      if (seq !== this.playRequestSeq) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      console.error('Crossfade play error:', err);
      await this.playTrack(nextTrack, false);
      return;
    }

    this.activeDeck = incoming.id;
    this.isPlayingState = true;
    this.crossfading = true;
    this.callbacks.onPlayStateChange?.(true);

    const startTime = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      // Equal-power crossfade curve
      const inGain = Math.sin(progress * Math.PI * 0.5);
      const outGain = Math.cos(progress * Math.PI * 0.5);

      if (incoming.gain && outgoing.gain && this.ctx) {
        incoming.gain.gain.setTargetAtTime(inGain, this.ctx.currentTime, 0.015);
        outgoing.gain.gain.setTargetAtTime(outGain, this.ctx.currentTime, 0.015);
      }

      if (progress < 1) {
        this.crossfadeRafId = requestAnimationFrame(step);
      } else {
        this.crossfading = false;
        this.crossfadeRafId = null;
        this.detachDeckHls(outgoing);
        outgoing.audio.pause();
        outgoing.audio.removeAttribute('src');
        outgoing.track = null;
      }
    };

    this.crossfadeRafId = requestAnimationFrame(step);
  }

  public async togglePlayPause(): Promise<void> {
    const ctx = this.ensureGraph();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    const deck = this.getCurrentDeck();
    if (!deck.track) return;

    if (deck.audio.paused) {
      await deck.audio.play();
    } else {
      deck.audio.pause();
    }
  }

  public pause(): void {
    const deck = this.getCurrentDeck();
    deck.audio.pause();
  }

  public stop(): void {
    this.cancelCrossfade();
    for (const deck of [this.deckA, this.deckB]) {
      deck.audio.pause();
      deck.audio.currentTime = 0;
    }
    this.isPlayingState = false;
    this.callbacks.onPlayStateChange?.(false);
    this.callbacks.onTimeUpdate?.(0, this.getCurrentDeck().track?.duration ?? 0);
  }

  public seek(seconds: number): void {
    const deck = this.getCurrentDeck();
    if (!deck.track) return;
    const dur = Number.isFinite(deck.audio.duration) && deck.audio.duration > 0
      ? deck.audio.duration
      : deck.track.duration;
    const target = Math.max(0, Math.min(dur || 0, seconds));
    deck.audio.currentTime = target;
    if (dur - target > this.dsp.crossfadeSeconds + 1) {
      deck.crossfadeDispatched = false;
    }
    this.callbacks.onTimeUpdate?.(target, dur);
  }

  public setEqState(bands: EqBand[], preampDb: number, bypass: boolean): void {
    this.bands = cloneBands(bands);
    this.preampDb = preampDb;
    this.eqBypass = bypass;
    this.applyEqToNodes();
  }

  private applyEqToNodes(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (this.preampGain) {
      const targetPreamp = this.eqBypass ? 1 : dbToLinear(this.preampDb);
      this.preampGain.gain.setTargetAtTime(targetPreamp, now, 0.015);
    }

    if (this.eqDryGain && this.eqWetGain) {
      this.eqDryGain.gain.setTargetAtTime(this.eqBypass ? 1 : 0, now, 0.015);
      this.eqWetGain.gain.setTargetAtTime(this.eqBypass ? 0 : 1, now, 0.015);
    }

    for (let i = 0; i < this.eqFilters.length && i < this.bands.length; i++) {
      const filter = this.eqFilters[i];
      const band = this.bands[i];
      if (filter.type !== band.type) {
        filter.type = band.type;
      }
      filter.frequency.setTargetAtTime(
        Math.max(20, Math.min(20000, band.frequency)),
        now,
        0.015
      );
      filter.Q.setTargetAtTime(Math.max(0.25, Math.min(12, band.q)), now, 0.015);
      filter.gain.setTargetAtTime(Math.max(-15, Math.min(15, band.gain)), now, 0.015);
    }
  }

  public setDspState(next: DspState): void {
    const decayChanged = Math.abs(next.reverbDecay - this.dsp.reverbDecay) > 0.05;
    const deviceChanged = next.outputDeviceId !== this.dsp.outputDeviceId;
    this.dsp = { ...next };

    this.applyDeckPlaybackRate(this.deckA);
    this.applyDeckPlaybackRate(this.deckB);

    if (this.ctx) {
      if (decayChanged && this.convolver) {
        this.convolver.buffer = createSynthwaveImpulse(this.ctx, this.dsp.reverbDecay);
      }
      this.applyDspToNodes();
      if (deviceChanged) {
        void this.setOutputDevice(this.dsp.outputDeviceId);
      }
    }
  }

  private applyDspToNodes(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (this.widthSideAmount) {
      this.widthSideAmount.gain.setTargetAtTime(this.dsp.stereoWidth, now, 0.02);
    }
    if (this.panner) {
      this.panner.pan.setTargetAtTime(this.dsp.pan, now, 0.015);
    }
    if (this.reverbDryGain && this.reverbWetGain) {
      const wet = Math.max(0, Math.min(1, this.dsp.reverbWet));
      this.reverbDryGain.gain.setTargetAtTime(1 - wet * 0.45, now, 0.02);
      this.reverbWetGain.gain.setTargetAtTime(wet * 0.85, now, 0.02);
    }
    if (this.compressor && this.limiterDryGain && this.limiterWetGain) {
      this.compressor.threshold.setTargetAtTime(this.dsp.limiterThreshold, now, 0.02);
      this.compressor.ratio.setTargetAtTime(this.dsp.limiterRatio, now, 0.02);
      this.limiterDryGain.gain.setTargetAtTime(this.dsp.limiterEnabled ? 0 : 1, now, 0.015);
      this.limiterWetGain.gain.setTargetAtTime(this.dsp.limiterEnabled ? 1 : 0, now, 0.015);
    }
    if (this.masterGain) {
      // Slightly perceptual curve (vol^1.6) feels natural on desktop speakers/headphones
      const vol = this.dsp.muted ? 0 : Math.pow(Math.max(0, Math.min(1, this.dsp.volume)), 1.6);
      this.masterGain.gain.setTargetAtTime(vol, now, 0.015);
    }
  }

  public async setOutputDevice(deviceId: string): Promise<void> {
    if (!this.ctx) return;
    const sinkTarget = deviceId === 'default' ? '' : deviceId;
    const ctxWithSink = this.ctx as AudioContext & {
      setSinkId?: (id: string) => Promise<void>;
    };
    if (typeof ctxWithSink.setSinkId === 'function') {
      try {
        await ctxWithSink.setSinkId(sinkTarget);
      } catch (err) {
        console.warn('setSinkId failed, reverting to default device:', err);
      }
    }
  }

  /**
   * Computes exact composite EQ + Preamp magnitude response (in dB) at arbitrary frequencies.
   */
  public getCompositeFrequencyResponse(frequencies: Float32Array): Float32Array {
    const totalDb = new Float32Array(frequencies.length);
    totalDb.fill(this.preampDb);

    if (this.ctx && this.eqFilters.length === this.bands.length) {
      if (this.freqRespMag.length !== frequencies.length) {
        this.freqRespMag = new Float32Array(frequencies.length);
        this.freqRespPhase = new Float32Array(frequencies.length);
      }
      const mag = this.freqRespMag;
      const phase = this.freqRespPhase;
      for (const filter of this.eqFilters) {
        filter.getFrequencyResponse(frequencies as Float32Array<ArrayBuffer>, mag, phase);
        for (let i = 0; i < frequencies.length; i++) {
          const m = Math.max(1e-6, mag[i]);
          totalDb[i] += 20 * Math.log10(m);
        }
      }
      return totalDb;
    }

    // Analytical RBJ fallback before AudioContext is lazily initialized
    const fs = 48000;
    for (const band of this.bands) {
      const w0 = (2 * Math.PI * band.frequency) / fs;
      const cosW0 = Math.cos(w0);
      const sinW0 = Math.sin(w0);
      const A = Math.pow(10, band.gain / 40);
      const alpha = sinW0 / (2 * Math.max(0.25, band.q));

      let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
      if (band.type === 'peaking') {
        b0 = 1 + alpha * A;
        b1 = -2 * cosW0;
        b2 = 1 - alpha * A;
        a0 = 1 + alpha / A;
        a1 = -2 * cosW0;
        a2 = 1 - alpha / A;
      } else if (band.type === 'lowshelf') {
        const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;
        b0 = A * (A + 1 - (A - 1) * cosW0 + twoSqrtAAlpha);
        b1 = 2 * A * (A - 1 - (A + 1) * cosW0);
        b2 = A * (A + 1 - (A - 1) * cosW0 - twoSqrtAAlpha);
        a0 = A + 1 + (A - 1) * cosW0 + twoSqrtAAlpha;
        a1 = -2 * (A - 1 + (A + 1) * cosW0);
        a2 = A + 1 + (A - 1) * cosW0 - twoSqrtAAlpha;
      } else {
        const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;
        b0 = A * (A + 1 + (A - 1) * cosW0 + twoSqrtAAlpha);
        b1 = -2 * A * (A - 1 + (A + 1) * cosW0);
        b2 = A * (A + 1 + (A - 1) * cosW0 - twoSqrtAAlpha);
        a0 = A + 1 - (A - 1) * cosW0 + twoSqrtAAlpha;
        a1 = 2 * (A - 1 - (A + 1) * cosW0);
        a2 = A + 1 - (A - 1) * cosW0 - twoSqrtAAlpha;
      }

      for (let i = 0; i < frequencies.length; i++) {
        const w = (2 * Math.PI * frequencies[i]) / fs;
        const cosW = Math.cos(w);
        const sinW = Math.sin(w);
        const cos2W = Math.cos(2 * w);
        const sin2W = Math.sin(2 * w);

        const numR = b0 + b1 * cosW + b2 * cos2W;
        const numI = -b1 * sinW - b2 * sin2W;
        const denR = a0 + a1 * cosW + a2 * cos2W;
        const denI = -a1 * sinW - a2 * sin2W;

        const magSq = (numR * numR + numI * numI) / Math.max(1e-12, denR * denR + denI * denI);
        totalDb[i] += 10 * Math.log10(Math.max(1e-12, magSq));
      }
    }
    return totalDb;
  }

  public getFrequencyData(): Uint8Array {
    if (!this.mainAnalyser) {
      this.freqDataBuffer.fill(0);
      return this.freqDataBuffer;
    }
    if (this.freqDataBuffer.length !== this.mainAnalyser.frequencyBinCount) {
      this.freqDataBuffer = new Uint8Array(this.mainAnalyser.frequencyBinCount);
    }
    this.mainAnalyser.getByteFrequencyData(this.freqDataBuffer);
    return this.freqDataBuffer;
  }

  public getTimeDomainData(): Uint8Array {
    if (!this.mainAnalyser) {
      this.timeDataBuffer.fill(128);
      return this.timeDataBuffer;
    }
    if (this.timeDataBuffer.length !== this.mainAnalyser.fftSize) {
      this.timeDataBuffer = new Uint8Array(this.mainAnalyser.fftSize);
    }
    this.mainAnalyser.getByteTimeDomainData(this.timeDataBuffer);
    return this.timeDataBuffer;
  }

  public getStereoWaveforms(): { left: Float32Array; right: Float32Array } {
    if (!this.analyserL || !this.analyserR) {
      this.waveLBuffer.fill(0);
      this.waveRBuffer.fill(0);
      return { left: this.waveLBuffer, right: this.waveRBuffer };
    }
    this.analyserL.getFloatTimeDomainData(this.waveLBuffer);
    this.analyserR.getFloatTimeDomainData(this.waveRBuffer);
    return { left: this.waveLBuffer, right: this.waveRBuffer };
  }

  public getMeterSnapshot(): MeterSnapshot {
    if (!this.analyserL || !this.analyserR) {
      return {
        leftRms: 0,
        rightRms: 0,
        leftPeak: 0,
        rightPeak: 0,
        leftClip: false,
        rightClip: false,
        limiterReductionDb: 0,
      };
    }

    const { left, right } = this.getStereoWaveforms();
    let sumL = 0;
    let sumR = 0;
    let peakL = 0;
    let peakR = 0;

    for (let i = 0; i < left.length; i++) {
      const vl = Math.abs(left[i]);
      const vr = Math.abs(right[i]);
      sumL += vl * vl;
      sumR += vr * vr;
      if (vl > peakL) peakL = vl;
      if (vr > peakR) peakR = vr;
    }

    const rmsL = Math.sqrt(sumL / left.length);
    const rmsR = Math.sqrt(sumR / right.length);

    return {
      leftRms: Math.min(1, rmsL * 1.45),
      rightRms: Math.min(1, rmsR * 1.45),
      leftPeak: Math.min(1, peakL),
      rightPeak: Math.min(1, peakR),
      leftClip: peakL >= 0.985,
      rightClip: peakR >= 0.985,
      limiterReductionDb: this.dsp.limiterEnabled && this.compressor ? this.compressor.reduction : 0,
    };
  }

  public getSampleRate(): number {
    return this.ctx?.sampleRate ?? 48000;
  }

  public getDebugDeckAudio(): HTMLAudioElement {
    return this.getCurrentDeck().audio;
  }
}

export const audioEngine = new AudioEngine();
if (typeof window !== 'undefined') {
  (window as unknown as { __neondeckEngine?: AudioEngine }).__neondeckEngine = audioEngine;
}
