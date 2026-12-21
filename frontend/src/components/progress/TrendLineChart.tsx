import { useState } from 'react';
import { formatScore } from '../../utils/progressFormat';

export interface TrendChartPoint {
  id: number;
  dateLabel: string;
  dateTimeLabel: string;
  value: number;
  detail?: string;
}

interface TrendLineChartProps {
  title: string;
  subtitle?: string;
  metricLabel: string;
  points: TrendChartPoint[];
  emptyMessage: string;
  strokeColor?: string;
}

const VIEW_WIDTH = 640;
const VIEW_HEIGHT = 240;
const PAD_TOP = 20;
const PAD_RIGHT = 24;
const PAD_BOTTOM = 40;
const PAD_LEFT = 48;
const PLOT_WIDTH = VIEW_WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_HEIGHT = VIEW_HEIGHT - PAD_TOP - PAD_BOTTOM;
const Y_TICKS = [0, 25, 50, 75, 100];
const MAX_X_LABELS = 6;

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function getXTickIndices(total: number): Set<number> {
  const indices = new Set<number>();
  if (total <= 0) {
    return indices;
  }
  if (total <= MAX_X_LABELS) {
    for (let i = 0; i < total; i += 1) {
      indices.add(i);
    }
    return indices;
  }
  indices.add(0);
  indices.add(total - 1);
  const step = (total - 1) / (MAX_X_LABELS - 1);
  for (let i = 1; i < MAX_X_LABELS - 1; i += 1) {
    indices.add(Math.round(i * step));
  }
  return indices;
}

export function TrendLineChart({
  title,
  subtitle,
  metricLabel,
  points,
  emptyMessage,
  strokeColor = '#4f46e5',
}: TrendLineChartProps) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [hoveredId, setHoveredId] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        <p className="mt-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">
          {emptyMessage}
        </p>
      </section>
    );
  }

  const coords = points.map((point, index) => {
    const x =
      points.length === 1
        ? PAD_LEFT + PLOT_WIDTH / 2
        : PAD_LEFT + (index / (points.length - 1)) * PLOT_WIDTH;
    const clamped = clampScore(point.value);
    const y = PAD_TOP + PLOT_HEIGHT - (clamped / 100) * PLOT_HEIGHT;
    return { ...point, clamped, x, y };
  });

  const polylinePoints = coords.map((p) => `${p.x},${p.y}`).join(' ');
  const xTickIndices = getXTickIndices(coords.length);
  const latestPoint = coords[coords.length - 1];
  const svgAriaLabel = `${title}, ${coords.length} ${
    coords.length === 1 ? 'data point' : 'data points'
  }, latest ${formatScore(latestPoint.value)} out of 100`;

  const activePoint =
    coords.find((p) => p.id === hoveredId) ??
    coords.find((p) => p.id === selectedId) ??
    null;

  const toggleSelect = (id: number) => {
    setSelectedId((prev) => (prev === id ? null : id));
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>

        <div className="min-h-6 text-xs sm:text-right">
          {activePoint ? (
            <div className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-slate-800">
              <span className="font-semibold text-indigo-700">
                {formatScore(activePoint.value)}/100
              </span>
              <span className="text-slate-600">{activePoint.dateTimeLabel}</span>
              {activePoint.detail && (
                <span className="max-w-44 truncate text-slate-500">
                  {activePoint.detail}
                </span>
              )}
            </div>
          ) : (
            <span className="text-slate-400">
              Hover, focus, or tap a point to inspect details.
            </span>
          )}
        </div>
      </div>

      <div className="mt-4 w-full">
        <svg
          viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
          role="img"
          aria-label={svgAriaLabel}
          className="h-auto w-full overflow-visible"
        >
          {Y_TICKS.map((tick) => {
            const y = PAD_TOP + PLOT_HEIGHT - (tick / 100) * PLOT_HEIGHT;
            return (
              <g key={tick}>
                <line
                  x1={PAD_LEFT}
                  y1={y}
                  x2={VIEW_WIDTH - PAD_RIGHT}
                  y2={y}
                  stroke={tick === 0 ? '#cbd5e1' : '#e2e8f0'}
                  strokeWidth={tick === 0 ? 1.5 : 1}
                  strokeDasharray={tick === 0 ? undefined : '4 4'}
                />
                <text
                  x={PAD_LEFT - 10}
                  y={y + 4}
                  textAnchor="end"
                  fontSize={11}
                  fill="#64748b"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {coords.length >= 2 && (
            <polyline
              fill="none"
              stroke={strokeColor}
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polylinePoints}
            />
          )}

          {coords.map((point, index) => {
            const isHighlighted = activePoint?.id === point.id;
            const label = `${metricLabel} ${formatScore(point.value)} out of 100 on ${
              point.dateTimeLabel
            }${point.detail ? `, ${point.detail}` : ''}`;

            return (
              <g key={point.id}>
                {xTickIndices.has(index) && (
                  <text
                    x={point.x}
                    y={VIEW_HEIGHT - 12}
                    textAnchor="middle"
                    fontSize={11}
                    fill="#64748b"
                  >
                    {point.dateLabel}
                  </text>
                )}

                <circle
                  cx={point.x}
                  cy={point.y}
                  r={isHighlighted ? 7 : 5}
                  fill={isHighlighted ? strokeColor : '#ffffff'}
                  stroke={strokeColor}
                  strokeWidth={2.5}
                  tabIndex={0}
                  role="button"
                  aria-label={label}
                  aria-pressed={selectedId === point.id}
                  className="cursor-pointer outline-none"
                  onMouseEnter={() => setHoveredId(point.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onFocus={() => setHoveredId(point.id)}
                  onBlur={() => setHoveredId(null)}
                  onClick={() => toggleSelect(point.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      toggleSelect(point.id);
                    }
                  }}
                >
                  <title>{label}</title>
                </circle>
              </g>
            );
          })}
        </svg>
      </div>

      <table className="sr-only">
        <caption>{title} data</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">{metricLabel}</th>
            <th scope="col">Details</th>
          </tr>
        </thead>
        <tbody>
          {points.map((point) => (
            <tr key={point.id}>
              <td>{point.dateTimeLabel}</td>
              <td>{formatScore(point.value)}/100</td>
              <td>{point.detail || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
