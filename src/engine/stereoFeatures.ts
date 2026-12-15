import type { BuiltInTrackId, StereoFeatureFrame } from '../types/lab';

const SQRT2_INV = 1 / Math.SQRT2;
const BARK_EDGES_HZ = [20, 120, 300, 630, 1270, 2320, 4400, 8500, 16000];

export interface StereoAnalysisBuffers {
  leftTime: Float32Array;
  rightTime: Float32Array;
  /** Linear magnitude spectra [0..1+] for left and right channels */
  leftMag: Float32Array;
  rightMag: Float32Array;
  sampleRate: number;
  fftSize: number;
}

export interface StereoFeatureState {
  prevCombinedMag: Float32Array | null;
  prevPanBalance: number;
  onsetEnv: number;
  avgFlux: number;
}

export function createStereoFeatureState(): StereoFeatureState {
  return {
    prevCombinedMag: null,
    prevPanBalance: 0,
    onsetEnv: 0,
    avgFlux: 0.08,
  };
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function clampSigned(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(-1, Math.min(1, v));
}

/**
 * Pure DSP feature extractor operating strictly on mixed stereo audio
 * (Left & Right time-domain buffers + magnitude spectra). Zero isolated stems.
 */
export function extractStereoFeatures(
  buffers: StereoAnalysisBuffers,
  state: StereoFeatureState,
  timestamp = 0,
): StereoFeatureFrame {
  const { leftTime, rightTime, leftMag, rightMag, sampleRate, fftSize } = buffers;
  const nTime = Math.min(leftTime.length, rightTime.length);
  const nBins = Math.min(leftMag.length, rightMag.length);
  const binHz = sampleRate / fftSize;

  // 1. Time-domain Mid-Side decomposition, ILD pan, and Inter-Channel Phase Coherence (Pearson r)
  let sumL2 = 0;
  let sumR2 = 0;
  let sumLR = 0;
  let sumMid2 = 0;
  let sumSide2 = 0;

  for (let i = 0; i < nTime; i++) {
    const l = leftTime[i];
    const r = rightTime[i];
    sumL2 += l * l;
    sumR2 += r * r;
    sumLR += l * r;
    const mid = (l + r) * SQRT2_INV;
    const side = (l - r) * SQRT2_INV;
    sumMid2 += mid * mid;
    sumSide2 += side * side;
  }

  const denomN = Math.max(1, nTime);
  const rmsL = Math.sqrt(sumL2 / denomN);
  const rmsR = Math.sqrt(sumR2 / denomN);
  const midRms = clamp01(Math.sqrt(sumMid2 / denomN) * 2.2);
  const sideRms = clamp01(Math.sqrt(sumSide2 / denomN) * 2.6);
  const rms = clamp01(Math.sqrt((sumL2 + sumR2) / (2 * denomN)) * 2.2);

  const corrDenom = Math.sqrt(sumL2 * sumR2);
  const phaseCoherence = corrDenom > 1e-9 ? clampSigned(sumLR / corrDenom) : 1;

  const stereoWidth =
    midRms + sideRms > 1e-6 ? clamp01(sideRms / (midRms + sideRms)) : 0;

  const panBalance =
    rmsL + rmsR > 1e-6 ? clampSigned((rmsR - rmsL) / (rmsR + rmsL)) : 0;
  const panDrift = clamp01(Math.abs(panBalance - state.prevPanBalance) * 4.5);
  state.prevPanBalance = state.prevPanBalance * 0.72 + panBalance * 0.28;

  // 2. Spectral geometry (centroid, rolloff, flatness, crest, positive flux)
  const combinedMag = new Float32Array(nBins);
  let totalMag = 0;
  let weightedFreqSum = 0;
  let logSum = 0;
  let maxMag = 0;
  let positiveFluxSum = 0;

  let subBassSum = 0;
  let subBassCount = 0;
  let presenceSum = 0;
  let presenceCount = 0;
  let airSum = 0;
  let airCount = 0;

  const barkL = new Float64Array(8);
  const barkR = new Float64Array(8);
  const barkCounts = new Uint32Array(8);
  const chroma = new Float64Array(12);
  const chromaCounts = new Uint32Array(12);

  for (let b = 1; b < nBins; b++) {
    const freq = b * binHz;
    const ml = Math.max(0, leftMag[b]);
    const mr = Math.max(0, rightMag[b]);
    const mag = 0.5 * (ml + mr);
    combinedMag[b] = mag;

    totalMag += mag;
    weightedFreqSum += mag * freq;
    logSum += Math.log(mag + 1e-7);
    if (mag > maxMag) maxMag = mag;

    if (state.prevCombinedMag && b < state.prevCombinedMag.length) {
      const diff = mag - state.prevCombinedMag[b];
      if (diff > 0) positiveFluxSum += diff;
    }

    if (freq >= 20 && freq <= 95) {
      subBassSum += mag;
      subBassCount++;
    } else if (freq >= 2000 && freq <= 6000) {
      presenceSum += mag;
      presenceCount++;
    } else if (freq >= 7500 && freq <= 16500) {
      airSum += mag;
      airCount++;
    }

    // Bark band accumulation
    for (let k = 0; k < 8; k++) {
      if (freq >= BARK_EDGES_HZ[k] && freq < BARK_EDGES_HZ[k + 1]) {
        barkL[k] += ml;
        barkR[k] += mr;
        barkCounts[k]++;
        break;
      }
    }

    // 12-bin octave-folded pitch chroma (65 Hz .. 4200 Hz musical register)
    if (freq >= 65 && freq <= 4200) {
      const midi = 69 + 12 * Math.log2(freq / 440);
      const pitchClass = ((Math.round(midi) % 12) + 12) % 12;
      chroma[pitchClass] += mag * mag;
      chromaCounts[pitchClass]++;
    }
  }

  state.prevCombinedMag = combinedMag;

  const activeBins = Math.max(1, nBins - 1);
  const meanMag = totalMag / activeBins;
  const geomMean = Math.exp(logSum / activeBins);
  const spectralFlatness = meanMag > 1e-6 ? clamp01(geomMean / meanMag) : 0;

  const centroidHz =
    totalMag > 1e-6 ? weightedFreqSum / totalMag : 440;
  // Perceptual log mapping 80Hz..10000Hz -> 0..1
  const spectralCentroid = clamp01(
    (Math.log2(Math.max(80, centroidHz)) - Math.log2(80)) /
      (Math.log2(10000) - Math.log2(80)),
  );

  // 85% spectral rolloff
  let cumulative = 0;
  const rolloffTarget = totalMag * 0.85;
  let rolloffHz = centroidHz;
  for (let b = 1; b < nBins; b++) {
    cumulative += combinedMag[b];
    if (cumulative >= rolloffTarget) {
      rolloffHz = b * binHz;
      break;
    }
  }
  const spectralRolloff = clamp01(
    (Math.log2(Math.max(120, rolloffHz)) - Math.log2(120)) /
      (Math.log2(15000) - Math.log2(120)),
  );

  const spectralCrest =
    meanMag > 1e-6 ? clamp01((maxMag / meanMag - 1) / 14) : 0;

  const normalizedFlux =
    totalMag > 1e-5
      ? clamp01((positiveFluxSum / (totalMag + 0.25)) * 2.4)
      : 0;

  // Adaptive onset pulse tracker
  state.avgFlux = state.avgFlux * 0.88 + normalizedFlux * 0.12;
  const fluxExcess = Math.max(0, normalizedFlux - state.avgFlux * 1.15);
  state.onsetEnv = Math.max(state.onsetEnv * 0.84, clamp01(fluxExcess * 3.8));

  const subBass =
    subBassCount > 0 ? clamp01((subBassSum / subBassCount) * 2.1) : 0;
  const presence =
    presenceCount > 0 ? clamp01((presenceSum / presenceCount) * 2.8) : 0;
  const airShimmer =
    airCount > 0 ? clamp01((airSum / airCount) * 3.4) : 0;

  const barkBands: number[] = [];
  const barkPans: number[] = [];
  for (let k = 0; k < 8; k++) {
    const c = Math.max(1, barkCounts[k]);
    const el = barkL[k] / c;
    const er = barkR[k] / c;
    const boost = 1.8 + k * 0.32; // slight high-frequency perceptual lift
    barkBands.push(clamp01(0.5 * (el + er) * boost));
    barkPans.push(el + er > 1e-6 ? clampSigned((er - el) / (er + el)) : 0);
  }

  // Normalize chroma and compute harmonic tension (dissonance roughness from minor 2nds & tritones)
  let chromaMax = 1e-6;
  const chromaOut: number[] = [];
  for (let p = 0; p < 12; p++) {
    const val = chromaCounts[p] > 0 ? Math.sqrt(chroma[p] / chromaCounts[p]) : 0;
    chromaOut.push(val);
    if (val > chromaMax) chromaMax = val;
  }
  for (let p = 0; p < 12; p++) {
    chromaOut[p] = clamp01(chromaOut[p] / chromaMax);
  }

  let dissonanceSum = 0;
  let consonanceSum = 0;
  for (let p = 0; p < 12; p++) {
    const a = chromaOut[p];
    const minorSecond = chromaOut[(p + 1) % 12];
    const tritone = chromaOut[(p + 6) % 12];
    const fifth = chromaOut[(p + 7) % 12];
    const majorThird = chromaOut[(p + 4) % 12];
    dissonanceSum += a * (minorSecond * 1.15 + tritone * 0.85);
    consonanceSum += a * (fifth * 1.0 + majorThird * 0.7);
  }
  const chromaTension =
    dissonanceSum + consonanceSum > 1e-5
      ? clamp01((dissonanceSum / (dissonanceSum + consonanceSum)) * 1.35)
      : 0;

  // Compact 64-sample Lissajous trace
  const traceLen = 64;
  const stride = Math.max(1, Math.floor(nTime / traceLen));
  const leftSamples: number[] = [];
  const rightSamples: number[] = [];
  for (let i = 0; i < traceLen; i++) {
    const idx = Math.min(nTime - 1, i * stride);
    leftSamples.push(leftTime[idx]);
    rightSamples.push(rightTime[idx]);
  }

  return {
    timestamp,
    rms,
    midRms,
    sideRms,
    stereoWidth,
    phaseCoherence,
    panBalance,
    panDrift,
    spectralCentroid,
    centroidHz,
    spectralRolloff,
    spectralFlatness,
    spectralCrest,
    spectralFlux: normalizedFlux,
    subBass,
    presence,
    airShimmer,
    onsetPulse: state.onsetEnv,
    barkBands,
    barkPans,
    chroma: chromaOut,
    chromaTension,
    leftSamples,
    rightSamples,
  };
}

/**
 * Deterministic mixed-stereo signal generator for our 4 built-in musical tracks.
 * Produces real L/R waveforms and magnitude spectra so visualizers and automated
 * experiments work identically whether Web Audio hardware is playing or offline.
 */
export function synthesizeDeterministicStereoBuffers(
  trackId: BuiltInTrackId,
  timeSec: number,
  sampleRate = 44100,
  fftSize = 512,
): StereoAnalysisBuffers {
  const nTime = 256;
  const nBins = fftSize / 2;
  const leftTime = new Float32Array(nTime);
  const rightTime = new Float32Array(nTime);
  const leftMag = new Float32Array(nBins);
  const rightMag = new Float32Array(nBins);
  const binHz = sampleRate / fftSize;

  const bpmMap: Record<BuiltInTrackId, number> = {
    'aether-pulse': 122,
    'polyrhythmic-glass': 104,
    'subterranean-drift': 86,
    'kinetic-break': 138,
  };
  const bpm = bpmMap[trackId];
  const beatDur = 60 / bpm;
  const beatPos = timeSec / beatDur;
  const beatPhase = beatPos - Math.floor(beatPos);
  const barPhase = (beatPos / 4) - Math.floor(beatPos / 4);
  const step16 = Math.floor(beatPos * 4) % 16;

  // Deterministic pseudo-random noise helper
  const hash = (x: number) => {
    const s = Math.sin(x * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  };

  // Musical parameters per track
  const kickEnv =
    trackId === 'subterranean-drift'
      ? Math.exp(-((beatPos % 2) * 5.2))
      : Math.exp(-beatPhase * (trackId === 'kinetic-break' ? 11 : 7.5));

  const hatTrigger =
    trackId === 'kinetic-break'
      ? step16 % 2 === 1 || step16 % 3 === 0
      : step16 % 2 === 1;
  const subStepPhase = (beatPos * 4) - Math.floor(beatPos * 4);
  const hatEnv = hatTrigger ? Math.exp(-subStepPhase * 12) : 0.08;

  // Chord progression pitch classes
  const chordRoots =
    trackId === 'polyrhythmic-glass'
      ? [220, 261.63, 293.66, 329.63]
      : trackId === 'kinetic-break'
        ? [146.83, 155.56, 174.61, 138.59]
        : [130.81, 164.81, 196.0, 146.83];
  const rootFreq = chordRoots[Math.floor(beatPos / 4) % chordRoots.length];

  const stereoSpread =
    trackId === 'subterranean-drift'
      ? 1.15
      : trackId === 'polyrhythmic-glass'
        ? 0.92
        : trackId === 'aether-pulse'
          ? 0.78
          : 0.62;

  const panSwing = Math.sin(timeSec * (trackId === 'polyrhythmic-glass' ? 2.6 : 1.15));
  const noiseLevel =
    trackId === 'kinetic-break'
      ? 0.34 * (0.4 + hatEnv)
      : trackId === 'subterranean-drift'
        ? 0.16
        : 0.11 * hatEnv;

  // Synthesize L & R time-domain waveforms
  const subFreq = trackId === 'subterranean-drift' ? 46 : 55;
  for (let i = 0; i < nTime; i++) {
    const t = timeSec + i / sampleRate;
    // Mono sub-bass
    const sub = Math.sin(2 * Math.PI * subFreq * t) * (0.28 + 0.36 * kickEnv);

    // Stereo detuned harmonic chord
    const padL =
      Math.sin(2 * Math.PI * rootFreq * t) * 0.16 +
      Math.sin(2 * Math.PI * (rootFreq * 1.498) * t + stereoSpread * 0.9) * 0.13 +
      Math.sin(2 * Math.PI * (rootFreq * 2.01) * t + 1.3 * stereoSpread) * 0.09;
    const padR =
      Math.sin(2 * Math.PI * (rootFreq * 1.004) * t + 0.65 * stereoSpread) * 0.16 +
      Math.sin(2 * Math.PI * (rootFreq * 1.503) * t - stereoSpread * 1.1) * 0.13 +
      Math.sin(2 * Math.PI * (rootFreq * 1.99) * t - 0.8 * stereoSpread) * 0.09;

    // Panned melodic/bell pluck
    const pluckEnv = Math.exp(-((beatPos * 2) % 1) * 6.5);
    const pluckFreq = rootFreq * (step16 % 3 === 0 ? 3.0 : 2.5);
    const pluck = Math.sin(2 * Math.PI * pluckFreq * t) * 0.18 * pluckEnv;
    const pL = Math.max(0.15, 0.5 - panSwing * 0.42);
    const pR = Math.max(0.15, 0.5 + panSwing * 0.42);

    // Stereo decorrelated percussive air/noise
    const nL = (hash(t * 1900 + i * 0.31) * 2 - 1) * noiseLevel;
    const nR = (hash(t * 1900 + i * 0.77 + 19.3) * 2 - 1) * noiseLevel;

    leftTime[i] = Math.max(-1, Math.min(1, sub + padL + pluck * pL + nL));
    rightTime[i] = Math.max(-1, Math.min(1, sub + padR + pluck * pR + nR));
  }

  // Synthesize corresponding stereo magnitude spectra
  const harmonics =
    trackId === 'polyrhythmic-glass'
      ? [1, 1.25, 1.5, 2, 2.5, 3, 4.02, 5.5]
      : trackId === 'kinetic-break'
        ? [1, 1.06, 1.41, 2, 2.12, 3, 4.5, 6.2]
        : [1, 1.5, 2, 2.5, 3, 4, 6];

  for (let b = 1; b < nBins; b++) {
    const freq = b * binHz;
    // Broadband air / percussive noise floor
    const baseNoise =
      noiseLevel *
      (freq > 1800 ? 0.55 : 0.18) *
      (0.65 + 0.7 * hash(b * 3.1 + Math.floor(timeSec * 24)));

    // Sub-bass spectral peak
    const subPeak =
      Math.exp(-Math.pow((freq - subFreq) / 36, 2)) * (0.45 + 0.55 * kickEnv);

    // Harmonic partials
    let harmL = 0;
    let harmR = 0;
    for (let h = 0; h < harmonics.length; h++) {
      const target = rootFreq * harmonics[h];
      const bw = Math.max(24, target * 0.045);
      const dist = (freq - target) / bw;
      if (Math.abs(dist) < 3.2) {
        const amp = (0.34 / (1 + h * 0.38)) * (0.75 + 0.25 * Math.sin(barPhase * Math.PI * 2 + h));
        const g = Math.exp(-dist * dist) * amp;
        const sideBias = Math.sin(h * 1.7 + timeSec * 1.3) * 0.42 * stereoSpread;
        harmL += g * (1 - sideBias);
        harmR += g * (1 + sideBias);
      }
    }

    // High-frequency transient sheen
    const airPeak =
      freq > 5500
        ? (0.14 + 0.28 * hatEnv) *
          Math.exp(-Math.pow((freq - 9500) / 4800, 2)) *
          (0.8 + 0.4 * Math.sin(b * 0.4 + timeSec * 8))
        : 0;

    const airPan = panSwing * 0.35;
    leftMag[b] = Math.max(0, subPeak + harmL + baseNoise + airPeak * (1 - airPan));
    rightMag[b] = Math.max(0, subPeak + harmR + baseNoise * (0.9 + 0.2 * hash(b + timeSec)) + airPeak * (1 + airPan));
  }

  return {
    leftTime,
    rightTime,
    leftMag,
    rightMag,
    sampleRate,
    fftSize,
  };
}
