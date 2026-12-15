import {
  evaluateSuiteChemistry,
  trackToAudioContext,
} from './chemistryEngine';
import {
  applySuitePreset,
  METHOD_BY_ID,
  SUITE_PRESETS,
  TRACK_BY_ID,
  VISUALIZATION_METHODS,
} from './methods';
import {
  createStereoFeatureState,
  extractStereoFeatures,
  synthesizeDeterministicStereoBuffers,
} from './stereoFeatures';
import type {
  BlendMode,
  BuiltInTrackId,
  ExperimentRecord,
  LayerConfig,
  SpatialZone,
  SweepConfig,
  VisualizationMethodId,
} from '../types/lab';

const BLEND_MODES: BlendMode[] = ['screen', 'source-over', 'lighter'];
const SPATIAL_ZONES: SpatialZone[] = ['full', 'center', 'perimeter', 'horizon'];

export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function buildLayerStackFromSelection(
  selectedIds: VisualizationMethodId[],
  overrides?: Partial<Record<VisualizationMethodId, Partial<LayerConfig>>>,
): LayerConfig[] {
  const set = new Set(selectedIds);
  return VISUALIZATION_METHODS.map((m) => {
    const ov = overrides?.[m.id];
    return {
      methodId: m.id,
      enabled: set.has(m.id),
      opacity: ov?.opacity ?? m.defaultOpacity,
      blendMode: ov?.blendMode ?? m.defaultBlend,
      zone: ov?.zone ?? m.defaultZone,
      sensitivity: ov?.sensitivity ?? 1.0,
    };
  });
}

/**
 * Mutates an existing parent layer stack to explore neighboring suite recipes.
 */
export function mutateLayerStack(
  parent: LayerConfig[],
  mutationRate: number,
  exploreBlends: boolean,
  rng: () => number,
): LayerConfig[] {
  const next = parent.map((l) => ({ ...l }));
  const activeIndices = next
    .map((l, idx) => (l.enabled ? idx : -1))
    .filter((idx) => idx >= 0);
  const inactiveIndices = next
    .map((l, idx) => (!l.enabled ? idx : -1))
    .filter((idx) => idx >= 0);

  // Structural topology mutation (swap, add, or drop a layer while keeping 1..4 active)
  const topologyRoll = rng();
  if (topologyRoll < mutationRate * 0.55 && activeIndices.length > 0 && inactiveIndices.length > 0) {
    // Swap one active method with an inactive method
    const dropIdx = pick(activeIndices, rng);
    const addIdx = pick(inactiveIndices, rng);
    next[dropIdx].enabled = false;
    next[addIdx].enabled = true;
    next[addIdx].zone = pick(SPATIAL_ZONES, rng);
    next[addIdx].opacity = round2(0.55 + rng() * 0.35);
  } else if (topologyRoll < mutationRate * 0.8 && activeIndices.length < 4 && inactiveIndices.length > 0) {
    const addIdx = pick(inactiveIndices, rng);
    next[addIdx].enabled = true;
    next[addIdx].zone = pick(SPATIAL_ZONES, rng);
    next[addIdx].opacity = round2(0.45 + rng() * 0.42);
  } else if (activeIndices.length > 2 && rng() < mutationRate * 0.5) {
    const dropIdx = pick(activeIndices, rng);
    next[dropIdx].enabled = false;
  }

  // Parameter mutations on active layers
  for (const layer of next) {
    if (!layer.enabled) continue;
    if (rng() < mutationRate) {
      layer.zone = pick(SPATIAL_ZONES, rng);
    }
    if (rng() < mutationRate) {
      layer.opacity = round2(clamp(layer.opacity + (rng() - 0.5) * 0.34, 0.25, 0.96));
    }
    if (rng() < mutationRate) {
      layer.sensitivity = round2(clamp(layer.sensitivity + (rng() - 0.5) * 0.45, 0.55, 1.55));
    }
    if (exploreBlends && rng() < mutationRate * 0.7) {
      layer.blendMode = pick(BLEND_MODES, rng);
    }
  }

  // Guarantee at least one active layer
  if (!next.some((l) => l.enabled)) {
    const idx = Math.floor(rng() * next.length);
    next[idx].enabled = true;
  }

  return next;
}

export interface PlannedCandidate {
  title: string;
  layers: LayerConfig[];
  hypothesis: string;
}

/**
 * Generates an ordered list of open-ended experiment candidates for a sweep run.
 */
export function generateSweepCandidates(
  config: SweepConfig,
  existingRecords: ExperimentRecord[],
  seed = 1337,
): PlannedCandidate[] {
  const rng = createSeededRng(seed);
  const candidates: PlannedCandidate[] = [];
  const allIds = VISUALIZATION_METHODS.map((m) => m.id);

  if (config.strategy === 'pairwise') {
    const pairs: [VisualizationMethodId, VisualizationMethodId][] = [];
    for (let i = 0; i < allIds.length; i++) {
      for (let j = i + 1; j < allIds.length; j++) {
        pairs.push([allIds[i], allIds[j]]);
      }
    }
    // Deterministic Fisher-Yates shuffle
    for (let i = pairs.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [pairs[i], pairs[j]] = [pairs[j], pairs[i]];
    }
    for (let k = 0; k < config.trialCount; k++) {
      const [a, b] = pairs[k % pairs.length];
      const zoneA = k >= pairs.length ? pick(SPATIAL_ZONES, rng) : METHOD_BY_ID[a].defaultZone;
      const zoneB = k >= pairs.length ? pick(SPATIAL_ZONES, rng) : METHOD_BY_ID[b].defaultZone;
      const blendA = config.exploreBlends ? pick(BLEND_MODES, rng) : METHOD_BY_ID[a].defaultBlend;
      const blendB = config.exploreBlends ? pick(BLEND_MODES, rng) : METHOD_BY_ID[b].defaultBlend;
      const layers = buildLayerStackFromSelection([a, b], {
        [a]: { zone: zoneA, blendMode: blendA, opacity: round2(0.68 + rng() * 0.24) },
        [b]: { zone: zoneB, blendMode: blendB, opacity: round2(0.64 + rng() * 0.26) },
      });
      candidates.push({
        title: `${METHOD_BY_ID[a].shortName} + ${METHOD_BY_ID[b].shortName}`,
        layers,
        hypothesis:
          config.hypothesis.trim() ||
          `Pairwise sweep probing ${zoneA}/${zoneB} spatial division on ${TRACK_BY_ID[config.trackId].title}.`,
      });
    }
    return candidates;
  }

  if (config.strategy === 'triad') {
    for (let k = 0; k < config.trialCount; k++) {
      const pool = [...allIds];
      const chosen: VisualizationMethodId[] = [];
      for (let c = 0; c < 3; c++) {
        const idx = Math.floor(rng() * pool.length);
        chosen.push(pool.splice(idx, 1)[0]);
      }
      const distinctZones: SpatialZone[] = ['horizon', 'center', 'perimeter'];
      const overrides: Partial<Record<VisualizationMethodId, Partial<LayerConfig>>> = {};
      chosen.forEach((id, idx) => {
        overrides[id] = {
          zone: rng() < 0.7 ? distinctZones[idx] : 'full',
          opacity: round2(0.54 + rng() * 0.34),
          blendMode: config.exploreBlends ? pick(BLEND_MODES, rng) : METHOD_BY_ID[id].defaultBlend,
          sensitivity: round2(0.8 + rng() * 0.4),
        };
      });
      candidates.push({
        title: `Triad: ${chosen.map((id) => METHOD_BY_ID[id].shortName).join(' · ')}`,
        layers: buildLayerStackFromSelection(chosen, overrides),
        hypothesis:
          config.hypothesis.trim() ||
          'Testing three-tier stereo role separation (structural anchor, harmonic body, transient frame).',
      });
    }
    return candidates;
  }

  if (config.strategy === 'mud-boundary') {
    for (let k = 0; k < config.trialCount; k++) {
      const severity = k / Math.max(1, config.trialCount - 1); // ramp 0 -> 1
      const layerCount = severity < 0.33 ? 2 : severity < 0.67 ? 3 : 4;
      const pool = [...allIds];
      const chosen: VisualizationMethodId[] = [];
      for (let c = 0; c < layerCount; c++) {
        const idx = Math.floor(rng() * pool.length);
        chosen.push(pool.splice(idx, 1)[0]);
      }
      const overrides: Partial<Record<VisualizationMethodId, Partial<LayerConfig>>> = {};
      chosen.forEach((id) => {
        overrides[id] = {
          zone: severity > 0.35 ? 'full' : pick(SPATIAL_ZONES, rng),
          opacity: round2(clamp(0.55 + severity * 0.42, 0.5, 0.98)),
          blendMode: severity > 0.45 ? 'lighter' : pick(BLEND_MODES, rng),
          sensitivity: round2(clamp(0.9 + severity * 0.65, 0.85, 1.6)),
        };
      });
      candidates.push({
        title: `Mud Stress #${k + 1} (${layerCount} layers)`,
        layers: buildLayerStackFromSelection(chosen, overrides),
        hypothesis:
          config.hypothesis.trim() ||
          `Mapping visual-mud onset at density ramp ${Math.round(severity * 100)}%.`,
      });
    }
    return candidates;
  }

  // Default: 'evolutionary' — iteratively mutates the best-scoring parent suites
  const elitePool: { layers: LayerConfig[]; score: number }[] = existingRecords
    .filter((r) => r.evaluation.activeCount >= 2)
    .sort((a, b) => b.evaluation.qualityScore - a.evaluation.qualityScore)
    .slice(0, 3)
    .map((r) => ({ layers: r.layers, score: r.evaluation.qualityScore }));

  if (elitePool.length === 0) {
    elitePool.push({
      layers: applySuitePreset(SUITE_PRESETS[0]),
      score: 80,
    });
  }

  const audioCtx = trackToAudioContext(config.trackId);
  for (let k = 0; k < config.trialCount; k++) {
    elitePool.sort((a, b) => b.score - a.score);
    const parent = elitePool[Math.floor(rng() * Math.min(3, elitePool.length))];
    const mutated = mutateLayerStack(
      parent.layers,
      config.mutationRate,
      config.exploreBlends,
      rng,
    );
    const evalPreview = evaluateSuiteChemistry(mutated, audioCtx);
    elitePool.push({ layers: mutated, score: evalPreview.qualityScore });

    const activeNames = mutated
      .filter((l) => l.enabled)
      .map((l) => METHOD_BY_ID[l.methodId].shortName);
    candidates.push({
      title: `Evo Gen ${k + 1}: ${activeNames.slice(0, 2).join(' + ')}${activeNames.length > 2 ? ` +${activeNames.length - 2}` : ''}`,
      layers: mutated,
      hypothesis:
        config.hypothesis.trim() ||
        `Evolutionary mutation optimizing stereo orthogonality and figure-ground clarity.`,
    });
  }

  return candidates;
}

/**
 * Evaluates a candidate deterministically across 8 musical time slices of the
 * selected stereo track so quality scores reflect real mixed-stereo dynamics.
 */
export function runDeterministicTrial(
  candidate: PlannedCandidate,
  trackId: BuiltInTrackId,
  meta: {
    id: string;
    source: ExperimentRecord['source'];
    strategy?: SweepConfig['strategy'];
    createdAt?: string;
    thumbnailDataUrl?: string;
  },
): ExperimentRecord {
  const featureState = createStereoFeatureState();
  let widthSum = 0;
  let cohSum = 0;
  let fluxSum = 0;
  let flatSum = 0;
  let centHzSum = 0;
  let chromaTensionSum = 0;
  let subBassSum = 0;
  let rmsSum = 0;

  const slices = 8;
  for (let s = 0; s < slices; s++) {
    const t = 0.35 + s * 0.42;
    const buffers = synthesizeDeterministicStereoBuffers(trackId, t);
    const frame = extractStereoFeatures(buffers, featureState, t);
    widthSum += frame.stereoWidth;
    cohSum += frame.phaseCoherence;
    fluxSum += frame.spectralFlux;
    flatSum += frame.spectralFlatness;
    centHzSum += frame.centroidHz;
    chromaTensionSum += frame.chromaTension;
    subBassSum += frame.subBass;
    rmsSum += frame.rms;
  }

  const avgAudio = {
    stereoWidth: round2(widthSum / slices),
    phaseCoherence: round2(cohSum / slices),
    spectralFlux: round2(fluxSum / slices),
    spectralFlatness: round2(flatSum / slices),
    centroidHz: Math.round(centHzSum / slices),
    chromaTension: round2(chromaTensionSum / slices),
    subBass: round2(subBassSum / slices),
    rms: round2(rmsSum / slices),
  };

  const evaluation = evaluateSuiteChemistry(candidate.layers, avgAudio);
  const track = TRACK_BY_ID[trackId];

  return {
    id: meta.id,
    title: candidate.title,
    createdAt: meta.createdAt ?? new Date().toISOString(),
    source: meta.source,
    strategy: meta.strategy,
    hypothesis: candidate.hypothesis,
    trackId: track.id,
    trackTitle: track.title,
    layers: candidate.layers.map((l) => ({ ...l })),
    evaluation,
    audioSnapshot: {
      stereoWidth: avgAudio.stereoWidth,
      phaseCoherence: avgAudio.phaseCoherence,
      spectralFlux: avgAudio.spectralFlux,
      spectralFlatness: avgAudio.spectralFlatness,
      centroidHz: avgAudio.centroidHz,
      chromaTension: avgAudio.chromaTension,
    },
    thumbnailDataUrl: meta.thumbnailDataUrl,
  };
}

/**
 * Deterministic baseline lab records loaded on first visit so the ledger,
 * comparison inspector, and evolutionary seed pool are immediately empirical.
 */
export function createSeedExperiments(): ExperimentRecord[] {
  const baseDate = new Date('2026-12-12T08:15:00.000Z').getTime();
  const defs: {
    id: string;
    title: string;
    trackId: BuiltInTrackId;
    layers: LayerConfig[];
    hypothesis: string;
    offsetMin: number;
  }[] = [
    {
      id: 'seed-high-chem-01',
      title: 'Caustics + Horizon Strata (Clean Anchor)',
      trackId: 'aether-pulse',
      layers: applySuitePreset(SUITE_PRESETS[0]),
      hypothesis:
        'Separating Mid-Side phase focus in center from Bark-scale horizon ridges should yield high chemistry and minimal mud.',
      offsetMin: 0,
    },
    {
      id: 'seed-triad-02',
      title: 'Three-Tier Stereo Architecture',
      trackId: 'polyrhythmic-glass',
      layers: applySuitePreset(SUITE_PRESETS[1]),
      hypothesis:
        'Combining horizon bass strata, center chroma geodesic web, and perimeter pressure isobars across three distinct spatial tiers.',
      offsetMin: 12,
    },
    {
      id: 'seed-mud-03',
      title: 'Four-Layer Additive Mud Stress',
      trackId: 'kinetic-break',
      layers: applySuitePreset(SUITE_PRESETS[2]),
      hypothesis:
        'Control failure case: stacking four full-frame additive layers under dense percussive flux to quantify visual mud saturation.',
      offsetMin: 24,
    },
    {
      id: 'seed-phase-04',
      title: 'Phase Caustics + Transient Isobars',
      trackId: 'subterranean-drift',
      layers: applySuitePreset(SUITE_PRESETS[3]),
      hypothesis:
        'Pairing wide stereo phase ribbons with outer sub-bass pressure contours on a phase-decorrelated ambient track.',
      offsetMin: 36,
    },
  ];

  return defs
    .map((d) =>
      runDeterministicTrial(
        {
          title: d.title,
          layers: d.layers,
          hypothesis: d.hypothesis,
        },
        d.trackId,
        {
          id: d.id,
          source: 'seed',
          createdAt: new Date(baseDate + d.offsetMin * 60_000).toISOString(),
        },
      ),
    )
    .reverse();
}

export function experimentsToCsv(records: ExperimentRecord[]): string {
  const header = [
    'ID',
    'Title',
    'Timestamp',
    'Source',
    'Track',
    'ActiveMethods',
    'QualityScore',
    'VisualMudIndex',
    'Verdict',
    'FeatureOrthogonality',
    'SpatialSeparation',
    'ChromaticClarity',
    'RhythmicCoherence',
    'AudioVisualFidelity',
    'Hypothesis',
  ];

  const escapeCsv = (v: string | number) => {
    const s = String(v);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const rows = records.map((r) => {
    const methods = r.layers
      .filter((l) => l.enabled)
      .map((l) => `${METHOD_BY_ID[l.methodId].shortName}(${l.zone}/${l.blendMode})`)
      .join(' + ');
    return [
      r.id,
      r.title,
      r.createdAt,
      r.source,
      r.trackTitle,
      methods,
      r.evaluation.qualityScore,
      r.evaluation.visualMudIndex,
      r.evaluation.verdictLabel,
      r.evaluation.breakdown.featureOrthogonality,
      r.evaluation.breakdown.spatialSeparation,
      r.evaluation.breakdown.chromaticClarity,
      r.evaluation.breakdown.rhythmicCoherence,
      r.evaluation.breakdown.audioVisualFidelity,
      r.hypothesis,
    ]
      .map(escapeCsv)
      .join(',');
  });

  return [header.join(','), ...rows].join('\n');
}
