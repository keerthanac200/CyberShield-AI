-- CyberShield AI — Additive Migration 001: Installation Session Storage
-- Purpose: Store hashed single-use refresh tokens for signed installation auth.
-- Safety: Strictly additive; does NOT alter or delete existing analysis_reports rows.
-- Apply ONLY after explicit deployment approval and setting AUTH_TOKEN_SECRET (>= 32 chars).

BEGIN;

CREATE TABLE IF NOT EXISTS client_sessions (
    session_id          UUID PRIMARY KEY,
    client_scope        TEXT NOT NULL,
    refresh_token_hash  TEXT NOT NULL UNIQUE,
    family_id           UUID NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at          TIMESTAMPTZ NOT NULL,
    revoked_at          TIMESTAMPTZ,
    replaced_by         UUID
);

CREATE INDEX IF NOT EXISTS idx_client_sessions_scope
    ON client_sessions (client_scope);

CREATE INDEX IF NOT EXISTS idx_client_sessions_family
    ON client_sessions (family_id);

COMMIT;

-- Rollback (ONLY if reverting installation authentication before any required retention):
-- BEGIN;
-- DROP INDEX IF EXISTS idx_client_sessions_family;
-- DROP INDEX IF EXISTS idx_client_sessions_scope;
-- DROP TABLE IF EXISTS client_sessions;
-- COMMIT;
