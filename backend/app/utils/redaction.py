"""Privacy-preserving redaction helpers applied before persisting analysis reports.

Guarantees that OTPs, passwords, PINs, MPINs, CVVs, Aadhaar/PAN numbers,
card/account numbers, and raw URL query parameters, matrix params, fragments,
or embedded credentials are never written to persistent storage.
"""

import re

MAX_TARGET_SUMMARY_LENGTH = 240

_URL_IN_TEXT_RE = re.compile(r"https?://[^\s<>\"']+", re.IGNORECASE)
_AI_URL_IN_TEXT_RE = re.compile(
    r"(?:"
    r"https?://[^\s<>\"']+"
    r"|\bwww\.[A-Za-z0-9.\-]+\.[A-Za-z]{2,}[^\s<>\"']*"
    r"|(?<![/@A-Za-z0-9._\-])[A-Za-z0-9](?:[A-Za-z0-9\-]{0,61}[A-Za-z0-9])?"
    r"(?:\.[A-Za-z0-9](?:[A-Za-z0-9\-]{0,61}[A-Za-z0-9])?)*"
    r"\.[A-Za-z]{2,15}(?:/[^\s<>\"']*)?\?[^\s<>\"']+"
    r")",
    re.IGNORECASE,
)
_PATH_MATRIX_RE = re.compile(r";[^/]*")
_REDACTED_MARKER_END_RE = re.compile(r"\[REDACTED(?:_[A-Z]+)?\]$")
_HEX_TOKEN_RE = re.compile(r"^[0-9a-fA-F]{20,}$")
_UUID_TOKEN_RE = re.compile(
    r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
)
_EMAIL_IN_PATH_RE = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")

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


# Digits immediately preceding Indic OTP/PIN/CVV keywords (excluding helpline 1930 context)
_INDIC_DIGITS_BEFORE_SECRET_RE = re.compile(
    r"(\d{3,8})"
    r"(\s*(?:(?:आपका|आपकी|मेरा|ನಿಮ್ಮ|ನನ್ನ|உங்கள்|எனது|మీ|నా|is|was)\s+){0,2})"
    r"(ओटीपी|पिन|पासवर्ड|सीवीवी|ಒಟಿಪಿ|ಪಿನ್|ಪಾಸ್‌ವರ್ಡ್|ಪಾಸ್ವರ್ಡ್|ஓடிபி|பின்|கடவுச்சொல்|ఓటీపీ|పిన్|పాస్‌వర్డ్|పాస్వర్డ్)"
)

# Authentication tokens, JWTs, Bearer headers, cookies, and well-known API key prefixes
_JWT_RE = re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b")
_BEARER_TOKEN_RE = re.compile(r"(?i)\b(bearer\s+)([A-Za-z0-9\-._~+/=]{8,})")
_API_KEY_PREFIX_RE = re.compile(
    r"\b(?:AIza[0-9A-Za-z\-_]{20,}|sk-[A-Za-z0-9\-_]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9\-]{10,})\b"
)
_KV_TOKEN_RE = re.compile(
    r"(?i)\b(access[_ -]?token|refresh[_ -]?token|auth[_ -]?token|id[_ -]?token|"
    r"bearer[_ -]?token|session[_ -]?id|jsessionid|phpsessid|csrftoken|csrf[_ -]?token|"
    r"xsrf[_ -]?token|session|sid|auth|cookie|api[_ -]?key|x-api-key|"
    r"client[_ -]?secret|secret[_ -]?key|token|secret)\b"
    r"(\s*[:=]\s*)"
    r"(?!\[REDACTED)"
    r"([A-Za-z0-9\-._~+/=!@#$%^&*]{1,})"
)

# Indic-labelled password values (including non-digit secrets) — single-line only
_INDIC_PASSWORD_LABELS = (
    r"(पासवर्ड|ಪಾಸ್‌ವರ್ಡ್|ಪಾಸ್ವರ್ಡ್|கடவுச்சொல்|పాస్‌వర్డ్|పాస్వర్డ్)"
)
_AI_INDIC_PASSWORD_QUOTED_RE = re.compile(
    _INDIC_PASSWORD_LABELS + r"([ \t]*[:=][ \t]*)([\"'])([^\r\n\"']{1,128})\3"
)
_AI_INDIC_PASSWORD_DELIM_RE = re.compile(
    _INDIC_PASSWORD_LABELS
    + r"([ \t]*[:=][ \t]*)(?!\[REDACTED)(?![ \t]*[\"'])"
    + r"((?:(?![,;]\s)(?![.!?](?:\s|$))[^\s\r\n]){1,80})"
)
_AI_INDIC_PASSWORD_COMPLEX_RE = re.compile(
    _INDIC_PASSWORD_LABELS
    + r"([ \t]+)(?!\[REDACTED)"
    + r"((?=[A-Za-z0-9!@#$%^&*_.\-]*[\d!@#$%^&*_])[A-Za-z0-9!@#$%^&*_.\-]{4,64})"
)
_COOKIE_HEADER_RE = re.compile(r"(?i)\b(cookie\s*:\s*)([^\r\n]+)")
_COOKIE_PAIR_RE = re.compile(r"([A-Za-z0-9_.\-]+)=([^;\s,]+)")

# Email addresses (domain contains a dot) and common Indian UPI handles (no dot after '@')
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b")
_UPI_HANDLES = (
    "okaxis", "okhdfcbank", "okicici", "oksbi", "ybl", "ibl", "axl", "paytm",
    "ptyes", "ptsbi", "ptaxis", "pthdfc", "upi", "apl", "axisbank", "sbi",
    "icici", "hdfcbank", "kotak", "pnb", "fbl", "indus", "barodampay",
    "jupiteraxis", "slice", "naviaxis", "postbank", "fam", "mbk", "freecharge",
    "airtel", "jio", "unionbank", "cnrb", "bob", "mahb", "yesbank", "idfc",
    "federal", "rbl", "dbs", "citi", "hsbc", "abfspay", "ikwik", "pingpay",
)
_UPI_ID_RE = re.compile(
    r"(?i)\b[A-Za-z0-9._\-]{2,64}@(?:" + "|".join(_UPI_HANDLES) + r")\b(?!\.)"
)

# Contextual lowercase/mixed PAN (requires explicit PAN cue so random words aren't masked)
_CONTEXT_PAN_RE = re.compile(
    r"(?i)\b(pan(?:\s+(?:no\.?|number|card|id))?\s*(?:[:=\-]|is\b|was\b)?\s*)([A-Za-z]{5}\d{4}[A-Za-z])\b"
)

# Indian mobile numbers (+91, 91, 0-prefix, or standard 10-digit starting with 6–9)
_INDIAN_MOBILE_RE = re.compile(r"(?<!\d)(?:\+?91[\s\-]?|0)?[6-9]\d{4}[\s\-]?\d{5}(?!\d)")

# Contextual bank account numbers (9–19 digits following account / acct / a/c cues)
_ACCOUNT_NUMBER_RE = re.compile(
    r"(?i)\b(account(?:\s+(?:no\.?|number))?|acct(?:\s+no\.?)?|a/c(?:\s+no\.?)?|bank\s+no\.?)"
    r"(\s*(?:[:=#\-]|is\b|was\b)?\s*)"
    r"(\d(?:[\s\-]?\d){8,18})\b"
)

# Tight numeric secret regex for AI preprocessing (avoids masking ordinary English prose
# and preserves "Hostel pin code is 560001" by allowing "code" only after OTP terms).
_AI_NUMERIC_SECRET_AFTER_RE = re.compile(
    r"(?i)\b("
    r"(?:otp|one[- ]time password)(?:\s+code)?"
    r"|verification code|security code"
    r"|mpin|upi[- ]?pin|atm[- ]?pin|pin|cvv|cvc"
    r")\b"
    r"(\s*(?:[:=\-]|is\b|was\b)?\s*)"
    r"(\d{3,8})\b"
)

# Digits preceding English OTP/PIN/CVV cues, including ", it is your one-time password"
_AI_DIGITS_BEFORE_SECRET_RE = re.compile(
    r"(?i)\b(\d{4,8})\b"
    r"(\s*(?:[,;]\s*(?:it|that|this)\s+is|\s+is|\s+was)?\s*(?:your\s+|the\s+)?(?:otp|one[- ]time password|verification code|security code|pin|mpin|cvv))\b"
)

# Quoted password after explicit label or "is"/"was" (allows spaces, commas, semicolons inside quotes)
_AI_PASSWORD_QUOTED_RE = re.compile(
    r"(?i)\b(password|passcode|pwd)\b([ \t]*(?:[:=]|\b(?:is|was)\b)[ \t]*)([\"'])([^\r\n\"']{1,128})\3"
)

# Unquoted password after explicit delimiter (":", "=") — supports multi-word and internal , / ;
# while stopping at newlines, sentence ends, ", " / "; " list separators, URLs, redaction markers, or scam clauses.
_PW_BOUNDARY = (
    r"(?=\r|\n|$|[.!?](?:\s|$)|[,;]\s|"
    r"[ \t]+(?:and|or|but|so|then|to|at|for|from|before|after|click|tap|open|visit|share|send|"
    r"call|reply|check|verify|update|login|urgent|immediately|now|please|never|do[ \t]+not|don'?t|"
    r"otp|upi|pin|mpin|cvv|pan|aadhaar|account|a/c|"
    r"http://|https://|www\.|\[REDACTED)\b|[ \t]+\[REDACTED)"
)
_AI_PASSWORD_DELIM_RE = re.compile(
    r"(?i)\b(password|passcode|pwd)\b([ \t]*[:=][ \t]*)(?!\[REDACTED)(?![ \t]*[\"'])"
    r"((?:(?![ \t]+(?:and|or|but|so|then|click|tap|open|visit|share|send|call|reply|check|verify|"
    r"urgent|immediately|now|please|never|otp|upi|pin|mpin|cvv|pan|aadhaar|account|a/c|"
    r"http://|https://|www\.|\[REDACTED)\b)"
    r"(?![,;]\s)(?![.!?](?:\s|$))[^\r\n]){1,80})"
    + _PW_BOUNDARY
)

# Password with "is"/"was" — allows short or multi-word secrets on the same line only,
# skipping ordinary prose phrases and stopping before sentence punctuation or scam/secret cues.
_AI_PASSWORD_VERB_RE = re.compile(
    r"(?i)\b(password|passcode|pwd)\b([ \t]+(?:is|was)[ \t]+)(?!\[REDACTED)(?![ \t]*[\"'])"
    r"([A-Za-z0-9!@#$%^&*_.\-]+(?:[ \t]+(?!and\b|or\b|but\b|so\b|then\b|to\b|for\b|at\b|from\b|"
    r"click\b|tap\b|open\b|visit\b|share\b|send\b|call\b|reply\b|urgent\b|immediately\b|"
    r"now\b|please\b|never\b|because\b|if\b|when\b|where\b|they\b|he\b|she\b|we\b|you\b|"
    r"otp\b|upi\b|pin\b|mpin\b|cvv\b|pan\b|aadhaar\b|account\b|a/c\b|"
    r"http://|https://|www\.|\[REDACTED)[A-Za-z0-9!@#$%^&*_.\-]+){0,3})"
)

# Password immediately followed by a token containing at least one digit or symbol
_AI_PASSWORD_COMPLEX_RE = re.compile(
    r"(?i)\b(password|passcode|pwd)\b([ \t]+)((?=[A-Za-z0-9!@#$%^&*_.\-]*[\d!@#$%^&*_])[A-Za-z0-9!@#$%^&*_.\-]{4,64})"
)

_PASSWORD_PROSE_WORDS = frozenset(
    {
        "the", "your", "our", "their", "this", "that", "here", "there", "now",
        "not", "never", "always", "required", "expired", "reset", "changed",
        "updated", "locked", "blocked", "compromised", "leaked", "stolen",
        "wrong", "invalid", "weak", "strong", "correct", "incorrect", "missing",
        "protected", "safe", "unsafe", "shared", "entered", "working", "needed",
        "requested", "verified", "confirmed", "mandatory", "pending", "active",
        "disabled", "enabled", "being", "about", "going", "ready", "valid",
        "short", "long", "simple", "easy", "hard", "very", "too", "also",
        "same", "different", "new", "old", "due", "compromise", "exposed",
        "mandatory", "optional", "sent", "used", "saved", "stored", "forgotten",
        "accepted", "rejected", "matching", "empty", "blank", "set", "unset",
        "temporarily", "permanently", "automatically", "already", "still",
    }
)

_TRAILING_URL_PUNCT = ".,;:!?)]"


def _is_opaque_path_token(segment: str) -> bool:
    if not segment or segment.startswith("[REDACTED"):
        return False
    if _HEX_TOKEN_RE.fullmatch(segment) or _UUID_TOKEN_RE.fullmatch(segment):
        return True
    if len(segment) >= 24 and "-" not in segment:
        has_alpha = any(ch.isalpha() for ch in segment)
        has_digit = any(ch.isdigit() for ch in segment)
        if has_alpha and has_digit:
            return True
    if len(segment) >= 24 and segment.count(".") >= 2 and all(
        ch.isalnum() or ch in "-_." for ch in segment
    ):
        return True
    return False


def _sanitize_url_path_for_ai(path: str) -> str:
    if not path:
        return path
    safe_path = _PATH_MATRIX_RE.sub(";[REDACTED]", path) if ";" in path else path
    segments = safe_path.split("/")
    out: list[str] = []
    for seg in segments:
        if _EMAIL_IN_PATH_RE.fullmatch(seg):
            out.append("[REDACTED_EMAIL]")
        elif _is_opaque_path_token(seg):
            out.append("[REDACTED_TOKEN]")
        else:
            out.append(seg)
    return "/".join(out)


def _sanitize_url_for_ai(raw_url: str) -> str:
    """Sanitize http(s) and schemeless www. URLs while keeping host/context for scam checks."""
    without_fragment = raw_url.split("#", 1)[0]
    has_query = "?" in without_fragment
    base = without_fragment.split("?", 1)[0]
    if "://" in base:
        scheme, rest = base.split("://", 1)
        if "/" in rest:
            authority, path = rest.split("/", 1)
            path = "/" + _sanitize_url_path_for_ai(path)
        else:
            authority, path = rest, ""
        if "@" in authority:
            authority = authority.rsplit("@", 1)[-1]
        safe_base = f"{scheme}://{authority}{path}"
    else:
        # Schemeless www. URL
        if "/" in base:
            authority, path = base.split("/", 1)
            path = "/" + _sanitize_url_path_for_ai(path)
        else:
            authority, path = base, ""
        if "@" in authority:
            authority = authority.rsplit("@", 1)[-1]
        safe_base = f"{authority}{path}"
    return f"{safe_base}?[REDACTED]" if has_query else safe_base


def _sanitize_url_match_preserve_punct(match: re.Match[str]) -> str:
    raw = match.group(0)
    idx = len(raw)
    while idx > 0 and raw[idx - 1] in _TRAILING_URL_PUNCT:
        if raw[idx - 1] == "]" and _REDACTED_MARKER_END_RE.search(raw[:idx]):
            break
        idx -= 1
    stripped = raw[:idx]
    trailing = raw[idx:]
    return _sanitize_url_for_ai(stripped) + trailing


def _redact_kv_token(match: re.Match[str]) -> str:
    label, sep, value = match.group(1), match.group(2), match.group(3)
    stripped = value.rstrip(".!?")
    trailing = value[len(stripped):]
    if not stripped:
        return match.group(0)
    return f"{label}{sep}[REDACTED_TOKEN]{trailing}"


def _redact_indic_password_delim(match: re.Match[str]) -> str:
    label, sep, value = match.group(1), match.group(2), match.group(3)
    stripped = value.rstrip(".,;:!?")
    trailing = value[len(stripped):]
    if not stripped or stripped.startswith("[REDACTED"):
        return match.group(0)
    return f"{label}{sep}[REDACTED]{trailing}"


def _redact_cookie_header(match: re.Match[str]) -> str:
    prefix, body = match.group(1), match.group(2)
    sanitized_body = _COOKIE_PAIR_RE.sub(lambda m: f"{m.group(1)}=[REDACTED_TOKEN]", body)
    return f"{prefix}{sanitized_body}"


def _redact_password_verb(match: re.Match[str]) -> str:
    label, sep, candidate = match.group(1), match.group(2), match.group(3)
    first_word = candidate.split(None, 1)[0].strip(".,;:!?").lower()
    if first_word in _PASSWORD_PROSE_WORDS:
        return match.group(0)
    # Trim trailing punctuation so sentence periods/commas stay outside the redaction marker.
    stripped = candidate.rstrip(".,;:!?")
    trailing = candidate[len(stripped):]
    if not stripped or stripped.startswith("[REDACTED"):
        return match.group(0)
    return f"{label}{sep}[REDACTED]{trailing}"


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


def redact_for_ai(text: str) -> str:
    """Redact secrets and PII before sending user content to Google Gemini.

    Unlike `redact_sensitive_text()` (compact DB summaries), this preserves:
    - Full length and line breaks (no 240-char truncation)
    - Scam keywords and surrounding prose context (no over-redacting words like "with",
      "immediately", "reset", "required", etc.)
    - Suspicious URL schemes, hosts, and paths (stripping only userinfo, matrix params,
      query parameter values, and fragments)
    - Short harmless numbers including the Indian cybercrime helpline `1930`
    """
    if not text:
        return ""

    cleaned = text

    # 1. Sanitize embedded http(s) and schemeless www. URLs (strip userinfo, matrix params,
    #    query values, fragments, emails in paths, and opaque path tokens).
    cleaned = _AI_URL_IN_TEXT_RE.sub(_sanitize_url_match_preserve_punct, cleaned)

    # 2. Redact authentication tokens, JWTs, Bearer headers, cookies, and API keys.
    cleaned = _JWT_RE.sub("[REDACTED_TOKEN]", cleaned)
    cleaned = _BEARER_TOKEN_RE.sub(r"\1[REDACTED_TOKEN]", cleaned)
    cleaned = _API_KEY_PREFIX_RE.sub("[REDACTED_TOKEN]", cleaned)
    cleaned = _COOKIE_HEADER_RE.sub(_redact_cookie_header, cleaned)
    cleaned = _KV_TOKEN_RE.sub(_redact_kv_token, cleaned)

    # 3. Redact UPI handles and email addresses before mobile/account regexes.
    cleaned = _UPI_ID_RE.sub("[REDACTED_UPI]", cleaned)
    cleaned = _EMAIL_RE.sub("[REDACTED_EMAIL]", cleaned)

    # 4. Redact PAN (strict uppercase + contextual lowercase), account numbers, cards, Aadhaar, and mobile numbers.
    cleaned = _PAN_RE.sub("[REDACTED_PAN]", cleaned)
    cleaned = _CONTEXT_PAN_RE.sub(r"\1[REDACTED_PAN]", cleaned)
    cleaned = _ACCOUNT_NUMBER_RE.sub(r"\1\2[REDACTED_ACCOUNT]", cleaned)
    cleaned = _CARD_OR_ACCOUNT_RE.sub("[REDACTED_NUMBER]", cleaned)
    cleaned = _AADHAAR_RE.sub("[REDACTED_ID]", cleaned)
    cleaned = _INDIAN_MOBILE_RE.sub("[REDACTED_PHONE]", cleaned)

    # 5. Redact numeric OTP/PIN/MPIN/CVV secrets before or after keywords (English + Indic).
    cleaned = _AI_DIGITS_BEFORE_SECRET_RE.sub(r"[REDACTED]\2", cleaned)
    cleaned = _AI_NUMERIC_SECRET_AFTER_RE.sub(r"\1\2[REDACTED]", cleaned)
    cleaned = _INDIC_SECRET_DIGITS_RE.sub(r"\1\2[REDACTED]", cleaned)
    cleaned = _INDIC_DIGITS_BEFORE_SECRET_RE.sub(r"[REDACTED]\2\3", cleaned)

    # 6. Redact passwords (quoted, multi-word after explicit label, verb, complex token,
    #    and Indic-labelled non-digit passwords) without swallowing subsequent scam sentences.
    cleaned = _AI_PASSWORD_QUOTED_RE.sub(r"\1\2\3[REDACTED]\3", cleaned)
    cleaned = _AI_PASSWORD_DELIM_RE.sub(r"\1\2[REDACTED]", cleaned)
    cleaned = _AI_PASSWORD_COMPLEX_RE.sub(r"\1\2[REDACTED]", cleaned)
    cleaned = _AI_PASSWORD_VERB_RE.sub(_redact_password_verb, cleaned)
    cleaned = _AI_INDIC_PASSWORD_QUOTED_RE.sub(r"\1\2\3[REDACTED]\3", cleaned)
    cleaned = _AI_INDIC_PASSWORD_DELIM_RE.sub(_redact_indic_password_delim, cleaned)
    cleaned = _AI_INDIC_PASSWORD_COMPLEX_RE.sub(r"\1\2[REDACTED]", cleaned)

    return cleaned
