export type VisualizationMethodId =
  | 'caustics'
  | 'geodesic'
  | 'isobars'
  | 'moire'
  | 'strata'
  | 'flowfield';

export type BlendMode = 'screen' | 'lighter' | 'source-over';

export type SpatialZone = 'full' | 'center' | 'perimeter' | 'horizon';

export type FeatureChannelKey =
  | 'stereoWidth'
  | 'phaseCoherence'
  | 'panDrift'
  | 'spectralFlux'
  | 'subBass'
  | 'spectralCentroid'
  | 'spectralFlatness'
  | 'chromaTension'
  | 'barkProfile'
  | 'airShimmer';

export interface MethodSpec {
  id: VisualizationMethodId;
  name: string;
  shortName: string;
  tagline: string;
  mechanism: string;
  primaryFeatures: FeatureChannelKey[];
  /** Normalized 10-channel sensitivity vector for orthogonality math */
  featureVector: Record<FeatureChannelKey, number>;
  /** Spatial footprint distribution across [center, midRing, perimeter, horizon] */
  baseSpatialFootprint: [number, number, number, number];
  /** Intrinsic visual stroke/fill density (0 = sparse hairlines, 1 = dense area fill) */
  opticalDensity: number;
  /** Intrinsic temporal responsiveness (0 = slow meditative anchor, 1 = rapid transient impulse) */
  temporalVelocity: number;
  /** Primary hue anchor in degrees (0-360) for chromatic separation analysis */
  hueAnchor: number;
  /** Complementary secondary hue in degrees */
  hueSecondary: number;
  /** Default recommended spatial zone */
  defaultZone: SpatialZone;
  /** Default recommended blend mode */
  defaultBlend: BlendMode;
  /** Default recommended opacity (0.2 - 1.0) */
  defaultOpacity: number;
}

export interface LayerConfig {
  methodId: VisualizationMethodId;
  enabled: boolean;
  opacity: number; // 0.15 to 1.0
  blendMode: BlendMode;
  zone: SpatialZone;
  sensitivity: number; // 0.4 to 1.8
}

export interface StereoFeatureFrame {
  timestamp: number;
  /** Overall RMS loudness 0..1 */
  rms: number;
  /** Mid channel (L+R)/sqrt(2) RMS 0..1 */
  midRms: number;
  /** Side channel (L-R)/sqrt(2) RMS 0..1 */
  sideRms: number;
  /** Stereo width ratio side / (mid + side) 0..1 */
  stereoWidth: number;
  /** Inter-channel Pearson phase correlation -1..+1 */
  phaseCoherence: number;
  /** Inter-channel level difference pan balance -1 (L) .. +1 (R) */
  panBalance: number;
  /** Rate of pan drift 0..1 */
  panDrift: number;
  /** Normalized spectral centroid 0..1 */
  spectralCentroid: number;
  /** Estimated spectral centroid in Hz */
  centroidHz: number;
  /** Spectral rolloff (85% cumulative energy) 0..1 */
  spectralRolloff: number;
  /** Wiener entropy / spectral flatness 0 (pure tone) .. 1 (white noise) */
  spectralFlatness: number;
  /** Spectral crest factor (tonal peakiness) 0..1 */
  spectralCrest: number;
  /** Half-wave rectified positive spectral flux (percussive transient proxy) 0..1 */
  spectralFlux: number;
  /** Sub-bass pressure (20-90 Hz) 0..1 */
  subBass: number;
  /** Presence bite (2-6 kHz) 0..1 */
  presence: number;
  /** High-frequency air shimmer (8-16 kHz) 0..1 */
  airShimmer: number;
  /** Beat onset pulse envelope 0..1 */
  onsetPulse: number;
  /** 8 perceptual Bark-scale band energies 0..1 */
  barkBands: number[];
  /** Per-Bark-band stereo ILD pan offsets -1..+1 */
  barkPans: number[];
  /** 12-bin octave-folded pitch chroma energies 0..1 */
  chroma: number[];
  /** Harmonic roughness / dissonance tension from adjacent chroma clashes 0..1 */
  chromaTension: number;
  /** Compact 64-point L/R waveform samples for Lissajous phase space */
  leftSamples: number[];
  rightSamples: number[];
}

export interface CanvasTelemetry {
  /** Fraction of pixels above luminance threshold (0..1) */
  occupancy: number;
  /** Fraction of pixels clipped near whiteout luminance > 0.88 (0..1) */
  clippingRatio: number;
  /** Fraction of lit pixels with low saturation / muddy mid-gray wash (0..1) */
  chromaticMudRatio: number;
  /** Normalized spatial edge/contrast energy (0..1) */
  contrastEntropy: number;
  /** Estimated inter-layer pixel overlap fraction (0..1) */
  layerCollisionRatio: number;
  /** Frame-to-frame visual delta for audio-visual correlation (0..1) */
  visualMotionDelta: number;
  /** Whether values were sampled directly from rendered pixels */
  isLiveSampled: boolean;
}

export type ChemistryVerdict =
  | 'high-chemistry'
  | 'balanced'
  | 'crowded'
  | 'visual-mud';

export interface ChemistryBreakdown {
  featureOrthogonality: number; // 0..100
  spatialSeparation: number; // 0..100
  chromaticClarity: number; // 0..100
  rhythmicCoherence: number; // 0..100
  audioVisualFidelity: number; // 0..100
}

export interface ChemistryEvaluation {
  qualityScore: number; // 0..100
  visualMudIndex: number; // 0..100 (higher = muddier)
  verdict: ChemistryVerdict;
  verdictLabel: string;
  verdictGlyph: string;
  breakdown: ChemistryBreakdown;
  findings: string[];
  activeCount: number;
}

export type BuiltInTrackId =
  | 'aether-pulse'
  | 'polyrhythmic-glass'
  | 'subterranean-drift'
  | 'kinetic-break';

export interface AudioTrackProfile {
  id: BuiltInTrackId;
  title: string;
  bpm: number;
  character: string;
  stereoProfile: string;
  /** Characteristic stereo mix stats for deterministic matrix evaluation */
  nominalWidth: number;
  nominalFlux: number;
  nominalFlatness: number;
  nominalChromaTension: number;
  nominalSubBass: number;
}

export type SweepStrategy =
  | 'evolutionary'
  | 'pairwise'
  | 'triad'
  | 'mud-boundary';

export interface SweepConfig {
  strategy: SweepStrategy;
  trialCount: number;
  trackId: BuiltInTrackId;
  mutationRate: number; // 0.15 .. 0.85
  exploreBlends: boolean;
  hypothesis: string;
}

export interface ExperimentRecord {
  id: string;
  title: string;
  createdAt: string;
  source: 'manual' | 'sweep' | 'seed';
  strategy?: SweepStrategy;
  hypothesis: string;
  trackId: string;
  trackTitle: string;
  layers: LayerConfig[];
  evaluation: ChemistryEvaluation;
  audioSnapshot: {
    stereoWidth: number;
    phaseCoherence: number;
    spectralFlux: number;
    spectralFlatness: number;
    centroidHz: number;
    chromaTension: number;
  };
  thumbnailDataUrl?: string;
}

export type WorkspaceTab = 'studio' | 'matrix' | 'experiments' | 'ledger';
