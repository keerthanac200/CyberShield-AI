"""Comprehensive tests for College-Specific Scam Intelligence (v1 — English rules)."""

import asyncio
import json
import re
import unittest
from pathlib import Path

from app.models.schemas import MessageAnalysisResponse, RiskLevel, UrlAction
from app.services.college_scam_service import (
    evaluate_college_scam_signals,
    is_safety_warning_only,
)
from app.services.report_service import (
    InMemoryReportRepository,
    save_message_report,
    set_report_repository,
)
from app.services.rule_engine import UNCERTAINTY_DISCLAIMER, analyze_with_rules
from app.services.url_service import (
    _extract_registrable_domain,
    _parse_url_features,
    analyze_url,
)
from app.utils.redaction import redact_for_ai

_DATASET_PATH = (
    Path(__file__).resolve().parents[2]
    / "docs"
    / "college-scam-intelligence"
    / "college_scam_dataset.json"
)
_PATTERNS_PATH = (
    Path(__file__).resolve().parents[1]
    / "app"
    / "data"
    / "college_scam_patterns.json"
)

# Test-only fixture substitutions — production regexes must NEVER match literal bracket placeholders.
_TEST_PLACEHOLDER_MAP = {
    "[SHORTENED_LINK]": "https://bit.ly/demo-placeholder",
    "[PERSONAL_UPI_ID]": "demo@ybl",
    "[TELEGRAM_HANDLE]": "@demo_handle",
    "[PERSONAL_EMAIL]": "demo.recruiter@gmail.com",
}


def _apply_test_fixtures(text: str) -> str:
    out = text
    for token, replacement in _TEST_PLACEHOLDER_MAP.items():
        out = out.replace(token, replacement)
    return out


class CollegeScamIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.dataset = json.loads(_DATASET_PATH.read_text(encoding="utf-8"))
        cls.by_id = {r["sample_id"]: r for r in cls.dataset}

    def test_dataset_integrity_75_entries(self) -> None:
        self.assertEqual(len(self.dataset), 75)
        suspicious = [r for r in self.dataset if r["label"] == "suspicious"]
        legitimate = [r for r in self.dataset if r["label"] == "legitimate"]
        confirmed = [r for r in self.dataset if r["label"] == "confirmed_fraud"]
        self.assertEqual(len(suspicious), 50)
        self.assertEqual(len(legitimate), 25)
        self.assertEqual(len(confirmed), 0)

    def test_production_patterns_have_no_synthetic_placeholders(self) -> None:
        raw_patterns = _PATTERNS_PATH.read_text(encoding="utf-8").lower()
        for forbidden in (
            "shortened_link",
            "personal_upi_id",
            "telegram_handle",
            "personal_email",
        ):
            self.assertNotIn(
                forbidden,
                raw_patterns,
                f"Production college_scam_patterns.json must not contain literal placeholder {forbidden}",
            )

    def test_raw_dataset_recall_and_zero_false_positives(self) -> None:
        suspicious_rows = [r for r in self.dataset if r["label"] == "suspicious"]
        legitimate_rows = [r for r in self.dataset if r["label"] == "legitimate"]

        detected = []
        missed = []
        for row in suspicious_rows:
            res = analyze_with_rules(row["message_text"], is_fallback=False)
            self.assertEqual(res.confirmed_threats, [], f"Heuristic must not claim confirmed_threats: {row['sample_id']}")
            self.assertEqual(res.disclaimer, UNCERTAINTY_DISCLAIMER)
            if res.risk_level in {RiskLevel.MEDIUM, RiskLevel.HIGH, RiskLevel.CRITICAL}:
                detected.append(row["sample_id"])
            else:
                missed.append((row["sample_id"], res.risk_score, res.risk_level.value))

        false_positives = []
        for row in legitimate_rows:
            res = analyze_with_rules(row["message_text"], is_fallback=False)
            self.assertEqual(res.confirmed_threats, [], f"Heuristic must not claim confirmed_threats: {row['sample_id']}")
            if res.risk_level in {RiskLevel.MEDIUM, RiskLevel.HIGH, RiskLevel.CRITICAL}:
                false_positives.append((row["sample_id"], res.risk_score, res.risk_level.value, res.suspicious_indicators))

        self.assertGreaterEqual(len(detected), 49, f"Raw recall below 49/50; missed={missed}")
        self.assertEqual(false_positives, [], f"Expected 0/25 legitimate FPs; got={false_positives}")

    def test_fixture_substituted_dataset_achieves_50_of_50_and_0_fp(self) -> None:
        suspicious_rows = [r for r in self.dataset if r["label"] == "suspicious"]
        legitimate_rows = [r for r in self.dataset if r["label"] == "legitimate"]

        missed = []
        for row in suspicious_rows:
            msg = _apply_test_fixtures(row["message_text"])
            res = analyze_with_rules(msg, is_fallback=False)
            self.assertEqual(res.confirmed_threats, [])
            if res.risk_level == RiskLevel.LOW:
                missed.append((row["sample_id"], res.risk_score, res.suspicious_indicators))

        fps = []
        for row in legitimate_rows:
            msg = _apply_test_fixtures(row["message_text"])
            res = analyze_with_rules(msg, is_fallback=False)
            self.assertEqual(res.confirmed_threats, [])
            if res.risk_level != RiskLevel.LOW:
                fps.append((row["sample_id"], res.risk_score, res.suspicious_indicators))

        self.assertEqual(missed, [], f"Missed suspicious rows even with mock URL fixtures: {missed}")
        self.assertEqual(fps, [], f"Unexpected FPs with mock URL fixtures: {fps}")

    def test_three_previously_missed_samples_explicitly(self) -> None:
        # CSI-INT-009: gerund "sharing" + OTP + HR impersonation + "on WhatsApp"
        int9 = analyze_with_rules(self.by_id["CSI-INT-009"]["message_text"], is_fallback=False)
        self.assertIn(int9.risk_level, {RiskLevel.MEDIUM, RiskLevel.HIGH, RiskLevel.CRITICAL})
        self.assertEqual(int9.risk_score, 49)  # otp_request (35) + off_platform_chat (14)
        self.assertEqual(int9.confirmed_threats, [])

        # CSI-SCH-005: "Congratulations! You WON ... without applying. Submit Aadhaar, bank account, and OTP"
        sch5 = analyze_with_rules(self.by_id["CSI-SCH-005"]["message_text"], is_fallback=False)
        self.assertEqual(sch5.risk_level, RiskLevel.CRITICAL)
        self.assertEqual(sch5.risk_score, 100)
        self.assertEqual(sch5.confirmed_threats, [])

        # CSI-EXM-001 (raw — no placeholder rule in production)
        exm1_raw = analyze_with_rules(self.by_id["CSI-EXM-001"]["message_text"], is_fallback=False)
        self.assertEqual(exm1_raw.risk_level, RiskLevel.HIGH)
        self.assertEqual(exm1_raw.risk_score, 56)  # forced_forwarding (20) + unverified_circular (18) + urgency (18)
        self.assertEqual(exm1_raw.confirmed_threats, [])

        # CSI-EXM-001 (with harmless test-fixture shortened URL)
        exm1_mock = analyze_with_rules(
            _apply_test_fixtures(self.by_id["CSI-EXM-001"]["message_text"]),
            is_fallback=False,
        )
        self.assertEqual(exm1_mock.risk_level, RiskLevel.CRITICAL)
        self.assertGreaterEqual(exm1_mock.risk_score, 75)
        self.assertEqual(exm1_mock.confirmed_threats, [])

    def test_neutral_off_platform_mention_stays_low_and_informational(self) -> None:
        msg = "Department Update: Class slides are shared on WhatsApp for convenience."
        res = analyze_with_rules(msg, is_fallback=False)
        self.assertEqual(res.risk_level, RiskLevel.LOW)
        self.assertLess(res.risk_score, 25)
        self.assertEqual(res.suspicious_characteristics, [])
        self.assertEqual(res.confirmed_threats, [])

    def test_upi_pin_trap_subsumes_personal_upi_qr_in_same_sentence(self) -> None:
        same_sentence = (
            "Scholarship Alert: Scan the attached QR code and enter your UPI PIN "
            "to receive your scholarship refund."
        )
        res_same = evaluate_college_scam_signals(same_sentence, existing_matched_categories=set())
        self.assertIn("upi_pin_trap", res_same.matched_tags)
        self.assertNotIn("personal_upi_qr", res_same.matched_tags)

        independent_sentences = (
            "Internship Stipend Update: Enter your UPI PIN to receive your stipend immediately. "
            "For onboarding, pay Rs. 200 via QR code now."
        )
        res_sep = evaluate_college_scam_signals(independent_sentences, existing_matched_categories=set())
        self.assertIn("upi_pin_trap", res_sep.matched_tags)
        self.assertIn("personal_upi_qr", res_sep.matched_tags)

    def test_single_combo_bonus_cap(self) -> None:
        text = (
            "Urgent scholarship notice: forward to 10 WhatsApp groups and pay Rs. 200 processing fee "
            "at https://scholarships.gov.in.verify-dbt.example/login. "
            "Also enter your UPI PIN to receive the grant."
        )
        sig = evaluate_college_scam_signals(text, existing_matched_categories=set())
        combo_hits = [i for i in sig.indicators if i.startswith("Combines ")]
        self.assertEqual(len(combo_hits), 1)
        self.assertTrue(sig.combo_bonus_applied)

        # When rule_engine already applied its +15 combo bonus, college rules must NOT add another.
        sig_capped = evaluate_college_scam_signals(
            text,
            existing_matched_categories=set(),
            existing_combo_applied=True,
        )
        combo_hits_capped = [i for i in sig_capped.indicators if i.startswith("Combines ")]
        self.assertEqual(len(combo_hits_capped), 0)
        self.assertFalse(sig_capped.combo_bonus_applied)

    def test_negation_physical_verification_and_csc_cap_guards(self) -> None:
        benign_ids = (
            "CSI-INT-011",
            "CSI-JOB-011",
            "CSI-SCH-012",
            "CSI-SCH-013",
            "CSI-SCH-014",
            "CSI-SCH-015",
            "CSI-EXM-012",
            "CSI-EXM-013",
            "CSI-EXM-015",
            "CSI-FEE-011",
            "CSI-FEE-013",
            "CSI-FEE-014",
        )
        for sid in benign_ids:
            msg = self.by_id[sid]["message_text"]
            res = analyze_with_rules(msg, is_fallback=False)
            self.assertEqual(
                res.risk_level,
                RiskLevel.LOW,
                f"Unexpected FP on {sid} ({res.risk_score}): {res.suspicious_indicators}",
            )
            self.assertEqual(res.confirmed_threats, [])

        extra_benign = [
            "NSP Reminder: OTR is free. Authorized Common Service Centres (CSCs) may charge up to Rs. 30 only.",
            "Hostel Warden Notice: Mess fee receipt verification will be conducted in the hostel office from 2 PM to 4 PM on Wednesday. Do not pay money to personal UPI accounts.",
            "Never share your OTP. Call the helpdesk if you receive an unexpected OTP alert.",
            "Scholarship Reminder: Ensure your bank account is Aadhaar-seeded by visiting your bank branch.",
            "Examination Notice: Verify any viral social media claim regarding postponement strictly under Public Notices on https://www.nta.ac.in.",
        ]
        for msg in extra_benign:
            res = analyze_with_rules(msg, is_fallback=False)
            self.assertEqual(res.risk_level, RiskLevel.LOW, f"Unexpected FP ({res.risk_score}): {msg} -> {res.suspicious_indicators}")
            self.assertEqual(res.confirmed_threats, [])

    def test_mixed_legit_warning_and_real_payment_or_otp_demand_detected(self) -> None:
        mixed_cases = [
            (
                "Hostel Warden Notice: Mess fee receipt verification will be conducted in the hostel office from 2 PM to 4 PM on Wednesday. "
                "Do not pay money to personal UPI accounts. Pay Rs. 500 registration fee immediately."
            ),
            (
                "Hostel Warden Notice: Mess fee verification is today. Do not pay money to personal UPI accounts. "
                "Transfer Rs. 1,200 caution money to confirm your room."
            ),
            (
                "Safety tip: Never share your OTP with strangers. "
                "Urgent! Send your 6-digit OTP to verify your internship stipend now."
            ),
        ]
        for msg in mixed_cases:
            res = analyze_with_rules(msg, is_fallback=False)
            self.assertIn(
                res.risk_level,
                {RiskLevel.MEDIUM, RiskLevel.HIGH, RiskLevel.CRITICAL},
                f"Missed real demand ({res.risk_score}): {msg} -> {res.suspicious_indicators}",
            )
            self.assertEqual(res.confirmed_threats, [])

    def test_is_safety_warning_only_scopes_to_supplied_rule_pattern(self) -> None:
        adv_pat = re.compile(
            r"\b(?:pay|send|transfer)\b[^.!?\n]{0,30}\b(?:registration fee|processing fee|security deposit|advance fee|money|amount|rs\.?|inr|₹|\$)\b"
            r"|\b(?:registration fee|processing fee|advance payment|security deposit)\b",
            re.IGNORECASE,
        )
        legit_msg = (
            "Hostel Warden Notice: Mess fee receipt verification will be conducted in the hostel office "
            "from 2 PM to 4 PM on Wednesday. Do not pay money to personal UPI accounts."
        )
        self.assertTrue(is_safety_warning_only(legit_msg, "advance_payment", pattern=adv_pat))
        self.assertFalse(is_safety_warning_only(legit_msg + " Pay Rs. 500 registration fee now.", "advance_payment", pattern=adv_pat))

    def test_gerund_fee_demand_detection_and_negation(self) -> None:
        gerund_scams = [
            "Selected for remote AI internship, Rs. 30,000/month stipend, no interview! Complete onboarding by sending Rs. 450 refundable deposit on WhatsApp only.",
            "Confirm your placement slot by transferring Rs. 500 before 5 PM today.",
            "Confirm your scholarship claim by paying Rs. 299 verification amount immediately.",
        ]
        for msg in gerund_scams:
            sig = evaluate_college_scam_signals(msg, existing_matched_categories=set())
            self.assertIn("college_fee_demand", sig.matched_tags, f"Missed gerund fee demand: {msg}")
            res = analyze_with_rules(msg, is_fallback=False)
            self.assertIn(res.risk_level, {RiskLevel.MEDIUM, RiskLevel.HIGH, RiskLevel.CRITICAL})
            self.assertEqual(res.confirmed_threats, [])

        benign_gerund_cases = [
            "Scholarship Notice: Do not send Rs. 450 or transfer money to unknown accounts.",
            "Accounts Office: Thank you for paying Rs. 500 tuition fee on the official ERP portal.",
            "Accounts Office: Thank you for transferring Rs. 500 for your hostel fee.",
        ]
        for msg in benign_gerund_cases:
            res_neg = analyze_with_rules(msg, is_fallback=False)
            self.assertEqual(res_neg.risk_level, RiskLevel.LOW, f"Unexpected FP on benign gerund/negation: {msg} -> {res_neg}")
            self.assertEqual(res_neg.confirmed_threats, [])

    def test_url_service_edu_in_official_domains_and_spoof_detection(self) -> None:
        reg, subs = _extract_registrable_domain("portal.mycollege.edu.in")
        self.assertEqual(reg, "mycollege.edu.in")
        self.assertEqual(subs, ["portal"])

        for legit in (
            "https://internship.aicte-india.org/",
            "https://scholarships.gov.in/",
            "https://www.rbi.org.in/",
            "https://www.nta.ac.in/",
            "https://www.ugc.gov.in/",
        ):
            r = asyncio.run(analyze_url(legit))
            self.assertEqual(r.action, UrlAction.ALLOW, f"False positive on {legit}: {r}")

        for bad in (
            "https://scholarships.gov.in.verify-dbt.example/login",
            "https://scholarships.gov.in@evil.example/login",
            "https://aicte-intern-apply.xyz/examfee",
            "https://fake-nta.online/admitcard",
        ):
            r = asyncio.run(analyze_url(bad))
            self.assertIn(r.action, {UrlAction.WARN, UrlAction.BLOCK}, f"Missed spoof {bad}: {r}")

        bad_edu = asyncio.run(analyze_url("http://login-verify.randomcollege.edu.in/examfee?next=http://evil.example"))
        self.assertIn(bad_edu.action, {UrlAction.WARN, UrlAction.BLOCK})

        feats = _parse_url_features("https://scholarships.gov.in@evil.example/login")
        self.assertTrue(feats.has_userinfo)
        self.assertEqual(feats.normalized_host, "evil.example")
        self.assertNotIn("scholarships.gov.in@", feats.sanitized_url)

    def test_subdomain_trick_subsumes_lookalike_on_same_url(self) -> None:
        msg = "Scholarship Notice: Visit https://scholarships.gov.in.verify-dbt.example/login immediately."
        sig = evaluate_college_scam_signals(msg, existing_matched_categories=set())
        self.assertIn("subdomain_trick", sig.matched_tags)
        self.assertNotIn("lookalike_domain", sig.matched_tags)

    def test_privacy_redaction_and_report_persistence_for_college_scam(self) -> None:
        raw_scam = (
            "Dear Student, verify your internship stipend bank account 12345678901234 by sharing "
            "the 6-digit OTP 482913 with hr@gmail.com or pay Rs. 499 to student.fee@ybl. "
            "Call +91 98765 43210 on WhatsApp."
        )
        # Pre-Gemini redaction still strips all sensitive data.
        safe_for_ai = redact_for_ai(raw_scam)
        for secret in ("482913", "98765 43210", "student.fee@ybl", "hr@gmail.com", "12345678901234"):
            self.assertNotIn(secret, safe_for_ai)

        # Rule-based detection still flags the college scam without leaking raw PII.
        analysis = analyze_with_rules(raw_scam, is_fallback=True)
        self.assertIn(analysis.risk_level, {RiskLevel.HIGH, RiskLevel.CRITICAL})
        self.assertEqual(analysis.confirmed_threats, [])
        for secret in ("482913", "98765 43210", "student.fee@ybl", "hr@gmail.com", "12345678901234"):
            self.assertNotIn(secret, analysis.explanation)

        # Persisted report stores redacted summary and zero raw secrets.
        repo = InMemoryReportRepository()
        set_report_repository(repo)
        try:
            response = MessageAnalysisResponse(success=True, is_placeholder=False, **analysis.model_dump())
            report_id = asyncio.run(
                save_message_report(client_scope="test-client-college", raw_message=raw_scam, response=response)
            )
            self.assertIsNotNone(report_id)
            detail = repo.get_report(client_scope="test-client-college", report_id=report_id)
            self.assertIsNotNone(detail)
            serialized = detail.model_dump_json()
            for secret in ("482913", "98765 43210", "student.fee@ybl", "hr@gmail.com", "12345678901234"):
                self.assertNotIn(secret, serialized)
        finally:
            set_report_repository(None)


if __name__ == "__main__":
    unittest.main()
