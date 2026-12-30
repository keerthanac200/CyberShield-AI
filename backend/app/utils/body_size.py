"""Pure ASGI middleware bounding non-multipart API request bodies (SEC-11C)."""

from __future__ import annotations

from fastapi import status
from fastapi.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

MAX_JSON_BODY_BYTES = 256 * 1024  # 256 KiB fixed ceiling (fits escaped max emoji chat payloads).
_BODY_METHODS = frozenset({"POST", "PUT", "PATCH"})
_API_PREFIX = "/api/v1/"
_SCREENSHOT_UPLOAD_PATH = "/api/v1/analyze/screenshot"
_EXCEEDED_DETAIL = "Request body exceeds the maximum allowed size."


def _is_exempt_screenshot_multipart(
    method: str,
    path: str,
    headers: list[tuple[bytes, bytes]],
) -> bool:
    """Allow only POST /api/v1/analyze/screenshot with a single multipart/form-data header."""
    if method != "POST" or path != _SCREENSHOT_UPLOAD_PATH:
        return False
    media_types = [
        value.decode("latin-1").split(";", 1)[0].strip().lower()
        for key, value in headers
        if key.lower() == b"content-type"
    ]
    return len(media_types) == 1 and media_types[0] == "multipart/form-data"


def _declared_content_length_exceeds(headers: list[tuple[bytes, bytes]], max_bytes: int) -> bool:
    """Fast-path check accepting only non-empty ASCII decimal digits (RFC 9110).

    Malformed, negative, signed, whitespace-padded, or underscore-containing values are
    ignored for the fast path; actual streamed-byte counting remains authoritative.
    """
    max_digits = len(str(max_bytes))
    for key, value in headers:
        if key.lower() != b"content-length":
            continue
        raw = value.decode("latin-1")
        if not raw or not raw.isascii() or not raw.isdigit():
            continue
        digits = raw.lstrip("0")
        if digits and (len(digits) > max_digits or int(digits) > max_bytes):
            return True
    return False


async def _send_payload_too_large(scope: Scope, receive: Receive, send: Send) -> None:
    response = JSONResponse(
        status_code=status.HTTP_413_CONTENT_TOO_LARGE,
        content={"detail": _EXCEEDED_DETAIL},
    )
    await response(scope, receive, send)


class MaxJsonBodySizeMiddleware:
    """Enforce a fixed 256 KiB ceiling on POST/PUT/PATCH /api/v1/* requests.

    - Only POST /api/v1/analyze/screenshot with a single `multipart/form-data` Content-Type
      bypasses this middleware so screenshot uploads retain their 5 MB streaming guard.
    - Duplicate/conflicting Content-Type headers never bypass the limit.
    - Leaves GET, HEAD, DELETE, OPTIONS, and non-/api/v1/* routes untouched.
    - Rejects oversized valid declared `Content-Length` without reading request body bytes.
    - Counts actual streamed ASGI bytes to catch missing, chunked, malformed, or misleading
      Content-Length headers, releasing buffered chunks immediately on overflow without
      invoking FastAPI or Pydantic.
    - Replays buffered bytes (<= 256 KiB) once to downstream app with zero double consumption.
    """

    def __init__(self, app: ASGIApp, *, max_bytes: int = MAX_JSON_BODY_BYTES) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        method = scope.get("method", "").upper()
        path = scope.get("path", "")
        if method not in _BODY_METHODS or not path.startswith(_API_PREFIX):
            await self.app(scope, receive, send)
            return

        headers = list(scope.get("headers", ()))
        if _is_exempt_screenshot_multipart(method, path, headers):
            await self.app(scope, receive, send)
            return

        if _declared_content_length_exceeds(headers, self.max_bytes):
            await _send_payload_too_large(scope, receive, send)
            return

        chunks: list[bytes] = []
        total = 0
        while True:
            message = await receive()
            msg_type = message.get("type")
            if msg_type == "http.disconnect":
                chunks.clear()
                return
            if msg_type != "http.request":
                break
            body = message.get("body", b"")
            total += len(body)
            if total > self.max_bytes:
                chunks.clear()
                await _send_payload_too_large(scope, receive, send)
                return
            chunks.append(body)
            if not message.get("more_body", False):
                break

        buffered = b"".join(chunks)
        chunks.clear()
        replayed = False

        async def replay_receive():
            nonlocal replayed
            if not replayed:
                replayed = True
                return {"type": "http.request", "body": buffered, "more_body": False}
            return await receive()

        await self.app(scope, replay_receive, send)
