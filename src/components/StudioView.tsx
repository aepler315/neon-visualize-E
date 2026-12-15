import React, { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Columns2,
  Mic,
  Pause,
  Play,
  SlidersHorizontal,
  Upload,
  Volume2,
} from 'lucide-react';
import { ChemistryRadar } from './ChemistryRadar';
import { evaluateSuiteChemistry } from '../engine/chemistryEngine';
import {
  applySuitePreset,
  BUILT_IN_TRACKS,
  METHOD_BY_ID,
  SUITE_PRESETS,
  TRACK_BY_ID,
  VISUALIZATION_METHODS,
} from '../engine/methods';
import type { AudioSourceKind, StereoAudioEngine } from '../engine/stereoAudioEngine';
import {
  createVisualizerRuntimeState,
  renderSuiteFrame,
  sampleCanvasTelemetry,
} from '../engine/visualizers';
import type {
  BlendMode,
  BuiltInTrackId,
  CanvasTelemetry,
  ChemistryEvaluation,
  LayerConfig,
  SpatialZone,
  StereoFeatureFrame,
  VisualizationMethodId,
} from '../types/lab';

interface StudioViewProps {
  audioEngine: StereoAudioEngine;
  layers: LayerConfig[];
  onLayersChange: (next: LayerConfig[]) => void;
  trackId: BuiltInTrackId;
  onTrackChange: (trackId: BuiltInTrackId) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  audioSourceKind: AudioSourceKind;
  uploadedFileName: string | null;
  onUploadFile: (file: File) => Promise<void>;
  onEnableMic: () => Promise<void>;
  audioError: string | null;
  onRecordTrial: (payload: {
    title: string;
    hypothesis: string;
    evaluation: ChemistryEvaluation;
    featureFrame: StereoFeatureFrame;
    thumbnailDataUrl?: string;
  }) => void;
  lastRecordedMessage: string | null;
  recordTriggerRef: React.MutableRefObject<(() => void) | null>;
}

const VERDICT_TONE: Record<ChemistryEvaluation['verdict'], string> = {
  'high-chemistry': 'text-emerald-400',
  balanced: 'text-cyan-400',
  crowded: 'text-amber-400',
  'visual-mud': 'text-rose-400',
};

const INITIAL_TELEMETRY: CanvasTelemetry = {
  occupancy: 0.24,
  clippingRatio: 0.01,
  chromaticMudRatio: 0.08,
  contrastEntropy: 0.56,
  layerCollisionRatio: 0.14,
  visualMotionDelta: 0.28,
  isLiveSampled: false,
};

export const StudioView: React.FC<StudioViewProps> = ({
  audioEngine,
  layers,
  onLayersChange,
  trackId,
  onTrackChange,
  isPlaying,
  onTogglePlay,
  audioSourceKind,
  uploadedFileName,
  onUploadFile,
  onEnableMic,
  audioError,
  onRecordTrial,
  lastRecordedMessage,
  recordTriggerRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const probeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const runtimeRef = useRef(createVisualizerRuntimeState());
  const layersRef = useRef(layers);
  layersRef.current = layers;

  const [showReticle, setShowReticle] = useState(true);
  const [splitInspect, setSplitInspect] = useState(false);
  const [visualPaused, setVisualPaused] = useState(false);
  const [volume, setVolume] = useState(0.65);
  const [expandedMethod, setExpandedMethod] = useState<VisualizationMethodId | null>('caustics');
  const [hoverCoord, setHoverCoord] = useState<{ x: number; y: number } | null>(null);
  const [trialTitle, setTrialTitle] = useState('');
  const [trialHypothesis, setTrialHypothesis] = useState('');

  const showReticleRef = useRef(showReticle);
  showReticleRef.current = showReticle;
  const splitInspectRef = useRef(splitInspect);
  splitInspectRef.current = splitInspect;
  const visualPausedRef = useRef(visualPaused);
  visualPausedRef.current = visualPaused;

  const latestFeatureRef = useRef<StereoFeatureFrame | null>(null);
  const [liveFeature, setLiveFeature] = useState<StereoFeatureFrame>(() =>
    audioEngine.sampleFeatures(0.5),
  );
  const [liveTelemetry, setLiveTelemetry] = useState<CanvasTelemetry>(INITIAL_TELEMETRY);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Real-time canvas render loop & periodic telemetry sampling (React state throttled ~6Hz)
  useEffect(() => {
    const probe = document.createElement('canvas');
    probe.width = 64;
    probe.height = 36;
    probeCanvasRef.current = probe;

    let rafId = 0;
    let lastUiSync = 0;
    let simTime = 0.4;
    let prevNow = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.008, (now - prevNow) / 1000));
      prevNow = now;

      if (!visualPausedRef.current) {
        simTime += dt;
        const feat = audioEngine.sampleFeatures(simTime);
        latestFeatureRef.current = feat;

        const canvas = canvasRef.current;
        if (canvas) {
          const ctx = canvas.getContext('2d');
          if (ctx) {
            renderSuiteFrame(
              ctx,
              canvas.width,
              canvas.height,
              layersRef.current,
              feat,
              runtimeRef.current,
              simTime,
              {
                showReticle: showReticleRef.current,
                splitInspect: splitInspectRef.current,
              },
            );
          }
        }

        if (now - lastUiSync > 175) {
          lastUiSync = now;
          setLiveFeature(feat);
          if (canvas && probeCanvasRef.current) {
            const activeCount = layersRef.current.filter((l) => l.enabled).length;
            const sampled = sampleCanvasTelemetry(
              canvas,
              probeCanvasRef.current,
              runtimeRef.current,
              activeCount,
            );
            setLiveTelemetry(sampled);
          }
        }
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [audioEngine]);

  const activeLayers = layers.filter((l) => l.enabled);

  const evaluation = evaluateSuiteChemistry(
    layers,
    {
      stereoWidth: liveFeature.stereoWidth,
      phaseCoherence: liveFeature.phaseCoherence,
      spectralFlux: liveFeature.spectralFlux,
      spectralFlatness: liveFeature.spectralFlatness,
      chromaTension: liveFeature.chromaTension,
      subBass: liveFeature.subBass,
      rms: liveFeature.rms,
    },
    liveTelemetry,
  );

  const captureCurrentTrial = () => {
    const canvas = canvasRef.current;
    let thumb: string | undefined;
    if (canvas) {
      const mini = document.createElement('canvas');
      mini.width = 240;
      mini.height = 135;
      const mctx = mini.getContext('2d');
      if (mctx) {
        mctx.drawImage(canvas, 0, 0, mini.width, mini.height);
        thumb = mini.toDataURL('image/png');
      }
    }
    const defaultTitle =
      activeLayers.length > 0
        ? activeLayers.map((l) => METHOD_BY_ID[l.methodId].shortName).join(' + ')
        : 'Empty Suite Snapshot';

    onRecordTrial({
      title: trialTitle.trim() || defaultTitle,
      hypothesis:
        trialHypothesis.trim() ||
        `Live studio trial on ${audioSourceKind === 'file' && uploadedFileName ? uploadedFileName : TRACK_BY_ID[trackId].title} (${activeLayers.length} active layers).`,
      evaluation,
      featureFrame: latestFeatureRef.current ?? liveFeature,
      thumbnailDataUrl: thumb,
    });
    setTrialTitle('');
    setTrialHypothesis('');
  };

  recordTriggerRef.current = captureCurrentTrial;

  const updateLayer = (
    methodId: VisualizationMethodId,
    patch: Partial<LayerConfig>,
  ) => {
    onLayersChange(
      layers.map((l) => (l.methodId === methodId ? { ...l, ...patch } : l)),
    );
  };

  const toggleMethod = (methodId: VisualizationMethodId) => {
    const target = layers.find((l) => l.methodId === methodId);
    if (!target) return;
    if (!target.enabled && activeLayers.length >= 4) {
      // Cap at 4 simultaneous layers so users can test overload without locking out toggles
      return;
    }
    updateLayer(methodId, { enabled: !target.enabled });
    if (!target.enabled) {
      setExpandedMethod(methodId);
    }
  };

  const handleVolumeChange = (val: number) => {
    setVolume(val);
    audioEngine.setVolume(val);
  };

  const activeTrack = TRACK_BY_ID[trackId];

  return (
    <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-5 px-4 py-4 sm:px-6 lg:grid-cols-[348px_1fr] lg:items-start">
      {/* Left Control Column */}
      <aside className="order-2 flex flex-col gap-4 lg:order-1">
        {/* Stereo Audio Source Panel */}
        <section className="rounded-lg border border-[#1F2937] bg-[#10151E] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#E6EDF5]">
              Mixed Stereo Signal
            </h2>
            <span className="font-mono text-xs text-[#8B98AB]">
              No Isolated Stems
            </span>
          </div>

          <div className="mb-3 flex items-center gap-2">
            <button
              type="button"
              onClick={onTogglePlay}
              className="flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md bg-[#22D3EE] px-4 py-2 text-xs font-semibold text-[#090C11] transition-colors hover:bg-[#38E1FA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22D3EE]"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {isPlaying ? 'Pause Audio' : 'Play Stereo Mix'}
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Upload stereo audio file"
              className="flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[#1F2937] bg-[#0B1018] px-3 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#334155] hover:text-[#E6EDF5]"
            >
              <Upload className="h-3.5 w-3.5" />
              File
            </button>

            <button
              type="button"
              onClick={() => void onEnableMic()}
              aria-label="Use live microphone stereo input"
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-md border px-3 py-2 text-xs font-medium transition-colors ${
                audioSourceKind === 'mic'
                  ? 'border-[#22D3EE] bg-[#22D3EE]/10 text-[#22D3EE]'
                  : 'border-[#1F2937] bg-[#0B1018] text-[#CBD5E1] hover:border-[#334155] hover:text-[#E6EDF5]'
              }`}
            >
              <Mic className="h-3.5 w-3.5" />
              Mic
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onUploadFile(f);
                e.target.value = '';
              }}
            />
          </div>

          {audioError ? (
            <p role="alert" className="mb-3 text-xs text-rose-400">
              {audioError}
            </p>
          ) : null}

          {audioSourceKind === 'file' && uploadedFileName ? (
            <div className="mb-3 border-b border-[#1F2937] pb-2.5 text-xs text-[#CBD5E1]">
              Active file: <span className="font-mono text-[#22D3EE]">{uploadedFileName}</span>
            </div>
          ) : null}

          {/* Built-in mixed stereo synthesis tracks */}
          <div className="mb-3 grid grid-cols-1 gap-1.5">
            {BUILT_IN_TRACKS.map((t) => {
              const selected = audioSourceKind === 'synth' && trackId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onTrackChange(t.id)}
                  className={`flex w-full items-center justify-between rounded-md border px-3 py-2 text-left transition-colors ${
                    selected
                      ? 'border-[#22D3EE]/70 bg-[#22D3EE]/10 text-[#E6EDF5]'
                      : 'border-[#1F2937] bg-[#0B1018] text-[#94A3B8] hover:border-[#334155] hover:text-[#E6EDF5]'
                  }`}
                >
                  <div className="min-w-0 pr-2">
                    <div className="truncate text-xs font-semibold">{t.title}</div>
                    <div className="truncate text-[11px] text-[#64748B]">
                      {t.stereoProfile}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#8B98AB]">
                    {t.bpm} BPM
                  </span>
                </button>
              );
            })}
          </div>

          {/* Volume + Live Stereo Correlation Meter */}
          <div className="space-y-2.5 border-t border-[#1F2937] pt-3">
            <div className="flex items-center gap-2.5">
              <Volume2 className="h-3.5 w-3.5 shrink-0 text-[#8B98AB]" />
              <label htmlFor="master-volume" className="text-xs text-[#8B98AB]">
                Gain
              </label>
              <input
                id="master-volume"
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                className="h-1.5 flex-1 cursor-pointer"
              />
              <span className="w-9 text-right font-mono text-xs tabular-nums text-[#CBD5E1]">
                {Math.round(volume * 100)}%
              </span>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-[11px] text-[#8B98AB]">
                <span>Phase Correlation (r)</span>
                <span className="font-mono tabular-nums text-[#E6EDF5]">
                  {liveFeature.phaseCoherence >= 0 ? '+' : ''}
                  {liveFeature.phaseCoherence.toFixed(2)}
                </span>
              </div>
              <div className="relative h-2 w-full overflow-hidden rounded-sm bg-[#090C11]">
                <div
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 left-1/2 w-[1px] bg-[#334155]"
                />
                <div
                  className="absolute top-0 bottom-0 bg-[#22D3EE] transition-transform duration-150"
                  style={{
                    left: `${Math.min(50, ((liveFeature.phaseCoherence + 1) / 2) * 100)}%`,
                    width: `${Math.abs(liveFeature.phaseCoherence) * 50}%`,
                  }}
                />
              </div>
              <div className="mt-1 flex justify-between font-mono text-[10px] text-[#64748B]">
                <span>-1.0 Out</span>
                <span>0.0 Wide</span>
                <span>+1.0 Mono</span>
              </div>
            </div>
          </div>
        </section>

        {/* Reference Suite Presets */}
        <section className="rounded-lg border border-[#1F2937] bg-[#10151E] p-4">
          <h2 className="mb-2.5 text-sm font-semibold text-[#E6EDF5]">
            Reference Suite Presets
          </h2>
          <div className="grid grid-cols-2 gap-2">
            {SUITE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onLayersChange(applySuitePreset(preset))}
                className="truncate rounded-md border border-[#1F2937] bg-[#0B1018] px-3 py-2 text-left text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#22D3EE]/60 hover:text-[#E6EDF5]"
                title={preset.description}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </section>

        {/* 6 Novel Mixed-Stereo Visualization Methods Stack */}
        <section className="rounded-lg border border-[#1F2937] bg-[#10151E] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#E6EDF5]">
              Visualization Suite Stack
            </h2>
            <span className="font-mono text-xs tabular-nums text-[#8B98AB]">
              {activeLayers.length} / 4 active
            </span>
          </div>

          <div className="divide-y divide-[#1F2937]">
            {VISUALIZATION_METHODS.map((method) => {
              const cfg = layers.find((l) => l.methodId === method.id)!;
              const isExpanded = expandedMethod === method.id;
              const atCap = !cfg.enabled && activeLayers.length >= 4;

              return (
                <div key={method.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={cfg.enabled}
                        disabled={atCap}
                        onChange={() => toggleMethod(method.id)}
                        className="h-4 w-4 shrink-0 rounded border-[#334155] bg-[#090C11] accent-[#22D3EE]"
                      />
                      <span className="min-w-0">
                        <span
                          className={`block truncate text-xs font-semibold ${
                            cfg.enabled ? 'text-[#E6EDF5]' : 'text-[#8B98AB]'
                          }`}
                        >
                          {method.shortName}
                        </span>
                        <span className="block truncate font-mono text-[10px] text-[#64748B]">
                          {cfg.zone} · {cfg.blendMode === 'lighter' ? 'additive' : cfg.blendMode} ·{' '}
                          {Math.round(cfg.opacity * 100)}%
                        </span>
                      </span>
                    </label>

                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      aria-label={`Configure ${method.shortName}`}
                      onClick={() =>
                        setExpandedMethod(isExpanded ? null : method.id)
                      }
                      className={`shrink-0 rounded p-1.5 text-[#8B98AB] transition-colors hover:bg-[#192231] hover:text-[#E6EDF5] ${
                        isExpanded ? 'bg-[#192231] text-[#22D3EE]' : ''
                      }`}
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {isExpanded ? (
                    <div className="mt-2.5 space-y-2.5 rounded-md bg-[#0B1018] p-3">
                      <p className="text-[11px] leading-relaxed text-[#94A3B8]">
                        {method.tagline}
                      </p>

                      {/* Spatial Zone */}
                      <div>
                        <div className="mb-1 text-[11px] text-[#8B98AB]">Spatial Zone</div>
                        <div className="grid grid-cols-4 gap-1">
                          {(['full', 'center', 'perimeter', 'horizon'] as SpatialZone[]).map(
                            (zone) => (
                              <button
                                key={zone}
                                type="button"
                                onClick={() => updateLayer(method.id, { zone })}
                                className={`rounded px-1.5 py-1 text-[11px] font-medium capitalize transition-colors ${
                                  cfg.zone === zone
                                    ? 'bg-[#22D3EE] text-[#090C11]'
                                    : 'bg-[#131A26] text-[#94A3B8] hover:text-[#E6EDF5]'
                                }`}
                              >
                                {zone}
                              </button>
                            ),
                          )}
                        </div>
                      </div>

                      {/* Blend Mode */}
                      <div>
                        <div className="mb-1 text-[11px] text-[#8B98AB]">Blend Mode</div>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              { id: 'screen', label: 'Screen' },
                              { id: 'source-over', label: 'Normal' },
                              { id: 'lighter', label: 'Additive' },
                            ] as { id: BlendMode; label: string }[]
                          ).map((bm) => (
                            <button
                              key={bm.id}
                              type="button"
                              onClick={() => updateLayer(method.id, { blendMode: bm.id })}
                              className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                                cfg.blendMode === bm.id
                                  ? 'bg-[#22D3EE] text-[#090C11]'
                                  : 'bg-[#131A26] text-[#94A3B8] hover:text-[#E6EDF5]'
                              }`}
                            >
                              {bm.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Opacity & Sensitivity */}
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <label
                            htmlFor={`op-${method.id}`}
                            className="w-16 text-[11px] text-[#8B98AB]"
                          >
                            Opacity
                          </label>
                          <input
                            id={`op-${method.id}`}
                            type="range"
                            min="0.15"
                            max="1"
                            step="0.01"
                            value={cfg.opacity}
                            onChange={(e) =>
                              updateLayer(method.id, { opacity: Number(e.target.value) })
                            }
                            className="h-1.5 flex-1 cursor-pointer"
                          />
                          <span className="w-9 text-right font-mono text-[11px] tabular-nums text-[#E6EDF5]">
                            {Math.round(cfg.opacity * 100)}%
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <label
                            htmlFor={`sens-${method.id}`}
                            className="w-16 text-[11px] text-[#8B98AB]"
                          >
                            Gain
                          </label>
                          <input
                            id={`sens-${method.id}`}
                            type="range"
                            min="0.4"
                            max="1.8"
                            step="0.05"
                            value={cfg.sensitivity}
                            onChange={(e) =>
                              updateLayer(method.id, {
                                sensitivity: Number(e.target.value),
                              })
                            }
                            className="h-1.5 flex-1 cursor-pointer"
                          />
                          <span className="w-9 text-right font-mono text-[11px] tabular-nums text-[#E6EDF5]">
                            {cfg.sensitivity.toFixed(2)}×
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      </aside>

      {/* Main Stage & Live Chemistry Column */}
      <main className="order-1 flex min-w-0 flex-col gap-4 lg:order-2">
        {/* Stage Canvas Container */}
        <section className="overflow-hidden rounded-lg border border-[#1F2937] bg-[#10151E]">
          {/* Stage Top Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1F2937] px-4 py-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
              <span className="font-semibold text-[#E6EDF5]">
                {audioSourceKind === 'file' && uploadedFileName
                  ? uploadedFileName
                  : audioSourceKind === 'mic'
                    ? 'Live Stereo Input'
                    : activeTrack.title}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Centroid {Math.round(liveFeature.centroidHz)} Hz
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Width {Math.round(liveFeature.stereoWidth * 100)}%
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Flux {Math.round(liveFeature.spectralFlux * 100)}%
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-pressed={showReticle}
                onClick={() => setShowReticle((v) => !v)}
                className={`flex items-center gap-1 whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  showReticle
                    ? 'bg-[#192231] text-[#22D3EE]'
                    : 'text-[#8B98AB] hover:text-[#E6EDF5]'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" />
                Reticle
              </button>
              <button
                type="button"
                aria-pressed={splitInspect}
                onClick={() => setSplitInspect((v) => !v)}
                className={`flex items-center gap-1 whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  splitInspect
                    ? 'bg-[#192231] text-[#22D3EE]'
                    : 'text-[#8B98AB] hover:text-[#E6EDF5]'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" />
                Split Layers
              </button>
              <button
                type="button"
                aria-pressed={visualPaused}
                onClick={() => setVisualPaused((v) => !v)}
                className={`whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  visualPaused
                    ? 'bg-[#192231] text-amber-400'
                    : 'text-[#8B98AB] hover:text-[#E6EDF5]'
                }`}
              >
                {visualPaused ? 'Resume Frame' : 'Freeze Frame'}
              </button>
            </div>
          </div>

          {/* Primary Visualization Viewport */}
          <div className="relative aspect-[16/9] max-h-[420px] w-full bg-[#090C11]">
            <canvas
              ref={canvasRef}
              width={960}
              height={540}
              data-testid="visualizer-canvas"
              data-active-layers={activeLayers.length}
              data-verdict={evaluation.verdict}
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                setHoverCoord({
                  x: Math.round(((e.clientX - rect.left) / rect.width) * 100),
                  y: Math.round(((e.clientY - rect.top) / rect.height) * 100),
                });
              }}
              onMouseLeave={() => setHoverCoord(null)}
              className="block h-full w-full cursor-crosshair"
            />

            {activeLayers.length === 0 ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <p className="text-sm text-[#8B98AB]">
                  Enable at least one visualization method on the left to inspect stereo optics.
                </p>
              </div>
            ) : null}

            {/* Subtle top-left active layer legend */}
            <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-[#CBD5E1]/85">
              {activeLayers.map((l) => (
                <span key={l.methodId}>
                  {METHOD_BY_ID[l.methodId].shortName} ({l.zone})
                </span>
              ))}
            </div>

            {hoverCoord ? (
              <div className="pointer-events-none absolute right-3 bottom-3 font-mono text-[11px] tabular-nums text-[#8B98AB]">
                X {hoverCoord.x}% · Y {hoverCoord.y}%
              </div>
            ) : null}
          </div>

          {/* Inline Trial Recording Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              captureCurrentTrial();
            }}
            className="flex flex-col gap-2.5 border-t border-[#1F2937] bg-[#0B1018] px-4 py-3 sm:flex-row sm:items-center"
          >
            <input
              type="text"
              value={trialTitle}
              onChange={(e) => setTrialTitle(e.target.value)}
              placeholder="Trial label (optional)"
              aria-label="Trial label"
              className="w-full rounded-md border border-[#1F2937] bg-[#10151E] px-3 py-1.5 text-xs text-[#E6EDF5] placeholder-[#64748B] focus:border-[#22D3EE] focus:outline-none sm:w-48"
            />
            <input
              type="text"
              value={trialHypothesis}
              onChange={(e) => setTrialHypothesis(e.target.value)}
              placeholder="Hypothesis or observation note..."
              aria-label="Experiment hypothesis"
              className="w-full flex-1 rounded-md border border-[#1F2937] bg-[#10151E] px-3 py-1.5 text-xs text-[#E6EDF5] placeholder-[#64748B] focus:border-[#22D3EE] focus:outline-none"
            />
            <button
              type="submit"
              className="shrink-0 whitespace-nowrap rounded-md border border-[#22D3EE]/70 bg-[#22D3EE]/12 px-4 py-1.5 text-xs font-semibold text-[#22D3EE] transition-colors hover:bg-[#22D3EE] hover:text-[#090C11]"
            >
              Log to Ledger
            </button>
          </form>

          {lastRecordedMessage ? (
            <div
              role="status"
              className="border-t border-[#1F2937] bg-[#0E1621] px-4 py-2 font-mono text-xs text-emerald-400"
            >
              {lastRecordedMessage}
            </div>
          ) : null}
        </section>

        {/* Live Suite Chemistry vs Visual Mud Evaluation Panel */}
        <section className="rounded-lg border border-[#1F2937] bg-[#10151E] p-5">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3 border-b border-[#1F2937] pb-4">
            <div>
              <h2 className="text-base font-semibold text-[#E6EDF5]">
                Suite Chemistry vs. Visual Mud Evaluation
              </h2>
              <p className="mt-0.5 text-xs text-[#8B98AB]">
                Real-time feature orthogonality, spatial zone collision, and live rendered pixel telemetry.
              </p>
            </div>
            <div
              data-testid="live-verdict"
              className={`font-mono text-sm font-semibold ${VERDICT_TONE[evaluation.verdict]}`}
            >
              {evaluation.verdictGlyph} {evaluation.verdictLabel}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-[1fr_228px] md:items-center">
            <div className="space-y-4">
              {/* Primary KPI Numbers */}
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <div className="text-xs text-[#8B98AB]">Quality Score</div>
                  <div
                    data-testid="live-quality-score"
                    className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#E6EDF5]"
                  >
                    {evaluation.qualityScore.toFixed(1)}
                    <span className="ml-1 text-xs font-normal text-[#64748B]">/100</span>
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#8B98AB]">Visual Mud</div>
                  <div
                    data-testid="live-mud-index"
                    className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                      evaluation.visualMudIndex > 52
                        ? 'text-rose-400'
                        : evaluation.visualMudIndex > 34
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                    }`}
                  >
                    {evaluation.visualMudIndex.toFixed(1)}
                    <span className="ml-1 text-xs font-normal text-[#64748B]">%</span>
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#8B98AB]">Pixel Occupancy</div>
                  <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#E6EDF5]">
                    {Math.round(liveTelemetry.occupancy * 100)}
                    <span className="ml-1 text-xs font-normal text-[#64748B]">%</span>
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#8B98AB]">Chromatic Wash</div>
                  <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#E6EDF5]">
                    {Math.round(liveTelemetry.chromaticMudRatio * 100)}
                    <span className="ml-1 text-xs font-normal text-[#64748B]">%</span>
                  </div>
                </div>
              </div>

              {/* Diagnostic Findings */}
              <div className="border-t border-[#1F2937] pt-3.5">
                <div className="mb-1.5 text-xs font-semibold text-[#CBD5E1]">
                  Diagnostic Findings
                </div>
                <ul className="space-y-1.5 text-xs leading-relaxed text-[#94A3B8]">
                  {evaluation.findings.map((finding, idx) => (
                    <li key={idx}>{finding}</li>
                  ))}
                </ul>
              </div>

              {/* 6-Channel Mixed-Stereo Feature Telemetry Bars */}
              <div className="border-t border-[#1F2937] pt-3.5">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#CBD5E1]">
                    Mixed-Stereo Feature Channels
                  </span>
                  <span className="font-mono text-[11px] text-[#64748B]">
                    L/R Bus Extraction
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-x-5 gap-y-2 sm:grid-cols-3">
                  {[
                    { label: 'Stereo Width', val: liveFeature.stereoWidth },
                    { label: 'Spectral Flux', val: liveFeature.spectralFlux },
                    { label: 'Wiener Flatness', val: liveFeature.spectralFlatness },
                    { label: 'Chroma Tension', val: liveFeature.chromaTension },
                    { label: 'Sub-Bass (20-90Hz)', val: liveFeature.subBass },
                    { label: 'Air Shimmer', val: liveFeature.airShimmer },
                  ].map((ch) => (
                    <div key={ch.label}>
                      <div className="mb-1 flex justify-between text-[11px]">
                        <span className="text-[#8B98AB]">{ch.label}</span>
                        <span className="font-mono tabular-nums text-[#E6EDF5]">
                          {Math.round(ch.val * 100)}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-sm bg-[#090C11]">
                        <div
                          className="h-full bg-[#22D3EE]"
                          style={{ width: `${Math.round(ch.val * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* 5-Axis Radar Chart */}
            <div className="flex flex-col items-center border-t border-[#1F2937] pt-4 md:border-t-0 md:border-l md:pt-0 md:pl-5">
              <ChemistryRadar breakdown={evaluation.breakdown} size={214} />
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
