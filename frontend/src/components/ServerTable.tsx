import React from 'react';
import { DisplaySettings, ServerNode } from '../types';
import {
  formatBytes,
  formatExpiryCountdown,
  formatSpeed,
  formatUptime,
  latencyTone,
  pct,
} from '../utils/format';
import { t } from '../utils/i18n';
import { CountryFlag } from './Flags';

interface ServerTableProps {
  servers: ServerNode[];
  settings: DisplaySettings;
  onOpenDetail: (id: string, tab?: 'resources' | 'latency') => void;
}

export const ServerTable: React.FC<ServerTableProps> = ({ servers, settings, onOpenDetail }) => {
  const tr = t(settings.lang);

  return (
    <div className="orbital-card rounded-2xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] uppercase tracking-wider">
              <th className="py-3 px-4 font-medium">{tr.nodesTitle}</th>
              <th className="py-3 px-3 font-medium">Status</th>
              <th className="py-3 px-3 font-medium">{tr.provider} / {tr.routeInfo}</th>
              <th className="py-3 px-3 font-medium">{tr.cpu}</th>
              <th className="py-3 px-3 font-medium">{tr.memory}</th>
              <th className="py-3 px-3 font-medium">{tr.disk}</th>
              <th className="py-3 px-3 font-medium">{tr.netSpeed}</th>
              <th className="py-3 px-3 font-medium">{tr.netTotal}</th>
              {settings.showLatency && <th className="py-3 px-4 font-medium">{tr.latency}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {servers.map((s) => {
              const m = s.metrics;
              const cpuPct = m.cpu || 0;
              const memPct = pct(m.mem_used, m.mem_total || s.system.mem_total);
              const diskPct = pct(m.disk_used, m.disk_total || s.system.disk_total);
              const expiryInfo = formatExpiryCountdown(s.expiry, settings.lang);
              const routeSummary =
                s.custom_route ||
                s.route?.summary ||
                [s.route?.ct, s.route?.cu, s.route?.cm].filter(Boolean).join(' · ');

              return (
                <tr
                  key={s.id}
                  onClick={() => onOpenDetail(s.id, 'resources')}
                  className="hover:bg-[var(--bg-chip)]/45 cursor-pointer transition-colors"
                >
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2.5">
                      <CountryFlag code={s.geo.country_code} />
                      <div>
                        <div className="font-semibold text-[var(--text-primary)]">{s.name}</div>
                        <div className="text-[11px] font-mono-num text-[var(--text-muted)]">
                          {s.alias || s.hostname} · {s.system.cpu_cores || 1}C · {s.system.arch}
                        </div>
                        {s.geo.public_ipv4 && (
                          <div className="text-[10px] font-mono-num text-cyan-400/90 mt-0.5">
                            {s.geo.public_ipv4}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono-num whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] border ${
                        s.online
                          ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25'
                          : 'text-rose-400 bg-rose-500/10 border-rose-500/25'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${s.online ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                      {formatUptime(m.uptime || 0, settings.lang)}
                    </span>
                    {expiryInfo && (
                      <div className="text-[10px] text-[var(--text-muted)] mt-0.5">{expiryInfo.label}</div>
                    )}
                  </td>
                  <td className="py-3 px-3 font-mono-num">
                    <div className="text-[var(--text-primary)] text-[11px] font-medium">
                      {s.provider || s.geo.isp || '—'}
                      {s.geo.asn && <span className="text-[10px] text-[var(--text-muted)] ml-1">{s.geo.asn}</span>}
                    </div>
                    <div className="text-[10px] text-cyan-400/90 truncate max-w-[210px]" title={routeSummary}>
                      {routeSummary || '—'}
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono-num whitespace-nowrap">
                    <div className="text-[var(--text-primary)]">{cpuPct.toFixed(1)}%</div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {m.load1?.toFixed(2)} {m.load5?.toFixed(2)}
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono-num whitespace-nowrap">
                    <div className="text-[var(--text-primary)]">{memPct.toFixed(0)}%</div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {formatBytes(m.mem_total || s.system.mem_total || 0, 1)}
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono-num whitespace-nowrap">
                    <div className="text-[var(--text-primary)]">{diskPct.toFixed(0)}%</div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {formatBytes(m.disk_total || s.system.disk_total || 0, 1)}
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono-num whitespace-nowrap">
                    <div className="text-[var(--accent-rx)]">↓ {formatSpeed(m.net_rx_speed || 0)}</div>
                    <div className="text-[var(--accent-tx)]">↑ {formatSpeed(m.net_tx_speed || 0)}</div>
                  </td>
                  <td className="py-3 px-3 font-mono-num whitespace-nowrap text-[var(--text-secondary)]">
                    <div>↓ {formatBytes(m.net_rx_total || 0, 1)}</div>
                    <div>↑ {formatBytes(m.net_tx_total || 0, 1)}</div>
                  </td>
                  {settings.showLatency && (
                    <td
                      className="py-3 px-4 font-mono-num whitespace-nowrap"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenDetail(s.id, 'latency');
                      }}
                    >
                      <div className="flex flex-col gap-0.5 min-w-[92px]">
                        {s.latency.slice(0, 4).map((lat) => {
                          const tone = latencyTone(lat.current_ms, lat.ok);
                          const cls =
                            tone === 'good'
                              ? 'text-emerald-400'
                              : tone === 'warn'
                              ? 'text-amber-400'
                              : 'text-rose-400';
                          return (
                            <div key={lat.target} className="flex items-center justify-between gap-2 text-[10px]">
                              <span className="text-[var(--text-muted)]">{lat.target}</span>
                              <span className={cls}>
                                {lat.ok && lat.current_ms !== null ? `${Math.round(lat.current_ms)} ms` : tr.timeout}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
