"""Shared test helpers for minting verified installation Bearer headers in isolated unit tests."""

import os
import uuid
from datetime import datetime, timedelta, timezone

from app.services.auth_service import (
    InMemorySessionRepository,
    SessionRecord,
    create_access_token,
    hash_refresh_token,
    load_auth_config,
    set_session_repository,
)

TEST_AUTH_SECRET = "test-only-signing-secret-must-be-at-least-32-chars-long"


def setup_test_auth_env() -> InMemorySessionRepository:
    """Install a fresh InMemorySessionRepository and test AUTH_TOKEN_SECRET."""
    os.environ["AUTH_TOKEN_SECRET"] = TEST_AUTH_SECRET
    repo = InMemorySessionRepository()
    set_session_repository(repo)
    return repo


def mint_bearer_headers(session_repo: InMemorySessionRepository, client_scope: str) -> dict[str, str]:
    """Create an active server session bound to client_scope and return Authorization header."""
    cfg = load_auth_config()
    now = datetime.now(timezone.utc)
    sid = str(uuid.uuid4())
    session_repo.create_session(
        SessionRecord(
            session_id=sid,
            client_scope=client_scope,
            refresh_token_hash=hash_refresh_token(f"test-refresh-{sid}"),
            family_id=str(uuid.uuid4()),
            created_at=now,
            expires_at=now + timedelta(days=30),
        )
    )
    token, _ = create_access_token(
        client_scope=client_scope,
        session_id=sid,
        config=cfg,
        now=int(now.timestamp()),
    )
    return {"Authorization": f"Bearer {token}"}
