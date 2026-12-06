export function formatBytes(bytes: number, decimals = 2): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  const val = bytes / Math.pow(k, i);
  const d = i === 0 ? 0 : val >= 100 ? 1 : decimals;
  return `${val.toFixed(d)} ${sizes[i]}`;
}

export function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0 B/s';
  const k = 1024;
  const sizes = ['B/s', 'KB/s', 'MB/s', 'GB/s'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytesPerSec) / Math.log(k)));
  const val = bytesPerSec / Math.pow(k, i);
  const d = i === 0 ? 0 : val >= 100 ? 1 : val >= 10 ? 1 : 2;
  return `${val.toFixed(d)} ${sizes[i]}`;
}

export function formatUptime(seconds: number, lang: 'zh' | 'en' = 'zh'): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return lang === 'zh' ? '0 分钟' : '0m';
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (lang === 'zh') {
    if (d > 0) return `${d} 天 ${h} 时`;
    if (h > 0) return `${h} 时 ${m} 分`;
    return `${m} 分钟`;
  }
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function pct(used: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.max(0, Math.min(100, (used / total) * 100));
}

export function formatClock(tsSec: number): string {
  const d = new Date(tsSec * 1000);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function formatShortTime(tsSec: number, hours: number): string {
  const d = new Date(tsSec * 1000);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (hours <= 0.5) {
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }
  return `${hh}:${mm}`;
}

export function latencyTone(ms: number | null, ok: boolean): 'good' | 'warn' | 'bad' {
  if (!ok || ms === null) return 'bad';
  if (ms < 140) return 'good';
  if (ms < 260) return 'warn';
  return 'bad';
}

export function countryEmoji(cc: string): string {
  const code = (cc || '').toUpperCase();
  if (code.length !== 2) return '🌐';
  const A = 0x1f1e6;
  return String.fromCodePoint(
    A + code.charCodeAt(0) - 65,
    A + code.charCodeAt(1) - 65
  );
}

export function formatExpiryCountdown(
  expiry: string,
  lang: 'zh' | 'en' = 'zh'
): { label: string; tone: 'good' | 'warn' | 'bad' } | null {
  const clean = (expiry || '').trim();
  if (!clean) return null;
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return { label: clean, tone: 'good' };
  const target = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(target.getTime())) return { label: clean, tone: 'good' };

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);

  if (diffDays < 0) {
    const abs = Math.abs(diffDays);
    return {
      label: lang === 'zh' ? `已过期 ${abs} 天` : `Expired ${abs}d`,
      tone: 'bad',
    };
  }
  if (diffDays === 0) {
    return { label: lang === 'zh' ? '今日到期' : 'Due today', tone: 'bad' };
  }
  if (diffDays <= 14) {
    return {
      label: lang === 'zh' ? `剩余 ${diffDays} 天` : `${diffDays}d left`,
      tone: 'warn',
    };
  }
  return {
    label: lang === 'zh' ? `剩余 ${diffDays} 天` : `${diffDays}d left`,
    tone: 'good',
  };
}

export function routeBadgeTone(line: string): 'premium' | 'mid' | 'standard' {
  const upper = (line || '').toUpperCase();
  if (upper.includes('GIA') || upper.includes('9929') || upper.includes('CMIN2')) {
    return 'premium';
  }
  if (upper.includes('CN2 GT') || upper.includes('CN2')) {
    return 'mid';
  }
  return 'standard';
}
