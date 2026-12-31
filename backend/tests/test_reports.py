"""Comprehensive tests for persistent client-scoped report storage & redaction."""

import io
import os
import unittest
import uuid
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from app.models.schemas import AnalysisType, RiskLevel
from app.services import report_service
from app.services.auth_service import set_session_repository
from app.services.report_service import InMemoryReportRepository, PostgresReportRepository
from app.utils.redaction import redact_sensitive_text, sanitize_url_for_storage
from tests.auth_test_helpers import mint_bearer_headers, setup_test_auth_env

_CLIENT_A = str(uuid.uuid4())
_CLIENT_B = str(uuid.uuid4())


def _make_png_bytes() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (64, 32), color=(255, 255, 255)).save(buf, format="PNG")
    return buf.getvalue()


class TestRedactionUtilities(unittest.TestCase):
    """Verify sensitive secrets are redacted before saving to persistent storage."""

    def test_redacts_otp_pin_cvv_password_aadhaar_pan_and_card_numbers(self) -> None:
        raw = (
            "Your OTP is 482913, password: SuperSecretPassword1, MPIN=7890, CVV 321, "
            "Aadhaar 1234 5678 9012, PAN ABCDE1234F, card 4111 1111 1111 1111"
        )
        redacted = redact_sensitive_text(raw, max_length=500)
        for secret in (
            "482913",
            "SuperSecretPassword1",
            "7890",
            "321",
            "1234 5678 9012",
            "ABCDE1234F",
            "4111 1111 1111 1111",
        ):
            with self.subTest(secret=secret):
                self.assertNotIn(secret, redacted)

    def test_redacts_digits_before_otp_and_indic_secrets(self) -> None:
        self.assertNotIn("654321", redact_sensitive_text("654321 is your OTP for login"))
        self.assertNotIn("998877", redact_sensitive_text("ओटीपी 998877 किसी को न बताएं"))
        self.assertNotIn("112233", redact_sensitive_text("ಒಟಿಪಿ 112233 ಹಂಚಿಕೊಳ್ಳಬೇಡಿ"))

    def test_sanitizes_urls_removing_credentials_matrix_query_and_fragment(self) -> None:
        url = "https://user:pass@example.com/api;jsessionid=SECRET_SID/pay?otp=123456&tok=XYZ#frag"
        safe = sanitize_url_for_storage(url)
        self.assertEqual(safe, "https://example.com/api;[REDACTED]/pay?[REDACTED]")
        for secret in ("user:pass", "SECRET_SID", "123456", "XYZ", "frag"):
            self.assertNotIn(secret, safe)

    def test_truncates_long_text_safely(self) -> None:
        long_text = "x" * 400
        short = redact_sensitive_text(long_text, max_length=240)
        self.assertLessEqual(len(short), 240)
        self.assertTrue(short.endswith("…"))


class TestReportsApiAndIsolation(unittest.TestCase):
    """End-to-end API tests using InMemoryReportRepository (no external DB needed)."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def setUp(self) -> None:
        self.repo = InMemoryReportRepository()
        self.sess_repo = setup_test_auth_env()
        self.headers_a = mint_bearer_headers(self.sess_repo, _CLIENT_A)
        self.headers_b = mint_bearer_headers(self.sess_repo, _CLIENT_B)
        report_service.set_report_repository(self.repo)

    def tearDown(self) -> None:
        report_service.set_report_repository(None)
        set_session_repository(None)

    def test_auto_save_message_screenshot_and_url_with_redaction(self) -> None:
        headers = self.headers_a

        # 1. Message analysis auto-saves redacted summary (no OTP/PAN/password stored)
        with patch.dict(os.environ, {"AI_PROVIDER": "rule_based"}):
            msg_resp = self.client.post(
                "/api/v1/analyze/message",
                headers=headers,
                json={"message": "URGENT: Your account is blocked. OTP is 482913 PAN ABCDE1234F password: MyPass99"},
            )
        self.assertEqual(msg_resp.status_code, 200)
        msg_id = msg_resp.json()["report_id"]
        self.assertIsNotNone(msg_id)

        # 2. Screenshot analysis auto-saves metadata + redacted OCR snippet (no raw image bytes)
        with patch(
            "app.api.routes.screenshot.extract_text_from_image",
            return_value="Share OTP 778899 immediately at https://bit.ly/demo?token=SECRET_TOK",
        ), patch.dict(os.environ, {"AI_PROVIDER": "rule_based"}):
            scr_resp = self.client.post(
                "/api/v1/analyze/screenshot",
                headers=headers,
                files={"file": ("scam_alert.png", _make_png_bytes(), "image/png")},
            )
        self.assertEqual(scr_resp.status_code, 200)
        scr_id = scr_resp.json()["report_id"]
        self.assertIsNotNone(scr_id)

        # 3. URL analysis auto-saves sanitized URL (no query/credentials/fragment)
        url_resp = self.client.post(
            "/api/v1/analyze/url",
            headers=headers,
            json={"url": "https://user:pw@sbi-kyc-update.xyz/login;jsessionid=SID99?otp=999111#secret"},
        )
        self.assertEqual(url_resp.status_code, 200)
        url_id = url_resp.json()["report_id"]
        self.assertIsNotNone(url_id)

        # Verify persisted records contain zero sensitive values
        records = self.repo.raw_records_for_test()
        self.assertEqual(len(records), 3)
        for rec in records:
            self.assertNotIn("482913", rec.target_summary)
            self.assertNotIn("ABCDE1234F", rec.target_summary)
            self.assertNotIn("MyPass99", rec.target_summary)
            self.assertNotIn("778899", rec.target_summary)
            self.assertNotIn("SECRET_TOK", rec.target_summary)
            self.assertNotIn("user:pw", rec.target_summary)
            self.assertNotIn("SID99", rec.target_summary)
            self.assertNotIn("999111", rec.target_summary)
            self.assertNotIn("#secret", rec.target_summary)

        # Verify detail retrieval returns expected fields
        detail = self.client.get(f"/api/v1/reports/{scr_id}", headers=headers)
        self.assertEqual(detail.status_code, 200)
        d = detail.json()
        self.assertEqual(d["analysis_type"], "screenshot")
        self.assertNotIn("scam_alert", d["filename"].lower())
        self.assertRegex(d["filename"], r"^screenshot_[0-9a-f]{12}\.png$")
        self.assertEqual(d["content_type"], "image/png")
        self.assertNotIn("image_bytes", d)

        url_detail = self.client.get(f"/api/v1/reports/{url_id}", headers=headers)
        self.assertEqual(url_detail.status_code, 200)
        self.assertEqual(url_detail.json()["url_action"], "block")
        self.assertEqual(url_detail.json()["normalized_host"], "sbi-kyc-update.xyz")

    def test_screenshot_no_readable_text_still_saves_safely(self) -> None:
        headers = self.headers_a
        with patch("app.api.routes.screenshot.extract_text_from_image", return_value=""):
            resp = self.client.post(
                "/api/v1/analyze/screenshot",
                headers=headers,
                files={"file": ("blank.png", _make_png_bytes(), "image/png")},
            )
        self.assertEqual(resp.status_code, 200)
        rid = resp.json()["report_id"]
        self.assertIsNotNone(rid)

        summary = self.client.get("/api/v1/reports/summary", headers=headers).json()
        self.assertEqual(summary["total_reports"], 1)
        self.assertEqual(summary["by_risk_level"]["unclassified"], 1)

    def test_omitting_client_id_preserves_backward_compatibility(self) -> None:
        with patch.dict(os.environ, {"AI_PROVIDER": "rule_based"}):
            resp = self.client.post("/api/v1/analyze/message", json={"message": "Hello friend"})
        self.assertEqual(resp.status_code, 200)
        self.assertIsNone(resp.json()["report_id"])
        self.assertEqual(len(self.repo.raw_records_for_test()), 0)

    def test_pagination_filtering_summary_and_delete(self) -> None:
        headers = self.headers_a
        with patch.dict(os.environ, {"AI_PROVIDER": "rule_based"}):
            self.client.post("/api/v1/analyze/message", headers=headers, json={"message": "Hello!"})
            self.client.post(
                "/api/v1/analyze/message",
                headers=headers,
                json={"message": "URGENT! Share OTP, password, and bank details immediately!"},
            )
        r_url = self.client.post(
            "/api/v1/analyze/url",
            headers=headers,
            json={"url": "https://www.wikipedia.org/"},
        )
        url_id = r_url.json()["report_id"]

        page1 = self.client.get("/api/v1/reports?page=1&page_size=2", headers=headers)
        self.assertEqual(page1.status_code, 200)
        p1 = page1.json()
        self.assertEqual(p1["total"], 3)
        self.assertEqual(len(p1["items"]), 2)
        self.assertEqual(p1["total_pages"], 2)

        only_urls = self.client.get("/api/v1/reports?analysis_type=url", headers=headers).json()
        self.assertEqual(only_urls["total"], 1)
        self.assertEqual(only_urls["items"][0]["id"], url_id)

        only_low = self.client.get("/api/v1/reports?risk_level=low", headers=headers).json()
        self.assertEqual(only_low["total"], 2)

        summary = self.client.get("/api/v1/reports/summary", headers=headers).json()
        self.assertEqual(summary["total_reports"], 3)
        self.assertEqual(summary["by_type"]["message"], 2)
        self.assertEqual(summary["by_type"]["url"], 1)

        deleted = self.client.delete(f"/api/v1/reports/{url_id}", headers=headers)
        self.assertEqual(deleted.status_code, 200)
        self.assertEqual(deleted.json()["deleted_id"], url_id)

        # Deleting again or fetching returns 404
        self.assertEqual(self.client.delete(f"/api/v1/reports/{url_id}", headers=headers).status_code, 404)
        self.assertEqual(self.client.get(f"/api/v1/reports/{url_id}", headers=headers).status_code, 404)

    def test_strict_client_isolation(self) -> None:
        headers_a = self.headers_a
        headers_b = self.headers_b

        with patch.dict(os.environ, {"AI_PROVIDER": "rule_based"}):
            report_a = self.client.post(
                "/api/v1/analyze/message",
                headers=headers_a,
                json={"message": "Client A private check"},
            ).json()["report_id"]

        # Client B cannot see, summarize, read, or delete Client A's report
        self.assertEqual(self.client.get("/api/v1/reports", headers=headers_b).json()["total"], 0)
        self.assertEqual(self.client.get("/api/v1/reports/summary", headers=headers_b).json()["total_reports"], 0)
        self.assertEqual(self.client.get(f"/api/v1/reports/{report_a}", headers=headers_b).status_code, 404)
        self.assertEqual(self.client.delete(f"/api/v1/reports/{report_a}", headers=headers_b).status_code, 404)

        # Report still intact for Client A
        self.assertEqual(self.client.get(f"/api/v1/reports/{report_a}", headers=headers_a).status_code, 200)

    def test_missing_or_invalid_client_id_and_report_id_rejected(self) -> None:
        self.assertEqual(self.client.get("/api/v1/reports").status_code, 401)
        self.assertEqual(self.client.get("/api/v1/reports", headers={"X-Client-Id": "not-a-uuid"}).status_code, 401)
        self.assertEqual(
            self.client.get("/api/v1/reports/not-a-uuid", headers=self.headers_a).status_code,
            422,
        )
        # Legacy X-Client-Id without Bearer on analysis route does not save or fail analysis
        anon = self.client.post(
            "/api/v1/analyze/url",
            headers={"X-Client-Id": "invalid"},
            json={"url": "https://google.com"},
        )
        self.assertEqual(anon.status_code, 200)
        self.assertIsNone(anon.json()["report_id"])

    def test_database_unavailable_is_non_fatal_for_analysis_and_503_for_reports(self) -> None:
        class FailingRepo(InMemoryReportRepository):
            def save(self, record):
                raise RuntimeError("db down")

            def list_reports(self, **kwargs):
                raise RuntimeError("db down")

            def get_summary(self, **kwargs):
                raise RuntimeError("db down")

        report_service.set_report_repository(FailingRepo())
        headers = self.headers_a

        with patch.dict(os.environ, {"AI_PROVIDER": "rule_based"}):
            msg_resp = self.client.post("/api/v1/analyze/message", headers=headers, json={"message": "Hello"})
        self.assertEqual(msg_resp.status_code, 200)
        self.assertIsNone(msg_resp.json()["report_id"])

        url_resp = self.client.post("/api/v1/analyze/url", headers=headers, json={"url": "https://google.com"})
        self.assertEqual(url_resp.status_code, 200)
        self.assertIsNone(url_resp.json()["report_id"])

        self.assertEqual(self.client.get("/api/v1/reports", headers=headers).status_code, 503)
        self.assertEqual(self.client.get("/api/v1/reports/summary", headers=headers).status_code, 503)

        # Unconfigured DB (no DATABASE_URL)
        report_service.set_report_repository(None)
        with patch.dict(os.environ, {"DATABASE_URL": "", "REPORTS_ENABLED": "true"}):
            self.assertEqual(self.client.get("/api/v1/reports", headers=headers).status_code, 503)
            health = self.client.get("/health").json()
            self.assertFalse(health["database_configured"])

    def test_cors_preflight_allows_delete_and_client_id_header(self) -> None:
        resp = self.client.options(
            f"/api/v1/reports/{uuid.uuid4()}",
            headers={
                "Origin": "http://localhost:5173",
                "Access-Control-Request-Method": "DELETE",
                "Access-Control-Request-Headers": "X-Client-Id",
            },
        )
        self.assertEqual(resp.status_code, 200)
        self.assertIn("DELETE", resp.headers.get("access-control-allow-methods", ""))
        self.assertIn("x-client-id", resp.headers.get("access-control-allow-headers", "").lower())

    def test_postgres_repository_uses_parameterized_queries(self) -> None:
        pg = PostgresReportRepository("postgresql://u:p@db.example/test?sslmode=require")
        pg._schema_ready = True

        executed: list[tuple[str, tuple]] = []
        mock_cursor = MagicMock()
        mock_cursor.__enter__.return_value = mock_cursor
        mock_cursor.execute.side_effect = lambda sql, params=(): executed.append((sql, params))
        mock_cursor.fetchone.return_value = (0,)
        mock_cursor.fetchall.return_value = []
        mock_cursor.rowcount = 1

        mock_conn = MagicMock()
        mock_conn.__enter__.return_value = mock_conn
        mock_conn.cursor.return_value = mock_cursor

        with patch.object(pg, "_connect", return_value=mock_conn):
            pg.list_reports(
                client_scope=_CLIENT_A,
                analysis_type=AnalysisType.URL,
                risk_level=RiskLevel.HIGH,
                page=1,
                page_size=10,
            )
            deleted = pg.delete_report(client_scope=_CLIENT_A, report_id=_CLIENT_B)

        self.assertTrue(deleted)
        self.assertTrue(any("client_scope = %s" in sql and _CLIENT_A in params for sql, params in executed))
        self.assertTrue(any("DELETE FROM analysis_reports WHERE client_scope = %s AND id = %s" in sql for sql, _ in executed))

    def test_evidence_and_action_arrays_are_redacted_before_storage(self) -> None:
        from app.models.schemas import AnalysisProvider, MessageAnalysisResponse, UrlAction, UrlAnalysisResponse
        import asyncio

        headers = self.headers_a
        msg_response = MessageAnalysisResponse(
            risk_level=RiskLevel.HIGH,
            risk_score=80,
            suspicious_indicators=["Quoted OTP is 482913 from sender"],
            confirmed_threats=["Saw password: LeakPassword1 in text"],
            suspicious_characteristics=["Includes PAN ABCDE1234F"],
            informational_observations=["Mentions Aadhaar 1234 5678 9012"],
            explanation="Explanation with CVV 321.",
            recommended_actions=["Avoid clicking https://evil.example/reset?token=SECRET_ACT"],
            analysis_provider=AnalysisProvider.GEMINI,
            is_fallback=False,
            disclaimer="Disclaimer text",
        )
        url_response = UrlAnalysisResponse(
            action=UrlAction.BLOCK,
            risk_level=RiskLevel.CRITICAL,
            risk_score=90,
            scheme="https",
            normalized_host="evil.example",
            sanitized_url="https://evil.example/login",
            has_query_params=True,
            suspicious_indicators=["Indicator leaked MPIN=7890"],
            confirmed_threats=["Threat leaked OTP 654321"],
            suspicious_characteristics=["Char leaked card 4111 1111 1111 1111"],
            informational_observations=["Info leaked https://u:p@evil.example/x?k=VAL#frag"],
            explanation="Blocked.",
            recommended_actions=["Do not share password: TopSecret2"],
            analysis_provider=AnalysisProvider.GEMINI,
            is_fallback=False,
            cached=False,
            disclaimer="Disclaimer text",
        )

        msg_id = asyncio.run(
            report_service.save_message_report(
                client_scope=_CLIENT_A,
                raw_message="hello",
                response=msg_response,
            )
        )
        url_id = asyncio.run(
            report_service.save_url_report(
                client_scope=_CLIENT_A,
                response=url_response,
            )
        )
        self.assertIsNotNone(msg_id)
        self.assertIsNotNone(url_id)

        # Ensure API response objects themselves were NOT mutated.
        self.assertIn("482913", msg_response.suspicious_indicators[0])
        self.assertIn("7890", url_response.suspicious_indicators[0])

        # Ensure persisted records redact all 5 arrays across both saved reports.
        stored_msg = self.client.get(f"/api/v1/reports/{msg_id}", headers=headers).json()
        stored_url = self.client.get(f"/api/v1/reports/{url_id}", headers=headers).json()
        for payload, secrets in (
            (stored_msg, ("482913", "LeakPassword1", "ABCDE1234F", "1234 5678 9012", "321", "SECRET_ACT")),
            (stored_url, ("7890", "654321", "4111 1111 1111 1111", "u:p@", "VAL", "#frag", "TopSecret2")),
        ):
            for field in (
                "suspicious_indicators",
                "confirmed_threats",
                "suspicious_characteristics",
                "informational_observations",
                "recommended_actions",
                "explanation",
            ):
                blob = " ".join(payload[field]) if isinstance(payload[field], list) else payload[field]
                for secret in secrets:
                    self.assertNotIn(secret, blob)

    def test_nil_uuid_characterizes_current_acceptance(self) -> None:
        nil_uuid = "00000000-0000-0000-0000-000000000000"
        headers = mint_bearer_headers(self.sess_repo, nil_uuid)
        save_resp = self.client.post(
            "/api/v1/analyze/url",
            headers=headers,
            json={"url": "https://example.org"},
        )
        self.assertEqual(save_resp.status_code, 200)
        report_id = save_resp.json()["report_id"]
        self.assertIsNotNone(report_id)
        list_resp = self.client.get("/api/v1/reports", headers=headers)
        self.assertEqual(list_resp.status_code, 200)
        self.assertEqual(list_resp.json()["total"], 1)
        self.assertEqual(self.repo.raw_records_for_test()[0].client_scope, nil_uuid)

    def test_non_v4_uuids_characterize_current_acceptance(self) -> None:
        uuid_v1 = str(uuid.uuid1())
        uuid_v5 = str(uuid.uuid5(uuid.NAMESPACE_DNS, "cybershield.example"))
        for candidate in (uuid_v1, uuid_v5):
            with self.subTest(client_id=candidate):
                headers = mint_bearer_headers(self.sess_repo, candidate)
                resp = self.client.post(
                    "/api/v1/analyze/url",
                    headers=headers,
                    json={"url": "https://example.com"},
                )
                self.assertEqual(resp.status_code, 200)
                self.assertIsNotNone(resp.json()["report_id"])
                listing = self.client.get("/api/v1/reports", headers=headers)
                self.assertEqual(listing.status_code, 200)
                self.assertEqual(listing.json()["total"], 1)

    def test_uuid_canonicalization_matches_same_client_scope(self) -> None:
        saved_id = self.client.post(
            "/api/v1/analyze/url",
            headers=self.headers_a,
            json={"url": "https://wikipedia.org"},
        ).json()["report_id"]
        self.assertIsNotNone(saved_id)

        # Even uppercase/stripped legacy X-Client-Id without Bearer cannot read A's report
        for variant in (_CLIENT_A.upper(), _CLIENT_A.replace("-", ""), f"  {_CLIENT_A}  "):
            with self.subTest(variant=variant):
                self.assertEqual(
                    self.client.get("/api/v1/reports", headers={"X-Client-Id": variant}).status_code,
                    401,
                )
        # Valid Bearer token for A accesses canonical report
        self.assertEqual(self.client.get(f"/api/v1/reports/{saved_id}", headers=self.headers_a).status_code, 200)
        self.assertEqual(self.repo.raw_records_for_test()[0].client_scope, _CLIENT_A)

    def test_whitespace_only_client_id_behavior(self) -> None:
        headers = {"X-Client-Id": "   "}
        opt_resp = self.client.post(
            "/api/v1/analyze/url",
            headers=headers,
            json={"url": "https://wikipedia.org"},
        )
        self.assertEqual(opt_resp.status_code, 200)
        self.assertIsNone(opt_resp.json()["report_id"])
        self.assertEqual(len(self.repo.raw_records_for_test()), 0)

        self.assertEqual(self.client.get("/api/v1/reports", headers=headers).status_code, 401)
        self.assertEqual(self.client.get("/api/v1/reports/summary", headers=headers).status_code, 401)
        self.assertEqual(self.client.delete("/api/v1/reports", headers=headers).status_code, 401)

    def test_delete_invalid_report_id_returns_422(self) -> None:
        saved_id = self.client.post(
            "/api/v1/analyze/url",
            headers=self.headers_a,
            json={"url": "https://wikipedia.org"},
        ).json()["report_id"]
        resp = self.client.delete(
            "/api/v1/reports/not-a-uuid",
            headers=self.headers_a,
        )
        self.assertEqual(resp.status_code, 422)
        self.assertEqual(
            self.client.get(f"/api/v1/reports/{saved_id}", headers=self.headers_a).status_code,
            200,
        )

    def test_invalid_and_other_client_ids_cannot_access_saved_report(self) -> None:
        saved_id = self.client.post(
            "/api/v1/analyze/url",
            headers=self.headers_a,
            json={"url": "https://wikipedia.org"},
        ).json()["report_id"]

        for bad_header in ("not-a-uuid", "   ", "12345"):
            with self.subTest(bad_header=bad_header):
                headers = {"X-Client-Id": bad_header}
                self.assertEqual(self.client.get("/api/v1/reports", headers=headers).status_code, 401)
                self.assertEqual(self.client.get(f"/api/v1/reports/{saved_id}", headers=headers).status_code, 401)
                self.assertEqual(self.client.delete(f"/api/v1/reports/{saved_id}", headers=headers).status_code, 401)

        for other_id in ("00000000-0000-0000-0000-000000000000", str(uuid.uuid1()), _CLIENT_B):
            with self.subTest(other_id=other_id):
                headers = mint_bearer_headers(self.sess_repo, other_id)
                self.assertEqual(self.client.get("/api/v1/reports", headers=headers).json()["total"], 0)
                self.assertEqual(self.client.get(f"/api/v1/reports/{saved_id}", headers=headers).status_code, 404)
                self.assertEqual(self.client.delete(f"/api/v1/reports/{saved_id}", headers=headers).status_code, 404)

        self.assertEqual(
            self.client.get(f"/api/v1/reports/{saved_id}", headers=self.headers_a).status_code,
            200,
        )

    def _save_raw_report(
        self,
        *,
        client_scope: str,
        analysis_type: AnalysisType,
        risk_level: RiskLevel | None,
        risk_score: int | None,
        age_minutes: int = 0,
    ) -> str:
        from datetime import datetime, timedelta, timezone
        from app.services.report_service import ReportRecord

        rid = str(uuid.uuid4())
        self.repo.save(
            ReportRecord(
                id=rid,
                client_scope=client_scope,
                analysis_type=analysis_type,
                created_at=datetime.now(timezone.utc) - timedelta(minutes=age_minutes),
                risk_level=risk_level,
                risk_score=risk_score,
                url_action=None,
                target_summary="synthetic",
                explanation="e",
                disclaimer="d",
            )
        )
        return rid

    def test_summary_average_risk_score_empty_and_all_null(self) -> None:
        headers = self.headers_a
        empty = self.client.get("/api/v1/reports/summary", headers=headers)
        self.assertEqual(empty.status_code, 200)
        body = empty.json()
        self.assertEqual(body["total_reports"], 0)
        self.assertIsNone(body["average_risk_score"])
        self.assertEqual(body["by_type"], {"message": 0, "screenshot": 0, "url": 0})
        self.assertEqual(
            body["by_risk_level"],
            {"low": 0, "medium": 0, "high": 0, "critical": 0, "unclassified": 0},
        )

        # Only null-scored reports -> average_risk_score remains None.
        self._save_raw_report(
            client_scope=_CLIENT_A,
            analysis_type=AnalysisType.SCREENSHOT,
            risk_level=None,
            risk_score=None,
        )
        only_null = self.client.get("/api/v1/reports/summary", headers=headers).json()
        self.assertEqual(only_null["total_reports"], 1)
        self.assertIsNone(only_null["average_risk_score"])
        self.assertEqual(only_null["by_risk_level"]["unclassified"], 1)

    def test_summary_average_risk_score_excludes_nulls_and_isolates_clients(self) -> None:
        # Client A scores: 95, 95, 100, 0, None -> mean over 4 non-null = 290/4 = 72.5
        self._save_raw_report(client_scope=_CLIENT_A, analysis_type=AnalysisType.MESSAGE, risk_level=RiskLevel.CRITICAL, risk_score=95)
        self._save_raw_report(client_scope=_CLIENT_A, analysis_type=AnalysisType.SCREENSHOT, risk_level=RiskLevel.CRITICAL, risk_score=95)
        self._save_raw_report(client_scope=_CLIENT_A, analysis_type=AnalysisType.URL, risk_level=RiskLevel.CRITICAL, risk_score=100)
        self._save_raw_report(client_scope=_CLIENT_A, analysis_type=AnalysisType.URL, risk_level=RiskLevel.LOW, risk_score=0)
        self._save_raw_report(client_scope=_CLIENT_A, analysis_type=AnalysisType.SCREENSHOT, risk_level=None, risk_score=None)
        # Client B score must never affect Client A.
        self._save_raw_report(client_scope=_CLIENT_B, analysis_type=AnalysisType.MESSAGE, risk_level=RiskLevel.LOW, risk_score=5)

        summary_a = self.client.get("/api/v1/reports/summary", headers=self.headers_a).json()
        self.assertEqual(summary_a["total_reports"], 5)
        self.assertEqual(summary_a["average_risk_score"], 72.5)
        self.assertEqual(summary_a["by_type"], {"message": 1, "screenshot": 2, "url": 2})
        self.assertEqual(summary_a["by_risk_level"]["critical"], 3)
        self.assertEqual(summary_a["by_risk_level"]["low"], 1)
        self.assertEqual(summary_a["by_risk_level"]["unclassified"], 1)

        # Optional analysis_type filter applies consistently to average and counts.
        url_only = self.client.get(
            "/api/v1/reports/summary?analysis_type=url",
            headers=self.headers_a,
        ).json()
        self.assertEqual(url_only["total_reports"], 2)
        self.assertEqual(url_only["average_risk_score"], 50.0)
        self.assertEqual(url_only["by_type"], {"message": 0, "screenshot": 0, "url": 2})

        summary_b = self.client.get("/api/v1/reports/summary", headers=self.headers_b).json()
        self.assertEqual(summary_b["total_reports"], 1)
        self.assertEqual(summary_b["average_risk_score"], 5.0)

    def test_summary_average_risk_score_covers_more_than_50_reports_and_rounds_to_one_decimal(self) -> None:
        # 50 newest reports = 10, 10 older reports = 100 -> full mean = (500 + 1000)/60 = 25.0 (NOT 10.0).
        for i in range(50):
            self._save_raw_report(
                client_scope=_CLIENT_A,
                analysis_type=AnalysisType.MESSAGE,
                risk_level=RiskLevel.LOW,
                risk_score=10,
                age_minutes=i,
            )
        for i in range(10):
            self._save_raw_report(
                client_scope=_CLIENT_A,
                analysis_type=AnalysisType.MESSAGE,
                risk_level=RiskLevel.CRITICAL,
                risk_score=100,
                age_minutes=100 + i,
            )
        summary = self.client.get("/api/v1/reports/summary", headers=self.headers_a).json()
        self.assertEqual(summary["total_reports"], 60)
        self.assertEqual(summary["average_risk_score"], 25.0)

        # Verify 1-decimal rounding: (10 + 20 + 40) / 3 = 23.333... -> 23.3
        self.repo.delete_all_for_client(client_scope=_CLIENT_A)
        for s in (10, 20, 40):
            self._save_raw_report(
                client_scope=_CLIENT_A,
                analysis_type=AnalysisType.URL,
                risk_level=RiskLevel.MEDIUM,
                risk_score=s,
            )
        rounded = self.client.get("/api/v1/reports/summary", headers=self.headers_a).json()
        self.assertEqual(rounded["average_risk_score"], 23.3)

    def test_postgres_get_summary_computes_scoped_average_and_handles_null(self) -> None:
        from decimal import Decimal

        pg = PostgresReportRepository("postgresql://u:p@db.example/test?sslmode=require")
        pg._schema_ready = True

        executed: list[tuple[str, tuple]] = []
        mock_cursor = MagicMock()
        mock_cursor.__enter__.return_value = mock_cursor
        mock_cursor.execute.side_effect = lambda sql, params=(): executed.append((sql, params))
        mock_cursor.fetchall.side_effect = [
            [("message", 2), ("url", 2)],
            [("critical", 3), ("low", 1)],
        ]
        mock_cursor.fetchone.return_value = (Decimal("72.54"),)

        mock_conn = MagicMock()
        mock_conn.__enter__.return_value = mock_conn
        mock_conn.cursor.return_value = mock_cursor

        with patch.object(pg, "_connect", return_value=mock_conn):
            res = pg.get_summary(client_scope=_CLIENT_A, analysis_type=AnalysisType.URL)

        self.assertEqual(res.total_reports, 4)
        self.assertEqual(res.average_risk_score, 72.5)
        avg_queries = [(sql, params) for sql, params in executed if "AVG(risk_score)" in sql]
        self.assertEqual(len(avg_queries), 1)
        self.assertIn("client_scope = %s", avg_queries[0][0])
        self.assertIn("analysis_type = %s", avg_queries[0][0])
        self.assertEqual(avg_queries[0][1], (_CLIENT_A, "url"))

        # Empty / all-null AVG returns None cleanly.
        mock_cursor.fetchall.side_effect = [[], []]
        mock_cursor.fetchone.return_value = (None,)
        with patch.object(pg, "_connect", return_value=mock_conn):
            res_null = pg.get_summary(client_scope=_CLIENT_A, analysis_type=None)
        self.assertEqual(res_null.total_reports, 0)
        self.assertIsNone(res_null.average_risk_score)


if __name__ == "__main__":
    unittest.main()
