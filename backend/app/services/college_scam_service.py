"""Modular College-Specific Scam Intelligence evaluator (v1 — English rules).

Design invariants:
- Loads patterns once from `app/data/college_scam_patterns.json` (zero DB/network calls).
- Zero literal synthetic dataset placeholders inside production regexes.
- Reuses existing `url_service` URL parsing (`urlsplit` + `_host_matches_suffix` +
  `_extract_registrable_domain`) — never naive `/` splitting and never auto-trusts
  `.ac.in`, `.edu.in`, or `.gov.in`.
- Deduplicates against `matched_categories` passed from `rule_engine.py` so shared
  categories are never double-scored.
- Enforces `upi_pin_trap` subsuming `personal_upi_qr` when both occur in the same
  sentence/clause; permits separate scoring only across genuinely independent sentences.
- Enforces `subdomain_trick` subsuming `lookalike_domain` on the same URL.
- Caps combined college combo bonus at +15 (shared with rule_engine `_COMBO_INDICATOR`).
- Applies clause-level negation/safety-warning guards, physical-submission/Aadhaar-seeded
  guards, official verification-advice guards, and the official CSC Rs. 30 cap exception
  so benign notices do not trigger false positives.
- Heuristic-only: NEVER emits `confirmed_fraud` or populates `confirmed_threats`.
"""

import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit

_PATTERNS_PATH = Path(__file__).resolve().parent.parent / "data" / "college_scam_patterns.json"

_URL_IN_TEXT_RE = re.compile(r"https?://[^\s\"'<>]+", re.IGNORECASE)
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?;\n])\s+")
_ABBREV_END_RE = re.compile(r"\b(?:rs|re|no|dr|mr|ms|mrs|prof|dept)\.$", re.IGNORECASE)
_NEGATION_GUARD_RE = re.compile(
    r"\b(?:"
    r"never\s+(?:share|send|pay|enter|transfer|click|install)"
    r"|do\s+not\s+(?:share|send|pay|enter|transfer|click|install)"
    r"|don'?t\s+(?:share|send|pay|enter|transfer|click|install)"
    r"|no\s+(?:application|registration|joining|processing|hidden)\s+fees?"
    r"|there\s+are\s+no\s+(?:application|registration|joining|processing)\s+fees?"
    r"|not\s+accepted"
    r"|no\s+online\s+link\s+or\s+upi\s+payment\s+is\s+sent"
    r"|is\s+free(?:\s+of\s+cost)?"
    r"|strictly\s+free"
    r"|never\s+charge"
    r")\b",
    re.IGNORECASE,
)
_CSC_CAP_RE = re.compile(
    r"\b(?:common\s+service\s+cent(?:re|er)|csc)\b[^.!?\n]{0,45}\b(?:rs\.?|inr|₹)\s*30\b"
    r"|\b(?:rs\.?|inr|₹)\s*30\b[^.!?\n]{0,45}\b(?:common\s+service\s+cent(?:re|er)|csc)\b",
    re.IGNORECASE,
)
_PHYSICAL_SUBMISSION_GUARD_RE = re.compile(
    r"\b(?:aadhaar[- ]seeded|aadhaar\s+seeded|visit\s+your\s+bank\s+branch|physical\s+copies|in[- ]person|at\s+room\s+\d+)\b",
    re.IGNORECASE,
)
_VERIFY_ADVICE_GUARD_RE = re.compile(
    r"\b(?:verify\s+any\s+viral|strictly\s+under\s+public\s+notices|check\s+only\s+on\s+official)\b",
    re.IGNORECASE,
)
_TRUSTED_SUFFIX_SPOOF_RE = (
    "aicte-india.org",
    "scholarships.gov.in",
    "rbi.org.in",
    "nta.ac.in",
    "ugc.gov.in",
    "gov.in",
    "ac.in",
    "edu.in",
    "nic.in",
)
_SUSPICIOUS_URL_TERMS = (
    "aicte",
    "intern",
    "scholarship",
    "nsp",
    "grant",
    "laptop",
    "exam",
    "hallticket",
    "admitcard",
    "recheck",
    "ugc",
    "nta",
    "rbi",
    "hr-meet",
    "campus-fee",
    "college-fee",
    "feepay",
    "uni-result",
    "cash-award",
)
_SAFE_TEMPLATE_HOSTS = (
    "erp.[college].ac.in",
    "exam.[college].ac.in",
    "placement.[college].ac.in",
)


@dataclass(frozen=True)
class _CompiledSignal:
    tag: str
    canonical_category: str
    weight: int
    tier: int
    indicator: str
    pattern: re.Pattern[str]
    recommendation: str


@dataclass(frozen=True)
class _CategoryDef:
    category_id: str
    label: str
    keywords: tuple[str, ...]
    official_source: str
    recommendation: str


@dataclass
class CollegeScamSignals:
    """Output of modular college-scam signal evaluation."""

    college_category: str | None = None
    score_delta: int = 0
    combo_bonus_applied: bool = False
    matched_tags: list[str] = field(default_factory=list)
    matched_categories: set[str] = field(default_factory=set)
    indicators: list[str] = field(default_factory=list)
    recommendations: list[str] = field(default_factory=list)
    informational_indicators: list[str] = field(default_factory=list)


def _load_config() -> tuple[dict[str, _CategoryDef], tuple[_CompiledSignal, ...], int, dict[str, tuple[str, ...]]]:
    data = json.loads(_PATTERNS_PATH.read_text(encoding="utf-8"))
    combo_bonus = int(data.get("combo_bonus", 15))
    categories: dict[str, _CategoryDef] = {}
    for cid, meta in data.get("categories", {}).items():
        categories[cid] = _CategoryDef(
            category_id=cid,
            label=str(meta["label"]),
            keywords=tuple(str(k).lower() for k in meta.get("keywords", ())),
            official_source=str(meta["official_source"]),
            recommendation=str(meta["recommendation"]),
        )
    signals = tuple(
        _CompiledSignal(
            tag=str(s["tag"]),
            canonical_category=str(s["canonical_category"]),
            weight=int(s["weight"]),
            tier=int(s["tier"]),
            indicator=str(s["indicator"]),
            pattern=re.compile(str(s["pattern"]), re.IGNORECASE),
            recommendation=str(s["recommendation"]),
        )
        for s in data.get("signals", ())
    )
    official_domains = {
        str(k).lower(): tuple(str(v).lower() for v in vals)
        for k, vals in data.get("official_verification_domains", {}).items()
    }
    return categories, signals, combo_bonus, official_domains


_CATEGORIES, _SIGNALS, _COMBO_BONUS, _OFFICIAL_DOMAINS = _load_config()


def _detect_college_category(text_lower: str) -> str | None:
    best_cat: str | None = None
    best_hits = 0
    for cid, meta in _CATEGORIES.items():
        hits = sum(1 for kw in meta.keywords if kw in text_lower)
        if hits > best_hits:
            best_hits = hits
            best_cat = cid
    return best_cat


def _split_sentences(text: str) -> list[str]:
    raw_parts = [p.strip() for p in _SENTENCE_SPLIT_RE.split(text) if p.strip()]
    if not raw_parts:
        return [text]
    merged: list[str] = []
    for part in raw_parts:
        if merged and _ABBREV_END_RE.search(merged[-1]):
            merged[-1] = f"{merged[-1]} {part}"
        else:
            merged.append(part)
    return merged


def _is_negated_safety_sentence(sentence: str) -> bool:
    return bool(_NEGATION_GUARD_RE.search(sentence))


def is_safety_warning_only(
    text: str,
    category: str,
    pattern: re.Pattern[str] | None = None,
) -> bool:
    """Return True when every sentence matching a sensitive rule is a negated warning."""
    sentences = _split_sentences(text)
    if pattern is not None:
        pat = pattern
    elif category == "otp_request":
        pat = re.compile(r"\b(?:otp|one[- ]time password|verification code)\b", re.IGNORECASE)
    elif category == "credentials":
        pat = re.compile(r"\b(?:password|passcode|mpin|upi pin|atm pin|cvv|login credentials)\b", re.IGNORECASE)
    elif category == "advance_payment":
        pat = re.compile(r"\b(?:fee|fees|deposit|payment|charge|pay|send|transfer)\b", re.IGNORECASE)
    else:
        return False

    matching = [s for s in sentences if pat.search(s)]
    if not matching:
        return False
    return all(_is_negated_safety_sentence(s) or bool(_CSC_CAP_RE.search(s)) for s in matching)


def _evaluate_embedded_urls(
    text: str,
    official_domains: dict[str, tuple[str, ...]],
) -> tuple[bool, bool]:
    """Inspect embedded URLs using urllib.parse.urlsplit and url_service helpers.

    Returns (has_subdomain_trick, has_lookalike_domain).
    Per-URL invariant: subdomain_trick subsumes lookalike_domain on the SAME URL.
    """
    from app.services.url_service import _extract_registrable_domain, _host_matches_suffix

    all_official_suffixes = tuple(
        suffix for suffixes in official_domains.values() for suffix in suffixes
    )
    has_subdomain_trick = False
    has_lookalike_domain = False

    for raw_url in _URL_IN_TEXT_RE.findall(text):
        cleaned = raw_url.rstrip(".,;:!?)")
        # Keep benign template placeholders (e.g. https://erp.[college].ac.in) safe.
        if "[college]" in cleaned.lower() and any(t in cleaned.lower() for t in _SAFE_TEMPLATE_HOSTS):
            continue
        try:
            split = urlsplit(cleaned)
        except ValueError:
            continue
        host = (split.hostname or "").lower().rstrip(".")
        if not host:
            continue

        has_userinfo = bool(split.username is not None or split.password is not None or "@" in split.netloc)
        registrable, subdomains = _extract_registrable_domain(host)
        is_official = any(_host_matches_suffix(host, sfx) for sfx in all_official_suffixes)

        # Subdomain trick or userinfo trick placing a trusted suffix before an untrusted host.
        url_is_subdomain_trick = False
        if has_userinfo and any(
            sfx in split.netloc.rsplit("@", 1)[0].lower() for sfx in _TRUSTED_SUFFIX_SPOOF_RE
        ):
            url_is_subdomain_trick = True
        elif not is_official and subdomains:
            sub_joined = ".".join(subdomains)
            if any(
                sub_joined == sfx or sub_joined.endswith("." + sfx) or sfx in sub_joined
                for sfx in _TRUSTED_SUFFIX_SPOOF_RE
            ):
                if registrable not in all_official_suffixes:
                    url_is_subdomain_trick = True

        if url_is_subdomain_trick:
            has_subdomain_trick = True
            continue  # Subsumes lookalike_domain on this SAME URL!

        # Lookalike domain check (only when subdomain_trick did NOT fire on this URL).
        if not is_official:
            tld = host.rsplit(".", 1)[-1] if "." in host else ""
            is_example_or_susp = tld in {"example", "xyz", "top", "click", "online", "tk", "ml", "ga", "cf", "gq", "shop", "zip"}
            if is_example_or_susp and any(term in cleaned.lower() for term in _SUSPICIOUS_URL_TERMS):
                has_lookalike_domain = True

    return has_subdomain_trick, has_lookalike_domain


def evaluate_college_scam_signals(
    text: str,
    *,
    existing_matched_categories: set[str],
    existing_combo_applied: bool = False,
) -> CollegeScamSignals:
    """Evaluate English college-specific scam signals without modifying existing rule weights.

    `existing_matched_categories` ensures zero double-counting with `rule_engine._RULES`
    and `MULTILINGUAL_RULES`.
    """
    result = CollegeScamSignals()
    text_lower = text.lower()
    college_cat = _detect_college_category(text_lower)
    if college_cat is None:
        return result

    result.college_category = college_cat
    sentences = _split_sentences(text)
    has_csc_cap = bool(_CSC_CAP_RE.search(text))

    # Track sentence-level matches for UPI PIN trap vs personal UPI QR subsumption.
    upi_pin_sentences: set[int] = set()
    personal_upi_sentences: set[int] = set()
    tag_matched_sentences: dict[str, set[int]] = {}

    def add_signal(tag: str, canonical: str, weight: int, indicator: str, recommendation: str, is_info: bool = False) -> None:
        if canonical in existing_matched_categories or canonical in result.matched_categories:
            return
        result.matched_categories.add(canonical)
        result.matched_tags.append(tag)
        result.score_delta += weight
        result.indicators.append(indicator)
        if is_info:
            result.informational_indicators.append(indicator)
        if recommendation not in result.recommendations:
            result.recommendations.append(recommendation)

    # 1. Inspect embedded URLs safely using urlsplit & url_service helpers.
    has_subdomain_trick, has_lookalike_domain = _evaluate_embedded_urls(text, _OFFICIAL_DOMAINS)
    if has_subdomain_trick:
        add_signal(
            tag="subdomain_trick",
            canonical="subdomain_trick",
            weight=35,
            indicator="Uses a subdomain or userinfo trick imitating an official education or government domain",
            recommendation="Do not click this link. Always check the real domain immediately before the first '/' and open official portals manually.",
        )
    if has_lookalike_domain:
        add_signal(
            tag="lookalike_domain",
            canonical="suspicious_link",
            weight=22,
            indicator="Contains an unverified lookalike domain imitating a college, exam, or scholarship portal",
            recommendation="Verify the exact official domain name before entering details or paying fees.",
        )

    # 2. Match sentence-level signals with negation, physical-submission, verification, and CSC guards.
    for s_idx, sentence in enumerate(sentences):
        negated = _is_negated_safety_sentence(sentence)
        sentence_csc_cap = has_csc_cap and bool(_CSC_CAP_RE.search(sentence))
        is_physical_doc = bool(_PHYSICAL_SUBMISSION_GUARD_RE.search(sentence))
        is_verify_advice = bool(_VERIFY_ADVICE_GUARD_RE.search(sentence))
        for sig in _SIGNALS:
            if not sig.pattern.search(sentence):
                continue
            # Suppress fee/UPI/OTP/credential/APK warnings inside explicit negated safety reminders.
            if negated and sig.tag in {
                "upi_pin_trap",
                "personal_upi_qr",
                "college_fee_demand",
                "college_otp_request",
                "college_sensitive_doc",
                "college_apk_install",
            }:
                continue
            # Suppress sensitive-doc signal for Aadhaar-seeded DBT reminders or in-person office submissions.
            if sig.tag == "college_sensitive_doc" and is_physical_doc:
                continue
            # Suppress unverified-circular warning on official verification reminders.
            if sig.tag == "unverified_circular" and is_verify_advice:
                continue
            # Suppress upfront-fee signal when accurately citing the official CSC Rs. 30 cap.
            if sig.tag == "college_fee_demand" and sentence_csc_cap:
                continue

            if sig.tag == "upi_pin_trap":
                upi_pin_sentences.add(s_idx)
            elif sig.tag == "personal_upi_qr":
                personal_upi_sentences.add(s_idx)

            tag_matched_sentences.setdefault(sig.tag, set()).add(s_idx)

    # 3. Apply non-UPI signals first (respecting existing_matched_categories dedupe).
    for sig in _SIGNALS:
        if sig.tag in {"upi_pin_trap", "personal_upi_qr"}:
            continue
        if sig.tag not in tag_matched_sentences:
            continue
        add_signal(
            tag=sig.tag,
            canonical=sig.canonical_category,
            weight=sig.weight,
            indicator=sig.indicator,
            recommendation=sig.recommendation,
            is_info=(sig.tag in {"impersonation", "college_urgency", "off_platform_chat"}),
        )

    # 4. UPI subsumption rule:
    #    If upi_pin_trap and personal_upi_qr occur in the SAME sentence, upi_pin_trap subsumes it.
    #    Score both ONLY when personal_upi_qr appears in an independent sentence.
    if upi_pin_sentences:
        sig_pin = next(s for s in _SIGNALS if s.tag == "upi_pin_trap")
        add_signal(
            tag=sig_pin.tag,
            canonical=sig_pin.canonical_category,
            weight=sig_pin.weight,
            indicator=sig_pin.indicator,
            recommendation=sig_pin.recommendation,
        )
    independent_personal_upi = personal_upi_sentences - upi_pin_sentences
    if independent_personal_upi:
        sig_qr = next(s for s in _SIGNALS if s.tag == "personal_upi_qr")
        add_signal(
            tag=sig_qr.tag,
            canonical=sig_qr.canonical_category,
            weight=sig_qr.weight,
            indicator=sig_qr.indicator,
            recommendation=sig_qr.recommendation,
        )

    # 5. Single +15 combo bonus cap across Combos A–D AND existing rule_engine _COMBO_INDICATOR.
    all_cats = existing_matched_categories | result.matched_categories
    has_fee = "advance_payment" in all_cats
    has_no_interview = "no_interview" in all_cats
    has_urgency = "urgency" in all_cats
    has_off_platform = "off_platform_chat" in all_cats
    has_upi_pin = "upi_pin_trap" in all_cats
    has_personal_upi = "personal_upi_qr" in all_cats
    has_forwarding = "forced_forwarding" in all_cats
    has_subdomain = "subdomain_trick" in all_cats
    has_account_change = "fake_account_change" in all_cats
    has_suspicious_link = "suspicious_link" in all_cats
    has_unverified_circ = "unverified_circular" in all_cats
    has_leaked = "leaked_paper_claim" in all_cats
    has_apk = "install_app" in all_cats

    combo_a = (
        college_cat in {"fake_internship", "fake_placement_job"}
        and has_fee
        and (has_no_interview or has_urgency or has_off_platform)
    )
    combo_b = (
        college_cat == "fake_scholarship"
        and (has_upi_pin or has_fee or has_forwarding or has_subdomain)
    )
    combo_c = (
        college_cat == "fake_college_fee"
        and (has_account_change or has_personal_upi)
        and (has_urgency or has_suspicious_link or has_subdomain)
    )
    combo_d = (
        college_cat == "fake_exam_notification"
        and (has_unverified_circ or has_leaked)
        and (has_personal_upi or has_suspicious_link or has_apk)
    )

    if not existing_combo_applied and (combo_a or combo_b or combo_c or combo_d):
        result.combo_bonus_applied = True
        result.score_delta += _COMBO_BONUS
        result.indicators.append(
            f"Combines {_CATEGORIES[college_cat].label.lower()} context with multiple high-risk scam tactics"
        )

    # 6. Append category-specific official verification guidance ONLY when at least one signal fired.
    if result.matched_tags or existing_matched_categories - {"generic_https_link"}:
        cat_rec = _CATEGORIES[college_cat].recommendation
        if cat_rec not in result.recommendations:
            result.recommendations.append(cat_rec)

    return result
