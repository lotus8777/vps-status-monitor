"""Thread-safe SQLite storage and in-memory live telemetry buffers."""

from __future__ import annotations

import json
import re
import secrets
import sqlite3
import threading
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Any


ONLINE_TIMEOUT_SEC = 15.0
PERSIST_INTERVAL_SEC = 10.0
PRUNE_INTERVAL_SEC = 3600.0
RETENTION_SEC = 48 * 3600.0
RING_MAX_POINTS = 320


def derive_auto_location(
    server_id: str,
    alias: str,
    hostname: str,
    geo: dict[str, Any],
) -> tuple[str, str]:
    """Derive human-friendly node name and region group from IP geolocation."""
    cc = str(geo.get("country_code") or "").upper().strip()
    country = str(geo.get("country") or "").strip()
    city = str(geo.get("city") or "").strip()
    lon = geo.get("lon")

    if cc and city:
        name = f"{cc} · {city}"
    elif city:
        name = city
    elif country:
        name = country
    elif alias:
        name = alias
    elif hostname:
        name = hostname
    else:
        name = server_id

    if cc == "US" and isinstance(lon, (int, float)):
        group_name = "US West" if lon < -100.0 else "US East"
    elif country:
        group_name = country
    elif cc:
        group_name = cc
    else:
        group_name = "Default"

    return name, group_name


def parse_probe_targets(raw: str) -> list[dict[str, Any]]:
    """Parse 'CT=host:port,CU=host:port' string into structured list."""
    targets: list[dict[str, Any]] = []
    for item in (raw or "").split(","):
        item = item.strip()
        if not item or "=" not in item:
            continue
        label, endpoint = item.split("=", 1)
        label = label.strip()
        endpoint = endpoint.strip()
        if not label or ":" not in endpoint:
            continue
        host, port_str = endpoint.rsplit(":", 1)
        try:
            port = int(port_str)
        except ValueError:
            continue
        targets.append({"name": label, "host": host.strip(), "port": port})
    return targets


class TelemetryDB:
    """Thread-safe SQLite store paired with 2s in-memory telemetry ring buffers."""

    def __init__(self, data_dir: Path, site_title: str, site_subtitle: str, probe_targets: str) -> None:
        self.data_dir = data_dir
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.db_path = self.data_dir / "telemetry.db"
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._conn.execute("PRAGMA journal_mode=WAL;")
        self._conn.execute("PRAGMA synchronous=NORMAL;")
        self._conn.execute("PRAGMA busy_timeout=5000;")

        self._mem_metrics: dict[str, deque[dict[str, Any]]] = defaultdict(
            lambda: deque(maxlen=RING_MAX_POINTS)
        )
        self._mem_latency: dict[str, dict[str, deque[dict[str, Any]]]] = defaultdict(
            lambda: defaultdict(lambda: deque(maxlen=60))
        )
        self._fleet_history: deque[dict[str, Any]] = deque(maxlen=RING_MAX_POINTS)
        self._owner_fleet_history: dict[str, deque[dict[str, Any]]] = defaultdict(
            lambda: deque(maxlen=RING_MAX_POINTS)
        )
        self._last_persist_ts: dict[str, float] = {}
        self._last_latency_batch_ts: dict[str, float] = {}
        self._last_fleet_bucket: int = 0
        self._last_prune_ts: float = time.time()

        self._init_schema(site_title, site_subtitle, probe_targets)
        self._warm_buffers()

    def _init_schema(self, site_title: str, site_subtitle: str, probe_targets: str) -> None:
        with self._lock:
            self._conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS servers (
                    id TEXT PRIMARY KEY,
                    hostname TEXT DEFAULT '',
                    alias TEXT DEFAULT '',
                    name TEXT DEFAULT '',
                    custom_name INTEGER DEFAULT 0,
                    group_name TEXT DEFAULT 'Default',
                    sort_order INTEGER DEFAULT 0,
                    country TEXT DEFAULT '',
                    country_code TEXT DEFAULT '',
                    region TEXT DEFAULT '',
                    city TEXT DEFAULT '',
                    isp TEXT DEFAULT '',
                    lat REAL DEFAULT 0,
                    lon REAL DEFAULT 0,
                    public_ipv4 TEXT DEFAULT '',
                    public_ipv6 TEXT DEFAULT '',
                    os_name TEXT DEFAULT '',
                    os_id TEXT DEFAULT '',
                    kernel TEXT DEFAULT '',
                    arch TEXT DEFAULT '',
                    cpu_model TEXT DEFAULT '',
                    cpu_cores INTEGER DEFAULT 0,
                    mem_total INTEGER DEFAULT 0,
                    swap_total INTEGER DEFAULT 0,
                    disk_total INTEGER DEFAULT 0,
                    agent_version TEXT DEFAULT '',
                    provider TEXT DEFAULT '',
                    asn TEXT DEFAULT '',
                    route_json TEXT DEFAULT '{}',
                    custom_route TEXT DEFAULT '',
                    expiry TEXT DEFAULT '',
                    price TEXT DEFAULT '',
                    last_seen REAL DEFAULT 0,
                    first_seen REAL DEFAULT 0,
                    latest_json TEXT DEFAULT '{}'
                );

                CREATE TABLE IF NOT EXISTS metrics_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    server_id TEXT NOT NULL,
                    ts REAL NOT NULL,
                    cpu REAL DEFAULT 0,
                    load1 REAL DEFAULT 0,
                    load5 REAL DEFAULT 0,
                    load15 REAL DEFAULT 0,
                    mem_used INTEGER DEFAULT 0,
                    mem_total INTEGER DEFAULT 0,
                    swap_used INTEGER DEFAULT 0,
                    swap_total INTEGER DEFAULT 0,
                    disk_used INTEGER DEFAULT 0,
                    disk_total INTEGER DEFAULT 0,
                    net_rx_speed REAL DEFAULT 0,
                    net_tx_speed REAL DEFAULT 0,
                    net_rx_total INTEGER DEFAULT 0,
                    net_tx_total INTEGER DEFAULT 0,
                    disk_read_speed REAL DEFAULT 0,
                    disk_write_speed REAL DEFAULT 0,
                    tcp_conns INTEGER DEFAULT 0,
                    udp_conns INTEGER DEFAULT 0,
                    processes INTEGER DEFAULT 0,
                    uptime REAL DEFAULT 0
                );
                CREATE INDEX IF NOT EXISTS idx_metrics_server_ts
                    ON metrics_history(server_id, ts);

                CREATE TABLE IF NOT EXISTS latency_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    server_id TEXT NOT NULL,
                    ts REAL NOT NULL,
                    target TEXT NOT NULL,
                    rtt_ms REAL DEFAULT 0,
                    ok INTEGER DEFAULT 1
                );
                CREATE INDEX IF NOT EXISTS idx_latency_server_ts
                    ON latency_history(server_id, ts);

                CREATE TABLE IF NOT EXISTS node_tokens (
                    token TEXT PRIMARY KEY,
                    node_id TEXT UNIQUE NOT NULL,
                    owner_user_id INTEGER DEFAULT 0,
                    owner_username TEXT DEFAULT '',
                    label TEXT DEFAULT '',
                    created_at REAL DEFAULT 0,
                    revoked INTEGER DEFAULT 0
                );
                """
            )
            defaults = {
                "site_title": site_title,
                "site_subtitle": site_subtitle,
                "probe_targets": probe_targets,
                "show_ip": "1",
            }
            for k, v in defaults.items():
                self._conn.execute(
                    "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)",
                    (k, v),
                )
            existing_cols = {
                r["name"] for r in self._conn.execute("PRAGMA table_info(servers)").fetchall()
            }
            for col_name, col_def in (
                ("provider", "TEXT DEFAULT ''"),
                ("asn", "TEXT DEFAULT ''"),
                ("route_json", "TEXT DEFAULT '{}'"),
                ("custom_route", "TEXT DEFAULT ''"),
                ("owner_username", "TEXT DEFAULT ''"),
            ):
                if col_name not in existing_cols:
                    self._conn.execute(f"ALTER TABLE servers ADD COLUMN {col_name} {col_def}")
            self._conn.commit()

    def _warm_buffers(self) -> None:
        """Load recent 10-minute history from SQLite after process restart."""
        cutoff = time.time() - 600.0
        with self._lock:
            rows = self._conn.execute(
                """
                SELECT server_id, ts, cpu, load1, load5, load15,
                       mem_used, mem_total, swap_used, swap_total,
                       disk_used, disk_total, net_rx_speed, net_tx_speed,
                       net_rx_total, net_tx_total, disk_read_speed, disk_write_speed,
                       tcp_conns, udp_conns, processes, uptime
                FROM metrics_history
                WHERE ts >= ?
                ORDER BY ts ASC
                """,
                (cutoff,),
            ).fetchall()
            for r in rows:
                self._mem_metrics[r["server_id"]].append(dict(r))

            lat_rows = self._conn.execute(
                """
                SELECT server_id, ts, target, rtt_ms, ok
                FROM latency_history
                WHERE ts >= ?
                ORDER BY ts ASC
                """,
                (time.time() - 1800.0,),
            ).fetchall()
            for lr in lat_rows:
                self._mem_latency[lr["server_id"]][lr["target"]].append(
                    {"ts": lr["ts"], "rtt_ms": lr["rtt_ms"], "ok": bool(lr["ok"])}
                )

    def get_config(self) -> dict[str, Any]:
        with self._lock:
            rows = self._conn.execute("SELECT key, value FROM settings").fetchall()
            cfg = {r["key"]: r["value"] for r in rows}
            raw_targets = cfg.get("probe_targets", "")
            return {
                "site_title": cfg.get("site_title", "VPS Pulse"),
                "site_subtitle": cfg.get("site_subtitle", "Orbital Fleet Telemetry"),
                "probe_targets_raw": raw_targets,
                "probe_targets": parse_probe_targets(raw_targets),
                "show_ip": cfg.get("show_ip", "1") == "1",
            }

    def update_config(self, payload: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            for key, field in (
                ("site_title", "site_title"),
                ("site_subtitle", "site_subtitle"),
                ("probe_targets", "probe_targets"),
            ):
                if field in payload and isinstance(payload[field], str):
                    val = payload[field].strip()
                    if val:
                        self._conn.execute(
                            "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
                            (key, val),
                        )
            if "show_ip" in payload:
                show_val = "1" if bool(payload["show_ip"]) else "0"
                self._conn.execute(
                    "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
                    ("show_ip", show_val),
                )
            self._conn.commit()
        return self.get_config()

    def ingest_report(self, payload: dict[str, Any], owner_username: str = "") -> dict[str, Any]:
        """Store live server report, update ring buffers, and persist periodically."""
        now = time.time()
        server_id = str(payload.get("id") or payload.get("hostname") or "").strip()
        if not server_id:
            raise ValueError("Missing server id")

        hostname = str(payload.get("hostname") or server_id).strip()
        alias = str(payload.get("alias") or "").strip()
        geo = payload.get("geo") or {}
        system = payload.get("system") or {}
        metrics = payload.get("metrics") or {}
        route_raw = payload.get("route")

        with self._lock:
            existing = self._conn.execute(
                "SELECT id, name, custom_name, group_name, first_seen, country, country_code, region, city, isp, asn, lat, lon, public_ipv4, public_ipv6, route_json FROM servers WHERE id = ?",
                (server_id,),
            ).fetchone()

            auto_name, auto_group = derive_auto_location(server_id, alias, hostname, geo)

            country = str(geo.get("country") or (existing["country"] if existing else "") or "")
            country_code = str(geo.get("country_code") or (existing["country_code"] if existing else "") or "").upper()
            region = str(geo.get("region") or (existing["region"] if existing else "") or "")
            city = str(geo.get("city") or (existing["city"] if existing else "") or "")
            isp = str(geo.get("isp") or (existing["isp"] if existing else "") or "")
            asn = str(geo.get("asn") or (existing["asn"] if existing else "") or "")
            lat = float(geo["lat"]) if isinstance(geo.get("lat"), (int, float)) else float(existing["lat"] if existing else 0.0)
            lon = float(geo["lon"]) if isinstance(geo.get("lon"), (int, float)) else float(existing["lon"] if existing else 0.0)
            pub_v4 = str(geo.get("public_ipv4") or (existing["public_ipv4"] if existing else "") or "")
            pub_v6 = str(geo.get("public_ipv6") or (existing["public_ipv6"] if existing else "") or "")
            if isinstance(route_raw, dict) and route_raw:
                route_json = json.dumps(route_raw, ensure_ascii=False, separators=(",", ":"))
            else:
                route_json = str((existing["route_json"] if existing else "{}") or "{}")

            if existing:
                custom_name = int(existing["custom_name"] or 0)
                if custom_name == 1:
                    name = existing["name"] or auto_name
                    group_name = existing["group_name"] or auto_group
                else:
                    # Keep updating auto-detected location until user customizes it
                    name = auto_name if (country_code or city) else (existing["name"] or auto_name)
                    group_name = auto_group if (country_code or country) else (existing["group_name"] or auto_group)
                first_seen = float(existing["first_seen"] or now)
            else:
                custom_name = 0
                name = auto_name
                group_name = auto_group
                first_seen = now

            latest_snapshot = {
                "ts": now,
                "cpu": float(metrics.get("cpu", 0.0)),
                "load1": float(metrics.get("load1", 0.0)),
                "load5": float(metrics.get("load5", 0.0)),
                "load15": float(metrics.get("load15", 0.0)),
                "mem_used": int(metrics.get("mem_used", 0)),
                "mem_total": int(metrics.get("mem_total", system.get("mem_total", 0))),
                "swap_used": int(metrics.get("swap_used", 0)),
                "swap_total": int(metrics.get("swap_total", system.get("swap_total", 0))),
                "disk_used": int(metrics.get("disk_used", 0)),
                "disk_total": int(metrics.get("disk_total", system.get("disk_total", 0))),
                "net_rx_speed": float(metrics.get("net_rx_speed", 0.0)),
                "net_tx_speed": float(metrics.get("net_tx_speed", 0.0)),
                "net_rx_total": int(metrics.get("net_rx_total", 0)),
                "net_tx_total": int(metrics.get("net_tx_total", 0)),
                "disk_read_speed": float(metrics.get("disk_read_speed", 0.0)),
                "disk_write_speed": float(metrics.get("disk_write_speed", 0.0)),
                "tcp_conns": int(metrics.get("tcp_conns", 0)),
                "udp_conns": int(metrics.get("udp_conns", 0)),
                "processes": int(metrics.get("processes", 0)),
                "uptime": float(metrics.get("uptime", 0.0)),
            }

            if existing:
                self._conn.execute(
                    """
                    UPDATE servers SET
                        hostname = ?, alias = ?, name = ?, group_name = ?,
                        country = ?, country_code = ?, region = ?, city = ?, isp = ?, asn = ?,
                        lat = ?, lon = ?, public_ipv4 = ?, public_ipv6 = ?,
                        os_name = ?, os_id = ?, kernel = ?, arch = ?,
                        cpu_model = ?, cpu_cores = ?, mem_total = ?, swap_total = ?,
                        disk_total = ?, agent_version = ?, route_json = ?,
                        owner_username = CASE WHEN ? != '' THEN ? ELSE owner_username END,
                        last_seen = ?, latest_json = ?
                    WHERE id = ?
                    """,
                    (
                        hostname,
                        alias,
                        name,
                        group_name,
                        country,
                        country_code,
                        region,
                        city,
                        isp,
                        asn,
                        lat,
                        lon,
                        pub_v4,
                        pub_v6,
                        str(system.get("os_name") or ""),
                        str(system.get("os_id") or ""),
                        str(system.get("kernel") or ""),
                        str(system.get("arch") or ""),
                        str(system.get("cpu_model") or ""),
                        int(system.get("cpu_cores") or 0),
                        int(system.get("mem_total") or latest_snapshot["mem_total"]),
                        int(system.get("swap_total") or latest_snapshot["swap_total"]),
                        int(system.get("disk_total") or latest_snapshot["disk_total"]),
                        str(system.get("agent_version") or "1.0.0"),
                        route_json,
                        owner_username,
                        owner_username,
                        now,
                        json.dumps(latest_snapshot, separators=(",", ":")),
                        server_id,
                    ),
                )
            else:
                self._conn.execute(
                    """
                    INSERT INTO servers (
                        id, hostname, alias, name, custom_name, group_name, sort_order,
                        country, country_code, region, city, isp, asn, lat, lon,
                        public_ipv4, public_ipv6, os_name, os_id, kernel, arch,
                        cpu_model, cpu_cores, mem_total, swap_total, disk_total,
                        agent_version, provider, route_json, custom_route, owner_username,
                        expiry, price, last_seen, first_seen, latest_json
                    ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, '', ?, '', '', ?, ?, ?)
                    """,
                    (
                        server_id,
                        hostname,
                        alias,
                        name,
                        custom_name,
                        group_name,
                        country,
                        country_code,
                        region,
                        city,
                        isp,
                        asn,
                        lat,
                        lon,
                        pub_v4,
                        pub_v6,
                        str(system.get("os_name") or ""),
                        str(system.get("os_id") or ""),
                        str(system.get("kernel") or ""),
                        str(system.get("arch") or ""),
                        str(system.get("cpu_model") or ""),
                        int(system.get("cpu_cores") or 0),
                        int(system.get("mem_total") or latest_snapshot["mem_total"]),
                        int(system.get("swap_total") or latest_snapshot["swap_total"]),
                        int(system.get("disk_total") or latest_snapshot["disk_total"]),
                        str(system.get("agent_version") or "1.0.0"),
                        route_json,
                        owner_username,
                        now,
                        first_seen,
                        json.dumps(latest_snapshot, separators=(",", ":")),
                    ),
                )

            # In-memory 2s buffer
            self._mem_metrics[server_id].append({"server_id": server_id, **latest_snapshot})

            # Persist metrics to SQLite at most every PERSIST_INTERVAL_SEC
            last_p = self._last_persist_ts.get(server_id, 0.0)
            if now - last_p >= PERSIST_INTERVAL_SEC:
                self._last_persist_ts[server_id] = now
                self._conn.execute(
                    """
                    INSERT INTO metrics_history (
                        server_id, ts, cpu, load1, load5, load15,
                        mem_used, mem_total, swap_used, swap_total,
                        disk_used, disk_total, net_rx_speed, net_tx_speed,
                        net_rx_total, net_tx_total, disk_read_speed, disk_write_speed,
                        tcp_conns, udp_conns, processes, uptime
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        server_id,
                        now,
                        latest_snapshot["cpu"],
                        latest_snapshot["load1"],
                        latest_snapshot["load5"],
                        latest_snapshot["load15"],
                        latest_snapshot["mem_used"],
                        latest_snapshot["mem_total"],
                        latest_snapshot["swap_used"],
                        latest_snapshot["swap_total"],
                        latest_snapshot["disk_used"],
                        latest_snapshot["disk_total"],
                        latest_snapshot["net_rx_speed"],
                        latest_snapshot["net_tx_speed"],
                        latest_snapshot["net_rx_total"],
                        latest_snapshot["net_tx_total"],
                        latest_snapshot["disk_read_speed"],
                        latest_snapshot["disk_write_speed"],
                        latest_snapshot["tcp_conns"],
                        latest_snapshot["udp_conns"],
                        latest_snapshot["processes"],
                        latest_snapshot["uptime"],
                    ),
                )

            # Latency batch ingestion
            latency_batch = payload.get("latency")
            latency_ts = float(payload.get("latency_ts") or 0.0)
            if isinstance(latency_batch, list) and latency_batch:
                prev_lat_ts = self._last_latency_batch_ts.get(server_id, 0.0)
                if latency_ts <= 0 or abs(latency_ts - prev_lat_ts) > 0.5:
                    sample_ts = latency_ts if latency_ts > 0 else now
                    self._last_latency_batch_ts[server_id] = latency_ts or now
                    for item in latency_batch:
                        target = str(item.get("target") or "").strip()
                        if not target:
                            continue
                        ok = bool(item.get("ok", False))
                        rtt_ms = float(item.get("rtt_ms") or 0.0)
                        self._mem_latency[server_id][target].append(
                            {"ts": sample_ts, "rtt_ms": round(rtt_ms, 2), "ok": ok}
                        )
                        self._conn.execute(
                            "INSERT INTO latency_history (server_id, ts, target, rtt_ms, ok) VALUES (?, ?, ?, ?, ?)",
                            (server_id, sample_ts, target, round(rtt_ms, 2), 1 if ok else 0),
                        )

            self._conn.commit()
            self._maybe_record_fleet_bucket(now)
            self._maybe_prune(now)

            cfg = self.get_config()
            return {"ok": True, "probe_targets": cfg["probe_targets"]}

    def _maybe_record_fleet_bucket(self, now: float) -> None:
        bucket = int(now // 2)
        if bucket <= self._last_fleet_bucket:
            return
        self._last_fleet_bucket = bucket
        rows = self._conn.execute("SELECT owner_username, last_seen, latest_json FROM servers").fetchall()
        total_rx = 0.0
        total_tx = 0.0
        online = 0
        per_owner: dict[str, list[float | int]] = {
            k: [0.0, 0.0, 0] for k in self._owner_fleet_history.keys()
        }
        for r in rows:
            owner_key = str(r["owner_username"] or "").strip().lower()
            if owner_key not in per_owner:
                per_owner[owner_key] = [0.0, 0.0, 0]
            if now - float(r["last_seen"] or 0.0) <= ONLINE_TIMEOUT_SEC:
                online += 1
                try:
                    m = json.loads(r["latest_json"] or "{}")
                except json.JSONDecodeError:
                    m = {}
                rx = float(m.get("net_rx_speed", 0.0))
                tx = float(m.get("net_tx_speed", 0.0))
                total_rx += rx
                total_tx += tx
                per_owner[owner_key][0] = float(per_owner[owner_key][0]) + rx
                per_owner[owner_key][1] = float(per_owner[owner_key][1]) + tx
                per_owner[owner_key][2] = int(per_owner[owner_key][2]) + 1
        self._fleet_history.append(
            {
                "ts": bucket * 2,
                "rx_speed": round(total_rx, 1),
                "tx_speed": round(total_tx, 1),
                "online": online,
            }
        )
        for owner_key, (orx, otx, oonline) in per_owner.items():
            self._owner_fleet_history[owner_key].append(
                {
                    "ts": bucket * 2,
                    "rx_speed": round(float(orx), 1),
                    "tx_speed": round(float(otx), 1),
                    "online": int(oonline),
                }
            )

    def _maybe_prune(self, now: float) -> None:
        if now - self._last_prune_ts < PRUNE_INTERVAL_SEC:
            return
        self._last_prune_ts = now
        cutoff = now - RETENTION_SEC
        self._conn.execute("DELETE FROM metrics_history WHERE ts < ?", (cutoff,))
        self._conn.execute("DELETE FROM latency_history WHERE ts < ?", (cutoff,))
        self._conn.commit()

    def _build_server_dto(
        self,
        row: sqlite3.Row,
        now: float,
        targets_order: list[str],
        include_ip: bool = True,
    ) -> dict[str, Any]:
        sid = row["id"]
        online = (now - float(row["last_seen"] or 0.0)) <= ONLINE_TIMEOUT_SEC
        try:
            latest = json.loads(row["latest_json"] or "{}")
        except json.JSONDecodeError:
            latest = {}
        try:
            route = json.loads(row["route_json"] or "{}")
            if not isinstance(route, dict):
                route = {}
        except json.JSONDecodeError:
            route = {}

        # Recent latency summary per target
        lat_map = self._mem_latency.get(sid, {})
        target_names = list(targets_order)
        for k in lat_map.keys():
            if k not in target_names:
                target_names.append(k)

        latency_summary: list[dict[str, Any]] = []
        for tname in target_names:
            dq = lat_map.get(tname)
            samples = list(dq)[-20:] if dq else []
            if not samples:
                continue
            ok_samples = [s["rtt_ms"] for s in samples if s["ok"]]
            loss_pct = round(100.0 * (len(samples) - len(ok_samples)) / len(samples), 1)
            latest_sample = samples[-1]
            latency_summary.append(
                {
                    "target": tname,
                    "current_ms": latest_sample["rtt_ms"] if latest_sample["ok"] else None,
                    "ok": latest_sample["ok"],
                    "avg_ms": round(sum(ok_samples) / len(ok_samples), 1) if ok_samples else None,
                    "loss_pct": loss_pct,
                    "samples": samples,
                }
            )

        return {
            "id": sid,
            "hostname": row["hostname"],
            "alias": row["alias"],
            "name": row["name"] or sid,
            "custom_name": bool(row["custom_name"]),
            "group_name": row["group_name"] or "Default",
            "sort_order": int(row["sort_order"] or 0),
            "online": online,
            "last_seen": row["last_seen"],
            "first_seen": row["first_seen"],
            "geo": {
                "country": row["country"],
                "country_code": row["country_code"],
                "region": row["region"],
                "city": row["city"],
                "isp": row["isp"],
                "asn": row["asn"] or "",
                "lat": row["lat"],
                "lon": row["lon"],
                "public_ipv4": row["public_ipv4"] if include_ip else "",
                "public_ipv6": row["public_ipv6"] if include_ip else "",
            },
            "system": {
                "os_name": row["os_name"],
                "os_id": row["os_id"],
                "kernel": row["kernel"],
                "arch": row["arch"],
                "cpu_model": row["cpu_model"],
                "cpu_cores": row["cpu_cores"],
                "mem_total": row["mem_total"],
                "swap_total": row["swap_total"],
                "disk_total": row["disk_total"],
                "agent_version": row["agent_version"],
            },
            "provider": row["provider"] or "",
            "custom_route": row["custom_route"] or "",
            "route": route,
            "expiry": row["expiry"],
            "price": row["price"],
            "metrics": latest,
            "latency": latency_summary,
        }

    @staticmethod
    def _owner_matches(
        row_owner: Any,
        owner_username: str | None,
        include_unowned: bool = False,
    ) -> bool:
        if owner_username is None:
            return True
        ro = str(row_owner or "").strip().lower()
        target = owner_username.strip().lower()
        if not ro:
            return bool(include_unowned)
        return bool(target) and ro == target

    def _get_scoped_fleet_history(
        self,
        owner_username: str | None,
        include_unowned: bool = False,
    ) -> list[dict[str, Any]]:
        if owner_username is None:
            return list(self._fleet_history)
        target = owner_username.strip().lower()
        if not include_unowned:
            return list(self._owner_fleet_history.get(target, ()))
        unowned_hist = list(self._owner_fleet_history.get("", ()))
        own_hist = list(self._owner_fleet_history.get(target, ())) if target else []
        if not own_hist:
            return unowned_hist
        if not unowned_hist:
            return own_hist
        merged: dict[int, dict[str, Any]] = {}
        for item in unowned_hist + own_hist:
            ts = int(item["ts"])
            if ts not in merged:
                merged[ts] = {
                    "ts": ts,
                    "rx_speed": float(item["rx_speed"]),
                    "tx_speed": float(item["tx_speed"]),
                    "online": int(item["online"]),
                }
            else:
                merged[ts]["rx_speed"] = round(merged[ts]["rx_speed"] + float(item["rx_speed"]), 1)
                merged[ts]["tx_speed"] = round(merged[ts]["tx_speed"] + float(item["tx_speed"]), 1)
                merged[ts]["online"] += int(item["online"])
        return [merged[k] for k in sorted(merged.keys())][-RING_MAX_POINTS:]

    def get_snapshot(
        self,
        include_ip: bool | None = None,
        owner_username: str | None = None,
        include_unowned: bool = False,
    ) -> dict[str, Any]:
        now = time.time()
        with self._lock:
            cfg = self.get_config()
            show_ip = cfg["show_ip"] if include_ip is None else include_ip
            target_names = [t["name"] for t in cfg["probe_targets"]]
            if owner_username is None:
                rows = self._conn.execute(
                    "SELECT * FROM servers ORDER BY sort_order ASC, name ASC, id ASC"
                ).fetchall()
            else:
                target = owner_username.strip().lower()
                if include_unowned:
                    rows = self._conn.execute(
                        """
                        SELECT * FROM servers
                        WHERE TRIM(COALESCE(owner_username, '')) = ''
                           OR LOWER(TRIM(COALESCE(owner_username, ''))) = ?
                        ORDER BY sort_order ASC, name ASC, id ASC
                        """,
                        (target,),
                    ).fetchall()
                else:
                    rows = self._conn.execute(
                        """
                        SELECT * FROM servers
                        WHERE LOWER(TRIM(COALESCE(owner_username, ''))) = ?
                        ORDER BY sort_order ASC, name ASC, id ASC
                        """,
                        (target,),
                    ).fetchall()
            servers = [self._build_server_dto(r, now, target_names, include_ip=show_ip) for r in rows]
            online_count = sum(1 for s in servers if s["online"])
            self._maybe_record_fleet_bucket(now)
            return {
                "server_time": now,
                "online_count": online_count,
                "total_count": len(servers),
                "fleet_history": self._get_scoped_fleet_history(owner_username, include_unowned),
                "servers": servers,
            }

    def get_server(
        self,
        server_id: str,
        include_ip: bool | None = None,
        owner_username: str | None = None,
        include_unowned: bool = False,
    ) -> dict[str, Any] | None:
        now = time.time()
        with self._lock:
            cfg = self.get_config()
            show_ip = cfg["show_ip"] if include_ip is None else include_ip
            target_names = [t["name"] for t in cfg["probe_targets"]]
            row = self._conn.execute("SELECT * FROM servers WHERE id = ?", (server_id,)).fetchone()
            if not row or not self._owner_matches(row["owner_username"], owner_username, include_unowned):
                return None
            return self._build_server_dto(row, now, target_names, include_ip=show_ip)

    def update_server_meta(self, server_id: str, payload: dict[str, Any]) -> dict[str, Any] | None:
        with self._lock:
            row = self._conn.execute("SELECT * FROM servers WHERE id = ?", (server_id,)).fetchone()
            if not row:
                return None
            name = str(payload.get("name", row["name"])).strip() or row["name"]
            group_name = str(payload.get("group_name", row["group_name"])).strip() or "Default"
            sort_order = int(payload.get("sort_order", row["sort_order"] or 0))
            expiry = str(payload.get("expiry", row["expiry"] or "")).strip()
            price = str(payload.get("price", row["price"] or "")).strip()
            provider = str(payload.get("provider", row["provider"] or "")).strip()
            custom_route = str(payload.get("custom_route", row["custom_route"] or "")).strip()
            country_code = str(payload.get("country_code", row["country_code"] or "")).strip().upper()
            city = str(payload.get("city", row["city"] or "")).strip()
            custom_name = 1 if payload.get("custom_name", True) else 0

            self._conn.execute(
                """
                UPDATE servers SET
                    name = ?, custom_name = ?, group_name = ?, sort_order = ?,
                    provider = ?, custom_route = ?, expiry = ?, price = ?, country_code = ?, city = ?
                WHERE id = ?
                """,
                (
                    name,
                    custom_name,
                    group_name,
                    sort_order,
                    provider,
                    custom_route,
                    expiry,
                    price,
                    country_code,
                    city,
                    server_id,
                ),
            )
            self._conn.commit()
        return self.get_server(server_id)

    def delete_server(self, server_id: str) -> bool:
        with self._lock:
            cur = self._conn.execute("DELETE FROM servers WHERE id = ?", (server_id,))
            self._conn.execute("DELETE FROM metrics_history WHERE server_id = ?", (server_id,))
            self._conn.execute("DELETE FROM latency_history WHERE server_id = ?", (server_id,))
            self._conn.commit()
            self._mem_metrics.pop(server_id, None)
            self._mem_latency.pop(server_id, None)
            self._last_persist_ts.pop(server_id, None)
            return cur.rowcount > 0

    def verify_node_token(self, token: str, node_id: str) -> tuple[bool, str, dict[str, Any] | None]:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM node_tokens WHERE token = ? AND revoked = 0",
                (token,),
            ).fetchone()
            if not row:
                return False, "invalid", None
            if row["node_id"] != node_id:
                return False, "forbidden", dict(row)
            return True, "ok", dict(row)

    def create_node_token(
        self,
        node_id: str,
        owner_user_id: int,
        owner_username: str,
        label: str = "",
        is_admin: bool = False,
    ) -> dict[str, Any]:
        node_id = node_id.strip()
        if not re.match(r"^[a-zA-Z0-9][a-zA-Z0-9_-]{1,31}$", node_id):
            raise ValueError("Node ID must be 2-32 chars (letters, digits, _ or -)")
        with self._lock:
            existing_srv = self._conn.execute(
                "SELECT owner_username FROM servers WHERE id = ?",
                (node_id,),
            ).fetchone()
            if existing_srv and not is_admin:
                srv_owner = existing_srv["owner_username"] or ""
                if srv_owner.strip().lower() != owner_username.strip().lower():
                    raise PermissionError("Node ID is already claimed")

            existing_tok = self._conn.execute(
                "SELECT * FROM node_tokens WHERE node_id = ?",
                (node_id,),
            ).fetchone()
            if existing_tok:
                if (
                    not is_admin
                    and str(existing_tok["owner_username"] or "").strip().lower()
                    != owner_username.strip().lower()
                ):
                    raise PermissionError("Node ID is already claimed")
            elif not is_admin:
                cnt = self._conn.execute(
                    "SELECT COUNT(*) FROM node_tokens WHERE owner_user_id = ? AND revoked = 0",
                    (owner_user_id,),
                ).fetchone()[0]
                if cnt >= 5:
                    raise PermissionError("Max 5 active node tokens per user")

            token = f"nt_{secrets.token_hex(20)}"
            now = time.time()
            self._conn.execute(
                """
                INSERT INTO node_tokens (token, node_id, owner_user_id, owner_username, label, created_at, revoked)
                VALUES (?, ?, ?, ?, ?, ?, 0)
                ON CONFLICT(node_id) DO UPDATE SET
                    token = excluded.token,
                    owner_user_id = excluded.owner_user_id,
                    owner_username = excluded.owner_username,
                    label = excluded.label,
                    created_at = excluded.created_at,
                    revoked = 0
                """,
                (token, node_id, owner_user_id, owner_username, label.strip()[:60], now),
            )
            self._conn.commit()
            row = self._conn.execute("SELECT * FROM node_tokens WHERE node_id = ?", (node_id,)).fetchone()
            return dict(row)

    def list_node_tokens(self, owner_user_id: int | None = None) -> list[dict[str, Any]]:
        with self._lock:
            if owner_user_id is None:
                rows = self._conn.execute(
                    "SELECT * FROM node_tokens WHERE revoked = 0 ORDER BY created_at DESC"
                ).fetchall()
            else:
                rows = self._conn.execute(
                    "SELECT * FROM node_tokens WHERE owner_user_id = ? AND revoked = 0 ORDER BY created_at DESC",
                    (owner_user_id,),
                ).fetchall()
            return [dict(r) for r in rows]

    def revoke_node_token(self, node_id: str, owner_user_id: int | None = None) -> bool:
        with self._lock:
            if owner_user_id is None:
                cur = self._conn.execute(
                    "DELETE FROM node_tokens WHERE node_id = ?",
                    (node_id.strip(),),
                )
            else:
                cur = self._conn.execute(
                    "DELETE FROM node_tokens WHERE node_id = ? AND owner_user_id = ?",
                    (node_id.strip(), owner_user_id),
                )
            self._conn.commit()
            return cur.rowcount > 0

    def get_history(
        self,
        server_id: str,
        hours: float,
        owner_username: str | None = None,
        include_unowned: bool = False,
    ) -> dict[str, Any] | None:
        hours = max(0.05, min(float(hours), 48.0))
        now = time.time()
        cutoff = now - hours * 3600.0

        with self._lock:
            srv = self._conn.execute(
                "SELECT first_seen, last_seen, owner_username FROM servers WHERE id = ?",
                (server_id,),
            ).fetchone()
            if not srv or not self._owner_matches(srv["owner_username"], owner_username, include_unowned):
                return None

            if hours <= 0.2:
                raw_metrics = [m for m in self._mem_metrics.get(server_id, []) if m["ts"] >= cutoff]
                if not raw_metrics:
                    rows = self._conn.execute(
                        "SELECT * FROM metrics_history WHERE server_id = ? AND ts >= ? ORDER BY ts ASC",
                        (server_id, cutoff),
                    ).fetchall()
                    raw_metrics = [dict(r) for r in rows]
            else:
                rows = self._conn.execute(
                    "SELECT * FROM metrics_history WHERE server_id = ? AND ts >= ? ORDER BY ts ASC",
                    (server_id, cutoff),
                ).fetchall()
                raw_metrics = [dict(r) for r in rows]

            resources = self._downsample_metrics(raw_metrics, max_points=180)

            lat_rows = self._conn.execute(
                "SELECT ts, target, rtt_ms, ok FROM latency_history WHERE server_id = ? AND ts >= ? ORDER BY ts ASC",
                (server_id, cutoff),
            ).fetchall()
            lat_by_target: dict[str, list[dict[str, Any]]] = defaultdict(list)
            for lr in lat_rows:
                lat_by_target[lr["target"]].append(
                    {"ts": lr["ts"], "rtt_ms": lr["rtt_ms"], "ok": bool(lr["ok"])}
                )
            for target, items in lat_by_target.items():
                if len(items) > 220:
                    step = len(items) / 220.0
                    lat_by_target[target] = [items[int(i * step)] for i in range(220)]

            # Uptime segments (48 blocks over active observation window)
            first_seen = float(srv["first_seen"] or now)
            win_start = max(cutoff, first_seen - 5.0)
            seg_count = 48
            span = max(now - win_start, 60.0)
            seg_len = span / seg_count
            segments: list[int] = []  # 1 = up, 0 = down
            ts_list = [m["ts"] for m in raw_metrics]
            for i in range(seg_count):
                s0 = win_start + i * seg_len
                s1 = s0 + seg_len
                has_point = any(s0 <= t <= s1 for t in ts_list)
                if not has_point and i == seg_count - 1 and (now - float(srv["last_seen"] or 0.0) <= ONLINE_TIMEOUT_SEC):
                    has_point = True
                segments.append(1 if has_point else 0)
            up_segs = sum(segments)
            uptime_pct = round(100.0 * up_segs / seg_count, 2) if seg_count else 100.0

            return {
                "resources": resources,
                "latency": dict(lat_by_target),
                "uptime_segments": segments,
                "uptime_pct": uptime_pct,
            }

    @staticmethod
    def _downsample_metrics(points: list[dict[str, Any]], max_points: int = 180) -> list[dict[str, Any]]:
        if len(points) <= max_points:
            return [
                {
                    "ts": p["ts"],
                    "cpu": round(float(p["cpu"]), 2),
                    "load1": round(float(p["load1"]), 2),
                    "mem_used": int(p["mem_used"]),
                    "mem_total": int(p["mem_total"]),
                    "swap_used": int(p["swap_used"]),
                    "swap_total": int(p["swap_total"]),
                    "disk_used": int(p["disk_used"]),
                    "disk_total": int(p["disk_total"]),
                    "net_rx_speed": round(float(p["net_rx_speed"]), 1),
                    "net_tx_speed": round(float(p["net_tx_speed"]), 1),
                    "disk_read_speed": round(float(p["disk_read_speed"]), 1),
                    "disk_write_speed": round(float(p["disk_write_speed"]), 1),
                    "tcp_conns": int(p["tcp_conns"]),
                    "udp_conns": int(p["udp_conns"]),
                    "processes": int(p["processes"]),
                }
                for p in points
            ]

        bucket_size = len(points) / float(max_points)
        out: list[dict[str, Any]] = []
        for idx in range(max_points):
            start = int(idx * bucket_size)
            end = int((idx + 1) * bucket_size)
            chunk = points[start:max(start + 1, end)]
            n = len(chunk)
            last = chunk[-1]
            out.append(
                {
                    "ts": last["ts"],
                    "cpu": round(sum(float(c["cpu"]) for c in chunk) / n, 2),
                    "load1": round(sum(float(c["load1"]) for c in chunk) / n, 2),
                    "mem_used": int(sum(int(c["mem_used"]) for c in chunk) / n),
                    "mem_total": int(last["mem_total"]),
                    "swap_used": int(sum(int(c["swap_used"]) for c in chunk) / n),
                    "swap_total": int(last["swap_total"]),
                    "disk_used": int(last["disk_used"]),
                    "disk_total": int(last["disk_total"]),
                    "net_rx_speed": round(sum(float(c["net_rx_speed"]) for c in chunk) / n, 1),
                    "net_tx_speed": round(sum(float(c["net_tx_speed"]) for c in chunk) / n, 1),
                    "disk_read_speed": round(sum(float(c["disk_read_speed"]) for c in chunk) / n, 1),
                    "disk_write_speed": round(sum(float(c["disk_write_speed"]) for c in chunk) / n, 1),
                    "tcp_conns": int(sum(int(c["tcp_conns"]) for c in chunk) / n),
                    "udp_conns": int(sum(int(c["udp_conns"]) for c in chunk) / n),
                    "processes": int(sum(int(c["processes"]) for c in chunk) / n),
                }
            )
        return out
