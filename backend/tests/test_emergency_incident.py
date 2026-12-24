"""Comprehensive tests for Stage 7 Emergency Assistance & Incident Guidance."""

import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app

_ONLY_VERIFIED_VALUES = {"1930", "https://cybercrime.gov.in/"}
_NO_GEMINI_ENV = {"GEMINI_API_KEY": "", "GEMINI_MODEL": "", "AI_PROVIDER": "auto"}


class TestEmergencyAssistanceStage7(unittest.TestCase):
    """Verify all 8 emergency categories, verified contacts, and schema."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def test_all_categories_have_distinct_guidance_and_only_verified_contacts(self) -> None:
        expected_severities = {
            "financial_fraud": "critical",
            "phishing": "high",
            "otp_shared": "critical",
            "account_hacked": "high",
            "identity_theft": "high",
            "online_shopping_scam": "high",
            "cyberbullying": "medium",
            "suspicious_app": "high",
        }
        seen_immediate_sets: set[tuple[str, ...]] = set()

        with patch.dict(os.environ, _NO_GEMINI_ENV):
            for category, expected_severity in expected_severities.items():
                with self.subTest(category=category):
                    response = self.client.get(f"/api/v1/emergency/{category}")
                    self.assertEqual(response.status_code, 200)
                    body = response.json()
                    self.assertEqual(body["severity"], expected_severity)
                    for key in (
                        "success",
                        "category",
                        "title",
                        "severity",
                        "immediate_actions",
                        "recommended_actions",
                        "official_contacts",
                        "official_resources",
                        "disclaimer",
                    ):
                        self.assertIn(key, body)
                    self.assertTrue(body["immediate_actions"])
                    self.assertTrue(body["recommended_actions"])
                    self.assertIn("does not guarantee recovery", body["disclaimer"].lower())

                    all_official = body["official_contacts"] + body["official_resources"]
                    for item in all_official:
                        self.assertTrue(item["verified"])
                        self.assertIn(item["value"], _ONLY_VERIFIED_VALUES)

                    seen_immediate_sets.add(tuple(body["immediate_actions"]))

        # Confirm guidance is genuinely category-specific rather than repeated verbatim.
        self.assertEqual(len(seen_immediate_sets), len(expected_severities))

    def test_cyberbullying_has_portal_and_no_unverified_contact(self) -> None:
        response = self.client.get("/api/v1/emergency/cyberbullying")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["official_contacts"], [])
        self.assertEqual(
            {item["value"] for item in body["official_resources"]},
            {"https://cybercrime.gov.in/"},
        )

    def test_financial_fraud_prioritizes_1930_and_official_portal(self) -> None:
        response = self.client.get("/api/v1/emergency/financial_fraud")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertIn("1930", body["immediate_actions"][0])
        self.assertEqual(body["official_contacts"][0]["value"], "1930")
        self.assertEqual(body["official_resources"][0]["value"], "https://cybercrime.gov.in/")

    def test_unknown_category_returns_422(self) -> None:
        response = self.client.get("/api/v1/emergency/unknown_cybercrime")
        self.assertEqual(response.status_code, 422)


class TestIncidentGuidanceStage7(unittest.TestCase):
    """Verify all 10 incident situations, optional fields, severity, and privacy."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def test_all_ten_situations_return_expected_severity_and_schema(self) -> None:
        cases = [
            ("clicked_link", "low"),
            ("entered_personal_info", "medium"),
            ("shared_password", "high"),
            ("shared_otp", "critical"),
            ("shared_bank_details", "critical"),
            ("downloaded_file", "medium"),
            ("downloaded_app", "high"),
            ("granted_remote_access", "critical"),
            ("transferred_money", "critical"),
            ("unsure", "medium"),
        ]
        with patch.dict(os.environ, _NO_GEMINI_ENV):
            for incident_type, expected_severity in cases:
                with self.subTest(incident_type=incident_type):
                    response = self.client.post(
                        "/api/v1/incident/what-if-clicked",
                        json={"incident_type": incident_type},
                    )
                    self.assertEqual(response.status_code, 200)
                    body = response.json()
                    self.assertTrue(body["success"])
                    self.assertEqual(body["incident_type"], incident_type)
                    self.assertEqual(body["severity"], expected_severity)
                    self.assertEqual(body["risk_level"], expected_severity)
                    for field in (
                        "immediate_actions",
                        "next_steps",
                        "what_not_to_do",
                        "evidence_to_preserve",
                        "official_contacts",
                        "disclaimer",
                    ):
                        self.assertTrue(body[field], msg=f"Missing/empty field: {field}")

                    for contact in body["official_contacts"]:
                        self.assertTrue(contact["verified"])
                        self.assertIn(contact["value"], _ONLY_VERIFIED_VALUES)

    def test_missing_all_optional_fields_defaults_to_unsure(self) -> None:
        response = self.client.post("/api/v1/incident/what-if-clicked", json={})
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["incident_type"], "unsure")
        self.assertEqual(body["severity"], "medium")

    def test_inferred_type_from_flags_when_incident_type_omitted(self) -> None:
        resp_remote = self.client.post(
            "/api/v1/incident/what-if-clicked",
            json={"granted_remote_access": True},
        )
        self.assertEqual(resp_remote.status_code, 200)
        self.assertEqual(resp_remote.json()["incident_type"], "granted_remote_access")
        self.assertEqual(resp_remote.json()["severity"], "critical")

        resp_money = self.client.post(
            "/api/v1/incident/what-if-clicked",
            json={"money_lost": True},
        )
        self.assertEqual(resp_money.status_code, 200)
        self.assertEqual(resp_money.json()["incident_type"], "transferred_money")
        self.assertEqual(resp_money.json()["severity"], "critical")
        values = {item["value"] for item in resp_money.json()["official_contacts"]}
        self.assertIn("1930", values)
        self.assertIn("https://cybercrime.gov.in/", values)

    def test_sensitive_details_are_never_echoed_or_logged(self) -> None:
        secret_sample = "SUPER_SECRET_OTP_994411_CARD_4111"
        with patch("logging.Logger.info") as log_info, patch(
            "logging.Logger.warning"
        ) as log_warn:
            response = self.client.post(
                "/api/v1/incident/what-if-clicked",
                json={"incident_type": "shared_otp", "details": secret_sample},
            )
        self.assertEqual(response.status_code, 200)
        self.assertNotIn(secret_sample, response.text)
        for call in log_info.call_args_list + log_warn.call_args_list:
            self.assertNotIn(secret_sample, str(call))

    def test_oversized_details_rejected(self) -> None:
        response = self.client.post(
            "/api/v1/incident/what-if-clicked",
            json={"incident_type": "clicked_link", "details": "x" * 2001},
        )
        self.assertEqual(response.status_code, 422)

    def test_clicked_link_does_not_claim_definite_compromise(self) -> None:
        response = self.client.post(
            "/api/v1/incident/what-if-clicked",
            json={"incident_type": "clicked_link"},
        )
        self.assertEqual(response.status_code, 200)
        combined = " ".join(response.json()["next_steps"]).lower()
        self.assertIn("does not automatically mean", combined)


if __name__ == "__main__":
    unittest.main()
