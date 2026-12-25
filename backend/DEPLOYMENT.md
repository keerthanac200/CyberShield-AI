# CyberShield AI — Backend Deployment Guide

This guide covers running and deploying the **CyberShield AI** FastAPI backend (`backend/`) on any standard hosting platform or container runtime. No specific cloud provider is assumed.

---

## 1. Backend Prerequisites

- **Python**: `3.14.x` (tested with `Python 3.14.7`)
- **Package manager**: `pip` (with access to PyPI and `https://download.pytorch.org/whl/cpu` for CPU-only PyTorch wheels)
- **System resources**:
  - CPU-only execution works (`OCR_GPU=false`).
  - Plan enough RAM/disk for PyTorch CPU and EasyOCR model weights if screenshot OCR is used in production (weights download on first OCR request unless mounted persistently).
- **Optional**: Docker (if deploying as a container) and a Google Gemini API key + supported model name.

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

Copy `backend/.env.example` to `backend/.env` for local runs, or configure the same variables in your hosting platform's secret/environment manager. **Never commit `.env` or real API keys.**

| Variable | Default | Required? | Purpose |
| :--- | :--- | :--- | :--- |
| `APP_ENV` | `development` | No | Set to `production` in deployed environments. |
| `APP_HOST` | `127.0.0.1` | No | Bind host (`0.0.0.0` in containers/cloud). |
| `APP_PORT` | `8000` | No | Bind port. |
| `PORT` | *(empty)* | No | Optional platform-injected port (takes precedence in Docker `CMD`). |
| `ALLOWED_ORIGINS` | `http://localhost:3000,http://localhost:5173,http://127.0.0.1:3000,http://127.0.0.1:5173` | Recommended in prod | Comma-separated frontend origins allowed by CORS (`*` is ignored). |
| `GEMINI_API_KEY` | *(empty)* | Optional | Google Gemini API key. When omitted, rule-based fallback is used automatically. |
| `GEMINI_MODEL` | *(empty)* | Optional | Supported Gemini model name (required alongside `GEMINI_API_KEY` to enable Gemini). |
| `GEMINI_TIMEOUT_SECONDS` | `20` | No | HTTPX request timeout in seconds, bounded `(0, 120]`. |
| `AI_PROVIDER` | `auto` | No | `auto`, `gemini`, or `rule_based`. |
| `GEMINI_API_BASE_URL` | `https://generativelanguage.googleapis.com/v1beta` | No | Must use HTTPS. |
| `MAX_UPLOAD_SIZE_MB` | `5` | No | Maximum uploaded screenshot size in MB. |
| `OCR_LANGUAGES` | `en` | No | Comma-separated EasyOCR language codes. |
| `OCR_GPU` | `false` | No | Keep `false` on CPU-only deployments. |
| `OCR_MAX_IMAGE_PIXELS` | `25000000` | No | Maximum allowed decoded image pixel count. |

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

> **Note:** Start with 1 worker initially on memory-constrained hosts so EasyOCR's cached Reader is not duplicated across multiple worker processes.

---

## 5. Docker Build and Run Instructions

Files provided:
- `backend/Dockerfile` (`python:3.14-slim`, non-root `appuser`, CPU-only PyTorch wheels, stdlib `HEALTHCHECK`, no OCR weights baked into image)
- `backend/.dockerignore` (excludes `.env`, `.venv`, `.git`, `tests/`, `.EasyOCR/`, caches, and docs)

### Build
```bash
cd backend
docker build -t cybershield-backend:latest .
```

### Run (with rule-based fallback only)
```bash
docker run --rm -p 8000:8000 \
  -e APP_ENV=production \
  -e ALLOWED_ORIGINS="https://your-frontend.example.com" \
  cybershield-backend:latest
```

### Run (with Gemini API key & persistent OCR cache volume)
```bash
docker run --rm -p 8000:8000 \
  -e APP_ENV=production \
  -e GEMINI_API_KEY="YOUR_SECRET_KEY" \
  -e GEMINI_MODEL="YOUR_SUPPORTED_GEMINI_MODEL" \
  -e ALLOWED_ORIGINS="https://your-frontend.example.com" \
  -v cybershield_easyocr_cache:/home/appuser/.EasyOCR \
  cybershield-backend:latest
```

---

## 6. Gemini API Configuration

1. Set both `GEMINI_API_KEY` and a supported `GEMINI_MODEL` in your environment.
2. Do not hardcode keys or pass them in query strings — the backend sends `x-goog-api-key` in the request header.
3. If either variable is unset, or if Gemini times out, rate-limits (`429`), errors (`4xx`/`5xx`), or returns malformed JSON, the centralized AI service automatically falls back to `rule_based` analysis (`is_fallback: true`).
4. Emergency assistance (`GET /api/v1/emergency/{category}`) and incident guidance (`POST /api/v1/incident/what-if-clicked`) are deterministic and never call Gemini.

---

## 7. RapidOCR (ONNX Runtime CPU) Behavior & Peak RSS Measurement

- **Fast startup & zero runtime downloads:** RapidOCR (`rapidocr==3.10.1`) bundles lightweight PP-OCRv6 ONNX models (~30.3 MB total) inside the package — no PyTorch dependency and no runtime weight download spike.
- **Lazy initialization:** Neither `rapidocr` nor `onnxruntime` is imported when FastAPI starts (`ocr_initialized: false` on `/health`).
- **Low-memory defaults** (for 512 MB containers like Render):
  - `OCR_MAX_SIDE_PX=1280` (downscale-only LANCZOS resize)
  - `OCR_USE_CLS=false` (skips angle classifier on upright screenshots)
  - `OCR_INTRA_OP_THREADS=1`, `OCR_INTER_OP_THREADS=1`, `enable_cpu_mem_arena=False`
  - `OCR_MAX_CONCURRENCY=1` (strict single-request inference)
  - `OCR_WARMUP_ON_STARTUP=false`

### Measuring Peak RSS on Linux / Render
Windows Working Set measurements are **not** equivalent to Linux container RSS. On Render/Linux, measure true peak RSS directly:

```bash
python -c "import asyncio, resource; from app.services.ocr_service import extract_text_from_image; img = open('sample.png', 'rb').read(); print('before_mb:', resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024); txt = asyncio.run(extract_text_from_image(img)); print('after_peak_mb:', resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024, 'chars:', len(txt))"
```

---

## 8. CORS Configuration

- Set `ALLOWED_ORIGINS` to the exact comma-separated frontend origin(s) in production (for example: `https://cybershield.example.com`).
- Wildcard `*` is explicitly ignored by the backend for security.
- Allowed methods are `GET`, `POST`, `OPTIONS`; allowed headers are `Content-Type`, `Accept`; `allow_credentials` is `false`.

---

## 9. Health-Check Endpoint

`GET /health`

Example response (`200 OK`):
```json
{
  "status": "ok",
  "service": "CyberShield AI",
  "version": "1.0.0",
  "ai_provider_configured": false,
  "ocr_initialized": false
}
```

- `status: "ok"` confirms the FastAPI process is alive and serving requests.
- `ai_provider_configured` reports only whether both `GEMINI_API_KEY` and `GEMINI_MODEL` are present (**no key, model name, or network call**).
- `ocr_initialized` reports whether the lazy EasyOCR Reader has been loaded (**never triggers EasyOCR import or weight downloads**).

---

## 10. Deployment Security Considerations

- Run behind HTTPS (reverse proxy or platform TLS termination).
- Keep `debug=False` (enforced in `app/main.py`) and never enable `--reload` in production.
- Never bake `.env` or API keys into Docker images; inject secrets through the platform's secret manager.
- Run as non-root user (`appuser` in `Dockerfile`).
- Uploaded screenshots stay strictly in memory and are never persisted or executed.
- Do not log raw user messages, OCR text, incident `details`, API keys, or request headers.
- Set `ALLOWED_ORIGINS` to your deployed frontend origin(s) only.
- Note that no user authentication or rate limiting is implemented in MVP v1 — consider adding reverse-proxy rate limiting before exposing the API publicly.

---

## 11. Troubleshooting Common Startup Problems

| Symptom | Likely Cause | Fix |
| :--- | :--- | :--- |
| `pip install` cannot find `torch==2.16.0+cpu` | Missing PyTorch CPU index URL | Install using `pip install -r requirements.txt` (includes `--extra-index-url https://download.pytorch.org/whl/cpu`). |
| `503` on first `POST /api/v1/analyze/screenshot` | EasyOCR failed to download or load weights (offline host or read-only home dir) | Allow outbound download once or mount pre-populated writable volume at `/home/appuser/.EasyOCR`. |
| First screenshot request is slow | Expected one-time lazy import + model loading | Subsequent requests reuse the cached Reader. |
| Browser reports CORS error | Frontend origin not in `ALLOWED_ORIGINS` | Add the exact scheme/host/port (no trailing slash) to `ALLOWED_ORIGINS` and restart. |
| Message analyzer returns `analysis_provider: "rule_based"`, `is_fallback: true` | `GEMINI_API_KEY` or `GEMINI_MODEL` missing, invalid, rate-limited, or timed out | Verify both variables in your environment and confirm outbound HTTPS access to `GEMINI_API_BASE_URL`. |
| Port already in use | Another process bound to port `8000` | Stop the other process or pass a different `--port` / `PORT`. |

---

## Frontend Integration Handoff Note (For Bhuvana — Integration Pending)

Frontend development is still in progress on `frontend-bhuvana`. **Do not merge or assume integration is complete yet.** When Bhuvana is ready to connect the frontend to the backend:

1. Use [API_CONTRACT.md](API_CONTRACT.md) (and live `GET /docs` / `GET /openapi.json`) as the single source of truth for all 6 endpoints, enums, upload format, and error shapes.
2. Add the frontend's local dev URL (default already supports `http://localhost:3000`, `http://localhost:5173`, `http://127.0.0.1:3000`, `http://127.0.0.1:5173`) to `ALLOWED_ORIGINS` if it runs on another port.
3. For `POST /api/v1/analyze/screenshot`, send `multipart/form-data` with field name `file` (JPG, JPEG, or PNG, ≤ 5 MB) and handle `risk_level: null` cleanly when no text could be read.
4. Display the returned `disclaimer` for all analysis and guidance responses, and never prompt users for passwords, OTPs, PINs, CVVs, or full card details.
5. Backend testing without a Gemini API key works out of the box via rule-based fallback (`POST /api/v1/analyze/message`) and deterministic rules (`GET /api/v1/emergency/{category}`, `POST /api/v1/incident/what-if-clicked`).
