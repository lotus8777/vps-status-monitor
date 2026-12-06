import React, { useMemo, useState } from 'react';
import { geoGraticule10, geoNaturalEarth1, geoPath } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import worldAtlas from 'world-atlas/countries-110m.json';
import { Globe2, Crosshair, MapPin } from 'lucide-react';
import { LangMode, ServerNode } from '../types';
import { formatSpeed } from '../utils/format';
import { t } from '../utils/i18n';
import { CountryFlag } from './Flags';

interface WorldMapProps {
  servers: ServerNode[];
  selectedRegion: string;
  onSelectRegion: (regionKey: string) => void;
  onSelectServer: (id: string) => void;
  lang: LangMode;
}

const WIDTH = 800;
const HEIGHT = 380;

const topology = worldAtlas as unknown as Topology<{
  countries: GeometryCollection;
  land: GeometryCollection;
}>;

const COUNTRIES_GEO = feature(topology, topology.objects.countries);
const COUNTRY_BORDERS = mesh(topology, topology.objects.countries, (a, b) => a !== b);
const GRATICULE = geoGraticule10();

export const WorldMap: React.FC<WorldMapProps> = ({
  servers,
  selectedRegion,
  onSelectRegion,
  onSelectServer,
  lang,
}) => {
  const tr = t(lang);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [mapMode, setMapMode] = useState<'global' | 'focus'>('global');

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

  const geoServers = useMemo(
    () =>
      servers.filter(
        (s) =>
          Number.isFinite(s.geo.lat) &&
          Number.isFinite(s.geo.lon) &&
          (s.geo.lat !== 0 || s.geo.lon !== 0)
      ),
    [servers]
  );

  const { projection, pathGen } = useMemo(() => {
    const proj = geoNaturalEarth1();
    if (mapMode === 'focus' && geoServers.length > 0) {
      const lons = geoServers.map((s) => s.geo.lon);
      const lats = geoServers.map((s) => s.geo.lat);
      const minLon = Math.min(...lons);
      const maxLon = Math.max(...lons);
      const minLat = Math.min(...lats);
      const maxLat = Math.max(...lats);
      const padLon = Math.max(10, (maxLon - minLon) * 0.22);
      const padLat = Math.max(7, (maxLat - minLat) * 0.35);
      const centerLon = (minLon + maxLon) / 2;
      if (maxLon - minLon < 160) {
        proj.rotate([-centerLon, 0]);
      }
      const focusPoints: GeoJSON.Feature<GeoJSON.MultiPoint> = {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'MultiPoint',
          coordinates: [
            [Math.max(-179, minLon - padLon), Math.max(-70, minLat - padLat)],
            [Math.min(179, maxLon + padLon), Math.max(-70, minLat - padLat)],
            [Math.min(179, maxLon + padLon), Math.min(80, maxLat + padLat)],
            [Math.max(-179, minLon - padLon), Math.min(80, maxLat + padLat)],
            ...geoServers.map((s) => [s.geo.lon, s.geo.lat] as [number, number]),
          ],
        },
      };
      proj.fitExtent(
        [
          [24, 24],
          [WIDTH - 24, HEIGHT - 24],
        ],
        focusPoints
      );
    } else {
      proj.fitExtent(
        [
          [8, 8],
          [WIDTH - 8, HEIGHT - 8],
        ],
        { type: 'Sphere' }
      );
    }
    return { projection: proj, pathGen: geoPath(proj) };
  }, [mapMode, geoServers]);

  const points = useMemo(() => {
    return geoServers
      .map((s) => {
        const coords = projection([s.geo.lon, s.geo.lat]);
        if (!coords) return null;
        return { server: s, x: coords[0], y: coords[1] };
      })
      .filter((p): p is { server: ServerNode; x: number; y: number } => p !== null);
  }, [geoServers, projection]);

  const spherePath = useMemo(() => pathGen({ type: 'Sphere' }) || '', [pathGen]);
  const graticulePath = useMemo(() => pathGen(GRATICULE) || '', [pathGen]);
  const countriesPath = useMemo(() => pathGen(COUNTRIES_GEO) || '', [pathGen]);
  const bordersPath = useMemo(() => pathGen(COUNTRY_BORDERS) || '', [pathGen]);

  const arcPaths = useMemo(() => {
    if (points.length < 2) return [];
    const anchor = points[0].server;
    return points.slice(1).map((pt) => {
      const line: GeoJSON.Feature<GeoJSON.LineString> = {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: [
            [anchor.geo.lon, anchor.geo.lat],
            [pt.server.geo.lon, pt.server.geo.lat],
          ],
        },
      };
      return { id: pt.server.id, d: pathGen(line) || '' };
    });
  }, [points, pathGen]);

  const hovered = points.find((p) => p.server.id === hoveredId);

  return (
    <div className="orbital-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between h-full">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
          <MapPin className="w-3.5 h-3.5 text-cyan-400" />
          <span>{tr.orbitalMap}</span>
          <span className="text-[10px] font-mono-num text-[var(--text-muted)]">· {points.length} BEACONS</span>
        </div>

        <div className="inline-flex items-center p-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 text-[11px]">
          <button
            type="button"
            onClick={() => setMapMode('global')}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
              mapMode === 'global'
                ? 'bg-cyan-500/20 text-cyan-300 font-medium'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Globe2 className="w-3 h-3" />
            {tr.mapGlobal}
          </button>
          <button
            type="button"
            onClick={() => setMapMode('focus')}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
              mapMode === 'focus'
                ? 'bg-cyan-500/20 text-cyan-300 font-medium'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Crosshair className="w-3 h-3" />
            {tr.mapFocus}
          </button>
        </div>
      </div>

      {/* Natural Earth Vector World Map */}
      <div className="relative w-full aspect-[800/380] rounded-xl overflow-hidden bg-[var(--bg-canvas)]/55 border border-[var(--border-subtle)]">
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="w-full h-full select-none">
          <defs>
            <clipPath id="orbital-map-clip">
              <rect x="0" y="0" width={WIDTH} height={HEIGHT} />
            </clipPath>
          </defs>

          <g clipPath="url(#orbital-map-clip)">
            {mapMode === 'global' && spherePath && (
              <path d={spherePath} fill="none" stroke="var(--border-subtle)" strokeWidth="1" />
            )}
            <path d={graticulePath} fill="none" stroke="var(--grid-line)" strokeWidth="0.7" />
            <path d={countriesPath} fill="var(--map-land)" stroke="none" />
            <path d={bordersPath} fill="none" stroke="var(--map-land-stroke)" strokeWidth="0.7" strokeLinejoin="round" />

            {/* Geodesic arcs */}
            {arcPaths.map((arc) => (
              <path
                key={arc.id}
                d={arc.d}
                fill="none"
                stroke="rgba(34, 211, 238, 0.42)"
                strokeWidth="1.35"
                strokeDasharray="4 4"
              />
            ))}

            {/* Node Beacons */}
            {points.map(({ server, x, y }, idx) => {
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
                  <circle r={isHovered ? 14 : 10} fill={color} opacity="0.2" />
                  {active && (
                    <circle r="6" fill="none" stroke={color} strokeWidth="1.4" opacity="0.7">
                      <animate attributeName="r" from="4" to="16" dur="2.2s" repeatCount="indefinite" />
                      <animate attributeName="opacity" from="0.75" to="0" dur="2.2s" repeatCount="indefinite" />
                    </circle>
                  )}
                  <circle r={isHovered ? 5.5 : 4.3} fill={color} stroke="#060913" strokeWidth="1.5" />
                  {mapMode === 'focus' && (
                    <text
                      x={idx % 2 === 0 ? 9 : -9}
                      y={idx % 2 === 0 ? -7 : 13}
                      textAnchor={idx % 2 === 0 ? 'start' : 'end'}
                      fill="var(--text-primary)"
                      fontSize="10"
                      fontWeight="600"
                      fontFamily="JetBrains Mono, monospace"
                      style={{ paintOrder: 'stroke', stroke: 'var(--bg-canvas)', strokeWidth: 3 }}
                    >
                      {server.geo.city || server.name}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>

        {hovered && (
          <div
            className="pointer-events-none absolute z-10 px-3 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] shadow-xl text-xs min-w-[180px]"
            style={{
              left: `${Math.min(68, Math.max(4, (hovered.x / WIDTH) * 100))}%`,
              top: `${Math.min(66, Math.max(6, (hovered.y / HEIGHT) * 100 - 16))}%`,
            }}
          >
            <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
              <CountryFlag code={hovered.server.geo.country_code} className="w-4 h-3 rounded-[2px]" />
              <span>{hovered.server.name}</span>
              <span className="text-[10px] font-mono-num text-[var(--text-muted)]">({hovered.server.alias})</span>
            </div>
            {hovered.server.geo.public_ipv4 && (
              <div className="font-mono-num text-[11px] text-cyan-300 mt-0.5">
                {hovered.server.geo.public_ipv4}
              </div>
            )}
            <div className="font-mono-num text-[10px] text-[var(--text-muted)] mt-0.5">
              CPU {hovered.server.metrics.cpu?.toFixed(1)}% · ↓{formatSpeed(hovered.server.metrics.net_rx_speed || 0)}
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
