"""Persistent, client-scoped analysis report storage backed by Neon PostgreSQL.

Design guarantees:
- Uses parameterized SQL via `psycopg` v3 (binary wheel compatible with Python 3.14).
- Never logs `DATABASE_URL`, credentials, raw messages, raw URLs, or OCR text.
- Enforces strict `client_scope` (X-Client-Id UUID) isolation on every query and delete.
- Redacts OTPs, passwords, PINs, CVVs, Aadhaar/PAN, card numbers, and URL query strings
  BEFORE persistence; never stores raw screenshot image bytes.
- Non-fatal auto-save: analysis endpoints still return 200 OK if DB is unset or down.
- Testable without an external DB via `set_report_repository()` / `InMemoryReportRepository`.
"""

import asyncio
import logging
import math
import os
import threading
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Protocol

from app.models.schemas import (
    AnalysisProvider,
    AnalysisType,
    LanguageCode,
    MessageAnalysisResponse,
    ReportDetailResponse,
    ReportListResponse,
    ReportSummaryItem,
    ReportSummaryResponse,
    RiskLevel,
    ScreenshotAnalysisResponse,
    UrlAction,
    UrlAnalysisResponse,
)
from app.utils.redaction import redact_sensitive_text, sanitize_url_for_storage

logger = logging.getLogger(__name__)

_CONNECT_TIMEOUT_SECONDS = 10
MIN_RETENTION_DAYS = 7
MAX_RETENTION_DAYS = 365
_EMPTY_OCR_SUMMARY = "Screenshot (no readable text extracted)"
_SCHEMA_STATEMENTS: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS analysis_reports (
        id                           UUID PRIMARY KEY,
        client_scope                 TEXT NOT NULL,
        analysis_type                TEXT NOT NULL CHECK (analysis_type IN ('message', 'screenshot', 'url')),
        created_at                   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        risk_level                   TEXT,
        risk_score                   INTEGER CHECK (risk_score IS NULL OR (risk_score BETWEEN 0 AND 100)),
        url_action                   TEXT,
        target_summary               TEXT NOT NULL DEFAULT '',
        normalized_host              TEXT,
        scheme                       TEXT,
        has_query_params             BOOLEAN NOT NULL DEFAULT FALSE,
        filename                     TEXT,
        content_type                 TEXT,
        file_size_bytes              INTEGER,
        detected_language            TEXT,
        is_romanized                 BOOLEAN NOT NULL DEFAULT FALSE,
        detected_languages           JSONB NOT NULL DEFAULT '[]'::jsonb,
        analysis_provider            TEXT,
        is_fallback                  BOOLEAN NOT NULL DEFAULT FALSE,
        explanation                  TEXT NOT NULL,
        suspicious_indicators        JSONB NOT NULL DEFAULT '[]'::jsonb,
        confirmed_threats            JSONB NOT NULL DEFAULT '[]'::jsonb,
        suspicious_characteristics   JSONB NOT NULL DEFAULT '[]'::jsonb,
        informational_observations   JSONB NOT NULL DEFAULT '[]'::jsonb,
        recommended_actions          JSONB NOT NULL DEFAULT '[]'::jsonb,
        disclaimer                   TEXT NOT NULL
    )
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_reports_created_at
        ON analysis_reports (created_at DESC)
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_reports_scope_type_risk_created
        ON analysis_reports (client_scope, analysis_type, risk_level, created_at DESC)
    """,
)


class ReportStorageUnavailableError(Exception):
    """Raised when persistent report storage is unconfigured or unreachable."""


class InvalidClientIdError(ValueError):
    """Raised when X-Client-Id is missing or not a valid UUID."""


@dataclass(frozen=True)
class ReportRecord:
    """Internal sanitized report record passed to repository implementations."""

    id: str
    client_scope: str
    analysis_type: AnalysisType
    created_at: datetime
    risk_level: RiskLevel | None
    risk_score: int | None
    url_action: UrlAction | None
    target_summary: str
    normalized_host: str | None = None
    scheme: str | None = None
    has_query_params: bool = False
    filename: str | None = None
    content_type: str | None = None
    file_size_bytes: int | None = None
    detected_language: LanguageCode | None = None
    is_romanized: bool = False
    detected_languages: list[LanguageCode] = field(default_factory=list)
    analysis_provider: AnalysisProvider | None = None
    is_fallback: bool = False
    explanation: str = ""
    suspicious_indicators: list[str] = field(default_factory=list)
    confirmed_threats: list[str] = field(default_factory=list)
    suspicious_characteristics: list[str] = field(default_factory=list)
    informational_observations: list[str] = field(default_factory=list)
    recommended_actions: list[str] = field(default_factory=list)
    disclaimer: str = ""


class ReportRepository(Protocol):
    """Storage abstraction for saved analysis reports."""

    def ensure_schema(self) -> None: ...
    def save(self, record: ReportRecord) -> str: ...
    def list_reports(
        self,
        *,
        client_scope: str,
        analysis_type: AnalysisType | None,
        risk_level: RiskLevel | None,
        page: int,
        page_size: int,
    ) -> tuple[list[ReportSummaryItem], int]: ...
    def get_report(self, *, client_scope: str, report_id: str) -> ReportDetailResponse | None: ...
    def delete_report(self, *, client_scope: str, report_id: str) -> bool: ...
    def delete_all_for_client(self, *, client_scope: str) -> int: ...
    def purge_expired_reports(self, *, retention_days: int) -> int: ...
    def get_summary(
        self,
        *,
        client_scope: str,
        analysis_type: AnalysisType | None,
    ) -> ReportSummaryResponse: ...


def validate_client_id(raw: str | None) -> str | None:
    """Validate optional X-Client-Id header as canonical UUID string."""
    if raw is None:
        return None
    cleaned = raw.strip()
    if not cleaned:
        return None
    try:
        return str(uuid.UUID(cleaned))
    except ValueError as exc:
        raise InvalidClientIdError("X-Client-Id must be a valid UUID.") from exc


def is_reports_enabled() -> bool:
    raw = os.getenv("REPORTS_ENABLED", "true").strip().lower()
    return raw not in {"0", "false", "no", "off"}


def get_database_url() -> str | None:
    raw = os.getenv("DATABASE_URL", "").strip()
    if not raw:
        return None
    if not raw.startswith(("postgresql://", "postgres://")):
        logger.warning("Ignoring DATABASE_URL with unsupported scheme (expected postgresql://).")
        return None
    from urllib.parse import parse_qs, urlsplit

    try:
        parsed = urlsplit(raw)
        host = (parsed.hostname or "").lower()
        ssl_values = [v.lower() for v in parse_qs(parsed.query).get("sslmode", ())]
        is_local = host in {"localhost", "127.0.0.1", "::1"}
        if not is_local and ("disable" in ssl_values or "allow" in ssl_values):
            logger.warning("DATABASE_URL specifies a non-strict sslmode for a non-local host.")
    except ValueError:
        logger.warning("Ignoring malformed DATABASE_URL value.")
        return None
    return raw


def get_report_retention_days() -> int:
    """Read optional REPORT_RETENTION_DAYS (default 0 = disabled; valid active range 7..365)."""
    raw = os.getenv("REPORT_RETENTION_DAYS", "0").strip()
    if not raw:
        return 0
    try:
        days = int(raw)
    except ValueError:
        logger.warning("Invalid REPORT_RETENTION_DAYS configuration; retention cleanup disabled.")
        return 0
    if days == 0:
        return 0
    if days < MIN_RETENTION_DAYS or days > MAX_RETENTION_DAYS:
        logger.warning(
            "REPORT_RETENTION_DAYS out of supported range (%d..%d); retention cleanup disabled.",
            MIN_RETENTION_DAYS,
            MAX_RETENTION_DAYS,
        )
        return 0
    return days


def _record_to_summary(record: ReportRecord) -> ReportSummaryItem:
    return ReportSummaryItem(
        id=record.id,
        analysis_type=record.analysis_type,
        created_at=record.created_at,
        risk_level=record.risk_level,
        risk_score=record.risk_score,
        url_action=record.url_action,
        target_summary=record.target_summary,
        detected_language=record.detected_language,
        analysis_provider=record.analysis_provider,
        is_fallback=record.is_fallback,
    )


def _record_to_detail(record: ReportRecord) -> ReportDetailResponse:
    return ReportDetailResponse(
        success=True,
        id=record.id,
        analysis_type=record.analysis_type,
        created_at=record.created_at,
        risk_level=record.risk_level,
        risk_score=record.risk_score,
        url_action=record.url_action,
        target_summary=record.target_summary,
        normalized_host=record.normalized_host,
        scheme=record.scheme,
        has_query_params=record.has_query_params,
        filename=record.filename,
        content_type=record.content_type,
        file_size_bytes=record.file_size_bytes,
        detected_language=record.detected_language,
        is_romanized=record.is_romanized,
        detected_languages=list(record.detected_languages),
        analysis_provider=record.analysis_provider,
        is_fallback=record.is_fallback,
        explanation=record.explanation,
        suspicious_indicators=list(record.suspicious_indicators),
        confirmed_threats=list(record.confirmed_threats),
        suspicious_characteristics=list(record.suspicious_characteristics),
        informational_observations=list(record.informational_observations),
        recommended_actions=list(record.recommended_actions),
        disclaimer=record.disclaimer,
    )


class PostgresReportRepository:
    """Neon PostgreSQL repository using parameterized psycopg v3 queries."""

    def __init__(self, database_url: str) -> None:
        self._database_url = database_url
        self._schema_ready = False
        self._schema_lock = threading.Lock()

    def _connect(self):
        try:
            import psycopg
        except ImportError as exc:
            raise ReportStorageUnavailableError("psycopg driver is not installed.") from exc
        try:
            return psycopg.connect(self._database_url, connect_timeout=_CONNECT_TIMEOUT_SECONDS)
        except Exception as exc:
            raise ReportStorageUnavailableError("Unable to connect to report database.") from exc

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

    def save(self, record: ReportRecord) -> str:
        from psycopg.types.json import Jsonb

        self.ensure_schema()
        sql = """
            INSERT INTO analysis_reports (
                id, client_scope, analysis_type, created_at,
                risk_level, risk_score, url_action,
                target_summary, normalized_host, scheme, has_query_params,
                filename, content_type, file_size_bytes,
                detected_language, is_romanized, detected_languages,
                analysis_provider, is_fallback,
                explanation, suspicious_indicators, confirmed_threats,
                suspicious_characteristics, informational_observations,
                recommended_actions, disclaimer
            ) VALUES (
                %s, %s, %s, %s,
                %s, %s, %s,
                %s, %s, %s, %s,
                %s, %s, %s,
                %s, %s, %s,
                %s, %s,
                %s, %s, %s,
                %s, %s,
                %s, %s
            )
        """
        params = (
            record.id,
            record.client_scope,
            record.analysis_type.value,
            record.created_at,
            record.risk_level.value if record.risk_level else None,
            record.risk_score,
            record.url_action.value if record.url_action else None,
            record.target_summary,
            record.normalized_host,
            record.scheme,
            record.has_query_params,
            record.filename,
            record.content_type,
            record.file_size_bytes,
            record.detected_language.value if record.detected_language else None,
            record.is_romanized,
            Jsonb([lang.value for lang in record.detected_languages]),
            record.analysis_provider.value if record.analysis_provider else None,
            record.is_fallback,
            record.explanation,
            Jsonb(record.suspicious_indicators),
            Jsonb(record.confirmed_threats),
            Jsonb(record.suspicious_characteristics),
            Jsonb(record.informational_observations),
            Jsonb(record.recommended_actions),
            record.disclaimer,
        )
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(sql, params)
            conn.commit()
        return record.id

    def list_reports(
        self,
        *,
        client_scope: str,
        analysis_type: AnalysisType | None,
        risk_level: RiskLevel | None,
        page: int,
        page_size: int,
    ) -> tuple[list[ReportSummaryItem], int]:
        self.ensure_schema()
        conditions = ["client_scope = %s"]
        params: list[object] = [client_scope]
        if analysis_type is not None:
            conditions.append("analysis_type = %s")
            params.append(analysis_type.value)
        if risk_level is not None:
            conditions.append("risk_level = %s")
            params.append(risk_level.value)

        where_clause = " AND ".join(conditions)
        offset = (page - 1) * page_size

        count_sql = f"SELECT COUNT(*) FROM analysis_reports WHERE {where_clause}"
        select_sql = (
            "SELECT id, analysis_type, created_at, risk_level, risk_score, url_action, "
            "target_summary, detected_language, analysis_provider, is_fallback "
            f"FROM analysis_reports WHERE {where_clause} "
            "ORDER BY created_at DESC LIMIT %s OFFSET %s"
        )

        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(count_sql, tuple(params))
                total = int(cur.fetchone()[0])
                cur.execute(select_sql, tuple(params) + (page_size, offset))
                rows = cur.fetchall()

        items = [
            ReportSummaryItem(
                id=str(row[0]),
                analysis_type=AnalysisType(row[1]),
                created_at=row[2],
                risk_level=RiskLevel(row[3]) if row[3] else None,
                risk_score=row[4],
                url_action=UrlAction(row[5]) if row[5] else None,
                target_summary=row[6],
                detected_language=LanguageCode(row[7]) if row[7] else None,
                analysis_provider=AnalysisProvider(row[8]) if row[8] else None,
                is_fallback=bool(row[9]),
            )
            for row in rows
        ]
        return items, total

    def get_report(self, *, client_scope: str, report_id: str) -> ReportDetailResponse | None:
        self.ensure_schema()
        sql = """
            SELECT
                id, analysis_type, created_at, risk_level, risk_score, url_action,
                target_summary, normalized_host, scheme, has_query_params,
                filename, content_type, file_size_bytes,
                detected_language, is_romanized, detected_languages,
                analysis_provider, is_fallback,
                explanation, suspicious_indicators, confirmed_threats,
                suspicious_characteristics, informational_observations,
                recommended_actions, disclaimer
            FROM analysis_reports
            WHERE client_scope = %s AND id = %s
        """
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(sql, (client_scope, report_id))
                row = cur.fetchone()
        if row is None:
            return None

        return ReportDetailResponse(
            success=True,
            id=str(row[0]),
            analysis_type=AnalysisType(row[1]),
            created_at=row[2],
            risk_level=RiskLevel(row[3]) if row[3] else None,
            risk_score=row[4],
            url_action=UrlAction(row[5]) if row[5] else None,
            target_summary=row[6],
            normalized_host=row[7],
            scheme=row[8],
            has_query_params=bool(row[9]),
            filename=row[10],
            content_type=row[11],
            file_size_bytes=row[12],
            detected_language=LanguageCode(row[13]) if row[13] else None,
            is_romanized=bool(row[14]),
            detected_languages=[LanguageCode(x) for x in (row[15] or [])],
            analysis_provider=AnalysisProvider(row[16]) if row[16] else None,
            is_fallback=bool(row[17]),
            explanation=row[18],
            suspicious_indicators=list(row[19] or []),
            confirmed_threats=list(row[20] or []),
            suspicious_characteristics=list(row[21] or []),
            informational_observations=list(row[22] or []),
            recommended_actions=list(row[23] or []),
            disclaimer=row[24],
        )

    def delete_report(self, *, client_scope: str, report_id: str) -> bool:
        self.ensure_schema()
        sql = "DELETE FROM analysis_reports WHERE client_scope = %s AND id = %s"
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(sql, (client_scope, report_id))
                deleted = cur.rowcount > 0
            conn.commit()
        return deleted

    def delete_all_for_client(self, *, client_scope: str) -> int:
        self.ensure_schema()
        sql = "DELETE FROM analysis_reports WHERE client_scope = %s"
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(sql, (client_scope,))
                deleted_count = max(0, int(cur.rowcount or 0))
            conn.commit()
        return deleted_count

    def purge_expired_reports(self, *, retention_days: int) -> int:
        if retention_days <= 0:
            return 0
        self.ensure_schema()
        sql = "DELETE FROM analysis_reports WHERE created_at < NOW() - make_interval(days => %s)"
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(sql, (retention_days,))
                deleted_count = max(0, int(cur.rowcount or 0))
            conn.commit()
        return deleted_count

    def get_summary(
        self,
        *,
        client_scope: str,
        analysis_type: AnalysisType | None,
    ) -> ReportSummaryResponse:
        self.ensure_schema()
        conditions = ["client_scope = %s"]
        params: list[object] = [client_scope]
        if analysis_type is not None:
            conditions.append("analysis_type = %s")
            params.append(analysis_type.value)
        where_clause = " AND ".join(conditions)

        by_type = {t.value: 0 for t in AnalysisType}
        by_risk = {r.value: 0 for r in RiskLevel}
        by_risk["unclassified"] = 0

        type_sql = f"SELECT analysis_type, COUNT(*) FROM analysis_reports WHERE {where_clause} GROUP BY analysis_type"
        risk_sql = f"SELECT risk_level, COUNT(*) FROM analysis_reports WHERE {where_clause} GROUP BY risk_level"
        avg_sql = f"SELECT AVG(risk_score) FROM analysis_reports WHERE {where_clause}"

        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(type_sql, tuple(params))
                type_rows = cur.fetchall()
                cur.execute(risk_sql, tuple(params))
                risk_rows = cur.fetchall()
                cur.execute(avg_sql, tuple(params))
                avg_row = cur.fetchone()

        total = 0
        for t_val, count in type_rows:
            by_type[t_val] = int(count)
            total += int(count)
        for r_val, count in risk_rows:
            key = r_val if r_val in by_risk else "unclassified"
            by_risk[key] = int(count)
        average_risk_score = (
            round(float(avg_row[0]), 1)
            if avg_row and avg_row[0] is not None
            else None
        )

        return ReportSummaryResponse(
            success=True,
            total_reports=total,
            by_type=by_type,
            by_risk_level=by_risk,
            average_risk_score=average_risk_score,
        )


class InMemoryReportRepository:
    """Thread-safe in-memory repository used strictly for unit and API tests."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._records: dict[str, ReportRecord] = {}

    def ensure_schema(self) -> None:
        return None

    def save(self, record: ReportRecord) -> str:
        with self._lock:
            self._records[record.id] = record
        return record.id

    def list_reports(
        self,
        *,
        client_scope: str,
        analysis_type: AnalysisType | None,
        risk_level: RiskLevel | None,
        page: int,
        page_size: int,
    ) -> tuple[list[ReportSummaryItem], int]:
        with self._lock:
            filtered = [
                r
                for r in self._records.values()
                if r.client_scope == client_scope
                and (analysis_type is None or r.analysis_type == analysis_type)
                and (risk_level is None or r.risk_level == risk_level)
            ]
        filtered.sort(key=lambda r: r.created_at, reverse=True)
        total = len(filtered)
        start = (page - 1) * page_size
        page_items = [_record_to_summary(r) for r in filtered[start : start + page_size]]
        return page_items, total

    def get_report(self, *, client_scope: str, report_id: str) -> ReportDetailResponse | None:
        with self._lock:
            record = self._records.get(report_id)
        if record is None or record.client_scope != client_scope:
            return None
        return _record_to_detail(record)

    def delete_report(self, *, client_scope: str, report_id: str) -> bool:
        with self._lock:
            record = self._records.get(report_id)
            if record is None or record.client_scope != client_scope:
                return False
            del self._records[report_id]
            return True

    def delete_all_for_client(self, *, client_scope: str) -> int:
        with self._lock:
            to_delete = [rid for rid, rec in self._records.items() if rec.client_scope == client_scope]
            for rid in to_delete:
                del self._records[rid]
            return len(to_delete)

    def purge_expired_reports(self, *, retention_days: int) -> int:
        if retention_days <= 0:
            return 0
        from datetime import timedelta

        cutoff = datetime.now(timezone.utc) - timedelta(days=retention_days)
        with self._lock:
            expired = [rid for rid, rec in self._records.items() if rec.created_at < cutoff]
            for rid in expired:
                del self._records[rid]
            return len(expired)

    def get_summary(
        self,
        *,
        client_scope: str,
        analysis_type: AnalysisType | None,
    ) -> ReportSummaryResponse:
        with self._lock:
            filtered = [
                r
                for r in self._records.values()
                if r.client_scope == client_scope
                and (analysis_type is None or r.analysis_type == analysis_type)
            ]
        by_type = {t.value: 0 for t in AnalysisType}
        by_risk = {r.value: 0 for r in RiskLevel}
        by_risk["unclassified"] = 0
        scores: list[int] = []
        for rec in filtered:
            by_type[rec.analysis_type.value] += 1
            key = rec.risk_level.value if rec.risk_level is not None else "unclassified"
            by_risk[key] += 1
            if rec.risk_score is not None:
                scores.append(rec.risk_score)
        average_risk_score = round(sum(scores) / len(scores), 1) if scores else None
        return ReportSummaryResponse(
            success=True,
            total_reports=len(filtered),
            by_type=by_type,
            by_risk_level=by_risk,
            average_risk_score=average_risk_score,
        )

    def raw_records_for_test(self) -> list[ReportRecord]:
        with self._lock:
            return list(self._records.values())


_repo_lock = threading.Lock()
_override_repo: ReportRepository | None = None
_default_pg_repo: PostgresReportRepository | None = None
_default_pg_url: str | None = None


def set_report_repository(repo: ReportRepository | None) -> None:
    """Inject a test repository override (pass None to restore default config)."""
    global _override_repo
    with _repo_lock:
        _override_repo = repo


def get_report_repository() -> ReportRepository | None:
    """Return active repository or None when disabled / DATABASE_URL is unset."""
    global _default_pg_repo, _default_pg_url
    with _repo_lock:
        if _override_repo is not None:
            return _override_repo
        if not is_reports_enabled():
            return None
        db_url = get_database_url()
        if db_url is None:
            return None
        if _default_pg_repo is None or _default_pg_url != db_url:
            _default_pg_repo = PostgresReportRepository(db_url)
            _default_pg_url = db_url
        return _default_pg_repo


def is_database_configured() -> bool:
    """Report whether persistent storage is configured without exposing credentials."""
    return _override_repo is not None or (is_reports_enabled() and get_database_url() is not None)


async def run_retention_cleanup_if_enabled() -> int:
    """Purge expired reports only when REPORT_RETENTION_DAYS is explicitly set (> 0).

    Non-blocking and non-fatal: logs only the integer deletion count and generic status.
    """
    retention_days = get_report_retention_days()
    if retention_days <= 0:
        return 0
    repo = get_report_repository()
    if repo is None:
        return 0
    try:
        deleted_count = await asyncio.to_thread(
            repo.purge_expired_reports,
            retention_days=retention_days,
        )
        logger.info("Report retention cleanup completed (deleted=%d).", deleted_count)
        return deleted_count
    except Exception:
        logger.warning("Report retention cleanup failed; continuing without interrupting service.")
        return 0


async def init_report_storage() -> None:
    """Idempotently create DB schema at startup without blocking app boot on failure."""
    repo = get_report_repository()
    if repo is None:
        return
    try:
        await asyncio.to_thread(repo.ensure_schema)
        logger.info("Report storage schema initialized.")
    except Exception:
        logger.warning("Report storage unavailable at startup; analysis endpoints will run without persistence.")
        return
    await run_retention_cleanup_if_enabled()


async def _try_save(record: ReportRecord) -> str | None:
    repo = get_report_repository()
    if repo is None:
        return None
    try:
        saved_id = await asyncio.to_thread(repo.save, record)
        logger.info("report_saved type=%s risk=%s", record.analysis_type.value, record.risk_level.value if record.risk_level else "none")
        return saved_id
    except Exception:
        logger.warning("Failed to save %s report; returning analysis without report_id.", record.analysis_type.value)
        return None


def _redact_list(items: list[str], *, max_length: int = 500) -> list[str]:
    """Redact sensitive values from every string inside a persisted evidence/action list."""
    return [redact_sensitive_text(item, max_length=max_length) for item in items]


async def save_message_report(
    *,
    client_scope: str | None,
    raw_message: str,
    response: MessageAnalysisResponse,
) -> str | None:
    """Persist a redacted message analysis result when client_scope is provided."""
    if not client_scope:
        return None
    record = ReportRecord(
        id=str(uuid.uuid4()),
        client_scope=client_scope,
        analysis_type=AnalysisType.MESSAGE,
        created_at=datetime.now(timezone.utc),
        risk_level=response.risk_level,
        risk_score=response.risk_score,
        url_action=None,
        target_summary=redact_sensitive_text(raw_message),
        detected_language=response.detected_language,
        is_romanized=response.is_romanized,
        detected_languages=list(response.detected_languages),
        analysis_provider=response.analysis_provider,
        is_fallback=response.is_fallback,
        explanation=redact_sensitive_text(response.explanation, max_length=1000),
        suspicious_indicators=_redact_list(response.suspicious_indicators),
        confirmed_threats=_redact_list(response.confirmed_threats),
        suspicious_characteristics=_redact_list(response.suspicious_characteristics),
        informational_observations=_redact_list(response.informational_observations),
        recommended_actions=_redact_list(response.recommended_actions),
        disclaimer=response.disclaimer,
    )
    return await _try_save(record)


async def save_screenshot_report(
    *,
    client_scope: str | None,
    response: ScreenshotAnalysisResponse,
) -> str | None:
    """Persist redacted screenshot OCR metadata/summary without ever saving image bytes."""
    if not client_scope:
        return None
    summary = (
        redact_sensitive_text(response.extracted_text)
        if response.extracted_text.strip()
        else _EMPTY_OCR_SUMMARY
    )
    record = ReportRecord(
        id=str(uuid.uuid4()),
        client_scope=client_scope,
        analysis_type=AnalysisType.SCREENSHOT,
        created_at=datetime.now(timezone.utc),
        risk_level=response.risk_level,
        risk_score=response.risk_score,
        url_action=None,
        target_summary=summary,
        filename=response.filename,
        content_type=response.content_type,
        file_size_bytes=response.file_size_bytes,
        detected_language=response.detected_language,
        is_romanized=response.is_romanized,
        detected_languages=list(response.detected_languages),
        analysis_provider=response.analysis_provider,
        is_fallback=response.is_fallback,
        explanation=redact_sensitive_text(response.explanation, max_length=1000),
        suspicious_indicators=_redact_list(response.suspicious_indicators),
        confirmed_threats=_redact_list(response.confirmed_threats),
        suspicious_characteristics=_redact_list(response.suspicious_characteristics),
        informational_observations=_redact_list(response.informational_observations),
        recommended_actions=_redact_list(response.recommended_actions),
        disclaimer=response.disclaimer,
    )
    return await _try_save(record)


async def save_url_report(
    *,
    client_scope: str | None,
    response: UrlAnalysisResponse,
) -> str | None:
    """Persist a sanitized URL scan verdict (never stores query values/fragments/userinfo)."""
    if not client_scope:
        return None
    safe_url = sanitize_url_for_storage(response.sanitized_url)
    record = ReportRecord(
        id=str(uuid.uuid4()),
        client_scope=client_scope,
        analysis_type=AnalysisType.URL,
        created_at=datetime.now(timezone.utc),
        risk_level=response.risk_level,
        risk_score=response.risk_score,
        url_action=response.action,
        target_summary=redact_sensitive_text(safe_url),
        normalized_host=response.normalized_host,
        scheme=response.scheme,
        has_query_params=response.has_query_params,
        analysis_provider=response.analysis_provider,
        is_fallback=response.is_fallback,
        explanation=redact_sensitive_text(response.explanation, max_length=1000),
        suspicious_indicators=_redact_list(response.suspicious_indicators),
        confirmed_threats=_redact_list(response.confirmed_threats),
        suspicious_characteristics=_redact_list(response.suspicious_characteristics),
        informational_observations=_redact_list(response.informational_observations),
        recommended_actions=_redact_list(response.recommended_actions),
        disclaimer=response.disclaimer,
    )
    return await _try_save(record)


async def list_client_reports(
    *,
    client_scope: str,
    analysis_type: AnalysisType | None = None,
    risk_level: RiskLevel | None = None,
    page: int = 1,
    page_size: int = 20,
) -> ReportListResponse:
    repo = get_report_repository()
    if repo is None:
        raise ReportStorageUnavailableError("Report storage is not configured.")
    try:
        items, total = await asyncio.to_thread(
            repo.list_reports,
            client_scope=client_scope,
            analysis_type=analysis_type,
            risk_level=risk_level,
            page=page,
            page_size=page_size,
        )
    except ReportStorageUnavailableError:
        raise
    except Exception as exc:
        raise ReportStorageUnavailableError("Unable to load reports.") from exc

    total_pages = math.ceil(total / page_size) if total > 0 else 0
    return ReportListResponse(
        success=True,
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


async def get_client_report(*, client_scope: str, report_id: str) -> ReportDetailResponse | None:
    repo = get_report_repository()
    if repo is None:
        raise ReportStorageUnavailableError("Report storage is not configured.")
    try:
        return await asyncio.to_thread(repo.get_report, client_scope=client_scope, report_id=report_id)
    except ReportStorageUnavailableError:
        raise
    except Exception as exc:
        raise ReportStorageUnavailableError("Unable to load report.") from exc


async def delete_client_report(*, client_scope: str, report_id: str) -> bool:
    repo = get_report_repository()
    if repo is None:
        raise ReportStorageUnavailableError("Report storage is not configured.")
    try:
        return await asyncio.to_thread(repo.delete_report, client_scope=client_scope, report_id=report_id)
    except ReportStorageUnavailableError:
        raise
    except Exception as exc:
        raise ReportStorageUnavailableError("Unable to delete report.") from exc


async def delete_all_client_reports(*, client_scope: str) -> int:
    repo = get_report_repository()
    if repo is None:
        raise ReportStorageUnavailableError("Report storage is not configured.")
    try:
        deleted_count = await asyncio.to_thread(repo.delete_all_for_client, client_scope=client_scope)
        logger.info("bulk_report_delete completed (deleted=%d).", deleted_count)
        return deleted_count
    except ReportStorageUnavailableError:
        raise
    except Exception as exc:
        raise ReportStorageUnavailableError("Unable to delete reports.") from exc


async def get_client_summary(
    *,
    client_scope: str,
    analysis_type: AnalysisType | None = None,
) -> ReportSummaryResponse:
    repo = get_report_repository()
    if repo is None:
        raise ReportStorageUnavailableError("Report storage is not configured.")
    try:
        return await asyncio.to_thread(
            repo.get_summary,
            client_scope=client_scope,
            analysis_type=analysis_type,
        )
    except ReportStorageUnavailableError:
        raise
    except Exception as exc:
        raise ReportStorageUnavailableError("Unable to load report summary.") from exc
