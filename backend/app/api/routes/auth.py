"""Installation authentication API routes (zero-PII signed sessions + rotating refresh)."""

from fastapi import APIRouter, Header, HTTPException, status
from pydantic import BaseModel, Field

from app.services.auth_service import (
    AuthConfigurationError,
    AuthStorageUnavailableError,
    InvalidTokenError,
    RefreshTokenReuseError,
    issue_new_installation_session,
    logout_installation_session,
    refresh_installation_session,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


class AuthSessionResponse(BaseModel):
    """Token bundle returned on session creation and refresh."""

    installation_id: str
    access_token: str
    refresh_token: str
    token_type: str = "Bearer"
    expires_in: int


class RefreshSessionRequest(BaseModel):
    """Refresh-token rotation payload."""

    refresh_token: str = Field(..., min_length=20, max_length=256)


class LogoutRequest(BaseModel):
    """Optional refresh token for logout revocation."""

    refresh_token: str | None = Field(default=None, max_length=256)


class LogoutResponse(BaseModel):
    """Logout acknowledgement (idempotent)."""

    success: bool = True


def _extract_bearer(authorization: str | None) -> str | None:
    if not authorization:
        return None
    parts = authorization.strip().split(None, 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None
    return parts[1].strip() or None


@router.post(
    "/session",
    response_model=AuthSessionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new anonymous installation session",
)
async def create_session_endpoint() -> AuthSessionResponse:
    """Mint a cryptographically random installation identity and token pair."""
    try:
        issued = await issue_new_installation_session()
    except (AuthConfigurationError, AuthStorageUnavailableError) as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service is temporarily unavailable.",
        ) from exc
    return AuthSessionResponse(
        installation_id=issued.installation_id,
        access_token=issued.access_token,
        refresh_token=issued.refresh_token,
        token_type=issued.token_type,
        expires_in=issued.expires_in,
    )


@router.post(
    "/refresh",
    response_model=AuthSessionResponse,
    summary="Rotate a refresh token and issue a fresh short-lived access token",
)
async def refresh_session_endpoint(payload: RefreshSessionRequest) -> AuthSessionResponse:
    """Single-use refresh-token rotation with reuse detection."""
    try:
        issued = await refresh_installation_session(payload.refresh_token)
    except RefreshTokenReuseError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token reuse detected. Please create a new session.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    except InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    except (AuthConfigurationError, AuthStorageUnavailableError) as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service is temporarily unavailable.",
        ) from exc
    return AuthSessionResponse(
        installation_id=issued.installation_id,
        access_token=issued.access_token,
        refresh_token=issued.refresh_token,
        token_type=issued.token_type,
        expires_in=issued.expires_in,
    )


@router.post(
    "/logout",
    response_model=LogoutResponse,
    summary="Revoke the current installation session family",
)
async def logout_endpoint(
    payload: LogoutRequest | None = None,
    authorization: str | None = Header(default=None, alias="Authorization"),
) -> LogoutResponse:
    """Revoke all tokens belonging to the caller's session family (idempotent)."""
    try:
        await logout_installation_session(
            access_token=_extract_bearer(authorization),
            refresh_token=payload.refresh_token if payload is not None else None,
        )
    except AuthStorageUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service is temporarily unavailable.",
        ) from exc
    return LogoutResponse(success=True)
