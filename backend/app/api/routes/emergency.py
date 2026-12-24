"""Emergency Cybercrime Assistance API route (India verified resources)."""

from fastapi import APIRouter, HTTPException, status

from app.models.schemas import EmergencyAssistanceResponse, EmergencyCategory
from app.services.emergency_service import get_emergency_guidance

router = APIRouter(prefix="/emergency", tags=["Emergency Assistance"])


@router.get(
    "/{category}",
    response_model=EmergencyAssistanceResponse,
    summary="Get verified cybercrime emergency guidance by category",
)
def get_emergency_assistance(category: EmergencyCategory) -> EmergencyAssistanceResponse:
    """Return prioritized actions, safety steps, and verified reporting resources."""
    guidance = get_emergency_guidance(category)
    if guidance is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Requested emergency category was not found.",
        )
    return guidance
