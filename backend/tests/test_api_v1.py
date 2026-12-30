"""Endpoint tests for all four CyberShield AI API v1 MVP endpoints."""

import asyncio
import io
import unittest
import warnings
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi import HTTPException
from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from app.models.schemas import AnalysisProvider, RiskLevel, ScamAnalysisResult
from app.services.rule_engine import UNCERTAINTY_DISCLAIMER
from app.utils.validators import validate_screenshot_upload

VALID_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n"
    b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00"
    b"\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0\x00\x00\x03\x01\x01\x00"
    b"\x18\xdd\x8d\xb0\x00\x00\x00\x00IEND\xaeB`\x82"
)
VALID_JPEG_BYTES = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x01\x00`\x00`\x00\x00\xff\xd9"


class TestMessageAnalyzerEndpoint(unittest.TestCase):
    """Tests for POST /api/v1/analyze/message."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def test_valid_message(self) -> None:
        response = self.client.post(
            "/api/v1/analyze/message",
            json={"message": "Pay registration fee immediately to confirm your job offer."},
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertFalse(body["is_placeholder"])
        self.assertIn(body["analysis_provider"], {"gemini", "rule_based"})
        self.assertIsInstance(body["is_fallback"], bool)
        self.assertIn(body["risk_level"], {"low", "medium", "high", "critical"})
        self.assertTrue(0 <= body["risk_score"] <= 100)
        self.assertIsInstance(body["suspicious_indicators"], list)
        self.assertIsInstance(body["recommended_actions"], list)
        self.assertTrue(body["disclaimer"])

    def test_empty_message_rejected(self) -> None:
        response = self.client.post("/api/v1/analyze/message", json={"message": ""})
        self.assertEqual(response.status_code, 422)

    def test_whitespace_only_message_rejected(self) -> None:
        response = self.client.post("/api/v1/analyze/message", json={"message": "   \n\t  "})
        self.assertEqual(response.status_code, 422)

    def test_oversized_message_rejected(self) -> None:
        response = self.client.post("/api/v1/analyze/message", json={"message": "a" * 5001})
        self.assertEqual(response.status_code, 422)


class TestScreenshotEndpoint(unittest.TestCase):
    """Tests for POST /api/v1/analyze/screenshot."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def test_valid_png_upload_and_filename_sanitization(self) -> None:
        mocked_ai = ScamAnalysisResult(
            risk_level=RiskLevel.HIGH,
            risk_score=70,
            suspicious_indicators=["Urgent threat"],
            explanation="Mocked AI result for screenshot validation test.",
            recommended_actions=["Verify independently."],
            analysis_provider=AnalysisProvider.RULE_BASED,
            is_fallback=True,
            disclaimer=UNCERTAINTY_DISCLAIMER,
        )
        with patch(
            "app.api.routes.screenshot.extract_text_from_image",
            new=AsyncMock(return_value="Urgent warning: verify your account now."),
        ), patch(
            "app.api.routes.screenshot.analyze_text",
            new=AsyncMock(return_value=mocked_ai),
        ):
            response = self.client.post(
                "/api/v1/analyze/screenshot",
                files={"file": ("..\\..\\evil name (1).png", VALID_PNG_BYTES, "image/png")},
            )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertFalse(body["is_placeholder"])
        self.assertNotIn("..", body["filename"])
        self.assertNotIn("\\", body["filename"])
        self.assertNotIn("/", body["filename"])
        self.assertNotIn("evil", body["filename"].lower())
        self.assertRegex(body["filename"], r"^screenshot_[0-9a-f]{12}\.png$")
        self.assertEqual(body["content_type"], "image/png")
        self.assertEqual(body["file_size_bytes"], len(VALID_PNG_BYTES))
        self.assertIn(body["risk_level"], {"low", "medium", "high", "critical"})
        self.assertEqual(body["analysis_provider"], "rule_based")

    def test_valid_jpeg_upload(self) -> None:
        mocked_ai = ScamAnalysisResult(
            risk_level=RiskLevel.LOW,
            risk_score=0,
            suspicious_indicators=[],
            explanation="No common indicators detected.",
            recommended_actions=["Verify sender independently."],
            analysis_provider=AnalysisProvider.RULE_BASED,
            is_fallback=True,
            disclaimer=UNCERTAINTY_DISCLAIMER,
        )
        with patch(
            "app.api.routes.screenshot.extract_text_from_image",
            new=AsyncMock(return_value="Hello, see you tomorrow."),
        ), patch(
            "app.api.routes.screenshot.analyze_text",
            new=AsyncMock(return_value=mocked_ai),
        ):
            response = self.client.post(
                "/api/v1/analyze/screenshot",
                files={"file": ("scam_alert.jpg", VALID_JPEG_BYTES, "image/jpeg")},
            )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertFalse(body["is_placeholder"])
        self.assertNotIn("scam_alert", body["filename"].lower())
        self.assertRegex(body["filename"], r"^screenshot_[0-9a-f]{12}\.jpg$")
        self.assertEqual(body["content_type"], "image/jpeg")

    def test_unsupported_format_rejected(self) -> None:
        response = self.client.post(
            "/api/v1/analyze/screenshot",
            files={"file": ("notes.txt", b"not an image", "text/plain")},
        )
        self.assertEqual(response.status_code, 415)

    def test_spoofed_extension_rejected(self) -> None:
        response = self.client.post(
            "/api/v1/analyze/screenshot",
            files={"file": ("fake.png", b"not really a png file", "image/png")},
        )
        self.assertEqual(response.status_code, 415)

    def test_empty_upload_rejected(self) -> None:
        response = self.client.post(
            "/api/v1/analyze/screenshot",
            files={"file": ("empty.png", b"", "image/png")},
        )
        self.assertEqual(response.status_code, 400)

    def test_oversized_upload_rejected(self) -> None:
        oversized = VALID_PNG_BYTES + (b"0" * (5 * 1024 * 1024 + 1))
        response = self.client.post(
            "/api/v1/analyze/screenshot",
            files={"file": ("huge.png", oversized, "image/png")},
        )
        self.assertEqual(response.status_code, 413)

    def test_spoofed_upload_fails_fast_on_first_chunk(self) -> None:
        reads = 0

        class FakeUpload:
            filename = "fake.png"
            content_type = "image/png"
            closed = False

            async def read(self, _size: int = -1) -> bytes:
                nonlocal reads
                reads += 1
                if reads > 20:
                    return b""
                return b"X" * 65536

            async def close(self) -> None:
                self.closed = True

        fake = FakeUpload()
        with self.assertRaises(HTTPException) as ctx:
            asyncio.run(validate_screenshot_upload(fake))

        self.assertEqual(ctx.exception.status_code, 415)
        self.assertEqual(reads, 1)
        self.assertTrue(fake.closed)

    def _post_mocked_screenshot(self, filename: str, payload: bytes, content_type: str):
        mocked_ai = ScamAnalysisResult(
            risk_level=RiskLevel.LOW,
            risk_score=0,
            suspicious_indicators=[],
            explanation="No common indicators detected.",
            recommended_actions=["Verify sender independently."],
            analysis_provider=AnalysisProvider.RULE_BASED,
            is_fallback=True,
            disclaimer=UNCERTAINTY_DISCLAIMER,
        )
        with patch(
            "app.api.routes.screenshot.extract_text_from_image",
            new=AsyncMock(return_value="Hello, see you tomorrow."),
        ), patch(
            "app.api.routes.screenshot.analyze_text",
            new=AsyncMock(return_value=mocked_ai),
        ):
            return self.client.post(
                "/api/v1/analyze/screenshot",
                files={"file": (filename, payload, content_type)},
            )

    def test_valid_jpeg_extension_upload(self) -> None:
        response = self._post_mocked_screenshot("receipt_check.jpeg", VALID_JPEG_BYTES, "image/jpeg")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertRegex(body["filename"], r"^screenshot_[0-9a-f]{12}\.jpeg$")
        self.assertNotIn("receipt_check", body["filename"].lower())
        self.assertEqual(body["content_type"], "image/jpeg")

    def test_valid_uppercase_png_extension_and_mime_param(self) -> None:
        response = self._post_mocked_screenshot("SENSITIVE_DOC.PNG", VALID_PNG_BYTES, "image/png; charset=binary")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertRegex(body["filename"], r"^screenshot_[0-9a-f]{12}\.png$")
        self.assertNotIn("sensitive_doc", body["filename"].lower())
        self.assertEqual(body["content_type"], "image/png")

    def test_png_extension_with_jpeg_mime_rejected(self) -> None:
        secret_name = "private_salary_slip.png"
        response = self.client.post(
            "/api/v1/analyze/screenshot",
            files={"file": (secret_name, VALID_PNG_BYTES, "image/jpeg")},
        )
        self.assertEqual(response.status_code, 415)
        self.assertNotIn(secret_name, response.text)
        self.assertNotIn("private_salary_slip", response.text)

    def test_jpg_extension_with_png_mime_rejected(self) -> None:
        secret_name = "private_bank_alert.jpg"
        response = self.client.post(
            "/api/v1/analyze/screenshot",
            files={"file": (secret_name, VALID_JPEG_BYTES, "image/png")},
        )
        self.assertEqual(response.status_code, 415)
        self.assertNotIn(secret_name, response.text)
        self.assertNotIn("private_bank_alert", response.text)

    def test_jpeg_extension_with_png_mime_rejected(self) -> None:
        secret_name = "private_kyc_copy.jpeg"
        response = self.client.post(
            "/api/v1/analyze/screenshot",
            files={"file": (secret_name, VALID_JPEG_BYTES, "image/png")},
        )
        self.assertEqual(response.status_code, 415)
        self.assertNotIn(secret_name, response.text)
        self.assertNotIn("private_kyc_copy", response.text)

    def test_png_extension_with_jpeg_bytes_rejected(self) -> None:
        secret_name = "mismatched_jpeg_bytes.png"
        response = self.client.post(
            "/api/v1/analyze/screenshot",
            files={"file": (secret_name, VALID_JPEG_BYTES, "image/png")},
        )
        self.assertEqual(response.status_code, 415)
        self.assertNotIn(secret_name, response.text)
        self.assertNotIn("mismatched_jpeg_bytes", response.text)

    def test_jpg_extension_with_png_bytes_rejected(self) -> None:
        secret_name = "mismatched_png_bytes.jpg"
        response = self.client.post(
            "/api/v1/analyze/screenshot",
            files={"file": (secret_name, VALID_PNG_BYTES, "image/jpeg")},
        )
        self.assertEqual(response.status_code, 415)
        self.assertNotIn(secret_name, response.text)
        self.assertNotIn("mismatched_png_bytes", response.text)

    def test_image_exceeding_max_dimension_returns_413(self) -> None:
        buf = io.BytesIO()
        Image.new("1", (10_001, 1)).save(buf, format="PNG")
        response = self.client.post(
            "/api/v1/analyze/screenshot",
            files={"file": ("wide_banner.png", buf.getvalue(), "image/png")},
        )
        self.assertEqual(response.status_code, 413)
        self.assertNotIn("wide_banner", response.text)

    def test_decompression_bomb_warning_returns_413_without_calling_ocr(self) -> None:
        def _warn_bomb(_stream):
            warnings.warn("Image size exceeds decompression bomb limit", Image.DecompressionBombWarning)
            raise AssertionError("DecompressionBombWarning should have been converted to an error")

        reader_mock = MagicMock()
        with patch("app.services.ocr_service.Image.open", side_effect=_warn_bomb), patch(
            "app.services.ocr_service._get_reader",
            reader_mock,
        ):
            response = self.client.post(
                "/api/v1/analyze/screenshot",
                files={"file": ("bomb_warning.png", VALID_PNG_BYTES, "image/png")},
            )
        self.assertEqual(response.status_code, 413)
        self.assertNotIn("bomb_warning", response.text)
        reader_mock.assert_not_called()

    def test_truncated_three_byte_invalid_signature_returns_415(self) -> None:
        secret_name = "tiny_invalid_sig.png"
        response = self.client.post(
            "/api/v1/analyze/screenshot",
            files={"file": (secret_name, b"abc", "image/png")},
        )
        self.assertEqual(response.status_code, 415)
        self.assertNotIn("tiny_invalid_sig", response.text)

    def test_truncated_three_byte_jpeg_signature_returns_400(self) -> None:
        secret_name = "tiny_truncated_jpeg.jpg"
        response = self.client.post(
            "/api/v1/analyze/screenshot",
            files={"file": (secret_name, b"\xff\xd8\xff", "image/jpeg")},
        )
        self.assertEqual(response.status_code, 400)
        self.assertNotIn("tiny_truncated_jpeg", response.text)

    def test_disguised_gif_renamed_to_png_returns_415(self) -> None:
        buf = io.BytesIO()
        Image.new("RGB", (8, 8), color=(255, 255, 255)).save(buf, format="GIF")
        secret_name = "disguised_gif_upload.png"
        response = self.client.post(
            "/api/v1/analyze/screenshot",
            files={"file": (secret_name, buf.getvalue(), "image/png")},
        )
        self.assertEqual(response.status_code, 415)
        self.assertNotIn("disguised_gif_upload", response.text)

    def test_disguised_webp_renamed_to_png_returns_415(self) -> None:
        buf = io.BytesIO()
        Image.new("RGB", (8, 8), color=(255, 255, 255)).save(buf, format="WEBP")
        secret_name = "disguised_webp_upload.png"
        response = self.client.post(
            "/api/v1/analyze/screenshot",
            files={"file": (secret_name, buf.getvalue(), "image/png")},
        )
        self.assertEqual(response.status_code, 415)
        self.assertNotIn("disguised_webp_upload", response.text)

    def test_empty_content_type_returns_415(self) -> None:
        secret_name = "missing_mime_type.png"
        response = self.client.post(
            "/api/v1/analyze/screenshot",
            files={"file": (secret_name, VALID_PNG_BYTES, "")},
        )
        self.assertEqual(response.status_code, 415)
        self.assertNotIn("missing_mime_type", response.text)

    def test_double_extension_returns_415(self) -> None:
        secret_name = "invoice.png.exe"
        response = self.client.post(
            "/api/v1/analyze/screenshot",
            files={"file": (secret_name, VALID_PNG_BYTES, "image/png")},
        )
        self.assertEqual(response.status_code, 415)
        self.assertNotIn("invoice", response.text)

    def test_path_traversal_mismatched_upload_hides_filename(self) -> None:
        response = self.client.post(
            "/api/v1/analyze/screenshot",
            files={"file": ("../../private_pan_card.png", VALID_PNG_BYTES, "image/jpeg")},
        )
        self.assertEqual(response.status_code, 415)
        self.assertNotIn("private_pan_card", response.text)
        self.assertNotIn("..", response.text)


class TestEmergencyEndpoint(unittest.TestCase):
    """Tests for GET /api/v1/emergency/{category}."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def test_financial_fraud_contains_verified_india_resources(self) -> None:
        response = self.client.get("/api/v1/emergency/financial_fraud")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertEqual(body["category"], "financial_fraud")
        self.assertEqual(body["severity"], "critical")
        contact_values = {res["value"] for res in body["official_contacts"]}
        resource_values = {res["value"] for res in body["official_resources"]}
        self.assertIn("1930", contact_values)
        self.assertIn("https://cybercrime.gov.in/", resource_values)
        for res in body["official_contacts"] + body["official_resources"]:
            self.assertTrue(res["verified"])

    def test_all_supported_categories(self) -> None:
        categories = [
            "financial_fraud",
            "phishing",
            "otp_shared",
            "account_hacked",
            "identity_theft",
            "online_shopping_scam",
            "cyberbullying",
            "suspicious_app",
        ]
        for category in categories:
            with self.subTest(category=category):
                response = self.client.get(f"/api/v1/emergency/{category}")
                self.assertEqual(response.status_code, 200)
                body = response.json()
                self.assertEqual(body["category"], category)
                self.assertTrue(len(body["immediate_actions"]) > 0)
                self.assertTrue(len(body["recommended_actions"]) > 0)
                self.assertTrue(len(body["official_resources"]) > 0)

    def test_invalid_category_rejected(self) -> None:
        response = self.client.get("/api/v1/emergency/nonexistent_category")
        self.assertEqual(response.status_code, 422)


class TestIncidentEndpoint(unittest.TestCase):
    """Tests for POST /api/v1/incident/what-if-clicked."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def test_transferred_money_has_critical_severity_and_1930(self) -> None:
        response = self.client.post(
            "/api/v1/incident/what-if-clicked",
            json={
                "incident_type": "transferred_money",
                "details": "Sent UPI payment to an unknown recruiter.",
                "money_lost": True,
            },
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["success"])
        self.assertEqual(body["severity"], "critical")
        self.assertEqual(body["risk_level"], "critical")
        values = {res["value"] for res in body["official_contacts"]}
        self.assertIn("1930", values)
        self.assertIn("https://cybercrime.gov.in/", values)

    def test_clicked_link_escalates_when_money_lost(self) -> None:
        response = self.client.post(
            "/api/v1/incident/what-if-clicked",
            json={
                "incident_type": "clicked_link",
                "money_lost": True,
                "entered_credentials": True,
            },
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["severity"], "critical")
        self.assertEqual(body["risk_level"], "critical")
        self.assertTrue(any("1930" in step for step in body["immediate_actions"]))
        self.assertTrue(
            any("password" in step.lower() for step in body["immediate_actions"])
        )

    def test_clicked_link_only_differs_from_shared_otp(self) -> None:
        link_resp = self.client.post(
            "/api/v1/incident/what-if-clicked",
            json={"incident_type": "clicked_link"},
        )
        otp_resp = self.client.post(
            "/api/v1/incident/what-if-clicked",
            json={"incident_type": "shared_otp"},
        )
        self.assertEqual(link_resp.status_code, 200)
        self.assertEqual(otp_resp.status_code, 200)
        self.assertNotEqual(
            link_resp.json()["immediate_actions"],
            otp_resp.json()["immediate_actions"],
        )

    def test_invalid_incident_type_rejected(self) -> None:
        response = self.client.post(
            "/api/v1/incident/what-if-clicked",
            json={"incident_type": "unknown_action"},
        )
        self.assertEqual(response.status_code, 422)


if __name__ == "__main__":
    unittest.main()
