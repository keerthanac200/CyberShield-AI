# CyberShield AI — Privacy Policy (Project Draft)

> **Draft Notice:** This document is a project privacy-policy draft prepared for academic/project review. It **requires formal review before public or production release**. Nothing in this document claims legal compliance, regulatory certification, or third-party audit approval.

**Last Updated:** 2026-12-30
**Applies To:** CyberShield AI FastAPI Backend (`https://cybershield-ai-1w3o.onrender.com`), CyberShield AI Android Security Browser (`com.cybershield.browser`), and CyberShield AI React Web Platform (`https://cybershield-ai-frontend-two.vercel.app/`).

---

## 1. Introduction

CyberShield AI is a cyber-safety platform designed to help college students and everyday users assess suspicious messages, screenshots, URLs, and online scam scenarios. This policy explains, based strictly on the current implementation, what information is processed, how it is protected, what may be stored, and what controls users have.

CyberShield AI is an **automated educational and risk-assessment tool**. It cannot guarantee that any message, screenshot, website, offer, or link is safe or fraudulent.

---

## 2. Information We Collect and Voluntarily Submitted Information

CyberShield AI does **not** require user accounts, names, phone numbers, email addresses, passwords, or logins.

### Information you voluntarily submit
- **Messages:** Suspicious SMS, WhatsApp, email, job, or scholarship text submitted to the Message Analyzer.
- **Screenshots:** JPG, JPEG, or PNG images explicitly selected and uploaded for OCR text extraction.
- **URLs:** Web addresses entered into the Android Security Browser, tapped from external apps when CyberShield is chosen as the browser, or submitted to the URL scanner.
- **Chatbot questions:** Questions and up to 10 recent turns of in-session conversation history sent to the Cyber Safety Assistant.
- **Incident help flags:** Optional incident selections and brief notes submitted to *"What If I Already Clicked?"*.

### Technical / client identifiers
- **Anonymous Client UUID (`X-Client-Id`):** Each Android installation generates and stores one random UUID in app-private `SharedPreferences` (`allowBackup="false"`). It is used solely to scope saved analysis reports to that installation. *(It is a client-scoping identifier, not an authenticated login system.)*
- **Local UI preferences:**
  - Android: selected theme mode (`system`, `light`, or `dark`) in `SharedPreferences`.
  - React web app: display name/role label, planned retention dropdown preference (placeholder), and sidebar collapse state in browser `localStorage`.

### Information CyberShield AI does NOT automatically collect
- No automatic clipboard reading.
- No automatic monitoring of WhatsApp, SMS, Telegram, email, or other apps.
- No automatic screenshot capture.
- No SMS, Contacts, Call Log, Camera, Microphone, Location, Accessibility, or Storage permissions on Android (`android.permission.INTERNET` only).

---

## 3. Why Information Is Processed

- To detect heuristic and AI-assisted indicators of scams, phishing, fake internships/scholarships, and malicious links.
- To extract text from user-submitted screenshots using on-server RapidOCR (CPU ONNX Runtime).
- To provide step-by-step cybersecurity guidance and verified Indian emergency resources (`1930`, `https://cybercrime.gov.in/`).
- To save redacted analysis summaries and verdicts so users can review or delete their history.

---

## 4. Third-Party Processing (Google Gemini)

When `GEMINI_API_KEY` is configured and live AI is active, CyberShield AI sends processed content to **Google Gemini** (`generativelanguage.googleapis.com`), an external AI service operated by Google, for:
- Scam message analysis (and OCR-extracted screenshot text routed through the same pipeline).
- Cyber Safety Assistant responses (current question + up to 10 recent session turns).
- Optional URL metadata analysis when `include_ai=true` (strictly redacted metadata only — never raw query values, fragments, or userinfo).

**Before sending text to Google Gemini**, CyberShield AI applies `redact_for_ai()` to mask recognized patterns such as OTPs, passwords (including common Indic-labelled passwords), UPI PINs/MPINs/CVVs, Aadhaar-like 12-digit numbers, PAN numbers, contextual bank account numbers, Indian mobile numbers, emails, common UPI handles, JWTs/Bearer tokens/API keys, `Cookie:`/`session=`/`sid=`/`auth=`/`token=` values, and sensitive URL components.

**Important disclosure:** Pattern-based redaction cannot guarantee that every personal detail (such as free-form names, postal addresses, or unlisted UPI handles) is removed. CyberShield AI does **not** make representations about how Google retains, reviews, or processes data sent to Gemini. Refer to Google's own API privacy terms for details.

---

## 5. Screenshot & OCR Processing

- Uploaded screenshots are validated (`.jpg`, `.jpeg`, `.png`; MIME type; magic bytes; default max 5 MB) **strictly in memory** and are **never written to disk** or saved in the database.
- Raw image bytes are cleared from memory (`image_bytes = b""`) before calling Gemini.
- Original uploaded filenames are replaced immediately with cryptographically random anonymous filenames (`screenshot_<12hex>.ext`). Original filenames are not stored, returned, or logged.
- RapidOCR extracts text inside memory and logs only numeric timing and character-count metrics.
- The immediate HTTP response returns `extracted_text` so the user can inspect what OCR read; the database report stores only a **redacted** summary (never image bytes).

---

## 6. URL Scanning & Android Browsing

- The backend inspects submitted URLs **statically** without fetching or visiting them (SSRF-free).
- Raw URLs are transmitted over HTTPS to the backend so static rules can inspect query parameters for open redirects or dangerous schemes.
- Before caching, logging, sending to Gemini, or persisting in reports, query values, semicolon matrix parameters (`;jsessionid=...`), fragments, embedded `user:pass@` credentials, emails in paths, and long opaque path tokens are stripped or redacted.
- Android WebView stores first-party cookies, site `localStorage`, cache, and back/forward history locally on the device while you browse. Third-party cookies are disabled, file/content access is disabled, mixed content is blocked, Safe Browsing is enabled, and TLS certificate errors are unconditionally cancelled. Users can clear WebView browsing data inside the Android Privacy Centre.

---

## 7. Persistent Report Storage, Retention & Deletion

### What is stored
When a valid `X-Client-Id` UUID header is supplied, CyberShield AI saves redacted analysis records to **Neon PostgreSQL**:
- Report UUID, `client_scope` UUID, analysis type (`message`, `screenshot`, `url`), timestamp (`created_at`), risk level/score, URL action, normalized host/scheme, anonymous screenshot filename/content type/size, language metadata, analysis provider/fallback flags, and **redacted** `target_summary`, `explanation`, evidence lists, and `recommended_actions`.

### Retention
- Automatic retention cleanup is controlled by the backend environment variable `REPORT_RETENTION_DAYS`.
- **`REPORT_RETENTION_DAYS=0` disables automatic expiry cleanup** (the repository default).
- When set to a positive value (`7`–`365` days), expired records older than the configured window are deleted using parameterized SQL against `created_at` on startup.
- **Note:** This policy does not claim a specific retention window is active on the deployed production server unless the environment configuration is explicitly verified.

### Deletion
- **Single report:** `DELETE /api/v1/reports/{report_id}` (scoped to `X-Client-Id`).
- **All reports for your device/browser:** `DELETE /api/v1/reports` (scoped to `X-Client-Id`).
- **Android local data:** Users can clear WebView browsing data inside the app's Privacy Centre and can wipe all app-private data via Android **Settings → Apps → CyberShield Browser → Storage → Clear Data**.

---

## 8. Implemented Security Measures

Only controls verified in the current codebase are listed:
- HTTPS enforcement on Android (`usesCleartextTraffic="false"`, `network_security_config.xml`) and backend Gemini requests.
- Pattern-based redaction before Gemini calls and before PostgreSQL persistence.
- Parameterized SQL queries (`psycopg` v3) across all database operations.
- Strict CORS origin allowlist (wildcards ignored).
- Security response headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `Cache-Control: no-store` on `/api/v1/reports*`, `/api/v1/analyze/*`, and `/api/v1/chat`).
- Hardened Android WebView (no `@JavascriptInterface`, no file/content access, third-party cookies off, Safe Browsing on, SSL errors cancelled, dangerous URI schemes blocked).
- Explicit confirmation dialog before APK/XAPK/risky downloads; no automatic APK installation.
- Minimal Android permission (`INTERNET` only) and `android:allowBackup="false"` with explicit Android 12+ extraction exclusions.

---

## 9. Known Limitations

- `X-Client-Id` isolates reports per installation/browser UUID, but is **not** a password-authenticated identity system. Anyone who obtains a client's UUID could read or delete that client's reports.
- Automated redaction is pattern-based and may miss unusual formats (e.g., free-form names, postal addresses, uncommon UPI handles, or short `< 20`-char hex path tokens).
- Android's system `DownloadManager` handles confirmed downloads outside CyberShield's WebView redirect scanner.
- In-memory backend rate limiting and account-based auth are not currently implemented.

---

## 10. Children's & Student Privacy Considerations

CyberShield AI is designed for college students and general online-safety awareness. It does not intentionally collect personal profiles, school IDs, birth dates, or persistent tracking data about minors. Users (especially younger students) should **never** submit OTPs, passwords, Aadhaar/PAN numbers, photos of IDs, or banking credentials into any analyzer or chat prompt.

---

## 11. Policy Updates

This draft policy may be updated as features, retention policies, or security controls evolve. Material changes to data collection, storage, or third-party AI processing should be reflected in this document and in the in-app Privacy Centres before deployment.

---

## 12. Contact Information

`[PLACEHOLDER — Insert official project team privacy contact email or repository issue tracker before public release.]`
