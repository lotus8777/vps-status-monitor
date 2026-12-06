import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, LogOut, Save, Shield, Trash2 } from 'lucide-react';
import { LangMode, ServerNode, SiteConfig, SSOUser } from '../types';
import { t } from '../utils/i18n';

interface AdminPanelProps {
  servers: ServerNode[];
  config: SiteConfig;
  ssoUser: SSOUser | null;
  lang: LangMode;
  onConfigUpdated: (cfg: SiteConfig) => void;
  onRefreshServers: () => void;
  onBack: () => void;
}

const SESSION_KEY = 'vps_pulse_admin_token';

export const AdminPanel: React.FC<AdminPanelProps> = ({
  servers,
  config,
  ssoUser,
  lang,
  onConfigUpdated,
  onRefreshServers,
  onBack,
}) => {
  const tr = t(lang);
  const [token, setToken] = useState<string>(() => sessionStorage.getItem(SESSION_KEY) || '');
  const isSsoAdmin = ssoUser?.role === 'admin';
  const hasAuth = Boolean(token) || isSsoAdmin;
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [agentToken, setAgentToken] = useState('');
  const [siteTitle, setSiteTitle] = useState(config.site_title);
  const [siteSubtitle, setSiteSubtitle] = useState(config.site_subtitle);
  const [probeTargets, setProbeTargets] = useState(config.probe_targets_raw);
  const [showIp, setShowIp] = useState(config.show_ip ?? true);
  const [serverIps, setServerIps] = useState<Record<string, { ipv4: string; ipv6: string }>>({});
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(false);

  const [edits, setEdits] = useState<
    Record<
      string,
      {
        name: string;
        group_name: string;
        sort_order: number;
        provider: string;
        custom_route: string;
        expiry: string;
        price: string;
      }
    >
  >({});

  useEffect(() => {
    setEdits((prev) => {
      const next: typeof prev = {};
      for (const s of servers) {
        next[s.id] = prev[s.id] ?? {
          name: s.name,
          group_name: s.group_name,
          sort_order: s.sort_order,
          provider: s.provider || '',
          custom_route: s.custom_route || '',
          expiry: s.expiry || '',
          price: s.price || '',
        };
      }
      return next;
    });
  }, [servers]);

  useEffect(() => {
    if (!hasAuth) return;
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    fetch('./api/admin/info', { headers })
      .then((r) => {
        if (r.status === 401) {
          sessionStorage.removeItem(SESSION_KEY);
          setToken('');
          return null;
        }
        return r.json();
      })
      .then((data) => {
        if (!data) return;
        setAgentToken(data.agent_token || '');
        setSiteTitle(data.site_title || '');
        setSiteSubtitle(data.site_subtitle || '');
        setProbeTargets(data.probe_targets_raw || '');
        setShowIp(data.show_ip !== false);
        setServerIps(data.server_ips || {});
      })
      .catch(() => {});
  }, [hasAuth, token]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      const res = await fetch('./api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Login failed');
        return;
      }
      sessionStorage.setItem(SESSION_KEY, data.token);
      setToken(data.token);
      setPassword('');
    } catch {
      setAuthError('Network error');
    }
  };

  const handleLogout = async () => {
    await fetch('./api/admin/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
    sessionStorage.removeItem(SESSION_KEY);
    setToken('');
  };

  const authHeaders = (jsonBody = false): Record<string, string> => {
    const h: Record<string, string> = {};
    if (jsonBody) h['Content-Type'] = 'application/json';
    if (token) h['Authorization'] = `Bearer ${token}`;
    return h;
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('./api/admin/config', {
      method: 'PUT',
      headers: authHeaders(true),
      body: JSON.stringify({
        site_title: siteTitle,
        site_subtitle: siteSubtitle,
        probe_targets: probeTargets,
        show_ip: showIp,
      }),
    });
    if (res.ok) {
      const cfg = (await res.json()) as SiteConfig;
      onConfigUpdated(cfg);
      onRefreshServers();
      setNotice('Saved configuration');
      setTimeout(() => setNotice(''), 2500);
    }
  };

  const handleSaveNode = async (id: string) => {
    const item = edits[id];
    if (!item) return;
    const res = await fetch('./api/admin/server', {
      method: 'PUT',
      headers: authHeaders(true),
      body: JSON.stringify({ id, ...item, custom_name: true }),
    });
    if (res.ok) {
      onRefreshServers();
      setNotice(`Updated ${item.name}`);
      setTimeout(() => setNotice(''), 2500);
    }
  };

  const handleDeleteNode = async (id: string) => {
    const res = await fetch(`./api/admin/server?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(false),
    });
    if (res.ok) {
      onRefreshServers();
      setNotice(`Removed ${id}`);
      setTimeout(() => setNotice(''), 2500);
    }
  };

  const baseUrl = window.location.href.split('#')[0].replace(/\/$/, '');
  const installCmd = `curl -fsSL ${baseUrl}/install-agent.sh | sudo bash -s -- --server ${baseUrl} --token ${agentToken || '<AGENT_TOKEN>'} --id $(hostname)`;

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-cyan-400/50 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {tr.backToFleet}
        </button>

        {token && (
          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-rose-400/50 text-xs text-rose-400 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            {tr.logoutBtn}
          </button>
        )}
      </div>

      {!hasAuth ? (
        <form onSubmit={handleLogin} className="orbital-card rounded-2xl p-6 max-w-md mx-auto space-y-4">
          <div className="flex items-center gap-2 text-base font-display font-semibold text-[var(--text-primary)]">
            <Shield className="w-5 h-5 text-cyan-400" />
            {tr.adminLoginTitle}
          </div>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={tr.adminPasswordPlaceholder}
            className="w-full h-10 px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-cyan-400"
            autoFocus
          />
          {authError && <div className="text-xs text-rose-400">{authError}</div>}
          <button
            type="submit"
            className="w-full h-10 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm cursor-pointer transition-colors"
          >
            {tr.loginBtn}
          </button>
        </form>
      ) : (
        <>
          {notice && (
            <div className="px-4 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-300">
              {notice}
            </div>
          )}

          {/* One-click Install Command */}
          <div className="orbital-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-semibold text-sm text-[var(--text-primary)]">{tr.installCmdTitle}</h2>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(installCmd);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-cyan-500/15 border border-cyan-400/40 text-xs text-cyan-300 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? tr.copied : tr.copyCmd}
              </button>
            </div>
            <pre className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono-num text-[var(--text-secondary)] overflow-x-auto">
              {installCmd}
            </pre>
          </div>

          {/* Site & Probe Config */}
          <form onSubmit={handleSaveConfig} className="orbital-card rounded-2xl p-5 space-y-4">
            <h2 className="font-display font-semibold text-sm text-[var(--text-primary)]">{tr.siteConfig}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-[var(--text-muted)]">{tr.siteTitleLabel}</span>
                <input
                  value={siteTitle}
                  onChange={(e) => setSiteTitle(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-muted)]">{tr.siteSubtitleLabel}</span>
                <input
                  value={siteSubtitle}
                  onChange={(e) => setSiteSubtitle(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-[var(--text-muted)]">{tr.probeTargetsLabel}</span>
                <input
                  value={probeTargets}
                  onChange={(e) => setProbeTargets(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono-num text-[var(--text-primary)]"
                />
              </label>
              <label className="sm:col-span-2 flex items-center justify-between gap-3 p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 cursor-pointer">
                <div>
                  <div className="font-medium text-[var(--text-primary)]">{tr.showIpLabel}</div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{tr.showIpHint}</div>
                </div>
                <input
                  type="checkbox"
                  checked={showIp}
                  onChange={(e) => setShowIp(e.target.checked)}
                  className="accent-cyan-400 w-4 h-4 shrink-0"
                />
              </label>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {tr.saveConfig}
            </button>
          </form>

          {/* Node Management */}
          <div className="orbital-card rounded-2xl p-5 space-y-3">
            <h2 className="font-display font-semibold text-sm text-[var(--text-primary)]">{tr.nodeManagement}</h2>
            <div className="space-y-3">
              {servers.map((s) => {
                const ed = edits[s.id] || {
                  name: s.name,
                  group_name: s.group_name,
                  sort_order: s.sort_order,
                  provider: s.provider || '',
                  custom_route: s.custom_route || '',
                  expiry: s.expiry || '',
                  price: s.price || '',
                };
                const autoRouteHint =
                  s.route?.summary || [s.route?.ct, s.route?.cu, s.route?.cm].filter(Boolean).join(' · ') || s.geo.isp;
                return (
                  <div
                    key={s.id}
                    className="p-3.5 rounded-xl bg-[var(--bg-canvas)]/55 border border-[var(--border-subtle)] space-y-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-mono-num">
                        <span className="font-semibold text-[var(--text-primary)]">{s.id}</span>
                        <span className="text-[11px] text-[var(--text-muted)]">
                          {[serverIps[s.id]?.ipv4 || s.geo.public_ipv4, s.geo.asn || s.geo.isp]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSaveNode(s.id)}
                          className="inline-flex items-center gap-1 px-3 h-7 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 hover:bg-cyan-500/30 cursor-pointer"
                        >
                          <Save className="w-3 h-3" />
                          {tr.saveNode}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteNode(s.id)}
                          title={tr.deleteNode}
                          className="px-2 h-7 rounded-lg bg-rose-500/15 text-rose-400 border border-rose-500/30 hover:bg-rose-500/25 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <label className="space-y-1">
                        <span className="text-[11px] text-[var(--text-muted)]">{tr.displayName}</span>
                        <input
                          value={ed.name}
                          onChange={(e) => setEdits({ ...edits, [s.id]: { ...ed, name: e.target.value } })}
                          placeholder={tr.displayName}
                          className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] text-[var(--text-muted)]">{tr.group}</span>
                        <input
                          value={ed.group_name}
                          onChange={(e) => setEdits({ ...edits, [s.id]: { ...ed, group_name: e.target.value } })}
                          placeholder={tr.group}
                          className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] text-[var(--text-muted)]">{tr.provider}</span>
                        <input
                          value={ed.provider}
                          onChange={(e) => setEdits({ ...edits, [s.id]: { ...ed, provider: e.target.value } })}
                          placeholder={s.geo.isp || 'RackNerd / DMIT / Bandwagon...'}
                          className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] text-[var(--text-muted)]">{tr.expiry}</span>
                        <div className="flex items-center gap-1">
                          <input
                            type="date"
                            value={/^\d{4}-\d{2}-\d{2}$/.test(ed.expiry) ? ed.expiry : ''}
                            onChange={(e) => setEdits({ ...edits, [s.id]: { ...ed, expiry: e.target.value } })}
                            className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono-num text-[var(--text-primary)] dark:[color-scheme:dark]"
                          />
                          {ed.expiry && (
                            <button
                              type="button"
                              onClick={() => setEdits({ ...edits, [s.id]: { ...ed, expiry: '' } })}
                              title={tr.clear}
                              className="px-2 h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                            >
                              ×
                            </button>
                          )}
                        </div>
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] text-[var(--text-muted)]">{tr.price}</span>
                        <input
                          value={ed.price}
                          onChange={(e) => setEdits({ ...edits, [s.id]: { ...ed, price: e.target.value } })}
                          placeholder="$10.98/yr"
                          className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                        />
                      </label>
                      <label className="space-y-1 sm:col-span-2">
                        <span className="text-[11px] text-[var(--text-muted)]">{tr.customRoute}</span>
                        <input
                          value={ed.custom_route}
                          onChange={(e) => setEdits({ ...edits, [s.id]: { ...ed, custom_route: e.target.value } })}
                          placeholder={autoRouteHint || 'CN2 GIA / 9929 / CMIN2'}
                          className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] text-[var(--text-muted)]">{tr.sortOrder}</span>
                        <input
                          type="number"
                          value={ed.sort_order}
                          onChange={(e) =>
                            setEdits({ ...edits, [s.id]: { ...ed, sort_order: Number(e.target.value) || 0 } })
                          }
                          className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono-num text-[var(--text-primary)]"
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
