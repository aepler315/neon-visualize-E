import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Play, Square } from 'lucide-react';
import { QualityMudScatterChart } from './ChemistryRadar';
import {
  generateSweepCandidates,
  runDeterministicTrial,
} from '../engine/experimentRunner';
import { BUILT_IN_TRACKS, METHOD_BY_ID } from '../engine/methods';
import {
  createStereoFeatureState,
  extractStereoFeatures,
  synthesizeDeterministicStereoBuffers,
} from '../engine/stereoFeatures';
import {
  createVisualizerRuntimeState,
  renderSuiteFrame,
  renderSuiteThumbnail,
} from '../engine/visualizers';
import type {
  BuiltInTrackId,
  ExperimentRecord,
  LayerConfig,
  SweepConfig,
  SweepStrategy,
} from '../types/lab';

interface ExperimentsViewProps {
  records: ExperimentRecord[];
  defaultTrackId: BuiltInTrackId;
  seedParentRecord?: ExperimentRecord | null;
  onClearSeedParent: () => void;
  onAppendTrial: (record: ExperimentRecord) => void;
  onLoadLayersToStage: (layers: LayerConfig[], trackId: BuiltInTrackId) => void;
}

const STRATEGIES: {
  id: SweepStrategy;
  label: string;
  description: string;
}[] = [
  {
    id: 'evolutionary',
    label: 'Evolutionary Discovery',
    description:
      'Mutates top-scoring suites across method combinations, spatial zones, and gains to climb toward higher suite chemistry.',
  },
  {
    id: 'pairwise',
    label: 'Pairwise Sweep',
    description:
      'Systematically tests distinct 2-method pairs across mixed-stereo channels and varied spatial zones.',
  },
  {
    id: 'triad',
    label: 'Triad Explorer',
    description:
      'Evaluates 3-method architectures balancing low-frequency structure, harmonic core, and transient framing.',
  },
  {
    id: 'mud-boundary',
    label: 'Mud Boundary Probe',
    description:
      'Ramps layer density, full-frame overlap, and additive gain from 2 to 4 layers to map the exact onset of visual mud.',
  },
];

const VERDICT_TONE: Record<ExperimentRecord['evaluation']['verdict'], string> = {
  'high-chemistry': 'text-emerald-400',
  balanced: 'text-cyan-400',
  crowded: 'text-amber-400',
  'visual-mud': 'text-rose-400',
};

export const ExperimentsView: React.FC<ExperimentsViewProps> = ({
  records,
  defaultTrackId,
  seedParentRecord,
  onClearSeedParent,
  onAppendTrial,
  onLoadLayersToStage,
}) => {
  const [strategy, setStrategy] = useState<SweepStrategy>('evolutionary');
  const [trackId, setTrackId] = useState<BuiltInTrackId>(defaultTrackId);
  const [trialCount, setTrialCount] = useState(8);
  const [mutationRate, setMutationRate] = useState(0.48);
  const [exploreBlends, setExploreBlends] = useState(true);
  const [hypothesis, setHypothesis] = useState('');

  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });
  const [runRecords, setRunRecords] = useState<ExperimentRecord[]>([]);
  const [activeCandidateLabel, setActiveCandidateLabel] = useState<string>(
    'Ready to run open-ended sweep',
  );
  const [selectedScatterId, setSelectedScatterId] = useState<string | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cancelRef = useRef(false);
  const runCounterRef = useRef(1);

  useEffect(() => {
    if (seedParentRecord) {
      setStrategy('evolutionary');
      setHypothesis(
        `Branching evolutionary mutations from "${seedParentRecord.title}" (Score ${seedParentRecord.evaluation.qualityScore.toFixed(1)}).`,
      );
    }
  }, [seedParentRecord]);

  useEffect(() => {
    return () => {
      cancelRef.current = true;
    };
  }, []);

  const startExperimentSweep = async () => {
    cancelRef.current = false;
    setIsRunning(true);
    setRunRecords([]);
    setProgress({ done: 0, total: trialCount });

    const config: SweepConfig = {
      strategy,
      trialCount,
      trackId,
      mutationRate,
      exploreBlends,
      hypothesis,
    };

    const seedBase = Date.now() % 100000 + runCounterRef.current * 97;
    runCounterRef.current++;

    const parentSource = seedParentRecord
      ? [seedParentRecord, ...records]
      : records;
    const candidates = generateSweepCandidates(config, parentSource, seedBase);

    const previewCanvas = previewCanvasRef.current;
    const previewCtx = previewCanvas?.getContext('2d') ?? null;

    for (let i = 0; i < candidates.length; i++) {
      if (cancelRef.current) break;

      const cand = candidates[i];
      setActiveCandidateLabel(`Evaluating ${i + 1}/${candidates.length}: ${cand.title}`);

      // Sample deterministic mixed-stereo feature frame for visual render + thumbnail
      const featState = createStereoFeatureState();
      const sliceTime = 0.8 + i * 0.45;
      const buffers = synthesizeDeterministicStereoBuffers(trackId, sliceTime);
      const feat = extractStereoFeatures(buffers, featState, sliceTime);

      if (previewCanvas && previewCtx) {
        const runtime = createVisualizerRuntimeState();
        previewCtx.fillStyle = '#090C11';
        previewCtx.fillRect(0, 0, previewCanvas.width, previewCanvas.height);
        for (let step = 0; step < 5; step++) {
          renderSuiteFrame(
            previewCtx,
            previewCanvas.width,
            previewCanvas.height,
            cand.layers,
            feat,
            runtime,
            sliceTime + step * 0.08,
            { showReticle: true, splitInspect: false },
          );
        }
      }

      const thumb = renderSuiteThumbnail(cand.layers, feat, sliceTime);
      const trial = runDeterministicTrial(cand, trackId, {
        id: `exp-${Date.now()}-${i}-${Math.floor(Math.random() * 1000)}`,
        source: 'sweep',
        strategy,
        thumbnailDataUrl: thumb,
      });

      onAppendTrial(trial);
      setRunRecords((prev) => [trial, ...prev]);
      setProgress({ done: i + 1, total: candidates.length });
      setSelectedScatterId(trial.id);

      // Brief visual cadence delay so each trial is observable on the live sweep stage
      await new Promise((resolve) => window.setTimeout(resolve, 160));
    }

    setActiveCandidateLabel(
      cancelRef.current
        ? 'Sweep halted — completed trials saved to Ledger'
        : `Completed ${candidates.length} trials — all scores recorded to Ledger`,
    );
    setIsRunning(false);
    if (seedParentRecord) {
      onClearSeedParent();
    }
  };

  const stopSweep = () => {
    cancelRef.current = true;
  };

  const runHighlightIds = new Set(runRecords.map((r) => r.id));
  const bestInRun =
    runRecords.length > 0
      ? runRecords.reduce((best, cur) =>
          cur.evaluation.qualityScore > best.evaluation.qualityScore ? cur : best,
        )
      : null;
  const muddiestInRun =
    runRecords.length > 0
      ? runRecords.reduce((worst, cur) =>
          cur.evaluation.visualMudIndex > worst.evaluation.visualMudIndex ? cur : worst,
        )
      : null;

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6">
      <div className="border-b border-[#1F2937] pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-[#E6EDF5]">
          Open-Ended Experiment Runner
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-[#8B98AB]">
          Autonomously explore novel combinations of mixed-stereo visualizers, spatial zones, and blend modes. Each trial renders, scores suite chemistry versus visual mud, and appends permanently to the Experiment Ledger.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[360px_1fr] lg:items-start">
        {/* Experiment Sweep Configuration */}
        <aside className="rounded-lg border border-[#1F2937] bg-[#10151E] p-5">
          <h2 className="mb-3 text-sm font-semibold text-[#E6EDF5]">
            Sweep Protocol
          </h2>

          {seedParentRecord ? (
            <div className="mb-4 flex items-center justify-between rounded-md border border-[#22D3EE]/50 bg-[#22D3EE]/10 px-3 py-2 text-xs">
              <div className="min-w-0 pr-2">
                <div className="text-[11px] text-[#22D3EE]">Mutating From Parent</div>
                <div className="truncate font-semibold text-[#E6EDF5]">
                  {seedParentRecord.title}
                </div>
              </div>
              <button
                type="button"
                onClick={onClearSeedParent}
                className="shrink-0 text-xs text-[#94A3B8] hover:text-[#E6EDF5]"
              >
                Clear
              </button>
            </div>
          ) : null}

          <div className="space-y-4">
            {/* Strategy Selection */}
            <div>
              <div className="mb-1.5 text-xs font-medium text-[#CBD5E1]">
                Exploration Strategy
              </div>
              <div className="space-y-1.5">
                {STRATEGIES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    disabled={isRunning}
                    onClick={() => setStrategy(s.id)}
                    className={`w-full rounded-md border px-3 py-2.5 text-left transition-colors ${
                      strategy === s.id
                        ? 'border-[#22D3EE] bg-[#22D3EE]/10 text-[#E6EDF5]'
                        : 'border-[#1F2937] bg-[#0B1018] text-[#94A3B8] hover:border-[#334155] hover:text-[#E6EDF5]'
                    }`}
                  >
                    <div className="text-xs font-semibold">{s.label}</div>
                    <div className="mt-0.5 text-[11px] leading-snug text-[#8B98AB]">
                      {s.description}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Target Audio Mix */}
            <div>
              <label
                htmlFor="sweep-track"
                className="mb-1.5 block text-xs font-medium text-[#CBD5E1]"
              >
                Mixed-Stereo Audio Stimulus
              </label>
              <select
                id="sweep-track"
                disabled={isRunning}
                value={trackId}
                onChange={(e) => setTrackId(e.target.value as BuiltInTrackId)}
                className="w-full rounded-md border border-[#1F2937] bg-[#0B1018] px-3 py-2 text-xs text-[#E6EDF5] focus:border-[#22D3EE] focus:outline-none"
              >
                {BUILT_IN_TRACKS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} — {t.bpm} BPM
                  </option>
                ))}
              </select>
            </div>

            {/* Trial Count */}
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <label htmlFor="trial-count" className="font-medium text-[#CBD5E1]">
                  Trials in Run
                </label>
                <span className="font-mono tabular-nums text-[#22D3EE]">
                  {trialCount} trials
                </span>
              </div>
              <input
                id="trial-count"
                type="range"
                min="4"
                max="24"
                step="1"
                disabled={isRunning}
                value={trialCount}
                onChange={(e) => setTrialCount(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer"
              />
            </div>

            {/* Mutation Rate */}
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <label htmlFor="mutation-rate" className="font-medium text-[#CBD5E1]">
                  Mutation Intensity
                </label>
                <span className="font-mono tabular-nums text-[#E6EDF5]">
                  {Math.round(mutationRate * 100)}%
                </span>
              </div>
              <input
                id="mutation-rate"
                type="range"
                min="0.15"
                max="0.85"
                step="0.05"
                disabled={isRunning}
                value={mutationRate}
                onChange={(e) => setMutationRate(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer"
              />
            </div>

            {/* Blend Mode Exploration */}
            <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[#CBD5E1]">
              <input
                type="checkbox"
                checked={exploreBlends}
                disabled={isRunning}
                onChange={(e) => setExploreBlends(e.target.checked)}
                className="h-4 w-4 rounded border-[#334155] bg-[#090C11] accent-[#22D3EE]"
              />
              Explore blend modes (Screen, Normal, Additive)
            </label>

            {/* Hypothesis Input */}
            <div>
              <label
                htmlFor="sweep-hypothesis"
                className="mb-1.5 block text-xs font-medium text-[#CBD5E1]"
              >
                Research Hypothesis (optional)
              </label>
              <textarea
                id="sweep-hypothesis"
                rows={2}
                disabled={isRunning}
                value={hypothesis}
                onChange={(e) => setHypothesis(e.target.value)}
                placeholder="e.g., Does keeping Moiré below 45% opacity prevent mud on high-flux breaks?"
                className="w-full rounded-md border border-[#1F2937] bg-[#0B1018] px-3 py-2 text-xs text-[#E6EDF5] placeholder-[#64748B] focus:border-[#22D3EE] focus:outline-none"
              />
            </div>

            {/* Run / Stop Button */}
            {isRunning ? (
              <button
                type="button"
                onClick={stopSweep}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-rose-500/60 bg-rose-500/15 px-4 py-2.5 text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/25"
              >
                <Square className="h-3.5 w-3.5" />
                Stop Experiment Run ({progress.done}/{progress.total})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startExperimentSweep()}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[#22D3EE] px-4 py-2.5 text-xs font-semibold text-[#090C11] transition-colors hover:bg-[#38E1FA]"
              >
                <Play className="h-3.5 w-3.5" />
                Start Experiment Run
              </button>
            )}
          </div>
        </aside>

        {/* Live Sweep Execution & Trajectory Column */}
        <section className="flex min-w-0 flex-col gap-5">
          {/* Top Row: Live Candidate Preview + Quality vs Mud Trajectory */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[320px_1fr]">
            <div className="overflow-hidden rounded-lg border border-[#1F2937] bg-[#10151E]">
              <div className="border-b border-[#1F2937] px-4 py-2.5 text-xs font-semibold text-[#E6EDF5]">
                Candidate Optical Probe
              </div>
              <div className="aspect-[16/9] w-full bg-[#090C11]">
                <canvas
                  ref={previewCanvasRef}
                  width={480}
                  height={270}
                  className="block h-full w-full"
                />
              </div>
              <div className="border-t border-[#1F2937] px-4 py-3">
                <div className="truncate font-mono text-[11px] text-[#CBD5E1]">
                  {activeCandidateLabel}
                </div>
                {progress.total > 0 ? (
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-sm bg-[#090C11]">
                    <div
                      className="h-full bg-[#22D3EE] transition-all duration-150"
                      style={{
                        width: `${Math.round((progress.done / progress.total) * 100)}%`,
                      }}
                    />
                  </div>
                ) : null}
              </div>
            </div>

            <div className="rounded-lg border border-[#1F2937] bg-[#10151E] p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#E6EDF5]">
                  Quality Score vs. Visual Mud Frontier
                </h2>
                <span className="font-mono text-xs tabular-nums text-[#8B98AB]">
                  {runRecords.length > 0
                    ? `${runRecords.length} in current run · ${records.length} total`
                    : `${records.length} logged trials`}
                </span>
              </div>
              <QualityMudScatterChart
                records={records}
                highlightedIds={runRecords.length > 0 ? runHighlightIds : undefined}
                selectedId={selectedScatterId}
                onSelectRecord={(rec) => setSelectedScatterId(rec.id)}
              />
            </div>
          </div>

          {/* Summary Strip for Current Run */}
          {runRecords.length > 0 && bestInRun && muddiestInRun ? (
            <div className="grid grid-cols-1 gap-4 rounded-lg border border-[#1F2937] bg-[#10151E] p-4 sm:grid-cols-3">
              <div>
                <div className="text-xs text-[#8B98AB]">Top Chemistry Discovered</div>
                <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-emerald-400">
                  {bestInRun.evaluation.qualityScore.toFixed(1)}
                  <span className="ml-1.5 text-xs font-normal text-[#8B98AB]">
                    Mud {bestInRun.evaluation.visualMudIndex.toFixed(1)}%
                  </span>
                </div>
                <div className="mt-0.5 truncate text-xs text-[#CBD5E1]">
                  {bestInRun.title}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#8B98AB]">Highest Mud Stress Observed</div>
                <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-rose-400">
                  {muddiestInRun.evaluation.visualMudIndex.toFixed(1)}%
                  <span className="ml-1.5 text-xs font-normal text-[#8B98AB]">
                    Score {muddiestInRun.evaluation.qualityScore.toFixed(1)}
                  </span>
                </div>
                <div className="mt-0.5 truncate text-xs text-[#CBD5E1]">
                  {muddiestInRun.title}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#8B98AB]">Mean Run Quality</div>
                <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#E6EDF5]">
                  {(
                    runRecords.reduce((s, r) => s + r.evaluation.qualityScore, 0) /
                    runRecords.length
                  ).toFixed(1)}
                  <span className="ml-1.5 text-xs font-normal text-[#8B98AB]">
                    / 100
                  </span>
                </div>
                <div className="mt-0.5 text-xs text-[#8B98AB]">
                  {
                    runRecords.filter((r) => r.evaluation.verdict === 'high-chemistry')
                      .length
                  }{' '}
                  high-chemistry suites found
                </div>
              </div>
            </div>
          ) : null}

          {/* Live Recorded Trial Results Table */}
          <div className="rounded-lg border border-[#1F2937] bg-[#10151E] p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#E6EDF5]">
                Current Run Trial Log
              </h2>
              <span className="font-mono text-xs tabular-nums text-[#8B98AB]">
                {runRecords.length} recorded this session
              </span>
            </div>

            {runRecords.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#8B98AB]">
                Configure a sweep strategy on the left and click Start Experiment Run to evaluate and record novel visualization suites.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[660px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#1F2937] text-[#8B98AB]">
                      <th className="py-2 pr-3 font-medium">Preview</th>
                      <th className="py-2 pr-3 font-medium">Suite Configuration</th>
                      <th className="py-2 pr-3 font-medium text-right">Quality</th>
                      <th className="py-2 pr-3 font-medium text-right">Visual Mud</th>
                      <th className="py-2 pr-3 font-medium">Verdict</th>
                      <th className="py-2 font-medium text-right">Stage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1F2937]">
                    {runRecords.map((rec) => {
                      const activeMethods = rec.layers.filter((l) => l.enabled);
                      return (
                        <tr
                          key={rec.id}
                          className="hover:bg-[#141B26]"
                        >
                          <td className="py-2 pr-3">
                            {rec.thumbnailDataUrl ? (
                              <img
                                src={rec.thumbnailDataUrl}
                                alt={`Optical preview for ${rec.title}`}
                                className="h-10 w-[72px] rounded-sm border border-[#1F2937] bg-[#090C11] object-cover"
                              />
                            ) : (
                              <div className="h-10 w-[72px] rounded-sm border border-[#1F2937] bg-[#090C11]" />
                            )}
                          </td>
                          <td className="py-2 pr-3">
                            <div className="font-semibold text-[#E6EDF5]">
                              {rec.title}
                            </div>
                            <div className="mt-0.5 font-mono text-[11px] text-[#8B98AB]">
                              {activeMethods
                                .map(
                                  (l) =>
                                    `${METHOD_BY_ID[l.methodId].shortName} (${l.zone})`,
                                )
                                .join(' · ')}
                            </div>
                          </td>
                          <td className="py-2 pr-3 text-right font-mono font-semibold tabular-nums text-[#E6EDF5]">
                            {rec.evaluation.qualityScore.toFixed(1)}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums text-[#CBD5E1]">
                            {rec.evaluation.visualMudIndex.toFixed(1)}%
                          </td>
                          <td
                            className={`py-2 pr-3 font-mono font-medium whitespace-nowrap ${VERDICT_TONE[rec.evaluation.verdict]}`}
                          >
                            {rec.evaluation.verdictGlyph} {rec.evaluation.verdictLabel}
                          </td>
                          <td className="py-2 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                onLoadLayersToStage(
                                  rec.layers,
                                  (rec.trackId as BuiltInTrackId) || defaultTrackId,
                                )
                              }
                              className="inline-flex items-center gap-1 whitespace-nowrap rounded px-2 py-1 text-xs font-medium text-[#22D3EE] hover:bg-[#192231]"
                            >
                              Load
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
