# CyberShield AI — Phase 1D Comprehensive Security Audit

**Audit Date:** 2026-12-30
**Scope:** Backend (`backend-keerthana`, commit `c7729b4`), Android (`android/`), React Frontend (read-only `origin/frontend-bhuvana`), AI/Gemini layer, Database layer, and Dependency inventories.
**Important:** No destructive tests were run against production. No secrets or signing credentials were accessed. Automated CVE scanners requiring internet registries (`pip-audit`, `npm audit`) were **not** executed during the initial Phase 1D audit; subsequent container vulnerability scanning via Aqua Security Trivy (GitHub Actions run `#4`) is documented in **Section G**.

---

## Executive Summary

| Severity | Count | Fixed in Phase 1C/1D | Remaining (Documented / Follow-up) |
| :--- | :---: | :---: | :--- |
| **CRITICAL** | **0** | 0 | None found |
| **HIGH** | **3** | 0 (mitigated / handoff) | 1 backend (`X-Client-Id` bearer-model / rate limiting), 2 frontend handoff (missing `X-Client-Id` + Gemini disclosure for Bhuvana) |
| **MEDIUM** | **7** | **3** (Android backup rules, WebView clear-data control, Android chat `X-Client-Id` removal — see Low too) | 4 remaining (`DownloadManager` redirect gap, DB connection pooling, frontend CSP/fonts, frontend retention UI) |
| **LOW** | **5** | **2** (Android Privacy Centre disclosures, non-obstructive reminders) | 3 remaining (R8 minification disabled intentionally, pattern-based redaction limits, generic exception-handler logging polish) |

---

## A. Backend Security Audit

| Control | Status | Evidence / Notes |
| :--- | :---: | :--- |
| Input validation & size limits | **PASS** | Pydantic `Field` max lengths (`message`: 5,000, `url`: 2,048, `chat`: 1,500, `history`: 10, `incident`: 2,000); rejects blank, control, and Unicode BiDi (`U+202E`, etc.) characters (`schemas.py`). |
| File upload validation | **PASS** | `validators.py`: streams in 64 KB chunks, max 5 MB default, strict `.jpg`/`.jpeg`/`.png`, MIME check, magic-byte header verification, closes `UploadFile` in `finally`. |
| OCR processing | **PASS** | `ocr_service.py`: in-memory `io.BytesIO`, decompression-bomb protection (`MAX_IMAGE_DIMENSION = 10_000`, `OCR_MAX_IMAGE_PIXELS`), CPU-only ONNX, bounded concurrency semaphore, `gc.collect()`, numeric-only logs. |
| URL validation & SSRF | **PASS** | `url_service.py`: strictly static analysis — **zero** outbound HTTP requests to submitted URLs. Blocks `javascript:`, `vbscript:`, `data:`, `file:`, `content:`, `blob:`, `intent:`, etc. |
| Dangerous schemes & BiDi | **PASS** | Rejected in both `UrlAnalysisRequest` validator and `_evaluate_heuristics()`. |
| SQL injection protection | **PASS** | Every SQL statement in `report_service.py` uses parameterized `psycopg` `%s` placeholders. Zero string-interpolated user values. |
| Report client isolation & bulk delete | **PASS** | Every query/delete filters strictly by `client_scope = %s` via `Depends(require_client_id)`. `DELETE /api/v1/reports` is scoped and idempotent. |
| Sensitive information redaction | **PASS** | `redact_for_ai()` (Phase 1A) + `redact_sensitive_text()` reusing `redact_for_ai()` (Phase 1B). Anonymous random screenshot filenames (`screenshot_<12hex>.ext`). |
| CORS | **PASS** | Strict origin allowlist (`ALLOWED_ORIGINS`); wildcard `*` ignored (`security.py:52-54`); `allow_credentials=False`. |
| Security headers | **PASS** | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `Cache-Control: no-store` on `/api/v1/reports*`, `/api/v1/analyze/*`, `/api/v1/chat`. |
| Error handling & logging | **PASS** | `safe_exception_handler` logs `method`, route template (`route.path`), and `type(exc).__name__` only; generic 500 JSON returned. Retention/delete logs record integer counts only. |
| Rate limiting | **MITIGATED (two-layer, per-process)** | Implemented in `backend/app/utils/rate_limit.py` and enforced in `main.py` middleware (`429 Too Many Requests` + `Retry-After` + security/CORS headers). **Layer 2 (global safety caps, always active, non-evictable):** `/analyze/message` (`120/min`), `/analyze/screenshot` (`40/min`), `/chat` (`120/min`), `/analyze/url` (`300/min`), general `/api/v1/*` (`600/min`). **Layer 1 (per-client IP, active only when proxy config is verified):** `20/10/20/60/120` per min. `RATE_LIMIT_TRUSTED_PROXY_HOPS` defaults to `0` and `RATE_LIMIT_TRUSTED_PROXIES` defaults to `""` so unverified shared Render proxy IPs fall back to global caps instead of falsely throttling all users. Salted SHA-256 keys (no raw IPs/payloads stored or logged); `X-Client-Id` never bypasses global caps. **Limitation:** per-process only — resets on restarts and is not shared across multiple instances. |
| `X-Client-Id` auth model | **GAP (HIGH — design)** | Random UUIDv4 provides client-scoped data isolation, **not** cryptographic proof-of-possession. Documented honestly in `PRIVACY_POLICY.md`, Android Privacy Centre, and frontend handoff. |

---

## B. Android Security Audit (`android/`)

| Control | Status | Evidence / Notes |
| :--- | :---: | :--- |
| Manifest & permissions | **PASS** | Only `android.permission.INTERNET` declared. Zero SMS, Contacts, Call Log, Accessibility, Camera, Mic, Storage, or `REQUEST_INSTALL_PACKAGES`. |
| Cleartext / HTTPS enforcement | **PASS** | `usesCleartextTraffic="false"`, `network_security_config.xml` sets `cleartextTrafficPermitted="false"` with system trust anchors only. |
| WebView hardening | **PASS** | `SafeWebViewClient.kt`: `allowFileAccess=false`, `allowContentAccess=false`, `allowFileAccessFromFileURLs=false`, `allowUniversalAccessFromFileURLs=false`, `MIXED_CONTENT_NEVER_ALLOW`, `safeBrowsingEnabled=true`, `setSupportMultipleWindows(false)`, `javaScriptCanOpenWindowsAutomatically=false`, `setGeolocationEnabled(false)`, `setAcceptThirdPartyCookies(false)`, zero `@JavascriptInterface` bridges. |
| TLS certificate errors | **PASS** | `onReceivedSslError` unconditionally calls `handler?.cancel()` and `view?.stopLoading()`. |
| External intents & deep links | **PASS** | `MainActivity.kt`: `ACTION_VIEW` for `http`/`https`, `singleTask`, reads **only** `intent.dataString` (ignores `EXTRA_HEADERS`, `ClipData`, `EXTRA_TEXT`), forces `forceRescan = true`. |
| Redirect scanning | **PASS** | `shouldOverrideUrlLoading` + `onPageStarted` defense-in-depth re-check redirects before loading. |
| APK download protection | **PASS** | `DownloadPolicy.kt` + `SafeDownloader.kt`: filename sanitization, explicit confirmation dialog for APK/XAPK/risky/WARN downloads, never bypasses `BLOCK`, never auto-installs. **Note (MEDIUM):** `DownloadManager` follows HTTP redirects outside WebView's scanner. |
| Backup / extraction rules | **FIXED (MEDIUM)** | Previously commented-out templates. Updated `backup_rules.xml` and `data_extraction_rules.xml` to explicitly exclude `cybershield_prefs.xml` and WebView storage from both `<cloud-backup>` and `<device-transfer>`. |
| WebView data clearing | **FIXED (MEDIUM)** | Added **"Clear WebView Data"** button in Android Privacy Centre clearing cookies, `WebStorage`, cache, history, and form data. |
| Chat `X-Client-Id` minimization | **FIXED (LOW)** | Stopped passing `clientIdProvider` to `HttpChatClient` since `/api/v1/chat` is stateless/ephemeral. |
| Release signing | **PASS** | `android/app/build.gradle.kts` reads signing credentials exclusively from env vars / gitignored `keystore.properties`. Zero hardcoded passwords. *(Keystore files were not read.)* |
| R8 minification | **NOTE (LOW)** | `isMinifyEnabled = false` by prior project decision. Zero backend secrets are embedded in the APK. |

---

## C. React Frontend Security Audit (Read-Only)
See full handoff report: [FRONTEND_SECURITY_HANDOFF.md](file:///C:/Users/DELL/CyberShield-AI/docs/security/FRONTEND_SECURITY_HANDOFF.md).
Summary: Zero XSS sinks, zero hardcoded secrets, clean `localStorage` footprint. Action items for Bhuvana: live `X-Client-Id` + Reports/bulk-delete wiring, explicit Gemini disclosure, `vercel.json` CSP/security headers, self-hosted fonts, and removing the placeholder retention dropdown.

---

## D. AI / Gemini Security Review
- **Prompt injection fencing:** `<UNTRUSTED_MESSAGE>`, `<UNTRUSTED_URL_DATA>`, `<UNTRUSTED_USER_QUESTION>`, and `<UNTRUSTED_CHAT_HISTORY>` delimit untrusted inputs (`gemini_service.py`).
- **Pre-AI secret redaction:** All outbound message, OCR, chat message, and chat history paths pass through `redact_for_ai()` (with defense-in-depth inside `gemini_service.py`).
- **Strict output validation:** Pydantic schemas validate `risk_level`, `risk_score` (0–100), `topic`, and non-empty strings; malformed JSON or invalid schemas fall back cleanly to local rules.
- **No downgrade of local blocks:** `url_service.py:1066-1069` guarantees Gemini **never** downgrades a local `BLOCK` or `WARN` verdict; hard-blocked schemes never invoke Gemini.
- **Emergency resources integrity:** `chatbot_service.py` enforces verified `1930` / `https://cybercrime.gov.in/` whenever financial cybercrime or credential/OTP emergency rules match, even if Gemini omits `include_emergency`.
- **Fallback safety:** Temporary Gemini failure results are **not** cached under URL hybrid slots, allowing retry after transient outages.

---

## E. Database Security Review
- **SQL parameterization:** 100% parameterized `psycopg` queries across save, list, summary, detail, delete, bulk delete, and retention purge.
- **SSL/TLS:** Standard Neon URLs enforce `sslmode=require`. **Fixed in Phase 1D:** `get_database_url()` logs a credential-free warning if a non-local host configures `sslmode=disable` or `sslmode=allow`.
- **Connection management:** **NOTE (MEDIUM)** — Opens a fresh `psycopg.connect()` per query rather than a bounded pool; consider `psycopg_pool.ConnectionPool` under higher load.
- **Retention safety:** `REPORT_RETENTION_DAYS` defaults to **`0` (disabled)** — zero accidental deletion of production records.

---

## F. Dependency Security Inventory (Static Manifest Inspection)
*No online CVE scanner (`pip-audit`/`npm audit`) was run due to sandbox network isolation and avoiding unsolicited upgrades.*

- **Backend (`backend/requirements.txt`, Python 3.14.7):** All 24 runtime packages are exact-pinned (`fastapi==0.168.4`, `uvicorn==0.58.0`, `pydantic==2.14.4`, `httpx==0.29.0`, `python-dotenv==1.2.4`, `python-multipart==0.0.37`, `psycopg==3.3.11`, `pillow==13.0.0`, `rapidocr==3.10.1`, `onnxruntime==1.32.0`, etc.). Recommended periodic CI check: `pip-audit -r backend/requirements.txt`.
- **Android (`android/gradle/libs.versions.toml`):** Minimal, modern AndroidX/Compose dependencies (AGP `9.0.1`, Kotlin `2.3.20`, Compose BOM `2026.03.01`, Core KTX `1.18.0`, Lifecycle `2.10.0`). **Zero** third-party HTTP, JSON, analytics, or ad SDKs.
- **Frontend (`origin/frontend-bhuvana:frontend/package.json`):** Minimal modern stack (`react ^19.3.1`, `react-router-dom ^7.18.8`, `lucide-react ^1.96.0`, `vite ^8.4.6`, `tailwindcss ^4.3.5`). Recommend Bhuvana run `npm audit --omit=dev` locally.

---

## G. Container & Runtime Image Security Audit (Trivy Run #4)

**Scan Reference:** GitHub Actions `Container Security Scan` run `#4` (`52784594157`), commit `35309ecc70d571ef823dc751ac98d3b60f45751d` (`backend-keerthana`), scanned `2026-12-30T15:50:00Z`.
**Image / Base:** `python:3.14-slim` → `PYTHON_VERSION=3.14.11`, Debian `13.8` (`trixie`, base snapshot `2026-12-18T00:00:00Z`), non-root `USER appuser`.
**Important:** This container image is **not vulnerability-free**. The findings below remain present in the scanned image and are documented as tracked or accepted residual risks with **no blanket `.trivyignore` / ignore rules** added.

### G.1 Scan Summary & Remediation Delta

| Target | Total | CRITICAL | HIGH | MEDIUM | LOW | UNKNOWN |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Debian OS packages (`debian 13.8`, 48 pkgs, 150 unique IDs) | 273 | 0 | 53 | 104 | 74 | 42 |
| Python packages (`pillow==13.0.0`) | 1 | 0 | 0 | 1 | 0 | 0 |
| **Total — Run #4 (`35309ec`)** | **274** | **0** | **53** | **105** | **74** | **42** |
| *Previous — Run #3 (`52780193875`, commit `aa6b0e2`)* | *277* | *0* | *54* | *106* | *75* | *42* |

- **Eliminated `setuptools 70.3.0` findings (3 removed):** Removing unused `pip` and `ensurepip` from the final runtime image in commit `35309ec` (after all `requirements.txt` installation and standalone `setuptools` cleanup) also removed `pip`'s vendored CycloneDX SBOM (`pip/_vendor/bom.cdx.json`) that referenced `setuptools 70.3.0`. Trivy no longer reports:
  - `CVE-2025-47273` (`HIGH`)
  - `CVE-2026-59890` (`MEDIUM`)
  - `GHSA-xmj3-9gf7-h52w` (`LOW`)
- **Remaining Python vulnerability (1):**
  - `pillow==13.0.0` — `CVE-2026-137940` (`MEDIUM`, status `affected`, **no fixed version** published upstream): denial of service via integer overflow in `ImageMath` division. `ImageMath` is not used by CyberShield AI; keep `pillow==13.0.0` pinned and monitor for an upstream patched release.
- **No Debian security fixes available at scan time:** Across all `273` Debian entries (`150` unique advisory IDs: `16` HIGH, `63` MEDIUM, `37` LOW, `34` UNKNOWN), **`0 / 273` had a `FixedVersion` published** (`262` `affected`, `11` `fix_deferred` in `perl-base` and OpenSSL packages).
- **Layer origin:** All `53` HIGH Debian entries originate exclusively from the `python:3.14-slim` base layers. The Dockerfile's `apt-get install -y --no-install-recommends libglib2.0-0 libgomp1` layer introduced `0` HIGH entries (`20` MEDIUM/LOW entries across `libglib2.0-0t64`, `libgomp1`, and `libatomic1`).

### G.2 Analysis of the 53 HIGH Debian Entries (16 Unique CVEs)

The `53` HIGH entries come from **`16` unique CVEs** multiplied across binary subpackages sharing the same Debian source package (for example, `4` `util-linux` CVEs reported across `9` binary packages account for `36 / 53` entries).

#### Confirmed Non-Applicable at Runtime (50 entries / 14 unique CVEs)

| CVE ID(s) | Entries | Package(s) & Version | Status / Fixed | Summary & Why Non-Applicable |
| :--- | :---: | :--- | :--- | :--- |
| `CVE-2026-76642`, `CVE-2026-78408`, `CVE-2026-78409`, `CVE-2026-78410` | 36 | `util-linux` family* (`2.41.5-0+deb13u1`) | `affected` / none | Privileged `mount` (`X-mount` post-hooks, `X-mount.subdir`, bind-mount source pinning) and `nsenter --join-cgroup` bugs. Container runs as non-root `appuser` and does not invoke `mount` or `nsenter`. |
| `CVE-2026-119373`, `CVE-2026-119374`, `CVE-2026-119379`, `CVE-2026-119586`, `CVE-2026-154739`, `CVE-2026-154740` | 6 | `libsqlite3-0` (`3.46.1-7+deb13u2`) | `affected` / none | FTS5 heap overflows, session changeset overflow, and CLI `.recover` command injection. CyberShield AI uses Neon PostgreSQL (`psycopg`), not SQLite or the `sqlite3` CLI (`backend/app/` has zero `sqlite3` imports). |
| `CVE-2025-69720` | 4 | `libncursesw6`, `libtinfo6`, `ncurses-base`, `ncurses-bin` (`6.5+20250216-2`) | `affected` / none | Stack buffer overflow in `infocmp` CLI (`progs/infocmp.c`). Headless API never invokes `infocmp`; Debian marks `<no-dsa>` (minor). |
| `CVE-2026-16742` | 2 | `libsystemd0`, `libudev1` (`257.13-1~deb13u1`) | `affected` / none | `systemd-homed` local privilege escalation (missing home-record signature verification). `systemd-homed` is not installed or running in the container; Debian marks `<no-dsa>`. |
| `CVE-2026-91094` | 1 | `dpkg` (`1.22.22`) | `affected` / none | Symlink traversal unpacking `3.0 (quilt)` Debian source packages (`.pc`). Runtime never unpacks Debian source packages; Debian marks `<no-dsa>`. |
| `CVE-2026-9538` | 1 | `perl-base` (`5.40.1-6+deb13u1`) | `fix_deferred` / none | `Archive::Tar` memory exhaustion DoS on crafted tar header sizes. Perl / `Archive::Tar` is not invoked at runtime. |

*\*`util-linux` family (9 binary packages): `bsdutils`, `libblkid1`, `liblastlog2-2`, `libmount1`, `libsmartcols1`, `libuuid1`, `login` (`1:4.16.0-2+really2.41.5-0+deb13u1`), `mount`, and `util-linux`.*

#### Theoretical or Low-Risk Exposure (3 entries / 2 unique CVEs)

| CVE ID | Entries | Package(s) & Version | Status / Fixed | Exposure Assessment |
| :--- | :---: | :--- | :--- | :--- |
| `CVE-2026-146838` | 2 | `libc6`, `libc-bin` (`2.41-12+deb13u6`) | `affected` / none | `MB_CUR_MAX=1` buffer overflow in `CP1255` (`wcrtomb`/`wcsrtombs`), used only by the `yi_US` locale. `libc6` **is** loaded at runtime, so this is classified as theoretical/low-risk exposure rather than absent; the container runs `LANG=C.UTF-8` and does not use `CP1255`/`yi_US`. Debian marks `<no-dsa>`. |
| `CVE-2026-54369` | 1 | `libacl1` (`2.3.2-2+b1`) | `affected` / none | Symlink traversal in `libacl` pathname functions (`acl_get_file`, `acl_set_file`, etc.). Requires a local attacker able to manipulate path components; CyberShield AI runs as non-root `appuser` and does not perform POSIX ACL operations. |

*(Additional runtime-loaded non-HIGH packages noted for ongoing monitoring: `libssl3t64` `3.5.10-1~deb13u1` has `0` HIGH / `1` MEDIUM `CVE-2026-95690` DTLS `fix_deferred`; `libglib2.0-0t64` `2.84.4-3~deb13u5` required by OpenCV has `0` HIGH / `5` MEDIUM — 4 in unused `GDBus`.)*

### G.3 Accepted Residual Risks & Future Monitoring Plan

- **Accepted residual risks (as of `2026-12-30`):**
  1. The `273` unfixed Debian `13.8` base-image entries (including `53` HIGH / `16` unique CVEs), mitigated in practice by non-root `USER appuser`, minimal API-only attack surface, no runtime CLI/shell invocation, `LANG=C.UTF-8`, and Neon PostgreSQL instead of SQLite.
  2. `pillow==13.0.0` `CVE-2026-137940` (`MEDIUM`, no fixed version, `ImageMath` unused).
  3. Existing base packages (`perl-base`, `tar`, `util-linux`, `dpkg`, `libsqlite3-0`) are kept intact because removing Debian `Essential: yes` packages or CPython-linked shared libraries with `apt` is unsafe without a dedicated multi-stage/stripped runtime redesign.
- **No blind remediation / no blanket ignores:**
  - Do **not** run blind `apt upgrade` (no Debian fixes are published yet).
  - Do **not** add blanket `.trivyignore` rules to hide unfixed findings.
- **Monitoring & follow-up plan:**
  1. Re-run the manual `Container Security Scan` workflow whenever `python:3.14-slim` publishes a newer Python `3.14.x` / Debian `trixie` point release (e.g., `13.9`), and rebuild cleanly to absorb upstream security backports.
  2. Prioritize watching upstream fixes for runtime-loaded components: **`glibc` (`CVE-2026-146838`)**, **`libssl3t64`**, **`libglib2.0-0t64`**, and **`pillow` (`CVE-2026-137940`)**.
  3. Re-evaluate a custom multi-stage or stripped runtime image (validated against Python 3.14, RapidOCR, ONNX Runtime, OpenCV, FastAPI, and `psycopg`) only if compliance requirements call for reducing base-OS package-count noise.
  4. Periodically run `pip-audit -r backend/requirements.txt` alongside Trivy container scans.
