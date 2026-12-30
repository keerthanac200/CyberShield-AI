# CyberShield AI — Backend

Backend API service for CyberShield AI (developed independently inside `backend/` on branch `backend-keerthana`).

## Status

- **Stage 1**: Repository & branch verification (`backend-keerthana`) — Done
- **Stage 2**: Project folder structure & placeholder files — Done
- **Stage 3**: Python compatibility check, virtual environment, dependencies & base FastAPI app — Done
- **Stage 4**: Four `/api/v1/` endpoints, Pydantic schemas, validation/security utilities, verified India emergency data & tests — Done
- **Stage 5**: Centralized Gemini AI service (via HTTPX) with rule-based fallback, connected to `POST /api/v1/analyze/message` — Done
- **Stage 6**: Lazy-loaded RapidOCR + ONNX Runtime CPU service connected to `POST /api/v1/analyze/screenshot` + centralized AI analysis — Done
- **Stage 7**: Enhanced Emergency Assistance (8 categories) & deterministic Incident Guidance (10 situations) with verified India resources — Done
- **Stage 8**: Backend integration readiness, `API_CONTRACT.md`, CORS/security/OpenAPI audit & full regression testing — Done
- **Stage 9**: Deployment preparation (`Dockerfile`, `.dockerignore`, `DEPLOYMENT.md`, safe `/health`, production lifespan) — Done *(Frontend integration pending Bhuvana's frontend completion)*

## Documentation

- **Frontend API contract:** [API_CONTRACT.md](API_CONTRACT.md)
- **Deployment & handoff guide:** [DEPLOYMENT.md](DEPLOYMENT.md)
- **Swagger UI:** `http://127.0.0.1:8000/docs`
- **ReDoc:** `http://127.0.0.1:8000/redoc`
- **OpenAPI JSON:** `http://127.0.0.1:8000/openapi.json`

## Quick Start (Local Development)

Tested with **Python 3.14.7**.

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

## Key OCR Environment Options (RapidOCR + ONNX Runtime CPU)

- `OCR_MAX_SIDE_PX` (default `1280`) — downscales larger screenshots before OCR while preserving aspect ratio (never upscales small images).
- `OCR_USE_CLS` (default `false`) — skips angle classifier on upright screenshots to lower peak RAM.
- `OCR_INTRA_OP_THREADS` / `OCR_INTER_OP_THREADS` (default `1` / `1`) — conservative ONNX Runtime CPU thread limits.
- `OCR_MAX_CONCURRENCY` (default `1`) — limits simultaneous OCR inference calls without blocking the FastAPI event loop.
- `OCR_WARMUP_ON_STARTUP` (default `false`) — keeps startup fast and avoids eager OCR memory use.

## Rate Limiting

The backend applies zero-dependency, per-process two-layer sliding-window rate limiting (`60s` window) across `/api/v1/*`:

- **Layer 2 (global per-process safety caps — always active):** Message `120`, Screenshot `40`, Chat `120`, URL `300`, General `600`.
- **Layer 1 (per-client IP — active only when proxy trust is verified):** Message `20`, Screenshot `10`, Chat `20`, URL `60`, General `120`.
- **Exceeded response:** HTTP `429 Too Many Requests` with `Retry-After` header (seconds), baseline security headers, `Cache-Control: no-store`, and CORS headers.
- **Trusted proxy defaults:** `RATE_LIMIT_TRUSTED_PROXIES=""` and `RATE_LIMIT_TRUSTED_PROXY_HOPS=0` (`X-Forwarded-For` is **not** trusted by default, and `X-Real-IP` is never trusted). Proxy trust must remain disabled until Render's actual proxy chain is independently verified.
- **Limitation:** Counters are per-process in memory (reset on restart/deploy) and unshared across instances; while proxy trust is disabled, one abusive client exhausting a shared global cap can temporarily cause `429` responses for other users.

## Run Tests

```powershell
python -m unittest discover -s tests -v
```
