"""Privacy-preserving redaction helpers applied before persisting analysis reports.

Guarantees that OTPs, passwords, PINs, MPINs, CVVs, Aadhaar/PAN numbers,
card/account numbers, and raw URL query parameters, matrix params, fragments,
or embedded credentials are never written to persistent storage.
"""

import re

MAX_TARGET_SUMMARY_LENGTH = 240

_URL_IN_TEXT_RE = re.compile(r"https?://[^\s<>\"']+", re.IGNORECASE)
_PATH_MATRIX_RE = re.compile(r";[^/]*")

# Key/value style secrets (e.g., "password: MySecret!", "OTP is 482913", "cvv=123", "upi pin 9876")
_SECRET_VALUE_RE = re.compile(
    r"(?i)\b(otp|one[- ]time password|verification code|security code|"
    r"password|passcode|mpin|upi[- ]?pin|atm[- ]?pin|pin|cvv|cvc)\b"
    r"(\s*(?:[:=\-]|is\b|was\b|code\b)?\s*)"
    r"([A-Za-z0-9!@#$%^&*_.\-]{3,32})"
)

# Digits immediately preceding a secret keyword (e.g., "482913 is your OTP")
_DIGITS_BEFORE_SECRET_RE = re.compile(
    r"(?i)\b(\d{4,8})\b(\s+(?:is|was)?\s*(?:your\s+|the\s+)?(?:otp|one[- ]time password|verification code|security code|pin|mpin|cvv))\b"
)

# Indian PAN format (strict uppercase: 5 letters + 4 digits + 1 letter)
_PAN_RE = re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b")

# Card / long bank account numbers (13–19 digits with optional spaces or hyphens)
_CARD_OR_ACCOUNT_RE = re.compile(r"\b(?:\d[\s\-]?){13,19}\b")

# Aadhaar-like 12-digit numbers (e.g., 1234 5678 9012 or 123456789012)
_AADHAAR_RE = re.compile(r"\b\d{4}[\s\-]?\d{4}[\s\-]?\d{4}\b")

# Standalone 4–6 digit OTP/PIN/CVV phrases in Indic scripts (no \b around Indic chars)
_INDIC_SECRET_DIGITS_RE = re.compile(
    r"(ओटीपी|पिन|पासवर्ड|सीवीवी|ಒಟಿಪಿ|ಪಿನ್|ಪಾಸ್‌ವರ್ಡ್|ಪಾಸ್ವರ್ಡ್|ஓடிபி|பின்|கடவுச்சொல்|ఓటీపీ|పిన్|పాస్‌వర్డ్|పాస్వర్డ్)"
    r"([^\d\n]{0,12})"
    r"(\d{3,8})"
)


def sanitize_url_for_storage(raw_url: str) -> str:
    """Strip userinfo, semicolon matrix path params, query values, and fragments from a URL."""
    without_fragment = raw_url.split("#", 1)[0]
    has_query = "?" in without_fragment
    base = without_fragment.split("?", 1)[0]
    safe_base = _PATH_MATRIX_RE.sub(";[REDACTED]", base) if ";" in base else base
    if "://" in safe_base:
        scheme, rest = safe_base.split("://", 1)
        if "/" in rest:
            authority, path = rest.split("/", 1)
            path = "/" + path
        else:
            authority, path = rest, ""
        if "@" in authority:
            authority = authority.rsplit("@", 1)[-1]
        safe_base = f"{scheme}://{authority}{path}"
    return f"{safe_base}?[REDACTED]" if has_query else safe_base


def redact_sensitive_text(text: str, *, max_length: int = MAX_TARGET_SUMMARY_LENGTH) -> str:
    """Redact credentials, OTPs, PINs, CVVs, Aadhaar/PAN, card numbers, and URL secrets."""
    if not text:
        return ""

    # Collapse whitespace to a compact single-line summary.
    cleaned = " ".join(text.split())

    # 1. Sanitize any embedded HTTP/HTTPS URLs first.
    cleaned = _URL_IN_TEXT_RE.sub(lambda m: sanitize_url_for_storage(m.group(0)), cleaned)

    # 2. Redact PAN, long card/account numbers, and 12-digit Aadhaar-like sequences.
    cleaned = _PAN_RE.sub("[REDACTED_PAN]", cleaned)
    cleaned = _CARD_OR_ACCOUNT_RE.sub("[REDACTED_NUMBER]", cleaned)
    cleaned = _AADHAAR_RE.sub("[REDACTED_ID]", cleaned)

    # 3. Redact OTP/PIN/CVV/password values before or after keywords.
    cleaned = _DIGITS_BEFORE_SECRET_RE.sub(r"[REDACTED]\2", cleaned)
    cleaned = _SECRET_VALUE_RE.sub(lambda m: f"{m.group(1)}{m.group(2)}[REDACTED]", cleaned)
    cleaned = _INDIC_SECRET_DIGITS_RE.sub(lambda m: f"{m.group(1)}{m.group(2)}[REDACTED]", cleaned)

    if len(cleaned) <= max_length:
        return cleaned
    return cleaned[: max(0, max_length - 1)].rstrip() + "…"
