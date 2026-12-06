import React from 'react';
import { SlidersHorizontal, Shield, Sun, Moon, Monitor, Radio, Languages, User, PlusCircle, LogIn } from 'lucide-react';
import { DisplaySettings, SiteConfig, SSOUser } from '../types';
import { t } from '../utils/i18n';

interface HeaderProps {
  config: SiteConfig;
  onlineCount: number;
  totalCount: number;
  streamState: 'live' | 'polling' | 'reconnecting';
  settings: DisplaySettings;
  ssoUser: SSOUser | null;
  authUrl: string;
  onUpdateSettings: (patch: Partial<DisplaySettings>) => void;
  onOpenSettings: () => void;
  onNavigate: (hash: string) => void;
}

export const Header: React.FC<HeaderProps> = ({
  config,
  onlineCount,
  totalCount,
  streamState,
  settings,
  ssoUser,
  authUrl,
  onUpdateSettings,
  onOpenSettings,
  onNavigate,
}) => {
  const tr = t(settings.lang);

  const cycleTheme = () => {
    const order: DisplaySettings['theme'][] = ['dark', 'light', 'system'];
    const idx = order.indexOf(settings.theme);
    onUpdateSettings({ theme: order[(idx + 1) % order.length] });
  };

  const toggleLang = () => {
    onUpdateSettings({ lang: settings.lang === 'zh' ? 'en' : 'zh' });
  };

  const streamBadge =
    streamState === 'live'
      ? { label: tr.liveStream, cls: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25', dot: 'bg-emerald-400' }
      : streamState === 'polling'
      ? { label: tr.polling, cls: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/25', dot: 'bg-cyan-400' }
      : { label: tr.reconnecting, cls: 'text-amber-400 bg-amber-500/10 border-amber-500/25', dot: 'bg-amber-400' };

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] backdrop-blur-xl bg-[var(--bg-canvas)]/80">
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        {/* Brand */}
        <button
          onClick={() => onNavigate('#/')}
          className="flex items-center gap-3 text-left group cursor-pointer"
        >
          <div className="relative w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-500/20 via-indigo-500/20 to-emerald-500/20 border border-cyan-400/30 flex items-center justify-center shadow-sm group-hover:border-cyan-400/60 transition-colors">
            <svg viewBox="0 0 24 24" className="w-5 h-5 text-cyan-400" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="12" cy="12" r="9" className="opacity-35" />
              <ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(-24 12 12)" />
              <circle cx="12" cy="12" r="2.2" fill="currentColor" />
            </svg>
            <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[var(--bg-canvas)]" />
          </div>
          <div>
            <div className="font-display font-bold text-base sm:text-lg tracking-tight leading-none text-[var(--text-primary)]">
              {config.site_title || 'VPS Pulse'}
            </div>
            <div className="text-[11px] font-mono-num tracking-wider uppercase text-[var(--text-muted)] mt-1">
              {config.site_subtitle || 'Orbital Fleet Telemetry'}
            </div>
          </div>
        </button>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          <div className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono-num border ${streamBadge.cls}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${streamBadge.dot} ${streamState === 'live' ? 'animate-pulse' : ''}`} />
            <Radio className="w-3 h-3" />
            <span>{streamBadge.label}</span>
            <span className="opacity-50">|</span>
            <span>{onlineCount}/{totalCount}</span>
          </div>

          <button
            onClick={toggleLang}
            title={tr.language}
            className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-secondary)] cursor-pointer transition-colors"
          >
            <Languages className="w-3.5 h-3.5 text-cyan-400" />
            <span className="font-mono-num">{settings.lang === 'zh' ? '中文' : 'EN'}</span>
          </button>

          <button
            onClick={cycleTheme}
            title={tr.colorTheme}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] cursor-pointer transition-colors"
          >
            {settings.theme === 'dark' ? (
              <Moon className="w-4 h-4 text-indigo-400" />
            ) : settings.theme === 'light' ? (
              <Sun className="w-4 h-4 text-amber-500" />
            ) : (
              <Monitor className="w-4 h-4 text-cyan-400" />
            )}
          </button>

          <button
            onClick={onOpenSettings}
            title={tr.settingsTitle}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] cursor-pointer transition-colors"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>

          <button
            onClick={() => onNavigate('#/join')}
            className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-cyan-400/50 text-xs font-medium text-[var(--text-secondary)] cursor-pointer transition-colors"
          >
            <PlusCircle className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden md:inline">{tr.joinNodes}</span>
          </button>

          {ssoUser ? (
            <a
              href={authUrl || '#/'}
              className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg border border-cyan-400/35 bg-cyan-500/10 text-xs font-mono-num text-cyan-300 hover:bg-cyan-500/20 transition-colors"
              title={tr.accountHub}
            >
              <User className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{ssoUser.username}</span>
            </a>
          ) : authUrl ? (
            <a
              href={`${authUrl}/#/login?return_to=${encodeURIComponent(window.location.href)}`}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-cyan-400/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-xs font-medium text-cyan-300 transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{tr.ssoLogin}</span>
            </a>
          ) : null}

          {ssoUser?.role === 'admin' && (
            <button
              onClick={() => onNavigate('#/admin')}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-cyan-400/50 text-xs font-medium text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              <Shield className="w-3.5 h-3.5 text-cyan-400" />
              <span className="hidden sm:inline">{tr.adminPanel}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
