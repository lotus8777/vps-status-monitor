"""Configuration loader and password utilities for VPS Pulse."""

from __future__ import annotations

import hashlib
import hmac
import os
import secrets
from dataclasses import dataclass
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parent.parent


def _load_dotenv(dotenv_path: Path) -> None:
    if not dotenv_path.is_file():
        return
    try:
        for raw_line in dotenv_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip()
            if len(val) >= 2 and (
                (val.startswith('"') and val.endswith('"'))
                or (val.startswith("'") and val.endswith("'"))
            ):
                val = val[1:-1]
            if key and key not in os.environ:
                os.environ[key] = val
    except OSError:
        pass


def hash_password(password: str, salt: bytes | None = None) -> str:
    """Hash password with scrypt (or pbkdf2_hmac fallback) and random salt."""
    salt_bytes = salt or secrets.token_bytes(16)
    if hasattr(hashlib, "scrypt"):
        digest = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt_bytes,
            n=16384,
            r=8,
            p=1,
            dklen=32,
        )
        return f"scrypt${salt_bytes.hex()}${digest.hex()}"
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt_bytes,
        120000,
        dklen=32,
    )
    return f"pbkdf2${salt_bytes.hex()}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Constant-time password verification against stored salted hash."""
    try:
        algo, salt_hex, digest_hex = stored_hash.split("$", 2)
        salt_bytes = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(digest_hex)
    except (ValueError, TypeError):
        return False
    if algo == "scrypt" and hasattr(hashlib, "scrypt"):
        actual = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt_bytes,
            n=16384,
            r=8,
            p=1,
            dklen=len(expected),
        )
    elif algo == "pbkdf2":
        actual = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            salt_bytes,
            120000,
            dklen=len(expected),
        )
    else:
        return False
    return hmac.compare_digest(actual, expected)


@dataclass
class Settings:
    host: str
    port: int
    data_dir: Path
    static_dir: Path
    agent_dir: Path
    agent_token: str
    admin_password_hash: str
    site_title: str
    site_subtitle: str
    default_probe_targets: str
    auth_verify_url: str = ""
    auth_public_url: str = ""
    generated_token_notice: bool = False
    generated_password_notice: bool = False


def load_settings() -> Settings:
    _load_dotenv(BASE_DIR / ".env")

    host = os.environ.get("HOST", "127.0.0.1").strip() or "127.0.0.1"
    port = int(os.environ.get("PORT", "3080"))

    raw_data = os.environ.get("DATA_DIR", str(BASE_DIR / "data"))
    data_dir = Path(raw_data)
    if not data_dir.is_absolute():
        data_dir = (BASE_DIR / data_dir).resolve()

    raw_static = os.environ.get("STATIC_DIR", str(BASE_DIR / "frontend" / "dist"))
    static_dir = Path(raw_static)
    if not static_dir.is_absolute():
        static_dir = (BASE_DIR / static_dir).resolve()

    agent_dir = (BASE_DIR / "agent").resolve()

    agent_token = os.environ.get("AGENT_TOKEN", "").strip()
    generated_token = False
    if not agent_token:
        agent_token = secrets.token_hex(24)
        generated_token = True

    admin_password = os.environ.get("ADMIN_PASSWORD", "").strip()
    generated_pw = False
    if not admin_password:
        admin_password = secrets.token_urlsafe(12)
        generated_pw = True

    site_title = os.environ.get("SITE_TITLE", "VPS Pulse").strip() or "VPS Pulse"
    site_subtitle = (
        os.environ.get("SITE_SUBTITLE", "Orbital Fleet Telemetry").strip()
        or "Orbital Fleet Telemetry"
    )
    default_probe_targets = (
        os.environ.get(
            "PROBE_TARGETS",
            "CT=gd.189.cn:443,CU=www.10010.com:443,CM=www.10086.cn:443,CF=1.1.1.1:443",
        ).strip()
    )
    auth_verify_url = os.environ.get("AUTH_VERIFY_URL", "").strip()
    auth_public_url = os.environ.get("AUTH_PUBLIC_URL", "").strip().rstrip("/")

    return Settings(
        host=host,
        port=port,
        data_dir=data_dir,
        static_dir=static_dir,
        agent_dir=agent_dir,
        agent_token=agent_token,
        admin_password_hash=hash_password(admin_password),
        site_title=site_title,
        site_subtitle=site_subtitle,
        default_probe_targets=default_probe_targets,
        auth_verify_url=auth_verify_url,
        auth_public_url=auth_public_url,
        generated_token_notice=generated_token,
        generated_password_notice=generated_pw,
    )
