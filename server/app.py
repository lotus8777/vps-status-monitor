"""Pure Python 3 stdlib HTTP/SSE server for VPS Pulse."""

from __future__ import annotations

import hmac
import json
import mimetypes
import secrets
import signal
import sys
import threading
import time
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, quote, urlparse
import urllib.request

from server.config import Settings, load_settings, verify_password
from server.db import TelemetryDB


MAX_SSE_CLIENTS = 64
SESSION_TTL_SEC = 30 * 60.0


class SessionStore:
    """In-memory admin session token store."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._tokens: dict[str, float] = {}

    def issue(self) -> str:
        token = secrets.token_urlsafe(32)
        with self._lock:
            self._cleanup()
            self._tokens[token] = time.time() + SESSION_TTL_SEC
        return token

    def verify(self, token: str | None) -> bool:
        if not token:
            return False
        now = time.time()
        with self._lock:
            self._cleanup(now)
            exp = self._tokens.get(token)
            return exp is not None and exp > now

    def revoke(self, token: str | None) -> None:
        if not token:
            return
        with self._lock:
            self._tokens.pop(token, None)

    def _cleanup(self, now: float | None = None) -> None:
        now = now or time.time()
        expired = [k for k, v in self._tokens.items() if v <= now]
        for k in expired:
            self._tokens.pop(k, None)


class AppContext:
    def __init__(self, settings: Settings, db: TelemetryDB) -> None:
        self.settings = settings
        self.db = db
        self.sessions = SessionStore()
        self._sse_lock = threading.Lock()
        self._sse_clients = 0

    def acquire_sse(self) -> bool:
        with self._sse_lock:
            if self._sse_clients >= MAX_SSE_CLIENTS:
                return False
            self._sse_clients += 1
            return True

    def release_sse(self) -> None:
        with self._sse_lock:
            self._sse_clients = max(0, self._sse_clients - 1)


def make_handler(ctx: AppContext) -> type[BaseHTTPRequestHandler]:
    mimetypes.init()
    mimetypes.add_type("application/javascript", ".js")
    mimetypes.add_type("application/javascript", ".mjs")
    mimetypes.add_type("text/css", ".css")
    mimetypes.add_type("image/svg+xml", ".svg")

    class TelemetryHandler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, format: str, *args: Any) -> None:
            # Suppress noisy per-request logs; print errors only
            pass

        def _send_bytes(
            self,
            status: int,
            body: bytes,
            content_type: str,
            extra_headers: dict[str, str] | None = None,
        ) -> None:
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            if extra_headers:
                for k, v in extra_headers.items():
                    self.send_header(k, v)
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def _send_json(
            self,
            status: int,
            data: Any,
            extra_headers: dict[str, str] | None = None,
        ) -> None:
            raw = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            self._send_bytes(status, raw, "application/json; charset=utf-8", extra_headers)

        def _read_json(self, max_bytes: int = 1048576) -> dict[str, Any]:
            length_str = self.headers.get("Content-Length", "0")
            try:
                length = int(length_str)
            except ValueError:
                raise ValueError("Invalid Content-Length")
            if length <= 0 or length > max_bytes:
                raise ValueError("Invalid body length")
            raw = self.rfile.read(length)
            data = json.loads(raw.decode("utf-8"))
            if not isinstance(data, dict):
                raise ValueError("JSON body must be an object")
            return data

        def _bearer_token(self) -> str | None:
            auth = self.headers.get("Authorization", "")
            if auth.lower().startswith("bearer "):
                return auth[7:].strip()
            return None

        def _has_sso_cookie(self) -> bool:
            cookie = self.headers.get("Cookie", "")
            return "orbital_sso=" in cookie

        @staticmethod
        def _expired_sso_cookie_header() -> str:
            return "orbital_sso=; Path=/; Domain=.1x2y.uk; HttpOnly; Secure; SameSite=Lax; Max-Age=0"

        def _get_sso_user(self, touch: bool = True, force_recheck: bool = False) -> dict[str, Any] | None:
            if not force_recheck and getattr(self, "_sso_checked", False):
                return self._sso_user
            self._sso_checked = True
            self._sso_user = None
            verify_url = ctx.settings.auth_verify_url
            if not verify_url:
                return None
            cookie = self.headers.get("Cookie", "")
            if not cookie:
                return None
            target_url = verify_url
            if not touch:
                target_url += ("&" if "?" in verify_url else "?") + "touch=0"
            try:
                req = urllib.request.Request(
                    target_url,
                    headers={"Cookie": cookie, "User-Agent": "vps-pulse/1.0"},
                )
                with urllib.request.urlopen(req, timeout=1.5) as resp:
                    if resp.status == 200:
                        data = json.loads(resp.read().decode("utf-8"))
                        if data.get("authenticated") and isinstance(data.get("user"), dict):
                            self._sso_user = data["user"]
            except Exception:
                pass
            return self._sso_user

        def _sso_gate_enabled(self) -> bool:
            return bool(ctx.settings.auth_verify_url and ctx.settings.auth_public_url)

        def _is_authed_viewer(self, touch: bool = True) -> bool:
            if self._sso_gate_enabled():
                return bool(self._get_sso_user(touch=touch))
            return bool(self._get_sso_user(touch=touch)) or ctx.sessions.verify(self._bearer_token())

        def _sso_login_url(self) -> str:
            host = (self.headers.get("Host") or "pulse.1x2y.uk").split(",")[0].strip()
            req_path = self.path or "/"
            if not req_path.startswith("/"):
                req_path = "/" + req_path
            ret = f"https://{host}{req_path}"
            return f"{ctx.settings.auth_public_url}/#/login?return_to={quote(ret, safe='')}"

        def _send_redirect(self, location: str) -> None:
            self.send_response(HTTPStatus.FOUND)
            self.send_header("Location", location)
            self.send_header("Cache-Control", "no-store")
            if self._has_sso_cookie() and not getattr(self, "_sso_user", None):
                self.send_header("Set-Cookie", self._expired_sso_cookie_header())
            self.send_header("Content-Length", "0")
            self.end_headers()

        def _require_viewer_api(self, touch: bool = True) -> bool:
            if not self._sso_gate_enabled() or self._is_authed_viewer(touch=touch):
                return True
            hdrs = {"Set-Cookie": self._expired_sso_cookie_header()} if self._has_sso_cookie() else None
            self._send_json(
                HTTPStatus.UNAUTHORIZED,
                {"error": "Sign in required", "login_url": self._sso_login_url()},
                hdrs,
            )
            return False

        def _viewer_scope(self) -> tuple[str | None, bool]:
            sso_user = self._get_sso_user()
            if sso_user:
                uname = str(sso_user.get("username") or "").strip()
                is_admin = sso_user.get("role") == "admin"
                return (uname, is_admin)
            return (None, True)

        def _require_admin(self) -> bool:
            if self._sso_gate_enabled():
                sso_user = self._get_sso_user()
                if not sso_user:
                    self._send_json(
                        HTTPStatus.UNAUTHORIZED,
                        {"error": "Sign in required", "login_url": self._sso_login_url()},
                    )
                    return False
                if sso_user.get("role") != "admin":
                    self._send_json(HTTPStatus.FORBIDDEN, {"error": "Admin privileges required"})
                    return False
                return True
            token = self._bearer_token()
            if ctx.sessions.verify(token):
                return True
            sso_user = self._get_sso_user()
            if sso_user and sso_user.get("role") == "admin":
                return True
            self._send_json(HTTPStatus.UNAUTHORIZED, {"error": "Unauthorized"})
            return False

        def do_OPTIONS(self) -> None:
            self._send_bytes(
                HTTPStatus.NO_CONTENT,
                b"",
                "text/plain",
                {
                    "Access-Control-Allow-Origin": "*",
                    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
                    "Access-Control-Allow-Headers": "Authorization, Content-Type",
                },
            )

        def do_GET(self) -> None:
            parsed = urlparse(self.path)
            path = parsed.path
            qs = parse_qs(parsed.query)

            if path == "/api/config":
                if not self._require_viewer_api():
                    return
                self._send_json(HTTPStatus.OK, ctx.db.get_config())
                return

            if path == "/api/me":
                user = self._get_sso_user()
                hdrs = {"Set-Cookie": self._expired_sso_cookie_header()} if (not user and self._has_sso_cookie()) else None
                self._send_json(
                    HTTPStatus.OK,
                    {
                        "user": user,
                        "auth_url": ctx.settings.auth_public_url,
                    },
                    hdrs,
                )
                return

            if path == "/api/nodes/tokens":
                sso_user = self._get_sso_user()
                if sso_user:
                    owner_filter = None if sso_user.get("role") == "admin" else int(sso_user["id"])
                    self._send_json(HTTPStatus.OK, {"tokens": ctx.db.list_node_tokens(owner_filter)})
                    return
                if ctx.sessions.verify(self._bearer_token()):
                    self._send_json(HTTPStatus.OK, {"tokens": ctx.db.list_node_tokens(None)})
                    return
                self._send_json(HTTPStatus.UNAUTHORIZED, {"error": "Sign in required"})
                return

            if path == "/api/servers":
                if not self._require_viewer_api(touch=False):
                    return
                owner_u, inc_unowned = self._viewer_scope()
                self._send_json(
                    HTTPStatus.OK,
                    ctx.db.get_snapshot(owner_username=owner_u, include_unowned=inc_unowned),
                )
                return

            if path == "/api/server":
                if not self._require_viewer_api():
                    return
                sid = (qs.get("id") or [""])[0].strip()
                if not sid:
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Missing id"})
                    return
                owner_u, inc_unowned = self._viewer_scope()
                srv = ctx.db.get_server(sid, owner_username=owner_u, include_unowned=inc_unowned)
                if not srv:
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": "Server not found"})
                    return
                self._send_json(HTTPStatus.OK, srv)
                return

            if path == "/api/history":
                if not self._require_viewer_api():
                    return
                sid = (qs.get("id") or [""])[0].strip()
                if not sid:
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Missing id"})
                    return
                try:
                    hours = float((qs.get("hours") or ["1"])[0])
                except ValueError:
                    hours = 1.0
                owner_u, inc_unowned = self._viewer_scope()
                hist = ctx.db.get_history(
                    sid, hours, owner_username=owner_u, include_unowned=inc_unowned
                )
                if hist is None:
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": "Server not found"})
                    return
                self._send_json(HTTPStatus.OK, hist)
                return

            if path == "/api/stream":
                if not self._require_viewer_api():
                    return
                owner_u, inc_unowned = self._viewer_scope()
                self._handle_sse(owner_username=owner_u, include_unowned=inc_unowned)
                return

            if path == "/api/admin/info":
                if not self._require_admin():
                    return
                cfg = ctx.db.get_config()
                owner_u, inc_unowned = self._viewer_scope()
                snap = ctx.db.get_snapshot(
                    include_ip=True, owner_username=owner_u, include_unowned=inc_unowned
                )
                server_ips = {
                    s["id"]: {
                        "ipv4": s["geo"].get("public_ipv4", ""),
                        "ipv6": s["geo"].get("public_ipv6", ""),
                    }
                    for s in snap["servers"]
                }
                self._send_json(
                    HTTPStatus.OK,
                    {
                        "agent_token": ctx.settings.agent_token,
                        "server_ips": server_ips,
                        "node_tokens": ctx.db.list_node_tokens(None),
                        **cfg,
                    },
                )
                return

            if path == "/install-agent.sh":
                self._serve_file(ctx.settings.agent_dir / "install.sh", "text/x-shellscript; charset=utf-8")
                return

            if path == "/agent/agent.py":
                self._serve_file(ctx.settings.agent_dir / "agent.py", "text/x-python; charset=utf-8")
                return

            if self._sso_gate_enabled() and not self._is_authed_viewer():
                self._send_redirect(self._sso_login_url())
                return

            self._serve_static(path)

        def do_HEAD(self) -> None:
            self.do_GET()

        def do_POST(self) -> None:
            parsed = urlparse(self.path)
            path = parsed.path

            if path == "/api/report":
                token = self._bearer_token()
                if not token:
                    self._send_json(HTTPStatus.UNAUTHORIZED, {"error": "Missing agent token"})
                    return
                try:
                    payload = self._read_json(max_bytes=512 * 1024)
                except ValueError as exc:
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                    return

                owner_username = ""
                if not hmac.compare_digest(token, ctx.settings.agent_token):
                    node_id = str(payload.get("id") or payload.get("hostname") or "").strip()
                    ok, reason, tok_row = ctx.db.verify_node_token(token, node_id)
                    if not ok:
                        status = HTTPStatus.FORBIDDEN if reason == "forbidden" else HTTPStatus.UNAUTHORIZED
                        msg = "Token is bound to another node_id" if reason == "forbidden" else "Invalid agent token"
                        self._send_json(status, {"error": msg})
                        return
                    owner_username = str((tok_row or {}).get("owner_username") or "")

                try:
                    res = ctx.db.ingest_report(payload, owner_username=owner_username)
                except ValueError as exc:
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                    return
                self._send_json(HTTPStatus.OK, res)
                return

            if path == "/api/nodes/tokens":
                sso_user = self._get_sso_user()
                legacy_admin = ctx.sessions.verify(self._bearer_token())
                if not sso_user and not legacy_admin:
                    self._send_json(HTTPStatus.UNAUTHORIZED, {"error": "Sign in required"})
                    return
                try:
                    payload = self._read_json(max_bytes=8192)
                    uid = int(sso_user["id"]) if sso_user else 0
                    uname = str(sso_user["username"]) if sso_user else "admin"
                    is_adm = legacy_admin or (sso_user is not None and sso_user.get("role") == "admin")
                    tok = ctx.db.create_node_token(
                        node_id=str(payload.get("node_id") or ""),
                        owner_user_id=uid,
                        owner_username=uname,
                        label=str(payload.get("label") or ""),
                        is_admin=is_adm,
                    )
                except PermissionError as exc:
                    self._send_json(HTTPStatus.FORBIDDEN, {"error": str(exc)})
                    return
                except ValueError as exc:
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                    return
                self._send_json(HTTPStatus.OK, tok)
                return

            if path == "/api/admin/login":
                if self._sso_gate_enabled():
                    self._send_json(
                        HTTPStatus.FORBIDDEN,
                        {"error": "Local admin password login is disabled; sign in with an SSO admin account"},
                    )
                    return
                try:
                    payload = self._read_json(max_bytes=8192)
                except ValueError as exc:
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                    return
                pw = str(payload.get("password") or "")
                if not verify_password(pw, ctx.settings.admin_password_hash):
                    self._send_json(HTTPStatus.UNAUTHORIZED, {"error": "Invalid password"})
                    return
                token = ctx.sessions.issue()
                self._send_json(HTTPStatus.OK, {"token": token})
                return

            if path == "/api/admin/logout":
                ctx.sessions.revoke(self._bearer_token())
                self._send_json(HTTPStatus.OK, {"ok": True})
                return

            if path == "/api/logout":
                ctx.sessions.revoke(self._bearer_token())
                if self._has_sso_cookie() and ctx.settings.auth_verify_url:
                    logout_url = ctx.settings.auth_verify_url.replace("/api/internal/verify", "/api/logout")
                    if logout_url != ctx.settings.auth_verify_url:
                        try:
                            req = urllib.request.Request(
                                logout_url,
                                data=b"",
                                method="POST",
                                headers={
                                    "Cookie": self.headers.get("Cookie", ""),
                                    "User-Agent": "vps-pulse/1.0",
                                },
                            )
                            urllib.request.urlopen(req, timeout=1.5).close()
                        except Exception:
                            pass
                hdrs = {"Set-Cookie": self._expired_sso_cookie_header()} if self._has_sso_cookie() else None
                self._send_json(HTTPStatus.OK, {"ok": True}, hdrs)
                return

            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})

        def do_PUT(self) -> None:
            parsed = urlparse(self.path)
            path = parsed.path
            if path == "/api/admin/server":
                if not self._require_admin():
                    return
                try:
                    payload = self._read_json(max_bytes=65536)
                except ValueError as exc:
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                    return
                sid = str(payload.get("id") or "").strip()
                if not sid:
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Missing id"})
                    return
                updated = ctx.db.update_server_meta(sid, payload)
                if not updated:
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": "Server not found"})
                    return
                self._send_json(HTTPStatus.OK, updated)
                return

            if path == "/api/admin/config":
                if not self._require_admin():
                    return
                try:
                    payload = self._read_json(max_bytes=65536)
                except ValueError as exc:
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                    return
                cfg = ctx.db.update_config(payload)
                self._send_json(HTTPStatus.OK, cfg)
                return

            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})

        def do_DELETE(self) -> None:
            parsed = urlparse(self.path)
            qs = parse_qs(parsed.query)
            if parsed.path == "/api/nodes/tokens":
                sso_user = self._get_sso_user()
                legacy_admin = ctx.sessions.verify(self._bearer_token())
                if not sso_user and not legacy_admin:
                    self._send_json(HTTPStatus.UNAUTHORIZED, {"error": "Sign in required"})
                    return
                nid = (qs.get("node_id") or [""])[0].strip()
                owner_filter = None if (legacy_admin or (sso_user and sso_user.get("role") == "admin")) else int(sso_user["id"])
                ok = ctx.db.revoke_node_token(nid, owner_filter)
                self._send_json(HTTPStatus.OK if ok else HTTPStatus.NOT_FOUND, {"ok": ok})
                return

            if parsed.path == "/api/admin/server":
                if not self._require_admin():
                    return
                sid = (qs.get("id") or [""])[0].strip()
                if not sid:
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Missing id"})
                    return
                deleted = ctx.db.delete_server(sid)
                if not deleted:
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": "Server not found"})
                    return
                self._send_json(HTTPStatus.OK, {"ok": True})
                return

            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})

        def _handle_sse(
            self,
            owner_username: str | None = None,
            include_unowned: bool = False,
        ) -> None:
            if not ctx.acquire_sse():
                self._send_json(HTTPStatus.SERVICE_UNAVAILABLE, {"error": "Too many SSE subscribers"})
                return
            try:
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "text/event-stream; charset=utf-8")
                self.send_header("Cache-Control", "no-cache")
                self.send_header("X-Accel-Buffering", "no")
                self.send_header("Connection", "close")
                self.end_headers()

                last_ping = time.monotonic()
                last_auth_check = last_ping
                while True:
                    now_mono = time.monotonic()
                    if self._sso_gate_enabled() and (now_mono - last_auth_check >= 30.0):
                        last_auth_check = now_mono
                        if not self._get_sso_user(touch=False, force_recheck=True):
                            exp_payload = json.dumps(
                                {"login_url": self._sso_login_url()},
                                ensure_ascii=False,
                                separators=(",", ":"),
                            )
                            self.wfile.write(f"event: expired\ndata: {exp_payload}\n\n".encode("utf-8"))
                            self.wfile.flush()
                            break
                    snap = ctx.db.get_snapshot(
                        owner_username=owner_username,
                        include_unowned=include_unowned,
                    )
                    payload = json.dumps(snap, ensure_ascii=False, separators=(",", ":"))
                    msg = f"event: snapshot\ndata: {payload}\n\n".encode("utf-8")
                    self.wfile.write(msg)
                    if now_mono - last_ping >= 15.0:
                        self.wfile.write(b": ping\n\n")
                        last_ping = now_mono
                    self.wfile.flush()
                    time.sleep(2.0)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
                pass
            finally:
                ctx.release_sse()

        def _serve_file(self, file_path: Path, content_type: str | None = None) -> None:
            if not file_path.is_file():
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "File not found"})
                return
            data = file_path.read_bytes()
            ctype = content_type or (mimetypes.guess_type(str(file_path))[0] or "application/octet-stream")
            headers = {}
            if "/assets/" in file_path.as_posix():
                headers["Cache-Control"] = "public, max-age=31536000, immutable"
            else:
                headers["Cache-Control"] = "no-cache"
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            for k, v in headers.items():
                self.send_header(k, v)
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(data)

        def _serve_static(self, req_path: str) -> None:
            static_root = ctx.settings.static_dir
            if not static_root.is_dir():
                self._send_bytes(
                    HTTPStatus.OK,
                    b"<h1>VPS Pulse Backend Running</h1><p>Frontend dist not built yet.</p>",
                    "text/html; charset=utf-8",
                )
                return

            rel = req_path.lstrip("/")
            if not rel:
                rel = "index.html"
            candidate = (static_root / rel).resolve()
            if static_root not in candidate.parents and candidate != static_root:
                self._send_json(HTTPStatus.FORBIDDEN, {"error": "Forbidden"})
                return

            if candidate.is_file():
                self._serve_file(candidate)
                return

            # SPA fallback for non-API routes
            index_file = static_root / "index.html"
            if index_file.is_file() and not rel.startswith("api/"):
                self._serve_file(index_file, "text/html; charset=utf-8")
                return
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})

    return TelemetryHandler


class PulseHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def main() -> None:
    settings = load_settings()
    db = TelemetryDB(
        data_dir=settings.data_dir,
        site_title=settings.site_title,
        site_subtitle=settings.site_subtitle,
        probe_targets=settings.default_probe_targets,
    )
    ctx = AppContext(settings, db)
    server = PulseHTTPServer((settings.host, settings.port), make_handler(ctx))

    print(
        f"[vps-pulse] listening on http://{settings.host}:{settings.port} "
        f"(data={settings.data_dir}, static={settings.static_dir})",
        flush=True,
    )
    if settings.generated_token_notice:
        print(f"[vps-pulse] generated runtime AGENT_TOKEN={settings.agent_token}", flush=True)
    if settings.generated_password_notice:
        print("[vps-pulse] ADMIN_PASSWORD not set in env; generated temporary runtime password.", flush=True)

    def _shutdown(signum: int, _frame: Any) -> None:
        print(f"[vps-pulse] shutting down (signal {signum})...", flush=True)
        threading.Thread(target=server.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, _shutdown)
    signal.signal(signal.SIGINT, _shutdown)

    try:
        server.serve_forever()
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
