# CyberShield AI — Android Security Browser

Kotlin + Jetpack Compose + hardened Android WebView browser inside `android/`.

## Implemented Features (Increments 1–3)

- **Increment 1 — Browser UI & WebView Hardening**
  - Address/search bar (Google default search: `https://www.google.com/search?q=...`)
  - Home, Back, Forward, Refresh/Stop, and loading progress bar
  - Hardened WebView: Safe Browsing enabled (`minSdk = 26`), local file/content access off, mixed content disabled, third-party cookies off, multi-window pop-ups off, no `@JavascriptInterface`, unconditional TLS error cancellation, permission/geolocation denials
  - HTTPS-only `network_security_config.xml` and `INTERNET` permission only
- **Increment 2 — Live URL Scanning Integration**
  - Calls `POST https://cybershield-ai-1w3o.onrender.com/api/v1/analyze/url` (`include_ai: false`) before every top-level navigation and redirect
  - `ALLOW`: loads website cleanly without duplicate scan loops
  - `WARN`: displays `WarningOverlay` with risk score, indicators, disclaimer, **Go Back (Safe)**, **Retry Scan** (when backend unavailable), and **Continue Anyway**
  - `BLOCK`: displays non-bypassable `BlockedOverlay` with verified India emergency info (`1930` / `https://cybercrime.gov.in/`)
  - Fails safely to an unverified `WARN` screen if the backend is unreachable/times out
- **Increment 3 — Download Security & Polish**
  - Intercepts downloads via WebView `setDownloadListener`
  - Reuses the URL scanner to check download URLs (`BLOCK` verdicts cannot be bypassed)
  - Requires explicit `ApkDownloadDialog` confirmation (file name, source website, sanitized URL, security warning, Cancel / Confirm Download) for APK/XAPK, risky executables, and warned/unverified downloads
  - Never automatically installs APK files (no `REQUEST_INSTALL_PACKAGES` or broad storage permissions)
  - Handles download failures and unsupported schemes (`blob:`, `data:`, `file:`, `intent:`) gracefully

## Build & Unit Tests

```powershell
cd android
.\gradlew.bat testDebugUnitTest assembleDebug
```

Debug APK output: `android/app/build/outputs/apk/debug/app-debug.apk`
