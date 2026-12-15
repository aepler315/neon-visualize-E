import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Download, GitBranch, RotateCcw, Trash2 } from 'lucide-react';
import { ChemistryRadar } from './ChemistryRadar';
import { experimentsToCsv } from '../engine/experimentRunner';
import { METHOD_BY_ID } from '../engine/methods';
import type {
  BuiltInTrackId,
  ChemistryVerdict,
  ExperimentRecord,
  LayerConfig,
} from '../types/lab';

interface LedgerViewProps {
  records: ExperimentRecord[];
  onDeleteRecord: (id: string) => void;
  onResetBaselines: () => void;
  onLoadLayersToStage: (layers: LayerConfig[], trackId: BuiltInTrackId) => void;
  onMutateRecord: (record: ExperimentRecord) => void;
}

type SortKey = 'newest' | 'quality-desc' | 'mud-asc' | 'mud-desc';
type FilterVerdict = 'all' | ChemistryVerdict;

const VERDICT_TONE: Record<ChemistryVerdict, string> = {
  'high-chemistry': 'text-emerald-400',
  balanced: 'text-cyan-400',
  crowded: 'text-amber-400',
  'visual-mud': 'text-rose-400',
};

function triggerDownload(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const LedgerView: React.FC<LedgerViewProps> = ({
  records,
  onDeleteRecord,
  onResetBaselines,
  onLoadLayersToStage,
  onMutateRecord,
}) => {
  const [filterVerdict, setFilterVerdict] = useState<FilterVerdict>('all');
  const [sortBy, setSortBy] = useState<SortKey>('newest');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(
    records[0]?.id ?? null,
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = records.filter((rec) => {
      if (filterVerdict !== 'all' && rec.evaluation.verdict !== filterVerdict) {
        return false;
      }
      if (!q) return true;
      const methodsText = rec.layers
        .filter((l) => l.enabled)
        .map((l) => METHOD_BY_ID[l.methodId].name.toLowerCase())
        .join(' ');
      return (
        rec.title.toLowerCase().includes(q) ||
        rec.hypothesis.toLowerCase().includes(q) ||
        rec.trackTitle.toLowerCase().includes(q) ||
        methodsText.includes(q)
      );
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case 'quality-desc':
          return b.evaluation.qualityScore - a.evaluation.qualityScore;
        case 'mud-asc':
          return a.evaluation.visualMudIndex - b.evaluation.visualMudIndex;
        case 'mud-desc':
          return b.evaluation.visualMudIndex - a.evaluation.visualMudIndex;
        case 'newest':
        default:
          return (
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
      }
    });
    return sorted;
  }, [records, filterVerdict, sortBy, query]);

  const selectedRecord =
    filtered.find((r) => r.id === selectedId) ?? filtered[0] ?? null;

  const stats = useMemo(() => {
    if (records.length === 0) {
      return { total: 0, maxScore: 0, avgMud: 0, chemCount: 0 };
    }
    let maxScore = 0;
    let mudSum = 0;
    let chemCount = 0;
    for (const r of records) {
      if (r.evaluation.qualityScore > maxScore) maxScore = r.evaluation.qualityScore;
      mudSum += r.evaluation.visualMudIndex;
      if (r.evaluation.verdict === 'high-chemistry') chemCount++;
    }
    return {
      total: records.length,
      maxScore,
      avgMud: mudSum / records.length,
      chemCount,
    };
  }, [records]);

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6">
      {/* Header + Export Actions */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1F2937] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#E6EDF5]">
            Experiment Ledger
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[#8B98AB]">
            Persistent empirical record of every manual studio capture and autonomous sweep trial, complete with stereo mix snapshots, quality scores, and visual mud diagnostics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              triggerDownload(
                experimentsToCsv(records),
                'chromamix-experiments.csv',
                'text/csv;charset=utf-8',
              )
            }
            className="flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[#1F2937] bg-[#10151E] px-3 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#334155] hover:text-[#E6EDF5]"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() =>
              triggerDownload(
                JSON.stringify(records, null, 2),
                'chromamix-experiments.json',
                'application/json',
              )
            }
            className="flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[#1F2937] bg-[#10151E] px-3 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#334155] hover:text-[#E6EDF5]"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={onResetBaselines}
            className="flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[#1F2937] bg-[#10151E] px-3 py-2 text-xs font-medium text-[#8B98AB] transition-colors hover:border-[#334155] hover:text-[#E6EDF5]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Baselines
          </button>
        </div>
      </div>

      {/* Quantitative Summary Strip */}
      <div className="grid grid-cols-2 gap-4 rounded-lg border border-[#1F2937] bg-[#10151E] p-4 sm:grid-cols-4">
        <div>
          <div className="text-xs text-[#8B98AB]">Recorded Trials</div>
          <div
            data-testid="ledger-total-count"
            className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#E6EDF5]"
          >
            {stats.total}
          </div>
        </div>
        <div>
          <div className="text-xs text-[#8B98AB]">Peak Quality Score</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-400">
            {stats.maxScore.toFixed(1)}
            <span className="ml-1 text-xs font-normal text-[#64748B]">/100</span>
          </div>
        </div>
        <div>
          <div className="text-xs text-[#8B98AB]">Mean Visual Mud</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#E6EDF5]">
            {stats.avgMud.toFixed(1)}
            <span className="ml-1 text-xs font-normal text-[#64748B]">%</span>
          </div>
        </div>
        <div>
          <div className="text-xs text-[#8B98AB]">High-Chemistry Suites</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#22D3EE]">
            {stats.chemCount}
            <span className="ml-1 text-xs font-normal text-[#64748B]">
              ({stats.total > 0 ? Math.round((stats.chemCount / stats.total) * 100) : 0}%)
            </span>
          </div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter trials by chemistry verdict"
          className="flex flex-wrap items-center gap-1 rounded-md border border-[#1F2937] bg-[#10151E] p-1"
        >
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'high-chemistry', label: 'High Chemistry' },
              { id: 'balanced', label: 'Balanced' },
              { id: 'crowded', label: 'Crowded' },
              { id: 'visual-mud', label: 'Visual Mud' },
            ] as { id: FilterVerdict; label: string }[]
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterVerdict(f.id)}
              className={`whitespace-nowrap rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                filterVerdict === f.id
                  ? 'bg-[#22D3EE] text-[#090C11]'
                  : 'text-[#8B98AB] hover:text-[#E6EDF5]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search methods, tracks, notes..."
            aria-label="Search experiment ledger"
            className="w-56 rounded-md border border-[#1F2937] bg-[#10151E] px-3 py-1.5 text-xs text-[#E6EDF5] placeholder-[#64748B] focus:border-[#22D3EE] focus:outline-none"
          />
          <select
            aria-label="Sort experiments"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="rounded-md border border-[#1F2937] bg-[#10151E] px-3 py-1.5 text-xs text-[#E6EDF5] focus:border-[#22D3EE] focus:outline-none"
          >
            <option value="newest">Sort: Newest First</option>
            <option value="quality-desc">Sort: Highest Quality</option>
            <option value="mud-asc">Sort: Lowest Visual Mud</option>
            <option value="mud-desc">Sort: Highest Visual Mud</option>
          </select>
        </div>
      </div>

      {/* Master-Detail Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px] lg:items-start">
        {/* Experiments Table */}
        <section className="overflow-hidden rounded-lg border border-[#1F2937] bg-[#10151E]">
          {filtered.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#8B98AB]">
              No experiments match the active filter. Record a trial in Studio or run an open-ended sweep.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#1F2937] bg-[#0B1018] text-[#8B98AB]">
                    <th className="px-3.5 py-2.5 font-medium">Trial</th>
                    <th className="px-2.5 py-2.5 font-medium">Track</th>
                    <th className="px-2.5 py-2.5 font-medium text-right">Quality</th>
                    <th className="px-2.5 py-2.5 font-medium text-right">Mud</th>
                    <th className="px-3.5 py-2.5 font-medium">Verdict</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F2937]">
                  {filtered.map((rec) => {
                    const isSelected = selectedRecord?.id === rec.id;
                    const activeMethods = rec.layers
                      .filter((l) => l.enabled)
                      .map((l) => METHOD_BY_ID[l.methodId].shortName)
                      .join(' · ');

                    return (
                      <tr
                        key={rec.id}
                        onClick={() => setSelectedId(rec.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#172130]'
                            : 'hover:bg-[#131A25]'
                        }`}
                      >
                        <td className="max-w-[330px] px-3.5 py-2.5">
                          <div className="flex items-center gap-2.5">
                            {rec.thumbnailDataUrl ? (
                              <img
                                src={rec.thumbnailDataUrl}
                                alt={`Preview of ${rec.title}`}
                                className="h-9 w-14 shrink-0 rounded-sm border border-[#1F2937] bg-[#090C11] object-cover"
                              />
                            ) : (
                              <div className="h-9 w-14 shrink-0 rounded-sm border border-[#1F2937] bg-[#090C11]" />
                            )}
                            <div className="min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedId(rec.id);
                                }}
                                className="block w-full truncate text-left font-semibold text-[#E6EDF5] focus-visible:outline-2 focus-visible:outline-[#22D3EE]"
                              >
                                {rec.title}
                              </button>
                              <div className="mt-0.5 truncate font-mono text-[11px] text-[#8B98AB]">
                                {activeMethods || 'No active methods'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-2.5 py-2.5 text-[#94A3B8] whitespace-nowrap">
                          {rec.trackTitle}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono font-semibold tabular-nums text-[#E6EDF5]">
                          {rec.evaluation.qualityScore.toFixed(1)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums text-[#CBD5E1]">
                          {rec.evaluation.visualMudIndex.toFixed(1)}%
                        </td>
                        <td
                          className={`px-3.5 py-2.5 font-mono font-medium whitespace-nowrap ${VERDICT_TONE[rec.evaluation.verdict]}`}
                        >
                          {rec.evaluation.verdictGlyph} {rec.evaluation.verdictLabel}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Detailed Trial Inspector */}
        <aside className="rounded-lg border border-[#1F2937] bg-[#10151E] p-5">
          {selectedRecord ? (
            <div className="space-y-4">
              <div className="border-b border-[#1F2937] pb-3">
                <div className="flex items-center justify-between text-[11px] font-mono text-[#8B98AB]">
                  <span>
                    {selectedRecord.source.toUpperCase()} · {selectedRecord.trackTitle}
                  </span>
                  <span>
                    {new Date(selectedRecord.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <h2 className="mt-1 text-base font-semibold text-[#E6EDF5]">
                  {selectedRecord.title}
                </h2>
                <div
                  className={`mt-1 font-mono text-xs font-semibold ${VERDICT_TONE[selectedRecord.evaluation.verdict]}`}
                >
                  {selectedRecord.evaluation.verdictGlyph}{' '}
                  {selectedRecord.evaluation.verdictLabel}
                </div>
              </div>

              {selectedRecord.thumbnailDataUrl ? (
                <img
                  src={selectedRecord.thumbnailDataUrl}
                  alt={`Captured frame for ${selectedRecord.title}`}
                  className="aspect-[16/9] w-full rounded-md border border-[#1F2937] bg-[#090C11] object-cover"
                />
              ) : null}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="text-xs text-[#8B98AB]">Quality Score</div>
                  <div className="font-mono text-2xl font-semibold tabular-nums text-[#E6EDF5]">
                    {selectedRecord.evaluation.qualityScore.toFixed(1)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#8B98AB]">Visual Mud Index</div>
                  <div className="font-mono text-2xl font-semibold tabular-nums text-[#E6EDF5]">
                    {selectedRecord.evaluation.visualMudIndex.toFixed(1)}%
                  </div>
                </div>
              </div>

              <ChemistryRadar
                breakdown={selectedRecord.evaluation.breakdown}
                size={200}
              />

              {/* Hypothesis & Findings */}
              <div className="space-y-2 border-t border-[#1F2937] pt-3">
                <div className="text-xs font-semibold text-[#CBD5E1]">Hypothesis</div>
                <p className="text-xs leading-relaxed text-[#94A3B8]">
                  {selectedRecord.hypothesis}
                </p>
                <div className="pt-1 text-xs font-semibold text-[#CBD5E1]">
                  Diagnostic Findings
                </div>
                <ul className="space-y-1 text-xs leading-relaxed text-[#94A3B8]">
                  {selectedRecord.evaluation.findings.map((f, idx) => (
                    <li key={idx}>{f}</li>
                  ))}
                </ul>
              </div>

              {/* Active Layer Recipe */}
              <div className="border-t border-[#1F2937] pt-3">
                <div className="mb-1.5 text-xs font-semibold text-[#CBD5E1]">
                  Suite Layer Recipe
                </div>
                <div className="space-y-1.5">
                  {selectedRecord.layers
                    .filter((l) => l.enabled)
                    .map((l) => (
                      <div
                        key={l.methodId}
                        className="flex items-center justify-between text-xs"
                      >
                        <span className="font-medium text-[#E6EDF5]">
                          {METHOD_BY_ID[l.methodId].shortName}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-[#8B98AB]">
                          {l.zone} · {l.blendMode === 'lighter' ? 'additive' : l.blendMode} ·{' '}
                          {Math.round(l.opacity * 100)}%
                        </span>
                      </div>
                    ))}
                </div>
              </div>

              {/* Mixed-Stereo Audio Snapshot */}
              <div className="grid grid-cols-3 gap-2 border-t border-[#1F2937] pt-3 font-mono text-[11px] tabular-nums text-[#8B98AB]">
                <div>
                  Width {Math.round(selectedRecord.audioSnapshot.stereoWidth * 100)}%
                </div>
                <div>
                  Phase {selectedRecord.audioSnapshot.phaseCoherence.toFixed(2)}
                </div>
                <div>
                  {selectedRecord.audioSnapshot.centroidHz} Hz
                </div>
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-2 border-t border-[#1F2937] pt-3">
                <button
                  type="button"
                  onClick={() =>
                    onLoadLayersToStage(
                      selectedRecord.layers,
                      (['aether-pulse', 'polyrhythmic-glass', 'subterranean-drift', 'kinetic-break'].includes(
                        selectedRecord.trackId,
                      )
                        ? (selectedRecord.trackId as BuiltInTrackId)
                        : 'aether-pulse'),
                    )
                  }
                  className="flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#22D3EE] px-3 py-2 text-xs font-semibold text-[#090C11] hover:bg-[#38E1FA]"
                >
                  Load on Stage
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onMutateRecord(selectedRecord)}
                  className="flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[#1F2937] bg-[#0B1018] px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:border-[#334155] hover:text-[#E6EDF5]"
                >
                  <GitBranch className="h-3.5 w-3.5" />
                  Mutate
                </button>
                <button
                  type="button"
                  aria-label={`Delete trial '${selectedRecord.title}'`}
                  onClick={() => onDeleteRecord(selectedRecord.id)}
                  className="rounded-md border border-[#1F2937] bg-[#0B1018] p-2 text-[#8B98AB] hover:border-rose-500/60 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#8B98AB]">
              Select an experiment from the ledger to inspect its metrics and recipe.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
};
