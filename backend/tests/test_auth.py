"""Comprehensive tests for zero-PII signed installation authentication & authorization."""

import os
import time
import unittest
import uuid
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app
from app.services import auth_service, report_service
from app.services.auth_service import (
    AuthConfig,
    InMemorySessionRepository,
    InvalidTokenError,
    create_access_token,
    hash_refresh_token,
    load_auth_config,
    set_session_repository,
    verify_access_token,
)
from app.services.report_service import InMemoryReportRepository, set_report_repository
from app.utils.rate_limit import reset_rate_limiter

_TEST_SECRET = "test-only-signing-secret-must-be-at-least-32-chars-long"
_AUTH_ENV = {
    "AUTH_TOKEN_SECRET": _TEST_SECRET,
    "AI_PROVIDER": "rule_based",
}


class TestTokenUnitVerification(unittest.TestCase):
    """Low-level token signing, expiry, issuer/audience, and fail-closed config tests."""

    def test_missing_or_short_secret_fails_closed(self) -> None:
        with patch.dict(os.environ, {"AUTH_TOKEN_SECRET": ""}, clear=False):
            with self.assertRaises(auth_service.AuthConfigurationError):
                load_auth_config()
        with patch.dict(os.environ, {"AUTH_TOKEN_SECRET": "too-short"}, clear=False):
            with self.assertRaises(auth_service.AuthConfigurationError):
                load_auth_config()

    def test_valid_token_verifies_and_tampered_or_expired_rejected(self) -> None:
        cfg = AuthConfig(secret=_TEST_SECRET.encode("utf-8"), access_ttl_seconds=900)
        sub = str(uuid.uuid4())
        sid = str(uuid.uuid4())
        now = int(time.time())
        token, ttl = create_access_token(client_scope=sub, session_id=sid, config=cfg, now=now)
        self.assertEqual(ttl, 900)

        claims = verify_access_token(token, cfg, now=now)
        self.assertEqual(claims.client_scope, sub)
        self.assertEqual(claims.session_id, sid)

        # Forged signature
        parts = token.split(".")
        bad_sig = parts[2][:-1] + ("A" if parts[2][-1] != "A" else "B")
        with self.assertRaises(InvalidTokenError):
            verify_access_token(f"{parts[0]}.{parts[1]}.{bad_sig}", cfg, now=now)

        # Expired token
        with self.assertRaises(InvalidTokenError):
            verify_access_token(token, cfg, now=now + 901)

        # Wrong issuer / audience
        wrong_iss = AuthConfig(secret=cfg.secret, issuer="other-issuer", audience=cfg.audience)
        with self.assertRaises(InvalidTokenError):
            verify_access_token(token, wrong_iss, now=now)
        wrong_aud = AuthConfig(secret=cfg.secret, issuer=cfg.issuer, audience="other-audience")
        with self.assertRaises(InvalidTokenError):
            verify_access_token(token, wrong_aud, now=now)

        # Malformed tokens
        for bad in ("", "not-a-token", "jwt.a.b", "csa1.bad"):
            with self.assertRaises(InvalidTokenError):
                verify_access_token(bad, cfg, now=now)


class TestInstallationAuthAndAuthorization(unittest.TestCase):
    """End-to-end API tests covering all 12 required authentication & isolation invariants."""

    def setUp(self) -> None:
        reset_rate_limiter()
        self.session_repo = InMemorySessionRepository()
        self.report_repo = InMemoryReportRepository()
        set_session_repository(self.session_repo)
        set_report_repository(self.report_repo)
        self.client = TestClient(app)
        self._env_patch = patch.dict(os.environ, _AUTH_ENV, clear=False)
        self._env_patch.start()

    def tearDown(self) -> None:
        self._env_patch.stop()
        set_session_repository(None)
        set_report_repository(None)
        reset_rate_limiter()

    def _create_session(self) -> dict:
        resp = self.client.post("/api/v1/auth/session")
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.headers.get("cache-control"), "no-store")
        return resp.json()

    def _auth_header(self, session: dict) -> dict[str, str]:
        return {"Authorization": f"Bearer {session['access_token']}"}

    def test_01_forged_client_id_cannot_access_another_installations_reports(self) -> None:
        sess_a = self._create_session()
        sess_b = self._create_session()
        created = self.client.post(
            "/api/v1/analyze/message",
            headers=self._auth_header(sess_a),
            json={"message": "Urgent OTP 482913 scam"},
        )
        self.assertEqual(created.status_code, 200)
        rid = created.json()["report_id"]
        self.assertIsNotNone(rid)

        # Spoofing A's installation_id in X-Client-Id WITHOUT token is rejected (401)
        spoof_headers = {"X-Client-Id": sess_a["installation_id"]}
        self.assertEqual(self.client.get("/api/v1/reports", headers=spoof_headers).status_code, 401)
        self.assertEqual(self.client.get("/api/v1/reports/summary", headers=spoof_headers).status_code, 401)
        self.assertEqual(self.client.get(f"/api/v1/reports/{rid}", headers=spoof_headers).status_code, 401)
        self.assertEqual(self.client.delete(f"/api/v1/reports/{rid}", headers=spoof_headers).status_code, 401)
        self.assertEqual(self.client.delete("/api/v1/reports", headers=spoof_headers).status_code, 401)

        # Spoofing A's X-Client-Id WITH B's valid token still scopes strictly to B!
        mixed_headers = {**self._auth_header(sess_b), "X-Client-Id": sess_a["installation_id"]}
        self.assertEqual(self.client.get("/api/v1/reports", headers=mixed_headers).json()["total"], 0)
        self.assertEqual(self.client.get(f"/api/v1/reports/{rid}", headers=mixed_headers).status_code, 404)
        self.assertEqual(self.client.delete(f"/api/v1/reports/{rid}", headers=mixed_headers).status_code, 404)

    def test_02_missing_authentication_rejected(self) -> None:
        self.assertEqual(self.client.get("/api/v1/reports").status_code, 401)
        self.assertEqual(self.client.get("/api/v1/reports/summary").status_code, 401)
        self.assertEqual(self.client.delete("/api/v1/reports").status_code, 401)
        # Stateless analysis still succeeds without saving a report
        anon = self.client.post(
            "/api/v1/analyze/message",
            headers={"X-Client-Id": str(uuid.uuid4())},
            json={"message": "Hello, is this a scam?"},
        )
        self.assertEqual(anon.status_code, 200)
        self.assertIsNone(anon.json()["report_id"])

    def test_03_invalid_tokens_rejected(self) -> None:
        for header in ("Bearer garbage", "Basic abc123", "Bearer csa1.a.b"):
            resp = self.client.get("/api/v1/reports", headers={"Authorization": header})
            self.assertEqual(resp.status_code, 401)
            self.assertEqual(resp.headers.get("www-authenticate"), "Bearer")

    def test_04_expired_token_rejected(self) -> None:
        sess = self._create_session()
        cfg = load_auth_config()
        claims = verify_access_token(sess["access_token"], cfg)
        old_token, _ = create_access_token(
            client_scope=claims.client_scope,
            session_id=claims.session_id,
            config=cfg,
            now=int(time.time()) - 1000,
        )
        resp = self.client.get("/api/v1/reports", headers={"Authorization": f"Bearer {old_token}"})
        self.assertEqual(resp.status_code, 401)

    def test_05_06_07_valid_token_access_and_cross_installation_isolation(self) -> None:
        sess_a = self._create_session()
        sess_b = self._create_session()
        r_a = self.client.post(
            "/api/v1/analyze/message",
            headers=self._auth_header(sess_a),
            json={"message": "Client A urgent link"},
        )
        rid_a = r_a.json()["report_id"]

        # Valid owner A can list, summarize, view
        self.assertEqual(self.client.get("/api/v1/reports", headers=self._auth_header(sess_a)).json()["total"], 1)
        self.assertEqual(self.client.get("/api/v1/reports/summary", headers=self._auth_header(sess_a)).json()["total_reports"], 1)
        self.assertEqual(self.client.get(f"/api/v1/reports/{rid_a}", headers=self._auth_header(sess_a)).status_code, 200)

        # Installation B cannot access or delete A's reports
        self.assertEqual(self.client.get("/api/v1/reports", headers=self._auth_header(sess_b)).json()["total"], 0)
        self.assertEqual(self.client.get(f"/api/v1/reports/{rid_a}", headers=self._auth_header(sess_b)).status_code, 404)
        self.assertEqual(self.client.delete(f"/api/v1/reports/{rid_a}", headers=self._auth_header(sess_b)).status_code, 404)
        self.assertEqual(self.client.delete("/api/v1/reports", headers=self._auth_header(sess_b)).json()["deleted_count"], 0)

        # A's report still intact
        self.assertEqual(self.client.get(f"/api/v1/reports/{rid_a}", headers=self._auth_header(sess_a)).status_code, 200)

    def test_08_09_refresh_rotation_and_reuse_detection_revokes_family(self) -> None:
        sess1 = self._create_session()
        # Raw refresh token is NOT stored in server session table
        stored_hashes = set(self.session_repo._id_by_hash.keys())
        self.assertNotIn(sess1["refresh_token"], stored_hashes)
        self.assertIn(hash_refresh_token(sess1["refresh_token"]), stored_hashes)

        # Rotate once -> succeeds with same installation_id and brand-new refresh token
        rot = self.client.post("/api/v1/auth/refresh", json={"refresh_token": sess1["refresh_token"]})
        self.assertEqual(rot.status_code, 200)
        self.assertEqual(rot.headers.get("cache-control"), "no-store")
        sess2 = rot.json()
        self.assertEqual(sess2["installation_id"], sess1["installation_id"])
        self.assertNotEqual(sess2["refresh_token"], sess1["refresh_token"])

        # Replaying old refresh token triggers reuse detection and revokes the entire family!
        replay = self.client.post("/api/v1/auth/refresh", json={"refresh_token": sess1["refresh_token"]})
        self.assertEqual(replay.status_code, 401)
        self.assertIn("reuse", replay.json()["detail"].lower())

        # Both rotated access token AND new refresh token are now revoked!
        self.assertEqual(self.client.get("/api/v1/reports", headers=self._auth_header(sess2)).status_code, 401)
        self.assertEqual(
            self.client.post("/api/v1/auth/refresh", json={"refresh_token": sess2["refresh_token"]}).status_code,
            401,
        )

    def test_10_logout_revokes_session_family_immediately(self) -> None:
        sess = self._create_session()
        logout = self.client.post(
            "/api/v1/auth/logout",
            headers=self._auth_header(sess),
            json={"refresh_token": sess["refresh_token"]},
        )
        self.assertEqual(logout.status_code, 200)
        self.assertEqual(self.client.get("/api/v1/reports", headers=self._auth_header(sess)).status_code, 401)
        self.assertEqual(
            self.client.post("/api/v1/auth/refresh", json={"refresh_token": sess["refresh_token"]}).status_code,
            401,
        )

    def test_11_migrated_owner_session_accesses_existing_report(self) -> None:
        # Simulate pre-existing legacy report stored in analysis_reports under owner's scope
        from datetime import datetime, timezone
        from app.models.schemas import AnalysisProvider, AnalysisType, RiskLevel
        from app.services.report_service import ReportRecord

        legacy_scope = str(uuid.uuid4())
        legacy_rid = str(uuid.uuid4())
        self.report_repo.save(
            ReportRecord(
                id=legacy_rid,
                client_scope=legacy_scope,
                analysis_type=AnalysisType.MESSAGE,
                created_at=datetime.now(timezone.utc),
                risk_level=RiskLevel.HIGH,
                risk_score=80,
                url_action=None,
                target_summary="Legacy redacted summary",
                analysis_provider=AnalysisProvider.RULE_BASED,
                explanation="Legacy explanation",
                disclaimer="Legacy disclaimer",
            )
        )
        # Raw legacy UUID alone CANNOT read it
        self.assertEqual(
            self.client.get(f"/api/v1/reports/{legacy_rid}", headers={"X-Client-Id": legacy_scope}).status_code,
            401,
        )
        # After an approved migration binds a server session to legacy_scope, owner reads it normally
        from datetime import timedelta
        from app.services.auth_service import SessionRecord

        now = auth_service.datetime.now(auth_service.timezone.utc)
        sid = str(uuid.uuid4())
        self.session_repo.create_session(
            SessionRecord(
                session_id=sid,
                client_scope=legacy_scope,
                refresh_token_hash=hash_refresh_token("migrated-refresh-token-value-123456"),
                family_id=str(uuid.uuid4()),
                created_at=now,
                expires_at=now + timedelta(days=30),
            )
        )
        access, _ = create_access_token(client_scope=legacy_scope, session_id=sid, config=load_auth_config())
        resp = self.client.get(f"/api/v1/reports/{legacy_rid}", headers={"Authorization": f"Bearer {access}"})
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["id"], legacy_rid)

    def test_12_auth_endpoints_are_rate_limited(self) -> None:
        with patch.dict(os.environ, {"RATE_LIMIT_AUTH_MAX": "2", "RATE_LIMIT_GLOBAL_AUTH_MAX": "2"}):
            r1 = self.client.post("/api/v1/auth/session")
            r2 = self.client.post("/api/v1/auth/session")
            r3 = self.client.post("/api/v1/auth/session")
        self.assertEqual(r1.status_code, 201)
        self.assertEqual(r2.status_code, 201)
        self.assertEqual(r3.status_code, 429)
        self.assertEqual(r3.headers.get("cache-control"), "no-store")

    def test_13_concurrent_refresh_allows_at_most_one_success(self) -> None:
        import threading

        sess = self._create_session()
        raw_refresh = sess["refresh_token"]
        barrier = threading.Barrier(10)
        statuses: list[int] = []
        lock = threading.Lock()

        def worker() -> None:
            barrier.wait()
            resp = self.client.post("/api/v1/auth/refresh", json={"refresh_token": raw_refresh})
            with lock:
                statuses.append(resp.status_code)

        threads = [threading.Thread(target=worker) for _ in range(10)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

        self.assertEqual(statuses.count(200), 1)
        self.assertEqual(statuses.count(401), 9)

    def test_14_expired_refresh_token_rejected(self) -> None:
        from datetime import datetime, timedelta, timezone
        from app.services.auth_service import SessionRecord

        now = datetime.now(timezone.utc)
        raw_expired = "expired-refresh-token-value-123456789"
        self.session_repo.create_session(
            SessionRecord(
                session_id=str(uuid.uuid4()),
                client_scope=str(uuid.uuid4()),
                refresh_token_hash=hash_refresh_token(raw_expired),
                family_id=str(uuid.uuid4()),
                created_at=now - timedelta(days=31),
                expires_at=now - timedelta(seconds=1),
            )
        )
        resp = self.client.post("/api/v1/auth/refresh", json={"refresh_token": raw_expired})
        self.assertEqual(resp.status_code, 401)

    def test_15_logout_storage_errors_return_503(self) -> None:
        import asyncio

        sess = self._create_session()
        secret_err = "db-internal-secret-error-detail"

        class FailingSessionRevokeRepo(InMemorySessionRepository):
            def revoke_family_by_session(self, *, session_id: str, client_scope: str, now) -> bool:
                raise RuntimeError(secret_err)

        class FailingRefreshRevokeRepo(InMemorySessionRepository):
            def revoke_family_by_refresh_hash(self, *, refresh_hash: str, now) -> bool:
                raise RuntimeError(secret_err)

        class UnavailableRevokeRepo(InMemorySessionRepository):
            def revoke_family_by_session(self, *, session_id: str, client_scope: str, now) -> bool:
                raise auth_service.AuthStorageUnavailableError("storage down")

        # Unexpected DB error during session-based revocation -> AuthStorageUnavailableError / 503
        set_session_repository(FailingSessionRevokeRepo())
        with self.assertRaises(auth_service.AuthStorageUnavailableError):
            asyncio.run(auth_service.logout_installation_session(access_token=sess["access_token"]))
        resp_session = self.client.post("/api/v1/auth/logout", headers=self._auth_header(sess))
        self.assertEqual(resp_session.status_code, 503)
        self.assertEqual(resp_session.json(), {"detail": "Authentication service is temporarily unavailable."})
        self.assertEqual(resp_session.headers.get("cache-control"), "no-store")
        self.assertNotIn(secret_err, resp_session.text)

        # Unexpected DB error during refresh-token-based revocation -> AuthStorageUnavailableError / 503
        set_session_repository(FailingRefreshRevokeRepo())
        with self.assertRaises(auth_service.AuthStorageUnavailableError):
            asyncio.run(auth_service.logout_installation_session(refresh_token=sess["refresh_token"]))
        resp_refresh = self.client.post(
            "/api/v1/auth/logout",
            json={"refresh_token": sess["refresh_token"]},
        )
        self.assertEqual(resp_refresh.status_code, 503)
        self.assertEqual(resp_refresh.json(), {"detail": "Authentication service is temporarily unavailable."})
        self.assertEqual(resp_refresh.headers.get("cache-control"), "no-store")
        self.assertNotIn(secret_err, resp_refresh.text)

        # AuthStorageUnavailableError is preserved and returns 503
        set_session_repository(UnavailableRevokeRepo())
        resp_unavail = self.client.post("/api/v1/auth/logout", headers=self._auth_header(sess))
        self.assertEqual(resp_unavail.status_code, 503)
        self.assertEqual(resp_unavail.json(), {"detail": "Authentication service is temporarily unavailable."})

    def test_16_logout_idempotent_and_invalid_credentials_do_not_affect_other_sessions(self) -> None:
        sess_a = self._create_session()
        sess_b = self._create_session()

        # Refresh-only logout revokes A without affecting B
        r1 = self.client.post("/api/v1/auth/logout", json={"refresh_token": sess_a["refresh_token"]})
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r1.json(), {"success": True})
        self.assertEqual(self.client.get("/api/v1/reports", headers=self._auth_header(sess_a)).status_code, 401)
        self.assertEqual(self.client.get("/api/v1/reports", headers=self._auth_header(sess_b)).status_code, 200)

        # Repeated logout (with same credentials or empty body) remains safe and idempotent
        r2 = self.client.post(
            "/api/v1/auth/logout",
            headers=self._auth_header(sess_a),
            json={"refresh_token": sess_a["refresh_token"]},
        )
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(r2.json(), {"success": True})
        r3 = self.client.post("/api/v1/auth/logout")
        self.assertEqual(r3.status_code, 200)
        self.assertEqual(r3.json(), {"success": True})

        # Invalid/expired access token + unknown refresh token does not revoke B
        cfg = load_auth_config()
        claims_b = verify_access_token(sess_b["access_token"], cfg)
        expired_b, _ = create_access_token(
            client_scope=claims_b.client_scope,
            session_id=claims_b.session_id,
            config=cfg,
            now=int(time.time()) - 1000,
        )
        r4 = self.client.post(
            "/api/v1/auth/logout",
            headers={"Authorization": f"Bearer {expired_b}"},
            json={"refresh_token": "unknown-refresh-token-value-123456"},
        )
        self.assertEqual(r4.status_code, 200)
        self.assertEqual(r4.json(), {"success": True})
        self.assertEqual(self.client.get("/api/v1/reports", headers=self._auth_header(sess_b)).status_code, 200)

        # Invalid Authorization header alone is safely ignored and does not revoke B
        r5 = self.client.post("/api/v1/auth/logout", headers={"Authorization": "Bearer csa1.bad.sig"})
        self.assertEqual(r5.status_code, 200)
        self.assertEqual(r5.json(), {"success": True})
        self.assertEqual(self.client.get("/api/v1/reports", headers=self._auth_header(sess_b)).status_code, 200)


if __name__ == "__main__":
    unittest.main()
