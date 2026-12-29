"""Scam Message Analyzer API route backed by the centralized AI service."""

from fastapi import APIRouter, Depends

from app.api.routes.reports import optional_client_id
from app.models.schemas import MessageAnalysisRequest, MessageAnalysisResponse
from app.services.ai_service import analyze_text
from app.services.report_service import save_message_report

router = APIRouter(prefix="/analyze", tags=["Scam Message Analyzer"])


@router.post(
    "/message",
    response_model=MessageAnalysisResponse,
    summary="Analyze a suspicious text message",
)
async def analyze_message(
    payload: MessageAnalysisRequest,
    client_id: str | None = Depends(optional_client_id),
) -> MessageAnalysisResponse:
    """Analyze submitted message text using Gemini or rule-based fallback."""
    result = await analyze_text(payload.message, language_hint=payload.language_hint)
    response = MessageAnalysisResponse(
        success=True,
        is_placeholder=False,
        risk_level=result.risk_level,
        risk_score=result.risk_score,
        suspicious_indicators=result.suspicious_indicators,
        explanation=result.explanation,
        recommended_actions=result.recommended_actions,
        analysis_provider=result.analysis_provider,
        is_fallback=result.is_fallback,
        disclaimer=result.disclaimer,
        detected_language=result.detected_language,
        is_romanized=result.is_romanized,
        detected_languages=result.detected_languages,
        confirmed_threats=result.confirmed_threats,
        suspicious_characteristics=result.suspicious_characteristics,
        informational_observations=result.informational_observations,
    )
    response.report_id = await save_message_report(
        client_scope=client_id,
        raw_message=payload.message,
        response=response,
    )
    return response
