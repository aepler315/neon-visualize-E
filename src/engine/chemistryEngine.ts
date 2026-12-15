import {
  METHOD_BY_ID,
  TRACK_BY_ID,
  VISUALIZATION_METHODS,
} from './methods';
import type {
  BuiltInTrackId,
  CanvasTelemetry,
  ChemistryEvaluation,
  ChemistryVerdict,
  FeatureChannelKey,
  LayerConfig,
  SpatialZone,
  VisualizationMethodId,
} from '../types/lab';

const FEATURE_KEYS: FeatureChannelKey[] = [
  'stereoWidth',
  'phaseCoherence',
  'panDrift',
  'spectralFlux',
  'subBass',
  'spectralCentroid',
  'spectralFlatness',
  'chromaTension',
  'barkProfile',
  'airShimmer',
];

export interface AudioEvaluationContext {
  stereoWidth: number;
  phaseCoherence: number;
  spectralFlux: number;
  spectralFlatness: number;
  chromaTension: number;
  subBass: number;
  rms: number;
}

const ZONE_MASKS: Record<SpatialZone, [number, number, number, number]> = {
  full: [1.0, 1.0, 1.0, 1.0],
  center: [1.15, 0.55, 0.12, 0.12],
  perimeter: [0.1, 0.52, 1.18, 0.28],
  horizon: [0.08, 0.22, 0.25, 1.25],
};

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA * normB);
  return denom > 1e-9 ? dot / denom : 0;
}

function effectiveSpatialFootprint(layer: LayerConfig): [number, number, number, number] {
  const spec = METHOD_BY_ID[layer.methodId];
  const mask = ZONE_MASKS[layer.zone];
  const weight = layer.opacity * (0.65 + 0.35 * spec.opticalDensity);
  return [
    spec.baseSpatialFootprint[0] * mask[0] * weight,
    spec.baseSpatialFootprint[1] * mask[1] * weight,
    spec.baseSpatialFootprint[2] * mask[2] * weight,
    spec.baseSpatialFootprint[3] * mask[3] * weight,
  ];
}

function hueDistanceDeg(h1: number, h2: number): number {
  const d = Math.abs(h1 - h2) % 360;
  return d > 180 ? 360 - d : d;
}

/**
 * Evaluates a visualization layer suite for Suite Chemistry vs Visual Mud.
 * Combines mixed-stereo feature orthogonality, spatial footprint collision,
 * chromatic/luminance clarity, temporal rhythm hierarchy, and optional live
 * pixel telemetry from the composited canvas.
 */
export function evaluateSuiteChemistry(
  layers: LayerConfig[],
  audio: AudioEvaluationContext,
  telemetry?: CanvasTelemetry,
): ChemistryEvaluation {
  const active = layers.filter((l) => l.enabled);
  const count = active.length;

  if (count === 0) {
    return {
      qualityScore: 0,
      visualMudIndex: 0,
      verdict: 'crowded',
      verdictLabel: 'No Active Layers',
      verdictGlyph: '○',
      breakdown: {
        featureOrthogonality: 0,
        spatialSeparation: 0,
        chromaticClarity: 0,
        rhythmicCoherence: 0,
        audioVisualFidelity: 0,
      },
      findings: ['Enable one or more mixed-stereo visualization methods to measure chemistry.'],
      activeCount: 0,
    };
  }

  const specs = active.map((l) => METHOD_BY_ID[l.methodId]);
  const footprints = active.map((l) => effectiveSpatialFootprint(l));
  const findings: string[] = [];

  // 1. Feature Orthogonality (0..100)
  let featureOrthogonality = 76; // Solo reference baseline
  let maxFeatureSim = 0;
  let mostRedundantPair: [string, string] | null = null;
  let minFeatureSim = 1;
  let cleanestFeaturePair: [string, string] | null = null;

  if (count >= 2) {
    let simSum = 0;
    let pairs = 0;
    for (let i = 0; i < count; i++) {
      const vecA = FEATURE_KEYS.map((k) => specs[i].featureVector[k]);
      for (let j = i + 1; j < count; j++) {
        const vecB = FEATURE_KEYS.map((k) => specs[j].featureVector[k]);
        const sim = cosineSimilarity(vecA, vecB);
        simSum += sim;
        pairs++;
        if (sim > maxFeatureSim) {
          maxFeatureSim = sim;
          mostRedundantPair = [specs[i].shortName, specs[j].shortName];
        }
        if (sim < minFeatureSim) {
          minFeatureSim = sim;
          cleanestFeaturePair = [specs[i].shortName, specs[j].shortName];
        }
      }
    }
    const avgSim = simSum / Math.max(1, pairs);
    // Ideal average cosine similarity around 0.25..0.42 -> high orthogonality
    const rawOrtho = (1 - Math.max(0, avgSim - 0.16) * 1.18) * 100;
    // Slight synergy reward for 2-3 orthogonal layers
    const multiBonus = count === 2 ? 6 : count === 3 ? 4 : -4;
    featureOrthogonality = clamp(rawOrtho + multiBonus, 12, 98);
  }

  // 2. Spatial & Compositional Separation (0..100)
  let spatialSeparation = 88;
  let maxSpatialOverlap = 0;
  let worstOverlapPair: [string, string] | null = null;

  if (count >= 2) {
    let overlapAccum = 0;
    let pairs = 0;
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        const fpA = footprints[i];
        const fpB = footprints[j];
        let shared = 0;
        let union = 0;
        for (let z = 0; z < 4; z++) {
          shared += Math.min(fpA[z], fpB[z]);
          union += Math.max(fpA[z], fpB[z]);
        }
        const iou = union > 1e-6 ? shared / union : 0;
        const densityBoost =
          0.55 + 0.55 * (specs[i].opticalDensity + specs[j].opticalDensity);
        const blendPenalty =
          active[i].blendMode === 'lighter' && active[j].blendMode === 'lighter'
            ? 1.25
            : 1.0;
        const pairOverlap = clamp(iou * densityBoost * blendPenalty, 0, 1.35);
        overlapAccum += pairOverlap;
        pairs++;
        if (pairOverlap > maxSpatialOverlap) {
          maxSpatialOverlap = pairOverlap;
          worstOverlapPair = [specs[i].shortName, specs[j].shortName];
        }
      }
    }
    const avgOverlap = overlapAccum / Math.max(1, pairs);
    const crowdPenalty = Math.max(0, count - 2) * 8.5;
    spatialSeparation = clamp(100 - avgOverlap * 68 - crowdPenalty, 8, 98);
  } else {
    // Solo layer: penalize only if extremely dense at full sensitivity
    const soloLoad = active[0].opacity * specs[0].opticalDensity * active[0].sensitivity;
    spatialSeparation = clamp(92 - Math.max(0, soloLoad - 0.75) * 28, 55, 95);
  }

  if (telemetry?.isLiveSampled) {
    const liveSpatial = clamp(
      100 - telemetry.layerCollisionRatio * 75 - Math.max(0, telemetry.occupancy - 0.52) * 85,
      10,
      98,
    );
    spatialSeparation = spatialSeparation * 0.68 + liveSpatial * 0.32;
  }

  // 3. Chromatic & Luminance Clarity (Anti-Mud) (0..100)
  let totalOpticalLoad = 0;
  let additiveLoad = 0;
  let highDensityCount = 0;
  for (let i = 0; i < count; i++) {
    const l = active[i];
    const s = specs[i];
    const blendFactor =
      l.blendMode === 'lighter' ? 1.52 : l.blendMode === 'screen' ? 1.08 : 0.92;
    const sensFactor = 0.72 + 0.35 * l.sensitivity;
    const load = l.opacity * (0.42 + 0.58 * s.opticalDensity) * blendFactor * sensFactor;
    totalOpticalLoad += load;
    if (l.blendMode === 'lighter') additiveLoad += load;
    if (s.opticalDensity >= 0.62 && l.opacity >= 0.65) highDensityCount++;
  }

  // Hue clash / muddy cancellation when overlapping in the same zone
  let chromaticConflict = 0;
  for (let i = 0; i < count; i++) {
    for (let j = i + 1; j < count; j++) {
      const sameZone =
        active[i].zone === active[j].zone ||
        active[i].zone === 'full' ||
        active[j].zone === 'full';
      if (!sameZone) continue;
      const dist = hueDistanceDeg(specs[i].hueAnchor, specs[j].hueAnchor);
      // Complementary (150-180 deg) overlapping with additive/screen washes to gray/white mud
      const compWash = dist >= 140 ? 0.24 : dist <= 24 ? 0.14 : 0.04;
      chromaticConflict +=
        compWash *
        active[i].opacity *
        active[j].opacity *
        (specs[i].opticalDensity + specs[j].opticalDensity);
    }
  }

  // Noisy / high-flux tracks amplify mud on overcrowded stacks
  const audioStress =
    (audio.spectralFlatness * 0.55 + audio.spectralFlux * 0.45) *
    Math.max(0, totalOpticalLoad - 1.15) *
    16;

  let chromaticClarity = clamp(
    98 -
      Math.max(0, totalOpticalLoad - 0.95) * 34 -
      Math.max(0, additiveLoad - 0.7) * 28 -
      chromaticConflict * 48 -
      Math.max(0, highDensityCount - 1) * 14 -
      audioStress,
    6,
    98,
  );

  if (telemetry?.isLiveSampled) {
    const liveClarity = clamp(
      100 - telemetry.clippingRatio * 180 - telemetry.chromaticMudRatio * 95,
      8,
      98,
    );
    chromaticClarity = chromaticClarity * 0.62 + liveClarity * 0.38;
  }

  // 4. Temporal Rhythm & Motion Coherence (0..100)
  let rhythmicCoherence = 80;
  if (count >= 2) {
    const velocities = specs.map((s, idx) =>
      clamp(s.temporalVelocity * (0.75 + 0.25 * active[idx].sensitivity), 0, 1.2),
    );
    const minV = Math.min(...velocities);
    const maxV = Math.max(...velocities);
    const spread = maxV - minV; // Counterpoint spread (anchor + accent)
    const fastCount = velocities.filter((v) => v >= 0.72).length;
    const meanV = velocities.reduce((a, b) => a + b, 0) / velocities.length;

    // Reward complementary velocity spread (0.25..0.65), penalize all-fast strobe chaos
    const spreadScore = spread >= 0.24 && spread <= 0.68 ? 16 : spread * 28;
    const chaosPenalty =
      Math.max(0, fastCount - 1) * 18 + Math.max(0, meanV - 0.68) * 34;
    rhythmicCoherence = clamp(76 + spreadScore - chaosPenalty, 14, 96);
  }

  // 5. Audio-Visual Fidelity (0..100)
  const audioProfileVec: Record<FeatureChannelKey, number> = {
    stereoWidth: clamp(audio.stereoWidth * 1.15, 0.15, 1),
    phaseCoherence: clamp(0.35 + (1 - Math.abs(audio.phaseCoherence)) * 0.65, 0.25, 1),
    panDrift: clamp(0.25 + audio.stereoWidth * 0.75, 0.2, 1),
    spectralFlux: clamp(audio.spectralFlux * 1.2, 0.15, 1),
    subBass: clamp(audio.subBass * 1.15, 0.2, 1),
    spectralCentroid: 0.65,
    spectralFlatness: clamp(audio.spectralFlatness * 1.25, 0.15, 1),
    chromaTension: clamp(0.3 + audio.chromaTension * 0.85, 0.2, 1),
    barkProfile: clamp(0.45 + audio.rms * 0.55, 0.35, 1),
    airShimmer: clamp(0.25 + audio.spectralFlatness * 0.55 + audio.spectralFlux * 0.3, 0.2, 1),
  };

  let alignmentSum = 0;
  let overGainPenalty = 0;
  for (let i = 0; i < count; i++) {
    const l = active[i];
    const s = specs[i];
    let layerMatch = 0;
    let weightSum = 0;
    for (const key of FEATURE_KEYS) {
      const w = s.featureVector[key];
      layerMatch += w * audioProfileVec[key];
      weightSum += w;
    }
    alignmentSum += weightSum > 0 ? layerMatch / weightSum : 0.5;
    if (l.sensitivity > 1.35) {
      overGainPenalty += (l.sensitivity - 1.35) * 24;
    }
    if (l.opacity < 0.25) {
      overGainPenalty += (0.25 - l.opacity) * 28;
    }
  }
  const avgAlignment = alignmentSum / count;
  const coverageBonus = count === 2 ? 12 : count === 3 ? 15 : count === 1 ? 4 : 6;
  let audioVisualFidelity = clamp(
    48 + avgAlignment * 46 + coverageBonus - overGainPenalty,
    18,
    98,
  );

  if (telemetry?.isLiveSampled) {
    const liveFidelity = clamp(
      40 + telemetry.contrastEntropy * 42 + Math.min(1, telemetry.visualMotionDelta * 2.4) * 18,
      20,
      98,
    );
    audioVisualFidelity = audioVisualFidelity * 0.74 + liveFidelity * 0.26;
  }

  // Compute Visual Mud Index (0..100, higher = worse mud)
  const rawMud =
    (100 - spatialSeparation) * 0.42 +
    (100 - chromaticClarity) * 0.42 +
    (100 - rhythmicCoherence) * 0.16 +
    Math.max(0, count - 3) * 11;
  const visualMudIndex = round1(clamp(rawMud, 2, 99));

  // Composite Quality Score (0..100)
  const weighted =
    featureOrthogonality * 0.24 +
    spatialSeparation * 0.24 +
    chromaticClarity * 0.24 +
    rhythmicCoherence * 0.14 +
    audioVisualFidelity * 0.14;

  // Severe mud non-linear drag so overcrowded combinations cannot hide behind fidelity
  const mudDrag = Math.max(0, visualMudIndex - 42) * 0.48;
  const soloCap = count === 1 ? 81 : 98;
  const qualityScore = round1(clamp(weighted - mudDrag, 4, soloCap));

  // Explicit Verdict Classification
  let verdict: ChemistryVerdict;
  let verdictLabel: string;
  let verdictGlyph: string;

  if (qualityScore >= 76 && visualMudIndex <= 32) {
    verdict = 'high-chemistry';
    verdictLabel = 'High Suite Chemistry';
    verdictGlyph = '◆';
  } else if (qualityScore >= 58 && visualMudIndex <= 48) {
    verdict = 'balanced';
    verdictLabel = 'Balanced Pairing';
    verdictGlyph = '◇';
  } else if (qualityScore >= 42 && visualMudIndex <= 64) {
    verdict = 'crowded';
    verdictLabel = 'Crowded Tension';
    verdictGlyph = '▲';
  } else {
    verdict = 'visual-mud';
    verdictLabel = 'Visual Mud';
    verdictGlyph = '✕';
  }

  // Empirical human-readable diagnostic findings
  if (count === 1) {
    findings.push(
      `Solo baseline (${specs[0].shortName}): crisp figure-ground clarity (${round1(chromaticClarity)}/100) without multi-channel stereo counterpoint.`,
    );
    findings.push(
      `Pair with an orthogonal spatial zone (e.g., Horizon or Perimeter) to unlock higher suite chemistry.`,
    );
  } else {
    if (featureOrthogonality >= 74 && cleanestFeaturePair) {
      findings.push(
        `Strong stereo feature division: ${cleanestFeaturePair[0]} and ${cleanestFeaturePair[1]} track independent mix cues with low redundancy.`,
      );
    } else if (mostRedundantPair && maxFeatureSim > 0.62) {
      findings.push(
        `Feature competition: ${mostRedundantPair[0]} and ${mostRedundantPair[1]} react to overlapping spectral/stereo cues (similarity ${Math.round(maxFeatureSim * 100)}%).`,
      );
    }

    if (spatialSeparation >= 74) {
      findings.push(
        `Clean spatial hierarchy across ${active.map((l) => l.zone).join(' + ')} zones keeps stroke collision minimal.`,
      );
    } else if (worstOverlapPair) {
      findings.push(
        `Spatial collision: ${worstOverlapPair[0]} and ${worstOverlapPair[1]} crowd the same canvas region — assign distinct zones or reduce opacity.`,
      );
    }

    if (chromaticClarity < 54) {
      findings.push(
        `Optical mud warning: ${additiveLoad > 0.9 ? 'stacked Additive (lighter) blending' : 'high combined stroke density'} saturates luminance and blurs figure-ground contrast.`,
      );
    } else if (rhythmicCoherence >= 78) {
      findings.push(
        `Complementary motion cadence pairs slower structural framing with rapid transient response.`,
      );
    }
  }

  return {
    qualityScore,
    visualMudIndex,
    verdict,
    verdictLabel,
    verdictGlyph,
    breakdown: {
      featureOrthogonality: round1(featureOrthogonality),
      spatialSeparation: round1(spatialSeparation),
      chromaticClarity: round1(chromaticClarity),
      rhythmicCoherence: round1(rhythmicCoherence),
      audioVisualFidelity: round1(audioVisualFidelity),
    },
    findings: findings.slice(0, 3),
    activeCount: count,
  };
}

export interface PairwiseMatrixCell {
  rowId: VisualizationMethodId;
  colId: VisualizationMethodId;
  isDiagonal: boolean;
  evaluation: ChemistryEvaluation;
  recommendedLayers: LayerConfig[];
}

export function trackToAudioContext(trackId: BuiltInTrackId): AudioEvaluationContext {
  const track = TRACK_BY_ID[trackId];
  return {
    stereoWidth: track.nominalWidth,
    phaseCoherence: 1 - track.nominalWidth * 0.72,
    spectralFlux: track.nominalFlux,
    spectralFlatness: track.nominalFlatness,
    chromaTension: track.nominalChromaTension,
    subBass: track.nominalSubBass,
    rms: 0.62,
  };
}

/**
 * Computes the complete 6×6 Pairwise Suite Chemistry vs Visual Mud Matrix
 * for a given mixed-stereo track profile.
 */
export function computePairwiseChemistryMatrix(
  trackId: BuiltInTrackId,
): PairwiseMatrixCell[][] {
  const audio = trackToAudioContext(trackId);

  return VISUALIZATION_METHODS.map((rowMethod) =>
    VISUALIZATION_METHODS.map((colMethod) => {
      const isDiagonal = rowMethod.id === colMethod.id;
      const layers: LayerConfig[] = VISUALIZATION_METHODS.map((m) => {
        if (isDiagonal && m.id === rowMethod.id) {
          return {
            methodId: m.id,
            enabled: true,
            opacity: m.defaultOpacity,
            blendMode: m.defaultBlend,
            zone: m.defaultZone,
            sensitivity: 1.0,
          };
        }
        if (!isDiagonal && (m.id === rowMethod.id || m.id === colMethod.id)) {
          return {
            methodId: m.id,
            enabled: true,
            opacity: m.defaultOpacity,
            blendMode: m.defaultBlend,
            zone: m.defaultZone,
            sensitivity: 1.0,
          };
        }
        return {
          methodId: m.id,
          enabled: false,
          opacity: m.defaultOpacity,
          blendMode: m.defaultBlend,
          zone: m.defaultZone,
          sensitivity: 1.0,
        };
      });

      const evaluation = evaluateSuiteChemistry(layers, audio);
      return {
        rowId: rowMethod.id,
        colId: colMethod.id,
        isDiagonal,
        evaluation,
        recommendedLayers: layers,
      };
    }),
  );
}
