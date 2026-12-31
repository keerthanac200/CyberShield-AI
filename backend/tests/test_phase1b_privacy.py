"""Comprehensive tests for Phase 1B Backend Privacy Hardening."""

import asyncio
import io
import logging
import os
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from app.models.schemas import (
    AnalysisProvider,
    AnalysisType,
    MessageAnalysisResponse,
    RiskLevel,
)
from app.services import report_service
from app.services.auth_service import set_session_repository
from app.services.report_service import (
    InMemoryReportRepository,
    PostgresReportRepository,
    ReportRecord,
    get_report_retention_days,
    run_retention_cleanup_if_enabled,
)
from app.utils.redaction import redact_sensitive_text
from tests.auth_test_helpers import mint_bearer_headers, setup_test_auth_env

_CLIENT_A = str(uuid.uuid4())
_CLIENT_B = str(uuid.uuid4())


def _make_png_bytes() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (64, 32), color=(255, 255, 255)).save(buf, format="PNG")
    return buf.getvalue()


def _make_record(client_scope: str, *, age_days: int = 0, summary: str = "safe") -> ReportRecord:
    return ReportRecord(
        id=str(uuid.uuid4()),
        client_scope=client_scope,
        analysis_type=AnalysisType.MESSAGE,
        created_at=datetime.now(timezone.utc) - timedelta(days=age_days),
        risk_level=RiskLevel.LOW,
        risk_score=0,
        url_action=None,
        target_summary=summary,
        explanation="Explanation",
        disclaimer="Disclaimer",
    )


class TestPhase1BDatabaseRedaction(unittest.TestCase):
    """A. Database redaction reuses hardened Phase 1A pipeline across all persisted text fields."""

    def setUp(self) -> None:
        from app.utils.rate_limit import reset_rate_limiter

        reset_rate_limiter()
        self.repo = InMemoryReportRepository()
        self.sess_repo = setup_test_auth_env()
        report_service.set_report_repository(self.repo)
        self.client = TestClient(app)

    def tearDown(self) -> None:
        report_service.set_report_repository(None)
        set_session_repository(None)

    def test_redact_sensitive_text_covers_all_phase1a_secret_categories(self) -> None:
        jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyMTIzIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6y"
        raw = (
            "Call +91 98765 43210, 91-9123456789, 09876543211, or 9988776655. "
            "Email bob@bank.co.in, pay scammer@okaxis or 9876543210@ybl. "
            "pan is abcde1234f, PAN ZYXWV9876A, Aadhaar 2345 6789 0123, A/C 1234567890123. "
            "OTP code is 482913, UPI PIN 7766, MPIN=4321, CVV 321. "
            'password="My,Secret;Pass 1!"\nपासवर्ड: HindPass!99\n'
            f"Bearer tok_live_abc12345 token=abc session=s1 sid=x auth=y cookie=c1 {jwt} "
            "AIzaSyDummyKeyForUnitTestsOnly0123456789 "
            "evil-kyc.xyz/login?tok=SECRET_Q "
            "https://user:pw@bank.example/reset/9f8e7d6c5b4a3210fedcba9876543210/john@example.com;jsessionid=SID99?a=1#frag"
        )
        redacted = redact_sensitive_text(raw, max_length=2000)

        for secret in (
            "98765 43210",
            "9123456789",
            "09876543211",
            "9988776655",
            "bob@bank.co.in",
            "scammer@okaxis",
            "9876543210@ybl",
            "abcde1234f",
            "ZYXWV9876A",
            "2345 6789 0123",
            "1234567890123",
            "482913",
            "7766",
            "4321",
            "321",
            "My,Secret;Pass 1!",
            "HindPass!99",
            "tok_live_abc12345",
            "token=abc",
            "session=s1",
            "sid=x",
            "auth=y",
            "cookie=c1",
            jwt,
            "AIzaSyDummyKeyForUnitTestsOnly0123456789",
            "SECRET_Q",
            "user:pw",
            "9f8e7d6c5b4a3210fedcba9876543210",
            "john@example.com",
            "SID99",
            "#frag",
        ):
            with self.subTest(secret=secret):
                self.assertNotIn(secret, redacted)

        # Single-line normalization & max_length preserved
        self.assertNotIn("\n", redacted)
        truncated = redact_sensitive_text("a" * 300, max_length=120)
        self.assertEqual(len(truncated), 120)
        self.assertTrue(truncated.endswith("…"))

    def test_persisted_fields_all_redacted_while_non_sensitive_metadata_preserved(self) -> None:
        raw_msg = (
            "Call +91 98765 43210 or pay bad@okaxis. "
            "OTP code is 482913. Email scam@evil.example. token=xyz."
        )
        msg_response = MessageAnalysisResponse(
            risk_level=RiskLevel.HIGH,
            risk_score=77,
            suspicious_indicators=["Phone +91 98765 43210 requested payment to bad@okaxis"],
            confirmed_threats=["Found token=xyz and session=S99"],
            suspicious_characteristics=["Mentions evil-kyc.xyz/login?tok=SECRET1"],
            informational_observations=["Email scam@evil.example present"],
            explanation="Indic pwd पासवर्ड: SecretIndic!99 and PAN abcde1234f detected.",
            recommended_actions=["Call 1930; do not share OTP 482913."],
            analysis_provider=AnalysisProvider.RULE_BASED,
            is_fallback=False,
            disclaimer="Disclaimer",
        )
        report_id = asyncio.run(
            report_service.save_message_report(
                client_scope=_CLIENT_A,
                raw_message=raw_msg,
                response=msg_response,
            )
        )
        self.assertIsNotNone(report_id)

        detail = self.client.get(
            f"/api/v1/reports/{report_id}",
            headers=mint_bearer_headers(self.sess_repo, _CLIENT_A),
        ).json()

        # Numeric & structural metadata preserved
        self.assertEqual(detail["id"], report_id)
        self.assertEqual(detail["analysis_type"], "message")
        self.assertEqual(detail["risk_level"], "high")
        self.assertEqual(detail["risk_score"], 77)
        self.assertIn("1930", " ".join(detail["recommended_actions"]))

        for secret in (
            "98765 43210",
            "bad@okaxis",
            "482913",
            "scam@evil.example",
            "token=xyz",
            "session=S99",
            "SECRET1",
            "SecretIndic!99",
            "abcde1234f",
        ):
            for field in (
                "target_summary",
                "explanation",
                "suspicious_indicators",
                "confirmed_threats",
                "suspicious_characteristics",
                "informational_observations",
                "recommended_actions",
            ):
                blob = " ".join(detail[field]) if isinstance(detail[field], list) else detail[field]
                self.assertNotIn(secret, blob, f"Leaked {secret} in {field}")


class TestPhase1BScreenshotFilenamePrivacy(unittest.TestCase):
    """B. Original uploaded filenames never appear in API responses, DB rows, or logs."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def setUp(self) -> None:
        from app.utils.rate_limit import reset_rate_limiter

        reset_rate_limiter()
        self.repo = InMemoryReportRepository()
        self.sess_repo = setup_test_auth_env()
        report_service.set_report_repository(self.repo)

    def tearDown(self) -> None:
        report_service.set_report_repository(None)
        set_session_repository(None)

    def test_sensitive_original_filenames_anonymized_in_response_db_and_logs(self) -> None:
        sensitive_names = [
            ("SBI_Account_9876543210.png", "9876543210", ".png"),
            ("john.doe@bank.co.in_statement.png", "john.doe", ".png"),
            ("Aadhaar_2345_6789_0123.png", "2345", ".png"),
        ]
        headers = mint_bearer_headers(self.sess_repo, _CLIENT_A)

        for orig_name, marker, ext in sensitive_names:
            with self.subTest(orig_name=orig_name):
                with patch(
                    "app.api.routes.screenshot.extract_text_from_image",
                    return_value="Sample text for scam scan",
                ), patch.dict(os.environ, {"AI_PROVIDER": "rule_based"}), self.assertLogs(
                    "app", level="INFO"
                ) as logs:
                    logging.getLogger("app").info("screenshot_test_marker")
                    resp = self.client.post(
                        "/api/v1/analyze/screenshot",
                        headers=headers,
                        files={"file": (orig_name, _make_png_bytes(), "image/png")},
                    )
                self.assertEqual(resp.status_code, 200)
                body = resp.json()
                self.assertRegex(body["filename"], rf"^screenshot_[0-9a-f]{{12}}\{ext}$")
                self.assertNotIn(marker, body["filename"])
                self.assertNotIn("SBI", body["filename"])
                self.assertNotIn("Aadhaar", body["filename"])

                detail = self.client.get(f"/api/v1/reports/{body['report_id']}", headers=headers).json()
                self.assertEqual(detail["filename"], body["filename"])
                self.assertNotIn(marker, detail["filename"])
                self.assertNotIn(marker, "\n".join(logs.output))

    def test_empty_ocr_uses_generic_summary_without_filename(self) -> None:
        headers = mint_bearer_headers(self.sess_repo, _CLIENT_A)
        with patch("app.api.routes.screenshot.extract_text_from_image", return_value=""):
            resp = self.client.post(
                "/api/v1/analyze/screenshot",
                headers=headers,
                files={"file": ("HDFC_9876543210_statement.png", _make_png_bytes(), "image/png")},
            )
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertRegex(body["filename"], r"^screenshot_[0-9a-f]{12}\.png$")
        detail = self.client.get(f"/api/v1/reports/{body['report_id']}", headers=headers).json()
        self.assertEqual(detail["target_summary"], "Screenshot (no readable text extracted)")
        self.assertNotIn("HDFC", detail["target_summary"])
        self.assertNotIn("9876543210", detail["target_summary"])
        self.assertNotIn(detail["filename"], detail["target_summary"])

    def test_invalid_extension_error_does_not_echo_original_filename(self) -> None:
        secret_name = "SBI_9876543210_secret.txt"
        resp = self.client.post(
            "/api/v1/analyze/screenshot",
            files={"file": (secret_name, b"not an image", "text/plain")},
        )
        self.assertEqual(resp.status_code, 415)
        self.assertNotIn("9876543210", resp.text)
        self.assertNotIn("SBI", resp.text)


class TestPhase1BRetentionAndBulkDelete(unittest.TestCase):
    """C & D. Configurable retention (default disabled) and client-scoped bulk deletion."""

    def setUp(self) -> None:
        from app.utils.rate_limit import reset_rate_limiter

        reset_rate_limiter()
        self.repo = InMemoryReportRepository()
        self.sess_repo = setup_test_auth_env()
        report_service.set_report_repository(self.repo)
        self.client = TestClient(app)

    def tearDown(self) -> None:
        report_service.set_report_repository(None)
        set_session_repository(None)

    def test_retention_defaults_disabled_and_invalid_values_fall_back_safely(self) -> None:
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("REPORT_RETENTION_DAYS", None)
            self.assertEqual(get_report_retention_days(), 0)

        for bad in ("abc", "-10", "3", "999"):
            with self.subTest(bad=bad), patch.dict(os.environ, {"REPORT_RETENTION_DAYS": bad}):
                with self.assertLogs("app.services.report_service", level="WARNING"):
                    self.assertEqual(get_report_retention_days(), 0)

        with patch.dict(os.environ, {"REPORT_RETENTION_DAYS": "30"}):
            self.assertEqual(get_report_retention_days(), 30)

    def test_retention_zero_deletes_nothing_and_positive_purges_only_expired(self) -> None:
        old_a = _make_record(_CLIENT_A, age_days=45, summary="old_a")
        old_b = _make_record(_CLIENT_B, age_days=40, summary="old_b")
        fresh_a = _make_record(_CLIENT_A, age_days=5, summary="fresh_a")
        for rec in (old_a, old_b, fresh_a):
            self.repo.save(rec)

        with patch.dict(os.environ, {"REPORT_RETENTION_DAYS": "0"}):
            self.assertEqual(asyncio.run(run_retention_cleanup_if_enabled()), 0)
            self.assertEqual(len(self.repo.raw_records_for_test()), 3)

        with patch.dict(os.environ, {"REPORT_RETENTION_DAYS": "30"}):
            with self.assertLogs("app.services.report_service", level="INFO") as logs:
                deleted = asyncio.run(run_retention_cleanup_if_enabled())
            self.assertEqual(deleted, 2)
            remaining = self.repo.raw_records_for_test()
            self.assertEqual(len(remaining), 1)
            self.assertEqual(remaining[0].id, fresh_a.id)
            log_text = "\n".join(logs.output)
            self.assertIn("deleted=2", log_text)
            self.assertNotIn(old_a.id, log_text)
            self.assertNotIn(_CLIENT_A, log_text)

    def test_retention_failure_at_startup_is_non_fatal(self) -> None:
        class BrokenRetentionRepo(InMemoryReportRepository):
            def purge_expired_reports(self, *, retention_days: int) -> int:
                raise RuntimeError("db error with postgres://secret")

        report_service.set_report_repository(BrokenRetentionRepo())
        with patch.dict(os.environ, {"REPORT_RETENTION_DAYS": "30"}):
            with self.assertLogs("app.services.report_service", level="WARNING") as logs:
                asyncio.run(report_service.init_report_storage())
            self.assertNotIn("postgres://secret", "\n".join(logs.output))

    def test_postgres_retention_and_bulk_delete_use_parameterized_sql(self) -> None:
        pg = PostgresReportRepository("postgresql://u:p@db.example/test?sslmode=require")
        pg._schema_ready = True
        executed: list[tuple[str, tuple]] = []

        mock_cursor = MagicMock()
        mock_cursor.__enter__.return_value = mock_cursor
        mock_cursor.execute.side_effect = lambda sql, params=(): executed.append((sql, params))
        mock_cursor.rowcount = 4
        mock_conn = MagicMock()
        mock_conn.__enter__.return_value = mock_conn
        mock_conn.cursor.return_value = mock_cursor

        with patch.object(pg, "_connect", return_value=mock_conn):
            self.assertEqual(pg.purge_expired_reports(retention_days=30), 4)
            self.assertEqual(pg.delete_all_for_client(client_scope=_CLIENT_A), 4)

        self.assertTrue(any("make_interval(days => %s)" in sql and params == (30,) for sql, params in executed))
        self.assertTrue(any("WHERE client_scope = %s" in sql and params == (_CLIENT_A,) for sql, params in executed))

    def test_bulk_delete_endpoint_scoped_idempotent_and_errors(self) -> None:
        headers_a = mint_bearer_headers(self.sess_repo, _CLIENT_A)
        headers_b = mint_bearer_headers(self.sess_repo, _CLIENT_B)

        self.repo.save(_make_record(_CLIENT_A))
        self.repo.save(_make_record(_CLIENT_A))
        self.repo.save(_make_record(_CLIENT_B))

        # Missing / legacy X-Client-Id without Bearer -> 401 Unauthorized
        self.assertEqual(self.client.delete("/api/v1/reports").status_code, 401)
        self.assertEqual(self.client.delete("/api/v1/reports", headers={"X-Client-Id": "bad"}).status_code, 401)

        # Client A deletes only their 2 reports; Client B stays intact
        with self.assertLogs("app.services.report_service", level="INFO") as logs:
            resp = self.client.delete("/api/v1/reports", headers=headers_a)
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json(), {"success": True, "deleted_count": 2})
        self.assertNotIn(_CLIENT_A, "\n".join(logs.output))
        self.assertEqual(self.client.get("/api/v1/reports", headers=headers_a).json()["total"], 0)
        self.assertEqual(self.client.get("/api/v1/reports", headers=headers_b).json()["total"], 1)

        # Idempotent retry -> 200 with deleted_count 0
        retry = self.client.delete("/api/v1/reports", headers=headers_a)
        self.assertEqual(retry.status_code, 200)
        self.assertEqual(retry.json(), {"success": True, "deleted_count": 0})

        # Storage unavailable -> 503
        class FailingRepo(InMemoryReportRepository):
            def delete_all_for_client(self, *, client_scope: str) -> int:
                raise RuntimeError("db down")

        report_service.set_report_repository(FailingRepo())
        self.assertEqual(self.client.delete("/api/v1/reports", headers=headers_b).status_code, 503)


class TestPhase1BSecurityHeadersAndLogging(unittest.TestCase):
    """F & G. Security headers, Cache-Control: no-store, CORS preflight, and safe 500 logging."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app, raise_server_exceptions=False)

    def setUp(self) -> None:
        from app.utils.rate_limit import reset_rate_limiter

        reset_rate_limiter()
        self.repo = InMemoryReportRepository()
        report_service.set_report_repository(self.repo)

    def tearDown(self) -> None:
        report_service.set_report_repository(None)

    def test_security_headers_and_no_store_on_sensitive_endpoints(self) -> None:
        health = self.client.get("/health")
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.headers.get("x-content-type-options"), "nosniff")
        self.assertEqual(health.headers.get("x-frame-options"), "DENY")
        self.assertEqual(health.headers.get("referrer-policy"), "no-referrer")

        headers = {"X-Client-Id": _CLIENT_A}
        rep = self.client.get("/api/v1/reports", headers=headers)
        self.assertEqual(rep.headers.get("cache-control"), "no-store")
        self.assertEqual(rep.headers.get("x-content-type-options"), "nosniff")

        url_resp = self.client.post("/api/v1/analyze/url", json={"url": "https://wikipedia.org/"})
        self.assertEqual(url_resp.headers.get("cache-control"), "no-store")

        with patch.dict(os.environ, {"AI_PROVIDER": "rule_based"}):
            msg_resp = self.client.post("/api/v1/analyze/message", json={"message": "hello"})
            chat_resp = self.client.post("/api/v1/chat", json={"message": "What is phishing?"})
        self.assertEqual(msg_resp.headers.get("cache-control"), "no-store")
        self.assertEqual(chat_resp.headers.get("cache-control"), "no-store")

    def test_cors_preflight_still_works_with_security_headers(self) -> None:
        resp = self.client.options(
            "/api/v1/reports",
            headers={
                "Origin": "http://localhost:5173",
                "Access-Control-Request-Method": "DELETE",
                "Access-Control-Request-Headers": "X-Client-Id",
            },
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.headers.get("access-control-allow-origin"), "http://localhost:5173")
        self.assertIn("DELETE", resp.headers.get("access-control-allow-methods", ""))
        self.assertIn("x-client-id", resp.headers.get("access-control-allow-headers", "").lower())

    def test_unhandled_exception_handler_does_not_leak_sensitive_path_or_exc_message(self) -> None:
        with patch(
            "app.api.routes.emergency.get_emergency_guidance",
            side_effect=RuntimeError("SECRET_DB_PASSWORD_LEAK"),
        ), self.assertLogs("app.main", level="ERROR") as logs:
            resp = self.client.get("/api/v1/emergency/phishing")

        self.assertEqual(resp.status_code, 500)
        self.assertNotIn("SECRET_DB_PASSWORD_LEAK", resp.text)
        joined = "\n".join(logs.output)
        self.assertIn("RuntimeError", joined)
        self.assertNotIn("SECRET_DB_PASSWORD_LEAK", joined)
        self.assertIn("/emergency/{category}", joined)


if __name__ == "__main__":
    unittest.main()
