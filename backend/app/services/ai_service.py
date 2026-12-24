"""Centralized AI analysis service for CyberShield AI.

Selects Google Gemini when configured and safely falls back to the local
rule-based engine on missing configuration, timeouts, provider errors, or
malformed model responses.
"""

import logging
import os

import httpx

from app.models.schemas import ScamAnalysisResult
from app.services.gemini_service import (
    GeminiServiceError,
    analyze_with_gemini,
    load_gemini_config,
)
from app.services.rule_engine import analyze_with_rules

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
    http_client: httpx.AsyncClient | None = None,
) -> ScamAnalysisResult:
    """Analyze suspicious text using Gemini with automatic rule-based fallback."""
    provider = _get_configured_provider()
    if provider == "rule_based":
        return analyze_with_rules(text, is_fallback=False)

    config = load_gemini_config()
    if config is None:
        logger.info("Gemini is not configured; using rule-based fallback.")
        return analyze_with_rules(text, is_fallback=True)

    try:
        return await analyze_with_gemini(text, config=config, client=http_client)
    except GeminiServiceError as exc:
        logger.warning("Gemini analysis unavailable (%s); using rule-based fallback.", exc.reason)
        return analyze_with_rules(text, is_fallback=True)
    except Exception:
        logger.warning("Unexpected error during Gemini analysis; using rule-based fallback.")
        return analyze_with_rules(text, is_fallback=True)
