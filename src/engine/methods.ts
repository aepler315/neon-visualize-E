import type {
  AudioTrackProfile,
  LayerConfig,
  MethodSpec,
  VisualizationMethodId,
} from '../types/lab';

export const VISUALIZATION_METHODS: MethodSpec[] = [
  {
    id: 'caustics',
    name: 'Phase-Coherence Lissajous Caustics',
    shortName: 'Lissajous Caustics',
    tagline: 'Folded stereo phase-space attractors that pinch on mono focus and bloom on side width.',
    mechanism:
      'Maps instantaneous L(t)/R(t) vectors rotated 45° into Mid-Side phase space with refractive ribbon offsets modulated by band-level correlation.',
    primaryFeatures: ['phaseCoherence', 'stereoWidth', 'panDrift'],
    featureVector: {
      stereoWidth: 0.95,
      phaseCoherence: 1.0,
      panDrift: 0.8,
      spectralFlux: 0.2,
      subBass: 0.15,
      spectralCentroid: 0.35,
      spectralFlatness: 0.1,
      chromaTension: 0.25,
      barkProfile: 0.2,
      airShimmer: 0.3,
    },
    baseSpatialFootprint: [0.85, 0.55, 0.18, 0.12],
    opticalDensity: 0.34,
    temporalVelocity: 0.62,
    hueAnchor: 189, // calibrated phosphor cyan
    hueSecondary: 205,
    defaultZone: 'center',
    defaultBlend: 'screen',
    defaultOpacity: 0.85,
  },
  {
    id: 'geodesic',
    name: 'Chroma-Tension Geodesic Web',
    shortName: 'Chroma Geodesic',
    tagline: 'Twelve-node pitch-class constellation curving under consonance and fracturing on dissonance.',
    mechanism:
      'Folds mixed FFT energy into 12 octave-invariant pitch classes and weights harmonic interval chords by consonance versus adjacent-semitone roughness.',
    primaryFeatures: ['chromaTension', 'spectralCentroid', 'barkProfile'],
    featureVector: {
      stereoWidth: 0.2,
      phaseCoherence: 0.25,
      panDrift: 0.15,
      spectralFlux: 0.3,
      subBass: 0.15,
      spectralCentroid: 0.85,
      spectralFlatness: 0.15,
      chromaTension: 1.0,
      barkProfile: 0.55,
      airShimmer: 0.45,
    },
    baseSpatialFootprint: [0.52, 0.78, 0.48, 0.18],
    opticalDensity: 0.38,
    temporalVelocity: 0.45,
    hueAnchor: 38, // calibrated telemetry amber
    hueSecondary: 52,
    defaultZone: 'center',
    defaultBlend: 'screen',
    defaultOpacity: 0.78,
  },
  {
    id: 'isobars',
    name: 'Transient Pressure Isobars',
    shortName: 'Pressure Isobars',
    tagline: 'Topographic wavefront contours compressed by percussive flux and sub-bass pressure.',
    mechanism:
      'Extracts half-wave rectified spectral flux and sub-90 Hz pressure directly from the stereo mix to propagate damped concentric pressure fronts.',
    primaryFeatures: ['spectralFlux', 'subBass', 'phaseCoherence'],
    featureVector: {
      stereoWidth: 0.18,
      phaseCoherence: 0.3,
      panDrift: 0.1,
      spectralFlux: 1.0,
      subBass: 0.95,
      spectralCentroid: 0.2,
      spectralFlatness: 0.3,
      chromaTension: 0.1,
      barkProfile: 0.35,
      airShimmer: 0.1,
    },
    baseSpatialFootprint: [0.22, 0.58, 0.88, 0.25],
    opticalDensity: 0.28,
    temporalVelocity: 0.88,
    hueAnchor: 215, // cold cobalt steel
    hueSecondary: 196,
    defaultZone: 'perimeter',
    defaultBlend: 'screen',
    defaultOpacity: 0.8,
  },
  {
    id: 'moire',
    name: 'Spectral-Flatness Moiré Interference',
    shortName: 'Moiré Grating',
    tagline: 'Dual diffraction lattices shifting from crystalline fringes to noise-driven grain ripples.',
    mechanism:
      'Drives lattice pitch, angular shear, and phase jitter from Wiener spectral flatness, 85% rolloff frequency, and 8–16 kHz air energy.',
    primaryFeatures: ['spectralFlatness', 'airShimmer', 'spectralCentroid'],
    featureVector: {
      stereoWidth: 0.35,
      phaseCoherence: 0.15,
      panDrift: 0.25,
      spectralFlux: 0.45,
      subBass: 0.08,
      spectralCentroid: 0.72,
      spectralFlatness: 1.0,
      chromaTension: 0.2,
      barkProfile: 0.25,
      airShimmer: 0.95,
    },
    baseSpatialFootprint: [0.72, 0.82, 0.84, 0.65],
    opticalDensity: 0.74,
    temporalVelocity: 0.76,
    hueAnchor: 158, // seafoam emerald optical
    hueSecondary: 180,
    defaultZone: 'full',
    defaultBlend: 'screen',
    defaultOpacity: 0.52,
  },
  {
    id: 'strata',
    name: 'Bark-Band Horizon Strata',
    shortName: 'Horizon Strata',
    tagline: 'Seismographic perceptual elevation ribbons anchored along the lower horizon with L/R parallax.',
    mechanism:
      'Projects 8 psychoacoustic Bark-scale energy bands into depth-sorted ridge envelopes whose horizontal skew follows per-band inter-channel level balance.',
    primaryFeatures: ['barkProfile', 'subBass', 'panDrift'],
    featureVector: {
      stereoWidth: 0.3,
      phaseCoherence: 0.2,
      panDrift: 0.65,
      spectralFlux: 0.35,
      subBass: 0.78,
      spectralCentroid: 0.42,
      spectralFlatness: 0.2,
      chromaTension: 0.25,
      barkProfile: 1.0,
      airShimmer: 0.22,
    },
    baseSpatialFootprint: [0.12, 0.24, 0.22, 0.95],
    opticalDensity: 0.44,
    temporalVelocity: 0.26,
    hueAnchor: 226, // deep indigo-slate blue
    hueSecondary: 194,
    defaultZone: 'horizon',
    defaultBlend: 'source-over',
    defaultOpacity: 0.86,
  },
  {
    id: 'flowfield',
    name: 'Harmonic Vector Flow-Field',
    shortName: 'Vector Flow-Field',
    tagline: 'Curl-steered streamline filaments advected by stereo pan trajectory and transient flux.',
    mechanism:
      'Advects calibrated particle streamlines through a divergence-free harmonic field whose curl frequency tracks spectral centroid and impulse shear tracks flux.',
    primaryFeatures: ['panDrift', 'spectralFlux', 'stereoWidth'],
    featureVector: {
      stereoWidth: 0.72,
      phaseCoherence: 0.32,
      panDrift: 0.95,
      spectralFlux: 0.8,
      subBass: 0.25,
      spectralCentroid: 0.6,
      spectralFlatness: 0.48,
      chromaTension: 0.35,
      barkProfile: 0.4,
      airShimmer: 0.62,
    },
    baseSpatialFootprint: [0.68, 0.78, 0.82, 0.58],
    opticalDensity: 0.68,
    temporalVelocity: 0.84,
    hueAnchor: 344, // calibrated coral crimson
    hueSecondary: 24,
    defaultZone: 'full',
    defaultBlend: 'screen',
    defaultOpacity: 0.65,
  },
];

export const METHOD_BY_ID: Record<VisualizationMethodId, MethodSpec> =
  VISUALIZATION_METHODS.reduce(
    (acc, method) => {
      acc[method.id] = method;
      return acc;
    },
    {} as Record<VisualizationMethodId, MethodSpec>,
  );

export const BUILT_IN_TRACKS: AudioTrackProfile[] = [
  {
    id: 'aether-pulse',
    title: 'Aether Pulse',
    bpm: 122,
    character: 'Mono sub-bass anchor with wide stereo shimmer pads and syncopated chord hits',
    stereoProfile: 'High mid-band width · Crisp L/R transient hats',
    nominalWidth: 0.56,
    nominalFlux: 0.52,
    nominalFlatness: 0.28,
    nominalChromaTension: 0.34,
    nominalSubBass: 0.72,
  },
  {
    id: 'polyrhythmic-glass',
    title: 'Polyrhythmic Glass',
    bpm: 104,
    character: 'Interlocking harmonic bells, stereo call-and-response plucks, shifting chroma tension',
    stereoProfile: 'Alternating L/R pan drift · Low spectral flatness',
    nominalWidth: 0.68,
    nominalFlux: 0.48,
    nominalFlatness: 0.18,
    nominalChromaTension: 0.66,
    nominalSubBass: 0.38,
  },
  {
    id: 'subterranean-drift',
    title: 'Subterranean Drift',
    bpm: 86,
    character: 'Slow resonant bass swells, phase-decorrelated atmospheric air, sparse deep kicks',
    stereoProfile: 'Extreme stereo decorrelation · Low transient density',
    nominalWidth: 0.78,
    nominalFlux: 0.24,
    nominalFlatness: 0.44,
    nominalChromaTension: 0.42,
    nominalSubBass: 0.85,
  },
  {
    id: 'kinetic-break',
    title: 'Kinetic Break',
    bpm: 138,
    character: 'High-flux percussive break transients, saturated mid-bass, bright noisy air',
    stereoProfile: 'Dense transient bursts · High Wiener flatness (mud stress test)',
    nominalWidth: 0.48,
    nominalFlux: 0.86,
    nominalFlatness: 0.64,
    nominalChromaTension: 0.58,
    nominalSubBass: 0.78,
  },
];

export const TRACK_BY_ID: Record<AudioTrackProfile['id'], AudioTrackProfile> =
  BUILT_IN_TRACKS.reduce(
    (acc, t) => {
      acc[t.id] = t;
      return acc;
    },
    {} as Record<AudioTrackProfile['id'], AudioTrackProfile>,
  );

export function createDefaultLayerStack(): LayerConfig[] {
  return VISUALIZATION_METHODS.map((m) => ({
    methodId: m.id,
    enabled: m.id === 'caustics' || m.id === 'strata',
    opacity: m.defaultOpacity,
    blendMode: m.defaultBlend,
    zone: m.defaultZone,
    sensitivity: 1.0,
  }));
}

export interface SuitePreset {
  id: string;
  label: string;
  description: string;
  layers: Partial<Record<VisualizationMethodId, Partial<LayerConfig>>>;
}

export const SUITE_PRESETS: SuitePreset[] = [
  {
    id: 'clean-chemistry',
    label: 'High-Chemistry Pair',
    description: 'Lissajous Caustics (center) + Horizon Strata (horizon) — orthogonal features, zero stroke collision.',
    layers: {
      caustics: { enabled: true, opacity: 0.86, blendMode: 'screen', zone: 'center', sensitivity: 1.05 },
      strata: { enabled: true, opacity: 0.84, blendMode: 'source-over', zone: 'horizon', sensitivity: 1.0 },
    },
  },
  {
    id: 'triad-architecture',
    label: 'Balanced Triad',
    description: 'Horizon Strata + Chroma Geodesic + Pressure Isobars — distinct low/mid/transient roles across three spatial tiers.',
    layers: {
      strata: { enabled: true, opacity: 0.78, blendMode: 'source-over', zone: 'horizon', sensitivity: 0.95 },
      geodesic: { enabled: true, opacity: 0.74, blendMode: 'screen', zone: 'center', sensitivity: 1.0 },
      isobars: { enabled: true, opacity: 0.68, blendMode: 'screen', zone: 'perimeter', sensitivity: 1.05 },
    },
  },
  {
    id: 'visual-mud-demo',
    label: 'Visual Mud Overload',
    description: 'Four high-density additive layers overlapping full-frame — triggers chromatic wash and spatial clutter.',
    layers: {
      caustics: { enabled: true, opacity: 0.95, blendMode: 'lighter', zone: 'full', sensitivity: 1.45 },
      moire: { enabled: true, opacity: 0.95, blendMode: 'lighter', zone: 'full', sensitivity: 1.45 },
      flowfield: { enabled: true, opacity: 0.95, blendMode: 'lighter', zone: 'full', sensitivity: 1.45 },
      geodesic: { enabled: true, opacity: 0.92, blendMode: 'lighter', zone: 'full', sensitivity: 1.4 },
    },
  },
  {
    id: 'phase-transient',
    label: 'Phase + Transient',
    description: 'Lissajous Caustics + Pressure Isobars — clean stereo phase focus framed by outer transient wavefronts.',
    layers: {
      caustics: { enabled: true, opacity: 0.88, blendMode: 'screen', zone: 'center', sensitivity: 1.1 },
      isobars: { enabled: true, opacity: 0.76, blendMode: 'screen', zone: 'perimeter', sensitivity: 1.05 },
    },
  },
];

export function applySuitePreset(preset: SuitePreset): LayerConfig[] {
  return VISUALIZATION_METHODS.map((m) => {
    const override = preset.layers[m.id];
    return {
      methodId: m.id,
      enabled: Boolean(override?.enabled),
      opacity: override?.opacity ?? m.defaultOpacity,
      blendMode: override?.blendMode ?? m.defaultBlend,
      zone: override?.zone ?? m.defaultZone,
      sensitivity: override?.sensitivity ?? 1.0,
    };
  });
}
