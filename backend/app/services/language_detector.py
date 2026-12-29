"""Lightweight zero-dependency language & script detector for CyberShield AI.

Supports:
- English (en)
- Kannada (kn, Unicode U+0C80..U+0CFF)
- Hindi (hi, Devanagari Unicode U+0900..U+097F)
- Tamil (ta, Unicode U+0B80..U+0BFF)
- Telugu (te, Unicode U+0C00..U+0C7F)
- Romanised regional languages (Kanglish, Hinglish, Tanglish, Teluglish)
- Code-mixed messages (reported as LanguageCode.MIXED with all detected languages)

Uses only Python stdlib (unicodedata + re) for < 1 ms latency and minimal RAM.
"""

import re
import unicodedata
from dataclasses import dataclass

from app.models.schemas import LanguageCode

_INDIC_SCRIPT_RANGES: tuple[tuple[LanguageCode, int, int], ...] = (
    (LanguageCode.HI, 0x0900, 0x097F),  # Devanagari
    (LanguageCode.TA, 0x0B80, 0x0BFF),  # Tamil
    (LanguageCode.TE, 0x0C00, 0x0C7F),  # Telugu
    (LanguageCode.KN, 0x0C80, 0x0CFF),  # Kannada
)

# Distinctive, low-ambiguity Romanised regional markers (avoid short English collisions
# like "hi", "me", "to", "no", "in", "am", "is").
_ROMANIZED_STRONG_MARKERS: dict[LanguageCode, frozenset[str]] = {
    LanguageCode.KN: frozenset(
        {
            "nimma",
            "nimage",
            "nanna",
            "taksanave",
            "thakshana",
            "takshana",
            "kalisi",
            "maadi",
            "madiri",
            "madi",
            "kodi",
            "agide",
            "aagide",
            "agutte",
            "aagutte",
            "agideya",
            "beku",
            "duddu",
            "hana",
            "khate",
            "khaate",
            "khateyannu",
            "badalavane",
            "bandagide",
            "bandaagide",
            "neevu",
            "hakkisi",
            "sikkide",
            "geddidira",
            "geddidiri",
            "namma",
            "ondhu",
            "banni",
            "sigutte",
            "sigutade",
        }
    ),
    LanguageCode.HI: frozenset(
        {
            "aapka",
            "aapki",
            "aapke",
            "tumhara",
            "khata",
            "khaata",
            "turant",
            "bhejo",
            "bhejiye",
            "bhejein",
            "bheje",
            "paisa",
            "paise",
            "rupaye",
            "inaam",
            "inam",
            "jeeta",
            "jeete",
            "jeeti",
            "kijiye",
            "karen",
            "karein",
            "karo",
            "nahi",
            "nahin",
            "hoga",
            "hogi",
            "hojayega",
            "batao",
            "bataiye",
            "jama",
            "abhi",
            "kripya",
            "dhanyawad",
            "namaste",
            "khatam",
            "raha",
            "rahe",
            "sakte",
            "gaya",
            "gayi",
            "mera",
            "meri",
            "kaise",
            "milenge",
            "milega",
            "naukri",
            "ghar",
            "baithe",
        }
    ),
    LanguageCode.TA: frozenset(
        {
            "ungal",
            "ungala",
            "ungalukku",
            "ungaloda",
            "kattanam",
            "anuppunga",
            "anupunga",
            "anupu",
            "pannunga",
            "pannu",
            "mudakkapadum",
            "mudakkappadum",
            "thadaipattullathu",
            "kidaikum",
            "kidaikkum",
            "parisu",
            "panam",
            "vanki",
            "irukku",
            "irukkirathu",
            "udane",
            "udanadiyaga",
            "thayavu",
            "seithu",
            "kudunga",
            "kodunga",
            "velai",
            "veetilirundhu",
            "vanakkam",
            "nandri",
            "neenga",
            "neengal",
            "ennoda",
            "varum",
            "vetri",
        }
    ),
    LanguageCode.TE: frozenset(
        {
            "khatha",
            "cheyandi",
            "cheyyandi",
            "pampandi",
            "pampinchandi",
            "aipotundi",
            "avuthundi",
            "avutundi",
            "ayipothundi",
            "ventane",
            "dabbu",
            "dabbuku",
            "dabbulu",
            "bahumati",
            "bahumathi",
            "meeru",
            "lekapothe",
            "lekapote",
            "dayachesi",
            "ivvandi",
            "thelusukondi",
            "namaskaram",
            "dhanyavadalu",
            "gelicharu",
            "gelichaaru",
            "vachindi",
            "vastundi",
            "udhyogam",
            "udyogam",
            "intlo",
            "koorchoni",
            "kattali",
            "cheppandi",
            "mee",
        }
    ),
}

# Multi-word Romanised cues (high precision, 1 hit is strong evidence).
_ROMANIZED_PHRASES: dict[LanguageCode, tuple[str, ...]] = {
    LanguageCode.KN: (
        "share madi",
        "share maadi",
        "click madi",
        "click maadi",
        "update madi",
        "update maadi",
        "block agide",
        "block aagide",
        "band agide",
        "band aagide",
        "nimma account",
        "nimma bank",
        "nimma kyc",
        "nimma otp",
        "ottige kodi",
    ),
    LanguageCode.HI: (
        "share karo",
        "share kijiye",
        "click kare",
        "click karein",
        "click karo",
        "update kare",
        "update karein",
        "update kijiye",
        "band ho jayega",
        "block ho jayega",
        "block ho gaya",
        "aapka account",
        "aapka khata",
        "aapka kyc",
        "aapka bank",
        "ghar baithe",
        "paise kamao",
        "paise kamaye",
    ),
    LanguageCode.TA: (
        "share pannunga",
        "click pannunga",
        "update pannunga",
        "block aagidum",
        "block agidum",
        "ungal account",
        "ungal bank",
        "ungal kyc",
        "ungal vanki",
        "otp anuppunga",
        "panam anuppunga",
        "parisu kidaikum",
    ),
    LanguageCode.TE: (
        "share cheyandi",
        "share cheyyandi",
        "click cheyandi",
        "click cheyyandi",
        "update cheyandi",
        "update cheyyandi",
        "block avutundi",
        "block aipotundi",
        "mee account",
        "mee bank",
        "mee kyc",
        "mee khatha",
        "otp pampandi",
        "otp ivvandi",
        "dabbu pampandi",
    ),
}

# Common English stopwords used only to confirm code-mixed English + regional text.
_ENGLISH_MARKERS = frozenset(
    {
        "the",
        "your",
        "you",
        "account",
        "bank",
        "card",
        "click",
        "here",
        "link",
        "now",
        "urgent",
        "immediately",
        "share",
        "send",
        "update",
        "verify",
        "blocked",
        "suspended",
        "expired",
        "password",
        "prize",
        "winner",
        "congratulations",
        "cashback",
        "reward",
        "free",
        "please",
        "will",
        "has",
        "been",
        "have",
        "with",
        "from",
        "this",
        "that",
        "meeting",
        "tomorrow",
        "hello",
        "thank",
        "thanks",
    }
)

_TOKEN_RE = re.compile(r"[a-z]+")
_URL_STRIP_RE = re.compile(r"https?://\S+", re.IGNORECASE)


@dataclass(frozen=True)
class LanguageDetectionResult:
    """Normalized output of script + Romanised regional language detection."""

    primary: LanguageCode
    detected_languages: tuple[LanguageCode, ...]
    is_romanized: bool
    is_code_mixed: bool


def normalize_text_nfc(text: str) -> str:
    """Normalize Unicode text to NFC for consistent Indic script matching."""
    return unicodedata.normalize("NFC", text)


def _count_scripts(text: str) -> tuple[dict[LanguageCode, int], int]:
    """Count Indic script letters and ASCII Latin letters."""
    indic_counts: dict[LanguageCode, int] = {
        LanguageCode.HI: 0,
        LanguageCode.KN: 0,
        LanguageCode.TA: 0,
        LanguageCode.TE: 0,
    }
    latin_count = 0

    for ch in text:
        code = ord(ch)
        if (0x41 <= code <= 0x5A) or (0x61 <= code <= 0x7A):
            latin_count += 1
            continue
        # Only count letters/combining marks inside Indic blocks (skip digits/punctuation).
        cat = unicodedata.category(ch)
        if not (cat.startswith("L") or cat.startswith("M")):
            continue
        for lang, start, end in _INDIC_SCRIPT_RANGES:
            if start <= code <= end:
                indic_counts[lang] += 1
                break

    return indic_counts, latin_count


def _score_romanized_markers(latin_text: str) -> dict[LanguageCode, int]:
    """Score Latin-script text for Kanglish, Hinglish, Tanglish, and Teluglish cues."""
    lowered = latin_text.lower()
    tokens = _TOKEN_RE.findall(lowered)
    token_set = set(tokens)
    scores: dict[LanguageCode, int] = {}

    for lang, markers in _ROMANIZED_STRONG_MARKERS.items():
        score = sum(1 for tok in token_set if tok in markers)
        for phrase in _ROMANIZED_PHRASES[lang]:
            if phrase in lowered:
                score += 2
        if score > 0:
            scores[lang] = score

    return scores


def detect_language(
    raw_text: str,
    *,
    language_hint: LanguageCode | None = None,
) -> LanguageDetectionResult:
    """Detect script, regional language(s), Romanised usage, and code-mixing."""
    text = normalize_text_nfc(raw_text).strip()
    if not text:
        return LanguageDetectionResult(
            primary=LanguageCode.UNKNOWN,
            detected_languages=(),
            is_romanized=False,
            is_code_mixed=False,
        )

    indic_counts, latin_count = _count_scripts(text)
    present_indic = [lang for lang, count in indic_counts.items() if count >= 2]

    # Strip URLs before lexical checks so domain words never trigger Romanised cues.
    text_no_urls = _URL_STRIP_RE.sub(" ", text)
    latin_tokens = _TOKEN_RE.findall(text_no_urls.lower())
    romanized_scores = _score_romanized_markers(text_no_urls)
    # Require >= 2 lexical score points to classify Latin text as Romanised regional.
    strong_romanized = [
        lang for lang, score in sorted(romanized_scores.items(), key=lambda kv: kv[1], reverse=True)
        if score >= 2
    ]
    english_hits = sum(1 for tok in set(latin_tokens) if tok in _ENGLISH_MARKERS)

    # Case 1: Native Indic script(s) present.
    if present_indic:
        detected: list[LanguageCode] = sorted(
            present_indic, key=lambda lang: indic_counts[lang], reverse=True
        )
        has_meaningful_latin = latin_count >= 3 and english_hits >= 1
        if has_meaningful_latin and LanguageCode.EN not in detected:
            detected.append(LanguageCode.EN)

        is_mixed = len(detected) > 1
        primary = LanguageCode.MIXED if is_mixed else detected[0]
        return LanguageDetectionResult(
            primary=primary,
            detected_languages=tuple(detected),
            is_romanized=False,
            is_code_mixed=is_mixed,
        )

    # Case 2: Latin-script Romanised regional (possibly code-mixed with English).
    if strong_romanized:
        top_lang = strong_romanized[0]
        detected_list: list[LanguageCode] = [top_lang]
        # Only mark additional Romanised languages when they have comparable strong evidence.
        top_score = romanized_scores[top_lang]
        for other in strong_romanized[1:]:
            if romanized_scores[other] >= 3 and romanized_scores[other] >= top_score - 1:
                detected_list.append(other)

        is_mixed = english_hits >= 1 or len(detected_list) > 1
        if english_hits >= 1 and LanguageCode.EN not in detected_list:
            detected_list.append(LanguageCode.EN)

        primary = LanguageCode.MIXED if is_mixed else top_lang
        return LanguageDetectionResult(
            primary=primary,
            detected_languages=tuple(detected_list),
            is_romanized=True,
            is_code_mixed=is_mixed,
        )

    # Case 3: Plain Latin / English text.
    if latin_count >= 2:
        if language_hint in {LanguageCode.KN, LanguageCode.HI, LanguageCode.TA, LanguageCode.TE}:
            return LanguageDetectionResult(
                primary=language_hint,
                detected_languages=(language_hint,),
                is_romanized=True,
                is_code_mixed=False,
            )
        return LanguageDetectionResult(
            primary=LanguageCode.EN,
            detected_languages=(LanguageCode.EN,),
            is_romanized=False,
            is_code_mixed=False,
        )

    # Case 4: Numbers, symbols, emojis, or unsupported script -> unknown (NOT safe!).
    if language_hint is not None and language_hint != LanguageCode.UNKNOWN:
        return LanguageDetectionResult(
            primary=language_hint,
            detected_languages=(language_hint,),
            is_romanized=False,
            is_code_mixed=False,
        )

    return LanguageDetectionResult(
        primary=LanguageCode.UNKNOWN,
        detected_languages=(),
        is_romanized=False,
        is_code_mixed=False,
    )
