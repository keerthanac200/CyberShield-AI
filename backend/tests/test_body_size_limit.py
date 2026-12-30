"""Tests for MaxJsonBodySizeMiddleware (SEC-11C)."""

import asyncio
import json
import os
import unittest
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.main import app
from app.utils.body_size import (
    MAX_JSON_BODY_BYTES,
    MaxJsonBodySizeMiddleware,
    _declared_content_length_exceeds,
)
from app.utils.rate_limit import reset_rate_limiter

VALID_PNG_HEADER = (
    b"\x89PNG\r\n\x1a\n"
    b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00"
    b"\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0\x00\x00\x03\x01\x01\x00"
    b"\x18\xdd\x8d\xb0\x00\x00\x00\x00IEND\xaeB`\x82"
)


def _run_asgi(
    mw: MaxJsonBodySizeMiddleware,
    *,
    method: str,
    path: str,
    headers: list[tuple[bytes, bytes]],
    events: list[dict],
) -> tuple[int | None, bytes, int]:
    """Drive middleware directly with explicit ASGI receive events."""
    idx = 0
    sent_status: int | None = None
    sent_body = bytearray()

    async def receive():
        nonlocal idx
        if idx >= len(events):
            return {"type": "http.request", "body": b"", "more_body": False}
        event = events[idx]
        idx += 1
        return event

    async def send(message):
        nonlocal sent_status
        if message["type"] == "http.response.start":
            sent_status = message["status"]
        elif message["type"] == "http.response.body":
            sent_body.extend(message.get("body", b""))

    scope = {"type": "http", "method": method, "path": path, "headers": headers}
    asyncio.run(mw(scope, receive, send))
    return sent_status, bytes(sent_body), idx


def _body_events(chunks: list[bytes]) -> list[dict]:
    return [
        {"type": "http.request", "body": data, "more_body": i + 1 < len(chunks)}
        for i, data in enumerate(chunks)
    ]


class TestMaxJsonBodySizeMiddlewareUnit(unittest.TestCase):
    """Direct ASGI tests verifying streaming byte bounds, exemptions, and Content-Length rules."""

    def _make_mw(self, downstream_calls: list[bytes]) -> MaxJsonBodySizeMiddleware:
        async def inner(scope, receive, send):
            msg = await receive()
            downstream_calls.append(msg.get("body", b""))
            await send({"type": "http.response.start", "status": 200, "headers": []})
            await send({"type": "http.response.body", "body": b"ok"})

        return MaxJsonBodySizeMiddleware(inner)

    def test_declared_oversized_content_length_rejects_without_reading_body(self) -> None:
        calls: list[bytes] = []
        mw = self._make_mw(calls)
        status_code, body, consumed = _run_asgi(
            mw,
            method="POST",
            path="/api/v1/analyze/message",
            headers=[
                (b"content-type", b"application/json"),
                (b"content-length", str(MAX_JSON_BODY_BYTES + 1).encode("ascii")),
            ],
            events=_body_events([b'{"message":"hi"}']),
        )
        self.assertEqual(status_code, 413)
        self.assertEqual(consumed, 0)
        self.assertEqual(calls, [])
        self.assertIn("detail", json.loads(body.decode("utf-8")))

    def test_missing_content_length_with_oversized_stream_stops_early(self) -> None:
        calls: list[bytes] = []
        mw = self._make_mw(calls)
        chunk = b"a" * (96 * 1024)
        status_code, _body, consumed = _run_asgi(
            mw,
            method="POST",
            path="/api/v1/analyze/message",
            headers=[(b"content-type", b"application/json")],
            events=_body_events([chunk, chunk, chunk, chunk]),  # crosses 256 KiB on chunk 3 (288 KiB)
        )
        self.assertEqual(status_code, 413)
        self.assertEqual(consumed, 3)  # Never read chunk 4
        self.assertEqual(calls, [])

    def test_misleadingly_small_content_length_with_oversized_stream_rejected(self) -> None:
        calls: list[bytes] = []
        mw = self._make_mw(calls)
        status_code, _body, consumed = _run_asgi(
            mw,
            method="POST",
            path="/api/v1/analyze/message",
            headers=[
                (b"content-type", b"application/json"),
                (b"content-length", b"10"),
            ],
            events=_body_events([b"x" * (140 * 1024), b"y" * (140 * 1024), b"z" * (140 * 1024)]),
        )
        self.assertEqual(status_code, 413)
        self.assertEqual(consumed, 2)  # Stopped at 280 KiB before reading chunk 3
        self.assertEqual(calls, [])

    def test_content_length_parser_accepts_only_ascii_digits(self) -> None:
        for ignored in (b"", b"-1", b"+300000", b" 300000 ", b"262_145", b"10, 300000", b"abc"):
            with self.subTest(raw=ignored):
                self.assertFalse(
                    _declared_content_length_exceeds([(b"content-length", ignored)], MAX_JSON_BODY_BYTES)
                )

        for rejected in (
            str(MAX_JSON_BODY_BYTES + 1).encode("ascii"),
            b"9" * 10_000,
        ):
            with self.subTest(raw=rejected[:20]):
                self.assertTrue(
                    _declared_content_length_exceeds([(b"content-length", rejected)], MAX_JSON_BODY_BYTES)
                )

        # Duplicate Content-Length: second oversized declaration still triggers fast-reject.
        self.assertTrue(
            _declared_content_length_exceeds(
                [(b"content-length", b"10"), (b"content-length", b"300000")],
                MAX_JSON_BODY_BYTES,
            )
        )
        # Leading zeros within limit are valid and accepted.
        self.assertFalse(
            _declared_content_length_exceeds([(b"content-length", b"0000010")], MAX_JSON_BODY_BYTES)
        )

    def test_malformed_and_negative_content_length_still_bounded_by_stream(self) -> None:
        for bad_len in (b"-1", b"+10", b"262_145", b"abc"):
            with self.subTest(content_length=bad_len):
                calls: list[bytes] = []
                mw = self._make_mw(calls)
                status_code, _body, _consumed = _run_asgi(
                    mw,
                    method="POST",
                    path="/api/v1/analyze/message",
                    headers=[
                        (b"content-type", b"application/json"),
                        (b"content-length", bad_len),
                    ],
                    events=_body_events([b"a" * (MAX_JSON_BODY_BYTES + 1)]),
                )
                self.assertEqual(status_code, 413)
                self.assertEqual(calls, [])

    def test_duplicate_conflicting_content_type_cannot_bypass_limit(self) -> None:
        for path in ("/api/v1/analyze/screenshot", "/api/v1/analyze/message"):
            with self.subTest(path=path):
                calls: list[bytes] = []
                mw = self._make_mw(calls)
                status_code, _body, _consumed = _run_asgi(
                    mw,
                    method="POST",
                    path=path,
                    headers=[
                        (b"content-type", b"multipart/form-data; boundary=abc"),
                        (b"content-type", b"application/json"),
                    ],
                    events=_body_events([b"a" * (MAX_JSON_BODY_BYTES + 1)]),
                )
                self.assertEqual(status_code, 413)
                self.assertEqual(calls, [])

    def test_missing_content_type_non_multipart_body_also_bounded(self) -> None:
        calls: list[bytes] = []
        mw = self._make_mw(calls)
        status_code, _body, _consumed = _run_asgi(
            mw,
            method="POST",
            path="/api/v1/analyze/message",
            headers=[],
            events=_body_events([b"{" + b"a" * (MAX_JSON_BODY_BYTES + 10) + b"}"]),
        )
        self.assertEqual(status_code, 413)
        self.assertEqual(calls, [])

    def test_plus_json_content_type_also_bounded(self) -> None:
        calls: list[bytes] = []
        mw = self._make_mw(calls)
        status_code, _body, _consumed = _run_asgi(
            mw,
            method="PATCH",
            path="/api/v1/analyze/message",
            headers=[(b"content-type", b"application/merge-patch+json; charset=utf-8")],
            events=_body_events([b"a" * (MAX_JSON_BODY_BYTES + 1)]),
        )
        self.assertEqual(status_code, 413)
        self.assertEqual(calls, [])

    def test_http_disconnect_mid_stream_does_not_call_downstream(self) -> None:
        calls: list[bytes] = []
        mw = self._make_mw(calls)
        status_code, body, consumed = _run_asgi(
            mw,
            method="POST",
            path="/api/v1/analyze/message",
            headers=[(b"content-type", b"application/json")],
            events=[
                {"type": "http.request", "body": b'{"message":"par', "more_body": True},
                {"type": "http.disconnect"},
            ],
        )
        self.assertIsNone(status_code)
        self.assertEqual(body, b"")
        self.assertEqual(consumed, 2)
        self.assertEqual(calls, [])

    def test_non_api_post_and_head_bypass_buffering(self) -> None:
        for method, path in (("POST", "/health"), ("HEAD", "/api/v1/emergency/phishing")):
            with self.subTest(method=method, path=path):
                calls: list[bytes] = []
                mw = self._make_mw(calls)
                status_code, body, consumed = _run_asgi(
                    mw,
                    method=method,
                    path=path,
                    headers=[
                        (b"content-type", b"application/json"),
                        (b"content-length", str(MAX_JSON_BODY_BYTES + 100).encode("ascii")),
                    ],
                    events=_body_events([b"payload"]),
                )
                self.assertEqual(status_code, 200)
                self.assertEqual(body, b"ok")
                self.assertEqual(consumed, 1)
                self.assertEqual(calls, [b"payload"])

    def test_exact_limit_body_passes_and_is_replayed_once(self) -> None:
        calls: list[bytes] = []
        mw = self._make_mw(calls)
        payload = b"{" + b"a" * (MAX_JSON_BODY_BYTES - 2) + b"}"
        self.assertEqual(len(payload), MAX_JSON_BODY_BYTES)
        status_code, body, _consumed = _run_asgi(
            mw,
            method="POST",
            path="/api/v1/analyze/message",
            headers=[
                (b"content-type", b"application/json"),
                (b"content-length", str(len(payload)).encode("ascii")),
            ],
            events=_body_events([payload[:65536], payload[65536:]]),
        )
        self.assertEqual(status_code, 200)
        self.assertEqual(body, b"ok")
        self.assertEqual(calls, [payload])


class TestMaxJsonBodySizeIntegration(unittest.TestCase):
    """End-to-end integration tests with full FastAPI middleware stack."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def setUp(self) -> None:
        reset_rate_limiter()

    def test_middleware_order_places_cors_and_security_outside_body_limit(self) -> None:
        classes = [m.cls.__name__ for m in app.user_middleware]
        self.assertEqual(classes[0], "CORSMiddleware")
        self.assertEqual(classes[1], "BaseHTTPMiddleware")
        self.assertEqual(classes[2], "MaxJsonBodySizeMiddleware")

    def test_normal_json_request_below_limit(self) -> None:
        with patch.dict(os.environ, {"AI_PROVIDER": "rule_based"}):
            resp = self.client.post(
                "/api/v1/analyze/message",
                json={"message": "Urgent: verify your KYC immediately."},
            )
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.json()["success"])

    def test_exact_256kb_json_accepted_by_size_guard(self) -> None:
        prefix = b'{"message":"Hello","pad":"'
        suffix = b'"}'
        pad_len = MAX_JSON_BODY_BYTES - len(prefix) - len(suffix)
        raw = prefix + (b"x" * pad_len) + suffix
        self.assertEqual(len(raw), MAX_JSON_BODY_BYTES)
        with patch.dict(os.environ, {"AI_PROVIDER": "rule_based"}):
            resp = self.client.post(
                "/api/v1/analyze/message",
                content=raw,
                headers={"Content-Type": "application/json"},
            )
        self.assertEqual(resp.status_code, 200)

    def test_256kb_plus_one_byte_rejected_with_413_and_headers(self) -> None:
        prefix = b'{"message":"Hello","pad":"'
        suffix = b'"}'
        pad_len = MAX_JSON_BODY_BYTES + 1 - len(prefix) - len(suffix)
        raw = prefix + (b"x" * pad_len) + suffix
        self.assertEqual(len(raw), MAX_JSON_BODY_BYTES + 1)
        resp = self.client.post(
            "/api/v1/analyze/message",
            content=raw,
            headers={
                "Content-Type": "application/json",
                "Origin": "http://localhost:3000",
            },
        )
        self.assertEqual(resp.status_code, 413)
        self.assertEqual(resp.headers.get("x-content-type-options"), "nosniff")
        self.assertEqual(resp.headers.get("x-frame-options"), "DENY")
        self.assertEqual(resp.headers.get("referrer-policy"), "no-referrer")
        self.assertEqual(resp.headers.get("cache-control"), "no-store")
        self.assertEqual(resp.headers.get("access-control-allow-origin"), "http://localhost:3000")

    def test_oversized_multipart_to_message_endpoint_returns_413(self) -> None:
        resp = self.client.post(
            "/api/v1/analyze/message",
            files={"x": ("blob.txt", b"A" * (MAX_JSON_BODY_BYTES + 1024), "text/plain")},
        )
        self.assertEqual(resp.status_code, 413)
        self.assertEqual(resp.headers.get("cache-control"), "no-store")

    def test_oversized_url_request_returns_413_with_cors_and_security_headers(self) -> None:
        raw = json.dumps({"url": "https://example.org", "pad": "x" * (MAX_JSON_BODY_BYTES + 500)}).encode("utf-8")
        resp = self.client.post(
            "/api/v1/analyze/url",
            content=raw,
            headers={
                "Content-Type": "application/json",
                "Origin": "http://localhost:3000",
            },
        )
        self.assertEqual(resp.status_code, 413)
        self.assertEqual(resp.headers.get("access-control-allow-origin"), "http://localhost:3000")
        self.assertEqual(resp.headers.get("cache-control"), "no-store")
        self.assertEqual(resp.headers.get("x-content-type-options"), "nosniff")
        self.assertEqual(resp.headers.get("x-frame-options"), "DENY")
        self.assertEqual(resp.headers.get("referrer-policy"), "no-referrer")

    def test_multilingual_utf8_and_escaped_max_emoji_chat_history_allowed(self) -> None:
        hi_text = "अ" * 1500
        hi_history = [{"role": "user" if i % 2 == 0 else "assistant", "content": hi_text} for i in range(10)]
        emoji_text = "\U0001f600" * 1500
        emoji_history = [{"role": "user" if i % 2 == 0 else "assistant", "content": emoji_text} for i in range(10)]
        escaped_emoji = json.dumps(
            {"message": emoji_text, "history": emoji_history, "language_hint": "en"},
            ensure_ascii=True,
        ).encode("ascii")
        self.assertGreater(len(escaped_emoji), 128 * 1024)
        self.assertLess(len(escaped_emoji), MAX_JSON_BODY_BYTES)

        with patch.dict(os.environ, {"AI_PROVIDER": "rule_based"}):
            hi_resp = self.client.post(
                "/api/v1/chat",
                json={"message": hi_text, "history": hi_history, "language_hint": "hi"},
            )
            emoji_resp = self.client.post(
                "/api/v1/chat",
                content=escaped_emoji,
                headers={"Content-Type": "application/json"},
            )
        self.assertEqual(hi_resp.status_code, 200)
        self.assertEqual(emoji_resp.status_code, 200)

    def test_multipart_screenshot_larger_than_256kb_not_blocked_by_json_limit(self) -> None:
        large_valid_png = VALID_PNG_HEADER + (b"\x00" * (300 * 1024))
        with patch(
            "app.api.routes.screenshot.extract_text_from_image",
            new=AsyncMock(return_value=""),
        ):
            resp = self.client.post(
                "/api/v1/analyze/screenshot",
                files={"file": ("large_valid.png", large_valid_png, "image/png")},
            )
        self.assertEqual(resp.status_code, 200)

    def test_rate_limit_429_runs_before_body_size_413(self) -> None:
        oversized = b'{"message":"x","pad":"' + (b"a" * MAX_JSON_BODY_BYTES) + b'"}'
        with patch.dict(os.environ, {"RATE_LIMIT_GLOBAL_MESSAGE_MAX": "1", "AI_PROVIDER": "rule_based"}):
            first = self.client.post("/api/v1/analyze/message", json={"message": "hello"})
            second = self.client.post(
                "/api/v1/analyze/message",
                content=oversized,
                headers={
                    "Content-Type": "application/json",
                    "Origin": "http://localhost:3000",
                },
            )
        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 429)
        self.assertIn("retry-after", {k.lower() for k in second.headers.keys()})
        self.assertEqual(second.headers.get("access-control-allow-origin"), "http://localhost:3000")

    def test_malformed_json_below_limit_preserves_422(self) -> None:
        resp = self.client.post(
            "/api/v1/analyze/message",
            content=b"{not-valid-json",
            headers={"Content-Type": "application/json"},
        )
        self.assertEqual(resp.status_code, 422)

    def test_get_delete_and_options_unaffected(self) -> None:
        self.assertEqual(self.client.get("/api/v1/emergency/phishing").status_code, 200)
        self.assertEqual(self.client.delete("/api/v1/reports").status_code, 422)
        preflight = self.client.options(
            "/api/v1/analyze/message",
            headers={
                "Origin": "http://localhost:3000",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "Content-Type,X-Client-Id",
            },
        )
        self.assertEqual(preflight.status_code, 200)
        self.assertEqual(preflight.headers.get("access-control-allow-origin"), "http://localhost:3000")


if __name__ == "__main__":
    unittest.main()
