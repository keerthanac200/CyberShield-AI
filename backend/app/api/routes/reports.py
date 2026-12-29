"""Client-scoped persistent Reports API routes."""

import uuid

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status

from app.models.schemas import (
    AnalysisType,
    ReportBulkDeleteResponse,
    ReportDeleteResponse,
    ReportDetailResponse,
    ReportListResponse,
    ReportSummaryResponse,
    RiskLevel,
)
from app.services.report_service import (
    InvalidClientIdError,
    ReportStorageUnavailableError,
    delete_all_client_reports,
    delete_client_report,
    get_client_report,
    get_client_summary,
    list_client_reports,
    validate_client_id,
)

router = APIRouter(prefix="/reports", tags=["Reports"])

_STORAGE_UNAVAILABLE_DETAIL = "Report storage is temporarily unavailable. Please try again later."


def optional_client_id(
    x_client_id: str | None = Header(default=None, alias="X-Client-Id"),
) -> str | None:
    """Validate optional X-Client-Id header for non-breaking auto-save on analysis routes."""
    try:
        return validate_client_id(x_client_id)
    except InvalidClientIdError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc


def require_client_id(
    x_client_id: str | None = Header(default=None, alias="X-Client-Id"),
) -> str:
    """Require a valid UUID X-Client-Id header for strict per-client report isolation."""
    try:
        validated = validate_client_id(x_client_id)
    except InvalidClientIdError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
    if validated is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="X-Client-Id header (valid UUID) is required to access reports.",
        )
    return validated


def _validate_report_id(report_id: str) -> str:
    try:
        return str(uuid.UUID(report_id.strip()))
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Report ID must be a valid UUID.",
        ) from exc


@router.get(
    "",
    response_model=ReportListResponse,
    summary="List saved analysis reports for the current client",
)
async def list_reports_endpoint(
    client_id: str = Depends(require_client_id),
    analysis_type: AnalysisType | None = Query(default=None),
    risk_level: RiskLevel | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> ReportListResponse:
    """Return a paginated, filtered list of saved reports belonging strictly to X-Client-Id."""
    try:
        return await list_client_reports(
            client_scope=client_id,
            analysis_type=analysis_type,
            risk_level=risk_level,
            page=page,
            page_size=page_size,
        )
    except ReportStorageUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=_STORAGE_UNAVAILABLE_DETAIL,
        ) from exc


@router.get(
    "/summary",
    response_model=ReportSummaryResponse,
    summary="Get saved report counts grouped by type and risk level",
)
async def get_report_summary_endpoint(
    client_id: str = Depends(require_client_id),
    analysis_type: AnalysisType | None = Query(default=None),
) -> ReportSummaryResponse:
    """Return aggregate counts for the current client's Reports dashboard."""
    try:
        return await get_client_summary(client_scope=client_id, analysis_type=analysis_type)
    except ReportStorageUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=_STORAGE_UNAVAILABLE_DETAIL,
        ) from exc


@router.get(
    "/{report_id}",
    response_model=ReportDetailResponse,
    summary="Retrieve full redacted details of a single saved report",
)
async def get_report_detail_endpoint(
    report_id: str,
    client_id: str = Depends(require_client_id),
) -> ReportDetailResponse:
    """Return one report if it belongs to X-Client-Id, else 404."""
    canonical_id = _validate_report_id(report_id)
    try:
        report = await get_client_report(client_scope=client_id, report_id=canonical_id)
    except ReportStorageUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=_STORAGE_UNAVAILABLE_DETAIL,
        ) from exc
    if report is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Report not found.",
        )
    return report


@router.delete(
    "",
    response_model=ReportBulkDeleteResponse,
    summary="Delete all saved reports belonging to the current client",
)
async def delete_all_reports_endpoint(
    client_id: str = Depends(require_client_id),
) -> ReportBulkDeleteResponse:
    """Delete every saved report strictly belonging to X-Client-Id (idempotent)."""
    try:
        deleted_count = await delete_all_client_reports(client_scope=client_id)
    except ReportStorageUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=_STORAGE_UNAVAILABLE_DETAIL,
        ) from exc
    return ReportBulkDeleteResponse(success=True, deleted_count=deleted_count)


@router.delete(
    "/{report_id}",
    response_model=ReportDeleteResponse,
    summary="Delete a saved report belonging to the current client",
)
async def delete_report_endpoint(
    report_id: str,
    client_id: str = Depends(require_client_id),
) -> ReportDeleteResponse:
    """Delete one report if it belongs to X-Client-Id, else 404."""
    canonical_id = _validate_report_id(report_id)
    try:
        deleted = await delete_client_report(client_scope=client_id, report_id=canonical_id)
    except ReportStorageUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=_STORAGE_UNAVAILABLE_DETAIL,
        ) from exc
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Report not found.",
        )
    return ReportDeleteResponse(success=True, deleted_id=canonical_id)
