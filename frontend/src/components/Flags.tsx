import React from 'react';

export const CountryFlag: React.FC<{ code?: string; className?: string }> = ({
  code,
  className = 'w-5 h-3.5 rounded-[3px] shrink-0 overflow-hidden inline-block shadow-xs',
}) => {
  const cc = (code || '').toUpperCase();
  if (cc === 'US') {
    return (
      <svg viewBox="0 0 24 16" className={className} aria-label="US">
        <rect width="24" height="16" fill="#fff" />
        {[0, 2, 4, 6, 8, 10, 12, 14].map((y) => (
          <rect key={y} y={y} width="24" height="1.23" fill={y % 4 === 0 ? '#d92d20' : '#fff'} />
        ))}
        <rect y="0" width="24" height="1.23" fill="#d92d20" />
        <rect y="2.46" width="24" height="1.23" fill="#d92d20" />
        <rect y="4.92" width="24" height="1.23" fill="#d92d20" />
        <rect y="7.38" width="24" height="1.23" fill="#d92d20" />
        <rect y="9.84" width="24" height="1.23" fill="#d92d20" />
        <rect y="12.3" width="24" height="1.23" fill="#d92d20" />
        <rect y="14.77" width="24" height="1.23" fill="#d92d20" />
        <rect width="11" height="8.6" fill="#1d3b8b" />
        <circle cx="2.5" cy="2.2" r="0.6" fill="#fff" />
        <circle cx="5.5" cy="2.2" r="0.6" fill="#fff" />
        <circle cx="8.5" cy="2.2" r="0.6" fill="#fff" />
        <circle cx="4" cy="4.3" r="0.6" fill="#fff" />
        <circle cx="7" cy="4.3" r="0.6" fill="#fff" />
        <circle cx="2.5" cy="6.4" r="0.6" fill="#fff" />
        <circle cx="5.5" cy="6.4" r="0.6" fill="#fff" />
        <circle cx="8.5" cy="6.4" r="0.6" fill="#fff" />
      </svg>
    );
  }
  if (cc === 'JP') {
    return (
      <svg viewBox="0 0 24 16" className={className} aria-label="JP">
        <rect width="24" height="16" fill="#fff" />
        <circle cx="12" cy="8" r="4.5" fill="#dc2626" />
      </svg>
    );
  }
  if (cc === 'SG') {
    return (
      <svg viewBox="0 0 24 16" className={className} aria-label="SG">
        <rect width="24" height="8" fill="#ef4444" />
        <rect y="8" width="24" height="8" fill="#fff" />
        <circle cx="6" cy="4" r="2.5" fill="#fff" />
        <circle cx="7.2" cy="4" r="2.2" fill="#ef4444" />
      </svg>
    );
  }
  if (cc === 'DE') {
    return (
      <svg viewBox="0 0 24 16" className={className} aria-label="DE">
        <rect width="24" height="5.33" fill="#111827" />
        <rect y="5.33" width="24" height="5.33" fill="#dc2626" />
        <rect y="10.66" width="24" height="5.34" fill="#facc15" />
      </svg>
    );
  }
  if (cc === 'HK') {
    return (
      <svg viewBox="0 0 24 16" className={className} aria-label="HK">
        <rect width="24" height="16" fill="#dc2626" />
        <circle cx="12" cy="8" r="3.4" fill="#fff" />
      </svg>
    );
  }
  if (cc === 'GB' || cc === 'UK') {
    return (
      <svg viewBox="0 0 24 16" className={className} aria-label="GB">
        <rect width="24" height="16" fill="#1e3a8a" />
        <path d="M0 0 L24 16 M24 0 L0 16" stroke="#fff" strokeWidth="2.6" />
        <path d="M12 0 V16 M0 8 H24" stroke="#fff" strokeWidth="4" />
        <path d="M12 0 V16 M0 8 H24" stroke="#dc2626" strokeWidth="2.4" />
      </svg>
    );
  }
  if (cc === 'CA') {
    return (
      <svg viewBox="0 0 24 16" className={className} aria-label="CA">
        <rect width="6" height="16" fill="#dc2626" />
        <rect x="6" width="12" height="16" fill="#fff" />
        <rect x="18" width="6" height="16" fill="#dc2626" />
        <circle cx="12" cy="8" r="2.6" fill="#dc2626" />
      </svg>
    );
  }
  if (cc === 'CN') {
    return (
      <svg viewBox="0 0 24 16" className={className} aria-label="CN">
        <rect width="24" height="16" fill="#dc2626" />
        <circle cx="5.5" cy="4.8" r="2" fill="#facc15" />
      </svg>
    );
  }
  return (
    <span
      className={`inline-flex items-center justify-center rounded-[3px] bg-slate-700/70 text-[9px] font-mono-num font-semibold text-slate-200 px-1 h-4 ${className}`}
    >
      {cc || '??'}
    </span>
  );
};

export const OsBadge: React.FC<{ osId?: string; osName?: string }> = ({ osId, osName }) => {
  const id = (osId || osName || 'linux').toLowerCase();
  let color = 'text-sky-400 bg-sky-500/10 border-sky-500/20';
  let label = osName || 'Linux';
  if (id.includes('ubuntu')) {
    color = 'text-orange-400 bg-orange-500/10 border-orange-500/25';
  } else if (id.includes('debian')) {
    color = 'text-rose-400 bg-rose-500/10 border-rose-500/25';
  } else if (id.includes('alpine')) {
    color = 'text-cyan-400 bg-cyan-500/10 border-cyan-500/25';
  } else if (id.includes('centos') || id.includes('rocky') || id.includes('alma')) {
    color = 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25';
  }
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${color} truncate max-w-[170px]`}
      title={label}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-80 shrink-0" />
      <span className="truncate">{label}</span>
    </span>
  );
};
