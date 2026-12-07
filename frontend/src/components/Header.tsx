import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Languages,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  PlusCircle,
  Radio,
  Shield,
  SlidersHorizontal,
  Sun,
  User,
} from 'lucide-react';
import { DisplaySettings, SiteConfig, SSOUser } from '../types';
import { t } from '../utils/i18n';

interface HeaderProps {
  config: SiteConfig;
  activeView: 'overview' | 'detail' | 'admin' | 'join';
  onlineCount: number;
  totalCount: number;
  streamState: 'live' | 'polling' | 'reconnecting';
  settings: DisplaySettings;
  ssoUser: SSOUser | null;
  authUrl: string;
  onUpdateSettings: (patch: Partial<DisplaySettings>) => void;
  onOpenSettings: () => void;
  onNavigate: (hash: string) => void;
  onLogout: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  config,
  activeView,
  onlineCount,
  totalCount,
  streamState,
  settings,
  ssoUser,
  authUrl,
  onUpdateSettings,
  onOpenSettings,
  onNavigate,
  onLogout,
}) => {
  const tr = t(settings.lang);
  const zh = settings.lang === 'zh';
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!userMenuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [userMenuOpen]);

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
      ? {
          label: tr.liveStream,
          cls: 'text-[#34d399] bg-[#34d399]/10 border-[#34d399]/35',
          dot: 'bg-[#34d399]',
        }
      : streamState === 'polling'
      ? {
          label: tr.polling,
          cls: 'text-[#00c2de] bg-[#00c2de]/10 border-[#00c2de]/35',
          dot: 'bg-[#00c2de]',
        }
      : {
          label: tr.reconnecting,
          cls: 'text-[#ddc98a] bg-[#c1a968]/15 border-[#c1a968]/40',
          dot: 'bg-[#ddc98a]',
        };

  return (
    <div className="amd-header-wrap">
      {/* Tier 1: Pure Black AMD Utility Header */}
      <header className="amd-topbar">
        <div className="amd-topbar-inner">
          <button
            type="button"
            onClick={() => onNavigate('#/')}
            className="amd-brand"
          >
            <span className="amd-wordmark">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M2 2h20v20l-6-6V8H8L2 2Z" fill="#ffffff" />
                <path d="M2 10v12h12l-5-5H7v-2L2 10Z" fill="#00c2de" />
              </svg>
              <span>1X2Y</span>
            </span>
            <span className="amd-brand-sep hidden sm:block" />
            <span className="amd-brand-sub hidden sm:inline">
              {config.site_title || 'VPS Pulse'}
            </span>
          </button>

          <div className="flex items-center gap-2">
            <div className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 h-9 text-[11px] font-mono-num border ${streamBadge.cls}`}>
              <span className={`amd-dot w-1.5 h-1.5 ${streamBadge.dot} ${streamState === 'live' ? 'animate-pulse' : ''}`} />
              <Radio className="w-3 h-3" />
              <span>{streamBadge.label}</span>
              <span className="opacity-50">|</span>
              <span>{onlineCount}/{totalCount}</span>
            </div>

            <button
              type="button"
              onClick={toggleLang}
              title={tr.language}
              className="amd-top-btn"
            >
              <Languages className="w-3.5 h-3.5 text-[#00c2de]" />
              <span className="font-mono-num">{zh ? 'EN' : '中'}</span>
            </button>

            <button
              type="button"
              onClick={cycleTheme}
              title={tr.colorTheme}
              className="amd-top-btn amd-top-btn-icon"
            >
              {settings.theme === 'dark' ? (
                <Moon className="w-4 h-4 text-[#ddc98a]" />
              ) : settings.theme === 'light' ? (
                <Sun className="w-4 h-4 text-[#ddc98a]" />
              ) : (
                <Monitor className="w-4 h-4 text-[#00c2de]" />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              title={tr.settingsTitle}
              className="amd-top-btn amd-top-btn-icon"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>

            {ssoUser ? (
              <div className="amd-user-menu-wrap" ref={userMenuRef}>
                <button
                  type="button"
                  onClick={() => setUserMenuOpen((prev) => !prev)}
                  className={`amd-user-chip ${userMenuOpen ? 'open' : ''}`}
                  title={`${ssoUser.display_name || ssoUser.username} (@${ssoUser.username})`}
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                >
                  <span className="amd-avatar-sq">
                    {(ssoUser.display_name || ssoUser.username).slice(0, 1).toUpperCase()}
                  </span>
                  <span className="hidden sm:inline font-mono-num">@{ssoUser.username}</span>
                  {userMenuOpen ? (
                    <ChevronUp className="w-3.5 h-3.5 opacity-75" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 opacity-75" />
                  )}
                </button>

                {userMenuOpen && (
                  <div className="amd-user-dropdown" role="menu">
                    <div className="amd-user-dd-head">
                      <div className="text-xs font-semibold text-white">
                        {ssoUser.display_name || ssoUser.username}
                      </div>
                      <div className="font-mono-num text-[11px] text-[#a7aeb8] mt-0.5 truncate">
                        @{ssoUser.username} · {ssoUser.email}
                      </div>
                    </div>

                    {authUrl && (
                      <a
                        href={`${authUrl}/#/`}
                        className="amd-user-dd-item"
                        role="menuitem"
                        onClick={() => setUserMenuOpen(false)}
                      >
                        <User className="w-3.5 h-3.5 text-[#00c2de]" />
                        <span>{tr.accountHub}</span>
                        <ExternalLink className="w-3 h-3 ml-auto opacity-60" />
                      </a>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        onNavigate('#/join');
                      }}
                      className="amd-user-dd-item"
                    >
                      <PlusCircle className="w-3.5 h-3.5 text-[#00c2de]" />
                      <span>{tr.joinNodes}</span>
                    </button>

                    {ssoUser.role === 'admin' && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setUserMenuOpen(false);
                          onNavigate('#/admin');
                        }}
                        className="amd-user-dd-item"
                      >
                        <Shield className="w-3.5 h-3.5 text-[#c1a968]" />
                        <span>{tr.adminPanel}</span>
                      </button>
                    )}

                    <div className="amd-user-dd-sep" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        onLogout();
                      }}
                      className="amd-user-dd-item amd-user-dd-danger"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{tr.logoutBtn}</span>
                    </button>
                  </div>
                )}
              </div>
            ) : authUrl ? (
              <a
                href={`${authUrl}/#/login?return_to=${encodeURIComponent(window.location.href)}`}
                className="amd-btn-gold h-9 px-3 inline-flex items-center gap-1.5 text-xs no-underline"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{tr.ssoLogin}</span>
              </a>
            ) : null}
          </div>
        </div>
      </header>

      {/* Tier 2: Charcoal Horizontal Navigation Bar */}
      <nav className="amd-navbar" aria-label={zh ? '主导航' : 'Primary Navigation'}>
        <div className="amd-navbar-inner">
          <div className="amd-nav-list">
            <button
              type="button"
              onClick={() => onNavigate('#/')}
              className={`amd-nav-link ${activeView === 'overview' || activeView === 'detail' ? 'active' : ''}`}
            >
              <Activity className="w-4 h-4 text-[#00c2de]" />
              <span>{tr.nodesTitle}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('#/join')}
              className={`amd-nav-link ${activeView === 'join' ? 'active' : ''}`}
            >
              <PlusCircle className="w-4 h-4 text-[#00c2de]" />
              <span>{tr.joinNodes}</span>
            </button>

            {ssoUser?.role === 'admin' && (
              <button
                type="button"
                onClick={() => onNavigate('#/admin')}
                className={`amd-nav-link ${activeView === 'admin' ? 'active' : ''}`}
              >
                <Shield className="w-4 h-4 text-[#c1a968]" />
                <span>{tr.adminPanel}</span>
              </button>
            )}
          </div>

          <div className="hidden md:flex items-center gap-2 text-[11px] font-mono-num uppercase tracking-wider text-[#a7aeb8]">
            <span>{config.site_subtitle || 'ORBITAL FLEET TELEMETRY'}</span>
            <span className="px-2 py-0.5 border border-[#00c2de]/35 bg-[#00c2de]/10 text-[#00c2de]">
              30M IDLE SSO
            </span>
          </div>
        </div>
      </nav>
    </div>
  );
};
