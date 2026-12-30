# Frontend Privacy Centre ΓÇö Implementation Handoff (for Bhuvana)

> **Audience:** Bhuvana (React frontend owner, `frontend-bhuvana` branch).
> **Scope:** Specification only ΓÇö backend APIs are **already live** on `https://cybershield-ai-1w3o.onrender.com`. No React implementation files were modified by Keerthana.

---

## 1. Navigation Location
- Add a **"Privacy Centre"** route (e.g., `/privacy`) linked from:
  1. Left Sidebar (next to *Settings* and *Reports*).
  2. A quick link card inside `SettingsPage.jsx`.
  3. Subtle `"How your data is handled"` link next to the privacy banners on `MessageAnalyzerPanel`, `ScreenshotAnalyzerPanel`, and `ReportsPage`.

---

## 2. Page Layout & Responsive Design
- **Desktop (`ΓëÑ 1024px`):** Clean 2-column summary + stacked card layout matching the existing CyberShield warm-neutral palette (`#F8F7F3` background, `#202938` ink, `#315E91` accent, `#E6E5DF` borders, `#FCF8EC` / `#EAD9AE` warning banners) and `PageHeaderBanner`.
- **Mobile (`< 768px`):** Single-column full-width cards with `16px` horizontal padding, large tap targets (`ΓëÑ 44px` height), no horizontal overflow.
- **Light/Dark Theme:** Use semantic Tailwind tokens / CSS variables (avoid hardcoded hex only where existing theme vars exist) so any future dark-mode toggle works seamlessly.

---

## 3. Required Content Sections (Copy & Structure)

1. **Privacy Overview Card**
   - Plain-English summary for college students: what CyberShield AI does, what users voluntarily submit, why it is processed, what may be saved, that Google Gemini is used when enabled, and how to delete saved reports.
   - Explicit note: *"Automated analysis cannot guarantee that any message, link, or screenshot is safe or fraudulent."*
2. **Message Analysis Privacy**
   - Analysed only when explicitly submitted.
   - Does **not** read the clipboard or monitor WhatsApp/SMS/other apps.
   - Sent over HTTPS to the backend; pattern-based redaction runs before Google Gemini processing.
   - Remind users never to submit OTPs, passwords, PINs, or CVVs.
3. **Screenshot Privacy**
   - Analysed only when explicitly selected (`.jpg`, `.jpeg`, `.png`, max 5 MB).
   - Processed strictly in memory (never written to disk, never saved in DB).
   - Original uploaded filenames are replaced immediately with anonymous names (`screenshot_<12hex>.ext`).
   - Extracted OCR text is returned in the immediate response for user review and redacted before Gemini/report storage.
   - Remind users to crop or blur sensitive details before uploading.
4. **URL Scanning Privacy**
   - Static inspection only ΓÇö the backend does **not** fetch or visit submitted URLs.
   - Query strings, fragments, `;matrix` params, userinfo, emails in paths, and opaque path tokens are stripped/redacted before caching, Gemini metadata escalation, or report storage.
5. **AI Chatbot Privacy** *(when/if chatbot is wired in web UI)*
   - Questions and up to 10 recent turns may be sent to Google Gemini after pattern-based redaction.
   - Conversations are not saved to PostgreSQL.
   - Falls back to rule-based guidance if Gemini is unavailable.
6. **Third-Party AI Disclosure (Google Gemini)**
   - Clearly state: *"When live AI analysis is enabled, redacted text and OCR-extracted text may be sent to Google Gemini (a Google-operated AI service). CyberShield AI does not control Google's data retention or processing policies, and pattern-based redaction may not catch every personal detail."*
7. **Report Storage & Retention**
   - Explain what is stored in PostgreSQL (redacted summary, risk score/level, timestamp, language, anonymous screenshot filename/type/size).
   - **Important:** Do **not** claim a production retention window unless verified. Replace the existing placeholder `"Planned Sample Retention Window"` (`retentionDays`) dropdown in `SettingsPage.jsx` with an honest status note:
     *"Automatic report expiry is controlled server-side by `REPORT_RETENTION_DAYS` (disabled by default when set to `0`). Contact the project team or delete your reports manually below."*
8. **Client Scope & Identity Notice (`X-Client-Id`)**
   - Clearly state: *"Your browser stores one random anonymous UUID (`X-Client-Id`) in `localStorage` so your saved reports stay separated from other browsers. **This is NOT a login or authenticated account** ΓÇö anyone who obtains your browser's UUID could read or delete your reports."*
   - Provide a *"Rotate Browser Client ID"* button with confirmation warning (reminds user that rotating detaches old reports unless deleted first).
9. **User Controls Card (Delete All Reports + Individual Delete)**
   - Link to `ReportsPage` for individual deletion.
   - Include **"Delete All My Reports"** destructive action with explicit confirmation modal (show warning *"This permanently deletes all saved analysis reports for this browser. This action cannot be undone."*).
10. **Privacy Reminders (Non-Obstructive)**
    - **Before message submission:** Keep existing compact banner inside `MessageAnalyzerPanel` and extend it to mention Google Gemini: *"Privacy reminder: Never paste OTPs, passwords, PINs, CVVs, or card numbers. Submitted text is redacted for known patterns and may be sent to Google Gemini for analysis."*
    - **Before screenshot submission:** Keep existing compact banner inside `ScreenshotAnalyzerPanel` mentioning in-memory OCR, anonymous filename replacement, and cropping personal info.
    - Do **not** block normal form usage with repeated modal pop-ups.

---

## 4. Exact Backend API Requirements (Already Live)

Base URL: `VITE_API_BASE_URL` (default `https://cybershield-ai-1w3o.onrender.com`)
**Header required for all `/api/v1/reports*` calls (and optional on `/analyze/*` to enable auto-save):**
```http
X-Client-Id: <single persistent UUIDv4 stored in localStorage>
Accept: application/json
```
*(Use `crypto.randomUUID()` once and persist under e.g. `cybershield_client_id`. Never generate a new UUID per request.)*

| Action | Method & Path | Query / Body | Success Response (`200 OK`) | Error Codes |
| :--- | :--- | :--- | :--- | :--- |
| **List reports** | `GET /api/v1/reports` | `?analysis_type=url\|message\|screenshot&risk_level=low\|medium\|high\|critical&page=1&page_size=20` (`page_size` max `100`) | `{ success, items: [...], total, page, page_size, total_pages }` | `422` missing/invalid UUID, `503` DB unavailable |
| **Summary counts** | `GET /api/v1/reports/summary` | Optional `?analysis_type=...` | `{ success, total_reports, by_type: { message, screenshot, url }, by_risk_level: { low, medium, high, critical, unclassified } }` | `422`, `503` |
| **Report detail** | `GET /api/v1/reports/{report_id}` | Path UUID | Full redacted `ReportDetailResponse` | `404`, `422`, `503` |
| **Delete one report** | `DELETE /api/v1/reports/{report_id}` | Path UUID | `{ "success": true, "deleted_id": "<uuid>" }` | `404`, `422`, `503` |
| **Delete ALL my reports** | **`DELETE /api/v1/reports`** | None | **`{ "success": true, "deleted_count": 5 }`** *(idempotent: `0` if empty)* | `422`, `503` |

### Response Handling Details
- **Loading state:** Disable action buttons & show spinner/skeleton during fetch or delete.
- **Empty state:** When `items.length === 0` or `total_reports === 0`, show *"No saved reports yet for this browser."*
- **Error state (`422` / `503` / network / CORS):** Show human-readable inline alert with Retry button; **never** silently swallow errors or claim deletion succeeded.
- **After successful bulk delete:** Show `"Deleted <N> saved report(s)."` toast/banner, reset local report list & summary to `0`.
- **CORS note:** Ensure exact deployed origin (`https://cybershield-ai-frontend-two.vercel.app`) and local dev origins (`http://localhost:5173`) are configured in Render's `ALLOWED_ORIGINS` (no trailing slash, no `*`).
- **Response headers:** Backend sends `Cache-Control: no-store` on `/api/v1/reports*`, `/api/v1/analyze/*`, and `/api/v1/chat`. Do **not** cache reports in `localStorage`.

---

## 5. Accessibility Requirements
- Semantic `<main>`, `<section>`, `<h1>`ΓÇô`<h2>` hierarchy.
- Confirmation modal traps focus, supports `Escape` to cancel, uses `role="alertdialog"` and `aria-labelledby`/`aria-describedby`.
- Live status announcements (`role="status"` / `aria-live="polite"`) after delete success or error.
- Keyboard-navigable buttons, sufficient color contrast (`ΓëÑ 4.5:1` for body text), descriptive button labels (never icon-only without `aria-label`).

---

## 6. Testing Checklist for Bhuvana
- [ ] Single persistent UUIDv4 generated once and reused across reload, `/analyze/message`, `/analyze/screenshot`, and `/reports*`.
- [ ] `ReportsPage` loads live data from backend (no mock `SECURITY_REPORTS`).
- [ ] Individual delete prompts confirmation, calls `DELETE /api/v1/reports/{id}`, updates list and summary.
- [ ] "Delete All My Reports" prompts confirmation, calls `DELETE /api/v1/reports`, displays exact `deleted_count`, refreshes list/summary to empty state.
- [ ] Repeating bulk delete safely returns `deleted_count: 0`.
- [ ] Rotating `X-Client-Id` detaches from old reports and creates a clean empty view.
- [ ] Placeholder `"Planned Sample Retention Window"` removed or clearly marked inactive.
- [ ] Screenshot UI displays anonymous `screenshot_<12hex>.ext` without breaking layout.
- [ ] Offline / `503` / `422` errors display clearly with Retry button.
- [ ] Zero raw messages, OCR text, or reports stored in `localStorage`/`sessionStorage`.
- [ ] Verified in desktop (`1280px+`) and mobile (`375px`) viewports and with keyboard navigation.
