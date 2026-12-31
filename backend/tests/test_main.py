"""Basic smoke tests for the base CyberShield AI FastAPI app."""

import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import APP_VERSION, app


class TestBaseApp(unittest.TestCase):
    """Verify root, health, OpenAPI, and CORS configuration on the FastAPI app."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def test_root_endpoint(self) -> None:
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {
                "service": "CyberShield AI",
                "status": "running",
                "message": "Welcome to the CyberShield AI backend API.",
            },
        )

    def test_health_endpoint_without_gemini_config(self) -> None:
        with patch.dict(os.environ, {"GEMINI_API_KEY": "", "GEMINI_MODEL": ""}):
            response = self.client.get("/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {
                "status": "ok",
                "service": "CyberShield AI",
                "version": APP_VERSION,
                "ai_provider_configured": False,
                "ocr_initialized": False,
                "database_configured": False,
            },
        )

    def test_health_endpoint_does_not_leak_secrets_when_gemini_configured(self) -> None:
        secret_key = "SUPER_SECRET_TEST_GEMINI_KEY"
        with patch.dict(
            os.environ,
            {"GEMINI_API_KEY": secret_key, "GEMINI_MODEL": "gemini-test-model"},
        ):
            response = self.client.get("/health")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["status"], "ok")
        self.assertTrue(body["ai_provider_configured"])
        self.assertNotIn(secret_key, response.text)
        self.assertNotIn("gemini-test-model", response.text)

    def test_openapi_schema_contains_all_endpoints(self) -> None:
        response = self.client.get("/openapi.json")
        self.assertEqual(response.status_code, 200)
        schema = response.json()
        self.assertEqual(
            set(schema["paths"].keys()),
            {
                "/",
                "/health",
                "/api/v1/auth/session",
                "/api/v1/auth/refresh",
                "/api/v1/auth/logout",
                "/api/v1/analyze/message",
                "/api/v1/analyze/screenshot",
                "/api/v1/analyze/url",
                "/api/v1/chat",
                "/api/v1/emergency/{category}",
                "/api/v1/incident/what-if-clicked",
                "/api/v1/reports",
                "/api/v1/reports/summary",
                "/api/v1/reports/{report_id}",
            },
        )

    def test_cors_allows_local_dev_origin_and_blocks_unknown_origin(self) -> None:
        allowed = self.client.options(
            "/api/v1/analyze/message",
            headers={
                "Origin": "http://localhost:5173",
                "Access-Control-Request-Method": "POST",
            },
        )
        self.assertEqual(allowed.headers.get("access-control-allow-origin"), "http://localhost:5173")

        blocked = self.client.options(
            "/api/v1/analyze/message",
            headers={
                "Origin": "https://evil.example.com",
                "Access-Control-Request-Method": "POST",
            },
        )
        self.assertIsNone(blocked.headers.get("access-control-allow-origin"))


if __name__ == "__main__":
    unittest.main()
