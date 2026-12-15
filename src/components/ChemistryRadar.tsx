import React from 'react';
import type { ChemistryBreakdown, ExperimentRecord } from '../types/lab';

interface ChemistryRadarProps {
  breakdown: ChemistryBreakdown;
  size?: number;
}

const AXES: { key: keyof ChemistryBreakdown; label: string }[] = [
  { key: 'featureOrthogonality', label: 'ORTHO' },
  { key: 'spatialSeparation', label: 'SPACE' },
  { key: 'chromaticClarity', label: 'ANTI-MUD' },
  { key: 'rhythmicCoherence', label: 'RHYTHM' },
  { key: 'audioVisualFidelity', label: 'FIDELITY' },
];

export const ChemistryRadar: React.FC<ChemistryRadarProps> = ({
  breakdown,
  size = 216,
}) => {
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.33;
  const levels = [0.25, 0.5, 0.75, 1.0];

  const pointAt = (axisIdx: number, normValue: number): [number, number] => {
    const angle = (axisIdx / AXES.length) * Math.PI * 2 - Math.PI / 2;
    return [
      cx + Math.cos(angle) * radius * normValue,
      cy + Math.sin(angle) * radius * normValue,
    ];
  };

  const dataPoints = AXES.map((a, idx) =>
    pointAt(idx, Math.max(0, Math.min(1, breakdown[a.key] / 100))),
  );
  const polygonStr = dataPoints.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={`Suite chemistry 5-axis radar chart: Orthogonality ${breakdown.featureOrthogonality}, Spatial separation ${breakdown.spatialSeparation}, Chromatic clarity ${breakdown.chromaticClarity}, Rhythmic coherence ${breakdown.rhythmicCoherence}, Audio-visual fidelity ${breakdown.audioVisualFidelity}`}
      className="mx-auto block shrink-0 select-none"
    >
      {/* Concentric pentagon grid rings */}
      {levels.map((lvl) => {
        const ring = AXES.map((_, idx) => pointAt(idx, lvl))
          .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
          .join(' ');
        return (
          <polygon
            key={lvl}
            points={ring}
            fill="none"
            stroke="#1F2937"
            strokeWidth="1"
          />
        );
      })}

      {/* Radial axis spokes */}
      {AXES.map((axis, idx) => {
        const [x, y] = pointAt(idx, 1);
        return (
          <line
            key={axis.key}
            x1={cx}
            y1={cy}
            x2={x}
            y2={y}
            stroke="#1F2937"
            strokeWidth="1"
          />
        );
      })}

      {/* Data polygon */}
      <polygon
        points={polygonStr}
        fill="rgba(34, 211, 238, 0.18)"
        stroke="#22D3EE"
        strokeWidth="1.75"
      />

      {/* Vertex dots */}
      {dataPoints.map(([x, y], idx) => (
        <circle
          key={AXES[idx].key}
          cx={x}
          cy={y}
          r="2.8"
          fill="#22D3EE"
        />
      ))}

      {/* Axis labels + numeric readouts */}
      {AXES.map((axis, idx) => {
        const [lx, ly] = pointAt(idx, 1.28);
        const val = Math.round(breakdown[axis.key]);
        return (
          <g key={axis.key}>
            <text
              x={lx}
              y={ly - 4}
              textAnchor="middle"
              className="fill-[#8B98AB] font-mono text-[9px] font-medium"
            >
              {axis.label}
            </text>
            <text
              x={lx}
              y={ly + 8}
              textAnchor="middle"
              className="fill-[#E6EDF5] font-mono text-[10px] font-semibold"
            >
              {val}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

interface QualityMudScatterProps {
  records: ExperimentRecord[];
  highlightedIds?: Set<string>;
  selectedId?: string | null;
  onSelectRecord?: (record: ExperimentRecord) => void;
}

export const QualityMudScatterChart: React.FC<QualityMudScatterProps> = ({
  records,
  highlightedIds,
  selectedId,
  onSelectRecord,
}) => {
  const w = 520;
  const h = 230;
  const padL = 44;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;

  const xOf = (mud: number) => padL + (Math.max(0, Math.min(100, mud)) / 100) * innerW;
  const yOf = (q: number) => padT + (1 - Math.max(0, Math.min(100, q)) / 100) * innerH;

  const verdictFill = (verdict: ExperimentRecord['evaluation']['verdict']) => {
    switch (verdict) {
      case 'high-chemistry':
        return '#34D399';
      case 'balanced':
        return '#22D3EE';
      case 'crowded':
        return '#F59E0B';
      case 'visual-mud':
        return '#F43F5E';
    }
  };

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label="Scatter plot comparing Visual Mud Index on the horizontal axis against Suite Quality Score on the vertical axis"
      className="h-auto w-full select-none"
    >
      {/* Quadrant zones: High Chemistry (top-left) vs Visual Mud (bottom-right) */}
      <rect
        x={padL}
        y={padT}
        width={innerW * 0.34}
        height={innerH * 0.28}
        fill="rgba(52, 211, 153, 0.06)"
      />
      <rect
        x={padL + innerW * 0.62}
        y={padT + innerH * 0.56}
        width={innerW * 0.38}
        height={innerH * 0.44}
        fill="rgba(244, 63, 94, 0.06)"
      />

      {/* Grid lines */}
      {[0, 25, 50, 75, 100].map((tick) => (
        <g key={tick}>
          <line
            x1={padL}
            y1={yOf(tick)}
            x2={w - padR}
            y2={yOf(tick)}
            stroke="#1F2937"
            strokeWidth="1"
          />
          <text
            x={padL - 8}
            y={yOf(tick) + 3}
            textAnchor="end"
            className="fill-[#64748B] font-mono text-[10px]"
          >
            {tick}
          </text>
          <line
            x1={xOf(tick)}
            y1={padT}
            x2={xOf(tick)}
            y2={h - padB}
            stroke="#1F2937"
            strokeWidth="1"
          />
          <text
            x={xOf(tick)}
            y={h - padB + 14}
            textAnchor="middle"
            className="fill-[#64748B] font-mono text-[10px]"
          >
            {tick}
          </text>
        </g>
      ))}

      {/* Region annotations */}
      <text
        x={padL + 6}
        y={padT + 13}
        className="fill-[#34D399] font-mono text-[9px]"
      >
        HIGH CHEMISTRY ZONE
      </text>
      <text
        x={w - padR - 6}
        y={h - padB - 7}
        textAnchor="end"
        className="fill-[#F43F5E] font-mono text-[9px]"
      >
        VISUAL MUD ZONE
      </text>

      {/* Axis labels */}
      <text
        x={padL + innerW / 2}
        y={h - 4}
        textAnchor="middle"
        className="fill-[#8B98AB] font-mono text-[10px]"
      >
        Visual Mud Index (lower is cleaner)
      </text>
      <text
        x={12}
        y={padT + innerH / 2}
        textAnchor="middle"
        transform={`rotate(-90 12 ${padT + innerH / 2})`}
        className="fill-[#8B98AB] font-mono text-[10px]"
      >
        Quality Score
      </text>

      {/* Data points */}
      {records.map((rec) => {
        const cx = xOf(rec.evaluation.visualMudIndex);
        const cy = yOf(rec.evaluation.qualityScore);
        const isHighlighted = !highlightedIds || highlightedIds.has(rec.id);
        const isSelected = selectedId === rec.id;
        return (
          <g
            key={rec.id}
            onClick={() => onSelectRecord?.(rec)}
            className={onSelectRecord ? 'cursor-pointer' : undefined}
          >
            {isSelected ? (
              <circle
                cx={cx}
                cy={cy}
                r="8"
                fill="none"
                stroke="#E6EDF5"
                strokeWidth="1.5"
              />
            ) : null}
            <circle
              cx={cx}
              cy={cy}
              r={isHighlighted ? 4.8 : 3.2}
              fill={verdictFill(rec.evaluation.verdict)}
              fillOpacity={isHighlighted ? 0.92 : 0.35}
              stroke="#090C11"
              strokeWidth="1"
            >
              <title>
                {`${rec.title} — Quality ${rec.evaluation.qualityScore}, Mud ${rec.evaluation.visualMudIndex}`}
              </title>
            </circle>
          </g>
        );
      })}
    </svg>
  );
};
