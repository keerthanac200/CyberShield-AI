"""Privacy-preserving signed installation-session authentication for CyberShield AI.

Security guarantees:
- Zero third-party crypto dependencies (pure Python stdlib: hmac, hashlib, base64, secrets).
- Cryptographically random installation identity minted server-side (zero PII).
- Short-lived HMAC-SHA256 signed access tokens (`csa1.<payload_b64url>.<sig_b64url>`)
  verifying prefix, signature (constant-time `hmac.compare_digest`), version, issuer,
  audience, issued-at, expiration, and UUID claims.
- Cryptographically random refresh tokens stored ONLY as SHA-256 hex digests.
- Single-use refresh-token rotation with reuse detection: presenting a previously
  rotated or revoked refresh token immediately revokes the entire token family.
- Fails closed when AUTH_TOKEN_SECRET is missing or shorter than 32 characters
  (never falls back to a hardcoded secret).
- Never logs raw access tokens, refresh tokens, token hashes, or signing secrets.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import logging
import os
import secrets
import threading
import time
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Protocol

logger = logging.getLogger(__name__)

_TOKEN_PREFIX = "csa1"
_TOKEN_VERSION = 1
_MIN_SECRET_LENGTH = 32
_CLOCK_SKEW_SECONDS = 30
_DEFAULT_ACCESS_TTL_SECONDS = 900          # 15 minutes
_DEFAULT_REFRESH_TTL_SECONDS = 2_592_000   # 30 days
_DEFAULT_ISSUER = "cybershield-ai-backend"
_DEFAULT_AUDIENCE = "cybershield-ai-api"
_CONNECT_TIMEOUT_SECONDS = 10

_SCHEMA_STATEMENTS: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS client_sessions (
        session_id          UUID PRIMARY KEY,
        client_scope        TEXT NOT NULL,
        refresh_token_hash  TEXT NOT NULL UNIQUE,
        family_id           UUID NOT NULL,
        created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at          TIMESTAMPTZ NOT NULL,
        revoked_at          TIMESTAMPTZ,
        replaced_by         UUID
    )
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_client_sessions_scope
        ON client_sessions (client_scope)
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_client_sessions_family
        ON client_sessions (family_id)
    """,
)


class AuthConfigurationError(Exception):
    """Raised when server authentication settings are missing or unsafe."""


class AuthStorageUnavailableError(Exception):
    """Raised when session storage is unconfigured or unreachable."""


class InvalidTokenError(Exception):
    """Raised when an access or refresh token is missing, malformed, forged, or expired."""


class RefreshTokenReuseError(InvalidTokenError):
    """Raised when a revoked or already-rotated refresh token is replayed."""


@dataclass(frozen=True)
class AuthConfig:
    """Validated runtime authentication configuration."""

    secret: bytes
    access_ttl_seconds: int = _DEFAULT_ACCESS_TTL_SECONDS
    refresh_ttl_seconds: int = _DEFAULT_REFRESH_TTL_SECONDS
    issuer: str = _DEFAULT_ISSUER
    audience: str = _DEFAULT_AUDIENCE


@dataclass(frozen=True)
class AccessTokenClaims:
    """Verified claims extracted from a signed access token."""

    client_scope: str
    session_id: str
    issuer: str
    audience: str
    issued_at: int
    expires_at: int
    jti: str


@dataclass(frozen=True)
class SessionRecord:
    """Internal server-side session row (stores only hashed refresh token)."""

    session_id: str
    client_scope: str
    refresh_token_hash: str
    family_id: str
    created_at: datetime
    expires_at: datetime
    revoked_at: datetime | None = None
    replaced_by: str | None = None


@dataclass(frozen=True)
class IssuedSession:
    """Token bundle returned once to the authenticated installation."""

    installation_id: str
    access_token: str
    refresh_token: str
    expires_in: int
    token_type: str = "Bearer"


def _parse_bounded_int(name: str, default: int, *, min_value: int, max_value: int) -> int:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        val = int(raw)
    except ValueError:
        logger.warning("Invalid %s value; defaulting to %d.", name, default)
        return default
    if val < min_value or val > max_value:
        logger.warning("%s out of range (%d..%d); defaulting to %d.", name, min_value, max_value, default)
        return default
    return val


def load_auth_config() -> AuthConfig:
    """Load authentication settings, failing closed if AUTH_TOKEN_SECRET is unset or weak."""
    raw_secret = os.getenv("AUTH_TOKEN_SECRET", "").strip()
    if len(raw_secret) < _MIN_SECRET_LENGTH:
        raise AuthConfigurationError(
            "AUTH_TOKEN_SECRET must be configured with at least 32 characters."
        )
    issuer = os.getenv("AUTH_ISSUER", _DEFAULT_ISSUER).strip() or _DEFAULT_ISSUER
    audience = os.getenv("AUTH_AUDIENCE", _DEFAULT_AUDIENCE).strip() or _DEFAULT_AUDIENCE
    return AuthConfig(
        secret=raw_secret.encode("utf-8"),
        access_ttl_seconds=_parse_bounded_int(
            "AUTH_ACCESS_TOKEN_TTL_SECONDS",
            _DEFAULT_ACCESS_TTL_SECONDS,
            min_value=60,
            max_value=3_600,
        ),
        refresh_ttl_seconds=_parse_bounded_int(
            "AUTH_REFRESH_TOKEN_TTL_SECONDS",
            _DEFAULT_REFRESH_TTL_SECONDS,
            min_value=300,
            max_value=7_776_000,
        ),
        issuer=issuer,
        audience=audience,
    )


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    if not segment:
        raise InvalidTokenError("Malformed token.")
    padding = "=" * (-len(segment) % 4)
    try:
        return base64.urlsafe_b64decode(segment + padding)
    except Exception as exc:
        raise InvalidTokenError("Malformed token encoding.") from exc


def hash_refresh_token(raw_token: str) -> str:
    """Return lowercase SHA-256 hex digest of an opaque refresh token."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _sign_segment(signing_input: bytes, secret: bytes) -> str:
    digest = hmac.new(secret, signing_input, hashlib.sha256).digest()
    return _b64url_encode(digest)


def create_access_token(
    *,
    client_scope: str,
    session_id: str,
    config: AuthConfig,
    now: int | None = None,
) -> tuple[str, int]:
    """Mint a short-lived HMAC-SHA256 signed access token; returns (token, expires_in)."""
    issued_at = int(time.time()) if now is None else int(now)
    expires_at = issued_at + config.access_ttl_seconds
    payload = {
        "ver": _TOKEN_VERSION,
        "iss": config.issuer,
        "aud": config.audience,
        "sub": client_scope,
        "sid": session_id,
        "iat": issued_at,
        "exp": expires_at,
        "jti": secrets.token_hex(16),
    }
    encoded_payload = _b64url_encode(
        json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    )
    signing_input = f"{_TOKEN_PREFIX}.{encoded_payload}".encode("ascii")
    signature = _sign_segment(signing_input, config.secret)
    return f"{_TOKEN_PREFIX}.{encoded_payload}.{signature}", config.access_ttl_seconds


def verify_access_token(
    token: str,
    config: AuthConfig,
    *,
    now: int | None = None,
) -> AccessTokenClaims:
    """Verify signature, version, issuer, audience, timestamps, and UUID claims."""
    if not token or not isinstance(token, str):
        raise InvalidTokenError("Missing access token.")
    parts = token.strip().split(".")
    if len(parts) != 3 or parts[0] != _TOKEN_PREFIX:
        raise InvalidTokenError("Malformed access token.")
    prefix, encoded_payload, provided_sig = parts
    signing_input = f"{prefix}.{encoded_payload}".encode("ascii")
    expected_sig = _sign_segment(signing_input, config.secret)
    if not hmac.compare_digest(provided_sig, expected_sig):
        raise InvalidTokenError("Invalid token signature.")

    try:
        payload = json.loads(_b64url_decode(encoded_payload).decode("utf-8"))
    except InvalidTokenError:
        raise
    except Exception as exc:
        raise InvalidTokenError("Malformed token payload.") from exc

    if not isinstance(payload, dict):
        raise InvalidTokenError("Invalid token payload structure.")
    if payload.get("ver") != _TOKEN_VERSION:
        raise InvalidTokenError("Unsupported token version.")
    if payload.get("iss") != config.issuer:
        raise InvalidTokenError("Invalid token issuer.")
    if payload.get("aud") != config.audience:
        raise InvalidTokenError("Invalid token audience.")

    sub = payload.get("sub")
    sid = payload.get("sid")
    jti = payload.get("jti")
    iat = payload.get("iat")
    exp = payload.get("exp")
    if not all(isinstance(v, str) and v for v in (sub, sid, jti)):
        raise InvalidTokenError("Missing required token claims.")
    if not isinstance(iat, int) or isinstance(iat, bool):
        raise InvalidTokenError("Invalid iat claim.")
    if not isinstance(exp, int) or isinstance(exp, bool):
        raise InvalidTokenError("Invalid exp claim.")
    try:
        canonical_sub = str(uuid.UUID(sub))
        canonical_sid = str(uuid.UUID(sid))
    except ValueError as exc:
        raise InvalidTokenError("Invalid UUID claim in token.") from exc

    current = int(time.time()) if now is None else int(now)
    if iat > current + _CLOCK_SKEW_SECONDS:
        raise InvalidTokenError("Token issued in the future.")
    if exp <= current:
        raise InvalidTokenError("Token has expired.")

    return AccessTokenClaims(
        client_scope=canonical_sub,
        session_id=canonical_sid,
        issuer=config.issuer,
        audience=config.audience,
        issued_at=iat,
        expires_at=exp,
        jti=jti,
    )


class SessionRepository(Protocol):
    """Storage abstraction for hashed installation refresh sessions."""

    def ensure_schema(self) -> None: ...
    def create_session(self, record: SessionRecord) -> None: ...
    def is_session_active(self, *, session_id: str, client_scope: str) -> bool: ...
    def rotate_refresh_token(
        self,
        *,
        presented_hash: str,
        new_session_id: str,
        new_refresh_hash: str,
        new_expires_at: datetime,
        now: datetime,
    ) -> SessionRecord: ...
    def revoke_family_by_session(self, *, session_id: str, client_scope: str, now: datetime) -> bool: ...
    def revoke_family_by_refresh_hash(self, *, refresh_hash: str, now: datetime) -> bool: ...


class PostgresSessionRepository:
    """Neon PostgreSQL session repository using parameterized psycopg v3 queries."""

    def __init__(self, database_url: str) -> None:
        self._database_url = database_url
        self._schema_ready = False
        self._schema_lock = threading.Lock()

    def _connect(self):
        try:
            import psycopg
        except ImportError as exc:
            raise AuthStorageUnavailableError("psycopg driver is not installed.") from exc
        try:
            return psycopg.connect(self._database_url, connect_timeout=_CONNECT_TIMEOUT_SECONDS)
        except Exception as exc:
            raise AuthStorageUnavailableError("Unable to connect to session database.") from exc

    def ensure_schema(self) -> None:
        if self._schema_ready:
            return
        with self._schema_lock:
            if self._schema_ready:
                return
            with self._connect() as conn:
                with conn.cursor() as cur:
                    for stmt in _SCHEMA_STATEMENTS:
                        cur.execute(stmt)
                conn.commit()
            self._schema_ready = True

    def create_session(self, record: SessionRecord) -> None:
        self.ensure_schema()
        sql = """
            INSERT INTO client_sessions (
                session_id, client_scope, refresh_token_hash, family_id,
                created_at, expires_at, revoked_at, replaced_by
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
        """
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    sql,
                    (
                        record.session_id,
                        record.client_scope,
                        record.refresh_token_hash,
                        record.family_id,
                        record.created_at,
                        record.expires_at,
                        record.revoked_at,
                        record.replaced_by,
                    ),
                )
            conn.commit()

    def is_session_active(self, *, session_id: str, client_scope: str) -> bool:
        self.ensure_schema()
        sql = """
            SELECT revoked_at, expires_at
            FROM client_sessions
            WHERE session_id = %s AND client_scope = %s
        """
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(sql, (session_id, client_scope))
                row = cur.fetchone()
        if row is None:
            return False
        revoked_at, expires_at = row
        if revoked_at is not None:
            return False
        return expires_at > datetime.now(timezone.utc)

    def rotate_refresh_token(
        self,
        *,
        presented_hash: str,
        new_session_id: str,
        new_refresh_hash: str,
        new_expires_at: datetime,
        now: datetime,
    ) -> SessionRecord:
        self.ensure_schema()
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT session_id, client_scope, family_id, expires_at, revoked_at, replaced_by
                    FROM client_sessions
                    WHERE refresh_token_hash = %s
                    FOR UPDATE
                    """,
                    (presented_hash,),
                )
                row = cur.fetchone()
                if row is None:
                    raise InvalidTokenError("Invalid refresh token.")
                old_sid, client_scope, family_id, expires_at, revoked_at, replaced_by = row
                if revoked_at is not None or replaced_by is not None:
                    cur.execute(
                        "UPDATE client_sessions SET revoked_at = COALESCE(revoked_at, %s) WHERE family_id = %s",
                        (now, family_id),
                    )
                    conn.commit()
                    logger.warning("refresh_token_reuse_detected")
                    raise RefreshTokenReuseError("Refresh token reuse detected; session family revoked.")
                if expires_at <= now:
                    cur.execute(
                        "UPDATE client_sessions SET revoked_at = %s WHERE session_id = %s",
                        (now, old_sid),
                    )
                    conn.commit()
                    raise InvalidTokenError("Refresh token has expired.")

                cur.execute(
                    """
                    INSERT INTO client_sessions (
                        session_id, client_scope, refresh_token_hash, family_id,
                        created_at, expires_at, revoked_at, replaced_by
                    ) VALUES (%s, %s, %s, %s, %s, %s, NULL, NULL)
                    """,
                    (new_session_id, client_scope, new_refresh_hash, str(family_id), now, new_expires_at),
                )
                cur.execute(
                    """
                    UPDATE client_sessions
                    SET revoked_at = %s, replaced_by = %s
                    WHERE session_id = %s
                    """,
                    (now, new_session_id, old_sid),
                )
            conn.commit()
        return SessionRecord(
            session_id=new_session_id,
            client_scope=str(client_scope),
            refresh_token_hash=new_refresh_hash,
            family_id=str(family_id),
            created_at=now,
            expires_at=new_expires_at,
        )

    def revoke_family_by_session(self, *, session_id: str, client_scope: str, now: datetime) -> bool:
        self.ensure_schema()
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT family_id FROM client_sessions WHERE session_id = %s AND client_scope = %s",
                    (session_id, client_scope),
                )
                row = cur.fetchone()
                if row is None:
                    return False
                cur.execute(
                    "UPDATE client_sessions SET revoked_at = COALESCE(revoked_at, %s) WHERE family_id = %s",
                    (now, row[0]),
                )
            conn.commit()
        return True

    def revoke_family_by_refresh_hash(self, *, refresh_hash: str, now: datetime) -> bool:
        self.ensure_schema()
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT family_id FROM client_sessions WHERE refresh_token_hash = %s",
                    (refresh_hash,),
                )
                row = cur.fetchone()
                if row is None:
                    return False
                cur.execute(
                    "UPDATE client_sessions SET revoked_at = COALESCE(revoked_at, %s) WHERE family_id = %s",
                    (now, row[0]),
                )
            conn.commit()
        return True


class InMemorySessionRepository:
    """Thread-safe in-memory session repository for isolated unit and API tests."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._by_id: dict[str, SessionRecord] = {}
        self._id_by_hash: dict[str, str] = {}

    def ensure_schema(self) -> None:
        return None

    def create_session(self, record: SessionRecord) -> None:
        with self._lock:
            self._by_id[record.session_id] = record
            self._id_by_hash[record.refresh_token_hash] = record.session_id

    def is_session_active(self, *, session_id: str, client_scope: str) -> bool:
        with self._lock:
            rec = self._by_id.get(session_id)
        if rec is None or rec.client_scope != client_scope or rec.revoked_at is not None:
            return False
        return rec.expires_at > datetime.now(timezone.utc)

    def _revoke_family_unlocked(self, family_id: str, now: datetime) -> None:
        for sid, rec in list(self._by_id.items()):
            if rec.family_id == family_id and rec.revoked_at is None:
                self._by_id[sid] = SessionRecord(
                    session_id=rec.session_id,
                    client_scope=rec.client_scope,
                    refresh_token_hash=rec.refresh_token_hash,
                    family_id=rec.family_id,
                    created_at=rec.created_at,
                    expires_at=rec.expires_at,
                    revoked_at=now,
                    replaced_by=rec.replaced_by,
                )

    def rotate_refresh_token(
        self,
        *,
        presented_hash: str,
        new_session_id: str,
        new_refresh_hash: str,
        new_expires_at: datetime,
        now: datetime,
    ) -> SessionRecord:
        with self._lock:
            old_sid = self._id_by_hash.get(presented_hash)
            if old_sid is None:
                raise InvalidTokenError("Invalid refresh token.")
            old_rec = self._by_id[old_sid]
            if old_rec.revoked_at is not None or old_rec.replaced_by is not None:
                self._revoke_family_unlocked(old_rec.family_id, now)
                logger.warning("refresh_token_reuse_detected")
                raise RefreshTokenReuseError("Refresh token reuse detected; session family revoked.")
            if old_rec.expires_at <= now:
                self._by_id[old_sid] = SessionRecord(
                    session_id=old_rec.session_id,
                    client_scope=old_rec.client_scope,
                    refresh_token_hash=old_rec.refresh_token_hash,
                    family_id=old_rec.family_id,
                    created_at=old_rec.created_at,
                    expires_at=old_rec.expires_at,
                    revoked_at=now,
                    replaced_by=None,
                )
                raise InvalidTokenError("Refresh token has expired.")

            new_rec = SessionRecord(
                session_id=new_session_id,
                client_scope=old_rec.client_scope,
                refresh_token_hash=new_refresh_hash,
                family_id=old_rec.family_id,
                created_at=now,
                expires_at=new_expires_at,
            )
            self._by_id[old_sid] = SessionRecord(
                session_id=old_rec.session_id,
                client_scope=old_rec.client_scope,
                refresh_token_hash=old_rec.refresh_token_hash,
                family_id=old_rec.family_id,
                created_at=old_rec.created_at,
                expires_at=old_rec.expires_at,
                revoked_at=now,
                replaced_by=new_session_id,
            )
            self._by_id[new_session_id] = new_rec
            self._id_by_hash[new_refresh_hash] = new_session_id
            return new_rec

    def revoke_family_by_session(self, *, session_id: str, client_scope: str, now: datetime) -> bool:
        with self._lock:
            rec = self._by_id.get(session_id)
            if rec is None or rec.client_scope != client_scope:
                return False
            self._revoke_family_unlocked(rec.family_id, now)
            return True

    def revoke_family_by_refresh_hash(self, *, refresh_hash: str, now: datetime) -> bool:
        with self._lock:
            sid = self._id_by_hash.get(refresh_hash)
            if sid is None:
                return False
            rec = self._by_id[sid]
            self._revoke_family_unlocked(rec.family_id, now)
            return True


_repo_lock = threading.Lock()
_override_repo: SessionRepository | None = None
_default_pg_repo: PostgresSessionRepository | None = None
_default_pg_url: str | None = None


def set_session_repository(repo: SessionRepository | None) -> None:
    """Inject a test session repository override (pass None to restore default)."""
    global _override_repo
    with _repo_lock:
        _override_repo = repo


def get_session_repository() -> SessionRepository | None:
    """Return active session repository, or None when DATABASE_URL is unset."""
    global _default_pg_repo, _default_pg_url
    from app.services.report_service import get_database_url

    with _repo_lock:
        if _override_repo is not None:
            return _override_repo
        db_url = get_database_url()
        if db_url is None:
            return None
        if _default_pg_repo is None or _default_pg_url != db_url:
            _default_pg_repo = PostgresSessionRepository(db_url)
            _default_pg_url = db_url
        return _default_pg_repo


async def issue_new_installation_session() -> IssuedSession:
    """Mint a brand-new random installation identity, access token, and hashed refresh session."""
    config = load_auth_config()
    repo = get_session_repository()
    if repo is None:
        raise AuthStorageUnavailableError("Session storage is not configured.")

    now = datetime.now(timezone.utc)
    installation_id = str(uuid.uuid4())
    session_id = str(uuid.uuid4())
    family_id = str(uuid.uuid4())
    raw_refresh = secrets.token_urlsafe(32)
    record = SessionRecord(
        session_id=session_id,
        client_scope=installation_id,
        refresh_token_hash=hash_refresh_token(raw_refresh),
        family_id=family_id,
        created_at=now,
        expires_at=now + timedelta(seconds=config.refresh_ttl_seconds),
    )
    try:
        await asyncio.to_thread(repo.create_session, record)
    except AuthStorageUnavailableError:
        raise
    except Exception as exc:
        raise AuthStorageUnavailableError("Unable to create session.") from exc

    access_token, expires_in = create_access_token(
        client_scope=installation_id,
        session_id=session_id,
        config=config,
        now=int(now.timestamp()),
    )
    logger.info("auth_session_created")
    return IssuedSession(
        installation_id=installation_id,
        access_token=access_token,
        refresh_token=raw_refresh,
        expires_in=expires_in,
    )


async def refresh_installation_session(raw_refresh_token: str) -> IssuedSession:
    """Rotate a single-use refresh token; revokes entire family on reuse."""
    config = load_auth_config()
    repo = get_session_repository()
    if repo is None:
        raise AuthStorageUnavailableError("Session storage is not configured.")
    cleaned = raw_refresh_token.strip()
    if len(cleaned) < 20:
        raise InvalidTokenError("Malformed refresh token.")

    now = datetime.now(timezone.utc)
    new_session_id = str(uuid.uuid4())
    new_raw_refresh = secrets.token_urlsafe(32)
    try:
        new_rec = await asyncio.to_thread(
            repo.rotate_refresh_token,
            presented_hash=hash_refresh_token(cleaned),
            new_session_id=new_session_id,
            new_refresh_hash=hash_refresh_token(new_raw_refresh),
            new_expires_at=now + timedelta(seconds=config.refresh_ttl_seconds),
            now=now,
        )
    except (InvalidTokenError, AuthStorageUnavailableError):
        raise
    except Exception as exc:
        raise AuthStorageUnavailableError("Unable to refresh session.") from exc

    access_token, expires_in = create_access_token(
        client_scope=new_rec.client_scope,
        session_id=new_rec.session_id,
        config=config,
        now=int(now.timestamp()),
    )
    logger.info("auth_session_refreshed")
    return IssuedSession(
        installation_id=new_rec.client_scope,
        access_token=access_token,
        refresh_token=new_raw_refresh,
        expires_in=expires_in,
    )


async def authenticate_bearer_token(raw_token: str) -> AccessTokenClaims:
    """Verify signed access token AND confirm its server-side session family is active."""
    config = load_auth_config()
    claims = verify_access_token(raw_token, config)
    repo = get_session_repository()
    if repo is None:
        raise AuthStorageUnavailableError("Session storage is not configured.")
    try:
        active = await asyncio.to_thread(
            repo.is_session_active,
            session_id=claims.session_id,
            client_scope=claims.client_scope,
        )
    except AuthStorageUnavailableError:
        raise
    except Exception as exc:
        raise AuthStorageUnavailableError("Unable to verify session.") from exc
    if not active:
        raise InvalidTokenError("Session has been revoked or expired.")
    return claims


async def logout_installation_session(
    *,
    access_token: str | None = None,
    refresh_token: str | None = None,
) -> bool:
    """Revoke the session family identified by access token or refresh token (idempotent)."""
    repo = get_session_repository()
    if repo is None:
        raise AuthStorageUnavailableError("Session storage is not configured.")
    now = datetime.now(timezone.utc)
    revoked = False

    if access_token:
        try:
            config = load_auth_config()
            claims = verify_access_token(access_token, config)
        except (AuthConfigurationError, InvalidTokenError):
            claims = None
        if claims is not None:
            try:
                revoked = await asyncio.to_thread(
                    repo.revoke_family_by_session,
                    session_id=claims.session_id,
                    client_scope=claims.client_scope,
                    now=now,
                )
            except AuthStorageUnavailableError:
                raise
            except Exception as exc:
                raise AuthStorageUnavailableError("Unable to revoke session.") from exc

    if refresh_token and refresh_token.strip():
        try:
            ref_revoked = await asyncio.to_thread(
                repo.revoke_family_by_refresh_hash,
                refresh_hash=hash_refresh_token(refresh_token.strip()),
                now=now,
            )
        except AuthStorageUnavailableError:
            raise
        except Exception as exc:
            raise AuthStorageUnavailableError("Unable to revoke session.") from exc
        revoked = revoked or ref_revoked

    logger.info("auth_session_logout revoked=%s", str(revoked).lower())
    return revoked
