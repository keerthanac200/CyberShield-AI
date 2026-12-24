"""Tests for the centralized AI service, Gemini client, rule engine, and message route."""

import json
import os
import unittest
from unittest.mock import AsyncMock, patch

import httpx
from fastapi.testclient import TestClient

from app.main import app
from app.models.schemas import AnalysisProvider, RiskLevel
from app.services import ai_service
from app.services.rule_engine import analyze_with_rules, score_to_risk_level

_GEMINI_ENV = {
    "GEMINI_API_KEY": "test-fake-key-never-real",
    "GEMINI_MODEL": "gemini-test-model",
    "GEMINI_TIMEOUT_SECONDS": "15",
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
    request = httpx.Request("POST", "https://generativelanguage.googleapis.com/v1beta/models/gemini-test-model:generateContent")
    return httpx.Response(status_code=status_code, json=body, request=request)


class TestRuleEngine(unittest.TestCase):
    """Unit tests for rule-based fallback scoring and boundaries."""

    def test_high_risk_scam_message(self) -> None:
        result = analyze_with_rules(
            "URGENT: Your bank account is blocked. Share your OTP immediately at http://bit.ly/fake-kyc"
        )
        self.assertEqual(result.analysis_provider, AnalysisProvider.RULE_BASED)
        self.assertTrue(result.is_fallback)
        self.assertGreaterEqual(result.risk_score, 75)
        self.assertEqual(result.risk_level, RiskLevel.CRITICAL)
        self.assertTrue(len(result.suspicious_indicators) >= 3)
        self.assertTrue(len(result.recommended_actions) > 0)
        self.assertIn("cannot guarantee", result.disclaimer.lower())

    def test_benign_message_still_includes_uncertainty(self) -> None:
        result = analyze_with_rules("Hi, are we still meeting at 5 PM tomorrow for coffee?")
        self.assertEqual(result.risk_score, 0)
        self.assertEqual(result.risk_level, RiskLevel.LOW)
        self.assertEqual(result.suspicious_indicators, [])
        self.assertIn("does not guarantee", result.explanation.lower())

    def test_risk_score_boundaries(self) -> None:
        self.assertEqual(score_to_risk_level(-10), RiskLevel.LOW)
        self.assertEqual(score_to_risk_level(0), RiskLevel.LOW)
        self.assertEqual(score_to_risk_level(24), RiskLevel.LOW)
        self.assertEqual(score_to_risk_level(25), RiskLevel.MEDIUM)
        self.assertEqual(score_to_risk_level(49), RiskLevel.MEDIUM)
        self.assertEqual(score_to_risk_level(50), RiskLevel.HIGH)
        self.assertEqual(score_to_risk_level(74), RiskLevel.HIGH)
        self.assertEqual(score_to_risk_level(75), RiskLevel.CRITICAL)
        self.assertEqual(score_to_risk_level(100), RiskLevel.CRITICAL)
        self.assertEqual(score_to_risk_level(150), RiskLevel.CRITICAL)

    def test_score_capped_at_100(self) -> None:
        msg = (
            "URGENT final warning! Congratulations, you won the lottery! "
            "Your bank account is blocked. Share OTP, password, CVV, card number, "
            "pay registration fee, download apk AnyDesk at http://192.168.1.1/login"
        )
        result = analyze_with_rules(msg)
        self.assertEqual(result.risk_score, 100)
        self.assertEqual(result.risk_level, RiskLevel.CRITICAL)

    def test_no_cross_sentence_false_positive_for_bank_details(self) -> None:
        result = analyze_with_rules(
            "URGENT: Your bank account is blocked. Share your OTP immediately."
        )
        self.assertEqual(result.risk_score, 78)
        self.assertEqual(result.risk_level, RiskLevel.CRITICAL)
        self.assertEqual(len(result.suspicious_indicators), 3)
        self.assertNotIn(
            "Requests sensitive banking or card details",
            result.suspicious_indicators,
        )
        self.assertIn(
            "Requests an OTP or one-time verification code",
            result.suspicious_indicators,
        )
        self.assertIn(
            "Fake account-blocking, KYC, or suspension warning",
            result.suspicious_indicators,
        )
        self.assertIn(
            "Uses urgent threats or high-pressure language",
            result.suspicious_indicators,
        )

    def test_legitimate_same_sentence_banking_and_payment_matches(self) -> None:
        cases = [
            "Please share your card number and IFSC to continue.",
            "Update your bank account details now to avoid suspension.",
            "Send your account number immediately.",
            "Pay Rs. 500 registration fee to confirm the offer.",
        ]
        for message in cases:
            with self.subTest(message=message):
                result = analyze_with_rules(message)
                self.assertGreater(result.risk_score, 0)
                self.assertTrue(len(result.suspicious_indicators) >= 1)

        card_result = analyze_with_rules("Please share your card number right away.")
        self.assertIn(
            "Requests sensitive banking or card details",
            card_result.suspicious_indicators,
        )

        # Ensure unrelated sentences separated by punctuation/newlines do not cross-match.
        benign_split = analyze_with_rules("Please share the meeting notes.\nYour OTP feature is disabled.")
        self.assertNotIn(
            "Requests an OTP or one-time verification code",
            benign_split.suspicious_indicators,
        )

    def test_upi_cashback_shortened_url_ocr_variants_detected(self) -> None:
        ocr_samples = [
            "UPI cashback offer! Get Rs. 500 cashback. Limited time offer. Click now: bit.ly/upi-cb99",
            "UPI cashback offer! Get Rs. 500 cashback. Limited time offer. Click now: http:l/bit ly/upi-cb99",
            "Get Rs 500 cash back on UPI. Hurry, offer ends today! Tap here http Ilbit lylcb-offer",
            "Claim your reward of Rs 200 cashback! Limited-time offer, click the link: tinyurl com/free-cb",
        ]
        for sample in ocr_samples:
            with self.subTest(sample=sample):
                result = analyze_with_rules(sample)
                self.assertIn(result.risk_level, {RiskLevel.HIGH, RiskLevel.CRITICAL})
                self.assertGreaterEqual(result.risk_score, 70)
                self.assertTrue(
                    any("shortened" in ind.lower() for ind in result.suspicious_indicators)
                )
                self.assertTrue(
                    any("cashback" in ind.lower() for ind in result.suspicious_indicators)
                )

    def test_legitimate_cashback_and_short_link_alone_not_critical(self) -> None:
        cashback_only = analyze_with_rules(
            "You earned Rs. 20 cashback on your electricity bill in the official app."
        )
        self.assertEqual(cashback_only.risk_level, RiskLevel.LOW)
        self.assertLess(cashback_only.risk_score, 25)

        short_link_only = analyze_with_rules("Meeting notes: https://bit.ly/team-notes-2026")
        self.assertEqual(short_link_only.risk_level, RiskLevel.LOW)
        self.assertLess(short_link_only.risk_score, 25)

        promo_no_link = analyze_with_rules(
            "Get 10% cashback on grocery orders. Limited time offer, today only!"
        )
        self.assertEqual(promo_no_link.risk_level, RiskLevel.MEDIUM)
        self.assertLess(promo_no_link.risk_score, 50)

        plain_english = analyze_with_rules("Wait a bit lovely day for a walk.")
        self.assertEqual(plain_english.risk_score, 0)
        self.assertEqual(plain_english.suspicious_indicators, [])


class TestCentralizedAIService(unittest.IsolatedAsyncioTestCase):
    """Tests for Gemini HTTPX integration, error handling, and fallback behavior."""

    async def test_missing_api_key_uses_rule_based_fallback(self) -> None:
        with patch.dict(os.environ, {"GEMINI_API_KEY": "", "GEMINI_MODEL": "", "AI_PROVIDER": "auto"}):
            result = await ai_service.analyze_text("Share your OTP immediately!")
        self.assertEqual(result.analysis_provider, AnalysisProvider.RULE_BASED)
        self.assertTrue(result.is_fallback)
        self.assertGreater(result.risk_score, 0)

    async def test_explicit_rule_based_provider(self) -> None:
        with patch.dict(os.environ, {**_GEMINI_ENV, "AI_PROVIDER": "rule_based"}):
            result = await ai_service.analyze_text("Hello friend")
        self.assertEqual(result.analysis_provider, AnalysisProvider.RULE_BASED)
        self.assertFalse(result.is_fallback)

    async def test_gemini_success_with_mocked_httpx(self) -> None:
        gemini_payload = {
            "risk_level": "high",
            "risk_score": 82,
            "suspicious_indicators": ["Advance payment request", "Urgent tone"],
            "explanation": "The message pressures the recipient to pay a fee upfront.",
            "recommended_actions": ["Do not transfer money.", "Verify independently."],
        }
        transport = httpx.MockTransport(lambda req: _mock_gemini_response(gemini_payload))
        async with httpx.AsyncClient(transport=transport) as client:
            with patch.dict(os.environ, _GEMINI_ENV):
                result = await ai_service.analyze_text(
                    "Pay registration fee immediately",
                    http_client=client,
                )

        self.assertEqual(result.analysis_provider, AnalysisProvider.GEMINI)
        self.assertFalse(result.is_fallback)
        self.assertEqual(result.risk_level, RiskLevel.HIGH)
        self.assertEqual(result.risk_score, 82)
        self.assertEqual(result.suspicious_indicators, ["Advance payment request", "Urgent tone"])

    async def test_gemini_api_key_sent_in_header_not_url(self) -> None:
        captured: dict[str, str] = {}

        def handler(req: httpx.Request) -> httpx.Response:
            captured["url"] = str(req.url)
            captured["header_key"] = req.headers.get("x-goog-api-key", "")
            return _mock_gemini_response(
                {
                    "risk_level": "low",
                    "risk_score": 10,
                    "suspicious_indicators": [],
                    "explanation": "No strong scam indicators detected.",
                    "recommended_actions": ["Verify sender if unsure."],
                }
            )

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as client:
            with patch.dict(os.environ, _GEMINI_ENV):
                await ai_service.analyze_text("Hello", http_client=client)

        self.assertNotIn("test-fake-key-never-real", captured["url"])
        self.assertEqual(captured["header_key"], "test-fake-key-never-real")

    async def test_gemini_timeout_falls_back(self) -> None:
        def handler(req: httpx.Request) -> httpx.Response:
            raise httpx.ReadTimeout("timed out", request=req)

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as client:
            with patch.dict(os.environ, _GEMINI_ENV):
                result = await ai_service.analyze_text("Share your OTP now", http_client=client)

        self.assertEqual(result.analysis_provider, AnalysisProvider.RULE_BASED)
        self.assertTrue(result.is_fallback)

    async def test_gemini_rate_limit_falls_back(self) -> None:
        def handler(req: httpx.Request) -> httpx.Response:
            return httpx.Response(status_code=429, json={"error": {"message": "Quota exceeded"}}, request=req)

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as client:
            with patch.dict(os.environ, _GEMINI_ENV):
                result = await ai_service.analyze_text("Share your OTP now", http_client=client)

        self.assertEqual(result.analysis_provider, AnalysisProvider.RULE_BASED)
        self.assertTrue(result.is_fallback)

    async def test_gemini_server_error_falls_back(self) -> None:
        def handler(req: httpx.Request) -> httpx.Response:
            return httpx.Response(status_code=500, json={"error": "secret internal error"}, request=req)

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as client:
            with patch.dict(os.environ, _GEMINI_ENV):
                result = await ai_service.analyze_text("Account blocked click link", http_client=client)

        self.assertEqual(result.analysis_provider, AnalysisProvider.RULE_BASED)
        self.assertTrue(result.is_fallback)
        self.assertNotIn("secret internal error", result.explanation)

    async def test_gemini_malformed_json_falls_back(self) -> None:
        def handler(req: httpx.Request) -> httpx.Response:
            return httpx.Response(
                status_code=200,
                json={"candidates": [{"content": {"parts": [{"text": "{not valid json"}]}}]},
                request=req,
            )

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as client:
            with patch.dict(os.environ, _GEMINI_ENV):
                result = await ai_service.analyze_text("Share your password", http_client=client)

        self.assertEqual(result.analysis_provider, AnalysisProvider.RULE_BASED)
        self.assertTrue(result.is_fallback)

    async def test_gemini_invalid_model_schema_falls_back(self) -> None:
        bad_payload = {
            "risk_level": "extreme",  # invalid enum
            "risk_score": 150,  # out of range
            "suspicious_indicators": [],
            "explanation": "Invalid score",
            "recommended_actions": [],
        }
        transport = httpx.MockTransport(lambda req: _mock_gemini_response(bad_payload))
        async with httpx.AsyncClient(transport=transport) as client:
            with patch.dict(os.environ, _GEMINI_ENV):
                result = await ai_service.analyze_text("Pay registration fee now", http_client=client)

        self.assertEqual(result.analysis_provider, AnalysisProvider.RULE_BASED)
        self.assertTrue(result.is_fallback)


class TestMessageEndpointIntegration(unittest.TestCase):
    """Endpoint tests for POST /api/v1/analyze/message with mocked Gemini and fallback."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def test_endpoint_uses_gemini_when_mocked(self) -> None:
        mocked_result = analyze_with_rules("Pay registration fee").model_copy(
            update={
                "analysis_provider": AnalysisProvider.GEMINI,
                "is_fallback": False,
                "risk_level": RiskLevel.HIGH,
                "risk_score": 88,
                "explanation": "Mocked Gemini explanation.",
            }
        )
        with patch("app.api.routes.message.analyze_text", new=AsyncMock(return_value=mocked_result)):
            response = self.client.post(
                "/api/v1/analyze/message",
                json={"message": "Pay registration fee immediately."},
            )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertFalse(body["is_placeholder"])
        self.assertEqual(body["analysis_provider"], "gemini")
        self.assertFalse(body["is_fallback"])
        self.assertEqual(body["risk_score"], 88)
        self.assertEqual(body["explanation"], "Mocked Gemini explanation.")

    def test_endpoint_uses_rule_based_fallback_without_key(self) -> None:
        with patch.dict(os.environ, {"GEMINI_API_KEY": "", "GEMINI_MODEL": "", "AI_PROVIDER": "auto"}):
            response = self.client.post(
                "/api/v1/analyze/message",
                json={"message": "URGENT: Your account is blocked. Share your OTP now."},
            )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertFalse(body["is_placeholder"])
        self.assertEqual(body["analysis_provider"], "rule_based")
        self.assertTrue(body["is_fallback"])
        self.assertGreaterEqual(body["risk_score"], 50)
        self.assertIn(body["risk_level"], {"high", "critical"})

    def test_endpoint_rejects_empty_message(self) -> None:
        response = self.client.post("/api/v1/analyze/message", json={"message": ""})
        self.assertEqual(response.status_code, 422)


if __name__ == "__main__":
    unittest.main()
