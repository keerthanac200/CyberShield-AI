"""Static, SSRF-free URL safety analyzer for CyberShield AI Android WebView.

Design guarantees:
- NEVER performs outbound network requests to submitted URLs (zero SSRF risk).
- NEVER logs, caches, or sends raw query parameter values, fragments, or userinfo.
- Reuses SHORT_URL_DOMAINS, SUSPICIOUS_TLDS, score_to_risk_level, and
  UNCERTAINTY_DISCLAIMER from app.services.rule_engine.
- Optionally escalates redacted URL metadata to Gemini when include_ai=True,
  with tight timeouts, automatic rule-based fallback, and no ability to
  downgrade deterministic safety blocks.
"""

import ipaddress
import logging
import math
import os
import re
import threading
import time
import unicodedata
from collections import Counter, OrderedDict
from dataclasses import dataclass
from urllib.parse import parse_qsl, unquote, urlsplit

import httpx

from app.models.schemas import (
    AnalysisProvider,
    RiskLevel,
    UrlAction,
    UrlAnalysisResponse,
)
from app.services.gemini_service import (
    GeminiServiceError,
    analyze_url_metadata_with_gemini,
    load_gemini_config,
)
from app.services.rule_engine import (
    SHORT_URL_DOMAINS,
    SUSPICIOUS_TLDS,
    UNCERTAINTY_DISCLAIMER,
    score_to_risk_level,
)

logger = logging.getLogger(__name__)

URL_UNCERTAINTY_DISCLAIMER = (
    UNCERTAINTY_DISCLAIMER
    + " URL inspection is static and does not fetch or visit the target website."
)

_ALLOWED_SCHEMES = frozenset({"http", "https"})
_BLOCKED_SCHEMES = frozenset(
    {
        "javascript",
        "vbscript",
        "data",
        "file",
        "content",
        "blob",
        "intent",
        "android-app",
        "chrome",
        "filesystem",
        "jar",
        "view-source",
        "about",
    }
)
_EXTERNAL_APP_SCHEMES = frozenset({"upi", "tel", "sms", "mailto", "market", "geo"})

_MULTI_PART_PUBLIC_SUFFIXES = frozenset(
    {
        "co.in",
        "gov.in",
        "nic.in",
        "bank.in",
        "ac.in",
        "edu.in",
        "org.in",
        "net.in",
        "res.in",
        "gen.in",
        "firm.in",
        "ind.in",
        "co.uk",
        "org.uk",
        "gov.uk",
        "ac.uk",
        "com.au",
        "net.au",
        "org.au",
        "co.nz",
        "com.sg",
    }
)

# Map of widely impersonated brands -> verified official domain suffixes.
_BRAND_OFFICIAL_DOMAINS: dict[str, tuple[str, ...]] = {
    "sbi": ("sbi.co.in", "onlinesbi.sbi", "onlinesbi.com", "sbicard.com", "sbi.bank.in"),
    "hdfc": ("hdfcbank.com", "hdfc.com", "hdfcbank.net", "hdfc.bank.in"),
    "icici": ("icicibank.com", "icici.com", "icici.bank.in"),
    "axisbank": ("axisbank.com", "axisbank.co.in"),
    "kotak": ("kotak.com", "kotakbank.com"),
    "pnb": ("pnbindia.in", "netpnb.com"),
    "paytm": ("paytm.com", "paytmbank.com"),
    "phonepe": ("phonepe.com",),
    "gpay": ("google.com", "pay.google.com"),
    "google": ("google.com", "google.co.in", "googleapis.com", "gstatic.com", "youtube.com"),
    "paypal": ("paypal.com", "paypalobjects.com"),
    "amazon": ("amazon.in", "amazon.com", "amzn.to", "aws.amazon.com"),
    "flipkart": ("flipkart.com",),
    "microsoft": ("microsoft.com", "microsoftonline.com", "live.com", "outlook.com", "office.com"),
    "apple": ("apple.com", "icloud.com"),
    "netflix": ("netflix.com",),
    "whatsapp": ("whatsapp.com", "whatsapp.net", "wa.me"),
    "instagram": ("instagram.com",),
    "facebook": ("facebook.com", "fb.com", "meta.com"),
    "irctc": ("irctc.co.in", "irctc.com"),
    "incometax": ("incometax.gov.in", "incometaxindia.gov.in"),
    "uidai": ("uidai.gov.in", "myaadhaar.uidai.gov.in"),
    "aadhaar": ("uidai.gov.in", "myaadhaar.uidai.gov.in"),
    "npci": ("npci.org.in",),
    "epfo": ("epfindia.gov.in",),
    "aicte": ("aicte-india.org",),
    "scholarships": ("scholarships.gov.in",),
    "rbi": ("rbi.org.in",),
    "nta": ("nta.ac.in",),
    "ugc": ("ugc.gov.in",),
}

_HIGH_RISK_EXTENSIONS = (
    ".apk",
    ".xapk",
    ".exe",
    ".bat",
    ".cmd",
    ".scr",
    ".msi",
    ".ps1",
    ".vbs",
    ".jar",
    ".dll",
    ".sh",
)
_ARCHIVE_EXTENSIONS = (".zip", ".rar", ".7z", ".iso", ".dmg")

_PHISHING_KEYWORDS = (
    "login",
    "signin",
    "log-in",
    "sign-in",
    "verify",
    "verification",
    "kyc",
    "otp",
    "mpin",
    "cvv",
    "password",
    "passcode",
    "unlock",
    "suspended",
    "blocked",
    "refund",
    "cashback",
    "reward",
    "prize",
    "lottery",
    "bonus",
    "claim",
    "wallet",
    "upi",
    "webscr",
    "billing",
    "confirm-account",
    "update-account",
    "examfee",
    "hallticket",
    "admitcard",
    "recheck",
    "feepay",
    "scholarship",
)
_CREDENTIAL_KEYWORDS = frozenset(
    {
        "login",
        "signin",
        "log-in",
        "sign-in",
        "verify",
        "verification",
        "kyc",
        "otp",
        "mpin",
        "cvv",
        "password",
        "passcode",
        "billing",
        "wallet",
        "upi",
    }
)
_REDIRECT_PARAM_NAMES = frozenset(
    {
        "redirect",
        "redirect_uri",
        "redirect_url",
        "next",
        "url",
        "target",
        "goto",
        "dest",
        "destination",
        "return",
        "return_to",
        "returnurl",
        "continue",
    }
)

_HOST_PORT_PREFIX_RE = re.compile(r"^[A-Za-z0-9.-]+:\d{1,5}(?:[/?#]|$)")
_EXPLICIT_SCHEME_RE = re.compile(r"^[A-Za-z][A-Za-z0-9+.-]*:")
_DOUBLE_ENCODING_RE = re.compile(r"%25[0-9a-fA-F]{2}")
_NUMERIC_HOST_PART_RE = re.compile(r"^(?:0x[0-9a-fA-F]+|0[0-7]*|[1-9][0-9]*)$")
_WORD_SPLIT_RE = re.compile(r"[^a-z0-9]+")
_PATH_MATRIX_PARAM_RE = re.compile(r";[^/]*")

_SHORT_URL_SET = frozenset(SHORT_URL_DOMAINS)
_SUSPICIOUS_TLD_SET = frozenset(SUSPICIOUS_TLDS)

_DEFAULT_CACHE_MAX_ENTRIES = 512
_DEFAULT_CACHE_TTL_SECONDS = 300.0
_MAX_SCORE = 100
_BLOCK_SCORE_THRESHOLD = 60
_WARN_SCORE_THRESHOLD = 25


@dataclass(frozen=True)
class _ParsedUrlFeatures:
    """Normalized URL metadata with query values stripped."""

    scheme: str
    raw_host: str
    normalized_host: str
    port: int | None
    path: str
    sanitized_url: str
    has_query_params: bool
    query_param_count: int
    has_userinfo: bool
    has_non_ascii_host: bool
    has_open_redirect_param: bool
    has_risky_query_ext: bool
    has_double_encoding_in_query: bool
    has_suspicious_query_scheme: bool
    raw_length: int
    is_valid_host: bool


@dataclass(frozen=True)
class _HeuristicResult:
    """Internal output from deterministic URL heuristic evaluation."""

    action: UrlAction
    risk_level: RiskLevel
    risk_score: int
    indicators: list[str]
    confirmed_threats: list[str]
    suspicious_characteristics: list[str]
    informational_observations: list[str]
    explanation: str
    recommendations: list[str]
    hard_block: bool
    matched_keywords: tuple[str, ...]


class _UrlVerdictCache:
    """Thread-safe bounded in-memory TTL cache keyed without raw query values."""

    def __init__(self, max_entries: int = _DEFAULT_CACHE_MAX_ENTRIES, ttl_seconds: float = _DEFAULT_CACHE_TTL_SECONDS) -> None:
        self._max_entries = max(1, max_entries)
        self._ttl_seconds = max(1.0, ttl_seconds)
        self._entries: OrderedDict[tuple, tuple[float, UrlAnalysisResponse]] = OrderedDict()
        self._lock = threading.Lock()

    def get(self, key: tuple) -> UrlAnalysisResponse | None:
        now = time.monotonic()
        with self._lock:
            item = self._entries.get(key)
            if item is None:
                return None
            expires_at, value = item
            if expires_at <= now:
                self._entries.pop(key, None)
                return None
            self._entries.move_to_end(key)
            return value

    def set(self, key: tuple, value: UrlAnalysisResponse) -> None:
        now = time.monotonic()
        with self._lock:
            self._entries[key] = (now + self._ttl_seconds, value)
            self._entries.move_to_end(key)
            while len(self._entries) > self._max_entries:
                self._entries.popitem(last=False)

    def clear(self) -> None:
        with self._lock:
            self._entries.clear()


_url_cache = _UrlVerdictCache()


def clear_url_cache() -> None:
    """Clear the in-memory URL verdict cache (useful for tests)."""
    _url_cache.clear()


_INDICATOR_STOPWORDS = frozenset(
    {
        "a", "an", "the", "is", "are", "on", "in", "of", "to", "for", "and", "or",
        "with", "that", "this", "by", "from", "its", "uses", "using", "contains",
        "may", "can", "could", "be", "not", "it",
    }
)


def _dedupe_add(target: list[str], item: str) -> None:
    if item not in target:
        target.append(item)


def _normalized_indicator_tokens(text: str) -> set[str]:
    return {
        tok
        for tok in _WORD_SPLIT_RE.split(text.lower())
        if len(tok) > 1 and tok not in _INDICATOR_STOPWORDS
    }


def _dedupe_near_add(target: list[str], item: str) -> bool:
    """Append item only when no existing indicator expresses the same point."""
    cleaned = item.strip()
    if not cleaned:
        return False
    lowered = cleaned.lower()
    item_tokens = _normalized_indicator_tokens(cleaned)
    for existing in target:
        if existing.strip().lower() == lowered:
            return False
        existing_tokens = _normalized_indicator_tokens(existing)
        if item_tokens and existing_tokens:
            overlap = len(item_tokens & existing_tokens)
            union = len(item_tokens | existing_tokens)
            if union > 0 and (overlap / union) >= 0.65:
                return False
    target.append(cleaned)
    return True


def _shannon_entropy(text: str) -> float:
    if not text:
        return 0.0
    counts = Counter(text)
    length = len(text)
    return -sum((count / length) * math.log2(count / length) for count in counts.values())


def _detect_mixed_scripts(host: str) -> bool:
    """Detect suspicious mixed Latin + Cyrillic/Greek characters in a hostname."""
    scripts: set[str] = set()
    for ch in host:
        if not ch.isalpha():
            continue
        name = unicodedata.name(ch, "")
        if "LATIN" in name:
            scripts.add("LATIN")
        elif "CYRILLIC" in name:
            scripts.add("CYRILLIC")
        elif "GREEK" in name:
            scripts.add("GREEK")
    return len(scripts) > 1


def _normalize_host(raw_host: str) -> tuple[str, bool]:
    """Lowercase host, strip trailing dot, and convert Unicode hosts to punycode."""
    host = raw_host.strip().rstrip(".").lower()
    if not host:
        return "", False
    has_non_ascii = any(ord(ch) > 127 for ch in host)
    if not has_non_ascii:
        return host, False
    try:
        ascii_host = host.encode("idna").decode("ascii").lower()
    except UnicodeError:
        ascii_host = host
    return ascii_host, True


def _parse_ip_info(host: str) -> tuple[ipaddress.IPv4Address | ipaddress.IPv6Address | None, bool]:
    """Parse standard or obfuscated IP literals.

    Returns (ip_object_or_none, is_obfuscated_ipv4).
    """
    if not host:
        return None, False

    try:
        return ipaddress.ip_address(host), False
    except ValueError:
        pass

    parts = host.split(".")
    if not (1 <= len(parts) <= 4):
        return None, False
    if not all(_NUMERIC_HOST_PART_RE.fullmatch(part) for part in parts):
        return None, False

    try:
        values: list[int] = []
        for part in parts:
            if part.startswith(("0x", "0X")):
                values.append(int(part, 16))
            elif part.startswith("0") and len(part) > 1:
                values.append(int(part, 8))
            else:
                values.append(int(part, 10))
    except ValueError:
        return None, False

    # Reconstruct 32-bit IPv4 per inet_aton rules (e.g., 0x7f000001, 127.1, 0177.0.0.1).
    if len(values) == 1 and 0 <= values[0] <= 0xFFFFFFFF:
        return ipaddress.IPv4Address(values[0]), True
    if len(values) == 2 and 0 <= values[0] <= 0xFF and 0 <= values[1] <= 0xFFFFFF:
        return ipaddress.IPv4Address((values[0] << 24) | values[1]), True
    if len(values) == 3 and 0 <= values[0] <= 0xFF and 0 <= values[1] <= 0xFF and 0 <= values[2] <= 0xFFFF:
        return ipaddress.IPv4Address((values[0] << 24) | (values[1] << 16) | values[2]), True
    if len(values) == 4 and all(0 <= val <= 0xFF for val in values):
        ip_obj = ipaddress.IPv4Address((values[0] << 24) | (values[1] << 16) | (values[2] << 8) | values[3])
        is_obfuscated = any(part.startswith(("0x", "0X")) or (part.startswith("0") and len(part) > 1) for part in parts)
        return ip_obj, is_obfuscated

    return None, False


def _extract_registrable_domain(host: str) -> tuple[str, list[str]]:
    """Approximate registrable domain and subdomain labels without network/PSL deps."""
    labels = [label for label in host.split(".") if label]
    if len(labels) <= 2:
        return host, []
    last_two = ".".join(labels[-2:])
    if last_two in _MULTI_PART_PUBLIC_SUFFIXES and len(labels) >= 3:
        return ".".join(labels[-3:]), labels[:-3]
    return ".".join(labels[-2:]), labels[:-2]


def _host_matches_suffix(host: str, suffix: str) -> bool:
    return host == suffix or host.endswith("." + suffix)


def _inspect_query_flags(query: str) -> tuple[int, bool, bool, bool, bool]:
    """Extract boolean risk flags from query parameters without retaining values."""
    if not query:
        return 0, False, False, False, False

    has_double_encoding = bool(_DOUBLE_ENCODING_RE.search(query))
    pairs = parse_qsl(query, keep_blank_values=True)
    has_open_redirect = False
    has_risky_ext = False
    has_suspicious_scheme = False

    for name, value in pairs:
        lower_name = name.strip().lower()
        raw_val = value.strip()
        decoded_val = unquote(raw_val).strip().lower()

        if lower_name in _REDIRECT_PARAM_NAMES:
            if decoded_val.startswith(("http://", "https://", "//")):
                has_open_redirect = True
            elif decoded_val.startswith(("javascript:", "data:", "vbscript:", "file:", "intent:")):
                has_suspicious_scheme = True
        elif decoded_val.startswith(("javascript:", "vbscript:", "data:text/html")):
            has_suspicious_scheme = True

        val_path = decoded_val.split("?", 1)[0]
        if val_path.endswith(_HIGH_RISK_EXTENSIONS):
            has_risky_ext = True

    return len(pairs), has_open_redirect, has_risky_ext, has_double_encoding, has_suspicious_scheme


def _parse_url_features(raw_url: str) -> _ParsedUrlFeatures:
    """Parse and sanitize a submitted URL string without fetching it."""
    candidate = raw_url.strip()
    raw_length = len(candidate)

    # Support bare domains/host:port entered directly into the browser bar while
    # preserving explicit known schemes (including sms:1930 / tel:100 which
    # otherwise resemble host:port strings).
    explicit_scheme_match = _EXPLICIT_SCHEME_RE.match(candidate)
    explicit_scheme = explicit_scheme_match.group(0)[:-1].lower() if explicit_scheme_match else ""
    if candidate.startswith("//"):
        parse_target = "https:" + candidate
    elif explicit_scheme in _BLOCKED_SCHEMES or explicit_scheme in _EXTERNAL_APP_SCHEMES:
        parse_target = candidate
    elif _HOST_PORT_PREFIX_RE.match(candidate) or not explicit_scheme_match:
        parse_target = "https://" + candidate
    else:
        parse_target = candidate

    try:
        split = urlsplit(parse_target)
    except ValueError:
        return _ParsedUrlFeatures(
            scheme="",
            raw_host="",
            normalized_host="",
            port=None,
            path="",
            sanitized_url="[INVALID_URL]",
            has_query_params=False,
            query_param_count=0,
            has_userinfo=False,
            has_non_ascii_host=False,
            has_open_redirect_param=False,
            has_risky_query_ext=False,
            has_double_encoding_in_query=False,
            has_suspicious_query_scheme=False,
            raw_length=raw_length,
            is_valid_host=False,
        )

    scheme = (split.scheme or "").lower()
    if scheme not in _ALLOWED_SCHEMES:
        sanitized = f"{scheme}:[REDACTED]" if scheme else "[INVALID_URL]"
        return _ParsedUrlFeatures(
            scheme=scheme,
            raw_host="",
            normalized_host="",
            port=None,
            path="",
            sanitized_url=sanitized,
            has_query_params=False,
            query_param_count=0,
            has_userinfo=False,
            has_non_ascii_host=False,
            has_open_redirect_param=False,
            has_risky_query_ext=False,
            has_double_encoding_in_query=False,
            has_suspicious_query_scheme=False,
            raw_length=raw_length,
            is_valid_host=False,
        )

    has_userinfo = bool(split.username is not None or split.password is not None or "@" in split.netloc)
    raw_host = split.hostname or ""
    normalized_host, has_non_ascii_host = _normalize_host(raw_host)

    port: int | None = None
    port_invalid = False
    try:
        port = split.port
    except ValueError:
        port_invalid = True

    path = split.path or ""
    safe_path = _PATH_MATRIX_PARAM_RE.sub(";[REDACTED]", path) if ";" in path else path
    has_query = bool(split.query)
    param_count, has_open_redirect, has_risky_query_ext, has_double_enc_q, has_susp_q_scheme = (
        _inspect_query_flags(split.query)
    )

    is_valid_host = bool(normalized_host) and not port_invalid and " " not in normalized_host
    if is_valid_host:
        formatted_host = f"[{normalized_host}]" if ":" in normalized_host else normalized_host
        port_suffix = f":{port}" if port is not None else ""
        query_suffix = "?[REDACTED]" if has_query else ""
        sanitized_url = f"{scheme}://{formatted_host}{port_suffix}{safe_path}{query_suffix}"
    else:
        sanitized_url = f"{scheme}://[INVALID_HOST]"

    return _ParsedUrlFeatures(
        scheme=scheme,
        raw_host=raw_host,
        normalized_host=normalized_host,
        port=port,
        path=path,
        sanitized_url=sanitized_url,
        has_query_params=has_query,
        query_param_count=param_count,
        has_userinfo=has_userinfo,
        has_non_ascii_host=has_non_ascii_host,
        has_open_redirect_param=has_open_redirect,
        has_risky_query_ext=has_risky_query_ext,
        has_double_encoding_in_query=has_double_enc_q,
        has_suspicious_query_scheme=has_susp_q_scheme,
        raw_length=raw_length,
        is_valid_host=is_valid_host,
    )


def _score_to_action(score: int, risk_level: RiskLevel, *, hard_block: bool) -> UrlAction:
    if hard_block or risk_level == RiskLevel.CRITICAL or score >= _BLOCK_SCORE_THRESHOLD:
        return UrlAction.BLOCK
    if risk_level in {RiskLevel.MEDIUM, RiskLevel.HIGH} or score >= _WARN_SCORE_THRESHOLD:
        return UrlAction.WARN
    return UrlAction.ALLOW


def _evaluate_heuristics(features: _ParsedUrlFeatures) -> _HeuristicResult:
    """Compute explainable deterministic risk score and browser action for parsed URL features."""
    indicators: list[str] = []
    confirmed_threats: list[str] = []
    suspicious_characteristics: list[str] = []
    informational_observations: list[str] = []
    recommendations: list[str] = []
    matched_keywords: list[str] = []
    score = 0
    hard_block = False

    def add_confirmed(item: str) -> None:
        _dedupe_add(confirmed_threats, item)
        _dedupe_add(indicators, item)

    def add_suspicious(item: str) -> None:
        _dedupe_add(suspicious_characteristics, item)
        _dedupe_add(indicators, item)

    def add_info(item: str) -> None:
        _dedupe_add(informational_observations, item)
        _dedupe_add(indicators, item)

    # 1. Scheme safety checks (WebView must only load http/https).
    if features.scheme in _BLOCKED_SCHEMES:
        add_confirmed(f"Uses blocked or unsafe URL scheme '{features.scheme}:'")
        _dedupe_add(recommendations, "Do not open local, script, data, or intent links inside the browser.")
        return _HeuristicResult(
            action=UrlAction.BLOCK,
            risk_level=RiskLevel.CRITICAL,
            risk_score=95,
            indicators=indicators,
            confirmed_threats=confirmed_threats,
            suspicious_characteristics=suspicious_characteristics,
            informational_observations=informational_observations,
            explanation=(
                f"Blocked because the URL uses the '{features.scheme}:' scheme, which is not permitted "
                "for safe web browsing in CyberShield AI. Do not attempt to open this link."
            ),
            recommendations=recommendations,
            hard_block=True,
            matched_keywords=(),
        )

    if features.scheme in _EXTERNAL_APP_SCHEMES:
        add_info(f"Attempts to invoke an external app or payment handler ('{features.scheme}:')")
        _dedupe_add(recommendations, "Verify the recipient and purpose carefully before launching an external app or payment link.")
        return _HeuristicResult(
            action=UrlAction.WARN,
            risk_level=RiskLevel.MEDIUM,
            risk_score=45,
            indicators=indicators,
            confirmed_threats=confirmed_threats,
            suspicious_characteristics=suspicious_characteristics,
            informational_observations=informational_observations,
            explanation=(
                f"This link uses the '{features.scheme}:' scheme to open an external app rather than a web page. "
                "Because CyberShield cannot verify the target app action, proceed only if you trust the sender."
            ),
            recommendations=recommendations,
            hard_block=False,
            matched_keywords=(),
        )

    if features.scheme not in _ALLOWED_SCHEMES:
        add_suspicious("Uses an unrecognized or non-standard URL scheme")
        _dedupe_add(recommendations, "Only open trusted http:// or https:// web addresses.")
        return _HeuristicResult(
            action=UrlAction.BLOCK,
            risk_level=RiskLevel.HIGH,
            risk_score=70,
            indicators=indicators,
            confirmed_threats=confirmed_threats,
            suspicious_characteristics=suspicious_characteristics,
            informational_observations=informational_observations,
            explanation=(
                "Blocked because the URL uses an unrecognized scheme that cannot be safely opened as a web page. "
                "Only open verified http:// or https:// links."
            ),
            recommendations=recommendations,
            hard_block=True,
            matched_keywords=(),
        )

    # 2. Structural host validity.
    if not features.is_valid_host:
        add_suspicious("Malformed URL or invalid hostname/port")
        _dedupe_add(recommendations, "Check the web address for typos or obfuscation before opening it.")
        return _HeuristicResult(
            action=UrlAction.BLOCK,
            risk_level=RiskLevel.HIGH,
            risk_score=70,
            indicators=indicators,
            confirmed_threats=confirmed_threats,
            suspicious_characteristics=suspicious_characteristics,
            informational_observations=informational_observations,
            explanation=(
                "Blocked because the URL hostname or port could not be parsed safely. "
                "Verify the exact address from an official source before retrying."
            ),
            recommendations=recommendations,
            hard_block=True,
            matched_keywords=(),
        )

    host = features.normalized_host
    path_lower = unquote(features.path).lower()

    # 3. Userinfo / '@' spoofing.
    if features.has_userinfo:
        score += 45
        add_confirmed("Contains embedded credentials or '@' spoofing before the real host")
        _dedupe_add(recommendations, "Do not trust text before '@'; attackers use it to hide the real destination domain.")

    # 4. Raw or obfuscated IP address hosts.
    ip_obj, is_obfuscated_ip = _parse_ip_info(host)
    if ip_obj is not None:
        if is_obfuscated_ip:
            score += 45
            add_confirmed("Uses an obfuscated (decimal, octal, or hexadecimal) IP address instead of a domain")
        else:
            score += 35
            add_suspicious("Uses a raw IP address instead of a registered domain name")
        check_ip = (
            ip_obj.ipv4_mapped
            if isinstance(ip_obj, ipaddress.IPv6Address) and ip_obj.ipv4_mapped is not None
            else ip_obj
        )
        if (
            check_ip.is_private
            or check_ip.is_loopback
            or check_ip.is_link_local
            or check_ip.is_reserved
            or check_ip.is_unspecified
            or check_ip.is_multicast
        ):
            score += 20
            add_suspicious("Points to a private, loopback, or local network IP address")
        _dedupe_add(recommendations, "Legitimate banks and public services rarely ask you to sign in via an IP address.")

    # 5. IDN / punycode & mixed-script homograph checks.
    if features.has_non_ascii_host or any(label.startswith("xn--") for label in host.split(".")):
        score += 25
        add_suspicious("Uses internationalized (IDN/punycode) characters that may imitate a trusted domain")
        _dedupe_add(recommendations, "Inspect the domain carefully for lookalike characters before entering any information.")
    if _detect_mixed_scripts(features.raw_host):
        score += 35
        add_confirmed("Mixes multiple character scripts in the hostname (possible homograph attack)")

    # 6. Shortened URLs (reusing rule_engine.SHORT_URL_DOMAINS).
    is_shortener = any(_host_matches_suffix(host, domain) for domain in _SHORT_URL_SET)
    if is_shortener:
        score += 25
        add_suspicious("Uses a shortened URL that hides the final destination")
        _dedupe_add(recommendations, "Avoid opening shortened links from unknown messages; verify the official website directly.")

    # 7. Unfamiliar / frequently abused TLDs (reusing rule_engine.SUSPICIOUS_TLDS).
    # Lower standalone weight (15) so an unfamiliar TLD alone is informational, not phishing.
    tld = host.rsplit(".", 1)[-1] if "." in host and ip_obj is None else ""
    has_suspicious_tld = tld in _SUSPICIOUS_TLD_SET
    if has_suspicious_tld:
        score += 15
        _dedupe_add(recommendations, "Confirm the official domain extension of the organization before proceeding.")

    # 8. Subdomain depth and unverified brand resemblance.
    registrable, subdomains = _extract_registrable_domain(host) if ip_obj is None else (host, [])
    if len(subdomains) >= 3:
        score += 15
        add_suspicious("Contains an unusually high number of subdomains")

    host_tokens = {tok for tok in _WORD_SPLIT_RE.split(host) if tok}
    impersonated_brand: str | None = None
    if ip_obj is None:
        for brand, official_suffixes in _BRAND_OFFICIAL_DOMAINS.items():
            if any(_host_matches_suffix(host, suffix) for suffix in official_suffixes):
                continue
            if brand in host_tokens or (len(brand) >= 5 and brand in registrable.split(".")[0]):
                impersonated_brand = brand
                break

    if impersonated_brand is not None:
        score += 30
        add_suspicious(
            f"The domain name resembles the official '{impersonated_brand}' service, "
            "but its association with the official organisation could not be verified"
        )
        _dedupe_add(recommendations, "Navigate manually to the official website or app instead of trusting this lookalike domain.")
        if has_suspicious_tld:
            score += 10

    # 9. Non-standard ports.
    if features.port is not None:
        if (features.scheme == "https" and features.port == 80) or (features.scheme == "http" and features.port == 443):
            score += 15
            add_suspicious(f"Uses a mismatched port ({features.port}) for {features.scheme.upper()}")
        elif features.port not in {80, 443}:
            score += 15
            add_suspicious(f"Uses a non-standard network port (:{features.port})")

    # 10. Path & host phishing/scam keywords.
    combined_words = {tok for tok in _WORD_SPLIT_RE.split(path_lower) if tok} | host_tokens
    for keyword in _PHISHING_KEYWORDS:
        if "-" in keyword:
            if keyword in path_lower or keyword in host:
                matched_keywords.append(keyword)
        elif keyword in combined_words:
            matched_keywords.append(keyword)

    has_credential_keyword = any(kw in _CREDENTIAL_KEYWORDS for kw in matched_keywords)

    # 11. Unencrypted HTTP scheme.
    if features.scheme == "http":
        if has_credential_keyword:
            score += 25
            add_suspicious("Uses unencrypted HTTP on a login or verification-related URL")
        else:
            score += 15
            add_info("Uses unencrypted HTTP instead of HTTPS (content can be intercepted on open networks)")
        _dedupe_add(recommendations, "Avoid entering passwords, OTPs, personal data, or payment details on HTTP sites.")

    has_strong_host_signal = bool(
        has_suspicious_tld or impersonated_brand or ip_obj is not None or features.scheme == "http"
    )
    if len(matched_keywords) >= 2:
        score += 18
        kw_sample = ", ".join(matched_keywords[:4])
        add_suspicious(f"Contains multiple account, verification, or lure terms in the URL ({kw_sample})")
    elif len(matched_keywords) == 1:
        score += 10
        kw_only = matched_keywords[0]
        if has_strong_host_signal:
            add_suspicious(f"Contains a sensitive term ('{kw_only}') on an unverified or higher-risk host")
        else:
            add_info(
                f"Contains a single login or account-related term ('{kw_only}') — not suspicious by itself"
            )

    # 12. Risky file download extensions.
    if path_lower.endswith(_HIGH_RISK_EXTENSIONS) or features.has_risky_query_ext:
        score += 40
        add_suspicious("Links directly to an executable or installable file (e.g., APK or script)")
        _dedupe_add(recommendations, "Never download or install APK files or executables from unverified web links.")
    elif path_lower.endswith(_ARCHIVE_EXTENSIONS):
        score += 15
        add_info("Links directly to a compressed archive file")

    # 13. Query-level risks (without exposing values).
    if features.has_suspicious_query_scheme:
        score += 45
        hard_block = True
        add_confirmed("Contains a dangerous script/local scheme embedded inside a query parameter")
    if features.has_open_redirect_param:
        score += 18
        add_suspicious("Contains a redirect parameter pointing to another external URL")
    if features.has_double_encoding_in_query or _DOUBLE_ENCODING_RE.search(features.path):
        score += 12
        add_suspicious("Uses double URL encoding that can obscure the real destination")

    # 14. Length, hyphenation, and entropy heuristics.
    if features.raw_length > 500:
        score += 15
        add_suspicious("Unusually long URL that may hide malicious parameters")
    elif features.raw_length > 200:
        score += 8

    if host.count("-") >= 3:
        score += 12
        add_suspicious("Hostname contains an unusual number of hyphens")

    primary_label = registrable.split(".", 1)[0] if ip_obj is None and registrable else ""
    if len(primary_label) >= 14 and _shannon_entropy(primary_label) >= 3.8:
        digit_count = sum(ch.isdigit() for ch in primary_label)
        vowel_count = sum(ch in "aeiou" for ch in primary_label)
        if digit_count >= 3 or vowel_count == 0:
            score += 12
            add_suspicious("Hostname appears randomly generated or heavily obfuscated")

    # Classify unfamiliar TLD accurately based on whether other signals are also present.
    if has_suspicious_tld:
        other_signals = bool(confirmed_threats or suspicious_characteristics or len(matched_keywords) >= 1)
        tld_msg = (
            f"Uses a frequently abused domain extension (.{tld}) alongside other risk signals"
            if other_signals
            else f"Uses a less common or frequently abused domain extension (.{tld}) — not unsafe by itself"
        )
        if other_signals:
            add_suspicious(tld_msg)
        else:
            add_info(tld_msg)

    # Escalate clearly combined phishing patterns (without redundant generic indicator overlap).
    if impersonated_brand is not None and (has_credential_keyword or features.has_userinfo or features.scheme == "http"):
        score += 15
    if has_suspicious_tld and len(matched_keywords) >= 2:
        score += 30

    clamped_score = max(0, min(_MAX_SCORE, score))
    risk_level = score_to_risk_level(clamped_score)
    action = _score_to_action(clamped_score, risk_level, hard_block=hard_block)

    primary_evidence = confirmed_threats + suspicious_characteristics
    if primary_evidence:
        evidence_summary = "; ".join(primary_evidence[:3])
        if action == UrlAction.BLOCK:
            explanation = (
                f"Detected: {evidence_summary}. "
                f"These combined signals indicate elevated phishing or security risk "
                f"(score {clamped_score}/100, {risk_level.value} risk). "
                "Do not open this link or enter passwords, OTPs, or payment details."
            )
        else:
            explanation = (
                f"Detected: {evidence_summary}. "
                f"The website's identity has not been verified (score {clamped_score}/100, {risk_level.value} risk). "
                "Avoid entering passwords or OTPs until you independently confirm the official website."
            )
    elif informational_observations:
        info_summary = "; ".join(informational_observations[:2])
        explanation = (
            f"No confirmed phishing indicators were found. Informational observation: {info_summary}. "
            "Static analysis does not verify who operates the website, so confirm the address before signing in."
        )
        _dedupe_add(
            recommendations,
            "Confirm the domain name in the address bar before entering passwords, OTPs, or payment details.",
        )
    else:
        explanation = (
            "No known phishing, spoofing, or obfuscation patterns were detected in the URL structure. "
            "Static analysis does not verify who operates the website, so confirm the domain name before entering passwords, OTPs, or payment details."
        )
        _dedupe_add(
            recommendations,
            "Verify the domain name in the address bar before entering passwords, OTPs, or payment details.",
        )

    if action == UrlAction.BLOCK:
        _dedupe_add(
            recommendations,
            "Do not proceed to this link. If you already opened it and shared credentials or money, use Emergency Assistance or call 1930 (India).",
        )
    elif action == UrlAction.WARN:
        _dedupe_add(
            recommendations,
            "Proceed only if you independently verified the sender and website address.",
        )

    return _HeuristicResult(
        action=action,
        risk_level=risk_level,
        risk_score=clamped_score,
        indicators=indicators,
        confirmed_threats=confirmed_threats,
        suspicious_characteristics=suspicious_characteristics,
        informational_observations=informational_observations,
        explanation=explanation,
        recommendations=recommendations,
        hard_block=hard_block,
        matched_keywords=tuple(matched_keywords),
    )


def _build_redacted_gemini_metadata(features: _ParsedUrlFeatures, heuristic: _HeuristicResult) -> str:
    """Build strictly redacted metadata text for optional Gemini URL inspection."""
    path_segments = [seg for seg in features.path.split("/") if seg]
    lines = [
        f"scheme: {features.scheme}",
        f"host: {features.normalized_host}",
        f"port: {features.port if features.port is not None else 'default'}",
        f"path_segment_count: {len(path_segments)}",
        f"has_query_params: {str(features.has_query_params).lower()}",
        f"query_param_count: {features.query_param_count}",
        f"has_open_redirect_param: {str(features.has_open_redirect_param).lower()}",
        f"has_risky_query_ext: {str(features.has_risky_query_ext).lower()}",
        f"matched_keywords: {', '.join(heuristic.matched_keywords) if heuristic.matched_keywords else 'none'}",
        f"local_risk_score: {heuristic.risk_score}",
        f"local_indicators: {'; '.join(heuristic.indicators) if heuristic.indicators else 'none'}",
    ]
    return "\n".join(lines)


def _get_configured_provider() -> str:
    raw = os.getenv("AI_PROVIDER", "auto").strip().lower()
    return raw if raw in {"auto", "gemini", "rule_based"} else "auto"


async def analyze_url(
    raw_url: str,
    *,
    include_ai: bool = False,
    http_client: httpx.AsyncClient | None = None,
) -> UrlAnalysisResponse:
    """Statically scan a URL without fetching it and return a browser navigation verdict."""
    features = _parse_url_features(raw_url)
    heuristic = _evaluate_heuristics(features)

    # Never invoke Gemini for hard-blocked schemes/malformed URLs or when not requested.
    use_ai = (
        include_ai
        and not heuristic.hard_block
        and features.scheme in _ALLOWED_SCHEMES
        and features.is_valid_host
        and _get_configured_provider() != "rule_based"
    )
    cache_mode = "hybrid" if use_ai else "rules"
    safe_cache_path = _PATH_MATRIX_PARAM_RE.sub(";[REDACTED]", features.path) if ";" in features.path else features.path
    cache_key = (
        features.scheme,
        features.normalized_host,
        features.port,
        safe_cache_path,
        features.has_userinfo,
        features.has_open_redirect_param,
        features.has_risky_query_ext,
        features.has_double_encoding_in_query,
        features.has_suspicious_query_scheme,
        cache_mode,
    )

    cached = _url_cache.get(cache_key)
    if cached is not None:
        logger.info(
            "url_scan scheme=%s action=%s risk_level=%s score=%d provider=%s cached=true has_query=%s indicators=%d",
            features.scheme or "none",
            cached.action.value,
            cached.risk_level.value,
            cached.risk_score,
            cached.analysis_provider.value,
            str(features.has_query_params).lower(),
            len(cached.suspicious_indicators),
        )
        return cached.model_copy(
            update={
                "has_query_params": features.has_query_params,
                "sanitized_url": features.sanitized_url,
                "cached": True,
            }
        )

    provider = AnalysisProvider.RULE_BASED
    is_fallback = False
    final_score = heuristic.risk_score
    final_indicators = list(heuristic.indicators)
    final_confirmed = list(heuristic.confirmed_threats)
    final_suspicious = list(heuristic.suspicious_characteristics)
    final_info = list(heuristic.informational_observations)
    final_explanation = heuristic.explanation
    final_recommendations = list(heuristic.recommendations)

    if use_ai:
        config = load_gemini_config()
        if config is None:
            is_fallback = True
        else:
            redacted_metadata = _build_redacted_gemini_metadata(features, heuristic)
            try:
                ai_result = await analyze_url_metadata_with_gemini(
                    redacted_metadata,
                    config=config,
                    client=http_client,
                )
            except GeminiServiceError as exc:
                logger.warning("Gemini URL analysis unavailable (%s); using local rules.", exc.reason)
                is_fallback = True
            except Exception:
                logger.warning("Unexpected error during Gemini URL analysis; using local rules.")
                is_fallback = True
            else:
                provider = AnalysisProvider.GEMINI
                is_fallback = False
                # AI may escalate or enrich explanation, never weaken local deterministic risk.
                final_score = max(heuristic.risk_score, ai_result.risk_score)
                for item in ai_result.suspicious_indicators:
                    if _dedupe_near_add(final_indicators, item):
                        _dedupe_near_add(final_suspicious, item)
                for rec in ai_result.recommended_actions:
                    _dedupe_add(final_recommendations, rec)
                final_explanation = ai_result.explanation

    final_risk_level = score_to_risk_level(final_score)
    final_action = _score_to_action(final_score, final_risk_level, hard_block=heuristic.hard_block)
    if heuristic.action == UrlAction.BLOCK:
        final_action = UrlAction.BLOCK
    elif heuristic.action == UrlAction.WARN and final_action == UrlAction.ALLOW:
        final_action = UrlAction.WARN

    response = UrlAnalysisResponse(
        success=True,
        action=final_action,
        risk_level=final_risk_level,
        risk_score=final_score,
        scheme=features.scheme,
        normalized_host=features.normalized_host,
        sanitized_url=features.sanitized_url,
        has_query_params=features.has_query_params,
        suspicious_indicators=final_indicators,
        explanation=final_explanation,
        recommended_actions=final_recommendations,
        analysis_provider=provider,
        is_fallback=is_fallback,
        cached=False,
        disclaimer=URL_UNCERTAINTY_DISCLAIMER,
        confirmed_threats=final_confirmed,
        suspicious_characteristics=final_suspicious,
        informational_observations=final_info,
    )

    # Do not cache temporary rule-based fallback verdicts under the hybrid slot
    # so subsequent include_ai=True requests can retry Gemini after transient errors.
    if not (use_ai and is_fallback):
        _url_cache.set(cache_key, response)

    # Privacy guarantee: NEVER log raw URLs, query parameters, fragments, or userinfo.
    logger.info(
        "url_scan scheme=%s action=%s risk_level=%s score=%d provider=%s cached=false has_query=%s indicators=%d",
        features.scheme or "none",
        response.action.value,
        response.risk_level.value,
        response.risk_score,
        response.analysis_provider.value,
        str(features.has_query_params).lower(),
        len(response.suspicious_indicators),
    )
    return response
