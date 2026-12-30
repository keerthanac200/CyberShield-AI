"""Comprehensive tests for Phase 1A pre-Gemini sensitive-data redaction."""

import io
import json
import os
import unittest
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from app.models.schemas import AnalysisProvider, ChatHistoryItem, ChatRole, ChatTopic
from app.services import ai_service, chatbot_service, gemini_service
from app.services.rule_engine import analyze_with_rules
from app.utils.redaction import redact_for_ai

_GEMINI_ENV = {
    "GEMINI_API_KEY": "test-fake-key-never-real",
    "GEMINI_MODEL": "gemini-test-model",
    "GEMINI_TIMEOUT_SECONDS": "12",
    "AI_PROVIDER": "auto",
}


def _mock_gemini_analysis(payload: dict) -> httpx.Response:
    req = httpx.Request(
        "POST",
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-test-model:generateContent",
    )
    return httpx.Response(
        status_code=200,
        json={"candidates": [{"content": {"parts": [{"text": json.dumps(payload)}]}}]},
        request=req,
    )


def _make_png_bytes() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (64, 32), color=(255, 255, 255)).save(buf, format="PNG")
    return buf.getvalue()


class TestRedactForAiUtility(unittest.TestCase):
    """Unit tests for redact_for_ai() secret masking and scam-context preservation."""

    def test_redacts_all_required_secret_categories(self) -> None:
        jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyMTIzIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6y"
        raw = (
            "URGENT scam message!\n"
            "OTP is 482913 and 654321 is your OTP.\n"
            "password: SuperSecretPassword1\n"
            "Your passcode is Hunter22.\n"
            "UPI PIN 9876, MPIN=4321, ATM PIN: 2468, CVV 321.\n"
            "Aadhaar 1234 5678 9012, PAN ABCDE1234F.\n"
            "Bank account no: 12345678901234, card 4111-1111-1111-1111.\n"
            f"Authorization: Bearer tok_live_abc123def456, token=mySecretToken99, {jwt}\n"
            "api_key: AIzaSyDummyKeyForUnitTestsOnly0123456789"
        )
        redacted = redact_for_ai(raw)

        secrets = (
            "482913",
            "654321",
            "SuperSecretPassword1",
            "Hunter22",
            "9876",
            "4321",
            "2468",
            "321",
            "1234 5678 9012",
            "ABCDE1234F",
            "12345678901234",
            "4111-1111-1111-1111",
            "tok_live_abc123def456",
            "mySecretToken99",
            jwt,
            "AIzaSyDummyKeyForUnitTestsOnly0123456789",
        )
        for secret in secrets:
            with self.subTest(secret=secret):
                self.assertNotIn(secret, redacted)

        # Preserves structure (newlines, full length, scam context).
        self.assertIn("\n", redacted)
        self.assertIn("URGENT scam message!", redacted)
        self.assertIn("OTP", redacted)
        self.assertIn("UPI PIN", redacted)
        self.assertIn("Aadhaar", redacted)
        self.assertIn("PAN", redacted)
        self.assertTrue(redacted.count("[REDACTED") >= 10)

    def test_preserves_suspicious_urls_while_stripping_query_params_and_credentials(self) -> None:
        raw = (
            "Verify KYC at http://user:pass@sbi-kyc-update.xyz/login;jsessionid=SID999"
            "?otp=482913&token=SECRET_TOK#frag."
        )
        redacted = redact_for_ai(raw)
        self.assertIn("http://sbi-kyc-update.xyz/login;[REDACTED]?[REDACTED].", redacted)
        for secret in ("user:pass", "SID999", "482913", "SECRET_TOK", "#frag"):
            self.assertNotIn(secret, redacted)

    def test_preserves_1930_helpline_and_ordinary_prose_or_amounts(self) -> None:
        raw = (
            "If someone says your password is required or asks you to share your OTP immediately, "
            "do not comply. Never share your OTP with anyone. Pay Rs. 5000 registration fee? No! "
            "Call helpline 1930 or visit https://cybercrime.gov.in/ immediately."
        )
        redacted = redact_for_ai(raw)
        self.assertIn("1930", redacted)
        self.assertIn("password is required", redacted)
        self.assertIn("OTP immediately", redacted)
        self.assertIn("OTP with anyone", redacted)
        self.assertIn("Rs. 5000", redacted)
        self.assertIn("https://cybercrime.gov.in/", redacted)
        self.assertNotIn("[REDACTED", redacted)

    def test_preserves_full_length_beyond_report_summary_limit(self) -> None:
        prefix = "Normal notice. " * 25  # > 350 chars
        raw = prefix + "URGENT: Share OTP 482913 at http://fake-bank.xyz/login?tok=SECRET."
        redacted = redact_for_ai(raw)
        self.assertGreater(len(redacted), 240)
        self.assertIn("http://fake-bank.xyz/login?[REDACTED].", redacted)
        self.assertNotIn("482913", redacted)
        self.assertNotIn("SECRET", redacted)

    def test_indic_secrets_redacted_and_1930_preserved(self) -> None:
        samples = [
            ("आपका ओटीपी 998877 किसी को न बताएं। 1930 पर कॉल करें।", "998877"),
            ("482913 आपका ओटीपी है, तुरंत कॉल 1930", "482913"),
            ("ನಿಮ್ಮ ಒಟಿಪಿ 112233 ಹಂಚಿಕೊಳ್ಳಬೇಡಿ, 1930 ಕ್ಕೆ ಕರೆ ಮಾಡಿ", "112233"),
            ("உங்கள் ஓடிபி 445566 பகிர வேண்டாம், 1930 அழைக்கவும்", "445566"),
            ("మీ ఓటీపీ 778899 ఎవరికీ చెప్పకండి, 1930 కు కాల్ చేయండి", "778899"),
        ]
        for text, secret in samples:
            with self.subTest(text=text):
                redacted = redact_for_ai(text)
                self.assertNotIn(secret, redacted)
                self.assertIn("1930", redacted)

    def test_idempotent_on_already_redacted_text(self) -> None:
        raw = "OTP is 482913, password: MyPassword9, https://evil.xyz/a?tok=SECRET123"
        once = redact_for_ai(raw)
        twice = redact_for_ai(once)
        self.assertEqual(once, twice)
        self.assertNotIn("[REDACTED]]", twice)

        wrapped = "(See https://evil.xyz/a?tok=SECRET123)."
        wrapped_once = redact_for_ai(wrapped)
        self.assertEqual(wrapped_once, "(See https://evil.xyz/a?[REDACTED]).")
        self.assertEqual(redact_for_ai(wrapped_once), wrapped_once)

    def test_short_harmless_numbers_and_account_words_not_overmasked(self) -> None:
        text = "Call 1930 within 24 hours. Scholarship stipend Rs. 30,000 for 2026 batch. Token amount Rs. 500."
        self.assertEqual(redact_for_ai(text), text)

    def test_security_review_regressions_otp_and_passwords(self) -> None:
        self.assertEqual(
            redact_for_ai("Your OTP code is 482913 for login."),
            "Your OTP code is [REDACTED] for login.",
        )
        self.assertEqual(
            redact_for_ai("Do not share 482913, it is your one-time password."),
            "Do not share [REDACTED], it is your one-time password.",
        )
        self.assertEqual(
            redact_for_ai("Hostel pin code is 560001."),
            "Hostel pin code is 560001.",
        )

        pw_cases = [
            ('password="My Secret Pass 1!"', 'password="[REDACTED]"', "My Secret Pass 1!"),
            ("password: correct horse battery staple", "password: [REDACTED]", "correct horse battery staple"),
            ("My password is my dog max", "My password is [REDACTED]", "my dog max"),
            ("password: My;Secret;Pass", "password: [REDACTED]", "My;Secret;Pass"),
            ("password: My,Secret!99", "password: [REDACTED]", "My,Secret!99"),
        ]
        for raw, expected, secret in pw_cases:
            with self.subTest(raw=raw):
                out = redact_for_ai(raw)
                self.assertEqual(out, expected)
                self.assertNotIn(secret, out)

        # Quoted passwords with comma/semicolon and subsequent scam sentence intact
        quoted_multi = (
            'My password is "My,Secret;Pass 1!". '
            "URGENT: Click http://fake-bank.xyz/login immediately or your account is blocked!"
        )
        out_qm = redact_for_ai(quoted_multi)
        self.assertNotIn("My,Secret;Pass 1!", out_qm)
        self.assertIn('"[REDACTED]"', out_qm)
        self.assertIn("URGENT: Click http://fake-bank.xyz/login immediately or your account is blocked!", out_qm)

        # Unquoted multi-word password must NOT swallow subsequent scam sentence or clauses
        delim_multi = "password: correct horse battery staple. Click http://evil.xyz immediately!"
        out_dm = redact_for_ai(delim_multi)
        self.assertNotIn("correct horse battery staple", out_dm)
        self.assertIn("Click http://evil.xyz immediately!", out_dm)

        verb_multi = "My password is secret123 and they asked me to click http://evil.xyz now."
        out_vm = redact_for_ai(verb_multi)
        self.assertNotIn("secret123", out_vm)
        self.assertIn("and they asked me to click http://evil.xyz now.", out_vm)

        # Ordinary prose must not be redacted
        self.assertEqual(
            redact_for_ai("Your password is required to continue."),
            "Your password is required to continue.",
        )

    def test_security_review_regressions_phones_emails_upi_tokens_pan_urls(self) -> None:
        # Indian mobile formats
        for raw, phone in (
            ("Call me on 9876543210 for refund.", "9876543210"),
            ("WhatsApp +91 98765 43210 immediately.", "+91 98765 43210"),
            ("Contact 91-9876543210 for KYC.", "91-9876543210"),
            ("Dial 09876543210 urgently.", "09876543210"),
        ):
            with self.subTest(phone=phone):
                out = redact_for_ai(raw)
                self.assertIn("[REDACTED_PHONE]", out)
                self.assertNotIn(phone, out)

        # Email addresses
        email_out = redact_for_ai("Email hr.jobs2026@gmail.com or support@bank.co.in immediately.")
        self.assertNotIn("hr.jobs2026@gmail.com", email_out)
        self.assertNotIn("support@bank.co.in", email_out)
        self.assertEqual(email_out.count("[REDACTED_EMAIL]"), 2)

        # Common UPI IDs
        for raw, upi in (
            ("Send Rs 500 to scammer.name@okaxis", "scammer.name@okaxis"),
            ("Transfer to 9876543210@ybl now", "9876543210@ybl"),
            ("Pay via rahul_123@paytm", "rahul_123@paytm"),
        ):
            with self.subTest(upi=upi):
                out = redact_for_ai(raw)
                self.assertIn("[REDACTED_UPI]", out)
                self.assertNotIn(upi, out)
                self.assertEqual(redact_for_ai(out), out)

        # Lowercase PAN only with explicit PAN context
        self.assertEqual(redact_for_ai("pan is abcde1234f"), "pan is [REDACTED_PAN]")
        self.assertEqual(redact_for_ai("PAN: zyxwv9876a"), "PAN: [REDACTED_PAN]")
        self.assertEqual(redact_for_ai("reference abcde1234f unchanged"), "reference abcde1234f unchanged")

        # Tokens: session=, sid=, auth=, Cookie:, short token=
        self.assertNotIn("SUPERSECRETVALUE123", redact_for_ai("Cookie: session=SUPERSECRETVALUE123; sid=XYZ123"))
        self.assertNotIn("XYZ123", redact_for_ai("Cookie: session=SUPERSECRETVALUE123; sid=XYZ123"))
        self.assertNotIn("SESS9988", redact_for_ai("session=SESS9988 sid=SID44 auth=AUTH77"))
        self.assertNotIn("SID44", redact_for_ai("session=SESS9988 sid=SID44 auth=AUTH77"))
        self.assertNotIn("AUTH77", redact_for_ai("session=SESS9988 sid=SID44 auth=AUTH77"))
        self.assertEqual(redact_for_ai("token=abc12"), "token=[REDACTED_TOKEN]")

        # URLs: schemeless www., path tokens, emails in path, repeated idempotence
        schemeless = "Visit www.evil-kyc.xyz/login?code=SECRET_CODE&user=bob"
        s_out = redact_for_ai(schemeless)
        self.assertEqual(s_out, "Visit www.evil-kyc.xyz/login?[REDACTED]")
        self.assertEqual(redact_for_ai(s_out), s_out)

        path_tok = "Click https://bank.example/reset-password/9f8e7d6c5b4a3210fedcba9876543210"
        pt_out = redact_for_ai(path_tok)
        self.assertEqual(pt_out, "Click https://bank.example/reset-password/[REDACTED_TOKEN]")
        self.assertEqual(redact_for_ai(pt_out), pt_out)

        path_email = "Click https://bank.example/verify/john.doe@example.com"
        pe_out = redact_for_ai(path_email)
        self.assertEqual(pe_out, "Click https://bank.example/verify/[REDACTED_EMAIL]")
        self.assertEqual(redact_for_ai(pe_out), pe_out)

        # Readable slug must NOT be treated as an opaque path token
        slug = "Read https://cybercrime.gov.in/national-cyber-crime-reporting-portal"
        self.assertEqual(redact_for_ai(slug), slug)

    def test_indic_labelled_non_digit_passwords_preserve_newlines_and_sentences(self) -> None:
        cases = [
            ("पासवर्ड: SecretPass!99\nअन्य वाक्य", "पासवर्ड: [REDACTED]\nअन्य वाक्य", "SecretPass!99"),
            ("ಪಾಸ್‌ವರ್ಡ್: KnPass#22\nಬೇರೆ ಸಾಲು", "ಪಾಸ್‌ವರ್ಡ್: [REDACTED]\nಬೇರೆ ಸಾಲು", "KnPass#22"),
            ("கடவுச்சொல்: TaPass$11. அடுத்த வாக்கியம்", "கடவுச்சொல்: [REDACTED]. அடுத்த வாக்கியம்", "TaPass$11"),
            ("పాస్‌వర్డ్: TePass@44\nఇతర వాక్యం", "పాస్‌వర్డ్: [REDACTED]\nఇతర వాక్యం", "TePass@44"),
            ('पासवर्ड="My,Secret;Pass 1!"\n1930 पर कॉल करें', 'पासवर्ड="[REDACTED]"\n1930 पर कॉल करें', "My,Secret;Pass 1!"),
        ]
        for raw, expected, secret in cases:
            with self.subTest(raw=raw):
                out = redact_for_ai(raw)
                self.assertEqual(out, expected)
                self.assertNotIn(secret, out)
                self.assertEqual(redact_for_ai(out), out)

    def test_short_explicit_tokens_redacted_and_prose_preserved(self) -> None:
        self.assertEqual(redact_for_ai("token=abc"), "token=[REDACTED_TOKEN]")
        self.assertEqual(redact_for_ai("Your token=abc."), "Your token=[REDACTED_TOKEN].")
        self.assertEqual(redact_for_ai("(token=x, sid=y; auth=z)"), "(token=[REDACTED_TOKEN], sid=[REDACTED_TOKEN]; auth=[REDACTED_TOKEN])")
        self.assertEqual(redact_for_ai("session=s1 cookie=c1"), "session=[REDACTED_TOKEN] cookie=[REDACTED_TOKEN]")
        # Idempotence on short tokens
        once = redact_for_ai("token=abc session=s1 sid=y auth=z cookie=c1")
        self.assertEqual(redact_for_ai(once), once)
        # Ordinary prose mentioning "token" must remain intact
        for prose in (
            "Pay token amount of Rs. 500.",
            "This is a token of appreciation.",
        ):
            self.assertEqual(redact_for_ai(prose), prose)

    def test_schemeless_domain_query_urls_and_ordinary_dotted_text(self) -> None:
        schemeless_cases = [
            ("Visit evil-kyc.xyz/login?tok=SECRET99", "Visit evil-kyc.xyz/login?[REDACTED]", "SECRET99"),
            ("Open sub.fake-bank.co.in/auth?otp=482913&sid=XYZ#frag.", "Open sub.fake-bank.co.in/auth?[REDACTED].", "482913"),
            ("Check evil-kyc.xyz?a=1&b=2!", "Check evil-kyc.xyz?[REDACTED]!", "b=2"),
        ]
        for raw, expected, secret in schemeless_cases:
            with self.subTest(raw=raw):
                out = redact_for_ai(raw)
                self.assertEqual(out, expected)
                self.assertNotIn(secret, out)
                self.assertEqual(redact_for_ai(out), out)

        # Ordinary dotted text must NOT be treated as URLs
        for benign in (
            "a.b",
            "version 1.2",
            "student.name",
            "Contact Dr. Sharma for Rs. 500 receipt.",
        ):
            with self.subTest(benign=benign):
                self.assertEqual(redact_for_ai(benign), benign)


class TestPreGeminiServiceProtection(unittest.IsolatedAsyncioTestCase):
    """Verify Gemini receives redacted content while local rule detection stays intact."""

    async def test_analyze_text_sends_redacted_message_to_gemini(self) -> None:
        captured_prompt = ""

        def handler(req: httpx.Request) -> httpx.Response:
            nonlocal captured_prompt
            body = json.loads(req.content.decode("utf-8"))
            captured_prompt = body["contents"][0]["parts"][0]["text"]
            return _mock_gemini_analysis(
                {
                    "risk_level": "critical",
                    "risk_score": 92,
                    "suspicious_indicators": ["Requests OTP", "Suspicious link"],
                    "explanation": "High-risk phishing message asking for OTP.",
                    "recommended_actions": ["Do not share OTP.", "Call 1930 if exposed."],
                }
            )

        raw_message = (
            "URGENT: Account blocked! Share OTP 482913, password: SecretPass123, "
            "PAN ABCDE1234F, account no 987654321098, at "
            "http://sbi-kyc-update.xyz/login?token=MY_SECRET_TOKEN. Call 1930 if unsure."
        )
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            with patch.dict(os.environ, _GEMINI_ENV):
                res = await ai_service.analyze_text(raw_message, http_client=client)

        self.assertEqual(res.analysis_provider, AnalysisProvider.GEMINI)
        for secret in ("482913", "SecretPass123", "ABCDE1234F", "987654321098", "MY_SECRET_TOKEN"):
            self.assertNotIn(secret, captured_prompt)
        self.assertIn("http://sbi-kyc-update.xyz/login?[REDACTED]", captured_prompt)
        self.assertNotIn("[REDACTED]]", captured_prompt)
        self.assertIn("URGENT: Account blocked!", captured_prompt)
        self.assertIn("1930", captured_prompt)

    async def test_local_rule_engine_receives_original_unmodified_text_on_fallback(self) -> None:
        raw_message = "URGENT: Your bank account is blocked. Share OTP 482913 immediately."
        baseline = analyze_with_rules(raw_message, is_fallback=True)

        def fail_handler(req: httpx.Request) -> httpx.Response:
            return httpx.Response(status_code=500, json={"error": "down"}, request=req)

        async with httpx.AsyncClient(transport=httpx.MockTransport(fail_handler)) as client:
            with patch.dict(os.environ, _GEMINI_ENV):
                fallback = await ai_service.analyze_text(raw_message, http_client=client)

        self.assertEqual(fallback.analysis_provider, AnalysisProvider.RULE_BASED)
        self.assertTrue(fallback.is_fallback)
        self.assertEqual(fallback.risk_score, baseline.risk_score)
        self.assertEqual(fallback.risk_level, baseline.risk_level)
        self.assertEqual(fallback.suspicious_indicators, baseline.suspicious_indicators)

    async def test_chatbot_redacts_message_and_history_before_gemini_and_preserves_1930(self) -> None:
        captured_prompt = ""

        def handler(req: httpx.Request) -> httpx.Response:
            nonlocal captured_prompt
            body = json.loads(req.content.decode("utf-8"))
            captured_prompt = body["contents"][0]["parts"][0]["text"]
            return _mock_gemini_analysis(
                {
                    "reply": "Do not share any more codes and freeze your account with your bank.",
                    "topic": "financial_cybercrime",
                    "next_steps": ["Contact your bank immediately."],
                    "suggested_questions": ["How do I report at cybercrime.gov.in?"],
                    "include_emergency": True,
                    "detected_language": "en",
                }
            )

        history = [
            ChatHistoryItem(
                role=ChatRole.USER,
                content="My OTP 556677 and Aadhaar 1234 5678 9012 were asked on http://fake.xyz/kyc?tok=HIST_TOK",
            ),
            ChatHistoryItem(role=ChatRole.ASSISTANT, content="Never share those details."),
        ]
        question = (
            "I transferred money and shared password: ChatPass99, CVV 789, PAN ZZZZZ9999Z, "
            "and token=LIVE_TOK_123. Should I call 1930?"
        )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            with patch.dict(os.environ, _GEMINI_ENV):
                res = await chatbot_service.answer_chat_question(
                    question,
                    history=history,
                    http_client=client,
                )

        self.assertEqual(res.analysis_provider, AnalysisProvider.GEMINI)
        self.assertEqual(res.topic, ChatTopic.FINANCIAL_CYBERCRIME)
        self.assertTrue(res.emergency_guidance_included)
        self.assertIn("1930", res.reply)
        self.assertTrue(any(c.value == "1930" for c in res.official_contacts))

        for secret in (
            "556677",
            "1234 5678 9012",
            "HIST_TOK",
            "ChatPass99",
            "789",
            "ZZZZZ9999Z",
            "LIVE_TOK_123",
        ):
            self.assertNotIn(secret, captured_prompt)
        self.assertIn("http://fake.xyz/kyc?[REDACTED]", captured_prompt)
        self.assertIn("1930", captured_prompt)

    async def test_direct_gemini_service_call_also_redacts_defense_in_depth(self) -> None:
        captured_prompt = ""

        def handler(req: httpx.Request) -> httpx.Response:
            nonlocal captured_prompt
            body = json.loads(req.content.decode("utf-8"))
            captured_prompt = body["contents"][0]["parts"][0]["text"]
            return _mock_gemini_analysis(
                {
                    "risk_level": "high",
                    "risk_score": 80,
                    "suspicious_indicators": ["OTP request"],
                    "explanation": "Flagged OTP request.",
                    "recommended_actions": ["Do not share OTP."],
                }
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            with patch.dict(os.environ, _GEMINI_ENV):
                await gemini_service.analyze_with_gemini(
                    "Share OTP 991122 and UPI PIN 4455 now",
                    client=client,
                )

        self.assertNotIn("991122", captured_prompt)
        self.assertNotIn("4455", captured_prompt)
        self.assertIn("OTP", captured_prompt)
        self.assertIn("UPI PIN", captured_prompt)


class TestScreenshotOcrPreGeminiProtection(unittest.TestCase):
    """Verify screenshot OCR text is redacted before reaching Gemini."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def setUp(self) -> None:
        from app.utils.rate_limit import reset_rate_limiter

        reset_rate_limiter()

    def test_screenshot_ocr_text_is_redacted_before_gemini(self) -> None:
        captured_prompt = ""
        ocr_text = (
            "BANK ALERT: Your KYC expired!\n"
            "OTP is 334455\n"
            "A/C 409876543210\n"
            "PAN ABCDE1234F\n"
            "Visit http://fake-kyc.xyz/verify?session=OCR_SESSION_SECRET"
        )

        async def fake_post(*args, **kwargs):
            nonlocal captured_prompt
            payload = kwargs.get("json") or args[2]
            captured_prompt = payload["contents"][0]["parts"][0]["text"]
            return _mock_gemini_analysis(
                {
                    "risk_level": "critical",
                    "risk_score": 95,
                    "suspicious_indicators": ["KYC alert", "OTP", "Suspicious domain"],
                    "explanation": "Screenshot shows a fake KYC phishing alert.",
                    "recommended_actions": ["Do not click the link."],
                }
            )

        with patch(
            "app.api.routes.screenshot.extract_text_from_image",
            return_value=ocr_text,
        ), patch(
            "app.services.gemini_service._post_once",
            side_effect=fake_post,
        ), patch.dict(os.environ, _GEMINI_ENV):
            resp = self.client.post(
                "/api/v1/analyze/screenshot",
                files={"file": ("kyc_alert.png", _make_png_bytes(), "image/png")},
            )

        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["analysis_provider"], "gemini")
        for secret in ("334455", "409876543210", "ABCDE1234F", "OCR_SESSION_SECRET"):
            self.assertNotIn(secret, captured_prompt)
        self.assertIn("http://fake-kyc.xyz/verify?[REDACTED]", captured_prompt)
        self.assertIn("BANK ALERT: Your KYC expired!", captured_prompt)
        # Response itself keeps original extracted_text contract untouched for the user.
        self.assertEqual(resp.json()["extracted_text"], ocr_text)


if __name__ == "__main__":
    unittest.main()
