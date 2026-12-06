import React, { useEffect, useState } from 'react';
import { ArrowLeft, Cpu, Globe, HardDrive, Network, Server } from 'lucide-react';
import { HistoryResponse, LangMode, ServerNode } from '../types';
import { formatBytes, formatExpiryCountdown, formatSpeed, formatUptime } from '../utils/format';
import { t } from '../utils/i18n';
import { CountryFlag, OsBadge } from './Flags';
import { LatencyDetailChart, ResourceCharts } from './TelemetryCharts';

interface ServerDetailProps {
  server: ServerNode;
  initialTab: 'resources' | 'latency';
  lang: LangMode;
  onBack: () => void;
}

const TIME_WINDOWS = [
  { label: '10m', hours: 0.167 },
  { label: '30m', hours: 0.5 },
  { label: '1h', hours: 1 },
  { label: '6h', hours: 6 },
  { label: '12h', hours: 12 },
  { label: '24h', hours: 24 },
];

export const ServerDetail: React.FC<ServerDetailProps> = ({ server, initialTab, lang, onBack }) => {
  const tr = t(lang);
  const [tab, setTab] = useState<'resources' | 'latency'>(initialTab);
  const [hours, setHours] = useState<number>(0.167);
  const [history, setHistory] = useState<HistoryResponse>({
    resources: [],
    latency: {},
    uptime_segments: [],
    uptime_pct: 100,
  });

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await fetch(`./api/history?id=${encodeURIComponent(server.id)}&hours=${hours}`);
        if (!res.ok) return;
        const data = (await res.json()) as HistoryResponse;
        if (active) setHistory(data);
      } catch {
        // ignore transient errors
      }
    };
    load();
    const timer = window.setInterval(load, hours <= 0.2 ? 4000 : 12000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [server.id, hours]);

  const m = server.metrics;

  return (
    <div className="space-y-5">
      {/* Top Breadcrumb & Title */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-cyan-400/50 text-xs font-medium text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {tr.backToFleet}
          </button>

          <div className="flex items-center gap-2.5">
            <CountryFlag code={server.geo.country_code} className="w-6 h-4 rounded-[3px]" />
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display font-bold text-lg sm:text-xl text-[var(--text-primary)]">
                  {server.name}
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-mono-num border ${
                    server.online
                      ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25'
                      : 'text-rose-400 bg-rose-500/10 border-rose-500/25'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${server.online ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                  {server.online ? tr.online : tr.offline} · {formatUptime(m.uptime || 0, lang)}
                </span>
                <OsBadge osId={server.system.os_id} osName={server.system.os_name} />
                {server.provider && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-indigo-500/15 text-indigo-300 border border-indigo-400/30">
                    {server.provider}
                  </span>
                )}
              </div>
              <div className="text-xs font-mono-num text-[var(--text-muted)] mt-0.5">
                {server.alias || server.hostname} · {server.geo.city}, {server.geo.country} · {server.geo.isp}
                {server.geo.asn ? ` (${server.geo.asn})` : ''}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] font-mono-num text-[var(--text-muted)]">
          <span className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
            agent v{server.system.agent_version || '1.0.0'}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
            {server.group_name}
          </span>
        </div>
      </div>

      {/* Spec Matrix & Live Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="orbital-card rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-cyan-400 mb-3 flex items-center gap-1.5">
            <Server className="w-3.5 h-3.5" />
            {tr.machineSpecs}
          </div>
          <div className="divide-y divide-dashed divide-[var(--border-subtle)] text-xs">
            <div className="py-2 flex justify-between gap-4">
              <span className="text-[var(--text-muted)]">{tr.systemOs}</span>
              <span className="font-mono-num text-[var(--text-primary)] text-right">
                {server.system.os_name} ({server.system.kernel})
              </span>
            </div>
            <div className="py-2 flex justify-between gap-4">
              <span className="text-[var(--text-muted)]">{tr.cpuModel}</span>
              <span className="font-mono-num text-[var(--text-primary)] text-right">
                {server.system.cpu_model} × {server.system.cpu_cores}
              </span>
            </div>
            <div className="py-2 flex justify-between gap-4">
              <span className="text-[var(--text-muted)]">{tr.architecture}</span>
              <span className="font-mono-num text-[var(--text-primary)] text-right">
                {server.system.arch} · {m.processes || 0} procs
              </span>
            </div>
            <div className="py-2 flex justify-between gap-4">
              <span className="text-[var(--text-muted)]">{tr.memorySwap}</span>
              <span className="font-mono-num text-[var(--text-primary)] text-right">
                {formatBytes(m.mem_used || 0, 1)} / {formatBytes(server.system.mem_total || 0, 1)} · Swap{' '}
                {formatBytes(m.swap_used || 0, 1)} / {formatBytes(server.system.swap_total || 0, 1)}
              </span>
            </div>
            <div className="py-2 flex justify-between gap-4">
              <span className="text-[var(--text-muted)]">{tr.diskIo}</span>
              <span className="font-mono-num text-[var(--text-primary)] text-right">
                {formatBytes(m.disk_used || 0, 1)} / {formatBytes(server.system.disk_total || 0, 1)} · R{' '}
                {formatSpeed(m.disk_read_speed || 0)} · W {formatSpeed(m.disk_write_speed || 0)}
              </span>
            </div>
          </div>
        </div>

        <div className="orbital-card rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-indigo-400 mb-3 flex items-center gap-1.5">
            <Network className="w-3.5 h-3.5" />
            {tr.telemetrySummary}
          </div>
          <div className="divide-y divide-dashed divide-[var(--border-subtle)] text-xs">
            <div className="py-2 flex justify-between gap-4">
              <span className="text-[var(--text-muted)]">{tr.locationIsp}</span>
              <span className="font-mono-num text-[var(--text-primary)] text-right">
                {server.geo.city || '—'}, {server.geo.region || server.geo.country} · {server.geo.isp || '—'}
              </span>
            </div>
            <div className="py-2 flex justify-between gap-4">
              <span className="text-[var(--text-muted)]">{tr.provider}</span>
              <span className="font-mono-num text-[var(--text-primary)] text-right">
                {server.provider || server.geo.isp || '—'}
                {server.expiry ? ` · ${server.expiry}` : ''}
                {(() => {
                  const exp = formatExpiryCountdown(server.expiry, lang);
                  return exp ? ` (${exp.label})` : '';
                })()}
                {server.price ? ` · ${server.price}` : ''}
              </span>
            </div>
            <div className="py-2 flex justify-between gap-4">
              <span className="text-[var(--text-muted)]">{tr.routeInfo}</span>
              <span className="font-mono-num text-cyan-300 text-right">
                {server.custom_route ||
                  server.route?.summary ||
                  [server.route?.ct, server.route?.cu, server.route?.cm].filter(Boolean).join(' · ') ||
                  '—'}
              </span>
            </div>
            <div className="py-2 flex justify-between gap-4">
              <span className="text-[var(--text-muted)]">{tr.transit}</span>
              <span className="font-mono-num text-[var(--text-primary)] text-right">
                {[server.geo.asn, server.route?.transit].filter(Boolean).join(' · ') || '—'}
              </span>
            </div>
            {(server.geo.public_ipv4 || server.geo.public_ipv6) && (
              <div className="py-2 flex justify-between gap-4">
                <span className="text-[var(--text-muted)]">{tr.ipAddress}</span>
                <span className="font-mono-num text-cyan-300 text-right break-all">
                  {[server.geo.public_ipv4, server.geo.public_ipv6].filter(Boolean).join(' · ')}
                </span>
              </div>
            )}
            <div className="py-2 flex justify-between gap-4">
              <span className="text-[var(--text-muted)]">{tr.load}</span>
              <span className="font-mono-num text-[var(--text-primary)] text-right">
                {m.load1?.toFixed(2)} · {m.load5?.toFixed(2)} · {m.load15?.toFixed(2)}
              </span>
            </div>
            <div className="py-2 flex justify-between gap-4">
              <span className="text-[var(--text-muted)]">{tr.connections}</span>
              <span className="font-mono-num text-[var(--text-primary)] text-right">
                TCP {m.tcp_conns || 0} · UDP {m.udp_conns || 0}
              </span>
            </div>
            <div className="py-2 flex justify-between gap-4">
              <span className="text-[var(--text-muted)]">{tr.netSpeed} / {tr.netTotal}</span>
              <span className="font-mono-num text-[var(--text-primary)] text-right">
                ↓ {formatSpeed(m.net_rx_speed || 0)} ({formatBytes(m.net_rx_total || 0, 1)}) · ↑{' '}
                {formatSpeed(m.net_tx_speed || 0)} ({formatBytes(m.net_tx_total || 0, 1)})
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Uptime Availability Strip */}
      {history.uptime_segments.length > 0 && (
        <div className="orbital-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="font-medium text-[var(--text-secondary)]">{tr.uptimeStrip}</span>
            <span className="font-mono-num font-semibold text-emerald-400">
              {history.uptime_pct.toFixed(2)}%
            </span>
          </div>
          <div className="flex items-center gap-1 h-3">
            {history.uptime_segments.map((seg, i) => (
              <span
                key={i}
                className={`flex-1 h-full rounded-[2px] ${
                  seg === 1 ? 'bg-emerald-400/85' : 'bg-rose-500/75'
                }`}
              />
            ))}
          </div>
        </div>
      )}

      {/* Tabs & Time Window Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <button
            onClick={() => setTab('resources')}
            className={`inline-flex items-center gap-1.5 px-3.5 h-8 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
              tab === 'resources' ? 'bg-cyan-500/20 text-cyan-300' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            {tr.resourcesTab}
          </button>
          <button
            onClick={() => setTab('latency')}
            className={`inline-flex items-center gap-1.5 px-3.5 h-8 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
              tab === 'latency' ? 'bg-cyan-500/20 text-cyan-300' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            {tr.latencyTab}
          </button>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          {TIME_WINDOWS.map((tw) => (
            <button
              key={tw.label}
              onClick={() => setHours(tw.hours)}
              className={`px-2.5 h-7 rounded-lg text-xs font-mono-num cursor-pointer transition-colors ${
                hours === tw.hours
                  ? 'bg-cyan-500/20 text-cyan-300 font-semibold'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tw.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'resources' ? (
        <ResourceCharts history={history} hours={hours} lang={lang} />
      ) : (
        <LatencyDetailChart history={history} hours={hours} lang={lang} />
      )}
    </div>
  );
};
