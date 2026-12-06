import React, { useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import { ServerNode, LangMode } from '../types';
import { CountryFlag } from './Flags';
import { t } from '../utils/i18n';

interface WorldMapProps {
  servers: ServerNode[];
  selectedRegion: string;
  onSelectRegion: (regionKey: string) => void;
  onSelectServer: (id: string) => void;
  lang: LangMode;
}

// Simplified stylized continent polygons in equirectangular projection (800x380)
const CONTINENT_PATHS = [
  // North America
  'M 65 55 L 150 42 L 225 58 L 260 95 L 222 128 L 195 168 L 168 184 L 145 162 L 105 135 L 72 95 Z',
  // Greenland
  'M 255 24 L 308 18 L 322 48 L 278 60 Z',
  // South America
  'M 205 192 L 248 196 L 288 232 L 268 292 L 236 346 L 214 338 L 208 265 L 192 224 Z',
  // Europe
  'M 368 58 L 435 46 L 478 62 L 472 104 L 428 118 L 378 112 L 362 86 Z',
  // UK
  'M 358 72 L 370 70 L 372 88 L 358 90 Z',
  // Africa
  'M 374 128 L 452 124 L 496 168 L 486 244 L 448 302 L 414 294 L 395 225 L 366 178 Z',
  // Asia
  'M 476 48 L 620 42 L 726 68 L 712 125 L 672 158 L 620 184 L 566 178 L 520 164 L 484 134 Z',
  // Japan
  'M 702 104 L 724 94 L 728 124 L 708 134 Z',
  // SE Asia / Indonesia
  'M 622 198 L 688 198 L 705 222 L 636 222 Z',
  // Australia
  'M 642 246 L 726 242 L 738 298 L 682 316 L 636 292 Z',
];

function project(lat: number, lon: number): { x: number; y: number } {
  const clampedLat = Math.max(-75, Math.min(82, lat || 0));
  const clampedLon = Math.max(-180, Math.min(180, lon || 0));
  return {
    x: ((clampedLon + 180) / 360) * 800,
    y: ((90 - clampedLat) / 180) * 380,
  };
}

export const WorldMap: React.FC<WorldMapProps> = ({
  servers,
  selectedRegion,
  onSelectRegion,
  onSelectServer,
  lang,
}) => {
  const tr = t(lang);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const regions = useMemo(() => {
    const map = new Map<string, { key: string; cc: string; label: string; count: number }>();
    for (const s of servers) {
      const cc = s.geo.country_code || 'XX';
      const city = s.geo.city || s.geo.country || cc;
      const key = `${cc}:${city}`;
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, { key, cc, label: city, count: 1 });
      }
    }
    return Array.from(map.values());
  }, [servers]);

  const points = useMemo(() => {
    return servers
      .filter((s) => Number.isFinite(s.geo.lat) && Number.isFinite(s.geo.lon) && (s.geo.lat !== 0 || s.geo.lon !== 0))
      .map((s) => ({
        server: s,
        ...project(s.geo.lat, s.geo.lon),
      }));
  }, [servers]);

  const hovered = points.find((p) => p.server.id === hoveredId);

  return (
    <div className="orbital-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between h-full">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
          <MapPin className="w-3.5 h-3.5 text-cyan-400" />
          <span>{tr.orbitalMap}</span>
        </div>
        <span className="text-[11px] font-mono-num text-[var(--text-muted)]">
          {points.length} GEO BEACONS
        </span>
      </div>

      {/* Interactive SVG Coordinate Map */}
      <div className="relative w-full aspect-[800/355] rounded-xl overflow-hidden bg-[var(--bg-canvas)]/55 border border-[var(--border-subtle)]">
        <svg viewBox="0 0 800 380" className="w-full h-full select-none">
          {/* Graticule lines */}
          {[95, 190, 285].map((y) => (
            <line key={`lat-${y}`} x1="0" y1={y} x2="800" y2={y} stroke="var(--grid-line)" strokeWidth="1" strokeDasharray="3 4" />
          ))}
          {[160, 320, 480, 640].map((x) => (
            <line key={`lon-${x}`} x1={x} y1="0" x2={x} y2="380" stroke="var(--grid-line)" strokeWidth="1" strokeDasharray="3 4" />
          ))}

          {/* Continents */}
          {CONTINENT_PATHS.map((d, i) => (
            <path
              key={i}
              d={d}
              fill="var(--map-land)"
              stroke="var(--map-land-stroke)"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          ))}

          {/* Great-circle links from master/first online node to others */}
          {points.length > 1 &&
            points.slice(1).map((pt) => {
              const p0 = points[0];
              const mx = (p0.x + pt.x) / 2;
              const my = Math.min(p0.y, pt.y) - 22;
              return (
                <path
                  key={`arc-${pt.server.id}`}
                  d={`M ${p0.x} ${p0.y} Q ${mx} ${my} ${pt.x} ${pt.y}`}
                  fill="none"
                  stroke="rgba(34, 211, 238, 0.25)"
                  strokeWidth="1.2"
                  strokeDasharray="4 4"
                />
              );
            })}

          {/* Node Beacons */}
          {points.map(({ server, x, y }) => {
            const active = server.online;
            const color = active ? '#10b981' : '#f43f5e';
            const isHovered = hoveredId === server.id;
            return (
              <g
                key={server.id}
                transform={`translate(${x}, ${y})`}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredId(server.id)}
                onMouseLeave={() => setHoveredId((prev) => (prev === server.id ? null : prev))}
                onClick={() => onSelectServer(server.id)}
              >
                <circle r={isHovered ? 13 : 10} fill={color} opacity="0.18" />
                {active && (
                  <circle r="7" fill="none" stroke={color} strokeWidth="1.4" opacity="0.65">
                    <animate attributeName="r" from="4" to="16" dur="2.2s" repeatCount="indefinite" />
                    <animate attributeName="opacity" from="0.7" to="0" dur="2.2s" repeatCount="indefinite" />
                  </circle>
                )}
                <circle r={isHovered ? 5.2 : 4.2} fill={color} stroke="#060913" strokeWidth="1.5" />
              </g>
            );
          })}
        </svg>

        {hovered && (
          <div
            className="pointer-events-none absolute z-10 px-2.5 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] shadow-lg text-xs"
            style={{
              left: `${Math.min(72, Math.max(4, (hovered.x / 800) * 100))}%`,
              top: `${Math.min(72, Math.max(6, (hovered.y / 380) * 100 - 16))}%`,
            }}
          >
            <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
              <CountryFlag code={hovered.server.geo.country_code} className="w-4 h-3 rounded-[2px]" />
              <span>{hovered.server.name}</span>
            </div>
            <div className="font-mono-num text-[11px] text-[var(--text-muted)] mt-0.5">
              CPU {hovered.server.metrics.cpu?.toFixed(1)}% · {hovered.server.geo.isp || hovered.server.geo.city}
            </div>
          </div>
        )}
      </div>

      {/* Region Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5 mt-3">
        <button
          onClick={() => onSelectRegion('ALL')}
          className={`px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer transition-colors ${
            selectedRegion === 'ALL'
              ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-300'
              : 'bg-[var(--bg-chip)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
          }`}
        >
          {tr.allRegions} <span className="font-mono-num opacity-75">{servers.length}</span>
        </button>
        {regions.map((r) => (
          <button
            key={r.key}
            onClick={() => onSelectRegion(selectedRegion === r.key ? 'ALL' : r.key)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer transition-colors ${
              selectedRegion === r.key
                ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-300'
                : 'bg-[var(--bg-chip)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
            }`}
          >
            <CountryFlag code={r.cc} className="w-3.5 h-2.5 rounded-[2px]" />
            <span>{r.label}</span>
            <span className="font-mono-num opacity-70">{r.count}</span>
          </button>
        ))}
      </div>
    </div>
  );
};
