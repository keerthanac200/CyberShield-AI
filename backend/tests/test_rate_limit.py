"""Automated tests for two-layer per-process API rate limiting in CyberShield AI."""

import io
import logging
import os
import threading
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient
from starlette.datastructures import Headers

from app.main import app
from app.services.report_service import InMemoryReportRepository, set_report_repository
from app.utils.rate_limit import (
    InMemoryRateLimiter,
    get_rate_limiter,
    load_rate_limit_config,
    reset_rate_limiter,
    resolve_verified_client_ip,
)


def _fake_request(peer_host: str, xff: str | None = None):
    headers = {"x-forwarded-for": xff} if xff is not None else {}
    return SimpleNamespace(client=SimpleNamespace(host=peer_host), headers=headers)


class TestRateLimitConfigAndProxyResolution(unittest.TestCase):
    def test_defaults_when_env_unset(self) -> None:
        with patch.dict(os.environ, {}, clear=True):
            cfg = load_rate_limit_config()
        self.assertTrue(cfg.enabled)
        self.assertEqual(cfg.window_seconds, 60)
        self.assertEqual(cfg.message_max, 20)
        self.assertEqual(cfg.screenshot_max, 10)
        self.assertEqual(cfg.url_max, 60)
        self.assertEqual(cfg.chat_max, 20)
        self.assertEqual(cfg.general_max, 120)
        self.assertEqual(cfg.global_message_max, 120)
        self.assertEqual(cfg.global_screenshot_max, 40)
        self.assertEqual(cfg.global_url_max, 300)
        self.assertEqual(cfg.global_chat_max, 120)
        self.assertEqual(cfg.global_general_max, 600)
        self.assertEqual(cfg.max_buckets, 5_000)
        self.assertEqual(cfg.trusted_proxies, ())
        self.assertEqual(cfg.trusted_proxy_hops, 0)

    def test_invalid_env_values_fall_back_safely(self) -> None:
        bad_env = {
            "RATE_LIMIT_ENABLED": "maybe",
            "RATE_LIMIT_WINDOW_SECONDS": "not-an-int",
            "RATE_LIMIT_MESSAGE_MAX": "0",
            "RATE_LIMIT_SCREENSHOT_MAX": "999999",
            "RATE_LIMIT_URL_MAX": "-5",
            "RATE_LIMIT_CHAT_MAX": "abc",
            "RATE_LIMIT_GENERAL_MAX": "0",
            "RATE_LIMIT_GLOBAL_MESSAGE_MAX": "-1",
            "RATE_LIMIT_GLOBAL_SCREENSHOT_MAX": "0",
            "RATE_LIMIT_GLOBAL_URL_MAX": "999999",
            "RATE_LIMIT_GLOBAL_CHAT_MAX": "bad",
            "RATE_LIMIT_GLOBAL_GENERAL_MAX": "0",
            "RATE_LIMIT_MAX_BUCKETS": "5",
            "RATE_LIMIT_TRUSTED_PROXIES": "not-a-cidr,10.0.0.0/8",
            "RATE_LIMIT_TRUSTED_PROXY_HOPS": "-2",
        }
        with patch.dict(os.environ, bad_env, clear=True):
            with self.assertLogs("app.utils.rate_limit", level=logging.WARNING):
                cfg = load_rate_limit_config()
        self.assertTrue(cfg.enabled)
        self.assertEqual(cfg.window_seconds, 60)
        self.assertEqual(cfg.message_max, 20)
        self.assertEqual(cfg.global_message_max, 120)
        self.assertEqual(cfg.global_screenshot_max, 40)
        self.assertEqual(cfg.global_url_max, 300)
        self.assertEqual(cfg.global_chat_max, 120)
        self.assertEqual(cfg.global_general_max, 600)
        self.assertEqual(cfg.max_buckets, 5_000)
        self.assertEqual(len(cfg.trusted_proxies), 1)
        self.assertEqual(cfg.trusted_proxy_hops, 0)

    def test_invalid_high_hop_count_falls_back_to_zero(self) -> None:
        with patch.dict(os.environ, {"RATE_LIMIT_TRUSTED_PROXY_HOPS": "99"}, clear=True):
            with self.assertLogs("app.utils.rate_limit", level=logging.WARNING):
                cfg = load_rate_limit_config()
        self.assertEqual(cfg.trusted_proxy_hops, 0)

    def test_unverified_proxy_returns_none_instead_of_shared_proxy_ip(self) -> None:
        req = _fake_request("10.200.0.1", xff="198.51.100.99")
        self.assertIsNone(resolve_verified_client_ip(req, (), trusted_proxy_hops=0))

    def test_verified_proxy_hops_extracts_right_to_left_ignoring_spoofed_prefix(self) -> None:
        # Attacker prepends spoofed 1.2.3.4; verified proxy appended 198.51.100.7 (1 hop).
        req = _fake_request("10.200.0.1", xff="1.2.3.4, 198.51.100.7")
        self.assertEqual(resolve_verified_client_ip(req, (), trusted_proxy_hops=1), "198.51.100.7")

        # Two trusted hops: client is second from the right.
        req2 = _fake_request("10.200.0.1", xff="1.2.3.4, 198.51.100.7, 172.16.0.2")
        self.assertEqual(resolve_verified_client_ip(req2, (), trusted_proxy_hops=2), "198.51.100.7")

    def test_proxy_hops_rejects_short_or_malformed_xff(self) -> None:
        self.assertIsNone(resolve_verified_client_ip(_fake_request("10.0.0.1", xff=None), (), trusted_proxy_hops=1))
        self.assertIsNone(resolve_verified_client_ip(_fake_request("10.0.0.1", xff="198.51.100.7"), (), trusted_proxy_hops=2))
        self.assertIsNone(resolve_verified_client_ip(_fake_request("10.0.0.1", xff="1.2.3.4, garbage"), (), trusted_proxy_hops=1))

    def test_cidr_trusted_proxies_preserved_and_rejects_untrusted_peer(self) -> None:
        with patch.dict(os.environ, {"RATE_LIMIT_TRUSTED_PROXIES": "10.0.0.0/8,172.16.0.0/12"}, clear=True):
            cfg = load_rate_limit_config()
        # Untrusted peer cannot spoof XFF.
        self.assertIsNone(resolve_verified_client_ip(_fake_request("203.0.113.10", xff="198.51.100.99"), cfg.trusted_proxies))
        # Trusted peer walks right-to-left past trusted proxies, ignoring spoofed 1.2.3.4.
        self.assertEqual(
            resolve_verified_client_ip(_fake_request("10.0.0.5", xff="1.2.3.4, 198.51.100.7, 172.16.0.2"), cfg.trusted_proxies),
            "198.51.100.7",
        )
        # Malformed hop returns None safely.
        self.assertIsNone(resolve_verified_client_ip(_fake_request("10.0.0.5", xff="not-an-ip"), cfg.trusted_proxies))

    def test_multiple_xff_header_lines_joined_safely(self) -> None:
        raw_headers = [
            (b"x-forwarded-for", b"1.2.3.4"),
            (b"x-forwarded-for", b"198.51.100.42"),
        ]
        req = SimpleNamespace(client=SimpleNamespace(host="10.0.0.5"), headers=Headers(raw=raw_headers))
        # Spoofed first header must NOT win; rightmost appended header is extracted.
        self.assertEqual(resolve_verified_client_ip(req, (), trusted_proxy_hops=1), "198.51.100.42")
        # With CIDR mode matching peer, walks right-to-left across joined header lines.
        with patch.dict(os.environ, {"RATE_LIMIT_TRUSTED_PROXIES": "10.0.0.0/8"}, clear=True):
            cfg = load_rate_limit_config()
        self.assertEqual(resolve_verified_client_ip(req, cfg.trusted_proxies, trusted_proxy_hops=0), "198.51.100.42")

    def test_spoofed_first_xff_header_followed_by_proxy_header_cannot_bypass(self) -> None:
        env = {
            "AI_PROVIDER": "rule_based",
            "RATE_LIMIT_ENABLED": "true",
            "RATE_LIMIT_MESSAGE_MAX": "1",
            "RATE_LIMIT_GLOBAL_MESSAGE_MAX": "10",
            "RATE_LIMIT_TRUSTED_PROXY_HOPS": "1",
        }
        client = TestClient(app)
        reset_rate_limiter()
        with patch.dict(os.environ, env, clear=False):
            r1 = client.post(
                "/api/v1/analyze/message",
                json={"message": "first"},
                headers=[("X-Forwarded-For", "1.1.1.1"), ("X-Forwarded-For", "198.51.100.77")],
            )
            r2 = client.post(
                "/api/v1/analyze/message",
                json={"message": "second"},
                headers=[("X-Forwarded-For", "2.2.2.2"), ("X-Forwarded-For", "198.51.100.77")],
            )
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r2.status_code, 429)
        reset_rate_limiter()

    def test_trusted_proxy_hops_with_missing_request_client(self) -> None:
        req = SimpleNamespace(
            client=None,
            headers=Headers(raw=[(b"x-forwarded-for", b"1.2.3.4, 198.51.100.88")]),
        )
        self.assertEqual(resolve_verified_client_ip(req, (), trusted_proxy_hops=1), "198.51.100.88")
        # Still returns None when proxy trust is disabled.
        self.assertIsNone(resolve_verified_client_ip(req, (), trusted_proxy_hops=0))

    def test_cidr_takes_precedence_when_both_proxy_settings_present(self) -> None:
        # With peer matching trusted CIDR, CIDR walks past 172.16.0.2 even though hops=1.
        req = SimpleNamespace(
            client=SimpleNamespace(host="10.0.0.5"),
            headers=Headers(raw=[(b"x-forwarded-for", b"1.2.3.4, 198.51.100.9, 172.16.0.2")]),
        )
        with patch.dict(os.environ, {"RATE_LIMIT_TRUSTED_PROXIES": "10.0.0.0/8,172.16.0.0/12"}, clear=True):
            cfg = load_rate_limit_config()
        self.assertEqual(
            resolve_verified_client_ip(req, cfg.trusted_proxies, trusted_proxy_hops=1),
            "198.51.100.9",
        )


class TestInMemoryRateLimiterUnit(unittest.TestCase):
    def test_sliding_window_expiry_and_retry_after(self) -> None:
        limiter = InMemoryRateLimiter()
        d1 = limiter.check(bucket="chat", client_ip="203.0.113.1", limit=2, window_seconds=60, max_buckets=100, now=100.0)
        d2 = limiter.check(bucket="chat", client_ip="203.0.113.1", limit=2, window_seconds=60, max_buckets=100, now=110.0)
        d3 = limiter.check(bucket="chat", client_ip="203.0.113.1", limit=2, window_seconds=60, max_buckets=100, now=120.0)
        self.assertTrue(d1.allowed)
        self.assertTrue(d2.allowed)
        self.assertFalse(d3.allowed)
        self.assertEqual(d3.retry_after_seconds, 40)
        self.assertTrue(limiter.check(bucket="chat", client_ip="203.0.113.1", limit=2, window_seconds=60, max_buckets=100, now=160.1).allowed)

    def test_two_layer_global_cap_protects_against_ip_churn_and_eviction(self) -> None:
        limiter = InMemoryRateLimiter()
        # 5 distinct verified IPs exhaust global limit of 5 even though each client limit is 2.
        for i in range(5):
            d = limiter.check_two_layer(
                bucket="analyze_message",
                client_ip=f"198.51.100.{i}",
                client_limit=2,
                global_limit=5,
                window_seconds=60,
                max_buckets=100,
                now=10.0,
            )
            self.assertTrue(d.allowed)
        blocked = limiter.check_two_layer(
            bucket="analyze_message",
            client_ip="198.51.100.99",
            client_limit=2,
            global_limit=5,
            window_seconds=60,
            max_buckets=100,
            now=11.0,
        )
        self.assertFalse(blocked.allowed)
        self.assertEqual(blocked.scope, "global")
        self.assertEqual(blocked.retry_after_seconds, 59)

    def test_bounded_memory_eviction_never_evicts_global_cap(self) -> None:
        limiter = InMemoryRateLimiter()
        for i in range(150):
            limiter.check_two_layer(
                bucket="analyze_url",
                client_ip=f"192.0.2.{i}",
                client_limit=5,
                global_limit=150,
                window_seconds=60,
                max_buckets=100,
                now=float(i) / 10.0,
            )
        self.assertLessEqual(limiter.bucket_count(), 100)
        # Global cap of 150 still blocks the 151st request even after client eviction occurred.
        blocked = limiter.check_two_layer(
            bucket="analyze_url",
            client_ip="203.0.113.50",
            client_limit=5,
            global_limit=150,
            window_seconds=60,
            max_buckets=100,
            now=20.0,
        )
        self.assertFalse(blocked.allowed)
        self.assertEqual(blocked.scope, "global")

    def test_layer1_rejection_does_not_consume_global_quota(self) -> None:
        limiter = InMemoryRateLimiter()
        # Client A hits per-client limit of 1; global limit is 2.
        a1 = limiter.check_two_layer(
            bucket="analyze_message",
            client_ip="198.51.100.1",
            client_limit=1,
            global_limit=2,
            window_seconds=60,
            max_buckets=100,
            now=10.0,
        )
        a2 = limiter.check_two_layer(
            bucket="analyze_message",
            client_ip="198.51.100.1",
            client_limit=1,
            global_limit=2,
            window_seconds=60,
            max_buckets=100,
            now=11.0,
        )
        # Client B must still get 1 request allowed (global quota was not consumed by a2).
        b1 = limiter.check_two_layer(
            bucket="analyze_message",
            client_ip="198.51.100.2",
            client_limit=1,
            global_limit=2,
            window_seconds=60,
            max_buckets=100,
            now=12.0,
        )
        c1 = limiter.check_two_layer(
            bucket="analyze_message",
            client_ip="198.51.100.3",
            client_limit=1,
            global_limit=2,
            window_seconds=60,
            max_buckets=100,
            now=13.0,
        )
        self.assertTrue(a1.allowed)
        self.assertFalse(a2.allowed)
        self.assertEqual(a2.scope, "client")
        self.assertTrue(b1.allowed)
        self.assertFalse(c1.allowed)
        self.assertEqual(c1.scope, "global")

    def test_concurrent_check_two_layer_enforces_exact_quota(self) -> None:
        limiter = InMemoryRateLimiter()
        total_threads = 30
        global_cap = 10
        barrier = threading.Barrier(total_threads)
        results: list[bool] = []
        results_lock = threading.Lock()

        def worker(idx: int) -> None:
            barrier.wait()
            decision = limiter.check_two_layer(
                bucket="chat",
                client_ip=f"198.51.100.{idx}",
                client_limit=5,
                global_limit=global_cap,
                window_seconds=60,
                max_buckets=1000,
                now=50.0,
            )
            with results_lock:
                results.append(decision.allowed)

        threads = [threading.Thread(target=worker, args=(i,)) for i in range(total_threads)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

        self.assertEqual(len(results), total_threads)
        self.assertEqual(sum(1 for allowed in results if allowed), global_cap)
        self.assertEqual(sum(1 for allowed in results if not allowed), total_threads - global_cap)


class TestRateLimitMiddlewareIntegration(unittest.TestCase):
    def setUp(self) -> None:
        reset_rate_limiter()
        self.client = TestClient(app)

    def tearDown(self) -> None:
        reset_rate_limiter()
        set_report_repository(None)

    def test_unverified_proxy_uses_global_cap_not_restrictive_shared_client_limit(self) -> None:
        # Per-client max=1, global max=3, NO trusted proxy config (simulates Render defaults).
        # Requests sharing the proxy socket IP must NOT be locked out after 1 request!
        env = {
            "AI_PROVIDER": "rule_based",
            "RATE_LIMIT_ENABLED": "true",
            "RATE_LIMIT_WINDOW_SECONDS": "60",
            "RATE_LIMIT_MESSAGE_MAX": "1",
            "RATE_LIMIT_GLOBAL_MESSAGE_MAX": "3",
            "RATE_LIMIT_TRUSTED_PROXIES": "",
            "RATE_LIMIT_TRUSTED_PROXY_HOPS": "0",
        }
        allowed_origin = "http://localhost:3000"
        with patch.dict(os.environ, env, clear=False):
            r1 = self.client.post("/api/v1/analyze/message", json={"message": "one"}, headers={"X-Forwarded-For": "198.51.100.1"})
            r2 = self.client.post("/api/v1/analyze/message", json={"message": "two"}, headers={"X-Forwarded-For": "198.51.100.2"})
            r3 = self.client.post("/api/v1/analyze/message", json={"message": "three"}, headers={"X-Forwarded-For": "198.51.100.3"})
            with self.assertLogs("app.utils.rate_limit", level=logging.WARNING) as cm:
                r4 = self.client.post(
                    "/api/v1/analyze/message",
                    json={"message": "TOP_SECRET_OTP_998877 raw text"},
                    headers={"Origin": allowed_origin, "X-Client-Id": "11111111-1111-4111-8111-111111111111"},
                )
            # Independent URL bucket and /health remain unaffected.
            r_url = self.client.post("/api/v1/analyze/url", json={"url": "https://example.com/"})
            r_health = self.client.get("/health")

        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(r3.status_code, 200)
        self.assertEqual(r4.status_code, 429)
        self.assertEqual(r4.json(), {"detail": "Too many requests. Please wait before trying again."})
        self.assertGreaterEqual(int(r4.headers["Retry-After"]), 1)
        self.assertEqual(r4.headers.get("x-content-type-options"), "nosniff")
        self.assertEqual(r4.headers.get("x-frame-options"), "DENY")
        self.assertEqual(r4.headers.get("referrer-policy"), "no-referrer")
        self.assertEqual(r4.headers.get("cache-control"), "no-store")
        self.assertEqual(r4.headers.get("access-control-allow-origin"), allowed_origin)

        joined_logs = "\n".join(cm.output)
        self.assertIn("rate_limit_exceeded bucket=analyze_message scope=global", joined_logs)
        for forbidden in ("TOP_SECRET_OTP_998877", "raw text", "11111111-1111-4111-8111-111111111111", "testclient"):
            self.assertNotIn(forbidden, joined_logs)
        self.assertEqual(r_url.status_code, 200)
        self.assertEqual(r_health.status_code, 200)

    def test_verified_proxy_hop_enforces_per_client_and_blocks_spoofed_xff(self) -> None:
        env = {
            "AI_PROVIDER": "rule_based",
            "RATE_LIMIT_ENABLED": "true",
            "RATE_LIMIT_MESSAGE_MAX": "1",
            "RATE_LIMIT_GLOBAL_MESSAGE_MAX": "10",
            "RATE_LIMIT_TRUSTED_PROXY_HOPS": "1",
        }
        with patch.dict(os.environ, env, clear=False):
            # Same real rightmost IP with different spoofed left prefix -> blocked!
            a1 = self.client.post("/api/v1/analyze/message", json={"message": "a"}, headers={"X-Forwarded-For": "1.1.1.1, 198.51.100.10"})
            a2 = self.client.post("/api/v1/analyze/message", json={"message": "b"}, headers={"X-Forwarded-For": "2.2.2.2, 198.51.100.10"})
            # Different real rightmost IP -> still allowed (no shared-bucket collision)!
            b1 = self.client.post("/api/v1/analyze/message", json={"message": "c"}, headers={"X-Forwarded-For": "198.51.100.20"})
        self.assertEqual(a1.status_code, 200)
        self.assertEqual(a2.status_code, 429)
        self.assertEqual(b1.status_code, 200)

    def test_uuid_rotation_cannot_bypass_global_limit(self) -> None:
        env = {
            "AI_PROVIDER": "rule_based",
            "RATE_LIMIT_ENABLED": "true",
            "RATE_LIMIT_GLOBAL_CHAT_MAX": "2",
        }
        with patch.dict(os.environ, env, clear=False):
            c1 = self.client.post("/api/v1/chat", json={"message": "q1"}, headers={"X-Client-Id": "11111111-1111-4111-8111-111111111111"})
            c2 = self.client.post("/api/v1/chat", json={"message": "q2"}, headers={"X-Client-Id": "22222222-2222-4222-8222-222222222222"})
            c3 = self.client.post("/api/v1/chat", json={"message": "q3"}, headers={"X-Client-Id": "33333333-3333-4333-8333-333333333333"})
        self.assertEqual(c1.status_code, 200)
        self.assertEqual(c2.status_code, 200)
        self.assertEqual(c3.status_code, 429)
        self.assertIn("Retry-After", c3.headers)

    def test_independent_endpoint_buckets_for_screenshot_and_url(self) -> None:
        env = {
            "AI_PROVIDER": "rule_based",
            "RATE_LIMIT_ENABLED": "true",
            "RATE_LIMIT_GLOBAL_URL_MAX": "1",
            "RATE_LIMIT_GLOBAL_SCREENSHOT_MAX": "1",
            "RATE_LIMIT_GLOBAL_CHAT_MAX": "5",
        }
        with patch.dict(os.environ, env, clear=False):
            self.assertEqual(self.client.post("/api/v1/analyze/url", json={"url": "https://example.com/"}).status_code, 200)
            self.assertEqual(self.client.post("/api/v1/analyze/url", json={"url": "https://example.org/"}).status_code, 429)

            s1 = self.client.post("/api/v1/analyze/screenshot", files={"file": ("shot.png", io.BytesIO(b"bad"), "image/png")})
            s2 = self.client.post("/api/v1/analyze/screenshot", files={"file": ("shot.png", io.BytesIO(b"bad"), "image/png")})
            self.assertIn(s1.status_code, {400, 415, 422})
            self.assertEqual(s2.status_code, 429)

            # Chat bucket still open.
            self.assertEqual(self.client.post("/api/v1/chat", json={"message": "What is phishing?"}).status_code, 200)

    def test_normal_report_saving_unaffected_and_429_does_not_save(self) -> None:
        from app.services.auth_service import set_session_repository
        from tests.auth_test_helpers import mint_bearer_headers, setup_test_auth_env

        repo = InMemoryReportRepository()
        set_report_repository(repo)
        sess_repo = setup_test_auth_env()
        client_id = "22222222-2222-4222-8222-222222222222"
        auth_headers = mint_bearer_headers(sess_repo, client_id)
        env = {
            "AI_PROVIDER": "rule_based",
            "RATE_LIMIT_ENABLED": "true",
            "RATE_LIMIT_GLOBAL_MESSAGE_MAX": "1",
        }
        try:
            with patch.dict(os.environ, env, clear=False):
                r1 = self.client.post(
                    "/api/v1/analyze/message",
                    json={"message": "Share your OTP 123456 now"},
                    headers=auth_headers,
                )
                r2 = self.client.post(
                    "/api/v1/analyze/message",
                    json={"message": "Second message blocked"},
                    headers=auth_headers,
                )
        finally:
            set_session_repository(None)
        self.assertEqual(r1.status_code, 200)
        self.assertIsNotNone(r1.json().get("report_id"))
        self.assertEqual(r2.status_code, 429)

        items, total = repo.list_reports(client_scope=client_id, analysis_type=None, risk_level=None, page=1, page_size=20)
        self.assertEqual(total, 1)
        self.assertNotIn("123456", items[0].target_summary)

    def test_disabled_flag_allows_requests(self) -> None:
        env = {"AI_PROVIDER": "rule_based", "RATE_LIMIT_ENABLED": "false", "RATE_LIMIT_GLOBAL_MESSAGE_MAX": "1"}
        with patch.dict(os.environ, env, clear=False):
            self.assertEqual(self.client.post("/api/v1/analyze/message", json={"message": "a"}).status_code, 200)
            self.assertEqual(self.client.post("/api/v1/analyze/message", json={"message": "b"}).status_code, 200)
        self.assertEqual(get_rate_limiter().bucket_count(), 0)


if __name__ == "__main__":
    unittest.main()
