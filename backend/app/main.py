"""FastAPI application entry point for CyberShield AI."""

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import api_v1_router
from app.services.gemini_service import load_gemini_config
from app.services.ocr_service import (
    get_ocr_warmup_enabled,
    is_reader_initialized,
    warmup_ocr_reader,
)
from app.services.report_service import init_report_storage, is_database_configured
from app.utils.body_size import MaxJsonBodySizeMiddleware
from app.utils.rate_limit import check_request_rate_limit
from app.utils.security import get_allowed_origins

load_dotenv()

logger = logging.getLogger(__name__)

APP_VERSION = "1.0.0"


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Handle application startup and shutdown; warm up OCR only when explicitly enabled."""
    logger.info("CyberShield AI backend starting (version=%s).", APP_VERSION)
    if get_ocr_warmup_enabled():
        await asyncio.to_thread(warmup_ocr_reader)
    await init_report_storage()
    yield
    logger.info("CyberShield AI backend shutting down cleanly.")


app = FastAPI(
    title="CyberShield AI",
    description="Backend API service for the CyberShield AI cyber safety platform.",
    version=APP_VERSION,
    debug=False,
    lifespan=lifespan,
)

def _is_sensitive_no_store_path(path: str) -> bool:
    return (
        path == "/api/v1/reports"
        or path.startswith("/api/v1/reports/")
        or path.startswith("/api/v1/analyze/")
        or path == "/api/v1/chat"
    )


# Registered before add_security_headers and CORSMiddleware so 413 responses
# inherit CORS headers, baseline security headers, and Cache-Control: no-store.
app.add_middleware(MaxJsonBodySizeMiddleware)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    """Apply per-process rate limiting, baseline security headers, and no-store caching."""
    decision = check_request_rate_limit(request)
    if decision is not None and not decision.allowed:
        response = JSONResponse(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            content={
                "detail": "Too many requests. Please wait before trying again.",
            },
            headers={"Retry-After": str(decision.retry_after_seconds)},
        )
    else:
        response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    if _is_sensitive_no_store_path(request.url.path):
        response.headers["Cache-Control"] = "no-store"
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=get_allowed_origins(),
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Accept", "X-Client-Id"],
)

app.include_router(api_v1_router)


@app.exception_handler(Exception)
async def safe_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Return a safe generic error response without exposing internal details or sensitive paths."""
    route = request.scope.get("route")
    route_label = getattr(route, "path", "[unmatched]")
    logger.error(
        "Unhandled error while processing %s %s (exception=%s)",
        request.method,
        route_label,
        type(exc).__name__,
    )
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "detail": "An internal server error occurred. Please try again later.",
        },
    )


@app.get("/", tags=["Status"])
def read_root() -> dict[str, str]:
    """Return a welcome and status message for the API root."""
    return {
        "service": "CyberShield AI",
        "status": "running",
        "message": "Welcome to the CyberShield AI backend API.",
    }


@app.get("/health", tags=["Status"])
def health_check() -> dict[str, str | bool]:
    """Return process health without exposing secrets or calling external services.

    Distinguishes API process health ('status') from external AI configuration
    ('ai_provider_configured') and lazy OCR state ('ocr_initialized').
    """
    return {
        "status": "ok",
        "service": "CyberShield AI",
        "version": APP_VERSION,
        "ai_provider_configured": load_gemini_config() is not None,
        "ocr_initialized": is_reader_initialized(),
        "database_configured": is_database_configured(),
    }
