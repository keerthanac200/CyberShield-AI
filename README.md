# CyberShield AI – Intelligent Cyber Threat Detection and Protection Platform

![Frontend: React 19](https://img.shields.io/badge/Frontend-React%2019-61DAFB?style=flat-square&logo=react&logoColor=white)
![Build: Vite 8](https://img.shields.io/badge/Build-Vite%208-646CFF?style=flat-square&logo=vite&logoColor=white)
![Styling: Tailwind CSS 4](https://img.shields.io/badge/Styling-Tailwind%20CSS%204-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Backend: FastAPI 0.168](https://img.shields.io/badge/Backend-FastAPI%200.168-009688?style=flat-square&logo=fastapi&logoColor=white)
![Python: 3.14](https://img.shields.io/badge/Python-3.14-3776AB?style=flat-square&logo=python&logoColor=white)
![Database: Neon PostgreSQL](https://img.shields.io/badge/Database-Neon%20PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![OCR: RapidOCR](https://img.shields.io/badge/OCR-RapidOCR%20%28ONNX%20CPU%29-0F172A?style=flat-square)
![Android: Kotlin & Compose](https://img.shields.io/badge/Android-Kotlin%20%26%20Compose-7F52FF?style=flat-square&logo=kotlin&logoColor=white)

CyberShield AI is a privacy-conscious cyber safety platform designed to help users identify phishing attempts, suspicious URLs, scam messages, fraudulent screenshots, and student-targeted digital scams before harm occurs. It combines deterministic rule-based heuristics, multilingual script detection, on-server OCR, optional Google Gemini AI analysis, and verified Indian cybercrime response guidance behind a hardened FastAPI backend.

- **Repository:** https://github.com/keerthanac200/CyberShield-AI
- **Live Web Application:** https://cybershield-ai-frontend-two.vercel.app
- **Production Backend API:** https://cybershield-ai-1w3o.onrender.com
- **API Swagger Docs:** https://cybershield-ai-1w3o.onrender.com/docs
- **Backend Health Check:** https://cybershield-ai-1w3o.onrender.com/health

---

## Table of Contents

- [Introduction & Problem Statement](#introduction--problem-statement)
- [Project Overview](#project-overview)
- [Web Application Features](#web-application-features)
- [Android Security Browser Features](#android-security-browser-features)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [Backend API Documentation](#backend-api-documentation)
- [Authentication & Security Architecture](#authentication--security-architecture)
- [Database Architecture](#database-architecture)
- [Installation & Setup](#installation--setup)
- [Deployment Information](#deployment-information)
- [Project Directory Structure](#project-directory-structure)
- [Testing & Validation](#testing--validation)
- [Known Limitations](#known-limitations)
- [Future Enhancements](#future-enhancements)
- [Team Contributions](#team-contributions)
- [Screenshots](#screenshots)
- [Demonstration Guide](#demonstration-guide)
- [License](#license)

---

## Introduction & Problem Statement

Everyday users—especially college students, first-time digital payment users, and multilingual communities—are increasingly targeted by SMS phishing, WhatsApp forwards, spoofed login links, fake internship/scholarship notices, fraudulent UPI collect requests, and malicious APK downloads. Conventional spam filters often miss region-specific wording, Romanised or code-mixed Indian language messages, and screenshot-based scams that hide text inside images.

### Solution & Objectives

CyberShield AI provides accessible, explainable, and privacy-first threat checks without requiring personal accounts, passwords, or phone numbers:

1. **Detect threats across multiple input types:** text messages, uploaded screenshots (via OCR), and URLs.
2. **Support regional & student-focused scams:** native and Romanised English, Kannada, Hindi, Tamil, and Telugu messages, plus college-specific scam intelligence rules.
3. **Protect browsing on Android:** a separate hardened Security Browser that scans URLs before loading and verifies downloads.
4. **Guide users after exposure:** verified Indian cybercrime resources (`1930` helpline and `cybercrime.gov.in`) and structured *What If I Already Clicked?* recovery steps.
5. **Preserve user privacy:** anonymous server-minted installation identities, pre-persistence redaction of sensitive data, no raw screenshot storage, and strict report isolation.

### Target Users

- College students encountering internship, placement, scholarship, exam, and fee-payment messages.
- General internet and UPI users evaluating suspicious SMS, WhatsApp, email, screenshot, or link content.
- Multilingual users in India communicating in English, Kannada, Hindi, Tamil, Telugu, or mixed scripts.
- Academic evaluators and security reviewers inspecting end-to-end full-stack and mobile security engineering.

### Key Differentiators

- **Two dedicated clients, one shared API:** a React web platform and a standalone Kotlin/Jetpack Compose Android Security Browser.
- **Zero-PII installation authentication:** HMAC-SHA256 signed short-lived access tokens and single-use rotating refresh tokens stored only as SHA-256 hashes.
- **Hybrid detection with safe fallback:** deterministic heuristics and static URL inspection run even when Google Gemini is unavailable, and AI cannot downgrade deterministic safety blocks.
- **SSRF-free URL analysis:** submitted links are inspected statically without making outbound requests to unknown destinations.

---

## Project Overview

CyberShield AI consists of **two separate client applications** communicating over HTTPS with one shared FastAPI backend:

| Component | Platform & Stack | Primary Responsibility | Primary Branch |
| :--- | :--- | :--- | :--- |
| **CyberShield AI Web Application** | React 19 + Vite + Tailwind CSS | Interactive scam analyzers (message, screenshot OCR, URL, regional, college), AI Safety Chatbot, saved reports, Threat Detection view, emergency/incident guidance, Privacy Centre, and local settings | `frontend-bhuvana` |
| **CyberShield AI Android Security Browser** | Kotlin + Jetpack Compose + hardened Android WebView | Standalone mobile browser with pre-navigation URL scanning, `ALLOW`/`WARN`/`BLOCK` enforcement, redirect-safe downloads, Keystore-encrypted auth, browsing history reports, AI Safety Assistant, and Privacy Centre | `backend-keerthana` |
| **Shared Backend API & Data Layer** | Python 3.14 + FastAPI + Neon PostgreSQL | Authentication, analysis engines, RapidOCR, Google Gemini integration, redaction, rate limiting, emergency/incident guidance, and installation-scoped report persistence | `backend-keerthana` |

> Note on repository state: At the time of this documentation update, `main` holds the security audit workflows and root documentation, `frontend-bhuvana` (`3c3b9a4`) holds the deployed web frontend, and `backend-keerthana` (`c022cc7`) holds the deployed backend and Android Security Browser.

---

## Web Application Features

The React web application (`frontend/`) exposes the following routes (`frontend/src/routes/AppRoutes.jsx`):

### Dashboard (`/`)
- Displays live backend connectivity and version from `GET /health`.
- Shows **Total Saved Reports** and **Average Risk Score** from backend report/summary APIs.
- Reports analysis engine status (`Gemini AI Ready` or `Rule-Based Mode`, plus OCR initialization state).
- Lists quick-access tool cards and recent saved reports.
- KPI card subtitles wrap naturally (`leading-snug`) across desktop (`1280×800`, `1440×900`) and mobile (`390×844`) viewports without ellipsis truncation.

### Message Scam Detection (`/security-analysis`)
- Submits suspicious SMS, WhatsApp, or email text (`1–5,000` characters) to `POST /api/v1/analyze/message`.
- Displays risk level (`low`, `medium`, `high`, `critical`), numeric risk score (`0–100`), suspicious indicators, structured explanation, recommended actions, detected language, analysis provider (`gemini` or `rule_based`), `is_fallback` flag, and uncertainty disclaimer.

### Screenshot Scam Detection (`/security-analysis?tab=screenshot`)
- Accepts `.jpg`, `.jpeg`, and `.png` uploads up to `5 MB` with client-side and server-side extension, MIME type, and file header magic-byte validation strictly in memory.
- Extracts text on the backend via **RapidOCR + ONNX Runtime CPU** (no raw image bytes are persisted or sent to Gemini) and analyzes extracted text for scam indicators. If insufficient text is extracted, the API explicitly returns `risk_level: null` rather than falsely marking the image safe.

### URL Scam Analyzer (`/url-analyzer`)
- Inspects suspicious links via `POST /api/v1/analyze/url` **without opening or fetching** the submitted URL (zero SSRF exposure).
- Detects suspicious schemes (e.g., `javascript:`, `file:`), malformed URLs, URL shorteners, suspicious TLDs, lookalike/IP hosts, and phishing patterns.
- Returns `url_action` (`allow`, `warn`, `block`), risk score, indicators, and recommended actions.

### Regional Language Scam Detection (`/regional-scam-detection`)
- Dedicated UI supporting optional language hints (`en`, `kn`, `hi`, `ta`, `te`) or **Auto-detect** mode.
- Backend `language_detector.py` uses Python stdlib (`unicodedata` and `re`) to classify:
  - **English** (`en`)
  - **Kannada** (`kn`, Unicode `U+0C80–U+0CFF`) and Romanised Kannada (Kanglish)
  - **Hindi** (`hi`, Devanagari `U+0900–U+097F`) and Romanised Hindi (Hinglish)
  - **Tamil** (`ta`, Unicode `U+0B80–U+0BFF`) and Romanised Tamil (Tanglish)
  - **Telugu** (`te`, Unicode `U+0C00–U+0C7F`) and Romanised Telugu (Teluglish)
  - **Code-mixed** messages (`mixed`) with all detected languages listed.

### College Scam Detection (`/college-scam-detection`)
- **Dedicated Frontend UI:** Presents college-specific scam categories (fake internships/job offers, placement scams, fake scholarships, examination notifications, suspicious fee-payment requests, fake certificates/training) and submits text to `POST /api/v1/analyze/message`.
- **Integrated Backend Intelligence:** `backend/app/services/college_scam_service.py` loads `backend/app/data/college_scam_patterns.json` (v1 English heuristic rules) into message analysis, with rules for `upi_pin_trap`, `subdomain_trick`, category deduplication, clause-level negation/safety-warning guards, and the official CSC Rs. 30 cap exception. It is strictly heuristic-only and never marks synthetic or unverified messages as `confirmed_fraud`.
- Research, dataset schema, and 75-entry synthetic starter datasets live under `docs/college-scam-intelligence/`.

### AI Safety Chatbot (`/chatbot`)
- Interactive safety assistant connected to `POST /api/v1/chat`.
- Provides scam awareness, OTP safety, phishing response guidance, and official reporting links with live backend integration and error handling.

### Reports & Analysis History (`/reports`)
- Fetches installation-isolated saved reports using Bearer authentication (`GET /api/v1/reports`, `GET /api/v1/reports/summary`, `GET /api/v1/reports/{report_id}`).
- Supports filtering by analysis type and risk level, pagination, expandable report details, individual deletion (`DELETE /api/v1/reports/{report_id}`), and bulk deletion (`DELETE /api/v1/reports`).

### Threat Detection Dashboard (`/threat-detection`)
- Backed by the live Reports and Reports Summary APIs (no hardcoded mock data).
- Displays summary totals (total, critical/high, URL, message, screenshot), severity pill filters, analysis-type dropdown (`All Types`, `Message`, `Screenshot`, `URL`), search across loaded items, and expandable detection detail panels.
- Separates summary failures from report-list failures: when `/reports/summary` fails, existing report rows stay visible and a **`Summary totals unavailable`** banner with a **`Retry`** button is displayed.

### Emergency Assistance (`/emergency`)
- Displays India's **National Cybercrime Helpline (`1930`)** and the **National Cyber Crime Reporting Portal (`cybercrime.gov.in`)**.
- Fetches category-specific official guidance via `GET /api/v1/emergency/{category}`.
- Includes the **What If I Already Clicked?** tab calling `POST /api/v1/incident/what-if-clicked` for step-by-step post-exposure guidance across 10 incident types.

### Privacy Centre (`/privacy`) & Settings (`/settings`)
- **Privacy Centre:** Transparent disclosures covering message analysis, screenshot OCR, URL inspection, Gemini AI usage, PostgreSQL report storage, session authentication, and user controls to review and delete session-accessible reports.
- **Settings:** Browser-local UI preferences (`displayName`, layout options, local preview toggles clearly labelled as local-only), backend connectivity diagnostics, and a **Logout** action that revokes the current refresh token and clears in-memory session tokens.

---

## Android Security Browser Features

The Android application (`android/`, package `com.cybershield.browser`, `minSdk = 26`, `targetSdk = 36`, `compileSdk = 36`) is a **separate native mobile browser** built with Kotlin, Jetpack Compose, and a hardened Android `WebView`:

1. **Secure Address Bar & Search (`BrowserToolbar.kt`):** Accepts URLs or search queries, supports navigation controls (Home, Back, Forward, Refresh/Stop), and shows loading progress.
2. **Pre-Navigation URL Scanning (`UrlScannerClient.kt`, `UrlScanRepository.kt`, `UrlPolicy.kt`):** Calls `POST /api/v1/analyze/url` (`include_ai: false`) with Bearer authentication before loading URLs, validating HTTPS/host/authority/port rules and blocking dangerous schemes locally.
3. **Allow, Warning, and Block Decisions (`SafeWebViewClient.kt`, `WarningOverlay.kt`, `BlockedOverlay.kt`):**
   - `ALLOW`: Loads once and preserves WebView Back/Forward history.
   - `WARN`: Displays a warning overlay requiring explicit user confirmation (with expiring temporary approvals that force a fresh scan after expiry).
   - `BLOCK`: Displays a non-bypassable blocked overlay with direct `1930` dialer and safe `cybercrime.gov.in` links.
   - Failed or unverified URL scans **fail closed** (never converted to `ALLOW`), and `null` requests in `shouldOverrideUrlLoading()` fail closed.
4. **WebView Security Protections:** Unconditional cancellation on TLS errors, Safe Browsing enabled, third-party cookies/file access/content access/mixed content/pop-ups/geolocation/`@JavascriptInterface` disabled, and safe `onRenderProcessGone` recovery back to Home without auto-reloading unverified pages.
5. **Redirect Handling:** Validates and re-scans redirects; enforces strict canonical URL comparison (`canonicalForMatch()`).
6. **Download Security (`DownloadPolicy.kt`, `SafeDownloader.kt`, `ApkDownloadDialog.kt`):** App-managed HTTPS downloader (`HttpURLConnection` with `instanceFollowRedirects = false`, max 5 HTTPS-only loop-checked hops, decoupled from `webViewRef`, `bypassCache = true`, safe connection cleanup on exceptions). Detects ZIP-based Android packages by file signature (`PK\x03\x04`) in addition to extensions/MIME types and requires explicit confirmation for `.apk`, `.xapk`, `.apks`, `.apkm`, executables, and warned/unverified downloads. Uses `MediaStore.Downloads` on API 29+ and app-specific external downloads directory on API 26–28.
7. **Authentication & Session Handling (`AuthSessionStore.kt`):** Android Keystore **AES-256-GCM** encrypted refresh token and installation ID storage (fails closed on cipher/Keystore errors), memory-only access tokens, `Mutex`-serialized refresh rotation, single safe `401` retry limit, and no `X-Client-Id` fallback.
8. **Reports & Browsing History (`ReportsScreen.kt`, `ReportDetailView.kt`, `ReportsClient.kt`):** Bearer-authenticated history with filtering, pagination, detail view, single/bulk deletion, and `average_risk_score` summary parsing.
9. **AI Safety Assistant (`AssistantScreen.kt`, `ChatClient.kt`):** Live `POST /api/v1/chat` integration with Unicode/code-point-safe length checks and safe error handling.
10. **Privacy Centre & Browser Data Clearing (`PrivacyCentreScreen.kt`):** Clears WebView cookies, cache, history, form data, WebStorage, geolocation permissions, WebView database/HTTP auth, local scan cache, and session state; supports **Reset Session** (clears local credentials even if remote logout fails).
11. **Theme Settings (`ThemeStore.kt`):** Light, Dark, and System theme persistence with dark-mode launch resources (`values-night/themes.xml`).
12. **Typed Error Handling & Offline Behaviour (`HttpErrorUtils.kt`):** Separately classifies HTTP `401`, `403`, `413`, `429` (preserving `Retry-After`), `500`, `502`, `503`, `504`, and offline/network failures without misreporting outages as authentication failures or leaking internal details.

> **Important WebView Limitation:** While main-frame navigations and local scheme blocks are enforced, Android `WebView` callbacks cannot guarantee interception and scanning of every embedded `<iframe>` or subframe resource request.

---

## Technology Stack

Only technologies verified directly in dependency manifests and source code are listed.

### Frontend (`frontend/package.json`)
- **Framework & Build:** React `^19.3.1`, React DOM `^19.3.1`, Vite `^8.4.6`, `@vitejs/plugin-react` `^6.4.0`
- **Routing:** React Router DOM `^7.18.8`
- **Styling & UI:** Tailwind CSS `^4.3.5` (`@tailwindcss/vite`), Lucide React `^1.96.0`, self-hosted `@fontsource/inter` `^6.0.1` and `@fontsource/jetbrains-mono` `^6.0.1`
- **Language & APIs:** JavaScript (ES Modules), native `fetch` API, Web Crypto API (SHA-256 refresh fingerprints), Web Locks API, `BroadcastChannel`, `sessionStorage` / `localStorage`
- **Testing:** Node.js built-in test runner (`node --test`)

### Backend (`backend/requirements.txt` & `backend/Dockerfile`)
- **Runtime & Web Framework:** Python `3.14` (`python:3.14-slim`), FastAPI `0.168.4`, Uvicorn `0.58.0`, Pydantic `2.14.4`
- **HTTP & Uploads:** `httpx` `0.29.0`, `requests` `2.34.2`, `python-dotenv` `1.2.4`, `python-multipart` `0.0.37`
- **Database:** PostgreSQL hosted on **Neon**, `psycopg` `3.3.11` & `psycopg-binary` `3.3.11`, `tzdata` `2026.6`
- **AI Integration:** Google Gemini REST API (via `httpx`, configured by `GEMINI_API_KEY`) with deterministic rule-based fallback
- **OCR & Image Processing:** RapidOCR `3.10.1`, ONNX Runtime CPU `1.32.0`, OpenCV headless `5.1.0.95`, Pillow `13.0.0`, NumPy `2.5.5`, `pyclipper` `1.4.0`, `shapely` `2.2.0`
- **Security & Auth:** Python stdlib only (`hmac`, `hashlib`, `base64`, `secrets`), custom in-memory sliding-window rate limiter, ASGI JSON body-size middleware
- **Testing:** Python `unittest`

### Android (`android/app/build.gradle.kts` & `android/gradle/libs.versions.toml`)
- **Language & Toolchain:** Kotlin `2.3.20`, Android Gradle Plugin `9.0.1`, Gradle wrapper, JVM toolchain `21` (Java `17` source/target compatibility)
- **Android SDK:** `minSdk = 26`, `targetSdk = 36`, `compileSdk = 36`
- **UI & Navigation:** Jetpack Compose (BOM `2026.03.01`, Material 3), Activity Compose `1.13.0`, Lifecycle `2.10.0`, Navigation 3 `1.0.1`, Android `WebView`
- **Security & Networking:** Android Keystore (AES-256-GCM), `HttpURLConnection`, `org.json.JSONObject`, `kotlinx.coroutines`
- **Testing:** JUnit `4.13.2`, `kotlinx-coroutines-test` `1.10.2`, AndroidX Test / Espresso

### Deployment, CI & Security Tooling
- **Hosting:** Vercel (frontend), Render (backend Docker container), Neon (managed PostgreSQL)
- **Source Control & CI:** GitHub, GitHub Actions (`backend-ci.yml`, `container-security-scan.yml`, `native-library-inspection.yml`)
- **Container Security:** Docker (`python:3.14-slim`, non-root `appuser`, packaging tools stripped after install), Trivy (`aquasecurity/trivy-action`)

---

## System Architecture

```mermaid
flowchart TB
    subgraph WebClient["Web Application (Vercel)"]
        WB["Web Browser"] --> RF["React 19 + Vite Frontend"]
        RF -. "Web Locks + BroadcastChannel\nSHA-256 refresh fingerprints" .-> SS["sessionStorage (refresh)\nMemory (access token)"]
    end

    subgraph AndroidClient["Android Security Browser (Separate App)"]
        WV["Hardened WebView\n(ALLOW / WARN / BLOCK)"] --> VM["ViewModels & Repositories"]
        KS["Android Keystore\nAES-256-GCM"] -. "Encrypted refresh &\ninstallation ID" .-> VM
    end

    subgraph Backend["Shared Backend API (Render - Docker)"]
        API["FastAPI + Security Middleware\n(Rate Limit, Body Limit, CSP, HSTS, CORS)"]
        AUTH["Auth Service\n(csa1 HMAC-SHA256 + SHA-256 Refresh)"]
        ENG["Analysis Engines\n(Rules, College v1, Multilingual, Static URL)"]
        OCR["RapidOCR + ONNX Runtime CPU"]
        RED["Pre-Persistence & Pre-Gemini Redaction"]
        API --> AUTH
        API --> ENG
        API --> OCR
        API --> RED
    end

    subgraph External["Data & External AI"]
        DB[("Neon PostgreSQL\nanalysis_reports\nclient_sessions")]
        GEM["Google Gemini REST API\n(Optional, fallback enabled)"]
    end

    RF -- "HTTPS + Authorization: Bearer\n(reports, optional on analyze)" --> API
    VM -- "HTTPS + Authorization: Bearer\n(URL scan, reports, chat)" --> API
    AUTH --> DB
    RED --> DB
    ENG -. "Redacted text / metadata" .-> GEM
```

---

## Backend API Documentation

All versioned routes are mounted under `/api/v1` in `backend/app/api/routes/__init__.py`.

| Group | Method & Path | Auth | Purpose / Key Request & Response Details |
| :--- | :--- | :--- | :--- |
| **Status** | `GET /` | Public | Basic service running status (`service`, `status`, `message`). |
| **Health** | `GET /health` | Public | Process health (`status`, `service`, `version`, `ai_provider_configured`, `ocr_initialized`, `database_configured`). |
| **Auth** | `POST /api/v1/auth/session` | Public | Mints a new anonymous `installation_id` and returns `201` with `access_token`, `refresh_token`, `token_type` (`Bearer`), `expires_in` (`900`). |
| **Auth** | `POST /api/v1/auth/refresh` | Refresh token | Rotates single-use refresh token (`{ "refresh_token": "..." }`); replays revoke the token family (`401`). |
| **Auth** | `POST /api/v1/auth/logout` | Bearer and/or refresh token | Revokes the session family and returns `{ "success": true }`. |
| **Message** | `POST /api/v1/analyze/message` | Optional Bearer | Analyzes message text (optional `language_hint`). Returns risk score/level, indicators, explanation, actions, detected languages, provider, disclaimer, and `report_id` (`null` if anonymous/unsaved). |
| **Screenshot** | `POST /api/v1/analyze/screenshot` | Optional Bearer | Multipart image upload (`.jpg`/`.jpeg`/`.png`, max `5 MB`). Runs RapidOCR in memory and analyzes extracted text; never stores raw image bytes. |
| **URL** | `POST /api/v1/analyze/url` | Optional Bearer | Static SSRF-free URL inspection (`url`, optional `include_ai`). Returns `url_action` (`allow`/`warn`/`block`), risk score/level, indicators, and disclaimer. |
| **Chat** | `POST /api/v1/chat` | Public | AI Cyber Safety Chatbot endpoint accepting conversation messages and returning safety guidance. |
| **Reports** | `GET /api/v1/reports` | **Bearer required** | Paginated, filtered list of the authenticated installation's saved reports (`analysis_type`, `risk_level`, `page`, `page_size`). |
| **Reports** | `GET /api/v1/reports/summary` | **Bearer required** | Full counts by risk level, type, `total_reports`, and `average_risk_score` for the authenticated installation. |
| **Reports** | `GET /api/v1/reports/{report_id}` | **Bearer required** | Full sanitized detail record for one report owned by the authenticated installation (`404` otherwise). |
| **Reports** | `DELETE /api/v1/reports/{report_id}` | **Bearer required** | Deletes one report owned by the authenticated installation. |
| **Reports** | `DELETE /api/v1/reports` | **Bearer required** | Bulk-deletes all reports owned by the authenticated installation. |
| **Emergency** | `GET /api/v1/emergency/{category}` | Public | Returns verified official guidance and resources for `financial_fraud`, `phishing`, `otp_shared`, `account_hacked`, `identity_theft`, `online_shopping_scam`, `cyberbullying`, or `suspicious_app`. |
| **Incident** | `POST /api/v1/incident/what-if-clicked` | Public | Returns step-by-step post-exposure guidance for 10 `IncidentType` values (`clicked_link`, `entered_personal_info`, `shared_password`, `shared_otp`, `shared_bank_details`, `downloaded_file`, `downloaded_app`, `granted_remote_access`, `transferred_money`, `unsure`). |

> Analysis endpoints remain usable anonymously (`report_id: null`). All `/api/v1/reports*` endpoints strictly require `Authorization: Bearer <access_token>` and reject legacy `X-Client-Id`-only requests with HTTP `401`.

---

## Authentication & Security Architecture

CyberShield AI applies layered defense-in-depth protections. No software system can be guaranteed immune to every attack; these controls reduce common web, API, and mobile risks:

- **Zero-PII Installation Identity:** Server mints a random UUID `installation_id` per session without collecting email, phone, or password.
- **Short-Lived Signed Access Tokens (`csa1`):** HMAC-SHA256 tokens (`csa1.<payload_b64url>.<sig_b64url>`) verified with constant-time `hmac.compare_digest` checking version, issuer, audience, issued-at, expiration (default `900s` / 15 min), and UUID claims. Fails closed if `AUTH_TOKEN_SECRET` is missing or `< 32` characters.
- **Single-Use Refresh Rotation & Replay Detection:** Refresh tokens (default TTL `30` days, max configurable `90` days) are stored in PostgreSQL **only as SHA-256 hex digests**. Presenting an already-rotated or revoked refresh token immediately revokes the entire `family_id`.
- **Frontend Cross-Tab Coordination:** Access tokens live in memory only; rotating refresh tokens persist in `sessionStorage`. Duplicate tabs coordinate through Web Locks, `BroadcastChannel`, and a 90-day SHA-256 fingerprint history (with backward-compatible migration of legacy 64-bit string fingerprints). HTTP `429` releases the write-ahead reservation for safe retry; HTTP `503` and ambiguous failures fail closed to prevent token replay.
- **Android Encrypted Storage:** Refresh tokens and installation IDs are encrypted with Android Keystore **AES-256-GCM**; access tokens remain memory-only. Backups and device transfers exclude preferences and WebView data.
- **Rate Limiting:** Two-layer per-process sliding-window limits (per-60s window defaults: Message `20/120`, Screenshot `10/40`, URL `60/300`, Chat `20/120`, Auth `15/60`, General `120/600` for per-IP / global caps). Returns HTTP `429` with `Retry-After`. Per-IP limits activate only when trusted proxy configuration is verified.
- **CORS:** Explicit origin allowlist from `ALLOWED_ORIGINS` (no wildcards), `allow_credentials=False`, methods `GET`, `POST`, `DELETE`, `OPTIONS`.
- **HTTP Security Headers (Backend & Vercel Frontend):**
  - Backend (`main.py`): `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` on JSON API routes, `Strict-Transport-Security: max-age=31536000` over HTTPS (without `includeSubDomains`/`preload`), and `Cache-Control: no-store` on `/api/v1/auth/*`, `/api/v1/reports*`, `/api/v1/analyze/*`, and `/api/v1/chat`.
  - Frontend (`frontend/vercel.json`): `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and a strict CSP permitting `connect-src 'self' https://cybershield-ai-1w3o.onrender.com` with `script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, and `upgrade-insecure-requests`.
- **Input Validation, Body-Size Limits & Error Sanitization:** Pydantic validation with sanitized HTTP `422` responses (no echoed raw inputs), generic HTTP `500` error responses, and a `256 KiB` JSON body ceiling middleware (`MaxJsonBodySizeMiddleware`).
- **Pre-Persistence & Pre-Gemini Redaction:** Redacts OTPs, passwords, PINs, CVVs, Aadhaar/PAN, card numbers, and URL query strings before persistence; raw screenshot bytes are never saved.
- **Container Hardening & Scanning:** Non-root `appuser`, minimal runtime libraries, unused `pip`/`setuptools`/`ensurepip` stripped from the production image, and manual Trivy scanning via `.github/workflows/container-security-scan.yml`.

---

## Database Architecture

Persistent storage uses **PostgreSQL hosted on Neon** via `psycopg` v3 with parameterized SQL and SSL (`?sslmode=require`).

### Tables

1. **`analysis_reports`** (auto-created by `report_service.py` when `DATABASE_URL` is configured):
   - Stores sanitized analysis results scoped by `client_scope` (installation UUID).
   - Key columns: `id` (UUID PK), `client_scope`, `analysis_type` (`message` | `screenshot` | `url`), `created_at`, `risk_level`, `risk_score` (`0..100`), `url_action`, `target_summary`, `normalized_host`, `scheme`, `has_query_params`, `filename`, `content_type`, `file_size_bytes`, `detected_language`, `is_romanized`, `detected_languages` (JSONB), `analysis_provider`, `is_fallback`, `explanation`, `suspicious_indicators` / `confirmed_threats` / `suspicious_characteristics` / `informational_observations` / `recommended_actions` (JSONB), `disclaimer`.
   - Indexes: `idx_reports_created_at (created_at DESC)` and `idx_reports_scope_type_risk_created (client_scope, analysis_type, risk_level, created_at DESC)`.
2. **`client_sessions`** (additive migration `backend/migrations/001_client_sessions.sql`):
   - Stores hashed single-use refresh tokens for installation authentication without modifying `analysis_reports`.
   - Columns: `session_id` (UUID PK), `client_scope` (TEXT), `refresh_token_hash` (TEXT UNIQUE — SHA-256 hex digest), `family_id` (UUID), `created_at`, `expires_at`, `revoked_at`, `replaced_by` (UUID).
   - Indexes: `idx_client_sessions_scope (client_scope)` and `idx_client_sessions_family (family_id)`.

Never commit database URLs or credentials. Placeholders are documented in `backend/.env.example`.

---

## Installation & Setup

### Prerequisites
- **Git**
- **Node.js** (compatible with Vite `8` / `node --test`) and **npm** (for Frontend)
- **Python 3.14** (for Backend)
- **Android Studio** with JDK 21 toolchain / Android SDK 36 (for Android)

Clone the repository:

```bash
git clone https://github.com/keerthanac200/CyberShield-AI.git
cd CyberShield-AI
```

### 1. Frontend Setup (`frontend-bhuvana` branch)

```bash
cd frontend
npm ci
```

Create `frontend/.env.local` (based on `frontend/.env.example`):

```env
VITE_API_BASE_URL=http://127.0.0.1:8000
```

Run development server, tests, and production build:

```bash
npm run dev
node --test src/services/auth.test.js
npm run build
```

### 2. Backend Setup (`backend-keerthana` branch)

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install --only-binary :all: -r requirements.txt
```

Copy `backend/.env.example` to `backend/.env` and set required values (use placeholders below — never commit `.env`):

```env
APP_ENV=development
APP_HOST=127.0.0.1
APP_PORT=8000
ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
AUTH_TOKEN_SECRET=<replace-with-random-secret-at-least-32-chars>
GEMINI_API_KEY=<optional-gemini-api-key>
DATABASE_URL=<optional-neon-postgresql-url-with-sslmode-require>
```

Optional authentication TTL and issuer overrides read by `auth_service.py`: `AUTH_ACCESS_TOKEN_TTL_SECONDS` (default `900`), `AUTH_REFRESH_TOKEN_TTL_SECONDS` (default `2592000`), `AUTH_ISSUER`, and `AUTH_AUDIENCE`.

Run tests and start the FastAPI server:

```bash
python -m unittest discover -s tests -v
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 3. Android Security Browser Setup (`backend-keerthana` branch)

1. Open `android/` in **Android Studio** and allow Gradle sync to complete (`compileSdk = 36`, `minSdk = 26`, `targetSdk = 36`, JVM toolchain `21`).
2. Run unit tests and build the debug APK from the `android/` directory:

```powershell
cd android
.\gradlew.bat testDebugUnitTest assembleDebug
```

- **Debug APK output:** `android/app/build/outputs/apk/debug/app-debug.apk`
- **Release builds** require signing credentials via `CYBERSHIELD_STORE_FILE`, `CYBERSHIELD_STORE_PASSWORD`, `CYBERSHIELD_KEY_ALIAS`, and `CYBERSHIELD_KEY_PASSWORD` environment variables (or a gitignored `android/keystore.properties`). Unsigned release builds fail fast by design.

---

## Deployment Information

| Component | Platform | Production Endpoint / Branch |
| :--- | :--- | :--- |
| **Web Frontend** | Vercel (`frontend/`, build `npm run build`, output `dist`) | https://cybershield-ai-frontend-two.vercel.app (`frontend-bhuvana`, merge `3c3b9a4`) |
| **Backend API** | Render (Docker via `backend/Dockerfile`) | https://cybershield-ai-1w3o.onrender.com (`backend-keerthana`, backend auth `9e48463`) |
| **Health Endpoint** | Render | https://cybershield-ai-1w3o.onrender.com/health |
| **Database** | Neon PostgreSQL (`sslmode=require`) | `analysis_reports` + additive `001_client_sessions.sql` migration applied |

### Branch Responsibilities
- `main` — Root documentation and security audit workflows.
- `frontend-bhuvana` — Deployed React web application.
- `backend-keerthana` — Deployed FastAPI backend, database migrations, security/privacy docs, and Android Security Browser.

---

## Project Directory Structure

Because the web frontend and backend/Android implementations currently live on separate branches prior to final branch consolidation, the tree below shows key tracked paths and their source branches:

```text
CyberShield-AI/
├── .github/workflows/
│   ├── backend-ci.yml                  # (backend-keerthana) Backend CI tests
│   ├── container-security-scan.yml     # (main, backend-keerthana) Trivy Docker scan
│   └── native-library-inspection.yml   # (main) Native library audit workflow
├── README.md                           # Project documentation (this file)
├── frontend/                           # (frontend-bhuvana) React + Vite web app
│   ├── .env.example
│   ├── package.json
│   ├── package-lock.json
│   ├── vercel.json                     # SPA rewrites + CSP & security headers
│   ├── vite.config.js
│   ├── public/                         # cybershield-logo.svg, favicon.svg
│   └── src/
│       ├── components/                 # Reusable UI cards, panels, loader, nav
│       ├── context/                    # BackendStatusContext, LocalSettingsContext
│       ├── hooks/                      # useBackendHealth, useLocalSettings
│       ├── layouts/                    # MainLayout (session-replacement notice)
│       ├── pages/                      # Dashboard, SecurityAnalysis, UrlAnalyzer,
│       │                               # Regional, College, Chatbot, Reports,
│       │                               # ThreatDetection, Emergency, Privacy, Settings
│       ├── routes/AppRoutes.jsx
│       └── services/                   # apiClient, apiConstants, authService,
│                                       # auth.test.js, cybershieldApi
├── backend/                            # (backend-keerthana) FastAPI backend
│   ├── .env.example
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── migrations/
│   │   └── 001_client_sessions.sql     # Additive session-storage migration
│   ├── app/
│   │   ├── main.py                     # FastAPI entry, middleware, security headers
│   │   ├── api/routes/                 # auth, chat, emergency, incident,
│   │   │                               # message, reports, screenshot, url
│   │   ├── data/                       # college_scam_patterns.json, emergency_contacts.json
│   │   ├── models/schemas.py           # Pydantic models & enums
│   │   ├── services/                   # ai, auth, chatbot, college_scam, emergency,
│   │   │                               # gemini, incident, language_detector,
│   │   │                               # multilingual_rules, ocr, report, rule_engine, url
│   │   └── utils/                      # body_size, rate_limit, redaction, security, validators
│   └── tests/                          # 17 unit test modules + auth_test_helpers.py
├── android/                            # (backend-keerthana) Android Security Browser
│   ├── build.gradle.kts
│   ├── gradle/libs.versions.toml
│   └── app/
│       ├── build.gradle.kts
│       └── src/
│           ├── main/kotlin/com/cybershield/browser/
│           │   ├── MainActivity.kt
│           │   ├── data/               # AuthSessionStore, ChatClient, ReportsClient,
│           │   │                       # UrlScannerClient, ThemeStore, models/repos
│           │   ├── security/           # DownloadPolicy, SafeDownloader, SafeWebViewClient, UrlPolicy
│           │   └── ui/                 # BrowserScreen, ViewModels, Compose components, theme
│           ├── main/res/               # strings, themes (incl. night), XML backup/network rules
│           └── test/kotlin/com/cybershield/browser/  # 14 JUnit test files
└── docs/                               # (backend-keerthana) Research, privacy & security docs
    ├── college-scam-intelligence/      # Dataset, schema, rule design & handoff docs
    ├── privacy/                        # DATA_FLOW, PRIVACY_POLICY, frontend handoff
    └── security/                       # Security audit & frontend handoff docs
```

---

## Testing & Validation

Results below reflect verified executions recorded during project integration and QA (not every UI page has automated end-to-end test coverage):

| Test Suite / Check | Scope & Commit | Result |
| :--- | :--- | :--- |
| **Backend unit tests** (`17` modules) | `backend-keerthana` (`9e48463`) — auth, API routes, body size, chatbot, college scams, emergency/incident, multilingual, OCR, privacy/redaction, rate limiting, reports, URL service | **306/306 passed** |
| **Database migration validation** | `001_client_sessions.sql` on disposable Neon branch + production verification | Additive, idempotent, rotation/reuse/revocation verified |
| **Frontend auth unit tests** (`auth.test.js`) | `frontend-bhuvana` (`db6eda0` / PR #7 merge `3c3b9a4`) — session lifecycle, optional auth, logout races, `sessionStorage` recovery, cross-tab Web Locks, SHA-256 migration, HTTP `429`/`503` retry safety, replacement notices | **60/60 passed** (`12` suites) |
| **Frontend production build** | `npm run build` (`vite v8.4.6`) | Passed (`dist/` built cleanly; chunk-size info warning only) |
| **Android unit tests** (`14` test files) | `backend-keerthana` (`c022cc7`) — Keystore session store, typed HTTP errors, URL policy, download policy/signature detection, ViewModels, Privacy Centre | **127/127 passed** + `:app:assembleDebug` passed + physical-device tested |
| **Live production backend checks** | Read-only checks on Render (`2027-01-01`) | `/health` `200`, unauthenticated `/api/v1/reports` `401` (`no-store`), official Vercel CORS `200`, unrelated origin CORS `400` |
| **Live production web QA & responsive checks** | Vercel (`3c3b9a4`) at `1280×800` & `390×844` + regional anonymous API tests (`kn`, `hi`, empty `422`) + isolated `503` summary retry & filter tests | Passed with zero console errors, zero horizontal overflow, full KPI subtitle wrapping |

---

## Known Limitations

1. **Browser refresh-token storage trade-off:** The web frontend stores rotating refresh tokens in `sessionStorage` rather than `HttpOnly` cookies. Strict CSP, memory-only access tokens, and replay detection reduce exposure, but `sessionStorage` is not immune to same-origin XSS.
2. **Legacy pre-auth reports (83 rows):** Reports created before the installation-based Bearer migration are intentionally inaccessible to new authenticated sessions to prevent cross-user report exposure.
3. **Android WebView subframe scanning:** Standard Android `WebView` callbacks cannot guarantee interception and scanning of every embedded `<iframe>` or subframe resource request.
4. **Backend CORS header cleanup:** `Access-Control-Allow-Headers` in `backend/app/main.py` still includes `X-Client-Id` alongside `Authorization`. This does **not** weaken authentication (requests without a valid Bearer token return HTTP `401`), but it can be removed once all clients are confirmed migrated.
5. **Android legacy file references:** `ClientIdStore.kt` remains in the Android tree solely because `ThemeStore.kt` references `SharedPreferencesClientIdStore.PREFS_NAME`, and `UrlScannerClient.kt` retains an unused `HEADER_CLIENT_ID` constant. Neither is used as an auth fallback.
6. **Per-process in-memory rate limiting:** Rate-limit buckets reset on backend restarts/deploys and are not shared across multiple server instances.
7. **Frontend bundle-size warning:** Vite reports an informational warning that the main JS bundle (`~537 kB`) exceeds `500 kB`.
8. **College scam backend rules:** Current `college_scam_service.py` patterns (`v1`) focus on English heuristic rules.
9. **Nested documentation drift:** Some older branch-local docs (`backend/API_CONTRACT.md`, `android/README.md`) still mention pre-authentication `X-Client-Id` details; this root README and the source code reflect the final deployed implementation.

---

## Future Enhancements

The following items are **planned ideas only** and are not implemented:

- Migrate web refresh tokens to `HttpOnly; Secure; SameSite` cookies to remove JS-readable refresh-token storage.
- Remove legacy `X-Client-Id` from backend CORS `allow_headers` and clean up `ClientIdStore.kt` references on Android.
- Expand college-specific scam intelligence rules beyond English (`v1`) to native and Romanised regional languages.
- Add code splitting in Vite (`manualChunks` / dynamic imports) to resolve the `> 500 kB` bundle warning.
- Introduce Redis or shared backing storage for multi-instance rate limiting.
- Expand automated Playwright/Cypress E2E tests for web UI pages and CI workflows across `main`.

---

## Team Contributions

Documented from repository branches and project handoff files:

| Member | Responsibility |
| :--- | :--- |
| **Keerthana C** | Backend architecture, FastAPI APIs, authentication & security hardening, Neon PostgreSQL integration, Android Security Browser, and deployment verification |
| **Bhuvana** | React web application frontend, UI/UX design, Dashboard, Reports, Threat Detection, and frontend auth/API integration |
| **Aishwarya C** | College-Specific Scam Intelligence research, official Indian source checklist, 75-entry synthetic starter dataset, detection rule design, backend handoff (`docs/college-scam-intelligence/`), and documentation/reports |
| **Kavitha M** | Testing, regional-language validation, documentation, and presentation |

---

## Screenshots

No screenshot image files are currently committed to the repository. To add screenshots later without breaking documentation links, place images under `docs/screenshots/` and replace the placeholders below:

- `docs/screenshots/web-dashboard-1280x800.png` — *Web Dashboard (Desktop `1280×800`)*
- `docs/screenshots/web-dashboard-mobile.png` — *Web Dashboard (Mobile `390×844`)*
- `docs/screenshots/web-threat-detection.png` — *Threat Detection Dashboard*
- `docs/screenshots/web-regional-analysis.png` — *Regional Language Scam Detection*
- `docs/screenshots/android-browser-warning.png` — *Android Security Browser — WARN/BLOCK Overlay*
- `docs/screenshots/android-privacy-centre.png` — *Android Privacy Centre*

---

## Demonstration Guide

Use only harmless, synthetic test inputs—never real personal information, financial details, OTPs, or actual malicious links.

### Web Application Demo (Live Production)
1. Open https://cybershield-ai-frontend-two.vercel.app and point out the live `API Online` badge, KPI overview strip (wrapped subtitles at `1280×800` and `390×844`), and quick tools.
2. **Message Analysis:** Paste a harmless synthetic test SMS or WhatsApp notice and review the risk score, indicators, explanation, and disclaimer.
3. **Screenshot Analysis:** Upload a benign test PNG/JPG screenshot to demonstrate in-memory RapidOCR extraction and scam analysis.
4. **URL Scanner:** Test `https://example.com`, a malformed string, and a blocked `javascript:` scheme (no submitted link is visited by the server).
5. **Regional Languages:** Submit harmless Kannada or Hindi test text in **Auto-detect** mode to show `kn` / `hi` detection.
6. **College Scam Detection:** Submit a synthetic scholarship/internship test notice demonstrating college-specific heuristics.
7. **AI Safety Chatbot:** Ask a general OTP/phishing safety question.
8. **Reports & Threat Detection:** View the saved demo report under `/reports` and `/threat-detection`, filter by type/severity, expand detail panels, and optionally delete the demo record afterward.
9. **Emergency & Incident Recovery:** Open `/emergency` to show `1930`, `cybercrime.gov.in`, and *What If I Already Clicked?* guidance.
10. **Privacy & Auth:** Show `/privacy` and browser DevTools Network tab confirming `Authorization: Bearer` headers (no `X-Client-Id`) and `Cache-Control: no-store`.

### Android Security Browser Demo (Separate Device Demo)
1. Build and install `android/app/build/outputs/apk/debug/app-debug.apk` (no APK is tracked in Git).
2. Show the Home dashboard displaying live backend totals (`average_risk_score` and latest URL records).
3. Test the address bar with a harmless HTTPS site (`ALLOW`), a suspicious/warned test case (`WARN` overlay), and a blocked scheme/test case (`BLOCK` overlay with `1930` dialer).
4. Demonstrate APK download signature confirmation (if testing with a harmless test file).
5. Open Reports and the **Privacy Centre** to show data clearing and session reset.

---

## License

No `LICENSE` file is currently present in this repository. All rights remain with the project authors until a license is formally added.
