import React, { useEffect, useRef } from 'react';
import { LayoutGrid, List, Search, ArrowUpDown } from 'lucide-react';
import { LangMode, SortKey, ViewMode } from '../types';
import { t } from '../utils/i18n';

interface ToolbarProps {
  totalShown: number;
  groups: { name: string; count: number }[];
  selectedGroup: string;
  onSelectGroup: (g: string) => void;
  showGroups: boolean;
  search: string;
  onSearchChange: (q: string) => void;
  sortKey: SortKey;
  onSortChange: (s: SortKey) => void;
  viewMode: ViewMode;
  onViewChange: (v: ViewMode) => void;
  lang: LangMode;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  totalShown,
  groups,
  selectedGroup,
  onSelectGroup,
  showGroups,
  search,
  onSearchChange,
  sortKey,
  onSortChange,
  viewMode,
  onViewChange,
  lang,
}) => {
  const tr = t(lang);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="flex flex-col gap-3 mb-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="font-display font-semibold text-base sm:text-lg text-[var(--text-primary)]">
            {tr.nodesTitle}
          </h2>
          <span className="px-2 py-0.5 rounded-full text-xs font-mono-num bg-[var(--bg-chip)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
            {totalShown}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
          {/* Search */}
          <div className="relative flex-1 sm:w-64 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={inputRef}
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={tr.searchPlaceholder}
              className="w-full h-9 pl-8 pr-8 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-cyan-400/60"
            />
            <span className="hidden sm:inline-flex items-center justify-center w-5 h-5 rounded border border-[var(--border-subtle)] text-[10px] font-mono-num text-[var(--text-muted)] absolute right-2 top-1/2 -translate-y-1/2">
              /
            </span>
          </div>

          {/* Sort */}
          <div className="relative inline-flex items-center">
            <ArrowUpDown className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 pointer-events-none" />
            <select
              value={sortKey}
              onChange={(e) => onSortChange(e.target.value as SortKey)}
              className="h-9 pl-8 pr-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-cyan-400/60 cursor-pointer"
            >
              <option value="default">{tr.sortDefault}</option>
              <option value="name">{tr.sortName}</option>
              <option value="cpu">{tr.sortCpu}</option>
              <option value="memory">{tr.sortMemory}</option>
              <option value="disk">{tr.sortDisk}</option>
              <option value="speed">{tr.sortSpeed}</option>
              <option value="latency">{tr.sortLatency}</option>
              <option value="uptime">{tr.sortUptime}</option>
            </select>
          </div>

          {/* View Mode */}
          <div className="inline-flex items-center p-0.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <button
              onClick={() => onViewChange('cards')}
              title={tr.cardsView}
              className={`inline-flex items-center gap-1 px-2.5 h-8 rounded-lg text-xs cursor-pointer transition-colors ${
                viewMode === 'cards'
                  ? 'bg-cyan-500/20 text-cyan-300 font-medium'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{tr.cardsView}</span>
            </button>
            <button
              onClick={() => onViewChange('table')}
              title={tr.tableView}
              className={`inline-flex items-center gap-1 px-2.5 h-8 rounded-lg text-xs cursor-pointer transition-colors ${
                viewMode === 'table'
                  ? 'bg-cyan-500/20 text-cyan-300 font-medium'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{tr.tableView}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Group Tabs */}
      {showGroups && groups.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {groups.map((g) => (
            <button
              key={g.name}
              onClick={() => onSelectGroup(g.name)}
              className={`px-3 py-1 rounded-full text-xs border cursor-pointer transition-colors ${
                selectedGroup === g.name
                  ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-300 font-medium'
                  : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
              }`}
            >
              {g.name === 'ALL' ? tr.allGroups : g.name}{' '}
              <span className="font-mono-num opacity-70">{g.count}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
