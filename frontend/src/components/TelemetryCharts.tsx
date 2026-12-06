import React, { useMemo, useState } from 'react';
import { HistoryResponse, LangMode } from '../types';
import { formatBytes, formatShortTime, formatSpeed, pct } from '../utils/format';
import { t } from '../utils/i18n';

interface MultiSeriesChartProps {
  title: string;
  unitLabel: string;
  timestamps: number[];
  hours: number;
  series: {
    name: string;
    color: string;
    dashed?: boolean;
    fill?: boolean;
    values: number[];
  }[];
  formatValue: (v: number) => string;
  fixedMax?: number;
}

export const InteractiveChart: React.FC<MultiSeriesChartProps> = ({
  title,
  unitLabel,
  timestamps,
  hours,
  series,
  formatValue,
  fixedMax,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const w = 640;
  const h = 160;
  const padL = 8;
  const padR = 8;
  const padT = 12;
  const padB = 22;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const allVals = series.flatMap((s) => s.values);
  const rawMax = fixedMax ?? Math.max(1, ...allVals) * 1.12;
  const maxVal = rawMax > 0 ? rawMax : 1;

  const count = timestamps.length;
  const toX = (i: number) => (count <= 1 ? padL : padL + (i / (count - 1)) * plotW);
  const toY = (v: number) => padT + plotH - Math.max(0, Math.min(1, v / maxVal)) * plotH;

  const hoverPoint =
    hoverIdx !== null && hoverIdx >= 0 && hoverIdx < count
      ? {
          x: toX(hoverIdx),
          ts: timestamps[hoverIdx],
          items: series.map((s) => ({
            name: s.name,
            color: s.color,
            val: s.values[hoverIdx] ?? 0,
          })),
        }
      : null;

  return (
    <div className="orbital-card rounded-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="text-xs font-semibold text-[var(--text-primary)]">{title}</div>
        <div className="flex items-center gap-3 text-[11px] font-mono-num">
          {series.map((s) => (
            <span key={s.name} className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span
                className="w-2.5 h-0.5 inline-block"
                style={{
                  backgroundColor: s.dashed ? 'transparent' : s.color,
                  borderTop: s.dashed ? `2px dashed ${s.color}` : undefined,
                }}
              />
              {s.name}
            </span>
          ))}
          <span className="text-[var(--text-muted)]">{unitLabel}</span>
        </div>
      </div>

      <div className="relative w-full h-44 rounded-xl bg-[var(--bg-canvas)]/45 border border-[var(--border-subtle)] overflow-hidden">
        {count < 2 ? (
          <div className="w-full h-full flex items-center justify-center text-xs font-mono-num text-[var(--text-muted)]">
            Collecting samples...
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${w} ${h}`}
            preserveAspectRatio="none"
            className="w-full h-full cursor-crosshair"
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const rel = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              setHoverIdx(Math.round(rel * (count - 1)));
            }}
            onMouseLeave={() => setHoverIdx(null)}
          >
            {[0.25, 0.5, 0.75].map((r) => {
              const y = padT + plotH * (1 - r);
              return (
                <line
                  key={r}
                  x1={padL}
                  y1={y}
                  x2={w - padR}
                  y2={y}
                  stroke="var(--grid-line)"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
              );
            })}

            {series.map((s) => {
              const d = s.values
                .map((v, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(v).toFixed(1)}`)
                .join(' ');
              const area = `${d} L ${toX(count - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${padL} ${(padT + plotH).toFixed(1)} Z`;
              return (
                <g key={s.name}>
                  {s.fill && <path d={area} fill={s.color} opacity="0.14" />}
                  <path
                    d={d}
                    fill="none"
                    stroke={s.color}
                    strokeWidth="2"
                    strokeDasharray={s.dashed ? '5 4' : undefined}
                  />
                </g>
              );
            })}

            {hoverPoint && (
              <line
                x1={hoverPoint.x}
                y1={padT}
                x2={hoverPoint.x}
                y2={padT + plotH}
                stroke="var(--text-muted)"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
            )}

            {/* Time labels */}
            <text x={padL + 4} y={h - 6} fill="var(--text-muted)" fontSize="10" fontFamily="JetBrains Mono, monospace">
              {formatShortTime(timestamps[0], hours)}
            </text>
            <text
              x={w / 2}
              y={h - 6}
              textAnchor="middle"
              fill="var(--text-muted)"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              {formatShortTime(timestamps[Math.floor(count / 2)], hours)}
            </text>
            <text
              x={w - padR - 4}
              y={h - 6}
              textAnchor="end"
              fill="var(--text-muted)"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              {formatShortTime(timestamps[count - 1], hours)}
            </text>
          </svg>
        )}

        {hoverPoint && (
          <div className="pointer-events-none absolute top-2 right-2 px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-strong)] shadow-md text-[11px] font-mono-num">
            <div className="text-[var(--text-muted)] mb-0.5">{formatShortTime(hoverPoint.ts, hours)}</div>
            {hoverPoint.items.map((it) => (
              <div key={it.name} className="flex items-center justify-between gap-3">
                <span style={{ color: it.color }}>{it.name}</span>
                <span className="text-[var(--text-primary)]">{formatValue(it.val)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const ResourceCharts: React.FC<{ history: HistoryResponse; hours: number; lang: LangMode }> = ({
  history,
  hours,
  lang,
}) => {
  const tr = t(lang);
  const res = history.resources || [];
  const ts = res.map((r) => r.ts);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <InteractiveChart
        title={tr.cpu}
        unitLabel="0 – 100%"
        timestamps={ts}
        hours={hours}
        fixedMax={100}
        series={[{ name: 'CPU', color: '#22d3ee', fill: true, values: res.map((r) => r.cpu) }]}
        formatValue={(v) => `${v.toFixed(1)}%`}
      />

      <InteractiveChart
        title={`${tr.memory} & ${tr.swap}`}
        unitLabel="%"
        timestamps={ts}
        hours={hours}
        fixedMax={100}
        series={[
          { name: tr.memory, color: '#818cf8', fill: true, values: res.map((r) => pct(r.mem_used, r.mem_total)) },
          {
            name: tr.swap,
            color: '#f59e0b',
            dashed: true,
            values: res.map((r) => pct(r.swap_used, r.swap_total)),
          },
        ]}
        formatValue={(v) => `${v.toFixed(1)}%`}
      />

      <InteractiveChart
        title={tr.netSpeed}
        unitLabel="B/s"
        timestamps={ts}
        hours={hours}
        series={[
          { name: tr.download, color: '#22d3ee', fill: true, values: res.map((r) => r.net_rx_speed) },
          { name: tr.upload, color: '#818cf8', dashed: true, values: res.map((r) => r.net_tx_speed) },
        ]}
        formatValue={(v) => formatSpeed(v)}
      />

      <InteractiveChart
        title={tr.diskIo}
        unitLabel="B/s"
        timestamps={ts}
        hours={hours}
        series={[
          { name: 'Read', color: '#10b981', fill: true, values: res.map((r) => r.disk_read_speed) },
          { name: 'Write', color: '#f97316', dashed: true, values: res.map((r) => r.disk_write_speed) },
        ]}
        formatValue={(v) => formatSpeed(v)}
      />

      <InteractiveChart
        title={tr.connections}
        unitLabel="count"
        timestamps={ts}
        hours={hours}
        series={[
          { name: 'TCP', color: '#22d3ee', values: res.map((r) => r.tcp_conns) },
          { name: 'UDP', color: '#a78bfa', values: res.map((r) => r.udp_conns) },
          { name: 'Procs', color: '#10b981', dashed: true, values: res.map((r) => r.processes) },
        ]}
        formatValue={(v) => `${Math.round(v)}`}
      />

      <InteractiveChart
        title={tr.disk}
        unitLabel={res[0] ? formatBytes(res[0].disk_total, 1) : ''}
        timestamps={ts}
        hours={hours}
        fixedMax={100}
        series={[
          { name: tr.disk, color: '#10b981', fill: true, values: res.map((r) => pct(r.disk_used, r.disk_total)) },
        ]}
        formatValue={(v) => `${v.toFixed(1)}%`}
      />
    </div>
  );
};

const LAT_COLORS = ['#22d3ee', '#818cf8', '#10b981', '#f59e0b', '#f43f5e'];

function despikeValues(vals: (number | null)[]): (number | null)[] {
  const valid = vals.filter((v): v is number => v !== null).sort((a, b) => a - b);
  if (valid.length < 5) return vals;
  const median = valid[Math.floor(valid.length / 2)];
  const devs = valid.map((v) => Math.abs(v - median)).sort((a, b) => a - b);
  const mad = Math.max(devs[Math.floor(devs.length / 2)] || 1, 8);
  const cap = median + mad * 4.5;
  return vals.map((v) => (v !== null && v > cap ? cap : v));
}

export const LatencyDetailChart: React.FC<{ history: HistoryResponse; hours: number; lang: LangMode }> = ({
  history,
  hours,
  lang,
}) => {
  const tr = t(lang);
  const targets = Object.keys(history.latency || {});
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [despike, setDespike] = useState(false);
  const [zoomStart, setZoomStart] = useState(0);
  const [zoomEnd, setZoomEnd] = useState(100);

  const visibleTargets = targets.filter((name) => !hidden[name]);

  const { minTs, maxTs, seriesData, summary } = useMemo(() => {
    const allSamples = targets.flatMap((name) => history.latency[name] || []);
    if (allSamples.length === 0) {
      return { minTs: 0, maxTs: 1, seriesData: [], summary: [] };
    }
    const gMin = Math.min(...allSamples.map((s) => s.ts));
    const gMax = Math.max(...allSamples.map((s) => s.ts), gMin + 1);
    const span = gMax - gMin;
    const zMin = gMin + (span * zoomStart) / 100;
    const zMax = gMin + (span * zoomEnd) / 100;

    const sum = targets.map((name, idx) => {
      const pts = (history.latency[name] || []).filter((p) => p.ts >= zMin && p.ts <= zMax);
      const okVals = pts.filter((p) => p.ok).map((p) => p.rtt_ms);
      const loss = pts.length ? ((pts.length - okVals.length) / pts.length) * 100 : 0;
      const raw = pts.map((p) => (p.ok ? p.rtt_ms : null));
      const clean = despike ? despikeValues(raw) : raw;
      return {
        name,
        color: LAT_COLORS[idx % LAT_COLORS.length],
        pts: pts.map((p, i) => ({ ts: p.ts, val: clean[i] })),
        latest: okVals.length ? okVals[okVals.length - 1] : null,
        avg: okVals.length ? okVals.reduce((a, b) => a + b, 0) / okVals.length : null,
        min: okVals.length ? Math.min(...okVals) : null,
        max: okVals.length ? Math.max(...okVals) : null,
        loss,
      };
    });

    return {
      minTs: zMin,
      maxTs: Math.max(zMax, zMin + 1),
      seriesData: sum.filter((s) => !hidden[s.name]),
      summary: sum,
    };
  }, [history.latency, targets, hidden, despike, zoomStart, zoomEnd]);

  const w = 820;
  const h = 230;
  const padL = 42;
  const padR = 14;
  const padT = 16;
  const padB = 24;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxRtt = Math.max(
    40,
    ...seriesData.flatMap((s) => s.pts.map((p) => p.val || 0))
  ) * 1.15;

  return (
    <div className="space-y-4">
      <div className="orbital-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex flex-wrap items-center gap-2">
            {summary.map((s) => {
              const isOff = Boolean(hidden[s.name]);
              return (
                <button
                  key={s.name}
                  onClick={() => setHidden((prev) => ({ ...prev, [s.name]: !prev[s.name] }))}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono-num border cursor-pointer transition-opacity ${
                    isOff ? 'opacity-40' : 'opacity-100'
                  } bg-[var(--bg-chip)] border-[var(--border-subtle)]`}
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                  <span>{s.name}</span>
                </button>
              );
            })}
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={despike}
              onChange={(e) => setDespike(e.target.checked)}
              className="accent-cyan-400"
            />
            {tr.despike}
          </label>
        </div>

        <div className="w-full h-56 rounded-xl bg-[var(--bg-canvas)]/45 border border-[var(--border-subtle)] overflow-hidden">
          {visibleTargets.length === 0 || seriesData.every((s) => s.pts.length < 2) ? (
            <div className="w-full h-full flex items-center justify-center text-xs font-mono-num text-[var(--text-muted)]">
              Collecting probe samples...
            </div>
          ) : (
            <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="w-full h-full">
              {[0, 0.25, 0.5, 0.75, 1].map((r) => {
                const y = padT + plotH * (1 - r);
                const val = Math.round(maxRtt * r);
                return (
                  <g key={r}>
                    <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="var(--grid-line)" strokeWidth="1" />
                    <text
                      x={padL - 6}
                      y={y + 3}
                      textAnchor="end"
                      fill="var(--text-muted)"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {seriesData.map((s) => {
                let d = '';
                let open = false;
                for (const p of s.pts) {
                  if (p.val === null) {
                    open = false;
                    continue;
                  }
                  const x = padL + ((p.ts - minTs) / (maxTs - minTs)) * plotW;
                  const y = padT + plotH - Math.min(1, p.val / maxRtt) * plotH;
                  d += `${open ? 'L' : 'M'} ${x.toFixed(1)} ${y.toFixed(1)} `;
                  open = true;
                }
                return <path key={s.name} d={d} fill="none" stroke={s.color} strokeWidth="2" />;
              })}

              <text x={padL} y={h - 6} fill="var(--text-muted)" fontSize="10" fontFamily="JetBrains Mono, monospace">
                {formatShortTime(minTs, hours)}
              </text>
              <text
                x={w - padR}
                y={h - 6}
                textAnchor="end"
                fill="var(--text-muted)"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {formatShortTime(maxTs, hours)}
              </text>
            </svg>
          )}
        </div>

        {/* Zoom Window Scrubber */}
        <div className="grid grid-cols-2 gap-4 mt-3 text-[11px] font-mono-num text-[var(--text-muted)]">
          <label className="flex items-center gap-2">
            <span>{tr.zoomStart}</span>
            <input
              type="range"
              min={0}
              max={Math.max(0, zoomEnd - 10)}
              value={zoomStart}
              onChange={(e) => setZoomStart(Number(e.target.value))}
              className="flex-1 accent-cyan-400"
            />
            <span>{zoomStart}%</span>
          </label>
          <label className="flex items-center gap-2">
            <span>{tr.zoomEnd}</span>
            <input
              type="range"
              min={Math.min(100, zoomStart + 10)}
              max={100}
              value={zoomEnd}
              onChange={(e) => setZoomEnd(Number(e.target.value))}
              className="flex-1 accent-indigo-400"
            />
            <span>{zoomEnd}%</span>
          </label>
        </div>
      </div>

      {/* Probe Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {summary.map((s) => (
          <div key={s.name} className="orbital-card rounded-xl p-3.5 text-xs font-mono-num">
            <div className="flex items-center justify-between mb-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                {s.name}
              </span>
              <span className={s.loss > 0 ? 'text-rose-400' : 'text-emerald-400'}>
                {tr.loss} {s.loss.toFixed(1)}%
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-[11px]">
              <div>
                <div className="text-[var(--text-muted)]">NOW</div>
                <div className="text-[var(--text-primary)] font-semibold">
                  {s.latest !== null ? `${Math.round(s.latest)} ms` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">AVG</div>
                <div className="text-[var(--text-primary)]">
                  {s.avg !== null ? `${Math.round(s.avg)} ms` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">MIN/MAX</div>
                <div className="text-[var(--text-secondary)]">
                  {s.min !== null && s.max !== null ? `${Math.round(s.min)}/${Math.round(s.max)}` : '—'}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
