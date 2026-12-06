#!/usr/bin/env python3
"""Zero-dependency Linux telemetry agent for VPS Pulse."""

from __future__ import annotations

import argparse
import json
import os
import platform
import re
import shutil
import socket
import ssl
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from typing import Any


AGENT_VERSION = "1.1.0"
DEFAULT_TARGETS = "CT=gd.189.cn:443,CU=www.10010.com:443,CM=www.10086.cn:443,CF=1.1.1.1:443"
ROUTE_TARGETS = (
    ("CT", "202.96.128.86"),
    ("CU", "210.21.196.6"),
    ("CM", "211.136.112.50"),
)
TRANSIT_ASN_MAP = {
    "AS2914": "NTT",
    "AS3356": "Lumen",
    "AS174": "Cogent",
    "AS1299": "Arelion",
    "AS3257": "GTT",
    "AS6939": "HE",
    "AS3491": "PCCW",
    "AS6453": "Tata",
    "AS35916": "Multacom",
    "AS36352": "ColoCrossing",
    "AS13335": "Cloudflare",
    "AS20473": "Vultr",
    "AS25820": "IT7",
}
WHOLE_DISK_RE = re.compile(r"^(sd[a-z]+|vd[a-z]+|xvd[a-z]+|hd[a-z]+|nvme\d+n\d+)$")
VIRTUAL_IFACE_PREFIXES = (
    "lo",
    "docker",
    "veth",
    "br-",
    "virbr",
    "tun",
    "tap",
    "wg",
    "tailscale",
    "zt",
    "cni",
    "flannel",
)


def parse_targets(raw: str) -> list[dict[str, Any]]:
    targets: list[dict[str, Any]] = []
    for item in (raw or "").split(","):
        item = item.strip()
        if not item or "=" not in item:
            continue
        name, ep = item.split("=", 1)
        name = name.strip()
        ep = ep.strip()
        if not name or ":" not in ep:
            continue
        host, port_s = ep.rsplit(":", 1)
        try:
            port = int(port_s)
        except ValueError:
            continue
        targets.append({"name": name, "host": host.strip(), "port": port})
    return targets


def read_text(path: str) -> str:
    try:
        with open(path, "r", encoding="utf-8", errors="ignore") as f:
            return f.read()
    except OSError:
        return ""


def get_system_info() -> dict[str, Any]:
    os_name = platform.system()
    os_id = "linux"
    os_release = read_text("/etc/os-release")
    for line in os_release.splitlines():
        if line.startswith("PRETTY_NAME="):
            os_name = line.split("=", 1)[1].strip().strip('"')
        elif line.startswith("ID="):
            os_id = line.split("=", 1)[1].strip().strip('"').lower()

    cpu_model = ""
    cpuinfo = read_text("/proc/cpuinfo")
    for line in cpuinfo.splitlines():
        if line.lower().startswith("model name"):
            cpu_model = line.split(":", 1)[1].strip()
            break
    if not cpu_model:
        for line in cpuinfo.splitlines():
            if line.lower().startswith("hardware"):
                cpu_model = line.split(":", 1)[1].strip()
                break
    cpu_cores = os.cpu_count() or 1

    mem_total = 0
    swap_total = 0
    for line in read_text("/proc/meminfo").splitlines():
        if line.startswith("MemTotal:"):
            mem_total = int(line.split()[1]) * 1024
        elif line.startswith("SwapTotal:"):
            swap_total = int(line.split()[1]) * 1024

    disk_total = 0
    try:
        st = os.statvfs("/")
        disk_total = st.f_frsize * st.f_blocks
    except OSError:
        pass

    return {
        "os_name": os_name,
        "os_id": os_id,
        "kernel": platform.release(),
        "arch": platform.machine(),
        "cpu_model": cpu_model or platform.processor() or platform.machine(),
        "cpu_cores": cpu_cores,
        "mem_total": mem_total,
        "swap_total": swap_total,
        "disk_total": disk_total,
        "agent_version": AGENT_VERSION,
    }


def read_cpu_times() -> tuple[int, int]:
    first_line = read_text("/proc/stat").splitlines()[0]
    parts = [int(x) for x in first_line.split()[1:]]
    idle = parts[3] + (parts[4] if len(parts) > 4 else 0)
    total = sum(parts)
    return idle, total


def read_net_bytes() -> tuple[int, int]:
    rx_total = 0
    tx_total = 0
    for line in read_text("/proc/net/dev").splitlines()[2:]:
        if ":" not in line:
            continue
        iface, data = line.split(":", 1)
        iface = iface.strip()
        if any(iface.startswith(p) for p in VIRTUAL_IFACE_PREFIXES):
            continue
        cols = data.split()
        if len(cols) >= 9:
            rx_total += int(cols[0])
            tx_total += int(cols[8])
    return rx_total, tx_total


def read_disk_io_bytes() -> tuple[int, int]:
    read_bytes = 0
    write_bytes = 0
    for line in read_text("/proc/diskstats").splitlines():
        cols = line.split()
        if len(cols) < 10:
            continue
        dev = cols[2]
        if WHOLE_DISK_RE.match(dev):
            read_bytes += int(cols[5]) * 512
            write_bytes += int(cols[9]) * 512
    return read_bytes, write_bytes


def count_socket_lines(path: str) -> int:
    txt = read_text(path)
    if not txt:
        return 0
    return max(0, len(txt.splitlines()) - 1)


def count_processes() -> int:
    try:
        return sum(1 for name in os.listdir("/proc") if name.isdigit())
    except OSError:
        return 0


class GeoDetector:
    """Detects public IP and geolocation periodically without external deps."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._geo: dict[str, Any] = {}
        self._stop = threading.Event()

    def start(self) -> None:
        self._refresh()
        t = threading.Thread(target=self._loop, daemon=True)
        t.start()

    def stop(self) -> None:
        self._stop.set()

    def get(self) -> dict[str, Any]:
        with self._lock:
            return dict(self._geo)

    def _loop(self) -> None:
        while not self._stop.wait(6 * 3600):
            self._refresh()

    def _fetch_json(self, url: str, timeout: float = 5.0) -> dict[str, Any] | None:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": f"vps-pulse-agent/{AGENT_VERSION}"})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception:
            return None

    def _detect_ipv6(self) -> str:
        # Quick IPv6 socket reachability + address lookup
        try:
            s = socket.socket(socket.AF_INET6, socket.SOCK_DGRAM)
            s.settimeout(2.0)
            s.connect(("2606:4700:4700::1111", 443))
            addr = s.getsockname()[0]
            s.close()
            if addr and not addr.startswith(("fe80:", "::1")):
                return addr
        except OSError:
            pass
        data = self._fetch_json("https://api6.ipify.org?format=json", timeout=3.0)
        if isinstance(data, dict) and data.get("ip"):
            return str(data["ip"])
        return ""

    def _refresh(self) -> None:
        geo: dict[str, Any] = {}
        data = self._fetch_json(
            "http://ip-api.com/json/?fields=status,country,countryCode,regionName,city,isp,org,as,asname,query,lat,lon",
            timeout=5.0,
        )
        if isinstance(data, dict) and data.get("status") == "success":
            raw_as = str(data.get("as") or "").strip()
            asn = raw_as.split()[0] if raw_as else ""
            geo = {
                "country": data.get("country", ""),
                "country_code": str(data.get("countryCode", "")).upper(),
                "region": data.get("regionName", ""),
                "city": data.get("city", ""),
                "isp": data.get("isp", ""),
                "asn": asn,
                "as_name": data.get("asname", "") or raw_as,
                "lat": data.get("lat", 0.0),
                "lon": data.get("lon", 0.0),
                "public_ipv4": data.get("query", ""),
            }
        else:
            fallback = self._fetch_json("https://ipwho.is/", timeout=5.0)
            if isinstance(fallback, dict) and fallback.get("success"):
                conn = fallback.get("connection") or {}
                raw_asn = conn.get("asn")
                geo = {
                    "country": fallback.get("country", ""),
                    "country_code": str(fallback.get("country_code", "")).upper(),
                    "region": fallback.get("region", ""),
                    "city": fallback.get("city", ""),
                    "isp": conn.get("isp", "") or conn.get("org", ""),
                    "asn": f"AS{raw_asn}" if raw_asn else "",
                    "as_name": conn.get("org", "") or conn.get("isp", ""),
                    "lat": fallback.get("latitude", 0.0),
                    "lon": fallback.get("longitude", 0.0),
                    "public_ipv4": fallback.get("ip", ""),
                }

        ipv6 = self._detect_ipv6()
        if ipv6:
            geo["public_ipv6"] = ipv6

        if geo:
            with self._lock:
                self._geo = geo


class RouteDetector:
    """Detects China three-carrier return routes & upstream transit via mtr."""

    def __init__(self, geo_detector: GeoDetector) -> None:
        self._geo_detector = geo_detector
        self._lock = threading.Lock()
        self._route: dict[str, Any] = {}
        self._stop = threading.Event()

    def start(self) -> None:
        t = threading.Thread(target=self._loop, daemon=True)
        t.start()

    def stop(self) -> None:
        self._stop.set()

    def get(self) -> dict[str, Any]:
        with self._lock:
            return dict(self._route)

    def _loop(self) -> None:
        self._refresh()
        while not self._stop.wait(6 * 3600):
            self._refresh()

    @staticmethod
    def _run_mtr(host: str) -> list[tuple[str, str]]:
        if not shutil.which("mtr"):
            return []
        try:
            proc = subprocess.run(
                ["mtr", "-n", "-z", "-c", "1", "-r", "-m", "18", host],
                capture_output=True,
                text=True,
                timeout=18,
                check=False,
            )
            hops: list[tuple[str, str]] = []
            for line in proc.stdout.splitlines():
                m = re.search(r"(AS\d+|AS\?\?\?)\s+(\d+\.\d+\.\d+\.\d+|\?\?\?)", line)
                if m:
                    hops.append((m.group(1), m.group(2)))
            return hops
        except Exception:
            return []

    @staticmethod
    def _classify(carrier: str, hops: list[tuple[str, str]], transits: list[str]) -> str:
        asns = {asn for asn, _ in hops if asn.startswith("AS")}
        ips = [ip for _, ip in hops if ip != "???"]
        has_59_43 = any(ip.startswith("59.43.") for ip in ips) or "AS4809" in asns
        has_202_97 = any(ip.startswith("202.97.") for ip in ips) or "AS4134" in asns
        has_9929 = "AS9929" in asns or any(ip.startswith(("218.105.", "210.51.")) for ip in ips)
        has_cmin2 = "AS58807" in asns
        has_4837 = "AS4837" in asns or "AS17623" in asns or "AS17621" in asns or any(ip.startswith("219.158.") for ip in ips)
        has_cmi = "AS58453" in asns or "AS9808" in asns or any(ip.startswith(("223.120.", "221.183.")) for ip in ips)

        if carrier == "CT":
            if has_59_43 and not has_202_97:
                return "CN2 GIA"
            if has_59_43 and has_202_97:
                return "CN2 GT"
            if has_202_97 or has_4837:
                return "电信 163" if has_202_97 else "联通 4837"
        elif carrier == "CU":
            if has_9929:
                return "联通 9929"
            if has_4837:
                return "联通 4837"
            if has_59_43:
                return "CN2 GIA"
        elif carrier == "CM":
            if has_cmin2:
                return "移动 CMIN2"
            if has_cmi:
                return "移动 CMI"
            if has_59_43:
                return "CN2 GIA"

        if has_59_43:
            return "CN2 GIA"
        if has_9929:
            return "联通 9929"
        if has_cmin2:
            return "移动 CMIN2"
        if has_4837:
            return "联通 4837"
        if has_cmi:
            return "移动 CMI"
        if has_202_97:
            return "电信 163"
        return transits[0] if transits else "普通回程"

    def _refresh(self) -> None:
        with ThreadPoolExecutor(max_workers=3) as pool:
            futures = {name: pool.submit(self._run_mtr, ip) for name, ip in ROUTE_TARGETS}
            hop_map = {name: fut.result() for name, fut in futures.items()}

        transits: list[str] = []
        for hops in hop_map.values():
            for asn, _ in hops:
                label = TRANSIT_ASN_MAP.get(asn)
                if label and label not in transits:
                    transits.append(label)

        ct_line = self._classify("CT", hop_map["CT"], transits)
        cu_line = self._classify("CU", hop_map["CU"], transits)
        cm_line = self._classify("CM", hop_map["CM"], transits)
        geo = self._geo_detector.get()

        route_info = {
            "ct": ct_line,
            "cu": cu_line,
            "cm": cm_line,
            "transit": " / ".join(transits[:2]) if transits else str(geo.get("as_name") or geo.get("isp") or ""),
            "asn": str(geo.get("asn") or ""),
            "summary": f"{ct_line} · {cu_line} · {cm_line}",
            "updated_at": round(time.time(), 1),
        }
        with self._lock:
            self._route = route_info


class LatencyProber:
    """Runs periodic parallel TCP connect RTT probes."""

    def __init__(self, initial_targets: list[dict[str, Any]], interval: float) -> None:
        self._lock = threading.Lock()
        self._targets = list(initial_targets)
        self._interval = max(5.0, interval)
        self._latest_batch: list[dict[str, Any]] = []
        self._latest_ts: float = 0.0
        self._stop = threading.Event()

    def start(self) -> None:
        t = threading.Thread(target=self._loop, daemon=True)
        t.start()

    def stop(self) -> None:
        self._stop.set()

    def update_targets(self, targets: list[dict[str, Any]]) -> None:
        if not targets:
            return
        with self._lock:
            self._targets = list(targets)

    def get_latest(self) -> tuple[float, list[dict[str, Any]]]:
        with self._lock:
            return self._latest_ts, list(self._latest_batch)

    @staticmethod
    def _probe_one(target: dict[str, Any]) -> dict[str, Any]:
        host = target["host"]
        port = int(target["port"])
        t0 = time.perf_counter()
        try:
            with socket.create_connection((host, port), timeout=2.5):
                rtt_ms = (time.perf_counter() - t0) * 1000.0
            return {"target": target["name"], "rtt_ms": round(rtt_ms, 2), "ok": True}
        except OSError:
            return {"target": target["name"], "rtt_ms": 0.0, "ok": False}

    def _run_once(self) -> None:
        with self._lock:
            targets = list(self._targets)
        if not targets:
            return
        with ThreadPoolExecutor(max_workers=min(8, len(targets))) as pool:
            results = list(pool.map(self._probe_one, targets))
        now = time.time()
        with self._lock:
            self._latest_batch = results
            self._latest_ts = now

    def _loop(self) -> None:
        self._run_once()
        while not self._stop.wait(self._interval):
            self._run_once()


class MetricsCollector:
    """Collects host CPU, memory, swap, disk, network, and socket counters."""

    def __init__(self) -> None:
        self._prev_cpu = read_cpu_times()
        self._prev_net = read_net_bytes()
        self._prev_disk = read_disk_io_bytes()
        self._prev_ts = time.monotonic()

    def collect(self) -> dict[str, Any]:
        now = time.monotonic()
        dt = max(now - self._prev_ts, 0.2)

        idle, total = read_cpu_times()
        d_total = max(total - self._prev_cpu[1], 1)
        d_idle = max(idle - self._prev_cpu[0], 0)
        cpu_pct = max(0.0, min(100.0, 100.0 * (1.0 - d_idle / float(d_total))))
        self._prev_cpu = (idle, total)

        rx_total, tx_total = read_net_bytes()
        rx_speed = max(0.0, (rx_total - self._prev_net[0]) / dt)
        tx_speed = max(0.0, (tx_total - self._prev_net[1]) / dt)
        self._prev_net = (rx_total, tx_total)

        d_read, d_write = read_disk_io_bytes()
        disk_read_speed = max(0.0, (d_read - self._prev_disk[0]) / dt)
        disk_write_speed = max(0.0, (d_write - self._prev_disk[1]) / dt)
        self._prev_disk = (d_read, d_write)
        self._prev_ts = now

        load1 = load5 = load15 = 0.0
        load_parts = read_text("/proc/loadavg").split()
        if len(load_parts) >= 3:
            load1, load5, load15 = float(load_parts[0]), float(load_parts[1]), float(load_parts[2])

        mem_total = mem_avail = swap_total = swap_free = 0
        for line in read_text("/proc/meminfo").splitlines():
            if line.startswith("MemTotal:"):
                mem_total = int(line.split()[1]) * 1024
            elif line.startswith("MemAvailable:"):
                mem_avail = int(line.split()[1]) * 1024
            elif line.startswith("SwapTotal:"):
                swap_total = int(line.split()[1]) * 1024
            elif line.startswith("SwapFree:"):
                swap_free = int(line.split()[1]) * 1024
        mem_used = max(0, mem_total - mem_avail)
        swap_used = max(0, swap_total - swap_free)

        disk_total = disk_used = 0
        try:
            st = os.statvfs("/")
            disk_total = st.f_frsize * st.f_blocks
            disk_used = max(0, (st.f_blocks - st.f_bfree) * st.f_frsize)
        except OSError:
            pass

        uptime = 0.0
        up_parts = read_text("/proc/uptime").split()
        if up_parts:
            uptime = float(up_parts[0])

        tcp_conns = count_socket_lines("/proc/net/tcp") + count_socket_lines("/proc/net/tcp6")
        udp_conns = count_socket_lines("/proc/net/udp") + count_socket_lines("/proc/net/udp6")

        return {
            "cpu": round(cpu_pct, 2),
            "load1": round(load1, 2),
            "load5": round(load5, 2),
            "load15": round(load15, 2),
            "mem_used": mem_used,
            "mem_total": mem_total,
            "swap_used": swap_used,
            "swap_total": swap_total,
            "disk_used": disk_used,
            "disk_total": disk_total,
            "net_rx_speed": round(rx_speed, 1),
            "net_tx_speed": round(tx_speed, 1),
            "net_rx_total": rx_total,
            "net_tx_total": tx_total,
            "disk_read_speed": round(disk_read_speed, 1),
            "disk_write_speed": round(disk_write_speed, 1),
            "tcp_conns": tcp_conns,
            "udp_conns": udp_conns,
            "processes": count_processes(),
            "uptime": round(uptime, 1),
        }


def post_report(url: str, token: str, payload: dict[str, Any]) -> dict[str, Any] | None:
    body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {token}",
            "User-Agent": f"vps-pulse-agent/{AGENT_VERSION}",
        },
    )
    ctx = ssl.create_default_context()
    with urllib.request.urlopen(req, timeout=5.0, context=ctx) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw) if raw else None


def main() -> None:
    parser = argparse.ArgumentParser(description="VPS Pulse lightweight telemetry agent")
    parser.add_argument("--server", default=os.environ.get("PULSE_SERVER", ""), help="Dashboard base URL")
    parser.add_argument("--token", default=os.environ.get("PULSE_TOKEN", ""), help="Agent bearer token")
    parser.add_argument("--id", default=os.environ.get("PULSE_ID", ""), help="Unique node ID")
    parser.add_argument("--alias", default=os.environ.get("PULSE_ALIAS", ""), help="Optional host alias")
    parser.add_argument("--interval", type=float, default=float(os.environ.get("PULSE_INTERVAL", "2")))
    parser.add_argument("--probe-interval", type=float, default=float(os.environ.get("PULSE_PROBE_INTERVAL", "10")))
    parser.add_argument("--targets", default=os.environ.get("PULSE_TARGETS", DEFAULT_TARGETS))
    args = parser.parse_args()

    if not args.server or not args.token:
        print("Error: --server and --token are required.", file=sys.stderr)
        sys.exit(2)

    base_url = args.server.rstrip("/")
    report_url = f"{base_url}/api/report"
    hostname = socket.gethostname()
    node_id = (args.id or hostname).strip()
    alias = args.alias.strip() or node_id
    interval = max(1.0, args.interval)

    sys_info = get_system_info()
    geo_detector = GeoDetector()
    geo_detector.start()

    route_detector = RouteDetector(geo_detector)
    route_detector.start()

    prober = LatencyProber(parse_targets(args.targets), args.probe_interval)
    prober.start()

    collector = MetricsCollector()
    time.sleep(0.5)

    backoff = 0.0
    print(f"[vps-pulse-agent] reporting as '{node_id}' -> {report_url} every {interval}s", flush=True)

    while True:
        try:
            lat_ts, lat_batch = prober.get_latest()
            payload = {
                "id": node_id,
                "hostname": hostname,
                "alias": alias,
                "geo": geo_detector.get(),
                "route": route_detector.get(),
                "system": sys_info,
                "metrics": collector.collect(),
                "latency_ts": lat_ts,
                "latency": lat_batch,
            }
            resp = post_report(report_url, args.token, payload)
            if isinstance(resp, dict) and isinstance(resp.get("probe_targets"), list):
                prober.update_targets(resp["probe_targets"])
            backoff = 0.0
        except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
            backoff = min(30.0, max(2.0, backoff * 1.5 if backoff else 2.0))
            print(f"[vps-pulse-agent] report error: {exc} (retry in {backoff:.1f}s)", file=sys.stderr, flush=True)
            time.sleep(backoff)
            continue

        time.sleep(interval)


if __name__ == "__main__":
    main()
