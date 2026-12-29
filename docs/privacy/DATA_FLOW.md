# CyberShield AI — Verified Data Flow Documentation

> Reflects **strictly implemented** backend, Android, and read-only React frontend (`origin/frontend-bhuvana`) behaviour as of commit `c7729b4` (plus Phase 1C/1D changes in this branch). Hypothetical or unimplemented controls are explicitly noted as limitations.

---

## 1. Message Analysis Flow

```text
User (enters suspicious text)
  → React Web App / Client (POST /api/v1/analyze/message)
  → FastAPI route (backend/app/api/routes/message.py)
  → Local language detection & rule engine (receives ORIGINAL unmodified text)
  → If AI_PROVIDER != rule_based and GEMINI_API_KEY configured:
       redact_for_ai(text)   ← strips OTP/PIN/CVV/passwords/PAN/Aadhaar/phones/
                               emails/UPI IDs/tokens/URL secrets
       → Google Gemini API (generativelanguage.googleapis.com)
       → Strict JSON schema validation (falls back to local rules on failure)
  → HTTP Response (analysis result + optional report_id, Cache-Control: no-store)
  → If valid X-Client-Id header present:
       redact_sensitive_text(raw_message) + redact all evidence/action lists
       → Neon PostgreSQL (analysis_reports table, parameterized SQL)
```

- **Data transmitted to backend:** Submitted text (up to 5,000 chars), optional `language_hint`, optional `X-Client-Id`.
- **Data redacted before Gemini:** Pattern-matched PII/credentials/tokens/URL query & path secrets (`redact_for_ai()`).
- **Data stored:** Only when valid `X-Client-Id` is sent and DB is reachable; stores redacted `target_summary` (max 240 chars), redacted `explanation`, redacted evidence/action arrays, risk score/level, language metadata, timestamp.
- **Data not intentionally collected:** Clipboard contents, SMS/WhatsApp inbox, user name/account/login.
- **Known limitation:** `redact_for_ai()` is pattern-based and cannot guarantee removal of free-form names, postal addresses, or unlisted UPI handles.

---

## 2. Screenshot OCR Analysis Flow

```text
User (explicitly selects JPG/JPEG/PNG screenshot ≤ 5 MB)
  → Client (multipart/form-data POST /api/v1/analyze/screenshot)
  → validators.py (in-memory size, extension, MIME, and magic-byte validation)
  → Anonymous filename generated: screenshot_<12hex>.ext (original name discarded)
  → ocr_service.py (in-memory Pillow decode + RapidOCR CPU ONNX; closes image, gc.collect())
  → image_bytes cleared to b"" BEFORE calling AI analysis
  → If extracted_text ≥ 3 chars:
       Same Message Analysis Flow (local rules on original OCR text; redact_for_ai() before Gemini)
  → HTTP Response (anonymous filename, content_type, file_size_bytes, extracted_text, verdict, report_id)
  → If valid X-Client-Id header present:
       Saves anonymous filename + metadata + redacted OCR summary
       (empty OCR → "Screenshot (no readable text extracted)")
       NEVER stores raw image bytes or original filename
```

- **Data logged:** Numeric OCR metrics only (`preprocess_ms`, `ocr_ms`, `total_ms`, dimensions, `extracted_chars`). Never logs image bytes, OCR text, or original filenames.
- **Known limitation:** The immediate HTTP response returns unredacted `extracted_text` so the user can inspect what OCR read.

---

## 3. URL Analysis Flow (Android Security Browser)

```text
User enters URL / taps external HTTP/HTTPS link / WebView redirect
  → Android UrlPolicy (blocks dangerous/external schemes locally before network)
  → Android HttpUrlScannerClient (HTTPS POST /api/v1/analyze/url with X-Client-Id)
  → Backend url_service.py (STATIC inspection only — NEVER fetches target URL; zero SSRF)
  → In-memory TTL cache (keyed without raw query/fragment/userinfo)
  → Optional Gemini metadata escalation (ONLY when include_ai=true):
       Sends strictly redacted metadata (scheme, host, port, segment count, boolean flags,
       matched keywords, local score/indicators — NEVER raw query values/fragments/userinfo)
       Gemini can escalate risk, NEVER downgrade local BLOCK or WARN floors
  → Verdict (ALLOW / WARN / BLOCK) returned with sanitized_url (Cache-Control: no-store)
  → If valid X-Client-Id header present:
       Stores sanitized_url + redacted explanation/evidence in Neon PostgreSQL
  → Android Browser:
       ALLOW → WebView loads URL
       WARN  → WarningOverlay (user confirmation required; backend errors fail safe to WARN)
       BLOCK → BlockedOverlay (cannot be bypassed)
```

- **Android local cache:** `UrlScanRepository` caches verdicts in RAM keyed by SHA-256 hash of the URL (never caches backend-unavailable failures).
- **Known limitation:** Raw URLs are sent over HTTPS to the backend for static inspection; confirmed downloads via Android `DownloadManager` follow HTTP redirects outside WebView's redirect gate.

---

## 4. AI Cyber Safety Chatbot Flow

```text
User sends question (in-app Assistant tab, up to 1,500 chars)
  → Android HttpChatClient (HTTPS POST /api/v1/chat; omits X-Client-Id)
  → Backend chatbot_service.py:
       - Language detection, topic classification, emergency check (original text + history)
       - If Gemini configured and AI_PROVIDER != rule_based:
            redact_for_ai(message) + per-turn redact_for_ai(history) (max 10 turns)
            → Google Gemini API (fenced in <UNTRUSTED_USER_QUESTION> & <UNTRUSTED_CHAT_HISTORY>)
       - On Gemini failure/timeout/unconfigured: beginner-friendly rule-based fallback
       - Verified Indian emergency resources (1930 & cybercrime.gov.in) attached when warranted
  → HTTP Response (reply, topic, next_steps, contacts, disclaimer; Cache-Control: no-store)
  → NOT persisted to PostgreSQL (conversations stay strictly in RAM on Android until closed/cleared)
```

---

## 5. Persistent Reports & Deletion Flow

```text
Saved Analysis Report (message / screenshot / url)
  → redact_sensitive_text() (calls redact_for_ai() before whitespace collapse + truncation)
  → Parameterized INSERT into Neon PostgreSQL (analysis_reports)
  → Client-scoped retrieval (X-Client-Id required; 422 if missing/invalid):
       GET    /api/v1/reports                 (paginated list, optional type/risk filters)
       GET    /api/v1/reports/summary         (aggregate counts)
       GET    /api/v1/reports/{report_id}     (redacted detail)
       DELETE /api/v1/reports/{report_id}     (single-record delete, client-scoped)
       DELETE /api/v1/reports                 (bulk delete ALL records for X-Client-Id)
  → Automatic expiry cleanup:
       REPORT_RETENTION_DAYS=0 (DEFAULT) → DISABLED (no automatic deletion)
       REPORT_RETENTION_DAYS=7..365      → Deletes rows where created_at < NOW() - interval
```

- **Deletion guarantee:** Both single and bulk `DELETE` execute parameterized SQL scoped by `WHERE client_scope = %s`, preventing cross-client deletion.
- **Known limitation:** `X-Client-Id` is a client-supplied UUID without server-issued authentication proof. Anyone possessing a UUID can read or delete that UUID's reports.
