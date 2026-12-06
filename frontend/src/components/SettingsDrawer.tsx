import React from 'react';
import { X, RotateCcw } from 'lucide-react';
import { DisplaySettings } from '../types';
import { t } from '../utils/i18n';

interface SettingsDrawerProps {
  open: boolean;
  settings: DisplaySettings;
  onUpdate: (patch: Partial<DisplaySettings>) => void;
  onReset: () => void;
  onClose: () => void;
}

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  open,
  settings,
  onUpdate,
  onReset,
  onClose,
}) => {
  if (!open) return null;
  const tr = t(settings.lang);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs" onClick={onClose}>
      <div
        className="w-full max-w-sm h-full bg-[var(--bg-surface-elevated)] border-l border-[var(--border-subtle)] p-5 overflow-y-auto flex flex-col justify-between"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
            <h2 className="font-display font-semibold text-base text-[var(--text-primary)]">{tr.settingsTitle}</h2>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-chip)] text-[var(--text-muted)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Language */}
          <div>
            <div className="text-xs font-medium text-[var(--text-secondary)] mb-2">{tr.language}</div>
            <div className="grid grid-cols-2 gap-2">
              {(['zh', 'en'] as const).map((l) => (
                <button
                  key={l}
                  onClick={() => onUpdate({ lang: l })}
                  className={`py-2 rounded-xl text-xs font-medium border cursor-pointer ${
                    settings.lang === l
                      ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-300'
                      : 'bg-[var(--bg-chip)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {l === 'zh' ? '简体中文' : 'English'}
                </button>
              ))}
            </div>
          </div>

          {/* Theme */}
          <div>
            <div className="text-xs font-medium text-[var(--text-secondary)] mb-2">{tr.colorTheme}</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['dark', tr.themeDark],
                  ['light', tr.themeLight],
                  ['system', tr.themeSystem],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  onClick={() => onUpdate({ theme: mode })}
                  className={`py-2 px-2 rounded-xl text-xs border cursor-pointer ${
                    settings.theme === mode
                      ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-300'
                      : 'bg-[var(--bg-chip)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Highlight metric */}
          <div>
            <div className="text-xs font-medium text-[var(--text-secondary)] mb-2">{tr.highlightMetric}</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['cpu', 'CPU'],
                  ['memory', 'RAM'],
                  ['net', 'NET'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  onClick={() => onUpdate({ topStat: mode })}
                  className={`py-2 rounded-xl text-xs font-mono-num border cursor-pointer ${
                    settings.topStat === mode
                      ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-300'
                      : 'bg-[var(--bg-chip)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Latency Style */}
          <div>
            <div className="text-xs font-medium text-[var(--text-secondary)] mb-2">{tr.latencyStyle}</div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['blocks', tr.styleBlocks],
                  ['values', tr.styleValues],
                ] as const
              ).map(([style, label]) => (
                <button
                  key={style}
                  onClick={() => onUpdate({ latencyStyle: style })}
                  className={`py-2 rounded-xl text-xs border cursor-pointer ${
                    settings.latencyStyle === style
                      ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-300'
                      : 'bg-[var(--bg-chip)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Toggles */}
          <div className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)] text-xs">
            {(
              [
                ['showOverview', tr.showOverview],
                ['showMap', tr.showMap],
                ['showGroups', tr.showGroups],
                ['showLatency', tr.showLatency],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center justify-between py-1 cursor-pointer">
                <span className="text-[var(--text-secondary)]">{label}</span>
                <input
                  type="checkbox"
                  checked={settings[key]}
                  onChange={(e) => onUpdate({ [key]: e.target.checked })}
                  className="accent-cyan-400 w-4 h-4"
                />
              </label>
            ))}
          </div>
        </div>

        <button
          onClick={onReset}
          className="mt-6 w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-chip)] hover:border-[var(--border-strong)] text-xs text-[var(--text-secondary)] cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {tr.resetLocal}
        </button>
      </div>
    </div>
  );
};
