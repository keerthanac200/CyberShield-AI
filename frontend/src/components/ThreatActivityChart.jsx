import { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import DemoBadge from './DemoBadge.jsx';

const TIME_RANGES = [
  { key: '24h', label: '24H' },
  { key: '7d', label: '7D' },
  { key: '30d', label: '30D' },
];

const SERIES = [
  {
    key: 'blocked',
    label: 'Blocked Events',
    color: '#22d3ee',
    dotClass: 'bg-cyan-400',
    gradientId: 'cs-grad-blocked',
    fillOpacity: 0.24,
  },
  {
    key: 'suspicious',
    label: 'Suspicious Signals',
    color: '#3b82f6',
    dotClass: 'bg-blue-500',
    gradientId: 'cs-grad-suspicious',
    fillOpacity: 0.16,
  },
  {
    key: 'critical',
    label: 'Critical Alerts',
    color: '#fb7185',
    dotClass: 'bg-rose-400',
    gradientId: 'cs-grad-critical',
    fillOpacity: 0.14,
  },
];

// Build smooth monotone-friendly cubic bezier SVG path through points
function buildSmoothLinePath(points) {
  if (!points.length) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let path = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const current = points[i];
    const next = points[i + 1];
    const controlX = (current.x + next.x) / 2;
    path += ` C ${controlX} ${current.y}, ${controlX} ${next.y}, ${next.x} ${next.y}`;
  }
  return path;
}

function buildAreaPath(points, baselineY) {
  if (!points.length) return '';
  const line = buildSmoothLinePath(points);
  const last = points[points.length - 1];
  const first = points[0];
  return `${line} L ${last.x} ${baselineY} L ${first.x} ${baselineY} Z`;
}

export default function ThreatActivityChart({ dataByRange }) {
  const [range, setRange] = useState('7d');
  const [activeSeries, setActiveSeries] = useState({
    blocked: true,
    suspicious: true,
    critical: true,
  });
  const [hoveredIndex, setHoveredIndex] = useState(null);

  const data = dataByRange[range] || [];

  // SVG coordinate system
  const width = 760;
  const height = 270;
  const padding = { top: 20, right: 20, bottom: 34, left: 46 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const baselineY = padding.top + plotHeight;

  const { maxVal, yTicks, seriesPoints } = useMemo(() => {
    const visibleKeys = SERIES.filter((s) => activeSeries[s.key]).map((s) => s.key);
    const keysToScale = visibleKeys.length ? visibleKeys : ['blocked'];

    let peak = 10;
    for (const point of data) {
      for (const key of keysToScale) {
        if (point[key] > peak) peak = point[key];
      }
    }

    // Round peak up to a clean tick multiple
    const step = Math.ceil(peak / 4 / 10) * 10 || Math.ceil(peak / 4);
    const roundedMax = step * 4;
    const ticks = [0, step, step * 2, step * 3, roundedMax];

    const pointsMap = {};
    for (const s of SERIES) {
      pointsMap[s.key] = data.map((point, index) => {
        const x =
          data.length > 1
            ? padding.left + (index / (data.length - 1)) * plotWidth
            : padding.left + plotWidth / 2;
        const y = padding.top + plotHeight - (point[s.key] / roundedMax) * plotHeight;
        return { x, y, value: point[s.key], label: point.label };
      });
    }

    return { maxVal: roundedMax, yTicks: ticks, seriesPoints: pointsMap };
  }, [data, activeSeries, plotHeight, plotWidth]);

  function toggleSeries(key) {
    setActiveSeries((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      // Ensure at least one series stays visible
      if (!Object.values(next).some(Boolean)) return prev;
      return next;
    });
  }

  const hoveredPoint = hoveredIndex !== null ? data[hoveredIndex] : null;
  const hoveredXPercent =
    hoveredIndex !== null && data.length > 1
      ? ((padding.left + (hoveredIndex / (data.length - 1)) * plotWidth) / width) * 100
      : 50;

  return (
    <section
      aria-labelledby="threat-activity-heading"
      className="flex h-full flex-col rounded-2xl border border-navy-700/80 bg-navy-900/85 p-5 shadow-lg shadow-black/20 sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/12 text-cyan-400 ring-1 ring-cyan-500/25">
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
            </div>
            <h2
              id="threat-activity-heading"
              className="text-base font-semibold tracking-tight text-white"
            >
              Threat Activity
            </h2>
            <DemoBadge label="Sample Data" tone="cyan" />
          </div>
          <p className="text-xs text-slate-400">
            Simulated security event volume over time &mdash; not live telemetry.
          </p>
        </div>

        {/* Range segmented control */}
        <div
          role="group"
          aria-label="Select sample time window"
          className="inline-flex w-fit items-center rounded-xl border border-navy-700/80 bg-navy-950/90 p-1"
        >
          {TIME_RANGES.map((item) => {
            const selected = range === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setRange(item.key);
                  setHoveredIndex(null);
                }}
                aria-pressed={selected}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  selected
                    ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-sm shadow-cyan-500/25'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Series legend toggles */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {SERIES.map((series) => {
          const enabled = activeSeries[series.key];
          return (
            <button
              key={series.key}
              type="button"
              onClick={() => toggleSeries(series.key)}
              aria-pressed={enabled}
              className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-xs font-medium transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                enabled
                  ? 'border-navy-600 bg-navy-850 text-slate-200'
                  : 'border-navy-700/50 bg-transparent text-slate-500 line-through opacity-70'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${series.dotClass}`}
                aria-hidden="true"
              />
              <span>{series.label}</span>
            </button>
          );
        })}
      </div>

      {/* Chart viewport */}
      <div
        className="relative mt-5 w-full flex-1"
        onMouseLeave={() => setHoveredIndex(null)}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-[240px] w-full overflow-visible sm:h-[270px]"
          role="img"
          aria-label={`Threat activity sample area chart for ${range.toUpperCase()} window`}
        >
          <defs>
            {SERIES.map((series) => (
              <linearGradient
                key={series.gradientId}
                id={series.gradientId}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0%" stopColor={series.color} stopOpacity={series.fillOpacity} />
                <stop offset="100%" stopColor={series.color} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>

          {/* Horizontal gridlines & Y-axis labels */}
          {yTicks.map((tick) => {
            const y = padding.top + plotHeight - (tick / maxVal) * plotHeight;
            return (
              <g key={tick}>
                <line
                  x1={padding.left}
                  y1={y}
                  x2={width - padding.right}
                  y2={y}
                  stroke="#1e335c"
                  strokeOpacity={tick === 0 ? 0.9 : 0.45}
                  strokeDasharray={tick === 0 ? undefined : '4 5'}
                />
                <text
                  x={padding.left - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-500 text-[11px] tabular-nums"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Area fills */}
          {SERIES.map((series) => {
            if (!activeSeries[series.key]) return null;
            return (
              <path
                key={`area-${series.key}`}
                d={buildAreaPath(seriesPoints[series.key], baselineY)}
                fill={`url(#${series.gradientId})`}
              />
            );
          })}

          {/* Smooth strokes */}
          {SERIES.map((series) => {
            if (!activeSeries[series.key]) return null;
            return (
              <path
                key={`line-${series.key}`}
                d={buildSmoothLinePath(seriesPoints[series.key])}
                fill="none"
                stroke={series.color}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          })}

          {/* Vertical hover guide line */}
          {hoveredIndex !== null && data.length > 0 && (
            <line
              x1={seriesPoints.blocked[hoveredIndex].x}
              y1={padding.top}
              x2={seriesPoints.blocked[hoveredIndex].x}
              y2={baselineY}
              stroke="#38bdf8"
              strokeOpacity="0.45"
              strokeDasharray="3 4"
            />
          )}

          {/* Data point nodes */}
          {SERIES.map((series) => {
            if (!activeSeries[series.key]) return null;
            return seriesPoints[series.key].map((pt, idx) => {
              const isHovered = hoveredIndex === idx;
              return (
                <circle
                  key={`${series.key}-${pt.label}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={isHovered ? 5 : 3}
                  fill="#0a1428"
                  stroke={series.color}
                  strokeWidth={isHovered ? 2.5 : 2}
                  className="transition-all duration-100"
                />
              );
            });
          })}

          {/* X-axis labels */}
          {data.map((point, index) => {
            const x = seriesPoints.blocked[index]?.x ?? padding.left;
            const isHovered = hoveredIndex === index;
            return (
              <text
                key={`xlabel-${point.label}`}
                x={x}
                y={height - 8}
                textAnchor="middle"
                className={`text-[11px] transition-colors ${
                  isHovered ? 'fill-cyan-300 font-semibold' : 'fill-slate-400'
                }`}
              >
                {point.label}
              </text>
            );
          })}

          {/* Invisible interactive hover bands */}
          {data.map((point, index) => {
            const bandWidth = plotWidth / Math.max(data.length - 1, 1);
            const centerX = seriesPoints.blocked[index]?.x ?? padding.left;
            const bandX = Math.max(padding.left, centerX - bandWidth / 2);
            const clampedWidth =
              Math.min(width - padding.right, centerX + bandWidth / 2) - bandX;

            return (
              <rect
                key={`hit-${point.label}`}
                x={bandX}
                y={padding.top}
                width={clampedWidth}
                height={plotHeight + padding.bottom}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIndex(index)}
                onFocus={() => setHoveredIndex(index)}
                onBlur={() => setHoveredIndex(null)}
                tabIndex={0}
                aria-label={`${point.label}: ${point.blocked} blocked, ${point.suspicious} suspicious, ${point.critical} critical (sample data)`}
              />
            );
          })}
        </svg>

        {/* Floating tooltip */}
        {hoveredPoint && (
          <div
            className="pointer-events-none absolute top-2 z-20 w-44 rounded-xl border border-cyan-500/30 bg-[#071124]/95 p-3 shadow-2xl shadow-black/60 backdrop-blur-md"
            style={{
              left: hoveredXPercent > 65 ? undefined : `calc(${hoveredXPercent}% + 10px)`,
              right:
                hoveredXPercent > 65
                  ? `calc(${100 - hoveredXPercent}% + 10px)`
                  : undefined,
            }}
          >
            <div className="mb-1.5 flex items-center justify-between border-b border-navy-700/70 pb-1">
              <span className="text-xs font-semibold text-white">
                {hoveredPoint.label}
              </span>
              <span className="text-[10px] font-medium uppercase tracking-wider text-cyan-400">
                Sample
              </span>
            </div>
            <ul className="space-y-1 text-xs">
              {SERIES.filter((s) => activeSeries[s.key]).map((s) => (
                <li key={s.key} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-slate-300">
                    <span className={`h-2 w-2 rounded-full ${s.dotClass}`} />
                    {s.label.split(' ')[0]}
                  </span>
                  <span className="font-semibold text-white tabular-nums">
                    {hoveredPoint[s.key]}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
