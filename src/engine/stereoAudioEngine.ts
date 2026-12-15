import {
  createStereoFeatureState,
  extractStereoFeatures,
  synthesizeDeterministicStereoBuffers,
} from './stereoFeatures';
import type { BuiltInTrackId, StereoFeatureFrame } from '../types/lab';

export type AudioSourceKind = 'synth' | 'file' | 'mic';

export class StereoAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private splitter: ChannelSplitterNode | null = null;
  private analyserL: AnalyserNode | null = null;
  private analyserR: AnalyserNode | null = null;

  private timeBufL = new Float32Array(512);
  private timeBufR = new Float32Array(512);
  private freqDbL = new Float32Array(256);
  private freqDbR = new Float32Array(256);
  private magL = new Float32Array(256);
  private magR = new Float32Array(256);

  private featureState = createStereoFeatureState();
  private sourceKind: AudioSourceKind = 'synth';
  private trackId: BuiltInTrackId = 'aether-pulse';
  private isPlaying = false;
  private volume = 0.65;

  // Synth scheduler state
  private schedulerTimer: number | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;

  // Uploaded file state
  private decodedFileBuffer: AudioBuffer | null = null;
  private fileSourceNode: AudioBufferSourceNode | null = null;
  private fileName: string | null = null;

  // Live microphone state
  private micStream: MediaStream | null = null;
  private micNode: MediaStreamAudioSourceNode | null = null;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;

      this.splitter = this.ctx.createChannelSplitter(2);
      this.analyserL = this.ctx.createAnalyser();
      this.analyserR = this.ctx.createAnalyser();
      this.analyserL.fftSize = 512;
      this.analyserR.fftSize = 512;
      this.analyserL.smoothingTimeConstant = 0.72;
      this.analyserR.smoothingTimeConstant = 0.72;

      // Master mixed stereo bus splits ONLY into L/R analysers (zero isolated stems)
      this.masterGain.connect(this.splitter);
      this.splitter.connect(this.analyserL, 0);
      this.splitter.connect(this.analyserR, 1);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public getTrackId(): BuiltInTrackId {
    return this.trackId;
  }

  public getSourceKind(): AudioSourceKind {
    return this.sourceKind;
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public getFileName(): string | null {
    return this.fileName;
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    }
  }

  public setTrack(trackId: BuiltInTrackId): void {
    this.trackId = trackId;
    this.sourceKind = 'synth';
    if (this.isPlaying) {
      this.stopActiveSources();
      this.startSynthLoop();
    }
  }

  public async play(): Promise<void> {
    this.ensureContext();
    this.stopActiveSources();
    this.isPlaying = true;
    if (this.sourceKind === 'file' && this.decodedFileBuffer) {
      this.startFileLoop();
    } else if (this.sourceKind === 'mic') {
      await this.startMic();
    } else {
      this.sourceKind = 'synth';
      this.startSynthLoop();
    }
  }

  public pause(): void {
    this.isPlaying = false;
    this.stopActiveSources();
  }

  public async loadAudioFile(file: File): Promise<string> {
    const ctx = this.ensureContext();
    const arrayBuffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    this.decodedFileBuffer = decoded;
    this.fileName = file.name;
    this.sourceKind = 'file';
    this.stopActiveSources();
    this.isPlaying = true;
    this.startFileLoop();
    return file.name;
  }

  public async enableMicrophone(): Promise<void> {
    this.ensureContext();
    this.stopActiveSources();
    this.sourceKind = 'mic';
    this.isPlaying = true;
    await this.startMic();
  }

  public dispose(): void {
    this.pause();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }

  private stopActiveSources(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.fileSourceNode) {
      try {
        this.fileSourceNode.stop();
        this.fileSourceNode.disconnect();
      } catch {
        // Ignore already stopped source
      }
      this.fileSourceNode = null;
    }
    if (this.micNode) {
      this.micNode.disconnect();
      this.micNode = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
  }

  private startFileLoop(): void {
    if (!this.ctx || !this.masterGain || !this.decodedFileBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.decodedFileBuffer;
    src.loop = true;
    src.connect(this.masterGain);
    src.start(0);
    this.fileSourceNode = src;
  }

  private async startMic(): Promise<void> {
    if (!this.ctx || !this.masterGain) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 2,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    this.micStream = stream;
    const node = this.ctx.createMediaStreamSource(stream);
    // Route mic to analysers only (avoid speaker feedback loop)
    if (this.splitter) {
      node.connect(this.splitter);
    }
    this.micNode = node;
  }

  private startSynthLoop(): void {
    if (!this.ctx || !this.masterGain) return;
    this.nextStepTime = this.ctx.currentTime + 0.04;
    this.stepIndex = 0;

    const scheduleStep = () => {
      if (!this.ctx || !this.masterGain || !this.isPlaying) return;
      const bpmMap: Record<BuiltInTrackId, number> = {
        'aether-pulse': 122,
        'polyrhythmic-glass': 104,
        'subterranean-drift': 86,
        'kinetic-break': 138,
      };
      const stepDur = 60 / bpmMap[this.trackId] / 4; // 16th-note step

      while (this.nextStepTime < this.ctx.currentTime + 0.14) {
        this.triggerMusicalStep(this.ctx, this.masterGain, this.nextStepTime, this.stepIndex, stepDur);
        this.nextStepTime += stepDur;
        this.stepIndex = (this.stepIndex + 1) % 64;
      }
    };

    scheduleStep();
    this.schedulerTimer = window.setInterval(scheduleStep, 45);
  }

  private triggerMusicalStep(
    ctx: AudioContext,
    dest: AudioNode,
    time: number,
    step: number,
    stepDur: number,
  ): void {
    const bar = Math.floor(step / 16) % 4;
    const s16 = step % 16;

    // 1. Sub-bass kick (center mono)
    const kickHit =
      this.trackId === 'subterranean-drift'
        ? s16 === 0 || s16 === 10
        : this.trackId === 'kinetic-break'
          ? s16 === 0 || s16 === 6 || s16 === 10 || s16 === 14
          : s16 % 4 === 0;

    if (kickHit) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const startFreq = this.trackId === 'subterranean-drift' ? 88 : 128;
      const endFreq = this.trackId === 'subterranean-drift' ? 42 : 48;
      osc.frequency.setValueAtTime(startFreq, time);
      osc.frequency.exponentialRampToValueAtTime(endFreq, time + 0.11);
      gain.gain.setValueAtTime(0.36, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + Math.min(0.42, stepDur * 3.2));
      osc.connect(gain);
      gain.connect(dest);
      osc.start(time);
      osc.stop(time + 0.44);
    }

    // 2. Stereo wide harmonic pad/chord on bar boundaries
    if (s16 === 0 || (this.trackId === 'aether-pulse' && s16 === 8)) {
      const roots =
        this.trackId === 'polyrhythmic-glass'
          ? [220, 261.63, 293.66, 329.63]
          : this.trackId === 'kinetic-break'
            ? [146.83, 155.56, 174.61, 138.59]
            : [130.81, 164.81, 196.0, 146.83];
      const root = roots[bar];
      const ratios =
        this.trackId === 'polyrhythmic-glass'
          ? [1, 1.25, 1.5, 1.875]
          : [1, 1.5, 2.0, 2.5];

      ratios.forEach((ratio, idx) => {
        const osc = ctx.createOscillator();
        const pan = ctx.createStereoPanner();
        const gain = ctx.createGain();
        osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(root * ratio * (1 + (idx - 1.5) * 0.0025), time);
        const spread = this.trackId === 'subterranean-drift' ? 0.85 : 0.65;
        pan.pan.setValueAtTime(idx % 2 === 0 ? -spread : spread, time);
        const dur = stepDur * 7.5;
        gain.gain.setValueAtTime(0.001, time);
        gain.gain.linearRampToValueAtTime(0.085, time + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
        osc.connect(pan);
        pan.connect(gain);
        gain.connect(dest);
        osc.start(time);
        osc.stop(time + dur + 0.04);
      });
    }

    // 3. Stereo call-and-response harmonic pluck
    const pluckHit =
      this.trackId === 'polyrhythmic-glass'
        ? s16 % 3 === 0 || s16 === 7 || s16 === 14
        : s16 === 2 || s16 === 7 || s16 === 11 || s16 === 15;
    if (pluckHit) {
      const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 659.25];
      const freq = scale[(step * 3 + bar * 2) % scale.length];
      const osc = ctx.createOscillator();
      const pan = ctx.createStereoPanner();
      const gain = ctx.createGain();
      osc.type = this.trackId === 'kinetic-break' ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(freq, time);
      pan.pan.setValueAtTime(Math.sin(step * 0.7) * 0.82, time);
      gain.gain.setValueAtTime(0.11, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + stepDur * 2.1);
      osc.connect(pan);
      pan.connect(gain);
      gain.connect(dest);
      osc.start(time);
      osc.stop(time + stepDur * 2.2);
    }

    // 4. Stereo percussive noise transient (hi-hat / air burst)
    const hatHit =
      this.trackId === 'kinetic-break'
        ? s16 % 2 === 1 || s16 === 4 || s16 === 12
        : s16 % 2 === 1;
    if (hatHit) {
      const bufLen = Math.floor(ctx.sampleRate * 0.06);
      const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.28));
      }
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(this.trackId === 'kinetic-break' ? 3200 : 6200, time);
      const pan = ctx.createStereoPanner();
      pan.pan.setValueAtTime(s16 % 4 === 1 ? -0.58 : 0.58, time);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(this.trackId === 'kinetic-break' ? 0.16 : 0.08, time);
      src.connect(filter);
      filter.connect(pan);
      pan.connect(gain);
      gain.connect(dest);
      src.start(time);
    }
  }

  /**
   * Samples the current mixed-stereo feature frame. Uses real Web Audio L/R
   * AnalyserNodes when playing live audio; falls back seamlessly to deterministic
   * stereo signal synthesis when paused or in silent preview mode.
   */
  public sampleFeatures(elapsedSec: number): StereoFeatureFrame {
    if (this.isPlaying && this.ctx && this.analyserL && this.analyserR) {
      this.analyserL.getFloatTimeDomainData(this.timeBufL);
      this.analyserR.getFloatTimeDomainData(this.timeBufR);
      this.analyserL.getFloatFrequencyData(this.freqDbL);
      this.analyserR.getFloatFrequencyData(this.freqDbR);

      // Convert dB FFT bins (-100..0 dB) into linear perceptual magnitudes (0..1)
      let hasSignal = false;
      for (let i = 0; i < this.magL.length; i++) {
        const ml = Math.max(0, (this.freqDbL[i] + 95) / 85);
        const mr = Math.max(0, (this.freqDbR[i] + 95) / 85);
        this.magL[i] = ml * ml;
        this.magR[i] = mr * mr;
        if (ml > 0.04 || mr > 0.04) hasSignal = true;
      }

      if (hasSignal) {
        return extractStereoFeatures(
          {
            leftTime: this.timeBufL,
            rightTime: this.timeBufR,
            leftMag: this.magL,
            rightMag: this.magR,
            sampleRate: this.ctx.sampleRate,
            fftSize: this.analyserL.fftSize,
          },
          this.featureState,
          elapsedSec,
        );
      }
    }

    const synthBuffers = synthesizeDeterministicStereoBuffers(
      this.trackId,
      elapsedSec,
    );
    return extractStereoFeatures(synthBuffers, this.featureState, elapsedSec);
  }
}
