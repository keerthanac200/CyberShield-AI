"""Screenshot-Based Scam Detection API route using RapidOCR + centralized AI service."""

import secrets
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status

from app.api.routes.reports import optional_client_id
from app.models.schemas import ScreenshotAnalysisResponse
from app.services.ai_service import analyze_text
from app.services.ocr_service import (
    InvalidImageError,
    OCRInitializationError,
    OCRProcessingError,
    extract_text_from_image,
)
from app.services.report_service import save_screenshot_report
from app.services.rule_engine import UNCERTAINTY_DISCLAIMER
from app.utils.validators import ALLOWED_IMAGE_EXTENSIONS, validate_screenshot_upload

router = APIRouter(prefix="/analyze", tags=["Screenshot Scam Detection"])

_MIN_READABLE_TEXT_LENGTH = 3
_NO_TEXT_DISCLAIMER = (
    "No readable text was extracted from this screenshot. This does NOT mean "
    "the screenshot or message is safe. Always verify senders and links independently."
)


def _generate_anonymous_filename(validated_name: str, content_type: str) -> str:
    """Return a cryptographically random filename preserving only the allowed image extension."""
    ext = Path(validated_name).suffix.lower()
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        ext = ".png" if content_type == "image/png" else ".jpg"
    return f"screenshot_{secrets.token_hex(6)}{ext}"


@router.post(
    "/screenshot",
    response_model=ScreenshotAnalysisResponse,
    summary="Extract text from a screenshot and analyze it for scams",
)
async def analyze_screenshot(
    file: UploadFile = File(..., description="Screenshot image (JPG, JPEG, or PNG)."),
    client_id: str | None = Depends(optional_client_id),
) -> ScreenshotAnalysisResponse:
    """Validate an uploaded screenshot, extract text with RapidOCR, and analyze via AI service."""
    safe_name, content_type, image_bytes = await validate_screenshot_upload(file)
    anonymous_filename = _generate_anonymous_filename(safe_name, content_type)
    del safe_name
    file_size_bytes = len(image_bytes)

    try:
        extracted_text = await extract_text_from_image(image_bytes)
    except InvalidImageError as exc:
        error_status = (
            status.HTTP_413_CONTENT_TOO_LARGE
            if exc.too_large
            else status.HTTP_400_BAD_REQUEST
        )
        raise HTTPException(status_code=error_status, detail=exc.message) from exc
    except OCRInitializationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Screenshot OCR service is temporarily unavailable. Please try again or paste the message text into the Message Analyzer.",
        ) from exc
    except OCRProcessingError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to extract text from the screenshot. Please try a clearer image or use the Message Analyzer.",
        ) from exc
    finally:
        # Release raw upload bytes before running Gemini analysis or building response.
        image_bytes = b""

    if len(extracted_text.strip()) < _MIN_READABLE_TEXT_LENGTH:
        empty_response = ScreenshotAnalysisResponse(
            success=True,
            is_placeholder=False,
            filename=anonymous_filename,
            content_type=content_type,
            file_size_bytes=file_size_bytes,
            extracted_text="",
            risk_level=None,
            risk_score=None,
            suspicious_indicators=[],
            explanation=(
                "No readable text could be extracted from the uploaded screenshot. "
                "Because no text was analyzed, this screenshot cannot be classified as safe or fraudulent."
            ),
            recommended_actions=[
                "Upload a clearer, cropped, and higher-contrast screenshot of the message.",
                "If possible, copy and paste the message text directly into the Scam Message Analyzer.",
                "Do not click links or share OTPs, passwords, or bank details shown in the screenshot.",
            ],
            analysis_provider=None,
            is_fallback=False,
            disclaimer=_NO_TEXT_DISCLAIMER,
        )
        empty_response.report_id = await save_screenshot_report(
            client_scope=client_id,
            response=empty_response,
        )
        return empty_response

    analysis = await analyze_text(extracted_text)

    response = ScreenshotAnalysisResponse(
        success=True,
        is_placeholder=False,
        filename=anonymous_filename,
        content_type=content_type,
        file_size_bytes=file_size_bytes,
        extracted_text=extracted_text,
        risk_level=analysis.risk_level,
        risk_score=analysis.risk_score,
        suspicious_indicators=analysis.suspicious_indicators,
        explanation=analysis.explanation,
        recommended_actions=analysis.recommended_actions,
        analysis_provider=analysis.analysis_provider,
        is_fallback=analysis.is_fallback,
        disclaimer=UNCERTAINTY_DISCLAIMER,
        detected_language=analysis.detected_language,
        is_romanized=analysis.is_romanized,
        detected_languages=analysis.detected_languages,
        confirmed_threats=analysis.confirmed_threats,
        suspicious_characteristics=analysis.suspicious_characteristics,
        informational_observations=analysis.informational_observations,
    )
    response.report_id = await save_screenshot_report(
        client_scope=client_id,
        response=response,
    )
    return response
