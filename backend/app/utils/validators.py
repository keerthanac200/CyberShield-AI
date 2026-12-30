"""Input and uploaded file validation utilities for CyberShield AI."""

from pathlib import Path

from fastapi import HTTPException, UploadFile, status

from app.utils.security import get_max_upload_size_bytes, sanitize_filename

ALLOWED_IMAGE_EXTENSIONS = frozenset({".jpg", ".jpeg", ".png"})
ALLOWED_IMAGE_CONTENT_TYPES = frozenset({"image/jpeg", "image/png"})
_EXPECTED_CONTENT_TYPE_BY_EXTENSION = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
}

_JPEG_MAGIC = b"\xff\xd8\xff"
_PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
_READ_CHUNK_SIZE = 64 * 1024


def _matches_image_signature(data: bytes, extension: str) -> bool:
    """Verify file header magic bytes match the declared image extension."""
    if extension in {".jpg", ".jpeg"}:
        return data.startswith(_JPEG_MAGIC)
    if extension == ".png":
        return data.startswith(_PNG_MAGIC)
    return False


async def validate_screenshot_upload(upload: UploadFile) -> tuple[str, str, bytes]:
    """Validate screenshot extension, MIME type, size, and magic bytes.

    Returns (sanitized_filename, content_type, image_bytes) strictly in memory.
    Never saves or executes the uploaded file.
    """
    safe_name = sanitize_filename(upload.filename, fallback="screenshot")
    extension = Path(safe_name).suffix.lower()
    content_type = (upload.content_type or "").lower().split(";")[0].strip()

    if extension not in ALLOWED_IMAGE_EXTENSIONS or content_type not in ALLOWED_IMAGE_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Unsupported image format. Only JPG, JPEG, and PNG screenshots are allowed.",
        )

    if _EXPECTED_CONTENT_TYPE_BY_EXTENSION[extension] != content_type:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Declared image MIME type does not match the file extension.",
        )

    max_bytes = get_max_upload_size_bytes()
    buffer = bytearray()
    signature_checked = False

    try:
        while True:
            chunk = await upload.read(_READ_CHUNK_SIZE)
            if not chunk:
                break
            if len(buffer) + len(chunk) > max_bytes:
                max_mb = max_bytes // (1024 * 1024)
                raise HTTPException(
                    status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                    detail=f"Uploaded image exceeds the maximum allowed size of {max_mb} MB.",
                )
            buffer.extend(chunk)
            # Fail fast on spoofed files once the header bytes arrive instead of
            # buffering up to MAX_UPLOAD_SIZE_MB in RAM before rejecting.
            if not signature_checked and len(buffer) >= len(_PNG_MAGIC):
                if not _matches_image_signature(bytes(buffer[: len(_PNG_MAGIC)]), extension):
                    raise HTTPException(
                        status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                        detail="File content does not match a valid JPG, JPEG, or PNG image.",
                    )
                signature_checked = True
    finally:
        await upload.close()

    if not buffer:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty. Please upload a valid JPG, JPEG, or PNG screenshot.",
        )

    if not signature_checked and not _matches_image_signature(bytes(buffer[: len(_PNG_MAGIC)]), extension):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="File content does not match a valid JPG, JPEG, or PNG image.",
        )

    image_bytes = bytes(buffer)
    del buffer

    return safe_name, content_type, image_bytes
