"""'What If I Already Clicked?' deterministic incident guidance API route."""

from fastapi import APIRouter

from app.models.schemas import IncidentHelpRequest, IncidentHelpResponse
from app.services.incident_service import build_incident_guidance

router = APIRouter(prefix="/incident", tags=["Incident Help"])


@router.post(
    "/what-if-clicked",
    response_model=IncidentHelpResponse,
    summary="Get prioritized step-by-step guidance after clicking a suspicious link",
)
def get_incident_help(payload: IncidentHelpRequest) -> IncidentHelpResponse:
    """Return deterministic incident-specific guidance without calling external AI."""
    return build_incident_guidance(payload)
