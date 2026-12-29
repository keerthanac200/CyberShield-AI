"""Centralized AI analysis service for CyberShield AI.

Selects Google Gemini when configured and safely falls back to the local
rule-based engine on missing configuration, timeouts, provider errors, or
malformed model responses.
"""

import logging
import os

import httpx

from app.models.schemas import LanguageCode, ScamAnalysisResult
from app.services.gemini_service import (
    GeminiServiceError,
    analyze_with_gemini,
    load_gemini_config,
)
from app.services.language_detector import detect_language
from app.services.rule_engine import analyze_with_rules
from app.utils.redaction import redact_for_ai

logger = logging.getLogger(__name__)

_VALID_PROVIDERS = frozenset({"auto", "gemini", "rule_based"})


def _get_configured_provider() -> str:
    """Read AI_PROVIDER from environment variables (defaults to 'auto')."""
    raw = os.getenv("AI_PROVIDER", "auto").strip().lower()
    if raw not in _VALID_PROVIDERS:
        logger.warning("Unsupported AI_PROVIDER value; defaulting to 'auto'.")
        return "auto"
    return raw


async def analyze_text(
    text: str,
    *,
    language_hint: LanguageCode | None = None,
    http_client: httpx.AsyncClient | None = None,
) -> ScamAnalysisResult:
    """Analyze suspicious text using Gemini with automatic multilingual rule-based fallback."""
    lang_info = detect_language(text, language_hint=language_hint)
    provider = _get_configured_provider()
    if provider == "rule_based":
        return analyze_with_rules(text, is_fallback=False, language_info=lang_info)

    config = load_gemini_config()
    if config is None:
        logger.info("Gemini is not configured; using rule-based fallback.")
        return analyze_with_rules(text, is_fallback=True, language_info=lang_info)

    safe_text_for_ai = redact_for_ai(text)
    try:
        result = await analyze_with_gemini(
            safe_text_for_ai,
            config=config,
            client=http_client,
            language_hint=language_hint or lang_info.primary,
        )
    except GeminiServiceError as exc:
        logger.warning("Gemini analysis unavailable (%s); using rule-based fallback.", exc.reason)
        return analyze_with_rules(text, is_fallback=True, language_info=lang_info)
    except Exception:
        logger.warning("Unexpected error during Gemini analysis; using rule-based fallback.")
        return analyze_with_rules(text, is_fallback=True, language_info=lang_info)

    # Preserve reliable script-based detection while allowing Gemini to refine unknown/Latin text.
    gemini_refined = (
        result.detected_language is not None
        and lang_info.primary in {LanguageCode.EN, LanguageCode.UNKNOWN}
        and result.detected_language != lang_info.primary
    )
    effective_primary = result.detected_language if gemini_refined else lang_info.primary
    effective_romanized = lang_info.is_romanized or result.is_romanized

    if gemini_refined:
        if effective_primary in {LanguageCode.UNKNOWN, LanguageCode.MIXED}:
            effective_languages = list(lang_info.detected_languages)
        else:
            effective_languages = [effective_primary]
    else:
        effective_languages = list(lang_info.detected_languages)
        if not effective_languages and effective_primary not in {LanguageCode.UNKNOWN, LanguageCode.MIXED}:
            effective_languages = [effective_primary]

    return result.model_copy(
        update={
            "detected_language": effective_primary,
            "is_romanized": effective_romanized,
            "detected_languages": effective_languages,
        }
    )
