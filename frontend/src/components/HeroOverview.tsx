import React from 'react';
import { Activity, ArrowDown, ArrowUp, Cpu, HardDriveDownload, Server } from 'lucide-react';
import { FleetPoint, ServerNode, TopStatMode, LangMode } from '../types';
import { formatBytes, formatSpeed, pct } from '../utils/format';
import { t } from '../utils/i18n';
import { WorldMap } from './WorldMap';

interface HeroOverviewProps {
  servers: ServerNode[];
  onlineCount: number;
  totalCount: number;
  fleetHistory: FleetPoint[];
  topStat: TopStatMode;
  showMap: boolean;
  selectedRegion: string;
  onSelectRegion: (r: string) => void;
  onSelectServer: (id: string) => void;
  onChangeTopStat: (mode: TopStatMode) => void;
  lang: LangMode;
}

export const HeroOverview: React.FC<HeroOverviewProps> = ({
  servers,
  onlineCount,
  totalCount,
  fleetHistory,
  topStat,
  showMap,
  selectedRegion,
  onSelectRegion,
  onSelectServer,
  onChangeTopStat,
  lang,
}) => {
  const tr = t(lang);

  const onlineServers = servers.filter((s) => s.online);
  const totalRxSpeed = onlineServers.reduce((acc, s) => acc + (s.metrics.net_rx_speed || 0), 0);
  const totalTxSpeed = onlineServers.reduce((acc, s) => acc + (s.metrics.net_tx_speed || 0), 0);
  const totalRxBytes = servers.reduce((acc, s) => acc + (s.metrics.net_rx_total || 0), 0);
  const totalTxBytes = servers.reduce((acc, s) => acc + (s.metrics.net_tx_total || 0), 0);

  const avgCpu = onlineServers.length
    ? onlineServers.reduce((a, s) => a + (s.metrics.cpu || 0), 0) / onlineServers.length
    : 0;
  const avgMem = onlineServers.length
    ? onlineServers.reduce((a, s) => a + pct(s.metrics.mem_used, s.metrics.mem_total), 0) / onlineServers.length
    : 0;

  let peakNode: ServerNode | null = null;
  let peakValue = '';
  if (onlineServers.length > 0) {
    if (topStat === 'cpu') {
      peakNode = [...onlineServers].sort((a, b) => (b.metrics.cpu || 0) - (a.metrics.cpu || 0))[0];
      peakValue = `${(peakNode.metrics.cpu || 0).toFixed(1)}%`;
    } else if (topStat === 'memory') {
      peakNode = [...onlineServers].sort(
        (a, b) => pct(b.metrics.mem_used, b.metrics.mem_total) - pct(a.metrics.mem_used, a.metrics.mem_total)
      )[0];
      peakValue = `${pct(peakNode.metrics.mem_used, peakNode.metrics.mem_total).toFixed(1)}%`;
    } else {
      peakNode = [...onlineServers].sort(
        (a, b) =>
          (b.metrics.net_rx_speed || 0) + (b.metrics.net_tx_speed || 0) -
          ((a.metrics.net_rx_speed || 0) + (a.metrics.net_tx_speed || 0))
      )[0];
      peakValue = formatSpeed((peakNode.metrics.net_rx_speed || 0) + (peakNode.metrics.net_tx_speed || 0));
    }
  }

  // Build 10-min SVG dual-area sparkline
  const pts = fleetHistory.slice(-120);
  const w = 360;
  const h = 76;
  const maxRate = Math.max(
    1024,
    ...pts.map((p) => Math.max(p.rx_speed || 0, p.tx_speed || 0))
  );

  const buildPath = (getter: (p: FleetPoint) => number) => {
    if (pts.length < 2) return '';
    return pts
      .map((p, idx) => {
        const x = (idx / (pts.length - 1)) * w;
        const y = h - Math.min(1, getter(p) / maxRate) * (h - 10) - 4;
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const rxLine = buildPath((p) => p.rx_speed || 0);
  const txLine = buildPath((p) => p.tx_speed || 0);
  const rxArea = rxLine ? `${rxLine} L ${w} ${h} L 0 ${h} Z` : '';

  return (
    <section className={`grid gap-4 mb-6 ${showMap ? 'lg:grid-cols-12' : 'grid-cols-1'}`}>
      {/* Left KPI & Aggregate Sparkline */}
      <div className={`${showMap ? 'lg:col-span-6' : ''} grid grid-cols-1 sm:grid-cols-2 gap-4`}>
        {/* Card 1: Fleet Online & Avg */}
        <div className="orbital-card border-t-2 border-t-[#00c2de] p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--text-secondary)] flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-[#00c2de]" />
              {tr.onlineFleet}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-mono-num bg-emerald-500/10 text-emerald-400 border border-emerald-500/25">
              <span className="amd-dot w-1.5 h-1.5 bg-emerald-400 animate-pulse" />
              NOMINAL
            </span>
          </div>
          <div className="my-3">
            <div className="font-mono-num text-3xl font-bold tracking-tight text-[var(--text-primary)]">
              {onlineCount} <span className="text-base font-normal text-[var(--text-muted)]">/ {totalCount}</span>
            </div>
          </div>
          <div className="pt-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs">
            <span className="text-[var(--text-muted)]">{tr.avgLoad}</span>
            <span className="font-mono-num text-[var(--text-secondary)]">
              {avgCpu.toFixed(1)}% · {avgMem.toFixed(1)}%
            </span>
          </div>
        </div>

        {/* Card 2: Peak Node (switchable) */}
        <div className="orbital-card border-t-2 border-t-[#c1a968] p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--text-secondary)] flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-[#c1a968]" />
              {tr.peakNode}
            </span>
            <div className="flex items-center gap-1 bg-[var(--bg-chip)] p-0.5 border border-[var(--border-subtle)]">
              {(['cpu', 'memory', 'net'] as TopStatMode[]).map((m) => (
                <button
                  key={m}
                  onClick={() => onChangeTopStat(m)}
                  className={`px-1.5 py-0.5 text-[10px] font-mono-num uppercase cursor-pointer transition-colors ${
                    topStat === m
                      ? 'bg-[#c1a968] text-[#130f05] font-bold'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {m === 'memory' ? 'RAM' : m}
                </button>
              ))}
            </div>
          </div>
          <div className="my-3">
            {peakNode ? (
              <button
                onClick={() => onSelectServer(peakNode!.id)}
                className="text-left group cursor-pointer w-full"
              >
                <div className="font-mono-num text-2xl font-bold text-[var(--text-primary)] group-hover:text-cyan-400 transition-colors">
                  {peakValue}
                </div>
                <div className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                  {peakNode.name} <span className="text-[var(--text-muted)]">({peakNode.alias || peakNode.hostname})</span>
                </div>
              </button>
            ) : (
              <div className="font-mono-num text-2xl text-[var(--text-muted)]">—</div>
            )}
          </div>
          <div className="pt-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs">
            <span className="text-[var(--text-muted)]">{tr.totalTraffic}</span>
            <span className="font-mono-num text-[var(--text-secondary)]">
              ↓{formatBytes(totalRxBytes, 1)} · ↑{formatBytes(totalTxBytes, 1)}
            </span>
          </div>
        </div>

        {/* Card 3 (Span 2): Live Bandwidth + 10m Sparkline */}
        <div className="orbital-card rounded-2xl p-4 sm:p-5 sm:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
            <div>
              <div className="text-xs font-medium text-[var(--text-secondary)] flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-cyan-400" />
                {tr.liveBandwidth}
                <span className="text-[11px] font-mono-num text-[var(--text-muted)] ml-1">· {tr.last10m}</span>
              </div>
              <div className="flex items-center gap-5 mt-1.5">
                <div className="flex items-center gap-1.5 font-mono-num text-lg sm:text-xl font-bold text-[var(--accent-rx)]">
                  <ArrowDown className="w-4 h-4" />
                  <span>{formatSpeed(totalRxSpeed)}</span>
                </div>
                <div className="flex items-center gap-1.5 font-mono-num text-lg sm:text-xl font-bold text-[var(--accent-tx)]">
                  <ArrowUp className="w-4 h-4" />
                  <span>{formatSpeed(totalTxSpeed)}</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-mono-num text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 bg-[var(--accent-rx)] inline-block" />
                {tr.download}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 border-t border-dashed border-[var(--accent-tx)] inline-block" />
                {tr.upload}
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-chip)]">
                <HardDriveDownload className="w-3 h-3" />
                PEAK {formatSpeed(maxRate)}
              </span>
            </div>
          </div>

          <div className="w-full h-20 rounded-xl bg-[var(--bg-canvas)]/45 border border-[var(--border-subtle)] overflow-hidden">
            <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="w-full h-full">
              <defs>
                <linearGradient id="rxGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent-rx)" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="var(--accent-rx)" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              {rxArea && <path d={rxArea} fill="url(#rxGrad)" />}
              {rxLine && <path d={rxLine} fill="none" stroke="var(--accent-rx)" strokeWidth="2" />}
              {txLine && (
                <path d={txLine} fill="none" stroke="var(--accent-tx)" strokeWidth="1.7" strokeDasharray="4 3" />
              )}
            </svg>
          </div>
        </div>
      </div>

      {/* Right Interactive Coordinate Map */}
      {showMap && (
        <div className="lg:col-span-6">
          <WorldMap
            servers={servers}
            selectedRegion={selectedRegion}
            onSelectRegion={onSelectRegion}
            onSelectServer={onSelectServer}
            lang={lang}
          />
        </div>
      )}
    </section>
  );
};
