# CyberShield AI — Backend Deployment Guide

This guide covers running and deploying the **CyberShield AI** FastAPI backend (`backend/`) on any standard hosting platform or container runtime.

---

## 1. Backend Prerequisites

- **Python:** `3.14.x` (production container uses `python:3.14-slim`)
- **Package manager:** `pip` with binary wheel access on PyPI (`backend/requirements.txt` pins 24 exact runtime packages; no PyTorch or CUDA wheels required)
- **System resources:**
  - CPU-only execution works (`OCR_GPU=false`).
  - Screenshot OCR uses **RapidOCR (`rapidocr==3.10.1`) + ONNX Runtime CPU (`onnxruntime==1.32.0`)** with bundled PP-OCRv6 models (~30.3 MB) — no runtime model downloads.
  - On Linux containers, `libglib2.0-0` and `libgomp1` are required for headless OpenCV and ONNX Runtime CPU (installed in `backend/Dockerfile`).
- **Optional external services:**
  - **Google Gemini API** (`GEMINI_API_KEY` + `GEMINI_MODEL`) — falls back automatically to local rules when unset or unavailable.
  - **Neon PostgreSQL** (`DATABASE_URL`) — required for persistent Reports endpoints; analysis endpoints still return `200 OK` without persistence if unset or unavailable.

---

## 2. Local Development Startup (Windows PowerShell)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Interactive docs:
- Swagger UI: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`
- OpenAPI JSON: `http://127.0.0.1:8000/openapi.json`

---

## 3. Environment Variable Setup

Copy `backend/.env.example` to `backend/.env` for local runs, or configure the same variables in your hosting platform's secret/environment manager. **Never commit `.env` or real secrets.**

### Core, Server & CORS

| Variable | Default | Required? | Purpose |
| :--- | :--- | :--- | :--- |
| `APP_ENV` | `development` | No | Informational environment label (set `production` when deployed). |
| `APP_HOST` | `127.0.0.1` (`0.0.0.0` in Docker) | No | Uvicorn bind host. |
| `APP_PORT` | `8000` | No | Uvicorn bind port. |
| `PORT` | *(empty)* | No | Optional platform-injected port (takes precedence over `APP_PORT` in Docker `CMD`). |
| `ALLOWED_ORIGINS` | `http://localhost:3000,http://localhost:5173,http://127.0.0.1:3000,http://127.0.0.1:5173` | Recommended in prod | Comma-separated allowed CORS origins (exact scheme/host/port, no trailing slash). Wildcard `*` is ignored. |

### Google Gemini & AI Analysis

| Variable | Default | Required? | Purpose |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | *(empty)* | Optional | Google Gemini API key (sent via `x-goog-api-key` header, never query strings). |
| `GEMINI_MODEL` | *(empty)* | Optional | Supported Gemini model name (`[A-Za-z0-9._-]+`). Required alongside `GEMINI_API_KEY`. |
| `AI_PROVIDER` | `auto` | No | `auto`, `gemini`, or `rule_based`. |
| `GEMINI_API_BASE_URL` | `https://generativelanguage.googleapis.com/v1beta` | No | Must use `https://`. |
| `GEMINI_TIMEOUT_SECONDS` | `12` | No | Legacy/default read timeout in seconds (`0.5..60.0`). |
| `GEMINI_CONNECT_TIMEOUT_SECONDS` | `5` | No | HTTP connect timeout in seconds (`0.5..30.0`). |
| `GEMINI_READ_TIMEOUT_SECONDS` | `GEMINI_TIMEOUT_SECONDS` (`12`) | No | Per-attempt read timeout in seconds (`0.5..60.0`). |
| `GEMINI_MAX_TOTAL_TIMEOUT_SECONDS` | `max(25, read_timeout)` | No | Total retry budget per call in seconds (`1.0..120.0`). |
| `GEMINI_MAX_RETRIES` | `2` | No | Max retries for retryable `429`/`503`/timeout/network failures (`0..4`). |
| `GEMINI_RETRY_BASE_SECONDS` | `0.5` | No | Exponential backoff base in seconds (`0.05..10.0`). |
| `GEMINI_RETRY_MAX_SECONDS` | `4.0` | No | Exponential backoff cap in seconds (`retry_base..30.0`). |
| `GEMINI_MAX_OUTPUT_TOKENS` | `1024` | No | Max output tokens (`128..8192`). |
| `GEMINI_THINKING_LEVEL` | *(unset)* | No | Optional thinking level (`MINIMAL`, `LOW`, `MEDIUM`, `HIGH`). |

### Uploads & RapidOCR

| Variable | Default | Required? | Purpose |
| :--- | :--- | :--- | :--- |
| `MAX_UPLOAD_SIZE_MB` | `5` | No | Max screenshot upload size in MB (min `1`). |
| `OCR_LANGUAGES` | `en` | No | Comma-separated language codes (retained for interface compatibility). |
| `OCR_GPU` | `false` | No | Kept `false`; RapidOCR runs CPU-only via ONNX Runtime. |
| `OCR_MAX_IMAGE_PIXELS` | `25000000` | No | Max decoded pixel count (`10_000..100_000_000`). |
| `OCR_MAX_SIDE_PX` | `1280` | No | Downscale-only max side length (`320..4096`). |
| `OCR_USE_CLS` | `false` | No | Angle classifier toggle (`false` lowers RAM on upright screenshots). |
| `OCR_INTRA_OP_THREADS` | `1` | No | ONNX Runtime / OpenCV intra-op CPU threads (`1..8`). |
| `OCR_INTER_OP_THREADS` | `1` | No | ONNX Runtime inter-op CPU threads (`1..8`). |
| `OCR_MAX_CONCURRENCY` | `1` | No | Concurrent OCR inference semaphore limit (`1..8`). |
| `OCR_REC_BATCH_NUM` | `1` | No | RapidOCR recognition batch size (`1..6`). |
| `OCR_DET_MAX_CANDIDATES` | `200` | No | RapidOCR detection max box candidates (`50..1000`). |
| `OCR_WARMUP_ON_STARTUP` | `false` | No | Pre-load RapidOCR on startup only if sufficient RAM is available. |

### Neon PostgreSQL & Report Retention

| Variable | Default | Required? | Purpose |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` | *(empty)* | Optional | Neon PostgreSQL connection string (`postgresql://...` with `sslmode=require`). Empty disables persistence safely. |
| `REPORTS_ENABLED` | `true` | No | Set `false` to disable report persistence even if `DATABASE_URL` is set. |
| `REPORT_RETENTION_DAYS` | `0` | No | Auto-delete expired reports on startup (`0` = disabled; valid active range `7..365` days). |

### Two-Layer Per-Process Rate Limiting

| Variable | Default | Required? | Purpose |
| :--- | :--- | :--- | :--- |
| `RATE_LIMIT_ENABLED` | `true` | No | Enable/disable the in-memory sliding-window rate limiter. |
| `RATE_LIMIT_WINDOW_SECONDS` | `60` | No | Sliding window duration in seconds (`1..3600`). |
| `RATE_LIMIT_MESSAGE_MAX` | `20` | No | Layer 1 per-client limit: `POST /api/v1/analyze/message`. |
| `RATE_LIMIT_SCREENSHOT_MAX` | `10` | No | Layer 1 per-client limit: `POST /api/v1/analyze/screenshot`. |
| `RATE_LIMIT_URL_MAX` | `60` | No | Layer 1 per-client limit: `POST /api/v1/analyze/url`. |
| `RATE_LIMIT_CHAT_MAX` | `20` | No | Layer 1 per-client limit: `POST /api/v1/chat`. |
| `RATE_LIMIT_GENERAL_MAX` | `120` | No | Layer 1 per-client limit: all other `/api/v1/*` routes. |
| `RATE_LIMIT_GLOBAL_MESSAGE_MAX` | `120` | No | Layer 2 global per-process cap: message analysis. |
| `RATE_LIMIT_GLOBAL_SCREENSHOT_MAX` | `40` | No | Layer 2 global per-process cap: screenshot analysis. |
| `RATE_LIMIT_GLOBAL_URL_MAX` | `300` | No | Layer 2 global per-process cap: URL analysis. |
| `RATE_LIMIT_GLOBAL_CHAT_MAX` | `120` | No | Layer 2 global per-process cap: chatbot. |
| `RATE_LIMIT_GLOBAL_GENERAL_MAX` | `600` | No | Layer 2 global per-process cap: other `/api/v1/*` routes. |
| `RATE_LIMIT_MAX_BUCKETS` | `5000` | No | Max LRU hashed per-client buckets retained in memory (`100..50000`). |
| `RATE_LIMIT_TRUSTED_PROXIES` | *(empty)* | No | Comma-separated verified proxy IPs/CIDRs for right-to-left `X-Forwarded-For` extraction. |
| `RATE_LIMIT_TRUSTED_PROXY_HOPS` | `0` | No | Exact verified hop count from the right of `X-Forwarded-For` (`0` = disabled, `0..10`). |

---

## 4. Production Startup Command (Non-Docker)

Run **without** `--reload`:

```bash
# Linux / macOS
uvicorn app.main:app --host "${APP_HOST:-0.0.0.0}" --port "${PORT:-${APP_PORT:-8000}}" --proxy-headers
```

```powershell
# Windows PowerShell
uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers
```

> **Note:** Start with 1 worker on memory-constrained hosts (e.g., 512 MB RAM) so RapidOCR's lazy-loaded ONNX Runtime session and the in-memory rate-limit counters are not duplicated across multiple workers.

---

## 5. Docker Build and Run Instructions

Files provided:
- `backend/Dockerfile`:
  - Base image: `python:3.14-slim` (`3.14.11` / Debian `13.8` `trixie`)
  - Minimal OS libs: `libglib2.0-0`, `libgomp1`
  - Installs pinned binary wheels (`pip install --only-binary :all: -r requirements.txt`)
  - Strips unused `setuptools`, `pkg_resources`, `pip`, and `ensurepip` after install with strict build-time filesystem and Python import assertions (also removes `pip/_vendor/bom.cdx.json`)
  - Runs as non-root `USER appuser` with stdlib `HEALTHCHECK` and `--proxy-headers`
- `backend/.dockerignore`: excludes `.env`, `.venv`, `.git`, `tests/`, caches, and docs from build context.

### Build
```bash
cd backend
docker build -t cybershield-backend:latest .
```

### Run (rule-based fallback, no database)
```bash
docker run --rm -p 8000:8000 \
  -e APP_ENV=production \
  -e ALLOWED_ORIGINS="https://your-frontend.example.com" \
  cybershield-backend:latest
```

### Run (with Gemini API and Neon PostgreSQL)
```bash
docker run --rm -p 8000:8000 \
  -e APP_ENV=production \
  -e GEMINI_API_KEY="YOUR_SECRET_KEY" \
  -e GEMINI_MODEL="YOUR_SUPPORTED_GEMINI_MODEL" \
  -e DATABASE_URL="postgresql://USER:PASSWORD@HOST/DBNAME?sslmode=require" \
  -e REPORT_RETENTION_DAYS="0" \
  -e ALLOWED_ORIGINS="https://your-frontend.example.com" \
  cybershield-backend:latest
```

---

## 6. Gemini API Configuration

1. Set both `GEMINI_API_KEY` and a supported `GEMINI_MODEL` in your environment.
2. Keys are sent in the `x-goog-api-key` request header — never hardcoded or placed in URL query strings.
3. Outbound message text, OCR text, chat messages, and chat history pass through `redact_for_ai()` before Gemini calls.
4. If either variable is unset, or if Gemini times out, rate-limits (`429`), errors (`4xx`/`5xx`), or returns invalid JSON, analysis and chat automatically fall back to local rules (`is_fallback: true`).
5. Emergency assistance (`GET /api/v1/emergency/{category}`) and incident guidance (`POST /api/v1/incident/what-if-clicked`) are deterministic and never call Gemini.

---

## 7. Neon PostgreSQL, Reports API & `X-Client-Id`

- **Schema:** Automatically initialized idempotently at startup (`analysis_reports` table + indexes) via `init_report_storage()`. Startup failures are non-fatal so analysis endpoints stay available without persistence.
- **Queries:** 100% parameterized `psycopg` v3 `%s` placeholders. Non-local hosts using `sslmode=disable` or `sslmode=allow` emit a credential-free warning.
- **Privacy before storage:** `redact_sensitive_text()` (reusing `redact_for_ai()`) masks OTPs, passwords, PINs, CVVs, Aadhaar/PAN, cards/accounts, UPI IDs, emails, phone numbers, tokens, and URL query/fragment/userinfo values. Raw screenshot image bytes are never stored; filenames are randomized (`screenshot_<12hex>.ext`).
- **`X-Client-Id` header (UUID):**
  - **Optional** on `POST /api/v1/analyze/message`, `POST /api/v1/analyze/screenshot`, and `POST /api/v1/analyze/url` (when omitted, analysis succeeds with `report_id: null`; invalid non-UUID values return `422`).
  - **Required** on all `/api/v1/reports*` endpoints (missing or invalid UUID returns `422`).
  - **Limitation:** `X-Client-Id` is a bearer UUID providing client-scoped isolation, **not** cryptographic authentication. Anyone possessing a client's UUID can read or delete that client's redacted reports.
- **Endpoints:**
  - `GET /api/v1/reports` — paginated, filterable list (`analysis_type`, `risk_level`, `page`, `page_size`)
  - `GET /api/v1/reports/summary` — aggregate counts by type and risk level
  - `GET /api/v1/reports/{report_id}` — full redacted report detail (`404` if missing or owned by another client)
  - `DELETE /api/v1/reports/{report_id}` — delete one report strictly owned by `X-Client-Id` (`404` if not found/not owned)
  - `DELETE /api/v1/reports` — idempotently bulk-delete all saved reports strictly belonging to `X-Client-Id`
- **Retention:** `REPORT_RETENTION_DAYS` defaults to **`0` (disabled)** so production data is never deleted automatically unless explicitly configured (`7..365` days).

---

## 8. RapidOCR (ONNX Runtime CPU) Behavior & Peak RSS Measurement

- **Zero runtime downloads:** RapidOCR (`rapidocr==3.10.1`) bundles lightweight PP-OCRv6 ONNX models (~30.3 MB total) inside the package — no PyTorch dependency and no writable cache volume needed.
- **Lazy initialization:** Neither `rapidocr` nor `onnxruntime` is imported at startup (`ocr_initialized: false` on `/health`).
- **Low-memory defaults** (for 512 MB containers such as Render):
  - `OCR_MAX_SIDE_PX=1280`, `OCR_USE_CLS=false`
  - `OCR_INTRA_OP_THREADS=1`, `OCR_INTER_OP_THREADS=1`, `enable_cpu_mem_arena=False`
  - `OCR_REC_BATCH_NUM=1`, `OCR_DET_MAX_CANDIDATES=200`, `OCR_MAX_CONCURRENCY=1`
  - `OCR_WARMUP_ON_STARTUP=false`

### Measuring Peak RSS on Linux / Render
```bash
python -c "import asyncio, resource; from app.services.ocr_service import extract_text_from_image; img = open('sample.png', 'rb').read(); print('before_mb:', resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024); txt = asyncio.run(extract_text_from_image(img)); print('after_peak_mb:', resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024, 'chars:', len(txt))"
```

---

## 9. Two-Layer API Rate Limiting

Implemented in `backend/app/utils/rate_limit.py` and enforced in `app/main.py` middleware with zero external services (no Redis required).

- **Layer 2 (global per-process safety caps — always active):** Non-evictable per-endpoint buckets protect Gemini quota even if client IPs are unavailable, spoofed, or `X-Client-Id` values rotate.
- **Layer 1 (per-client IP — opt-in when proxy config is verified):** Activated **only** when `RATE_LIMIT_TRUSTED_PROXIES` matches the socket peer CIDR or `RATE_LIMIT_TRUSTED_PROXY_HOPS > 0` matches the exact verified hop count from the right of `X-Forwarded-For`. Keys are stored as salted per-process SHA-256 hashes (raw IPs and request payloads are never retained or logged).
- **429 response:** Returns HTTP `429 Too Many Requests` with `{"detail": "Too many requests. Please wait before trying again."}`, `Retry-After` header, security headers, and CORS headers.
- **Operational limitations:** State is per-process in memory — counters reset on restarts, deploys, and spin-downs, and are not shared across multiple workers or instances. When proxy trust configuration is unverified (defaults `""` and `0`), only global safety caps run, so a single abusive client could temporarily exhaust the shared global quota for other users. Do not guess Render proxy CIDRs or hop counts.

---

## 10. CORS & Security Headers

- **Allowed origins:** Exact comma-separated origins from `ALLOWED_ORIGINS` (`*` is ignored).
- **Allowed methods:** `GET`, `POST`, `DELETE`, `OPTIONS`.
- **Allowed headers:** `Content-Type`, `Accept`, `X-Client-Id` (`allow_credentials: false`).
- **Response headers:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, plus `Cache-Control: no-store` on `/api/v1/reports*`, `/api/v1/analyze/*`, and `/api/v1/chat`.

---

## 11. Health-Check Endpoint

`GET /health`

Example response (`200 OK`):
```json
{
  "status": "ok",
  "service": "CyberShield AI",
  "version": "1.0.0",
  "ai_provider_configured": false,
  "ocr_initialized": false,
  "database_configured": false
}
```

- `status: "ok"` confirms the FastAPI process is alive.
- `ai_provider_configured` reports only whether both `GEMINI_API_KEY` and `GEMINI_MODEL` are configured (**no key, model name, or network call**).
- `ocr_initialized` reports whether the lazy RapidOCR engine has been loaded (**never triggers RapidOCR import**).
- `database_configured` reports whether `REPORTS_ENABLED` is true and a valid `DATABASE_URL` is configured (**never exposes credentials or opens a connection**).

---

## 12. Deployment Security Considerations

- Run behind HTTPS (platform TLS termination or reverse proxy).
- Keep `debug=False` (enforced in `app/main.py`) and never enable `--reload` in production.
- Never bake `.env` or secrets into Docker images; inject secrets through your platform's secret manager.
- Run as non-root `appuser` (`backend/Dockerfile`).
- Uploaded screenshots stay strictly in memory and are never persisted or executed.
- Do not log raw user messages, raw URLs, OCR text, incident `details`, API keys, IPs, or `DATABASE_URL`.
- Re-run the manual Trivy workflow (`.github/workflows/container-security-scan.yml`) periodically as `python:3.14-slim` and `pillow` updates are released (see `docs/security/PHASE_1D_SECURITY_AUDIT.md`, Section G).
- Remember that `X-Client-Id` is not authentication and the rate limiter is per-process in-memory; factor both into threat modeling for any future multi-instance or account-based expansion.

---

## 13. Troubleshooting Common Startup Problems

| Symptom | Likely Cause | Fix |
| :--- | :--- | :--- |
| `503` on `POST /api/v1/analyze/screenshot` | RapidOCR / ONNX Runtime initialization failed (missing OS libs or insufficient RAM) | Confirm `libglib2.0-0` and `libgomp1` are installed, keep `OCR_GPU=false`, `OCR_USE_CLS=false`, and `OCR_MAX_CONCURRENCY=1`. |
| First screenshot request is slow | Expected one-time lazy import + ONNX session load | Subsequent requests reuse the cached RapidOCR engine. |
| `422` on `/api/v1/reports*` | Missing or non-UUID `X-Client-Id` header | Pass a valid UUID in `X-Client-Id`. |
| `503` on `/api/v1/reports*` | `DATABASE_URL` unset, `REPORTS_ENABLED=false`, or Neon unreachable | Verify `DATABASE_URL` (`postgresql://...?sslmode=require`) and network access to Neon. |
| `429` with `Retry-After` | Rate limit reached (Layer 1 per-client or Layer 2 global safety cap) | Wait `Retry-After` seconds; adjust `RATE_LIMIT_*` env vars only after reviewing quota/abuse impact. |
| Browser reports CORS error | Frontend origin not in `ALLOWED_ORIGINS` | Add the exact scheme/host/port (no trailing slash) to `ALLOWED_ORIGINS` and restart. |
| Analysis returns `rule_based`, `is_fallback: true` | `GEMINI_API_KEY` or `GEMINI_MODEL` missing, invalid, rate-limited, or timed out | Verify both variables and confirm outbound HTTPS access to `GEMINI_API_BASE_URL`. |
| Port already in use | Another process bound to port `8000` | Stop the other process or pass a different `--port` / `PORT`. |

---

## API Endpoint Summary

All routes are served under `/api/v1` (except `/` and `/health`):
- `POST /api/v1/analyze/message`
- `POST /api/v1/analyze/screenshot`
- `POST /api/v1/analyze/url`
- `POST /api/v1/chat`
- `POST /api/v1/incident/what-if-clicked`
- `GET /api/v1/emergency/{category}`
- `GET /api/v1/reports`
- `GET /api/v1/reports/summary`
- `GET /api/v1/reports/{report_id}`
- `DELETE /api/v1/reports/{report_id}`
- `DELETE /api/v1/reports`
