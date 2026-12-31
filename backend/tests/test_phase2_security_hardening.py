"""Phase 2 security hardening regression tests (headers, HSTS, 422 sanitization, IPv4-mapped IPv6, rate limits)."""

import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app
from app.services.url_service import analyze_url, clear_url_cache
from app.utils.rate_limit import reset_rate_limiter


class TestPhase2SecurityHeadersAndHSTS(unittest.TestCase):
    """Verify HSTS, Permissions-Policy, and API-only CSP behavior without breaking docs."""

    def setUp(self) -> None:
        reset_rate_limiter()
        self.client = TestClient(app)

    def tearDown(self) -> None:
        reset_rate_limiter()

    def test_plain_http_omits_hsts_but_sets_baseline_headers(self) -> None:
        resp = self.client.get("/health")
        self.assertEqual(resp.status_code, 200)
        self.assertIsNone(resp.headers.get("strict-transport-security"))
        self.assertEqual(resp.headers.get("x-content-type-options"), "nosniff")
        self.assertEqual(resp.headers.get("x-frame-options"), "DENY")
        self.assertEqual(resp.headers.get("referrer-policy"), "no-referrer")
        self.assertEqual(
            resp.headers.get("permissions-policy"),
            "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
        )
        self.assertEqual(
            resp.headers.get("content-security-policy"),
            "default-src 'none'; frame-ancestors 'none'",
        )

    def test_https_via_forwarded_proto_emits_safe_hsts_without_preload_or_subdomains(self) -> None:
        with patch.dict(os.environ, {"HSTS_ENABLED": "true"}):
            resp = self.client.get("/health", headers={"X-Forwarded-Proto": "https"})
        self.assertEqual(resp.status_code, 200)
        hsts = resp.headers.get("strict-transport-security")
        self.assertEqual(hsts, "max-age=31536000")
        self.assertNotIn("includeSubDomains", hsts)
        self.assertNotIn("preload", hsts)

    def test_hsts_can_be_disabled_via_env_flag(self) -> None:
        with patch.dict(os.environ, {"HSTS_ENABLED": "false"}):
            resp = self.client.get("/health", headers={"X-Forwarded-Proto": "https"})
        self.assertEqual(resp.status_code, 200)
        self.assertIsNone(resp.headers.get("strict-transport-security"))

    def test_docs_routes_do_not_receive_restrictive_api_csp(self) -> None:
        resp = self.client.get("/openapi.json")
        self.assertEqual(resp.status_code, 200)
        self.assertIsNone(resp.headers.get("content-security-policy"))
        self.assertEqual(resp.headers.get("x-content-type-options"), "nosniff")

    def test_rate_limit_429_and_oversized_413_inherit_security_headers(self) -> None:
        env = {
            "RATE_LIMIT_ENABLED": "true",
            "RATE_LIMIT_GENERAL_MAX": "1",
            "RATE_LIMIT_GLOBAL_GENERAL_MAX": "1",
            "RATE_LIMIT_TRUSTED_PROXY_HOPS": "0",
        }
        with patch.dict(os.environ, env, clear=False):
            r1 = self.client.get("/api/v1/emergency/phishing")
            r2 = self.client.get("/api/v1/emergency/phishing", headers={"X-Forwarded-Proto": "https"})
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r2.status_code, 429)
        self.assertEqual(r2.headers.get("strict-transport-security"), "max-age=31536000")
        self.assertEqual(r2.headers.get("x-content-type-options"), "nosniff")
        self.assertEqual(
            r2.headers.get("content-security-policy"),
            "default-src 'none'; frame-ancestors 'none'",
        )


class TestPhase2ValidationErrorSanitization(unittest.TestCase):
    """Ensure HTTP 422 validation errors never echo back raw sensitive input values."""

    def setUp(self) -> None:
        reset_rate_limiter()
        self.client = TestClient(app)

    def tearDown(self) -> None:
        reset_rate_limiter()

    def test_422_strips_rejected_secret_input_from_message_and_url_routes(self) -> None:
        secret = "SUPER_SECRET_OTP_948271_PASSWORD_XYZ"
        oversized = secret + ("a" * 6000)
        resp_msg = self.client.post("/api/v1/analyze/message", json={"message": oversized})
        self.assertEqual(resp_msg.status_code, 422)
        self.assertNotIn(secret, resp_msg.text)
        body = resp_msg.json()
        self.assertIsInstance(body.get("detail"), list)
        self.assertTrue(all("input" not in err and "ctx" not in err for err in body["detail"]))
        self.assertEqual(resp_msg.headers.get("cache-control"), "no-store")
        self.assertEqual(resp_msg.headers.get("x-content-type-options"), "nosniff")

        resp_url = self.client.post(
            "/api/v1/analyze/url",
            json={"url": f"https://example.com/\u202e{secret}"},
        )
        self.assertEqual(resp_url.status_code, 422)
        self.assertNotIn(secret, resp_url.text)

    def test_401_on_legacy_client_id_without_bearer_does_not_echo_header_value(self) -> None:
        bad_secret = "not-a-uuid-SECRET-TOKEN-12345"
        resp = self.client.get("/api/v1/reports", headers={"X-Client-Id": bad_secret})
        self.assertEqual(resp.status_code, 401)
        self.assertNotIn(bad_secret, resp.text)
        self.assertEqual(resp.headers.get("cache-control"), "no-store")


class TestPhase2UrlIpEdgeCases(unittest.IsolatedAsyncioTestCase):
    """Verify IPv4-mapped IPv6 and unspecified IP addresses are flagged offline."""

    def setUp(self) -> None:
        clear_url_cache()

    def tearDown(self) -> None:
        clear_url_cache()

    async def test_ipv4_mapped_ipv6_and_unspecified_ips_flagged_private(self) -> None:
        for url in (
            "http://[::ffff:127.0.0.1]/admin",
            "http://[::ffff:169.254.169.254]/latest/meta-data/",
            "http://0.0.0.0:8000/health",
        ):
            res = await analyze_url(url)
            joined = " ".join(res.suspicious_indicators).lower()
            self.assertIn("private, loopback, or local network ip", joined, msg=url)
            self.assertGreaterEqual(res.risk_score, 55, msg=url)


if __name__ == "__main__":
    unittest.main()
