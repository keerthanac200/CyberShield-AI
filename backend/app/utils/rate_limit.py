"""Zero-dependency, two-layer bounded per-process API rate limiter for CyberShield AI.

Security & privacy design:
- Pure Python stdlib (no Redis or paid external services).
- Layer 1 (per-client IP): Applied ONLY when client IP resolution is verified via
  explicit RATE_LIMIT_TRUSTED_PROXIES (CIDR match + right-to-left untrusted hop) OR
  explicit RATE_LIMIT_TRUSTED_PROXY_HOPS (> 0, right-to-left exact hop count).
- Layer 2 (global per-process safety cap): ALWAYS active per endpoint bucket in a
  dedicated non-evictable table, protecting Gemini quota even when proxy config is
  unverified, client IP is unavailable, or an attacker rotates spoofed IPs or UUIDs.
- When proxy configuration is unverified (defaults: TRUSTED_PROXIES="" and
  TRUSTED_PROXY_HOPS=0), X-Forwarded-For is ignored and restrictive per-client limits
  are NOT applied to a potentially shared Render proxy IP — only global safety caps run.
- Per-client keys are SHA-256 hashed with a random per-process salt so raw IP addresses
  are never retained in memory or written to logs.
- Never stores messages, URLs, screenshots, tokens, or X-Client-Id values.
- X-Client-Id is NOT used to bypass global or per-IP limits.

Operational limitations:
- Per-process in-memory state resets on restarts/deploys/spin-downs and is NOT shared
  across multiple workers or horizontally scaled instances.
"""

from __future__ import annotations

import hashlib
import ipaddress
import logging
import math
import os
import secrets
import threading
import time
from collections import OrderedDict, deque
from dataclasses import dataclass

from fastapi import Request

logger = logging.getLogger(__name__)

_DEFAULT_ENABLED = True
_DEFAULT_WINDOW_SECONDS = 60

# Layer 1 defaults: per-client IP (active only when proxy config is verified).
_DEFAULT_MESSAGE_MAX = 20
_DEFAULT_SCREENSHOT_MAX = 10
_DEFAULT_URL_MAX = 60
_DEFAULT_CHAT_MAX = 20
_DEFAULT_AUTH_MAX = 15
_DEFAULT_GENERAL_MAX = 120

# Layer 2 defaults: independent global per-process safety caps (always active).
_DEFAULT_GLOBAL_MESSAGE_MAX = 120
_DEFAULT_GLOBAL_SCREENSHOT_MAX = 40
_DEFAULT_GLOBAL_URL_MAX = 300
_DEFAULT_GLOBAL_CHAT_MAX = 120
_DEFAULT_GLOBAL_AUTH_MAX = 60
_DEFAULT_GLOBAL_GENERAL_MAX = 600

_DEFAULT_MAX_BUCKETS = 5_000
_DEFAULT_TRUSTED_PROXY_HOPS = 0

_MIN_WINDOW_SECONDS = 1
_MAX_WINDOW_SECONDS = 3_600
_MIN_LIMIT = 1
_MAX_LIMIT = 10_000
_MAX_GLOBAL_LIMIT = 50_000
_MIN_BUCKETS = 100
_MAX_BUCKETS = 50_000
_MIN_PROXY_HOPS = 0
_MAX_PROXY_HOPS = 10

_TRUE_VALUES = frozenset({"true", "1", "yes", "on"})
_FALSE_VALUES = frozenset({"false", "0", "no", "off"})

# Per-process random salt avoids retaining reversible IP hashes in memory.
_KEY_SALT = secrets.token_bytes(16)

IPNetwork = ipaddress.IPv4Network | ipaddress.IPv6Network


@dataclass(frozen=True)
class RateLimitConfig:
    """Validated runtime rate-limiting settings."""

    enabled: bool = _DEFAULT_ENABLED
    window_seconds: int = _DEFAULT_WINDOW_SECONDS
    message_max: int = _DEFAULT_MESSAGE_MAX
    screenshot_max: int = _DEFAULT_SCREENSHOT_MAX
    url_max: int = _DEFAULT_URL_MAX
    chat_max: int = _DEFAULT_CHAT_MAX
    auth_max: int = _DEFAULT_AUTH_MAX
    general_max: int = _DEFAULT_GENERAL_MAX
    global_message_max: int = _DEFAULT_GLOBAL_MESSAGE_MAX
    global_screenshot_max: int = _DEFAULT_GLOBAL_SCREENSHOT_MAX
    global_url_max: int = _DEFAULT_GLOBAL_URL_MAX
    global_chat_max: int = _DEFAULT_GLOBAL_CHAT_MAX
    global_auth_max: int = _DEFAULT_GLOBAL_AUTH_MAX
    global_general_max: int = _DEFAULT_GLOBAL_GENERAL_MAX
    max_buckets: int = _DEFAULT_MAX_BUCKETS
    trusted_proxies: tuple[IPNetwork, ...] = ()
    trusted_proxy_hops: int = _DEFAULT_TRUSTED_PROXY_HOPS


@dataclass(frozen=True)
class RateLimitDecision:
    """Result of checking a single request against global and (if verified) per-client buckets."""

    allowed: bool
    bucket: str
    limit: int
    retry_after_seconds: int = 0
    scope: str = "global"


@dataclass(frozen=True)
class _BucketSpec:
    name: str
    client_limit: int
    global_limit: int


def _parse_bool_env(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    normalized = raw.strip().lower()
    if normalized in _TRUE_VALUES:
        return True
    if normalized in _FALSE_VALUES:
        return False
    logger.warning("Invalid %s value; defaulting to %s.", name, str(default).lower())
    return default


def _parse_int_env(name: str, default: int, *, min_value: int, max_value: int) -> int:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        value = int(raw.strip())
    except ValueError:
        logger.warning("Invalid %s value; defaulting to %d.", name, default)
        return default
    if value < min_value or value > max_value:
        logger.warning(
            "%s out of supported range (%d..%d); defaulting to %d.",
            name,
            min_value,
            max_value,
            default,
        )
        return default
    return value


def _parse_trusted_proxies(raw: str | None) -> tuple[IPNetwork, ...]:
    if not raw or not raw.strip():
        return ()
    networks: list[IPNetwork] = []
    for entry in raw.split(","):
        token = entry.strip()
        if not token:
            continue
        try:
            networks.append(ipaddress.ip_network(token, strict=False))
        except ValueError:
            logger.warning("Ignoring invalid CIDR/IP entry in RATE_LIMIT_TRUSTED_PROXIES.")
    return tuple(networks)


def load_rate_limit_config() -> RateLimitConfig:
    """Read and safely validate rate-limit configuration from environment variables."""
    return RateLimitConfig(
        enabled=_parse_bool_env("RATE_LIMIT_ENABLED", _DEFAULT_ENABLED),
        window_seconds=_parse_int_env(
            "RATE_LIMIT_WINDOW_SECONDS",
            _DEFAULT_WINDOW_SECONDS,
            min_value=_MIN_WINDOW_SECONDS,
            max_value=_MAX_WINDOW_SECONDS,
        ),
        message_max=_parse_int_env(
            "RATE_LIMIT_MESSAGE_MAX",
            _DEFAULT_MESSAGE_MAX,
            min_value=_MIN_LIMIT,
            max_value=_MAX_LIMIT,
        ),
        screenshot_max=_parse_int_env(
            "RATE_LIMIT_SCREENSHOT_MAX",
            _DEFAULT_SCREENSHOT_MAX,
            min_value=_MIN_LIMIT,
            max_value=_MAX_LIMIT,
        ),
        url_max=_parse_int_env(
            "RATE_LIMIT_URL_MAX",
            _DEFAULT_URL_MAX,
            min_value=_MIN_LIMIT,
            max_value=_MAX_LIMIT,
        ),
        chat_max=_parse_int_env(
            "RATE_LIMIT_CHAT_MAX",
            _DEFAULT_CHAT_MAX,
            min_value=_MIN_LIMIT,
            max_value=_MAX_LIMIT,
        ),
        auth_max=_parse_int_env(
            "RATE_LIMIT_AUTH_MAX",
            _DEFAULT_AUTH_MAX,
            min_value=_MIN_LIMIT,
            max_value=_MAX_LIMIT,
        ),
        general_max=_parse_int_env(
            "RATE_LIMIT_GENERAL_MAX",
            _DEFAULT_GENERAL_MAX,
            min_value=_MIN_LIMIT,
            max_value=_MAX_LIMIT,
        ),
        global_message_max=_parse_int_env(
            "RATE_LIMIT_GLOBAL_MESSAGE_MAX",
            _DEFAULT_GLOBAL_MESSAGE_MAX,
            min_value=_MIN_LIMIT,
            max_value=_MAX_GLOBAL_LIMIT,
        ),
        global_screenshot_max=_parse_int_env(
            "RATE_LIMIT_GLOBAL_SCREENSHOT_MAX",
            _DEFAULT_GLOBAL_SCREENSHOT_MAX,
            min_value=_MIN_LIMIT,
            max_value=_MAX_GLOBAL_LIMIT,
        ),
        global_url_max=_parse_int_env(
            "RATE_LIMIT_GLOBAL_URL_MAX",
            _DEFAULT_GLOBAL_URL_MAX,
            min_value=_MIN_LIMIT,
            max_value=_MAX_GLOBAL_LIMIT,
        ),
        global_chat_max=_parse_int_env(
            "RATE_LIMIT_GLOBAL_CHAT_MAX",
            _DEFAULT_GLOBAL_CHAT_MAX,
            min_value=_MIN_LIMIT,
            max_value=_MAX_GLOBAL_LIMIT,
        ),
        global_auth_max=_parse_int_env(
            "RATE_LIMIT_GLOBAL_AUTH_MAX",
            _DEFAULT_GLOBAL_AUTH_MAX,
            min_value=_MIN_LIMIT,
            max_value=_MAX_GLOBAL_LIMIT,
        ),
        global_general_max=_parse_int_env(
            "RATE_LIMIT_GLOBAL_GENERAL_MAX",
            _DEFAULT_GLOBAL_GENERAL_MAX,
            min_value=_MIN_LIMIT,
            max_value=_MAX_GLOBAL_LIMIT,
        ),
        max_buckets=_parse_int_env(
            "RATE_LIMIT_MAX_BUCKETS",
            _DEFAULT_MAX_BUCKETS,
            min_value=_MIN_BUCKETS,
            max_value=_MAX_BUCKETS,
        ),
        trusted_proxies=_parse_trusted_proxies(os.getenv("RATE_LIMIT_TRUSTED_PROXIES")),
        trusted_proxy_hops=_parse_int_env(
            "RATE_LIMIT_TRUSTED_PROXY_HOPS",
            _DEFAULT_TRUSTED_PROXY_HOPS,
            min_value=_MIN_PROXY_HOPS,
            max_value=_MAX_PROXY_HOPS,
        ),
    )


def _resolve_bucket_spec(method: str, path: str, config: RateLimitConfig) -> _BucketSpec | None:
    upper_method = method.upper()
    if upper_method == "OPTIONS":
        return None
    if not path.startswith("/api/v1/"):
        return None
    if upper_method == "POST" and path == "/api/v1/analyze/message":
        return _BucketSpec("analyze_message", config.message_max, config.global_message_max)
    if upper_method == "POST" and path == "/api/v1/analyze/screenshot":
        return _BucketSpec("analyze_screenshot", config.screenshot_max, config.global_screenshot_max)
    if upper_method == "POST" and path == "/api/v1/analyze/url":
        return _BucketSpec("analyze_url", config.url_max, config.global_url_max)
    if upper_method == "POST" and path == "/api/v1/chat":
        return _BucketSpec("chat", config.chat_max, config.global_chat_max)
    if path.startswith("/api/v1/auth/"):
        return _BucketSpec("auth", config.auth_max, config.global_auth_max)
    return _BucketSpec("general", config.general_max, config.global_general_max)


def resolve_bucket(method: str, path: str, config: RateLimitConfig) -> tuple[str, int] | None:
    """Map an HTTP method and path to its (bucket_name, per_client_limit), or None if exempt."""
    spec = _resolve_bucket_spec(method, path, config)
    if spec is None:
        return None
    return (spec.name, spec.client_limit)


def _is_trusted_ip(ip_str: str, trusted_proxies: tuple[IPNetwork, ...]) -> bool:
    if not trusted_proxies:
        return False
    try:
        addr = ipaddress.ip_address(ip_str)
    except ValueError:
        return False
    return any(addr in network for network in trusted_proxies)


def resolve_verified_client_ip(
    request: Request,
    trusted_proxies: tuple[IPNetwork, ...],
    trusted_proxy_hops: int = 0,
) -> str | None:
    """Resolve a verified client IP, or return None to fall back to global safety caps.

    Rules (strict anti-spoofing, zero assumed Render CIDRs/hop counts):
    1. If `trusted_proxies` is configured and matches the socket peer, walk
       X-Forwarded-For right-to-left and return the first valid IP outside those CIDRs.
    2. Else if `trusted_proxy_hops > 0`, extract `hops[-trusted_proxy_hops]` from the
       RIGHT of X-Forwarded-For (immune to spoofed IPs prepended on the left) only if
       enough valid entries exist.
    3. Otherwise (unverified proxy configuration or malformed/missing forwarded IP),
       ignore X-Forwarded-For and return None so callers apply global safety caps
       instead of wrongly throttling all users sharing a single proxy IP.
    """
    peer_host = request.client.host if request.client and request.client.host else ""
    xff_values = (
        request.headers.getlist("x-forwarded-for")
        if hasattr(request.headers, "getlist")
        else [request.headers.get("x-forwarded-for", "")]
    )
    xff = ", ".join(val for val in xff_values if val)
    hops = [part.strip() for part in xff.split(",") if part.strip()] if xff else []

    if trusted_proxies and peer_host and _is_trusted_ip(peer_host, trusted_proxies):
        if not hops:
            return None
        for hop in reversed(hops):
            try:
                addr = ipaddress.ip_address(hop)
            except ValueError:
                return None
            if not any(addr in network for network in trusted_proxies):
                return str(addr)
        return None

    if trusted_proxy_hops > 0:
        if len(hops) < trusted_proxy_hops:
            return None
        candidate = hops[-trusted_proxy_hops]
        try:
            addr = ipaddress.ip_address(candidate)
        except ValueError:
            return None
        return str(addr)

    return None


def resolve_client_ip(
    request: Request,
    trusted_proxies: tuple[IPNetwork, ...],
    trusted_proxy_hops: int = 0,
) -> str:
    """Resolve verified client IP when available, else return socket peer host (for diagnostics/tests)."""
    verified = resolve_verified_client_ip(request, trusted_proxies, trusted_proxy_hops)
    if verified is not None:
        return verified
    return request.client.host if request.client and request.client.host else "unknown"


def _hash_client_key(bucket: str, client_ip: str) -> str:
    digest = hashlib.sha256()
    digest.update(_KEY_SALT)
    digest.update(b":")
    digest.update(bucket.encode("ascii", errors="ignore"))
    digest.update(b":")
    digest.update(client_ip.encode("utf-8", errors="ignore"))
    return digest.hexdigest()[:24]


class InMemoryRateLimiter:
    """Thread-safe, two-layer bounded sliding-window rate limiter.

    - `_global_buckets`: Dedicated per-endpoint global tables (never evicted by client churn).
    - `_client_buckets`: Bounded OrderedDict of salted SHA-256 `(bucket, client_ip)` keys.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._client_buckets: OrderedDict[str, deque[float]] = OrderedDict()
        self._global_buckets: dict[str, deque[float]] = {}
        self._ops_since_cleanup = 0

    def reset(self) -> None:
        """Clear all tracked global and per-client counters (used by automated tests)."""
        with self._lock:
            self._client_buckets.clear()
            self._global_buckets.clear()
            self._ops_since_cleanup = 0

    def bucket_count(self) -> int:
        """Return current number of active hashed per-client keys in memory."""
        with self._lock:
            return len(self._client_buckets)

    def _purge_expired_clients(self, cutoff: float) -> None:
        expired_keys: list[str] = []
        for key, timestamps in self._client_buckets.items():
            while timestamps and timestamps[0] <= cutoff:
                timestamps.popleft()
            if not timestamps:
                expired_keys.append(key)
        for key in expired_keys:
            del self._client_buckets[key]

    @staticmethod
    def _prune_window(timestamps: deque[float], cutoff: float) -> None:
        while timestamps and timestamps[0] <= cutoff:
            timestamps.popleft()

    @staticmethod
    def _retry_after(timestamps: deque[float], window_seconds: int, current: float) -> int:
        oldest = timestamps[0]
        return max(1, math.ceil(window_seconds - (current - oldest)))

    def check(
        self,
        *,
        bucket: str,
        client_ip: str,
        limit: int,
        window_seconds: int,
        max_buckets: int,
        now: float | None = None,
    ) -> RateLimitDecision:
        """Check a single per-client sliding-window bucket."""
        current = time.monotonic() if now is None else now
        cutoff = current - window_seconds
        key = _hash_client_key(bucket, client_ip)

        with self._lock:
            self._ops_since_cleanup += 1
            if self._ops_since_cleanup >= 256 or len(self._client_buckets) >= max_buckets:
                self._purge_expired_clients(cutoff)
                self._ops_since_cleanup = 0

            timestamps = self._client_buckets.get(key)
            if timestamps is None:
                while len(self._client_buckets) >= max_buckets:
                    self._client_buckets.popitem(last=False)
                timestamps = deque()
                self._client_buckets[key] = timestamps
            else:
                self._client_buckets.move_to_end(key)
                self._prune_window(timestamps, cutoff)

            if len(timestamps) >= limit:
                return RateLimitDecision(
                    allowed=False,
                    bucket=bucket,
                    limit=limit,
                    retry_after_seconds=self._retry_after(timestamps, window_seconds, current),
                    scope="client",
                )

            timestamps.append(current)
            return RateLimitDecision(allowed=True, bucket=bucket, limit=limit, scope="client")

    def check_two_layer(
        self,
        *,
        bucket: str,
        client_ip: str | None,
        client_limit: int,
        global_limit: int,
        window_seconds: int,
        max_buckets: int,
        now: float | None = None,
    ) -> RateLimitDecision:
        """Atomically enforce global cap and (when client_ip is verified) per-client cap.

        A rejected request does NOT consume quota from the other layer.
        """
        current = time.monotonic() if now is None else now
        cutoff = current - window_seconds

        with self._lock:
            self._ops_since_cleanup += 1
            if self._ops_since_cleanup >= 256 or len(self._client_buckets) >= max_buckets:
                self._purge_expired_clients(cutoff)
                self._ops_since_cleanup = 0

            # 1. Check non-evictable global safety cap first.
            g_timestamps = self._global_buckets.setdefault(bucket, deque())
            self._prune_window(g_timestamps, cutoff)
            if len(g_timestamps) >= global_limit:
                return RateLimitDecision(
                    allowed=False,
                    bucket=bucket,
                    limit=global_limit,
                    retry_after_seconds=self._retry_after(g_timestamps, window_seconds, current),
                    scope="global",
                )

            # 2. Check per-client bucket ONLY when client_ip is verified.
            c_timestamps: deque[float] | None = None
            if client_ip is not None:
                key = _hash_client_key(bucket, client_ip)
                c_timestamps = self._client_buckets.get(key)
                if c_timestamps is None:
                    while len(self._client_buckets) >= max_buckets:
                        self._client_buckets.popitem(last=False)
                    c_timestamps = deque()
                    self._client_buckets[key] = c_timestamps
                else:
                    self._client_buckets.move_to_end(key)
                    self._prune_window(c_timestamps, cutoff)

                if len(c_timestamps) >= client_limit:
                    return RateLimitDecision(
                        allowed=False,
                        bucket=bucket,
                        limit=client_limit,
                        retry_after_seconds=self._retry_after(c_timestamps, window_seconds, current),
                        scope="client",
                    )

            # 3. Record request atomically across active layers.
            g_timestamps.append(current)
            if c_timestamps is not None:
                c_timestamps.append(current)

            return RateLimitDecision(
                allowed=True,
                bucket=bucket,
                limit=client_limit if client_ip is not None else global_limit,
                scope="client" if client_ip is not None else "global",
            )


_limiter = InMemoryRateLimiter()


def get_rate_limiter() -> InMemoryRateLimiter:
    """Return the process-wide in-memory rate limiter instance."""
    return _limiter


def reset_rate_limiter() -> None:
    """Clear process-wide rate limiter state (intended for unit tests)."""
    _limiter.reset()


def check_request_rate_limit(request: Request, *, config: RateLimitConfig | None = None) -> RateLimitDecision | None:
    """Check rate limit for an incoming FastAPI request, returning None if exempt/disabled."""
    cfg = config if config is not None else load_rate_limit_config()
    if not cfg.enabled:
        return None
    spec = _resolve_bucket_spec(request.method, request.url.path, cfg)
    if spec is None:
        return None
    verified_ip = resolve_verified_client_ip(
        request,
        cfg.trusted_proxies,
        cfg.trusted_proxy_hops,
    )
    decision = _limiter.check_two_layer(
        bucket=spec.name,
        client_ip=verified_ip,
        client_limit=spec.client_limit,
        global_limit=spec.global_limit,
        window_seconds=cfg.window_seconds,
        max_buckets=cfg.max_buckets,
    )
    if not decision.allowed:
        logger.warning(
            "rate_limit_exceeded bucket=%s scope=%s retry_after=%d",
            decision.bucket,
            decision.scope,
            decision.retry_after_seconds,
        )
    return decision
