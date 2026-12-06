import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { DisplaySettings, FleetSnapshot, ServerNode, SiteConfig, SortKey, SSOUser } from './types';
import { t } from './utils/i18n';
import { pct } from './utils/format';
import { Header } from './components/Header';
import { HeroOverview } from './components/HeroOverview';
import { Toolbar } from './components/Toolbar';
import { ServerCard } from './components/ServerCard';
import { ServerTable } from './components/ServerTable';
import { ServerDetail } from './components/ServerDetail';
import { SettingsDrawer } from './components/SettingsDrawer';
import { AdminPanel } from './components/AdminPanel';
import { JoinNodesPanel } from './components/JoinNodesPanel';

const SETTINGS_KEY = 'vps_pulse_display_settings_v1';

const DEFAULT_SETTINGS: DisplaySettings = {
  theme: 'dark',
  lang: 'zh',
  showOverview: true,
  showMap: true,
  showGroups: true,
  showLatency: true,
  latencyStyle: 'blocks',
  topStat: 'cpu',
  viewMode: 'cards',
};

function loadSettings(): DisplaySettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function parseHash(): { view: 'overview' | 'detail' | 'admin' | 'join'; id?: string; tab: 'resources' | 'latency' } {
  const raw = window.location.hash || '#/';
  if (raw.startsWith('#/admin')) {
    return { view: 'admin', tab: 'resources' };
  }
  if (raw.startsWith('#/join')) {
    return { view: 'join', tab: 'resources' };
  }
  const match = raw.match(/^#\/server\/([^?]+)(?:\?(.*))?$/);
  if (match) {
    const qs = new URLSearchParams(match[2] || '');
    const tab = qs.get('tab') === 'latency' ? 'latency' : 'resources';
    return { view: 'detail', id: decodeURIComponent(match[1]), tab };
  }
  return { view: 'overview', tab: 'resources' };
}

export function App() {
  const [settings, setSettings] = useState<DisplaySettings>(loadSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [route, setRoute] = useState(parseHash);
  const [config, setConfig] = useState<SiteConfig>({
    site_title: 'VPS Pulse',
    site_subtitle: 'Orbital Fleet Telemetry',
    probe_targets_raw: '',
    probe_targets: [],
    show_ip: true,
  });
  const [snapshot, setSnapshot] = useState<FleetSnapshot>({
    server_time: 0,
    online_count: 0,
    total_count: 0,
    fleet_history: [],
    servers: [],
  });
  const [streamState, setStreamState] = useState<'live' | 'polling' | 'reconnecting'>('polling');
  const [ssoUser, setSsoUser] = useState<SSOUser | null>(null);
  const [meLoaded, setMeLoaded] = useState(false);
  const [authUrl, setAuthUrl] = useState<string>('');

  const [selectedRegion, setSelectedRegion] = useState('ALL');
  const [selectedGroup, setSelectedGroup] = useState('ALL');
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('default');

  const updateSettings = useCallback((patch: Partial<DisplaySettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  // Apply theme to <html>
  useEffect(() => {
    const root = document.documentElement;
    const apply = (dark: boolean) => {
      root.classList.toggle('dark', dark);
    };
    if (settings.theme === 'dark') {
      apply(true);
    } else if (settings.theme === 'light') {
      apply(false);
    } else {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      apply(mq.matches);
      const handler = (e: MediaQueryListEvent) => apply(e.matches);
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
  }, [settings.theme]);

  // Hash routing listener
  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = useCallback((hash: string) => {
    window.location.hash = hash;
  }, []);

  const fetchSnapshot = useCallback(async () => {
    try {
      const res = await fetch('./api/servers');
      if (res.ok) {
        const data = (await res.json()) as FleetSnapshot;
        setSnapshot(data);
      }
    } catch {
      // ignore
    }
  }, []);

  // Load config & initial snapshot + SSE stream with polling fallback
  useEffect(() => {
    fetch('./api/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (cfg) {
          setConfig(cfg);
          document.title = `${cfg.site_title} · ${cfg.site_subtitle}`;
        }
      })
      .catch(() => {});

    fetch('./api/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setSsoUser(data.user || null);
          setAuthUrl(data.auth_url || '');
        }
      })
      .catch(() => {})
      .finally(() => setMeLoaded(true));

    fetchSnapshot();

    let es: EventSource | null = null;
    let pollTimer: number | null = null;

    const startPolling = () => {
      if (pollTimer !== null) return;
      setStreamState('polling');
      pollTimer = window.setInterval(fetchSnapshot, 3000);
    };

    try {
      es = new EventSource('./api/stream');
      es.addEventListener('snapshot', (ev: MessageEvent) => {
        try {
          const data = JSON.parse(ev.data) as FleetSnapshot;
          setSnapshot(data);
          setStreamState('live');
        } catch {
          // ignore
        }
      });
      es.onerror = () => {
        setStreamState('reconnecting');
        startPolling();
      };
    } catch {
      startPolling();
    }

    return () => {
      es?.close();
      if (pollTimer !== null) window.clearInterval(pollTimer);
    };
  }, [fetchSnapshot]);

  const groups = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of snapshot.servers) {
      const g = s.group_name || 'Default';
      counts.set(g, (counts.get(g) || 0) + 1);
    }
    return [
      { name: 'ALL', count: snapshot.servers.length },
      ...Array.from(counts.entries()).map(([name, count]) => ({ name, count })),
    ];
  }, [snapshot.servers]);

  const filteredServers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = snapshot.servers.filter((s) => {
      if (selectedRegion !== 'ALL') {
        const rKey = `${s.geo.country_code || 'XX'}:${s.geo.city || s.geo.country || s.geo.country_code || 'XX'}`;
        if (rKey !== selectedRegion) return false;
      }
      if (selectedGroup !== 'ALL' && (s.group_name || 'Default') !== selectedGroup) {
        return false;
      }
      if (q) {
        const hay = [
          s.name,
          s.alias,
          s.hostname,
          s.provider,
          s.custom_route,
          s.geo.country,
          s.geo.city,
          s.geo.isp,
          s.geo.asn,
          s.geo.public_ipv4,
          s.group_name,
          s.route?.summary,
          s.route?.ct,
          s.route?.cu,
          s.route?.cm,
          s.route?.transit,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const avgLatency = (s: ServerNode) => {
      const vals = (s.latency || [])
        .map((l) => l.current_ms)
        .filter((v): v is number => v !== null);
      if (!vals.length) return 99999;
      return vals.reduce((a, b) => a + b, 0) / vals.length;
    };

    const sorted = [...list];
    if (sortKey === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name));
    else if (sortKey === 'cpu') sorted.sort((a, b) => (b.metrics.cpu || 0) - (a.metrics.cpu || 0));
    else if (sortKey === 'memory')
      sorted.sort(
        (a, b) =>
          pct(b.metrics.mem_used, b.metrics.mem_total) - pct(a.metrics.mem_used, a.metrics.mem_total)
      );
    else if (sortKey === 'disk')
      sorted.sort(
        (a, b) =>
          pct(b.metrics.disk_used, b.metrics.disk_total) - pct(a.metrics.disk_used, a.metrics.disk_total)
      );
    else if (sortKey === 'speed')
      sorted.sort(
        (a, b) =>
          (b.metrics.net_rx_speed || 0) +
          (b.metrics.net_tx_speed || 0) -
          ((a.metrics.net_rx_speed || 0) + (a.metrics.net_tx_speed || 0))
      );
    else if (sortKey === 'latency') sorted.sort((a, b) => avgLatency(a) - avgLatency(b));
    else if (sortKey === 'uptime') sorted.sort((a, b) => (b.metrics.uptime || 0) - (a.metrics.uptime || 0));

    return sorted;
  }, [snapshot.servers, selectedRegion, selectedGroup, search, sortKey]);

  const activeServer = route.view === 'detail' ? snapshot.servers.find((s) => s.id === route.id) : undefined;
  const tr = t(settings.lang);

  const openDetail = (id: string, tab: 'resources' | 'latency' = 'resources') => {
    navigate(tab === 'latency' ? `#/server/${encodeURIComponent(id)}?tab=latency` : `#/server/${encodeURIComponent(id)}`);
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Header
        config={config}
        onlineCount={snapshot.online_count}
        totalCount={snapshot.total_count}
        streamState={streamState}
        settings={settings}
        ssoUser={ssoUser}
        authUrl={authUrl}
        onUpdateSettings={updateSettings}
        onOpenSettings={() => setSettingsOpen(true)}
        onNavigate={navigate}
      />

      <main className="flex-1 w-full max-w-[1380px] mx-auto px-4 sm:px-6 py-6">
        {route.view === 'admin' ? (
          <AdminPanel
            servers={snapshot.servers}
            config={config}
            ssoUser={ssoUser}
            meLoaded={meLoaded}
            lang={settings.lang}
            onConfigUpdated={(cfg) => setConfig(cfg)}
            onRefreshServers={fetchSnapshot}
            onBack={() => navigate('#/')}
          />
        ) : route.view === 'join' ? (
          <JoinNodesPanel
            ssoUser={ssoUser}
            authUrl={authUrl}
            lang={settings.lang}
            onBack={() => navigate('#/')}
          />
        ) : route.view === 'detail' && activeServer ? (
          <ServerDetail
            server={activeServer}
            initialTab={route.tab}
            lang={settings.lang}
            onBack={() => navigate('#/')}
          />
        ) : (
          <>
            {settings.showOverview && (
              <HeroOverview
                servers={snapshot.servers}
                onlineCount={snapshot.online_count}
                totalCount={snapshot.total_count}
                fleetHistory={snapshot.fleet_history}
                topStat={settings.topStat}
                showMap={settings.showMap}
                selectedRegion={selectedRegion}
                onSelectRegion={setSelectedRegion}
                onSelectServer={(id) => openDetail(id, 'resources')}
                onChangeTopStat={(mode) => updateSettings({ topStat: mode })}
                lang={settings.lang}
              />
            )}

            <Toolbar
              totalShown={filteredServers.length}
              groups={groups}
              selectedGroup={selectedGroup}
              onSelectGroup={setSelectedGroup}
              showGroups={settings.showGroups}
              search={search}
              onSearchChange={setSearch}
              sortKey={sortKey}
              onSortChange={setSortKey}
              viewMode={settings.viewMode}
              onViewChange={(v) => updateSettings({ viewMode: v })}
              lang={settings.lang}
            />

            {filteredServers.length === 0 ? (
              <div className="orbital-card rounded-2xl p-10 text-center text-sm text-[var(--text-muted)]">
                {tr.noNodes}
              </div>
            ) : settings.viewMode === 'cards' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filteredServers.map((s) => (
                  <ServerCard key={s.id} server={s} settings={settings} onOpenDetail={openDetail} />
                ))}
              </div>
            ) : (
              <ServerTable servers={filteredServers} settings={settings} onOpenDetail={openDetail} />
            )}
          </>
        )}
      </main>

      <footer className="py-5 text-center text-xs text-[var(--text-muted)] border-t border-[var(--border-subtle)] mt-8">
        <span>VPS Pulse · Orbital Fleet Telemetry · Self-Hosted Monitor</span>
      </footer>

      <SettingsDrawer
        open={settingsOpen}
        settings={settings}
        onUpdate={updateSettings}
        onReset={() => {
          localStorage.removeItem(SETTINGS_KEY);
          setSettings(DEFAULT_SETTINGS);
        }}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}

export default App;
