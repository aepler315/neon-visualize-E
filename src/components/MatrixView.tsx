import React, { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ChemistryRadar } from './ChemistryRadar';
import {
  computePairwiseChemistryMatrix,
  type PairwiseMatrixCell,
} from '../engine/chemistryEngine';
import {
  BUILT_IN_TRACKS,
  METHOD_BY_ID,
  VISUALIZATION_METHODS,
} from '../engine/methods';
import type { BuiltInTrackId, LayerConfig } from '../types/lab';

interface MatrixViewProps {
  trackId: BuiltInTrackId;
  onTrackChange: (trackId: BuiltInTrackId) => void;
  onLoadLayersToStage: (layers: LayerConfig[], trackId: BuiltInTrackId) => void;
}

function cellSurfaceClass(cell: PairwiseMatrixCell, isSelected: boolean): string {
  const ring = isSelected ? 'ring-2 ring-[#E6EDF5] ring-inset' : '';
  if (cell.isDiagonal) {
    return `bg-[#141B26] text-[#CBD5E1] ${ring}`;
  }
  switch (cell.evaluation.verdict) {
    case 'high-chemistry':
      return `bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30 ${ring}`;
    case 'balanced':
      return `bg-cyan-500/18 text-cyan-200 hover:bg-cyan-500/28 ${ring}`;
    case 'crowded':
      return `bg-amber-500/18 text-amber-200 hover:bg-amber-500/28 ${ring}`;
    case 'visual-mud':
      return `bg-rose-500/22 text-rose-200 hover:bg-rose-500/32 ${ring}`;
  }
}

export const MatrixView: React.FC<MatrixViewProps> = ({
  trackId,
  onTrackChange,
  onLoadLayersToStage,
}) => {
  const matrix = useMemo(() => computePairwiseChemistryMatrix(trackId), [trackId]);
  const [selectedCoords, setSelectedCoords] = useState<[number, number]>([0, 4]); // Caustics + Strata default

  const selectedCell = matrix[selectedCoords[0]][selectedCoords[1]];
  const rowMethod = METHOD_BY_ID[selectedCell.rowId];
  const colMethod = METHOD_BY_ID[selectedCell.colId];

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6">
      {/* Header & Track Selector */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1F2937] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#E6EDF5]">
            Pairwise Suite Chemistry Matrix
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[#8B98AB]">
            Evaluates every 2-method pairing across mixed-stereo feature orthogonality, spatial zone overlap, and chromatic anti-mud clarity. Select any cell to inspect or load directly onto the Studio stage.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="matrix-track" className="text-xs text-[#8B98AB]">
            Stereo Reference Track
          </label>
          <select
            id="matrix-track"
            value={trackId}
            onChange={(e) => onTrackChange(e.target.value as BuiltInTrackId)}
            className="rounded-md border border-[#1F2937] bg-[#10151E] px-3 py-2 text-xs font-medium text-[#E6EDF5] focus:border-[#22D3EE] focus:outline-none"
          >
            {BUILT_IN_TRACKS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} ({t.bpm} BPM)
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Grid: 6x6 Matrix + Selected Pair Inspector */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_380px] lg:items-start">
        <section className="rounded-lg border border-[#1F2937] bg-[#10151E] p-4 sm:p-5">
          {/* Discrete Color Ramp Legend */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="font-semibold text-[#E6EDF5]">
              Quality Score / Visual Mud %
            </span>
            <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-[#94A3B8]">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 bg-emerald-500/45" />
                ◆ High Chemistry (≥76)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 bg-cyan-500/40" />
                ◇ Balanced (58–75)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 bg-amber-500/40" />
                ▲ Crowded (42–57)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 bg-rose-500/45" />
                ✕ Visual Mud (&lt;42)
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-separate border-spacing-1">
              <thead>
                <tr>
                  <th className="w-36 p-2 text-left text-xs font-medium text-[#64748B]">
                    Method Pair
                  </th>
                  {VISUALIZATION_METHODS.map((col) => (
                    <th
                      key={col.id}
                      className="p-2 text-center text-xs font-semibold text-[#CBD5E1]"
                    >
                      {col.shortName}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrix.map((row, rIdx) => (
                  <tr key={VISUALIZATION_METHODS[rIdx].id}>
                    <th className="p-2 text-left text-xs font-semibold text-[#CBD5E1]">
                      {VISUALIZATION_METHODS[rIdx].shortName}
                    </th>
                    {row.map((cell, cIdx) => {
                      const isSelected =
                        selectedCoords[0] === rIdx && selectedCoords[1] === cIdx;
                      return (
                        <td key={cell.colId} className="p-0">
                          <button
                            type="button"
                            onClick={() => setSelectedCoords([rIdx, cIdx])}
                            aria-label={`${METHOD_BY_ID[cell.rowId].shortName} paired with ${METHOD_BY_ID[cell.colId].shortName}: Quality ${cell.evaluation.qualityScore}, Mud ${cell.evaluation.visualMudIndex}%`}
                            className={`flex h-16 w-full flex-col items-center justify-center rounded-sm transition-colors focus-visible:outline-2 focus-visible:outline-[#22D3EE] ${cellSurfaceClass(cell, isSelected)}`}
                          >
                            <span className="font-mono text-sm font-semibold tabular-nums">
                              {cell.evaluation.qualityScore.toFixed(0)}
                            </span>
                            <span className="font-mono text-[10px] tabular-nums opacity-80">
                              {cell.isDiagonal
                                ? 'Solo'
                                : `Mud ${cell.evaluation.visualMudIndex.toFixed(0)}%`}
                            </span>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Selected Pair Detail Inspector */}
        <aside className="rounded-lg border border-[#1F2937] bg-[#10151E] p-5">
          <div className="mb-3 border-b border-[#1F2937] pb-3">
            <div className="text-xs text-[#8B98AB]">
              {selectedCell.isDiagonal ? 'Solo Reference Baseline' : 'Selected Pair Analysis'}
            </div>
            <h2 className="mt-1 text-base font-semibold text-[#E6EDF5]">
              {selectedCell.isDiagonal
                ? rowMethod.name
                : `${rowMethod.shortName} + ${colMethod.shortName}`}
            </h2>
            <div className="mt-1.5 font-mono text-xs font-semibold text-[#22D3EE]">
              {selectedCell.evaluation.verdictGlyph} {selectedCell.evaluation.verdictLabel}
            </div>
          </div>

          <div className="mb-4 grid grid-cols-2 gap-4">
            <div>
              <div className="text-xs text-[#8B98AB]">Quality Score</div>
              <div className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-[#E6EDF5]">
                {selectedCell.evaluation.qualityScore.toFixed(1)}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#8B98AB]">Visual Mud Index</div>
              <div className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-[#E6EDF5]">
                {selectedCell.evaluation.visualMudIndex.toFixed(1)}%
              </div>
            </div>
          </div>

          <ChemistryRadar breakdown={selectedCell.evaluation.breakdown} size={208} />

          <div className="mt-4 space-y-2 border-t border-[#1F2937] pt-3">
            <div className="text-xs font-semibold text-[#CBD5E1]">Empirical Findings</div>
            <ul className="space-y-1.5 text-xs leading-relaxed text-[#94A3B8]">
              {selectedCell.evaluation.findings.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          </div>

          <button
            type="button"
            onClick={() =>
              onLoadLayersToStage(selectedCell.recommendedLayers, trackId)
            }
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-md bg-[#22D3EE] px-4 py-2.5 text-xs font-semibold text-[#090C11] transition-colors hover:bg-[#38E1FA]"
          >
            Load Pair on Stage
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </aside>
      </div>

      {/* Stem-Free Method Taxonomy Specification Table */}
      <section className="rounded-lg border border-[#1F2937] bg-[#10151E] p-5">
        <h2 className="mb-1 text-base font-semibold text-[#E6EDF5]">
          Six Novel Mixed-Stereo Visualization Methods
        </h2>
        <p className="mb-4 text-xs text-[#8B98AB]">
          Every visual method reads exclusively from mixed L/R waveforms and FFT spectra without source separation or isolated stems.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#1F2937] text-[#8B98AB]">
                <th className="py-2.5 pr-4 font-medium">Method</th>
                <th className="py-2.5 pr-4 font-medium">Mixed-Stereo DSP Mechanism</th>
                <th className="py-2.5 pr-4 font-medium">Default Zone</th>
                <th className="py-2.5 pr-4 font-medium text-right">Optical Density</th>
                <th className="py-2.5 font-medium text-right">Motion Velocity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F2937]">
              {VISUALIZATION_METHODS.map((m) => (
                <tr key={m.id} className="align-top">
                  <td className="py-3 pr-4 font-semibold text-[#E6EDF5] whitespace-nowrap">
                    {m.name}
                  </td>
                  <td className="py-3 pr-4 text-[#94A3B8] leading-relaxed">
                    {m.mechanism}
                  </td>
                  <td className="py-3 pr-4 font-mono capitalize text-[#CBD5E1]">
                    {m.defaultZone}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono tabular-nums text-[#CBD5E1]">
                    {Math.round(m.opticalDensity * 100)}%
                  </td>
                  <td className="py-3 text-right font-mono tabular-nums text-[#CBD5E1]">
                    {Math.round(m.temporalVelocity * 100)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
