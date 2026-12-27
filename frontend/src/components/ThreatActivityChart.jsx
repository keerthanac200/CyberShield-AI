import { useMemo, useState } from 'react';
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
    color: '#315E91',
    dotClass: 'bg-[#315E91]',
    fillId: 'cs-light-blocked',
    fillOpacity: 0.1,
  },
  {
    key: 'suspicious',
    label: 'Suspicious Signals',
    color: '#C28B20',
    dotClass: 'bg-[#C28B20]',
    fillId: 'cs-light-suspicious',
    fillOpacity: 0.07,
  },
  {
    key: 'critical',
    label: 'Critical Alerts',
    color: '#C53030',
    dotClass: 'bg-[#C53030]',
    fillId: 'cs-light-critical',
    fillOpacity: 0.06,
  },
];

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

  const width = 760;
  const height = 250;
  const padding = { top: 16, right: 16, bottom: 32, left: 42 };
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
      className="cs-card flex h-full flex-col p-5"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="threat-activity-heading"
              className="text-[14.5px] font-semibold tracking-[-0.01em] text-[#202938]"
            >
              Threat Activity Trend
            </h2>
            <DemoBadge label="Sample" tone="slate" />
          </div>
          <p className="mt-0.5 text-xs text-[#697586]">
            Illustrative event volume across selected window (not live telemetry)
          </p>
        </div>

        <div
          role="group"
          aria-label="Select sample time window"
          className="inline-flex w-fit items-center rounded-md border border-[#E6E5DF] bg-[#F3F1EB] p-0.5"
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
                className={`rounded-[5px] px-2.5 py-1 text-[11.5px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40 ${
                  selected
                    ? 'bg-white text-[#202938] shadow-[0_1px_2px_rgba(32,41,56,0.08)]'
                    : 'text-[#697586] hover:text-[#202938]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Legend toggles */}
      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        {SERIES.map((series) => {
          const enabled = activeSeries[series.key];
          return (
            <button
              key={series.key}
              type="button"
              onClick={() => toggleSeries(series.key)}
              aria-pressed={enabled}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11.5px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40 ${
                enabled
                  ? 'border-[#E6E5DF] bg-[#F8F7F3] text-[#202938]'
                  : 'border-transparent bg-transparent text-[#8892A2] line-through'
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
        className="relative mt-4 w-full flex-1"
        onMouseLeave={() => setHoveredIndex(null)}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-[220px] w-full overflow-visible sm:h-[250px]"
          role="img"
          aria-label={`Threat activity sample trend chart for ${range.toUpperCase()} window`}
        >
          <defs>
            {SERIES.map((series) => (
              <linearGradient
                key={series.fillId}
                id={series.fillId}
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
                  stroke={tick === 0 ? '#D4D2C9' : '#EEEDE8'}
                  strokeWidth="1"
                />
                <text
                  x={padding.left - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#8892A2] text-[11px] tabular-nums"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Subtle area fills */}
          {SERIES.map((series) => {
            if (!activeSeries[series.key]) return null;
            return (
              <path
                key={`area-${series.key}`}
                d={buildAreaPath(seriesPoints[series.key], baselineY)}
                fill={`url(#${series.fillId})`}
              />
            );
          })}

          {/* Lines */}
          {SERIES.map((series) => {
            if (!activeSeries[series.key]) return null;
            return (
              <path
                key={`line-${series.key}`}
                d={buildSmoothLinePath(seriesPoints[series.key])}
                fill="none"
                stroke={series.color}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          })}

          {/* Vertical hover guide */}
          {hoveredIndex !== null && data.length > 0 && (
            <line
              x1={seriesPoints.blocked[hoveredIndex].x}
              y1={padding.top}
              x2={seriesPoints.blocked[hoveredIndex].x}
              y2={baselineY}
              stroke="#C9D8E8"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          )}

          {/* Nodes */}
          {SERIES.map((series) => {
            if (!activeSeries[series.key]) return null;
            return seriesPoints[series.key].map((pt, idx) => {
              const isHovered = hoveredIndex === idx;
              return (
                <circle
                  key={`${series.key}-${pt.label}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={isHovered ? 4 : 2.5}
                  fill="#FFFFFF"
                  stroke={series.color}
                  strokeWidth={isHovered ? 2.2 : 1.75}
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
                className={`text-[11px] ${
                  isHovered ? 'fill-[#202938] font-semibold' : 'fill-[#697586]'
                }`}
              >
                {point.label}
              </text>
            );
          })}

          {/* Hit bands */}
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

        {hoveredPoint && (
          <div
            className="pointer-events-none absolute top-2 z-20 w-44 rounded-md border border-[#E6E5DF] bg-white p-3"
            style={{
              left: hoveredXPercent > 65 ? undefined : `calc(${hoveredXPercent}% + 10px)`,
              right:
                hoveredXPercent > 65
                  ? `calc(${100 - hoveredXPercent}% + 10px)`
                  : undefined,
              boxShadow: '0 8px 24px rgba(32, 41, 56, 0.1), 0 2px 6px rgba(32, 41, 56, 0.05)',
            }}
          >
            <div className="mb-1.5 flex items-center justify-between border-b border-[#EEEDE8] pb-1">
              <span className="text-xs font-semibold text-[#202938]">
                {hoveredPoint.label}
              </span>
              <span className="text-[10px] font-medium text-[#8C6214] uppercase">
                Sample
              </span>
            </div>
            <ul className="space-y-1 text-xs">
              {SERIES.filter((s) => activeSeries[s.key]).map((s) => (
                <li key={s.key} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[#4B5565]">
                    <span className={`h-2 w-2 rounded-full ${s.dotClass}`} />
                    {s.label.split(' ')[0]}
                  </span>
                  <span className="font-semibold text-[#202938] tabular-nums">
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
