import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Check, Clock, Copy, Cpu, Globe, HardDrive, MemoryStick, Activity, Route } from 'lucide-react';
import { DisplaySettings, ServerNode } from '../types';
import {
  formatBytes,
  formatExpiryCountdown,
  formatSpeed,
  formatUptime,
  latencyTone,
  pct,
  routeBadgeTone,
} from '../utils/format';
import { t } from '../utils/i18n';
import { CountryFlag, OsBadge } from './Flags';

interface ServerCardProps {
  server: ServerNode;
  settings: DisplaySettings;
  onOpenDetail: (id: string, tab?: 'resources' | 'latency') => void;
}

const MeterBar: React.FC<{ value: number; accent: string }> = ({ value, accent }) => {
  const clamped = Math.max(0, Math.min(100, value));
  const barColor =
    clamped >= 90
      ? 'from-rose-500 to-orange-500'
      : clamped >= 75
      ? 'from-amber-400 to-orange-500'
      : accent;
  return (
    <div className="w-full h-1.5 rounded-full bg-[var(--bg-chip)] overflow-hidden">
      <div
        className={`h-full rounded-full bg-gradient-to-r ${barColor} transition-all duration-500`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
};

export const ServerCard: React.FC<ServerCardProps> = ({ server, settings, onOpenDetail }) => {
  const tr = t(settings.lang);
  const [copiedIp, setCopiedIp] = useState(false);
  const m = server.metrics;
  const memPct = pct(m.mem_used, m.mem_total || server.system.mem_total);
  const diskPct = pct(m.disk_used, m.disk_total || server.system.disk_total);
  const cpuPct = m.cpu || 0;
  const expiryInfo = formatExpiryCountdown(server.expiry, settings.lang);
  const route = server.route || {};
  const hasAutoRoute = Boolean(route.ct || route.cu || route.cm);

  return (
    <div
      onClick={() => onOpenDetail(server.id, 'resources')}
      className="orbital-card orbital-card-hover rounded-2xl p-4 flex flex-col justify-between gap-3.5 cursor-pointer relative overflow-hidden"
    >
      {/* Top Status Glow Bar */}
      <div
        className={`absolute top-0 inset-x-0 h-[2px] ${
          server.online
            ? 'bg-gradient-to-r from-emerald-400/80 via-cyan-400/80 to-indigo-400/80'
            : 'bg-gradient-to-r from-rose-500/80 to-rose-700/80'
        }`}
      />

      {/* Header */}
      <div className="flex items-start justify-between gap-2 pt-0.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <CountryFlag code={server.geo.country_code} />
            <h3 className="font-display font-semibold text-sm sm:text-[15px] text-[var(--text-primary)] truncate">
              {server.name}
            </h3>
          </div>
          <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
            <OsBadge osId={server.system.os_id} osName={server.system.os_name} />
            {server.provider && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-indigo-500/15 text-indigo-300 border border-indigo-400/25">
                {server.provider}
              </span>
            )}
            <span className="text-[11px] font-mono-num text-[var(--text-muted)]">
              {server.system.arch || 'amd64'} · {server.alias || server.hostname}
            </span>
          </div>
          {server.geo.public_ipv4 && (
            <div className="flex items-center gap-1.5 mt-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  navigator.clipboard.writeText(server.geo.public_ipv4);
                  setCopiedIp(true);
                  setTimeout(() => setCopiedIp(false), 1500);
                }}
                title="Copy IPv4"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--bg-canvas)]/60 hover:bg-[var(--bg-chip)] border border-[var(--border-subtle)] text-[11px] font-mono-num text-[var(--text-secondary)] cursor-pointer transition-colors"
              >
                <Globe className="w-3 h-3 text-cyan-400 shrink-0" />
                <span>{server.geo.public_ipv4}</span>
                {copiedIp ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-2.5 h-2.5 opacity-60" />}
              </button>
              {server.geo.public_ipv6 && (
                <span
                  title={server.geo.public_ipv6}
                  className="px-1.5 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-mono-num text-emerald-400"
                >
                  IPv6
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col items-end shrink-0 gap-1">
          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-mono-num border ${
              server.online
                ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25'
                : 'text-rose-400 bg-rose-500/10 border-rose-500/25'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${server.online ? 'bg-emerald-400' : 'bg-rose-400'}`} />
            {server.online ? tr.online : tr.offline}
          </span>
          <span className="text-[11px] font-mono-num text-[var(--text-muted)] inline-flex items-center gap-1">
            <Clock className="w-3 h-3" />
            {formatUptime(m.uptime || 0, settings.lang)}
          </span>
        </div>
      </div>

      {/* Resource Meters */}
      <div className="grid grid-cols-1 gap-2.5 text-xs">
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-[var(--text-secondary)] inline-flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-cyan-400" />
              {tr.cpu} <span className="text-[var(--text-muted)] font-mono-num">{server.system.cpu_cores || 1}C</span>
            </span>
            <span className="font-mono-num font-semibold text-[var(--text-primary)]">
              {cpuPct.toFixed(1)}%
              <span className="text-[11px] font-normal text-[var(--text-muted)] ml-1.5">
                {m.load1?.toFixed(2)} {m.load5?.toFixed(2)}
              </span>
            </span>
          </div>
          <MeterBar value={cpuPct} accent="from-cyan-400 to-sky-500" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[var(--text-secondary)] inline-flex items-center gap-1">
                <MemoryStick className="w-3 h-3 text-indigo-400" />
                {tr.memory}
              </span>
              <span className="font-mono-num font-semibold text-[var(--text-primary)]">{memPct.toFixed(0)}%</span>
            </div>
            <MeterBar value={memPct} accent="from-indigo-400 to-violet-500" />
            <div className="text-[10px] font-mono-num text-[var(--text-muted)] mt-1 truncate">
              {formatBytes(m.mem_used || 0, 1)} / {formatBytes(m.mem_total || server.system.mem_total || 0, 1)}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[var(--text-secondary)] inline-flex items-center gap-1">
                <HardDrive className="w-3 h-3 text-emerald-400" />
                {tr.disk}
              </span>
              <span className="font-mono-num font-semibold text-[var(--text-primary)]">{diskPct.toFixed(0)}%</span>
            </div>
            <MeterBar value={diskPct} accent="from-emerald-400 to-teal-500" />
            <div className="text-[10px] font-mono-num text-[var(--text-muted)] mt-1 truncate">
              {formatBytes(m.disk_used || 0, 1)} / {formatBytes(m.disk_total || server.system.disk_total || 0, 1)}
            </div>
          </div>
        </div>
      </div>

      {/* Live Network & Totals */}
      <div className="grid grid-cols-2 gap-2 px-2.5 py-2 rounded-xl bg-[var(--bg-canvas)]/50 border border-[var(--border-subtle)] text-[11px] font-mono-num">
        <div>
          <div className="flex items-center gap-1 text-[var(--accent-rx)] font-semibold">
            <ArrowDown className="w-3 h-3" />
            <span>{formatSpeed(m.net_rx_speed || 0)}</span>
          </div>
          <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
            ∑ {formatBytes(m.net_rx_total || 0, 1)}
          </div>
        </div>
        <div className="text-right">
          <div className="flex items-center justify-end gap-1 text-[var(--accent-tx)] font-semibold">
            <ArrowUp className="w-3 h-3" />
            <span>{formatSpeed(m.net_tx_speed || 0)}</span>
          </div>
          <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
            ∑ {formatBytes(m.net_tx_total || 0, 1)}
          </div>
        </div>
      </div>

      {/* Route & ASN Info Strip */}
      {(server.custom_route || hasAutoRoute || server.geo.asn) && (
        <div className="rounded-xl px-2.5 py-2 bg-[var(--bg-canvas)]/40 border border-[var(--border-subtle)] text-[10px] space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1">
              <Route className="w-3 h-3 text-cyan-400" />
              {tr.routeInfo}
            </span>
            <span className="font-mono-num truncate max-w-[165px]" title={`${server.geo.asn || ''} ${route.transit || ''}`}>
              {[server.geo.asn, route.transit].filter(Boolean).join(' · ') || server.geo.isp}
            </span>
          </div>
          {server.custom_route ? (
            <div className="font-mono-num text-[11px] text-cyan-300 truncate">{server.custom_route}</div>
          ) : (
            <div className="flex flex-wrap items-center gap-1 font-mono-num">
              {(
                [
                  ['CT', route.ct],
                  ['CU', route.cu],
                  ['CM', route.cm],
                ] as const
              )
                .filter(([, v]) => Boolean(v))
                .map(([label, val]) => {
                  const tone = routeBadgeTone(val!);
                  const cls =
                    tone === 'premium'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
                      : tone === 'mid'
                      ? 'bg-indigo-500/15 text-indigo-300 border-indigo-400/30'
                      : 'bg-[var(--bg-chip)] text-[var(--text-secondary)] border-[var(--border-subtle)]';
                  return (
                    <span key={label} className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border ${cls}`}>
                      <span className="opacity-65">{label}</span>
                      <span>{val}</span>
                    </span>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {/* 4-Line Latency Strip */}
      {settings.showLatency && server.latency && server.latency.length > 0 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenDetail(server.id, 'latency');
          }}
          className="text-left rounded-xl p-2 bg-[var(--bg-canvas)]/40 hover:bg-[var(--bg-chip)]/60 border border-[var(--border-subtle)] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)] mb-1.5">
            <span className="inline-flex items-center gap-1">
              <Activity className="w-3 h-3 text-cyan-400" />
              {tr.latency}
            </span>
            <span className="font-mono-num opacity-75">TCP RTT</span>
          </div>
          <div className="flex flex-col gap-1.5">
            {server.latency.slice(0, 4).map((lat) => {
              const tone = latencyTone(lat.current_ms, lat.ok);
              const valCls =
                tone === 'good'
                  ? 'text-emerald-400'
                  : tone === 'warn'
                  ? 'text-amber-400'
                  : 'text-rose-400';
              return (
                <div key={lat.target} className="flex items-center gap-2 text-[10px] font-mono-num">
                  <span className="w-6 shrink-0 text-[var(--text-secondary)] font-semibold">{lat.target}</span>
                  {settings.latencyStyle === 'blocks' ? (
                    <div className="flex-1 flex items-center gap-[2px] h-2">
                      {lat.samples.slice(-20).map((s, idx) => {
                        const st = latencyTone(s.rtt_ms, s.ok);
                        const bg =
                          st === 'good'
                            ? 'bg-emerald-400/85'
                            : st === 'warn'
                            ? 'bg-amber-400/85'
                            : 'bg-rose-500/85';
                        return <span key={idx} className={`flex-1 h-full rounded-[1px] ${bg}`} />;
                      })}
                    </div>
                  ) : (
                    <div className="flex-1 border-b border-dashed border-[var(--border-subtle)]" />
                  )}
                  <span className={`w-16 text-right shrink-0 ${valCls}`}>
                    {lat.ok && lat.current_ms !== null ? `${Math.round(lat.current_ms)} ms` : tr.timeout}
                    {lat.loss_pct > 0 && <span className="text-rose-400 ml-1">{lat.loss_pct}%</span>}
                  </span>
                </div>
              );
            })}
          </div>
        </button>
      )}

      {/* Optional Expiry / Price Footer */}
      {(server.expiry || server.price) && (
        <div className="flex items-center justify-between gap-2 text-[10px] font-mono-num text-[var(--text-muted)] pt-1.5 border-t border-[var(--border-subtle)]">
          <div className="flex items-center gap-1.5 min-w-0">
            {server.expiry && <span className="truncate">{server.expiry}</span>}
            {expiryInfo && (
              <span
                className={`px-1.5 py-0.2 rounded border shrink-0 ${
                  expiryInfo.tone === 'bad'
                    ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                    : expiryInfo.tone === 'warn'
                    ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                    : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                }`}
              >
                {expiryInfo.label}
              </span>
            )}
          </div>
          <span className="shrink-0 text-[var(--text-secondary)]">{server.price}</span>
        </div>
      )}
    </div>
  );
};
