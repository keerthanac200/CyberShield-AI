"""Basic security helpers for filename sanitization and safe configuration."""

import logging
import os
import re
from pathlib import PurePosixPath, PureWindowsPath

logger = logging.getLogger(__name__)

DEFAULT_ALLOWED_ORIGINS = (
    "http://localhost:3000",
    "http://localhost:5173",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:5173",
)
MAX_FILENAME_LENGTH = 100
_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]")


def sanitize_filename(raw_filename: str | None, fallback: str = "upload.png") -> str:
    """Strip directory paths and unsafe characters from an uploaded filename."""
    if not raw_filename:
        return fallback

    # Handle both Windows and POSIX path separators regardless of host OS.
    basename = PureWindowsPath(raw_filename).name
    basename = PurePosixPath(basename).name

    cleaned = _SAFE_FILENAME_RE.sub("_", basename).strip("._ ")
    if not cleaned:
        return fallback

    # Prevent excessively long filenames while keeping the extension.
    if len(cleaned) > MAX_FILENAME_LENGTH:
        stem, dot, ext = cleaned.rpartition(".")
        if dot and ext and len(ext) <= 10:
            max_stem = MAX_FILENAME_LENGTH - len(ext) - 1
            cleaned = f"{stem[:max_stem]}.{ext}"
        else:
            cleaned = cleaned[:MAX_FILENAME_LENGTH]

    return cleaned


def get_allowed_origins() -> list[str]:
    """Read comma-separated CORS origins from ALLOWED_ORIGINS env var.

    Wildcard origins ('*') are ignored to prevent overly permissive CORS policies.
    """
    raw = os.getenv("ALLOWED_ORIGINS", "")
    origins = [item.strip() for item in raw.split(",") if item.strip()]
    if "*" in origins:
        logger.warning("Wildcard '*' in ALLOWED_ORIGINS is ignored for security.")
        origins = [item for item in origins if item != "*"]
    return origins or list(DEFAULT_ALLOWED_ORIGINS)


def get_max_upload_size_bytes() -> int:
    """Read max upload size in bytes from MAX_UPLOAD_SIZE_MB (default 5 MB)."""
    raw = os.getenv("MAX_UPLOAD_SIZE_MB", "5").strip()
    try:
        size_mb = int(raw)
        if size_mb < 1:
            raise ValueError("Size must be positive")
    except ValueError:
        size_mb = 5
    return size_mb * 1024 * 1024
