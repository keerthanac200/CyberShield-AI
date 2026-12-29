"""URL Safety Scanning API route for CyberShield AI Android Security Browser."""

from fastapi import APIRouter, Depends

from app.api.routes.reports import optional_client_id
from app.models.schemas import UrlAnalysisRequest, UrlAnalysisResponse
from app.services.report_service import save_url_report
from app.services.url_service import analyze_url

router = APIRouter(prefix="/analyze", tags=["URL Safety Scanner"])


@router.post(
    "/url",
    response_model=UrlAnalysisResponse,
    summary="Statically analyze a URL for phishing, spoofing, or unsafe schemes",
)
async def analyze_url_endpoint(
    payload: UrlAnalysisRequest,
    client_id: str | None = Depends(optional_client_id),
) -> UrlAnalysisResponse:
    """Inspect a URL without fetching it and return allow/warn/block guidance."""
    response = await analyze_url(payload.url, include_ai=payload.include_ai)
    response.report_id = await save_url_report(
        client_scope=client_id,
        response=response,
    )
    return response
