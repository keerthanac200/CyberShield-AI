# CyberShield AI – AI-Powered Cyber Safety Platform

![Frontend: React 19](https://img.shields.io/badge/Frontend-React%2019-61DAFB?style=flat-square&logo=react&logoColor=white)
![Build: Vite 8](https://img.shields.io/badge/Build-Vite%208-646CFF?style=flat-square&logo=vite&logoColor=white)
![Styling: Tailwind CSS 4](https://img.shields.io/badge/Styling-Tailwind%20CSS%204-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Backend: FastAPI](https://img.shields.io/badge/Backend-FastAPI%200.168-009688?style=flat-square&logo=fastapi&logoColor=white)
![Python: 3.14](https://img.shields.io/badge/Python-3.14-3776AB?style=flat-square&logo=python&logoColor=white)
![OCR: RapidOCR](https://img.shields.io/badge/OCR-RapidOCR%20%28ONNX%20CPU%29-0F172A?style=flat-square)

**CyberShield AI** is a web-based cyber safety platform designed to help users evaluate suspicious messages and screenshots, understand potential phishing or fraud indicators, and access immediate, verified incident-response guidance.

- **Live Frontend:** https://cybershield-ai-frontend-two.vercel.app/
- **Live Backend API:** https://cybershield-ai-1w3o.onrender.com
- **API Swagger Docs:** https://cybershield-ai-1w3o.onrender.com/docs
- **Health Check:** https://cybershield-ai-1w3o.onrender.com/health
- **Repository:** https://github.com/keerthanac200/CyberShield-AI

> **Branch Layout Note:** In this repository, active frontend and backend code live on separate feature branches (`frontend-bhuvana` for `frontend/` and `backend-keerthana` for `backend/`). The `main` branch currently contains only the initial folder structure. See [Installation and Local Setup](#installation-and-local-setup) for running both locally.

---

## Project Overview

Online scams, phishing links, UPI fraud, fake job offers, and OTP social-engineering attacks commonly reach users as short text messages or screenshots shared across SMS, WhatsApp, email, and social platforms. When someone receives a suspicious message—or clicks a link by mistake—it is often difficult to assess the risk quickly and find reliable official reporting channels.

### Problem It Solves
- Reduces guesswork when evaluating suspicious messages and screenshots.
- Surfaces concrete red flags and recommended safety steps instead of vague warnings.
- Connects users directly to verified official Indian cybercrime reporting resources during active incidents.

### Main Objectives
1. Analyze suspicious text messages and screenshot images for phishing, fraud, and social-engineering indicators.
2. Provide explainable risk classifications (`low`, `medium`, `high`, `critical`), numerical risk scores (`0–100`), suspicious indicators, and actionable recommendations.
3. Maintain service reliability by combining Google Gemini AI analysis with an automatic local rule-based fallback engine.
4. Offer deterministic, prioritized emergency and post-click recovery guidance backed by verified official Indian reporting channels.
5. Clearly distinguish live API-powered features from static dashboard demo components.

---

## Features

### Live API-Powered Features
- **AI-Powered Phishing Message Analysis** (`POST /api/v1/analyze/message`): Evaluates suspicious SMS, WhatsApp, email, job offer, or link text (1–5,000 characters) and returns structured risk assessments.
- **Screenshot Scam Detection with OCR** (`POST /api/v1/analyze/screenshot`): Accepts JPG, JPEG, or PNG screenshots (up to 5 MB), validates file extensions, MIME types, and header magic bytes strictly in memory, extracts text using **RapidOCR (ONNX Runtime CPU)**, and routes extracted text into the same risk-analysis pipeline. If insufficient text is extracted, the API explicitly returns `risk_level: null` instead of falsely marking the image safe.
- **Gemini-Powered Risk Analysis with Rule-Based Fallback**: Uses the Google Gemini REST API (via HTTPX with bounded retries, timeouts, and strict Pydantic schema validation). When `GEMINI_API_KEY` or `GEMINI_MODEL` is unset, or if the provider times out, rate-limits, or returns invalid output, the backend automatically falls back to a local explainable regex-based engine (`rule_engine.py`).
- **Risk Scores and Threat Indicators**: Every analysis response includes a `risk_level` (`low`, `medium`, `high`, `critical`), `risk_score` (`0–100`), `suspicious_indicators`, `explanation`, `recommended_actions`, `analysis_provider` (`gemini` or `rule_based`), `is_fallback` flag, and a probabilistic-analysis disclaimer.
- **Emergency Assistance** (`GET /api/v1/emergency/{category}`): Provides structured, category-specific immediate and recommended actions across 8 cybercrime categories (`financial_fraud`, `phishing`, `otp_shared`, `account_hacked`, `identity_theft`, `online_shopping_scam`, `cyberbullying`, `suspicious_app`).
- **Incident-Specific Safety Recommendations** (`POST /api/v1/incident/what-if-clicked`): Deterministic "What If I Already Clicked?" workflow covering 10 incident types (`clicked_link`, `entered_personal_info`, `shared_password`, `shared_otp`, `shared_bank_details`, `downloaded_file`, `downloaded_app`, `granted_remote_access`, `transferred_money`, `unsure`) combined with optional context flags (money lost, credentials entered, sensitive info entered, app installed, remote access granted). Does not call external AI.
- **Official Indian Cybercrime Reporting Resources**: Verified national references included in emergency and incident responses:
  - **National Cyber Crime Helpline (India):** `1930`
  - **National Cyber Crime Reporting Portal:** https://cybercrime.gov.in/
- **Shared Local Profile Settings Synchronization**: Preferences saved on the Settings page (`Display Name`, `Role Label`, and other UI preferences) persist in `localStorage` under `cybershield_stage32_local_settings` and synchronize immediately across Settings, the Dashboard welcome heading, and the Topbar profile display (including cross-tab `storage` updates). Defaults fall back to `Alex` and `Demo Analyst`.

---

## Technology Stack

### Frontend (`frontend-bhuvana` branch — `frontend/package.json`)
| Layer | Technology | Version |
| :--- | :--- | :--- |
| UI Library | React / React DOM | `^19.3.1` |
| Build Tool & Dev Server | Vite | `^8.4.6` |
| Styling | Tailwind CSS (`@tailwindcss/vite`) | `^4.3.5` |
| Routing | React Router DOM | `^7.18.8` |
| Icons | Lucide React | `^1.96.0` |
| HTTP Client | Browser Fetch API (via centralized `apiClient.js`) | Native |

### Backend (`backend-keerthana` branch — `backend/requirements.txt`)
| Layer | Technology | Version |
| :--- | :--- | :--- |
| Runtime | Python (`python:3.14-slim` in Docker) | `3.14.7` (tested) |
| Web Framework | FastAPI | `0.168.4` |
| ASGI Server | Uvicorn | `0.58.0` |
| Validation & Schemas | Pydantic | `2.14.4` |
| Async HTTP Client | HTTPX | `0.29.0` |
| Env Loading | python-dotenv | `1.2.4` |
| Multipart Uploads | python-multipart | `0.0.37` |
| OCR Engine | RapidOCR (bundled PP-OCRv6 models) | `3.10.1` |
| Inference Runtime | ONNX Runtime (CPU) | `1.32.0` |
| Image Processing | Pillow / OpenCV Headless / NumPy | `13.0.0` / `5.1.0.95` / `2.5.5` |
| AI Integration | Google Gemini REST API (`generativelanguage.googleapis.com/v1beta`) | REST via HTTPX |
| Fallback Engine | Weighted Regex Rule Engine (`rule_engine.py`) | Local |

### Deployment & Containerization
| Component | Platform |
| :--- | :--- |
| Frontend Hosting | Vercel |
| Backend Hosting | Render (Docker container) |
| Container Base Image | `python:3.14-slim` (non-root `appuser`, CPU-only ONNX Runtime) |

---

## System Architecture

The platform separates the React/Vite single-page frontend from the stateless FastAPI backend API.

### Request Flow
1. **User** enters a suspicious message, uploads a screenshot, selects an emergency category, or submits a post-click incident form.
2. **React/Vite Frontend** validates inputs locally (length, file extension, MIME type, 5 MB limit) and sends requests via the centralized service layer (`src/services/cybershieldApi.js`).
3. **FastAPI Backend** enforces CORS restrictions, validates payloads with Pydantic and binary image headers with Pillow/magic bytes, and routes requests to the appropriate service.
4. **RapidOCR (for screenshots)** lazily loads bundled ONNX PP-OCRv6 models on CPU (`enable_cpu_mem_arena=False`, bounded concurrency), resizes oversized images while preserving aspect ratio (default max side `1280 px`), extracts text strictly in memory, and releases buffers.
5. **Gemini AI Analysis** sends untrusted message/OCR text delimited in `<UNTRUSTED_MESSAGE>` tags to the configured Gemini model with prompt-injection-resistant system instructions and strict JSON validation. If Gemini is unavailable or unconfigured, the backend transparently falls back to the **Rule-Based Engine**.
6. **Risk Assessment and Recommendations** are normalized into a consistent response schema containing `risk_level`, `risk_score`, `suspicious_indicators`, `explanation`, `recommended_actions`, provider metadata, and an uncertainty disclaimer.
7. **Frontend Results** render the assessment, extracted OCR text, provider/fallback badges, verified reporting contacts (`1930` and `cybercrime.gov.in`), and recovery checklists.

Emergency Assistance and "What If I Already Clicked?" bypass external AI and OCR completely, returning deterministic responses from verified local JSON/rules.

```mermaid
flowchart LR
    U["User"] --> FE["React / Vite Frontend (Vercel)"]
    FE --> API["FastAPI Backend (Render)"]
    API --> OCR["RapidOCR + ONNX Runtime CPU (Screenshots)"]
    API --> AI["Centralized AI Service"]
    OCR --> AI
    AI --> GEM["Google Gemini API"]
    AI -. "Automatic fallback" .-> RULE["Rule-Based Engine"]
    GEM --> RES["Risk Assessment & Recommendations"]
    RULE --> RES
    RES --> FE
    API --> EMG["Emergency Contacts Data (India)"]
    API --> INC["Deterministic Incident Guidance"]
    EMG --> FE
    INC --> FE
```

---

## Project Structure

Because active frontend and backend implementations reside on separate branches, the actual file tree is shown per branch.

### Repository Root (`main` branch)
```text
CyberShield-AI/
├── README.md
├── backend/
│   └── .gitkeep
├── docs/
│   └── .gitkeep
└── frontend/
    └── .gitkeep
```

### Frontend (`frontend-bhuvana` branch)
```text
frontend/
├── .env.example
├── .gitignore
├── index.html
├── package.json
├── package-lock.json
├── README.md
├── vite.config.js
├── public/
│   └── favicon.svg
└── src/
    ├── App.jsx
    ├── index.css
    ├── main.jsx
    ├── components/
    │   ├── AlertsTable.jsx
    │   ├── AnalysisResultCard.jsx
    │   ├── BackendStatusBadge.jsx
    │   ├── DemoBadge.jsx
    │   ├── MessageAnalyzerPanel.jsx
    │   ├── OfficialResourcesList.jsx
    │   ├── PageHeaderBanner.jsx
    │   ├── ScreenshotAnalyzerPanel.jsx
    │   ├── SectionCard.jsx
    │   ├── Sidebar.jsx
    │   ├── StatCard.jsx
    │   ├── StatePanel.jsx
    │   ├── ThreatActivityChart.jsx
    │   ├── ThreatBreakdownCard.jsx
    │   ├── Topbar.jsx
    │   ├── ViewStateToggle.jsx
    │   └── WhatIfClickedPanel.jsx
    ├── context/
    │   ├── BackendStatusContext.jsx
    │   └── LocalSettingsContext.jsx
    ├── data/
    │   ├── dashboardData.js
    │   └── pagesData.js
    ├── hooks/
    │   ├── useBackendHealth.js
    │   └── useLocalSettings.js
    ├── layouts/
    │   └── MainLayout.jsx
    ├── pages/
    │   ├── DashboardPage.jsx
    │   ├── EmergencyAssistancePage.jsx
    │   ├── NotFoundPage.jsx
    │   ├── ReportsPage.jsx
    │   ├── SecurityAnalysisPage.jsx
    │   ├── SettingsPage.jsx
    │   └── ThreatDetectionPage.jsx
    ├── routes/
    │   └── AppRoutes.jsx
    └── services/
        ├── apiClient.js
        ├── apiConstants.js
        └── cybershieldApi.js
```

### Backend (`backend-keerthana` branch)
```text
backend/
├── .dockerignore
├── .env.example
├── .gitignore
├── API_CONTRACT.md
├── DEPLOYMENT.md
├── Dockerfile
├── README.md
├── requirements.txt
├── app/
│   ├── __init__.py
│   ├── main.py
│   ├── api/
│   │   ├── __init__.py
│   │   └── routes/
│   │       ├── __init__.py
│   │       ├── emergency.py
│   │       ├── incident.py
│   │       ├── message.py
│   │       └── screenshot.py
│   ├── data/
│   │   └── emergency_contacts.json
│   ├── models/
│   │   ├── __init__.py
│   │   └── schemas.py
│   ├── services/
│   │   ├── __init__.py
│   │   ├── ai_service.py
│   │   ├── emergency_service.py
│   │   ├── gemini_service.py
│   │   ├── incident_service.py
│   │   ├── ocr_service.py
│   │   └── rule_engine.py
│   └── utils/
│       ├── __init__.py
│       ├── security.py
│       └── validators.py
└── tests/
    ├── test_ai_service.py
    ├── test_api_v1.py
    ├── test_emergency_incident.py
    ├── test_main.py
    └── test_ocr_service.py
```

---

## Installation and Local Setup

### Prerequisites
- **Git**
- **Node.js** (v18+ or current LTS recommended) and **npm**
- **Python** `3.14.x` (tested with `3.14.7`) and **pip**
- Optional: **Docker** (for containerized backend execution)
- Optional: A **Google Gemini API key** and supported model name (without them, message and screenshot analysis still work via the rule-based fallback engine)

### 1. Clone the Repository
```bash
git clone https://github.com/keerthanac200/CyberShield-AI.git
cd CyberShield-AI
```

### 2. Backend Setup (`backend-keerthana` branch)
Check out `backend-keerthana` (or use a separate git worktree if running both branches simultaneously):

```bash
git checkout backend-keerthana
cd backend
```

**Windows (PowerShell):**
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

**macOS / Linux:**
```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Local backend URLs:
- API Root: `http://127.0.0.1:8000/`
- Health Check: `http://127.0.0.1:8000/health`
- Swagger UI: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`

Run backend unit tests:
```bash
python -m unittest discover -s tests -v
```

Optional Docker run (from `backend/`):
```bash
docker build -t cybershield-backend .
docker run --rm -p 8000:8000 --env-file .env cybershield-backend
```

### 3. Frontend Setup (`frontend-bhuvana` branch)
Check out `frontend-bhuvana` (in a second terminal/worktree if running alongside the local backend):

```bash
git checkout frontend-bhuvana
cd frontend
npm install
```

To point the frontend at your local backend, copy `.env.example` to `.env` and set `VITE_API_BASE_URL=http://127.0.0.1:8000`:

**Windows (PowerShell):**
```powershell
Copy-Item .env.example .env
```

**macOS / Linux:**
```bash
cp .env.example .env
```

Start the development server (default `http://localhost:5173/`):
```bash
npm run dev
```

Build and preview for production:
```bash
npm run build
npm run preview
```

*(Note: No automated frontend test script is configured in `frontend/package.json`.)*

---

## Environment Variables

Copy the respective `.env.example` file to `.env` locally or configure variables in your hosting platform's secret manager. Never commit `.env` files or real credentials.

### Frontend (`frontend/.env.example`)
| Variable | Default / Example | Required | Description |
| :--- | :--- | :--- | :--- |
| `VITE_API_BASE_URL` | `https://cybershield-ai-1w3o.onrender.com` | No | Backend API base URL. Set to `http://127.0.0.1:8000` for local backend development. |

### Backend (`backend/.env.example`)
| Variable | Default | Required | Description |
| :--- | :--- | :--- | :--- |
| `APP_ENV` | `development` | No | Runtime environment (`production` when deployed). |
| `APP_HOST` | `127.0.0.1` | No | Bind host (`0.0.0.0` in Docker/cloud). |
| `APP_PORT` | `8000` | No | Bind port. |
| `PORT` | *(empty)* | No | Optional platform-injected port (takes precedence in Docker `CMD`). |
| `ALLOWED_ORIGINS` | `http://localhost:3000,http://localhost:5173,http://127.0.0.1:3000,http://127.0.0.1:5173` | Recommended in prod | Comma-separated CORS-allowed frontend origins (`*` is explicitly ignored). |
| `GEMINI_API_KEY` | `<your-gemini-api-key>` | Optional | Google Gemini API key. If omitted, rule-based fallback runs automatically. |
| `GEMINI_MODEL` | `<supported-gemini-model>` | Optional | Supported Gemini model ID (required alongside `GEMINI_API_KEY`). |
| `GEMINI_API_BASE_URL` | `https://generativelanguage.googleapis.com/v1beta` | No | Gemini REST API base URL. |
| `GEMINI_TIMEOUT_SECONDS` | `12` | No | Request timeout setting for Gemini API calls. |
| `GEMINI_CONNECT_TIMEOUT_SECONDS` | `5` | No | TCP/TLS connect timeout in seconds. |
| `GEMINI_READ_TIMEOUT_SECONDS` | `12` | No | Response read timeout in seconds. |
| `GEMINI_MAX_TOTAL_TIMEOUT_SECONDS` | `25` | No | Total timeout budget across retries. |
| `GEMINI_MAX_RETRIES` | `2` | No | Maximum retries for retryable statuses (`429`, `503`). |
| `GEMINI_RETRY_BASE_SECONDS` | `0.5` | No | Base backoff delay in seconds. |
| `GEMINI_RETRY_MAX_SECONDS` | `4.0` | No | Maximum backoff delay in seconds. |
| `GEMINI_MAX_OUTPUT_TOKENS` | `1024` | No | Maximum token limit for Gemini output. |
| `GEMINI_THINKING_LEVEL` | *(empty)* | No | Optional thinking level for supported Gemini 3.x models (`MINIMAL`, `LOW`, `MEDIUM`, `HIGH`). |
| `AI_PROVIDER` | `auto` | No | Provider selection (`auto`, `gemini`, or `rule_based`). |
| `MAX_UPLOAD_SIZE_MB` | `5` | No | Maximum allowed screenshot upload size in MB. |
| `OCR_LANGUAGES` | `en` | No | Comma-separated OCR language codes. |
| `OCR_GPU` | `false` | No | GPU flag (kept `false` for CPU-only execution). |
| `OCR_MAX_IMAGE_PIXELS` | `25000000` | No | Maximum decoded pixel count guard. |
| `OCR_MAX_SIDE_PX` | `1280` | No | Downscales larger images before OCR (never upscales small images). |
| `OCR_USE_CLS` | `false` | No | Angle classifier toggle (disabled by default to lower RAM). |
| `OCR_INTRA_OP_THREADS` | `1` | No | ONNX Runtime CPU intra-op thread limit. |
| `OCR_INTER_OP_THREADS` | `1` | No | ONNX Runtime CPU inter-op thread limit. |
| `OCR_MAX_CONCURRENCY` | `1` | No | Maximum concurrent OCR inference calls. |
| `OCR_WARMUP_ON_STARTUP` | `false` | No | Pre-loads RapidOCR at startup only when explicitly enabled. |

---

## API Documentation

Interactive OpenAPI documentation for the deployed backend is available at:
- **Swagger UI:** https://cybershield-ai-1w3o.onrender.com/docs

The full request/response schema contract is maintained in `backend/API_CONTRACT.md` on the `backend-keerthana` branch.

### Endpoints Summary
| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/` | Service welcome and running status. |
| `GET` | `/health` | Process liveness check returning `status`, `service`, `version`, `ai_provider_configured`, and `ocr_initialized` (exposes no secrets and triggers no AI/OCR calls). |
| `POST` | `/api/v1/analyze/message` | Accepts `{ "message": "..." }` (1–5,000 chars); returns risk level, risk score, suspicious indicators, explanation, recommended actions, provider, fallback flag, and disclaimer. |
| `POST` | `/api/v1/analyze/screenshot` | Accepts `multipart/form-data` with field `file` (`.jpg`, `.jpeg`, `.png`, up to 5 MB); extracts text via RapidOCR and returns OCR text plus risk analysis (or `risk_level: null` when unreadable). |
| `GET` | `/api/v1/emergency/{category}` | Returns verified Indian emergency contacts (`1930`, `cybercrime.gov.in`), severity, immediate actions, and recommended actions for one of 8 supported categories. |
| `POST` | `/api/v1/incident/what-if-clicked` | Accepts `incident_type` and optional context flags/details (up to 2,000 chars); returns deterministic prioritized recovery steps without calling external AI. |

---

## Deployment

| Component | URL | Notes |
| :--- | :--- | :--- |
| Frontend (Vercel) | https://cybershield-ai-frontend-two.vercel.app/ | Static Vite production bundle (`frontend/dist/`) configured via `VITE_API_BASE_URL`. |
| Backend (Render) | https://cybershield-ai-1w3o.onrender.com | Containerized FastAPI service built from `backend/Dockerfile` (`python:3.14-slim`). |
| Health Check | https://cybershield-ai-1w3o.onrender.com/health | Lightweight probe; verifies process health without loading OCR or calling Gemini. |
| Swagger Docs | https://cybershield-ai-1w3o.onrender.com/docs | Live interactive API reference. |

### Deployment Architecture Notes
- **Decoupled Hosting:** The React/Vite SPA is served globally from Vercel and communicates over HTTPS with the FastAPI API running in Docker on Render.
- **CORS Policy:** The backend allows only explicitly configured origins via `ALLOWED_ORIGINS` (wildcard `*` is ignored), restricts methods to `GET`, `POST`, and `OPTIONS`, and sets `allow_credentials=False`.
- **Low-Memory OCR Design:** OCR was migrated from EasyOCR/PyTorch to **RapidOCR + ONNX Runtime CPU** with bundled PP-OCRv6 models, eliminating PyTorch overhead and runtime model downloads. RapidOCR initializes lazily on the first screenshot request with single-threaded ONNX limits and `OCR_MAX_CONCURRENCY=1`.
- **Cold Starts & Timeouts:** On sleeping/free-tier hosting, the first request after inactivity (or the first screenshot OCR scan) may take longer. The frontend API client enforces dedicated timeouts (`15s` health, `30s` message, `60s` screenshot, `20s` emergency/incident).
- **Security Posture:** `debug=False`, non-root container execution (`appuser`), in-memory screenshot processing (never saved or executed), filename sanitization, magic-byte validation, and generic `500` error responses.

> **Important Note:** Automated scam analysis is probabilistic and cannot guarantee that any message or screenshot is safe or fraudulent. MVP v1 does not include user authentication or application-level rate limiting. Never submit passwords, OTPs, PINs, CVVs, or full card numbers.

---

## Implementation Status

The platform explicitly labels live backend features separately from static demonstration UI panels.

### Live Implemented
- Gemini-powered message analysis (`POST /api/v1/analyze/message`).
- RapidOCR screenshot scanning (`POST /api/v1/analyze/screenshot`).
- Gemini-powered screenshot risk analysis (with automatic rule-based fallback).
- Live backend health check status indicator (`GET /health`).
- Emergency guidance across 8 categories (`GET /api/v1/emergency/{category}`).
- Incident-specific safety recommendations ("What If I Already Clicked?", `POST /api/v1/incident/what-if-clicked`).
- Official Indian cybercrime reporting resources (`1930` and `https://cybercrime.gov.in/`).
- Shared local profile settings synchronization (`localStorage` key `cybershield_stage32_local_settings` across Settings, Dashboard, and Topbar).

### Demo / Not Yet Implemented
- Live threat monitoring and sensor feeds (Dashboard KPIs, Threat Activity chart, category breakdown, and Threat Detection queue use static demo data).
- Automated threat containment.
- Actual report generation and downloads (Reports page displays static placeholder entries with export disabled).
- Backend authentication.
- Backend-synchronized user preferences (Settings persist locally in the browser only).

---

## Team Contributions

| Member | Responsibility |
| :--- | :--- |
| **Keerthana C** | Backend Development |
| **Bhuvana** | Frontend Development |
| **Aishwarya C** | Documentation and Reports |
| **Kavitha M** | Documentation and PPT |

---

## Future Enhancements

- Consolidate `frontend-bhuvana` and `backend-keerthana` into `main` for unified single-branch builds and CI.
- Add user authentication, role-based access control, and database-backed user preference syncing.
- Integrate real-time threat-intelligence feeds, URL reputation checks, and live monitoring telemetry.
- Implement server-side report generation with downloadable PDF/CSV exports and audit history.
- Add application-level / reverse-proxy rate limiting and observability metrics.
- Expand OCR and UI localization support beyond English.
- Add automated frontend unit/component and end-to-end tests alongside the existing backend `unittest` suite.

---

## License

No `LICENSE` file is currently present in this repository. All rights remain with the project authors until a license is formally added.
