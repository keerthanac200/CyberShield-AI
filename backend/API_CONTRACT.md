# CyberShield AI — Backend API Contract

**Base URL (local development):** `http://127.0.0.1:8000`
**OpenAPI JSON:** `GET /openapi.json` (OpenAPI `3.1.0`)
**Swagger UI:** `GET /docs`
**ReDoc:** `GET /redoc`

> Source of truth: FastAPI route implementations in `backend/app/api/routes/` and Pydantic models in `backend/app/models/schemas.py`.

---

## CORS Configuration

Configured in `backend/app/main.py` via `ALLOWED_ORIGINS`:

- **Default allowed origins** (no wildcards; `*` is ignored if supplied):
  - `http://localhost:3000`
  - `http://localhost:5173`
  - `http://127.0.0.1:3000`
  - `http://127.0.0.1:5173`
- **Allowed methods:** `GET`, `POST`, `DELETE`, `OPTIONS`
- **Allowed headers:** `Content-Type`, `Accept`, `X-Client-Id`
- **Allow credentials:** `false`

---

## Shared Enums

| Enum | Valid Values |
| :--- | :--- |
| `RiskLevel` | `"low"`, `"medium"`, `"high"`, `"critical"` |
| `SeverityLevel` | `"low"`, `"medium"`, `"high"`, `"critical"` |
| `UrlAction` | `"allow"`, `"warn"`, `"block"` |
| `AnalysisProvider` | `"gemini"`, `"rule_based"` |
| `LanguageCode` | `"en"`, `"kn"`, `"hi"`, `"ta"`, `"te"`, `"mixed"`, `"unknown"` |
| `EmergencyCategory` | `"financial_fraud"`, `"phishing"`, `"otp_shared"`, `"account_hacked"`, `"identity_theft"`, `"online_shopping_scam"`, `"cyberbullying"`, `"suspicious_app"` |
| `IncidentType` | `"clicked_link"`, `"entered_personal_info"`, `"shared_password"`, `"shared_otp"`, `"shared_bank_details"`, `"downloaded_file"`, `"downloaded_app"`, `"granted_remote_access"`, `"transferred_money"`, `"unsure"` |

### Shared Object: `OfficialResource`

```json
{
  "name": "string",
  "resource_type": "helpline | portal",
  "value": "string",
  "description": "string",
  "verified": true
}
```

### Standard Error Response Format

All HTTP errors (`400`, `413`, `415`, `422`, `500`, `503`) return JSON with a `detail` key:

- Application / HTTP errors (`400`, `404`, `413`, `415`, `500`, `503`):
  ```json
  { "detail": "Human-readable safe error message." }
  ```
- Pydantic / FastAPI validation errors (`422`):
  ```json
  {
    "detail": [
      { "type": "...", "loc": ["body", "message"], "msg": "...", "input": "..." }
    ]
  }
  ```

---

## 1. Root Status

- **Method & Path:** `GET /`
- **Purpose:** Verify the API service is reachable and running.
- **Accepted Content Types:** None (no request body).
- **Required / Optional Request Fields:** None.
- **Possible Error Status Codes:** `500` (unexpected internal error).

### Example Request
```http
GET / HTTP/1.1
Host: 127.0.0.1:8000
```

### Example Response (`200 OK`)
```json
{
  "service": "CyberShield AI",
  "status": "running",
  "message": "Welcome to the CyberShield AI backend API."
}
```

---

## 2. Health Check

- **Method & Path:** `GET /health`
- **Purpose:** Liveness / health check for monitoring or frontend connectivity tests.
- **Accepted Content Types:** None (no request body).
- **Required / Optional Request Fields:** None.
- **Possible Error Status Codes:** `500` (unexpected internal error).

### Example Request
```http
GET /health HTTP/1.1
Host: 127.0.0.1:8000
```

### Example Response (`200 OK`)
```json
{
  "status": "ok",
  "service": "CyberShield AI",
  "version": "1.0.0",
  "ai_provider_configured": false,
  "ocr_initialized": false
}
```

---

## 3. Scam Message Analyzer

- **Method & Path:** `POST /api/v1/analyze/message`
- **Purpose:** Analyze suspicious SMS, WhatsApp, email, job offer, or URL text in **English, Kannada, Hindi, Tamil, Telugu, Romanised regional forms (Kanglish, Hinglish, Tanglish, Teluglish), or code-mixed text** using the centralized AI service (Google Gemini via HTTPX with automatic multilingual rule-based fallback).
- **Accepted Content Types:** `application/json`
- **Required Request Fields:**
  - `message` (`string`, trimmed length `1`–`5000`, must not be blank/whitespace-only)
- **Optional Request Fields:**
  - `language_hint` (`LanguageCode | null`, default `null`) — optional advisory hint (`"en"`, `"kn"`, `"hi"`, `"ta"`, `"te"`, `"mixed"`, `"unknown"`). Existing requests omitting this field remain 100% compatible.
- **Note on Explanations:** Suspicious indicators, explanations, and recommended actions are returned in English by default. Unknown/unrecognised languages are never classified as guaranteed safe.
- **Possible Error Status Codes:**
  - `422` — Missing `message`, empty/whitespace-only `message`, invalid `language_hint`, or exceeds `5000` characters.
  - `500` — Unexpected internal error (safe generic message).

### Example Request
```json
{
  "message": "URGENT: Your bank account is blocked. Share your OTP immediately."
}
```

### Successful Response Schema (`200 OK`)
- `success` (`boolean`) — `true`
- `is_placeholder` (`boolean`) — `false`
- `risk_level` (`RiskLevel`)
- `risk_score` (`integer`, `0`–`100`)
- `suspicious_indicators` (`string[]`)
- `explanation` (`string`)
- `recommended_actions` (`string[]`)
- `analysis_provider` (`AnalysisProvider`: `"gemini"` or `"rule_based"`)
- `is_fallback` (`boolean`) — `true` if Gemini was unconfigured or failed and rule-based fallback ran
- `disclaimer` (`string`) — uncertainty disclaimer
- `detected_language` (`LanguageCode | null`) — primary detected language (`"en"`, `"kn"`, `"hi"`, `"ta"`, `"te"`, `"mixed"`, or `"unknown"`)
- `is_romanized` (`boolean`) — `true` when regional-language text was detected in Latin/Roman script
- `detected_languages` (`LanguageCode[]`) — all detected languages (useful for code-mixed text)

### Example Response (`200 OK`, rule-based fallback)
```json
{
  "success": true,
  "is_placeholder": false,
  "risk_level": "critical",
  "risk_score": 78,
  "suspicious_indicators": [
    "Requests an OTP or one-time verification code",
    "Fake account-blocking, KYC, or suspension warning",
    "Uses urgent threats or high-pressure language"
  ],
  "explanation": "Rule-based analysis detected 3 potential scam indicators (score 78/100, critical risk). Review the listed patterns carefully.",
  "recommended_actions": [
    "Never share OTPs or verification codes with anyone.",
    "Verify account or KYC alerts directly inside the official app or website.",
    "Pause and verify independently instead of reacting to urgent deadlines or threats.",
    "If you have already lost money or shared banking/OTP details, call 1930 (India) immediately and report at https://cybercrime.gov.in/."
  ],
  "analysis_provider": "rule_based",
  "is_fallback": true,
  "disclaimer": "Automated analysis is probabilistic and cannot guarantee that a message is safe or fraudulent. Always verify senders, links, and payment requests independently."
}
```

---

## 4. Screenshot-Based Scam Detection

- **Method & Path:** `POST /api/v1/analyze/screenshot`
- **Purpose:** Validate an uploaded screenshot in memory, extract readable text with lazy-loaded RapidOCR + ONNX Runtime (CPU mode, bundled PP-OCRv6 models), and analyze extracted text via the centralized AI service.
- **Accepted Content Types:** `multipart/form-data`
- **Required Request Fields:**
  - `file` (`UploadFile`) — Supported formats: `.jpg`, `.jpeg`, `.png` (`image/jpeg`, `image/png`). Default max upload size: `5 MB` (`MAX_UPLOAD_SIZE_MB`). Max image dimensions: `10000×10000`, default max pixels: `25,000,000` (`OCR_MAX_IMAGE_PIXELS`).
- **Optional Request Fields:** None.
- **Possible Error Status Codes:**
  - `400` — Empty upload or corrupted/undecodable image file.
  - `413` — File exceeds max upload size or image exceeds dimension/pixel/decompression limits.
  - `415` — Unsupported file extension/MIME type or file content magic bytes do not match JPG/PNG.
  - `422` — Missing `file` form field.
  - `500` — OCR text extraction failure or unexpected internal error (no internal trace exposed).
  - `503` — RapidOCR / ONNX Runtime initialization failure.

### Example Request (`multipart/form-data`)
```bash
curl -X POST http://127.0.0.1:8000/api/v1/analyze/screenshot \
  -F "file=@screenshot.png;type=image/png"
```

### Successful Response Schema (`200 OK`)
- `success` (`boolean`) — `true`
- `is_placeholder` (`boolean`) — `false`
- `filename` (`string`) — sanitized filename
- `content_type` (`string`) — normalized MIME type (`"image/jpeg"` or `"image/png"`)
- `file_size_bytes` (`integer`, `>= 1`)
- `extracted_text` (`string`) — extracted OCR text (capped at `5000` chars; `""` if none readable)
- `risk_level` (`RiskLevel | null`) — `null` when no readable text could be extracted
- `risk_score` (`integer | null`, `0`–`100`) — `null` when no readable text could be extracted
- `suspicious_indicators` (`string[]`)
- `explanation` (`string`)
- `recommended_actions` (`string[]`)
- `analysis_provider` (`AnalysisProvider | null`) — `null` when AI analysis did not run
- `is_fallback` (`boolean`)
- `disclaimer` (`string`)
- `detected_language` (`LanguageCode | null`) — `null` when no readable text was extracted *(note: bundled RapidOCR PP-OCRv6 models primarily support Latin/English/CJK scripts, so native Indic-script screenshots are not yet reliably extracted, while Romanised regional screenshots work via `analyze_text()`)*
- `is_romanized` (`boolean`)
- `detected_languages` (`LanguageCode[]`)

### Example Response (`200 OK`, no readable text)
```json
{
  "success": true,
  "is_placeholder": false,
  "filename": "blank.png",
  "content_type": "image/png",
  "file_size_bytes": 1248,
  "extracted_text": "",
  "risk_level": null,
  "risk_score": null,
  "suspicious_indicators": [],
  "explanation": "No readable text could be extracted from the uploaded screenshot. Because no text was analyzed, this screenshot cannot be classified as safe or fraudulent.",
  "recommended_actions": [
    "Upload a clearer, cropped, and higher-contrast screenshot of the message.",
    "If possible, copy and paste the message text directly into the Scam Message Analyzer.",
    "Do not click links or share OTPs, passwords, or bank details shown in the screenshot."
  ],
  "analysis_provider": null,
  "is_fallback": false,
  "disclaimer": "No readable text was extracted from this screenshot. This does NOT mean the screenshot or message is safe. Always verify senders and links independently."
}
```

---

## 5. Emergency Cybercrime Assistance

- **Method & Path:** `GET /api/v1/emergency/{category}`
- **Purpose:** Return category-specific cybercrime emergency guidance and verified official Indian resources (`1930` and `https://cybercrime.gov.in/`). Works deterministically without a Gemini API key.
- **Accepted Content Types:** None (no request body).
- **Required Path Parameters:**
  - `category` (`EmergencyCategory`)
- **Optional Request Fields:** None.
- **Possible Error Status Codes:**
  - `404` — Category missing from contact data store.
  - `422` — Invalid/unknown `category` enum value.
  - `500` — Unexpected internal error.

### Example Request
```http
GET /api/v1/emergency/financial_fraud HTTP/1.1
Host: 127.0.0.1:8000
```

### Successful Response Schema (`200 OK`)
- `success` (`boolean`)
- `category` (`EmergencyCategory`)
- `title` (`string`)
- `severity` (`SeverityLevel`)
- `immediate_actions` (`string[]`)
- `recommended_actions` (`string[]`)
- `official_contacts` (`OfficialResource[]`) — verified helplines (empty array when no dedicated helpline applies, e.g., `cyberbullying`)
- `official_resources` (`OfficialResource[]`) — verified reporting portals
- `disclaimer` (`string`)

### Example Response (`200 OK`)
```json
{
  "success": true,
  "category": "financial_fraud",
  "title": "Financial Fraud / UPI Fraud Assistance",
  "severity": "critical",
  "immediate_actions": [
    "Call the National Cyber Crime Helpline 1930 as soon as possible to report the unauthorized payment.",
    "Contact your bank or UPI app provider immediately through its official app, website, or the customer support number on the back of your card.",
    "Request immediate blocking or freezing of affected bank accounts, cards, or UPI access to prevent further losses."
  ],
  "recommended_actions": [
    "File a detailed complaint on the official National Cyber Crime Reporting Portal (https://cybercrime.gov.in/).",
    "Preserve transaction IDs, UTR numbers, recipient UPI ID or account details, bank SMS alerts, and chat screenshots.",
    "Do not call helpline numbers found in search ads, SMS messages, or social media comments.",
    "Never share OTPs, PINs, or CVVs with anyone claiming to help recover lost money."
  ],
  "official_contacts": [
    {
      "name": "National Cyber Crime Helpline (India)",
      "resource_type": "helpline",
      "value": "1930",
      "description": "Official 24x7 national helpline in India for reporting financial cyber fraud. Call immediately if money was transferred or deducted.",
      "verified": true
    }
  ],
  "official_resources": [
    {
      "name": "National Cyber Crime Reporting Portal",
      "resource_type": "portal",
      "value": "https://cybercrime.gov.in/",
      "description": "Official Government of India portal for filing cybercrime complaints online.",
      "verified": true
    }
  ],
  "disclaimer": "Only verified national official resources (India) are listed here. Reporting an incident does not guarantee recovery of funds or restoration of an account. Always contact your bank or service provider through its official app, website, or card number. Never share passwords, OTPs, PINs, CVVs, or full card details with CyberShield AI."
}
```

---

## 6. What If I Already Clicked?

- **Method & Path:** `POST /api/v1/incident/what-if-clicked`
- **Purpose:** Provide deterministic, prioritized safety instructions for users who already interacted with a suspicious link, message, payment, or app. Works without a Gemini API key. Sensitive `details` are never logged or echoed back.
- **Accepted Content Types:** `application/json`
- **Required Request Fields:** None (empty JSON object `{}` is valid and defaults to `"unsure"`).
- **Optional Request Fields:**
  - `incident_type` (`IncidentType | null`, default `null` — inferred from boolean flags if omitted, otherwise `"unsure"`)
  - `details` (`string | null`, max `2000` chars; do **not** submit passwords, OTPs, PINs, CVVs, or full card numbers)
  - `money_lost` (`boolean`, default `false`)
  - `entered_credentials` (`boolean`, default `false`)
  - `entered_sensitive_info` (`boolean`, default `false`)
  - `downloaded_or_installed_app` (`boolean`, default `false`)
  - `granted_remote_access` (`boolean`, default `false`)
- **Possible Error Status Codes:**
  - `422` — Invalid `incident_type`, non-boolean flag, invalid JSON, or `details` exceeding `2000` characters.
  - `500` — Unexpected internal error.

### Example Request
```json
{
  "incident_type": "clicked_link",
  "money_lost": true,
  "entered_credentials": false
}
```

### Successful Response Schema (`200 OK`)
- `success` (`boolean`)
- `incident_type` (`IncidentType`)
- `severity` (`SeverityLevel`)
- `risk_level` (`RiskLevel`)
- `immediate_actions` (`string[]`)
- `next_steps` (`string[]`)
- `what_not_to_do` (`string[]`)
- `evidence_to_preserve` (`string[]`)
- `official_contacts` (`OfficialResource[]`) — combined verified helpline (`1930` when applicable) and reporting portal (`https://cybercrime.gov.in/`)
- `disclaimer` (`string`)

### Example Response (`200 OK`)
```json
{
  "success": true,
  "incident_type": "clicked_link",
  "severity": "critical",
  "risk_level": "critical",
  "immediate_actions": [
    "Call the National Cyber Crime Helpline 1930 immediately to report the financial loss.",
    "Contact your bank or payment provider through its official channel to block or secure payment instruments.",
    "Close the suspicious website or browser tab immediately.",
    "Do not interact further with the page or open any pop-ups."
  ],
  "next_steps": [
    "Check your downloads folder and remove any unexpected file without opening it.",
    "Monitor relevant email, social, or banking accounts over the next few days if anything looked unusual.",
    "Clicking a link alone does not automatically mean your device or account is compromised."
  ],
  "what_not_to_do": [
    "Do not enter personal information, passwords, OTPs, or payment details.",
    "Do not download files or install applications prompted by the page.",
    "Do not call phone numbers shown on the suspicious website."
  ],
  "evidence_to_preserve": [
    "Transaction IDs, UTR numbers, recipient details, and bank SMS alerts for the transfer.",
    "Screenshot of the original message and sender phone number or email address.",
    "Copy of the suspicious link URL (do not open it again).",
    "Date and time you clicked the link."
  ],
  "official_contacts": [
    {
      "name": "National Cyber Crime Helpline (India)",
      "resource_type": "helpline",
      "value": "1930",
      "description": "Official 24x7 national helpline in India for reporting financial cyber fraud. Call immediately if money was transferred or deducted.",
      "verified": true
    },
    {
      "name": "National Cyber Crime Reporting Portal",
      "resource_type": "portal",
      "value": "https://cybercrime.gov.in/",
      "description": "Official Government of India portal for filing cybercrime complaints online.",
      "verified": true
    }
  ],
  "disclaimer": "These priorities are initial safety guidance based on the details provided, not a definitive assessment of device or account compromise. Reporting does not guarantee recovery of money or account restoration. Never share passwords, OTPs, PINs, CVVs, or complete card details with CyberShield AI."
}
```

---

## Frontend Integration Notes

1. Always treat `risk_level`, `risk_score`, and `explanation` as probabilistic guidance — display the `disclaimer` returned by the API.
2. When `POST /api/v1/analyze/screenshot` returns `risk_level: null`, display the explanation and guide the user to re-upload a clearer image or use `POST /api/v1/analyze/message` rather than showing a "Safe" badge.
3. Never ask users to enter passwords, OTPs, PINs, CVVs, or full card numbers into any CyberShield AI form.
4. Show `analysis_provider` and `is_fallback` transparently when useful (e.g., indicate when rule-based fallback analyzed a message).
5. On the first real `POST /api/v1/analyze/screenshot` call, processing may take longer while RapidOCR initializes its lazy-loaded ONNX Runtime session (using bundled PP-OCRv6 models; no runtime downloads).

---

## 7. URL Safety Scanner (Android Security Browser)

- **Method & Path:** `POST /api/v1/analyze/url`
- **Purpose:** Statically inspect a candidate URL **without fetching or visiting it** (SSRF-free) and return a deterministic navigation action (`allow`, `warn`, or `block`) for the Android WebView security browser.
- **Privacy & Redaction:** Raw query parameter values, semicolon path/matrix parameters (e.g., `;jsessionid=...`, `;token=...`), fragments, and embedded userinfo (`user:pass@`) are never logged, never cached, never sent to Gemini, and are redacted in `sanitized_url` (`;[REDACTED]` / `?[REDACTED]`).
- **Accepted Content Types:** `application/json`
- **Required Request Fields:**
  - `url` (`string`, trimmed length `1`–`2048`, must not be blank or contain ASCII control characters, newlines, or Unicode BiDi override characters such as `U+202E`)
- **Optional Request Fields:**
  - `include_ai` (`boolean`, default `false`) — when `true` and Gemini is configured, sends **only redacted URL metadata** (scheme, host, port, path segment count, boolean flags, local indicators) with a tight timeout (`6s` max total, `1` retry) and automatic rule-based fallback. Gemini can escalate risk or enrich the explanation, but can never downgrade local deterministic scores or hard-blocked schemes.
- **Possible Error Status Codes:**
  - `422` — Missing `url`, blank/whitespace-only `url`, embedded control chars/newlines, or exceeds `2048` characters.
  - `500` — Unexpected internal error (safe generic message).

### Example Request
```json
{
  "url": "http://paytm-kyc-verify.top/otp?code=123456",
  "include_ai": false
}
```

### Successful Response Schema (`200 OK`)
- `success` (`boolean`) — `true`
- `action` (`UrlAction`: `"allow"`, `"warn"`, or `"block"`)
- `risk_level` (`RiskLevel`)
- `risk_score` (`integer`, `0`–`100`)
- `scheme` (`string`) — lowercased scheme (e.g., `"https"`, `"http"`, `"javascript"`)
- `normalized_host` (`string`) — ASCII/punycode hostname (empty for non-hierarchical schemes)
- `sanitized_url` (`string`) — normalized URL with userinfo, fragments, and query values redacted
- `has_query_params` (`boolean`)
- `suspicious_indicators` (`string[]`)
- `explanation` (`string`)
- `recommended_actions` (`string[]`)
- `analysis_provider` (`AnalysisProvider`: `"rule_based"` or `"gemini"`)
- `is_fallback` (`boolean`)
- `cached` (`boolean`) — `true` when served from the bounded in-memory TTL cache
- `disclaimer` (`string`)

### Example Response (`200 OK`, blocked phishing URL)
```json
{
  "success": true,
  "action": "block",
  "risk_level": "critical",
  "risk_score": 100,
  "scheme": "http",
  "normalized_host": "paytm-kyc-verify.top",
  "sanitized_url": "http://paytm-kyc-verify.top/otp?[REDACTED]",
  "has_query_params": true,
  "suspicious_indicators": [
    "Uses a high-risk or frequently abused top-level domain (.top)",
    "References a known brand ('paytm') on a non-official domain",
    "Uses unencrypted HTTP instead of HTTPS",
    "Contains multiple sensitive account, payment, or urgency-related terms in the URL"
  ],
  "explanation": "Static URL analysis found 4 potential risk indicators (score 100/100, critical risk, recommended action: block).",
  "recommended_actions": [
    "Confirm the official domain extension of the organization before proceeding.",
    "Navigate manually to the official website or app instead of trusting this lookalike domain.",
    "Avoid entering passwords, OTPs, personal data, or payment details on HTTP sites.",
    "Do not proceed to this link. If you already opened it and shared credentials or money, use Emergency Assistance or call 1930 (India)."
  ],
  "analysis_provider": "rule_based",
  "is_fallback": false,
  "cached": false,
  "disclaimer": "Automated analysis is probabilistic and cannot guarantee that a message is safe or fraudulent. Always verify senders, links, and payment requests independently. URL inspection is static and does not fetch or visit the target website."
}
```

### Android Client Notes
- Local emulator base URL: `http://10.0.2.2:8000` (with `uvicorn --host 0.0.0.0` in debug only).
- Native OkHttp/Retrofit requests do not require browser CORS changes; keep scanning strictly in native Kotlin rather than calling backend APIs from WebView JavaScript.
- Enforce HTTPS in release builds via Android `network_security_config.xml`.

---

## 8. AI Cyber Safety Chatbot (Students)

- **Method & Path:** `POST /api/v1/chat`
- **Purpose:** Answer student cybersecurity questions about online scams/phishing, fake internships/job offers, scholarship fraud, OTP/banking fraud, suspicious links, social media account security, financial cybercrime, and general online safety.
- **AI Provider & Fallback:** Reuses the single shared Gemini client (`chat_with_gemini` in `gemini_service.py`) with prompt-injection fencing (`<UNTRUSTED_USER_QUESTION>` and `<UNTRUSTED_CHAT_HISTORY>`). Automatically falls back to beginner-friendly topic-specific guidance if Gemini is unconfigured, disabled, rate-limited, times out, or returns malformed JSON.
- **Safety & Privacy:** Never guarantees that a link, offer, scholarship, or message is safe without verification; never asks for OTPs/PINs/passwords/CVVs; never exposes API keys; never logs raw user messages or history; always attaches verified India emergency resources (`1930` and `https://cybercrime.gov.in/`) when financial cybercrime or OTP/banking fraud is detected.
- **Languages:** Supports English, Kannada, Hindi, Tamil, Telugu, Romanised regional text, and code-mixed inputs via `detect_language()`.
- **Accepted Content Types:** `application/json`
- **Required Request Fields:**
  - `message` (`string`, trimmed length `1`–`1500`, rejects blank strings, unsafe control characters, and Unicode BiDi override characters such as `U+202E`)
- **Optional Request Fields:**
  - `history` (`ChatHistoryItem[]`, max `10` items) — each item has `role` (`"user"` or `"assistant"`) and `content` (`string`, `1`–`1500` chars)
  - `language_hint` (`LanguageCode | null`, default `null`)
- **Possible Error Status Codes:**
  - `422` — Missing/blank/oversized `message`, control or BiDi characters, >`10` history items, invalid history `role`, or invalid `language_hint`.
  - `500` — Unexpected internal error (safe generic message).

### Example Request
```json
{
  "message": "A recruiter on Telegram asked for a Rs 999 registration fee for an internship. Is this safe?",
  "history": [],
  "language_hint": "en"
}
```

### Successful Response Schema (`200 OK`)
- `success` (`boolean`) — `true`
- `reply` (`string`) — beginner-friendly answer
- `topic` (`ChatTopic`: `"scams_phishing"`, `"internship_job"`, `"scholarship_fraud"`, `"otp_banking"`, `"suspicious_links"`, `"social_media_security"`, `"financial_cybercrime"`, or `"general_safety"`)
- `next_steps` (`string[]`) — practical student actions
- `official_contacts` (`OfficialResource[]`) — includes verified `1930` helpline when `emergency_guidance_included` is `true`
- `official_resources` (`OfficialResource[]`) — includes verified `https://cybercrime.gov.in/` portal when `emergency_guidance_included` is `true`
- `suggested_questions` (`string[]`) — helpful follow-up prompts
- `detected_language` (`LanguageCode | null`)
- `is_romanized` (`boolean`)
- `detected_languages` (`LanguageCode[]`)
- `emergency_guidance_included` (`boolean`)
- `analysis_provider` (`AnalysisProvider`: `"gemini"` or `"rule_based"`)
- `is_fallback` (`boolean`) — `true` when rule-based fallback handled the reply
- `disclaimer` (`string`)

---

## 9. Persistent Analysis Reports API (`X-Client-Id` Scoped)

Backed by **Neon PostgreSQL** (`DATABASE_URL` with `sslmode=require`, via `psycopg[binary]==3.3.11`). Local SQLite is intentionally **not** used in production because Render's filesystem is ephemeral.

### Client Isolation (`X-Client-Id`)
- Clients (React web app and Android browser) generate and persist a unique **UUIDv4** per installation and send it in the `X-Client-Id` header.
- **Auto-save on analysis endpoints** (`POST /api/v1/analyze/message`, `/screenshot`, `/url`):
  - When a valid UUID `X-Client-Id` header is provided, the **redacted** result is automatically saved and `report_id` is returned.
  - When `X-Client-Id` is omitted, analysis still works identically and returns `report_id: null` (backward compatible, no unscoped global storage).
  - If `X-Client-Id` is present but not a valid UUID, returns `422`.
  - Database errors are **non-fatal** to analysis endpoints (returns `200 OK` with `report_id: null`).
- **On `/api/v1/reports*` endpoints:** `X-Client-Id` is **required** (`422` if missing or invalid). Every query and delete filters strictly by `client_scope = X-Client-Id`.

### Privacy & Redaction
- Never stores raw screenshot image bytes.
- Replaces uploaded screenshot filenames with cryptographically random anonymous filenames (`screenshot_<12hex>.jpg|.jpeg|.png`) in both API responses and persisted reports; empty OCR summaries use `"Screenshot (no readable text extracted)"`.
- Reuses the hardened Phase 1A redaction pipeline (`redact_for_ai()`) before persisting `target_summary`, `explanation`, `suspicious_indicators`, `confirmed_threats`, `suspicious_characteristics`, `informational_observations`, and `recommended_actions`.
- Redacts Indian mobile numbers, emails, UPI IDs, PAN/Aadhaar, contextual bank account numbers, card numbers, OTPs, passwords (incl. multi-word and Indic-labelled), PIN/MPIN/CVV, JWT/Bearer/API keys, cookies/sessions/SID/auth/short tokens, and sensitive URL userinfo/matrix/query/fragment/path emails/opaque path tokens/schemeless query URLs.
- Supports optional `REPORT_RETENTION_DAYS` (default **`0` = disabled**, valid active range `7`–`365` days). When enabled, expired records are purged non-fatally using parameterized SQL against `created_at`.
- Applies baseline security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`) and `Cache-Control: no-store` on `/api/v1/reports*`, `/api/v1/analyze/*`, and `/api/v1/chat`.

### Endpoints

| Method & Path | Purpose | Query Params / Errors |
| :--- | :--- | :--- |
| **`GET /api/v1/reports`** | Paginated list of saved reports | `analysis_type` (`message` \| `screenshot` \| `url`), `risk_level` (`low` \| `medium` \| `high` \| `critical`), `page` (default `1`), `page_size` (default `20`, max `100`) • Errors: `422`, `503` |
| **`GET /api/v1/reports/summary`** | Aggregate counts by type and risk level | Optional `analysis_type` • Errors: `422`, `503` |
| **`GET /api/v1/reports/{report_id}`** | Full redacted details of one report | `report_id` (UUID) • Errors: `404`, `422`, `503` |
| **`DELETE /api/v1/reports`** | Delete **all** saved reports belonging to `X-Client-Id` (idempotent) | Returns `{"success": true, "deleted_count": int}` • Errors: `422`, `503` |
| **`DELETE /api/v1/reports/{report_id}`** | Delete one saved report | `report_id` (UUID) • Errors: `404`, `422`, `503` |

### Example `GET /api/v1/reports?analysis_type=url&page=1&page_size=20`
```http
GET /api/v1/reports?analysis_type=url&page=1&page_size=20 HTTP/1.1
X-Client-Id: 550e8400-e29b-41d4-a716-446655440000
```

```json
{
  "success": true,
  "items": [
    {
      "id": "b1c2d3e4-f5a6-47b8-9c0d-1e2f3a4b5c6d",
      "analysis_type": "url",
      "created_at": "2026-12-29T15:30:00Z",
      "risk_level": "critical",
      "risk_score": 80,
      "url_action": "block",
      "target_summary": "https://icici-kyc-update.xyz/login?[REDACTED]",
      "detected_language": null,
      "analysis_provider": "rule_based",
      "is_fallback": false
    }
  ],
  "total": 1,
  "page": 1,
  "page_size": 20,
  "total_pages": 1
}
```

### Example Response (`200 OK`, rule-based fallback)
```json
{
  "success": true,
  "reply": "Fake internship and job offers commonly promise high pay for simple tasks, contact students on WhatsApp or Telegram, or ask for a 'registration', 'training', or 'security deposit' fee. No legitimate internship or offer can be guaranteed safe without verifying the company directly.",
  "topic": "internship_job",
  "next_steps": [
    "Never pay registration, kit, deposit, or document-verification fees for an internship or job.",
    "Verify the recruiter's email domain and confirm the opening on the company's official careers page or college placement cell.",
    "Do not share Aadhaar/PAN copies, bank credentials, or OTPs before independent verification.",
    "If you already paid money, call 1930 (India) immediately and report at https://cybercrime.gov.in/."
  ],
  "official_contacts": [],
  "official_resources": [],
  "suggested_questions": [
    "Is a Telegram part-time job asking for a deposit a scam?",
    "How do I check if an internship offer letter is real?",
    "What if I already sent money for a fake job?"
  ],
  "detected_language": "en",
  "is_romanized": false,
  "detected_languages": ["en"],
  "emergency_guidance_included": false,
  "analysis_provider": "rule_based",
  "is_fallback": true,
  "disclaimer": "CyberShield AI provides educational cyber-safety guidance and cannot verify live links, recruiters, scholarships, or messages as guaranteed safe. Never share OTPs, passwords, PINs, CVVs, or full card details with this chatbot or anyone else."
}
```

---

## Rate Limiting & HTTP `429`

All `/api/v1/*` routes (excluding `OPTIONS` preflight) are protected by a per-process, two-layer sliding-window rate limiter (`60s` default window):

| Endpoint Bucket | Per-Client Default (Layer 1) | Global Default (Layer 2) |
| :--- | :---: | :---: |
| `POST /api/v1/analyze/message` | `20` / min | `120` / min |
| `POST /api/v1/analyze/screenshot` | `10` / min | `40` / min |
| `POST /api/v1/chat` | `20` / min | `120` / min |
| `POST /api/v1/analyze/url` | `60` / min | `300` / min |
| Other `/api/v1/*` routes | `120` / min | `600` / min |

- **`429 Too Many Requests`:** Returned with JSON body `{"detail": "Too many requests. Please wait before trying again."}`, a **`Retry-After`** header (integer seconds), standard security headers (`nosniff`, `DENY`, `no-referrer`), `Cache-Control: no-store`, and CORS headers for allowed origins.
- **Trusted proxy defaults:** `RATE_LIMIT_TRUSTED_PROXIES=""` and `RATE_LIMIT_TRUSTED_PROXY_HOPS=0`. `X-Forwarded-For` is **not** currently trusted, and `X-Real-IP` is never trusted. Proxy trust must remain disabled until Render's actual proxy chain is independently verified.
- **Limitations:** While proxy trust is disabled, Layer 1 per-client caps are inactive and only Layer 2 global safety caps run; one abusive client exhausting a shared global bucket can temporarily trigger `429` responses for other users. Counters are in-memory per process and reset on restarts or deploys.
