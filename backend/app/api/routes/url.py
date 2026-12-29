"""URL Safety Scanning API route for CyberShield AI Android Security Browser."""

from fastapi import APIRouter

from app.models.schemas import UrlAnalysisRequest, UrlAnalysisResponse
from app.services.url_service import analyze_url

router = APIRouter(prefix="/analyze", tags=["URL Safety Scanner"])


@router.post(
    "/url",
    response_model=UrlAnalysisResponse,
    summary="Statically analyze a URL for phishing, spoofing, or unsafe schemes",
)
async def analyze_url_endpoint(payload: UrlAnalysisRequest) -> UrlAnalysisResponse:
    """Inspect a URL without fetching it and return allow/warn/block guidance."""
    return await analyze_url(payload.url, include_ai=payload.include_ai)
