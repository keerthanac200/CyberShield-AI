# CyberShield AI — Android Security Browser

Kotlin + Jetpack Compose + hardened Android WebView browser inside `android/` (`applicationId = com.cybershield.browser`, `minSdk = 26`, `targetSdk = 36`, `compileSdk = 36`).

## Implemented Features

- **Home Security Dashboard**
  - Connects to the live backend `GET /api/v1/reports/summary` for exact full-history totals (`Websites Scanned`, `Low Risk`, `Medium Risk`, `High / Critical Risk`, and `Average Risk Score`).
  - Displays the latest 5 URL records (`pageSize = 5`, newest-first) with zero demo data and race-safe refresh handling.
- **Hardened Security Browser**
  - Address/search bar (Google default search: `https://www.google.com/search?q=...`), Home, Back, Forward, Refresh/Stop, and loading progress.
  - Pre-load URL scanning via `POST /api/v1/analyze/url` (`include_ai: false`) with redirect re-checks, strict HTTPS/host/authority/port validation (supporting IDNs and IPv6), and local scheme blocking for both main-frame and `<iframe>`/subframe navigations.
  - `ALLOW`: loads once and preserves WebView Back/Forward history without reloading or rescanning approved session steps.
  - `WARN`: displays `WarningOverlay` with explicit user confirmation and Retry when the backend is unavailable.
  - `BLOCK`: displays non-bypassable `BlockedOverlay` with tappable official India emergency assistance (`1930` via `ACTION_DIAL` and `https://cybercrime.gov.in/` via scanned in-app browsing).
  - Unconditional TLS error cancellation (differentiating `SSL_IDMISMATCH`, expired, and untrusted certs), Safe Browsing enabled, third-party cookies/file access/content access/mixed content/pop-ups/geolocation/`@JavascriptInterface` disabled, and safe `onRenderProcessGone` recovery to Home without auto-reloading unverified URLs.
  - External `ACTION_VIEW` (`http`/`https`) handling reading only `intent.dataString` and `RoleManager.ROLE_BROWSER` default-browser integration.
- **Redirect-Safe Download Protection**
  - App-managed HTTPS downloader (`HttpURLConnection` with `instanceFollowRedirects = false`) replacing system `DownloadManager` so every redirect hop (max 5, loop-checked, HTTPS-only) is validated and scanned on the exact connection written to disk.
  - Explicit `ApkDownloadDialog` confirmation for `.apk`, `.xapk`, `.apks`, `.apkm`, APK MIME types, risky executables, and warned/unverified downloads (never auto-installs; zero extra storage or install permissions).
  - `MediaStore.Downloads` on API 29+ and app-specific `getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)` on API 26–28.
- **Browsing History (Reports)**
  - Client-scoped persistent history (`X-Client-Id` UUIDv4 in app-private `SharedPreferences`), type/risk filters, pagination, structured detail view, single-record deletion with confirmation, and safe HTTP `429` (`Retry-After`) / `413` handling.
- **Cyber Safety Assistant**
  - Live `POST /api/v1/chat` integration (in-memory only, code-point-safe Unicode/emoji length handling up to 1000 code points, alternating conversation history across failures/retries, tappable official resources, zero fake replies).
- **Security Settings & Privacy Centre**
  - Persistent Light / Dark / System theme selector (with dark-mode launch theme `values-night/themes.xml`).
  - Transparent privacy disclosures clarifying Android scope (URL scans & chatbot messages) vs. web app scope (message & screenshot analysis), pattern-based redaction limits, `REPORT_RETENTION_DAYS`, and `X-Client-Id` limitations.
  - Complete **Clear Browsing Data** (WebView cookies with callback-gated `flush()`, cache, history, form data, WebStorage, geolocation permissions, WebView database/HTTP auth, `UrlScanRepository` cache, and browser session state) and **Delete All History** (`DELETE /api/v1/reports`) with confirmation dialogs.
- **Permissions & Backup**
  - `INTERNET` permission only; `android:allowBackup="false"`, `usesCleartextTraffic="false"`, system-CA `network_security_config.xml`, and `cybershield_prefs.xml` / `webview.db` / `webviewCache.db` / `app_webview/` excluded from backup & device-transfer rules.

## Build & Unit Tests

```powershell
cd android
.\gradlew.bat testDebugUnitTest assembleDebug
```

Debug APK output: `android/app/build/outputs/apk/debug/app-debug.apk`.
Release builds require signing credentials via `CYBERSHIELD_STORE_FILE`, `CYBERSHIELD_STORE_PASSWORD`, `CYBERSHIELD_KEY_ALIAS`, and `CYBERSHIELD_KEY_PASSWORD` environment variables or a gitignored `android/keystore.properties` (unsigned release builds are rejected).
