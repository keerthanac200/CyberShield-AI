"""Tests for static URL safety scanning service and POST /api/v1/analyze/url."""

import json
import os
import unittest
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from app.main import app
from app.models.schemas import AnalysisProvider, RiskLevel, UrlAction
from app.services import rule_engine, url_service

_GEMINI_ENV = {
    "GEMINI_API_KEY": "test-fake-url-key-never-real",
    "GEMINI_MODEL": "gemini-test-model",
    "GEMINI_TIMEOUT_SECONDS": "12",
    "AI_PROVIDER": "auto",
}


def _mock_gemini_response(payload: dict, status_code: int = 200) -> httpx.Response:
    body = {
        "candidates": [
            {
                "content": {
                    "parts": [{"text": json.dumps(payload)}],
                }
            }
        ]
    }
    request = httpx.Request(
        "POST",
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-test-model:generateContent",
    )
    return httpx.Response(status_code=status_code, json=body, request=request)


class TestUrlServiceHeuristics(unittest.IsolatedAsyncioTestCase):
    """Unit tests for SSRF-free URL parsing, heuristics, privacy, and caching."""

    def setUp(self) -> None:
        url_service.clear_url_cache()

    async def test_benign_https_and_official_brand_domains_allowed(self) -> None:
        benign_urls = [
            "https://www.google.com/search",
            "https://www.sbi.co.in/web/personal-banking",
            "https://www.amazon.in/dp/B0EXAMPLE",
            "https://github.com/login",
            "https://en.wikipedia.org/wiki/Cybersecurity",
            "https://www.hdfcbank.com/",
        ]
        for target in benign_urls:
            with self.subTest(url=target):
                result = await url_service.analyze_url(target)
                self.assertTrue(result.success)
                self.assertEqual(result.action, UrlAction.ALLOW)
                self.assertEqual(result.risk_level, RiskLevel.LOW)
                self.assertLess(result.risk_score, 25)
                self.assertEqual(result.analysis_provider, AnalysisProvider.RULE_BASED)
                self.assertIn("does not fetch", result.disclaimer)

    async def test_dangerous_schemes_are_hard_blocked(self) -> None:
        blocked_urls = [
            "javascript:alert(1)",
            "file:///etc/passwd",
            "content://com.android.browser/history",
            "data:text/html,<script>alert(1)</script>",
            "intent://scan/#Intent;scheme=zxing;end",
            "vbscript:msgbox(1)",
        ]
        for target in blocked_urls:
            with self.subTest(url=target):
                result = await url_service.analyze_url(target)
                self.assertEqual(result.action, UrlAction.BLOCK)
                self.assertEqual(result.risk_level, RiskLevel.CRITICAL)
                self.assertGreaterEqual(result.risk_score, 90)
                self.assertNotIn("alert(1)", result.sanitized_url)
                self.assertNotIn("/etc/passwd", result.sanitized_url)

    async def test_external_app_schemes_warn(self) -> None:
        for target in ("upi://pay?pa=merchant@bank", "tel:+911234567890", "tel:100", "sms:1930"):
            with self.subTest(url=target):
                result = await url_service.analyze_url(target)
                self.assertEqual(result.action, UrlAction.WARN)
                self.assertEqual(result.risk_level, RiskLevel.MEDIUM)
                self.assertNotIn("merchant@bank", result.sanitized_url)

    async def test_bare_host_port_still_parses_as_https(self) -> None:
        result = await url_service.analyze_url("localhost:8000/api")
        self.assertEqual(result.scheme, "https")
        self.assertEqual(result.normalized_host, "localhost")
        self.assertEqual(result.action, UrlAction.ALLOW)

    async def test_userinfo_at_spoofing_detected_and_redacted(self) -> None:
        result = await url_service.analyze_url("https://bank.com:secretpass@evil.xyz/login")
        self.assertIn(result.action, {UrlAction.WARN, UrlAction.BLOCK})
        self.assertGreaterEqual(result.risk_score, 60)
        self.assertEqual(result.normalized_host, "evil.xyz")
        self.assertNotIn("secretpass", result.sanitized_url)
        self.assertNotIn("bank.com@", result.sanitized_url)
        self.assertTrue(any("@" in ind for ind in result.suspicious_indicators))

    async def test_raw_and_obfuscated_ip_hosts_detected(self) -> None:
        raw_private = await url_service.analyze_url("http://192.168.1.10/login")
        self.assertEqual(raw_private.action, UrlAction.BLOCK)
        self.assertEqual(raw_private.risk_level, RiskLevel.CRITICAL)
        self.assertTrue(any("ip address" in ind.lower() for ind in raw_private.suspicious_indicators))

        ipv6_loopback = await url_service.analyze_url("http://[::1]:8080/admin")
        self.assertEqual(ipv6_loopback.action, UrlAction.BLOCK)

        hex_ip = await url_service.analyze_url("https://0x7f000001/login")
        self.assertEqual(hex_ip.action, UrlAction.BLOCK)
        self.assertTrue(any("obfuscated" in ind.lower() for ind in hex_ip.suspicious_indicators))

        decimal_ip = await url_service.analyze_url("https://3232235777/")
        self.assertEqual(decimal_ip.action, UrlAction.BLOCK)

    async def test_shortened_url_and_suspicious_tld_reuse_rule_engine_constants(self) -> None:
        self.assertIn("bit.ly", rule_engine.SHORT_URL_DOMAINS)
        self.assertIn("xyz", rule_engine.SUSPICIOUS_TLDS)

        shortened = await url_service.analyze_url("https://bit.ly/claim-now")
        self.assertEqual(shortened.action, UrlAction.WARN)
        self.assertTrue(any("shortened" in ind.lower() for ind in shortened.suspicious_indicators))

        suspicious = await url_service.analyze_url("https://sbi-kyc-update.xyz/login")
        self.assertEqual(suspicious.action, UrlAction.BLOCK)
        self.assertEqual(suspicious.risk_level, RiskLevel.CRITICAL)
        self.assertTrue(any("sbi" in ind.lower() for ind in suspicious.suspicious_indicators))
        self.assertTrue(any(".xyz" in ind.lower() for ind in suspicious.suspicious_indicators))

    async def test_idn_punycode_and_mixed_script_homograph(self) -> None:
        punycode = await url_service.analyze_url("https://xn--pypal-4ve.com/login")
        self.assertIn(punycode.action, {UrlAction.WARN, UrlAction.BLOCK})
        self.assertTrue(any("punycode" in ind.lower() or "idn" in ind.lower() for ind in punycode.suspicious_indicators))

        # Cyrillic 'а' (U+0430) mixed with Latin characters.
        mixed = await url_service.analyze_url("https://p\u0430ypal.com/verify")
        self.assertEqual(mixed.action, UrlAction.BLOCK)
        self.assertTrue(any("script" in ind.lower() for ind in mixed.suspicious_indicators))

    async def test_risky_download_extensions_and_non_standard_port(self) -> None:
        apk_link = await url_service.analyze_url("http://downloads.example.xyz/bank-kyc.apk")
        self.assertEqual(apk_link.action, UrlAction.BLOCK)
        self.assertTrue(any("apk" in ind.lower() or "executable" in ind.lower() for ind in apk_link.suspicious_indicators))

        non_std_port = await url_service.analyze_url("http://example.com:8443/login")
        self.assertIn(non_std_port.action, {UrlAction.WARN, UrlAction.BLOCK})
        self.assertTrue(any("8443" in ind for ind in non_std_port.suspicious_indicators))

    async def test_sensitive_query_params_redacted_from_response_and_logs(self) -> None:
        secret_otp = "OTP_SECRET_998877"
        secret_token = "SESSION_TOKEN_ZZZ"
        url = f"https://example.com/reset?otp={secret_otp}&token={secret_token}#frag-secret"

        with self.assertLogs("app.services.url_service", level="INFO") as logs:
            result = await url_service.analyze_url(url)

        self.assertTrue(result.has_query_params)
        self.assertEqual(result.sanitized_url, "https://example.com/reset?[REDACTED]")
        self.assertNotIn(secret_otp, result.sanitized_url)
        self.assertNotIn(secret_token, result.sanitized_url)
        self.assertNotIn("frag-secret", result.sanitized_url)
        joined_logs = "\n".join(logs.output)
        self.assertNotIn(secret_otp, joined_logs)
        self.assertNotIn(secret_token, joined_logs)
        self.assertNotIn("frag-secret", joined_logs)
        self.assertNotIn("example.com", joined_logs)

    async def test_cache_hits_without_cross_contaminating_open_redirect(self) -> None:
        first = await url_service.analyze_url("https://example.com/go?session=abc123")
        second = await url_service.analyze_url("https://example.com/go?session=xyz999")
        redirect_variant = await url_service.analyze_url("https://example.com/go?redirect=https://evil.xyz")

        self.assertFalse(first.cached)
        self.assertTrue(second.cached)
        self.assertFalse(redirect_variant.cached)
        self.assertTrue(
            any("redirect" in ind.lower() for ind in redirect_variant.suspicious_indicators)
        )
        self.assertNotIn("evil.xyz", redirect_variant.sanitized_url)

    async def test_embedded_script_scheme_in_query_is_blocked(self) -> None:
        result = await url_service.analyze_url("https://example.com/go?next=javascript%3Aalert(1)")
        self.assertEqual(result.action, UrlAction.BLOCK)
        self.assertNotIn("alert(1)", result.sanitized_url)

    async def test_include_ai_escalation_and_no_query_sent_to_gemini(self) -> None:
        captured_body: dict = {}
        secret_value = "TOP_SECRET_UPI_TOKEN_12345"

        def handler(req: httpx.Request) -> httpx.Response:
            nonlocal captured_body
            captured_body = json.loads(req.content.decode("utf-8"))
            return _mock_gemini_response(
                {
                    "risk_level": "high",
                    "risk_score": 72,
                    "suspicious_indicators": ["Potential phishing lure in domain naming"],
                    "explanation": "Domain pattern resembles a credential-harvesting site.",
                    "recommended_actions": ["Do not enter account details."],
                }
            )

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as client:
            with patch.dict(os.environ, _GEMINI_ENV):
                result = await url_service.analyze_url(
                    f"https://example-login-help.com/verify?token={secret_value}",
                    include_ai=True,
                    http_client=client,
                )

        self.assertEqual(result.analysis_provider, AnalysisProvider.GEMINI)
        self.assertFalse(result.is_fallback)
        self.assertGreaterEqual(result.risk_score, 72)
        self.assertEqual(result.action, UrlAction.BLOCK)
        sent_text = json.dumps(captured_body)
        self.assertNotIn(secret_value, sent_text)

    async def test_include_ai_cannot_downgrade_local_risk_or_block(self) -> None:
        def handler(req: httpx.Request) -> httpx.Response:
            return _mock_gemini_response(
                {
                    "risk_level": "low",
                    "risk_score": 5,
                    "suspicious_indicators": [],
                    "explanation": "Model incorrectly thought this looked safe.",
                    "recommended_actions": ["Verify carefully."],
                }
            )

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as client:
            with patch.dict(os.environ, _GEMINI_ENV):
                result = await url_service.analyze_url(
                    "https://sbi-kyc-update.xyz/login",
                    include_ai=True,
                    http_client=client,
                )

        self.assertEqual(result.action, UrlAction.BLOCK)
        self.assertEqual(result.risk_level, RiskLevel.CRITICAL)
        self.assertGreaterEqual(result.risk_score, 75)

    async def test_include_ai_falls_back_on_gemini_error(self) -> None:
        def handler(req: httpx.Request) -> httpx.Response:
            return httpx.Response(status_code=503, json={"error": "busy"}, request=req)

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as client:
            with patch.dict(os.environ, _GEMINI_ENV), patch(
                "app.services.gemini_service.asyncio.sleep", return_value=None
            ):
                result = await url_service.analyze_url(
                    "https://bit.ly/demo",
                    include_ai=True,
                    http_client=client,
                )

        self.assertEqual(result.analysis_provider, AnalysisProvider.RULE_BASED)
        self.assertTrue(result.is_fallback)
        self.assertEqual(result.action, UrlAction.WARN)

    async def test_hybrid_fallback_is_not_cached_so_gemini_retries(self) -> None:
        calls = 0

        def handler(req: httpx.Request) -> httpx.Response:
            nonlocal calls
            calls += 1
            if calls <= 2:
                return httpx.Response(status_code=503, json={"error": "transient"}, request=req)
            return _mock_gemini_response(
                {
                    "risk_level": "medium",
                    "risk_score": 40,
                    "suspicious_indicators": ["Shortened URL hides final destination"],
                    "explanation": "Recovered on subsequent request.",
                    "recommended_actions": ["Verify target before opening."],
                }
            )

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as client:
            with patch.dict(os.environ, _GEMINI_ENV), patch(
                "app.services.gemini_service.asyncio.sleep", return_value=None
            ):
                first = await url_service.analyze_url(
                    "https://bit.ly/retry-check",
                    include_ai=True,
                    http_client=client,
                )
                second = await url_service.analyze_url(
                    "https://bit.ly/retry-check",
                    include_ai=True,
                    http_client=client,
                )
                third = await url_service.analyze_url(
                    "https://bit.ly/retry-check",
                    include_ai=True,
                    http_client=client,
                )

        self.assertEqual(first.analysis_provider, AnalysisProvider.RULE_BASED)
        self.assertTrue(first.is_fallback)
        self.assertFalse(first.cached)
        self.assertEqual(second.analysis_provider, AnalysisProvider.GEMINI)
        self.assertFalse(second.is_fallback)
        self.assertFalse(second.cached)
        self.assertEqual(third.analysis_provider, AnalysisProvider.GEMINI)
        self.assertTrue(third.cached)
        self.assertEqual(calls, 3)

    async def test_semicolon_matrix_path_params_redacted(self) -> None:
        secret_session = "JSESSION_SECRET_7788"
        secret_token = "MATRIX_TOKEN_9900"
        url = (
            f"https://example.com/api;jsessionid={secret_session}"
            f"/profile;token={secret_token}?next=safe"
        )
        with self.assertLogs("app.services.url_service", level="INFO") as logs:
            result = await url_service.analyze_url(url)

        self.assertEqual(
            result.sanitized_url,
            "https://example.com/api;[REDACTED]/profile;[REDACTED]?[REDACTED]",
        )
        self.assertNotIn(secret_session, result.sanitized_url)
        self.assertNotIn(secret_token, result.sanitized_url)
        joined_logs = "\n".join(logs.output)
        self.assertNotIn(secret_session, joined_logs)
        self.assertNotIn(secret_token, joined_logs)

    async def test_semicolon_matrix_param_preserves_apk_warn_policy(self) -> None:
        secret_sid = "SID_APK_1122"
        result = await url_service.analyze_url(
            f"https://example.com/download;jsessionid={secret_sid}/app.apk"
        )
        self.assertEqual(result.action, UrlAction.WARN)
        self.assertEqual(result.sanitized_url, "https://example.com/download;[REDACTED]/app.apk")
        self.assertNotIn(secret_sid, result.sanitized_url)

    async def test_no_outbound_http_request_made_to_submitted_url(self) -> None:
        with patch("httpx.AsyncClient.get", side_effect=AssertionError("Must not fetch submitted URL")), patch(
            "httpx.AsyncClient.post", side_effect=AssertionError("Must not post to submitted URL")
        ):
            result = await url_service.analyze_url("https://suspicious-bank-kyc.xyz/login")
        self.assertEqual(result.action, UrlAction.BLOCK)

    async def test_swayam_and_cybercrime_and_established_sites_allowed_without_whitelist(self) -> None:
        legitimate = [
            "https://www.swayam.gov.in",
            "https://swayam.gov.in/",
            "https://www.cybercrime.gov.in",
            "https://cybercrime.gov.in/",
            "https://www.google.com",
            "https://en.wikipedia.org/wiki/Cybersecurity",
        ]
        for url in legitimate:
            with self.subTest(url=url):
                res = await url_service.analyze_url(url)
                self.assertEqual(res.action, UrlAction.ALLOW)
                self.assertEqual(res.risk_level, RiskLevel.LOW)
                self.assertEqual(res.risk_score, 0)
                self.assertEqual(res.confirmed_threats, [])
                self.assertEqual(res.suspicious_characteristics, [])

    async def test_unfamiliar_tld_or_single_login_word_alone_not_flagged_as_phishing(self) -> None:
        tld_only = await url_service.analyze_url("https://example.shop/about")
        self.assertEqual(tld_only.action, UrlAction.ALLOW)
        self.assertEqual(tld_only.risk_level, RiskLevel.LOW)
        self.assertLess(tld_only.risk_score, 25)
        self.assertEqual(tld_only.confirmed_threats, [])
        self.assertEqual(tld_only.suspicious_characteristics, [])
        self.assertTrue(len(tld_only.informational_observations) == 1)

        login_only = await url_service.analyze_url("https://example.com/login")
        self.assertEqual(login_only.action, UrlAction.ALLOW)
        self.assertLess(login_only.risk_score, 25)
        self.assertEqual(login_only.suspicious_characteristics, [])
        self.assertTrue(len(login_only.informational_observations) == 1)

        urgency_only = await url_service.analyze_url("https://example.com/urgent-notice")
        self.assertEqual(urgency_only.action, UrlAction.ALLOW)
        self.assertEqual(urgency_only.risk_score, 0)

    async def test_fake_gov_and_bank_impersonation_and_credential_harvesting_blocked(self) -> None:
        cases = [
            "https://fake-incometax-refund.xyz/login",
            "https://sbi-kyc-update.xyz/login",
            "https://paypal-security-verify.com/login",
            "http://uidai-aadhaar-update.top/verify",
        ]
        for url in cases:
            with self.subTest(url=url):
                res = await url_service.analyze_url(url)
                self.assertEqual(res.action, UrlAction.BLOCK)
                self.assertGreaterEqual(res.risk_score, 60)
                self.assertTrue(len(res.suspicious_characteristics) >= 1)
                self.assertIn("could not be verified", res.explanation.lower())

    async def test_gemini_near_duplicate_indicators_are_deduplicated(self) -> None:
        def handler(req: httpx.Request) -> httpx.Response:
            return _mock_gemini_response(
                {
                    "risk_level": "medium",
                    "risk_score": 30,
                    "suspicious_indicators": [
                        "Shortened URL hides final destination",
                        "Destination domain cannot be confirmed statically",
                    ],
                    "explanation": "Detected a shortened URL whose final target is hidden. Verify before opening.",
                    "recommended_actions": ["Check official website directly."],
                }
            )

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as client:
            with patch.dict(os.environ, _GEMINI_ENV):
                res = await url_service.analyze_url(
                    "https://bit.ly/dedupe-test",
                    include_ai=True,
                    http_client=client,
                )

        self.assertEqual(res.analysis_provider, AnalysisProvider.GEMINI)
        shortened_hits = [i for i in res.suspicious_indicators if "shortened" in i.lower()]
        self.assertEqual(len(shortened_hits), 1)
        self.assertTrue(any("cannot be confirmed" in i.lower() for i in res.suspicious_indicators))

    async def test_unknown_domain_is_honest_about_static_limits(self) -> None:
        res = await url_service.analyze_url("https://some-unknown-org.example/info")
        self.assertEqual(res.action, UrlAction.ALLOW)
        self.assertEqual(res.risk_score, 0)
        self.assertIn("does not verify who operates", res.explanation.lower())

    async def test_single_weak_signal_never_scores_100(self) -> None:
        for url in (
            "https://example.online/about",
            "https://example.com/login",
            "https://bit.ly/test",
            "https://example.com/app.apk",
        ):
            with self.subTest(url=url):
                res = await url_service.analyze_url(url)
                self.assertLess(res.risk_score, 100)

    async def test_official_icici_and_hdfc_bank_in_domains_allowed(self) -> None:
        official = [
            "https://www.icici.bank.in/",
            "https://icici.bank.in/",
            "https://retailnetbanking.icici.bank.in/",
            "https://www.hdfc.bank.in/",
            "https://hdfc.bank.in/",
        ]
        for url in official:
            with self.subTest(url=url):
                res = await url_service.analyze_url(url)
                self.assertEqual(res.action, UrlAction.ALLOW)
                self.assertEqual(res.risk_level, RiskLevel.LOW)
                self.assertEqual(res.risk_score, 0)
                self.assertEqual(res.suspicious_indicators, [])

    async def test_bank_in_lookalikes_and_phishing_variants_still_flagged(self) -> None:
        blocked = [
            "https://icici-kyc-update.xyz",
            "https://hdfc-secure-login.online",
        ]
        for url in blocked:
            with self.subTest(url=url):
                res = await url_service.analyze_url(url)
                self.assertEqual(res.action, UrlAction.BLOCK)
                self.assertGreaterEqual(res.risk_score, 60)

        warned = [
            "https://icici.bank.in.fake-example.com",
            "https://hdfc.bank.in.phishing.net",
            "https://fake-icici.bank.in/",
            "https://unknown-hdfc.bank.in/",
            "https://random-unverified-hdfc.com/",
            "https://my-icici-portal.org/",
            "http://www.icici.bank.in/login",
            "https://www.hdfc.bank.in/update.apk",
        ]
        for url in warned:
            with self.subTest(url=url):
                res = await url_service.analyze_url(url)
                self.assertIn(res.action, {UrlAction.WARN, UrlAction.BLOCK})
                self.assertGreaterEqual(res.risk_score, 25)


class TestUrlScanEndpoint(unittest.TestCase):
    """Endpoint tests for POST /api/v1/analyze/url."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def setUp(self) -> None:
        url_service.clear_url_cache()

    def test_valid_safe_url_endpoint(self) -> None:
        response = self.client.post(
            "/api/v1/analyze/url",
            json={"url": "https://www.google.com/"},
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertEqual(body["action"], "allow")
        self.assertEqual(body["risk_level"], "low")
        self.assertEqual(body["analysis_provider"], "rule_based")

    def test_phishing_url_endpoint(self) -> None:
        response = self.client.post(
            "/api/v1/analyze/url",
            json={"url": "http://paytm-kyc-verify.top/otp?code=123456"},
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["action"], "block")
        self.assertEqual(body["risk_level"], "critical")
        self.assertTrue(body["has_query_params"])
        self.assertNotIn("123456", body["sanitized_url"])

    def test_invalid_url_payloads_rejected(self) -> None:
        for payload in (
            {"url": ""},
            {"url": "   \t  "},
            {"url": "https://example.com/\nInjected"},
            {"url": "https://example.com/" + ("a" * 2049)},
        ):
            with self.subTest(payload_len=len(payload["url"])):
                response = self.client.post("/api/v1/analyze/url", json=payload)
                self.assertEqual(response.status_code, 422)

    def test_unicode_bidi_control_characters_rejected(self) -> None:
        bidi_chars = (
            "\u061c",
            "\u200e",
            "\u200f",
            "\u202a",
            "\u202b",
            "\u202c",
            "\u202d",
            "\u202e",
            "\u2066",
            "\u2067",
            "\u2068",
            "\u2069",
        )
        for ch in bidi_chars:
            with self.subTest(codepoint=f"U+{ord(ch):04X}"):
                response = self.client.post(
                    "/api/v1/analyze/url",
                    json={"url": f"https://example.com/{ch}evil.com"},
                )
                self.assertEqual(response.status_code, 422)

    def test_matrix_path_params_never_exposed_in_endpoint_response(self) -> None:
        response = self.client.post(
            "/api/v1/analyze/url",
            json={"url": "https://example.com/portal;jsessionid=TOPSECRET_SESSION_42"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("TOPSECRET_SESSION_42", response.text)
        self.assertEqual(response.json()["sanitized_url"], "https://example.com/portal;[REDACTED]")


if __name__ == "__main__":
    unittest.main()
