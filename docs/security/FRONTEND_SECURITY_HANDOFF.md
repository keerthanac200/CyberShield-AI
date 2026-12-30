# Frontend Security Review & Handoff (Read-Only Audit)

> **Scope:** Read-only security audit of `origin/frontend-bhuvana` (`frontend/`). No React implementation files were modified.
> **Owner:** Bhuvana (`frontend-bhuvana` branch).

---

## 1. Positive Findings (Verified Clean)
- **No hardcoded API keys or backend secrets** found in `frontend/src/`.
- **No XSS sinks:** Zero uses of `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `new Function`.
- **No sensitive `console.log` leakage** in `frontend/src/`.
- **Safe object URL lifecycle:** `ScreenshotAnalyzerPanel.jsx:46-51` properly revokes `URL.createObjectURL(selectedFile)` on cleanup.
- **Minimal `localStorage` usage:** Only two keys (`cybershield_stage32_local_settings` and sidebar collapse state); zero analysis messages, OCR text, or reports stored locally.
- **Safe API client:** `apiClient.js` enforces HTTPS default base URL, timeouts, `AbortController`, and safe JSON error parsing.

---

## 2. Findings & Recommended Actions for Bhuvana

| Severity | Finding | Location | Recommended Fix |
| :---: | :--- | :--- | :--- |
| **HIGH** | **Missing `X-Client-Id` header & live Reports integration** | `frontend/src/services/cybershieldApi.js`, `frontend/src/pages/ReportsPage.jsx` | Generate/persist one UUIDv4 in `localStorage` (`crypto.randomUUID()`), attach `X-Client-Id` on `/analyze/message`, `/analyze/screenshot`, and `/api/v1/reports*`, and replace static mock `SECURITY_REPORTS` with live API calls (incl. `DELETE /api/v1/reports`). |
| **HIGH** | **Missing explicit Google Gemini disclosure on analyzer panels** | `MessageAnalyzerPanel.jsx`, `ScreenshotAnalyzerPanel.jsx` | Extend existing privacy banners to disclose that redacted text/OCR may be sent to Google Gemini when live AI is enabled. |
| **MEDIUM** | **No CSP or security response headers config in repo** | `frontend/index.html` / deployment config | Add `vercel.json` with `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and a tested Content-Security-Policy allowing `connect-src 'self' https://cybershield-ai-1w3o.onrender.com`. |
| **MEDIUM** | **External Google Fonts expose visitor IP/UA on load** | `frontend/index.html:7-12` | Self-host `Inter` and `JetBrains Mono` (e.g., `@fontsource` or static `.woff2` files) to eliminate third-party font requests on page load. |
| **MEDIUM** | **Misleading `"Planned Sample Retention Window"` control** | `frontend/src/pages/SettingsPage.jsx` | Remove or replace with honest status text referencing server-side `REPORT_RETENTION_DAYS` (default `0` = disabled). |
| **LOW** | **Unmasked OCR text copy/display** | `ScreenshotAnalyzerPanel.jsx` | Keep `extracted_text` readable for verification, and add a concise note reminding users to clear their clipboard if they copy OCR text containing sensitive info. |
| **LOW** | **CORS origin alignment** | Render Dashboard `ALLOWED_ORIGINS` (user/Keerthana) | Verify `https://cybershield-ai-frontend-two.vercel.app` (exact, no trailing slash) and `http://localhost:5173` are present in Render's `ALLOWED_ORIGINS`. |

---

## 3. Dependency Check (Read-Only from `origin/frontend-bhuvana:frontend/package.json`)
- Direct runtime deps: `react ^19.3.1`, `react-dom ^19.3.1`, `react-router-dom ^7.18.8`, `lucide-react ^1.96.0`.
- Dev deps: `vite ^8.4.6`, `@vitejs/plugin-react ^6.4.0`, `tailwindcss ^4.3.5`, `@tailwindcss/vite ^4.3.5`.
- *Limitation:* `npm audit` was **not** executed because `frontend/` is not checked out on `backend-keerthana` and offline sandbox blocks registry queries. Recommend Bhuvana run `npm audit --omit=dev` locally on `frontend-bhuvana`.
