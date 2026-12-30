# College-Specific Detection Rule Design

**Project:** CyberShield AI  
**Branch:** `feature/college-scam-intelligence`  
**Phase:** Phase 4 — Detection Rule Design (Revised After Technical Review — Documentation Only)  
**Aligned With:**
- Dataset & Schema: [dataset_schema.md](./dataset_schema.md) (`75` synthetic entries across `5` categories)
- Research & Official Sources: [research.md](./research.md) and [official_sources_checklist.md](./official_sources_checklist.md)
- Existing Backend Contract (read-only inspection of `origin/backend-keerthana`):
  - `backend/app/services/rule_engine.py` risk bands: `low` (`0–24`), `medium` (`25–49`), `high` (`50–74`), `critical` (`75–100`)
  - `backend/app/models/schemas.py`: `ScamAnalysisResult` and `MessageAnalysisResponse`
  - `backend/app/services/url_service.py`: `_parse_url_features()`, `_host_matches_suffix()`, `_MULTI_PART_PUBLIC_SUFFIXES`

> **Core Safety Principle (Beginner Summary):**  
> Automated rules look for **clues** (warning signs), not courtroom proof.  
> Therefore, **rule-based detection alone must never label an unknown message as `confirmed_fraud`**.  
> On its own, the rule engine outputs a **risk band** (`low`, `medium`, `high`, or `critical`), concrete warning signs, safe advice, and CyberShield AI's standard uncertainty disclaimer — keeping `confirmed_threats` empty (`[]`).

> **Scope Note:** No backend, frontend, Android, or dataset files were changed. Where a design choice requires modifying existing backend behavior, weights, or schemas, it is explicitly marked **`Pending Keerthana's Approval`**.

---

## 1. Risk Bands vs. Classification Labels (Kept Strictly Separate)

CyberShield AI computes a normalized **`0–100` risk score** (clamped to `[0, 100]` only if the sum exceeds `100` or falls below `0`). Risk bands and dataset/evidence labels serve **two different jobs** and must not be mixed:

### A. Live Backend Risk Bands (Existing `rule_engine.py` — Unchanged)
| Score Range | Existing `risk_level` | Meaning for Students |
| :---: | :---: | :--- |
| **`0–24`** | `low` | Few or no warning signs detected *(does **not** guarantee the message is safe)* |
| **`25–49`** | `medium` | Moderate caution — pause and verify via an official college or government portal |
| **`50–74`** | `high` | Strong warning signs — do not click or pay; verify independently; show `1930` & `cybercrime.gov.in` if money/data shared |
| **`75–100`** | `critical` | Severe multi-signal risk — strong warning against clicking, paying, installing APKs, or sharing OTP/UPI PIN; urgent recovery info |

### B. Dataset Ground-Truth Labels (Matches `dataset_schema.md`)
| Dataset Label | Applies In | Exact Meaning | Can Regex Rules Alone Output This? |
| :--- | :--- | :--- | :---: |
| **`legitimate`** | Dataset / offline evaluation | Safe, benign-style reference message (`synthetic: true` rows in Phase 3 are **synthetic benign test examples**, not verified real college announcements). **Live API does not claim "legitimate"** — it returns `risk_level: "low"` with the uncertainty disclaimer. | **No** |
| **`suspicious`** | Dataset & optional live API | Contains warning signs resembling documented scam patterns (risk band `medium`/`high`/`critical`, or any Tier 1 signal). Indicates *risk*, not confirmed proof. | **Yes** |
| **`confirmed_fraud`** | Dataset & optional live API | Reserved **exclusively** for exact matches against a **specific, curated official record** (direct published fact-check URL, official fake-notice circular PDF, or verified incident-specific alert — never a general advisory alone). | **No** |

*(Design note: An earlier draft used a fourth label `low_risk_unverified` in Example B. That label is **removed** from the ground-truth enum so documentation stays 100% consistent with `dataset_schema.md`. If a live API-only status value is ever desired for `low`-risk results, that is **`Pending Keerthana's Approval`** — see Section 8.)*

### C. Three-Tier Evidence Buckets (Existing `ScamAnalysisResult` Fields)
1. **`informational_observations`:** Weak standalone context clues (e.g., deadline wording, generic HTTPS link, neutral college topic). Never trigger `high`/`critical` alone.
2. **`suspicious_characteristics`:** Heuristic warning signs warranting caution and independent verification (e.g., `upfront_fee`, `subdomain_trick`, `personal_upi_qr`, `leaked_paper_claim`).
3. **`confirmed_threats`:** Reserved **exclusively** for exact matches against verified official evidence records (always `[]` during pure rule-based analysis).

---

## 2. Warning Signs, Weights & Existing-Backend Alignment

Every tag matches `warning_signs` in [dataset_schema.md](./dataset_schema.md) 1-to-1. Weights are organized into three tiers:

- **Tier 1 — Critical Direct-Harm Signals (`30–40` points):** Directly steal money, credentials, or device control.
- **Tier 2 — Strong Fraud-Pattern Signals (`18–28` points):** Strongly associated with student scams; especially risky when combined.
- **Tier 3 — Supporting / Pressure Signals (`10–16` points):** Common in scams, *but sometimes also appear in normal notices*, so they should **not** trigger high-risk alerts alone.

| Tag | Proposed Weight | Existing Backend Weight (`origin/backend-keerthana`) | Tier | Why It Matters (Significance) | Alignment Status |
| :--- | :---: | :---: | :---: | :--- | :--- |
| `upi_pin_trap` | **40** | *(new college rule)* | 1 | Entering a UPI PIN or approving a collect request **always sends money** — never receives stipends, refunds, or scholarships. | New rule — `Pending Keerthana's Approval` |
| `malicious_apk` | **35** | `35` (`rule_engine.py` `CAT_INSTALL_APP`) / `40` (`url_service.py` risky ext.) | 1 | Unofficial `.apk` files (admit card apps, NSP helpers, onboarding apps) risk spyware/banking theft. | Matches message engine; URL diff `35` vs `40` — `Pending Keerthana's Approval` |
| `otp_credential_request` | **35** | `35` (`CAT_OTP`, `CAT_CREDENTIALS`) | 1 | Sharing OTPs, passwords, PINs, CVVs, or portal logins enables immediate account takeover/fraud. | Matches existing weight (`35`) |
| `subdomain_trick` | **35** | *(new college/gov check)* | 1 | Puts trusted names (`.gov.in`, `.ac.in`, `nta.ac.in`) *in front of* an untrusted host. Subsumes `lookalike_domain` on the same URL. | New rule — `Pending Keerthana's Approval` |
| `leaked_paper_claim` | **30** | *(new college rule)* | 1 | Offers to sell leaked papers, answer keys, or changed marks — always fraudulent (and illegal). | New rule — `Pending Keerthana's Approval` |
| `upfront_fee` | **28** | `28` (`CAT_ADVANCE_PAYMENT`) | 2 | Demands registration, processing, training, kit, GST, deposit, or certificate fees. | Matches existing weight (`28`) |
| `personal_upi_qr` | **26** | *(new college rule)* | 2 | Redirects institutional/job/scholarship payments to personal UPI IDs or random QR codes. | New rule — `Pending Keerthana's Approval` |
| `fake_account_change` | **26** | *(new college rule)* | 2 | Claims "college bank account changed" — a classic fee-diversion tactic. | New rule — `Pending Keerthana's Approval` |
| `task_scam_pattern` | **25** | `18` (`CAT_JOB_INVESTMENT`) | 2 | Simple online likes/ratings/typing jobs with "prepaid deposit" or bonus-unlock trap. | **Conflict (`25` vs `18`)** — `Pending Keerthana's Approval` |
| `sensitive_doc_request` | **22** | `30` (`CAT_BANKING`) | 2 | Asks for Aadhaar/PAN/bank copies via email/WhatsApp before independent verification. | **Conflict (`22` vs `30`)** — `Pending Keerthana's Approval` |
| `lookalike_domain` | **22** | `22` (`suspicious_link`) | 2 | Unofficial domain imitating a college, scholarship, exam, or recruitment site. **Not counted if `subdomain_trick` already fired on the same URL.** | Matches `suspicious_link` (`22`) |
| `shortened_url` | **22** | `22` (`suspicious_link` / `SHORT_URL_DOMAINS`) | 2 | Hides the real destination behind `bit.ly`, `tinyurl.com`, etc. | Matches existing weight (`22`) |
| `forced_forwarding` | **20** | *(new college rule)* | 2 | "Forward to 5/10 WhatsApp groups to unlock" — classic viral hoax/phishing trigger. | New rule — `Pending Keerthana's Approval` |
| `unverified_circular` | **18** | *(new college rule)* | 2 | Claims sudden exam cancellation/postponement or rule change without official reference. | New rule — `Pending Keerthana's Approval` |
| `no_interview` | **16** | *(new college rule)* | 3 | "Selected with no interview/exam" — suspicious when combined with fees or high pay. | New rule — `Pending Keerthana's Approval` |
| `unrealistic_reward` | **16** | `25` (`CAT_PRIZE_LOTTERY`) / `16` (`CAT_CASHBACK`) | 3 | Promises unusually high fresher pay, easy daily income, or free laptop/cash grants. | **Conflict (`16` vs `25` prize)** — `Pending Keerthana's Approval` |
| `off_platform_chat` | **14** | *(new college rule)* | 3 | Pushes student to personal WhatsApp/Telegram instead of official portals. | New rule — `Pending Keerthana's Approval` |
| `generic_email_domain` | **14** | *(new college rule)* | 3 | Claims to be HR/ministry/principal using a free public email (e.g., Gmail/Yahoo). | New rule — `Pending Keerthana's Approval` |
| `impersonation` | **12** | *(new college rule)* | 3 | Mentions AICTE, RBI, NSP, UGC, NTA, Principal, Warden, or HR *as sender authority*. | New rule — `Pending Keerthana's Approval` |
| `pii_harvesting` | **12** | *(new college rule)* | 3 | Directs students to submit personal details on an unverified external form. | New rule — `Pending Keerthana's Approval` |
| `urgency` | **10** | `18` (`CAT_URGENCY`) | 3 | Tight deadlines or threats (*"within 2 hours"*, *"debarred"*). Common in real notices too — proposed lower weight for college context. | **Conflict (`10` vs `18`)** — `Pending Keerthana's Approval` |

*(We do **not** propose changing Keerthana's existing `rule_engine.py` weights independently; any reconciliation of the 4 conflicts above is **`Pending Keerthana's Approval`**.)*

---

## 3. Anti-Double-Counting & Combo Bonus Limits

To prevent inflated or noisy scores when multiple rules inspect the same message:

1. **One Score Per Tag / Category:**
   - Every `warning_sign` tag is scored **at most once per message** (mirroring `matched_categories` deduplication in `rule_engine.py`).
   - Category-specific bundled rules (`INT-R5`, `JOB-R6`, `SCH-R6`, `EXM-R5`, `FEE-R5`) reuse the shared tag weights above and must **never** score the same tag twice.
2. **Same-URL Subsumption (`subdomain_trick` vs. `lookalike_domain`):**
   - If **`subdomain_trick` (`+35`)** fires on a specific URL, **`lookalike_domain` (`+22`)** must **not** also be added for that **same URL**.
   - `lookalike_domain` only adds `+22` when a URL is an unofficial/impersonating domain *without* a subdomain trick (or for a *different* URL in the same message).
3. **Full Shared-Category Deduplication With Existing `rule_engine.py`:**
   - When integrating in Phase 5, deduplicate overlapping signals across **all** shared existing categories — not just a subset:
     - `CAT_OTP`, `CAT_CREDENTIALS`, `CAT_BANKING`, `CAT_INSTALL_APP`, `CAT_KYC_BLOCK`, `CAT_ADVANCE_PAYMENT`, `CAT_PRIZE_LOTTERY`, `CAT_URGENCY`, `CAT_JOB_INVESTMENT`, and `suspicious_link`.
   - Exact precedence (existing backend rule vs. college rule on overlap) is **`Pending Keerthana's Approval`**.
4. **Co-Occurring Payment Trap (`upi_pin_trap` + `personal_upi_qr`):**
   - Both tags often match the same sentence (e.g., *"scan QR code and enter your UPI PIN"* = `40 + 26 = 66`).
   - Whether both weights should stack (`66`) or `upi_pin_trap` (`40`) should subsume `personal_upi_qr` on the same sentence is **`Pending Keerthana's Approval`**.
5. **Combo-Escalation Rules — Strict Cap of One `+15` Bonus:**
   - **Combo A (Paid Opportunity Trap):** `upfront_fee` + (`fake_internship` or `fake_placement_job` context) + (`no_interview` OR `urgency` OR `off_platform_chat`)
   - **Combo B (Scholarship Payout Trap):** `fake_scholarship` context + (`upi_pin_trap` OR `upfront_fee` OR `forced_forwarding` OR `subdomain_trick`)
   - **Combo C (Urgent Fee Diversion):** `fake_college_fee` context + (`fake_account_change` OR `personal_upi_qr`) + (`urgency` OR `lookalike_domain` OR `shortened_url`)
   - **Combo D (Exam Panic Trap):** `fake_exam_notification` context + (`unverified_circular` OR `leaked_paper_claim`) + (`personal_upi_qr` OR `shortened_url` OR `malicious_apk`)
   - **Bonus Limit (Proposed):** Award **at most ONE `+15` combo bonus per message** across Combos A, B, C, D **and** the existing `rule_engine.py` `_COMBO_INDICATOR` (`+15`). Combos do **not** stack (`Pending Keerthana's Approval`).

---

## 4. Category-Specific Detection Rules (All 5 Categories)

Topic/context keywords only identify **which category** a message discusses — they contribute **`0` risk points on their own**.

### Category 1: Fake Internship Offers (`fake_internship`)
- **Context Keywords (`0` pts alone):** `internship`, `intern`, `stipend`, `summer training`, `aicte`, `joining letter`, `certificate program`
- **Rules (each reuses the deduplicated tag weights from Section 2):**
  - `INT-R1` (`upfront_fee`, **`+28`**): Demands *registration fee*, *training kit fee*, *certificate-booking fee*, *ID verification charge*, *laptop shipping deposit*, or *seat-lock fee* near internship keywords.
  - `INT-R2` (`no_interview`, **`+16`**): *No interview*, *no coding test*, *selected without applying*, *instant approval*.
  - `INT-R3` (`unrealistic_reward`, **`+16`**): High guaranteed stipend (e.g., `Rs. 25,000/month` or `Rs. 800/day`) paired with remote/no-experience claims.
  - `INT-R4` (`subdomain_trick` **`+35`** *or* `lookalike_domain` **`+22`**, not both for the same URL): Link mimicking `aicte-india.org` on an unrelated host, or unverified external form link.
  - `INT-R5` (`upi_pin_trap` **`+40`** / `otp_credential_request` **`+35`** / `malicious_apk` **`+35`**): PIN/OTP/APK requests framed as stipend release or onboarding.
  - `INT-R6` (`generic_email_domain` **`+14`** / `off_platform_chat` **`+14`** / `sensitive_doc_request` **`+22`**): Personal email HR reply, Telegram/WhatsApp-only internship desk, or Aadhaar/PAN request before verification *(aligns with `CSI-INT-002`, `004`, `008`, `009`)*.
- **Official Verification Link Shown to User:** `https://internship.aicte-india.org` (strictly free for students).

### Category 2: Fake Placement and Job Offers (`fake_placement_job`)
- **Context Keywords (`0` pts alone):** `placement`, `job offer`, `hr`, `recruiter`, `offer letter`, `work from home`, `part-time`, `graduate trainee`, `freshers`, `interview slot`, `rbi recruitment`
- **Rules:**
  - `JOB-R1` (`task_scam_pattern`, **`+25`**): *Liking YouTube videos*, *rating hotels*, *typing job*, *trial task bonus*, *prepaid merchant task*, *unlock next task*.
  - `JOB-R2` (`upfront_fee`, **`+28`**): *Recruitment processing fee*, *security deposit*, *laptop courier charge*, *interview slot fee*, *agreement stamp fee*, *document verification charge*.
  - `JOB-R3` (`no_interview`, **`+16`**): *Without exam*, *no aptitude test*, *no GD*, *direct selection*.
  - `JOB-R4` (`generic_email_domain`, **`+14`**): HR contact using a public email domain (or `[PERSONAL_EMAIL]` placeholder in tests).
  - `JOB-R5` (`subdomain_trick` **`+35`** *or* `lookalike_domain` **`+22`**, not both for the same URL): Links mimicking `rbi.org.in` or official PSU/company domains on an untrusted host.
  - `JOB-R6` (`upi_pin_trap` **`+40`** / `otp_credential_request` **`+35`** / `malicious_apk` **`+35`**): Payroll/bonus/scheduler traps.
- **Official Verification Link Shown to User:** Employer's official careers page (e.g., `https://www.rbi.org.in` under *Opportunities@RBI*) + college Training & Placement Cell.

### Category 3: Fake Scholarship Announcements (`fake_scholarship`)
- **Context Keywords (`0` pts alone):** `scholarship`, `nsp`, `merit grant`, `fellowship`, `dbt`, `free laptop`, `education grant`, `financial aid`
- **Rules:**
  - `SCH-R1` (`forced_forwarding`, **`+20`**): *Forward to 5/10 WhatsApp groups*, *share with friends to unlock*.
  - `SCH-R2` (`upfront_fee`, **`+28`**): *File verification charge*, *GST charge*, *processing deposit*, *expedited approval fee* — **except** when explicitly describing the verified official CSC ₹30 cap (Section 5).
  - `SCH-R3` (`upi_pin_trap`, **`+40`**): *Scan QR / enter UPI PIN to credit scholarship* or *DBT release*.
  - `SCH-R4` (`subdomain_trick` **`+35`** *or* `lookalike_domain` **`+22`**, not both for the same URL): Link mimicking `scholarships.gov.in` on a non-`.gov.in` host.
  - `SCH-R5` (`unrealistic_reward`, **`+16`**): *Guaranteed cash grant for every student*, *free laptop scheme*, *won scholarship without applying*.
  - `SCH-R6` (`malicious_apk` **`+35`** / `otp_credential_request` **`+35`**): Fake "NSP Helper APK" or card/CVV/OTP requests citing "DBT rejection".
- **Official Verification Link Shown to User:** `https://scholarships.gov.in` (OTR is free; CSC cap is ₹30; payouts via DBT only).

### Category 4: Fake Examination Notifications (`fake_exam_notification`)
- **Context Keywords (`0` pts alone):** `exam`, `examination`, `hall ticket`, `admit card`, `re-evaluation`, `re-checking`, `semester result`, `timetable`, `viva`, `nta`, `ugc`
- **Rules:**
  - `EXM-R1` (`leaked_paper_claim`, **`+30`**): *Leaked question paper*, *100% matching answer key*, *guaranteed pass*, *update/change marks on portal*, *grace marks offer*.
  - `EXM-R2` (`unverified_circular`, **`+18`**): *Breaking/emergency notice* claiming sudden cancellation, postponement, or *open-book WhatsApp mode* with unsigned/unofficial PDF link.
  - `EXM-R3` (`upfront_fee` **`+28`** / `personal_upi_qr` **`+26`**): *Re-validation fee*, *debarred from exam hall*, *software fee*, or *re-checking fee* sent to personal UPI or non-official link.
  - `EXM-R4` (`subdomain_trick` **`+35`** *or* `lookalike_domain` **`+22`**, not both for the same URL): Links spoofing `nta.ac.in` or `ugc.gov.in`.
  - `EXM-R5` (`malicious_apk` **`+35`** / `upi_pin_trap` **`+40`** / `otp_credential_request` **`+35`**): "Admit Card Viewer APK", "exam fee refund QR", or "early results login + OTP".
- **Official Verification Link Shown to User:** `https://www.nta.ac.in`, `https://www.ugc.gov.in`, and the university's official `.ac.in` portal.

### Category 5: Fake College Announcements & Fee-Payment Links (`fake_college_fee`)
- **Context Keywords (`0` pts alone):** `tuition fee`, `hostel fee`, `mess fee`, `library fine`, `caution money`, `accounts dept`, `warden`, `principal`, `no-dues`, `seat-booking`, `erp`
- **Rules:**
  - `FEE-R1` (`fake_account_change`, **`+26`**): *College bank account has changed*, *pay to personal UPI instead of ERP*.
  - `FEE-R2` (`personal_upi_qr`, **`+26`**): Tuition/hostel/maintenance/admission fees directed to personal UPI ID, personal savings account, or attached QR code.
  - `FEE-R3` *(composite pattern — **no extra bonus**, reuses tag weights: `impersonation` **`+12`** + `urgency` **`+10`** + `upfront_fee` **`+28`** = `50` pts, plus `off_platform_chat` **`+14`** if WhatsApp/new-number only)*: Messages from *"Warden (New Number)"* or *"Principal Office (Urgent Help)"* requesting instant money/voucher transfer.
  - `FEE-R4` (`subdomain_trick` **`+35`** *or* `lookalike_domain` **`+22`** *or* `shortened_url` **`+22`**): Fee-payment links spoofing an official college domain or hiding behind a URL shortener.
  - `FEE-R5` (`upi_pin_trap` **`+40`** / `otp_credential_request` **`+35`** / `malicious_apk` **`+35`**): "Caution money refund UPI PIN", "ERP account deleted unless OTP shared", "Fee Receipt APK".
- **Official Verification Link Shown to User:** College's verified `.ac.in` / `.edu.in` portal (ERNET India: `https://ernet.in`), in-person Accounts Office, and `https://www.ugc.gov.in` (institution recognition).

---

## 5. Safe Hostname & Suffix Validation + False-Positive Prevention

### A. Safe URL / Hostname Parsing (Never Split on `/`)
**Never** extract a hostname by naively reading *"everything before the first `/`"*. That fails against real attack tricks:
- **Userinfo trick:** `https://scholarships.gov.in@evil.example/` *(real host is `evil.example`!)*
- **Query/fragment before slash:** `https://scholarships.gov.in?next=evil.example`
- **Ports, backslashes, trailing dots, case, Unicode homoglyphs:** e.g., `EVIL.EXAMPLE:443`, `scholarships.gov.in.`, mixed scripts.

**Required Safe Approach (Reuse `origin/backend-keerthana:backend/app/services/url_service.py`):**
1. Parse using `urllib.parse.urlsplit()` inside `url_service._parse_url_features()` (which normalizes case, strips trailing dot, rejects userinfo tricks, and handles multi-part public suffixes safely).
2. Match official portals using **`_host_matches_suffix(host, suffix)`**, defined in `url_service.py` as:
   ```python
   host == suffix or host.endswith("." + suffix)
   ```
   Using this helper handles apex domains **and** legitimate subdomains cleanly without redundant `www.` entries:
   - `aicte-india.org` *(covers `internship.aicte-india.org`)*
   - `scholarships.gov.in`
   - `rbi.org.in` *(covers `www.rbi.org.in`)*
   - `nta.ac.in` *(covers `www.nta.ac.in`)*
   - `ugc.gov.in` *(covers `www.ugc.gov.in`)*
   - *(Verify exact list with Keerthana — adding these to `url_service.py` is **`Pending Keerthana's Approval`**.)*

### B. Important Note on `edu.in` and Educational Suffixes
- **Existing backend gap found during review:** On `origin/backend-keerthana`, `_MULTI_PART_PUBLIC_SUFFIXES` in `url_service.py` includes `gov.in`, `nic.in`, `bank.in`, and `ac.in` — **but `edu.in` is currently missing**. Adding `edu.in` is **`Pending Keerthana's Approval`**, because without it `mycollege.edu.in` gets parsed as having registered domain `edu.in` instead of `mycollege.edu.in`!
- **No Automatic Trust Rule:** A domain ending in `.ac.in`, `.edu.in`, `.gov.in`, or `.res.in` is **never automatically trustworthy** merely because of its suffix. Subdomains can be compromised, third parties can impersonate *other* colleges, or content hosted on an educational site can still be abused. Suffix validation only ensures **accurate hostname parsing** and distinguishes unrelated public TLDs (`.xyz`, `.top`, `.click`, etc.) from academic/government namespace extensions.

### C. Five False-Positive Prevention Guardrails
1. **Zero Points for Topic Keywords Alone:** `internship`, `scholarship`, `exam`, `tuition fee`, `re-evaluation`, `hall ticket`, and `shortlisted` add **`0` pts**.
2. **Negation / Safety-Warning Awareness:** Suppress fee/OTP/QR rules when the clause explicitly warns *against* them (e.g., *"No application fee is charged"*, *"Never share OTPs"*, *"Payments are never sent via personal QR codes"*, *"Personal UPI payments are not accepted"*).
3. **Official-Portal Signal Dampener (Weak Signals Only):** When the parsed hostname matches an exact known official portal (Section 5A) **and zero Tier 1 harm rules fired**, apply a small damper (`-10`) only to weak signals (`urgency`, `generic_https_link`). **Invariant:** Dampeners must **never** silence a Tier 1 rule or reduce a Tier 1 match's total score below **`25` (`medium`)**.
4. **Official CSC ₹30 Cap Exception (Scholarships):** Do not fire `upfront_fee` when a message accurately cites the official capped **Rs. 30** authorized **Common Service Centre (CSC)** fee and warns not to pay extra (protects `CSI-SCH-012`).
5. **No Single Weak Signal = High Risk:** `urgency` (`10`) or `impersonation` (`12`) alone remains in **`low` (`0–24`)** as an informational observation.

---

## 6. Evidence & Source Verification Requirements

Before **any** future entry or detection rule may populate **`confirmed_threats`** (or dataset label **`confirmed_fraud`**):
1. Must cite a **specific, directly verifiable URL** (exact PIB Fact Check post URL, official university fake-notice PDF, or regulator alert) — **never** a generic portal homepage alone.
2. Must record the **verification date** and **source organization**.
3. Must distinguish **pattern warnings** (general advisories → `suspicious`) from **exact-match verified incidents** (`confirmed_fraud`).
4. Must never store or log real students' personal information (redaction required before persistence in `report_service.py`).

---

## 7. Example Outputs Aligned With Existing Backend Schema

### A. Existing Backend Fields vs. Proposed New Fields
Comparing directly against `origin/backend-keerthana:backend/app/models/schemas.py`:

| Field | Exists in Current Backend? | Where Defined | Notes |
| :--- | :---: | :--- | :--- |
| `risk_level`, `risk_score`, `suspicious_indicators`, `explanation`, `recommended_actions`, `analysis_provider`, `is_fallback`, `disclaimer` | **Yes (Required)** | `ScamAnalysisResult` & `MessageAnalysisResponse` | `explanation` requires `min_length=1`. `disclaimer` uses exact `UNCERTAINTY_DISCLAIMER` from `rule_engine.py`. |
| `detected_language`, `is_romanized`, `detected_languages` | **Yes (Optional)** | `ScamAnalysisResult` & `MessageAnalysisResponse` | Defaults: `None`, `False`, `[]`. |
| `confirmed_threats`, `suspicious_characteristics`, `informational_observations` | **Yes (Optional)** | `ScamAnalysisResult` & `MessageAnalysisResponse` | Defaults: `[]`. |
| `success`, `is_placeholder`, `report_id` | **Yes (Route wrapper)** | `MessageAnalysisResponse` only | Defaults: `True`, `False`, `None`. |
| `college_scam_category` | **No — Proposed** | *New optional field* | Values: 5 category IDs or `null`. **`Pending Keerthana's Approval`**. |
| `classification_label` | **No — Proposed** | *New optional field* | Values: `suspicious`, `confirmed_fraud`, or `null` (live API never emits `legitimate`). **`Pending Keerthana's Approval`**. |
| `evidence_reference` | **No — Proposed** | *New optional field* | Direct verified URL only when `confirmed_threats` is non-empty; otherwise `null`. **`Pending Keerthana's Approval`**. |

### B. Example 1 — Suspicious Subdomain Trick (`CSI-SCH-004`)
**Input:**
> `"Urgent Scholarship Portal Notice: Complete KYC at https://scholarships.gov.in.verify-dbt.example/login before midnight or your Rs. 25,000 grant will be cancelled."`

**Rule Calculation (No Double-Counting!):**
- `subdomain_trick` (`+35`) — *subsumes `lookalike_domain` on the same URL, so `lookalike_domain` adds `+0`!*
- `urgency` (`+10`, proposed college-context weight; existing `CAT_URGENCY` is `18` — `Pending Keerthana's Approval`)
- `impersonation` (`+12`)
- `Combo B` (`+15` — single combo cap)
- **Exact Sum:** `35 + 10 + 12 + 15 = 72` → **`high`** *(not clamped)*

**Valid Existing `ScamAnalysisResult` Output (No Proposed Fields Needed):**
```json
{
  "risk_level": "high",
  "risk_score": 72,
  "suspicious_indicators": [
    "Subdomain trick mimicking scholarships.gov.in on an untrusted host",
    "Urgent cancellation deadline pressure",
    "Impersonates official scholarship portal authority",
    "Combines scholarship context with a subdomain-spoofing link"
  ],
  "explanation": "Rule-based analysis detected potential scam patterns (score 72/100, high risk). The link mimics scholarships.gov.in on an untrusted host (.example) and pressures immediate action. Verify independently on the official portal.",
  "recommended_actions": [
    "Do not click the link. Open https://scholarships.gov.in directly in your browser.",
    "Remember: NSP One-Time Registration (OTR) is free and payouts use DBT — never pay release fees or enter a UPI PIN.",
    "If you have already lost money or shared banking/OTP details, call 1930 (India) immediately and report at https://cybercrime.gov.in/."
  ],
  "analysis_provider": "rule_based",
  "is_fallback": false,
  "disclaimer": "Automated analysis is probabilistic and cannot guarantee that a message is safe or fraudulent. Always verify senders, links, and payment requests independently.",
  "detected_language": "en",
  "is_romanized": false,
  "detected_languages": ["en"],
  "confirmed_threats": [],
  "suspicious_characteristics": [
    "Subdomain trick mimicking scholarships.gov.in on an untrusted host",
    "Impersonates official scholarship portal authority",
    "Combines scholarship context with a subdomain-spoofing link"
  ],
  "informational_observations": [
    "Contains deadline/urgency language (not proof of a scam by itself)."
  ]
}
```
*Proposed optional extension fields (`Pending Keerthana's Approval`):* `"college_scam_category": "fake_scholarship"`, `"classification_label": "suspicious"`, `"evidence_reference": null`.

### C. Example 2 — Synthetic Benign Test Example (`CSI-FEE-011`, False-Positive Check)
**Input:**
> `"Accounts Office Notice (Circular #ACC/2026/08): Even-semester tuition fee payment window closes on the 30th. Please pay exclusively inside your official student ERP portal https://erp.[college].ac.in. Do not pay to personal UPI IDs."`

**Rule Calculation:** Topic = `fake_college_fee` (`0` pts) · Negation guard blocks `personal_upi_qr` (*"Do not pay to personal UPI IDs"*) · Exact Sum: **`0`** → **`low`**

**Valid Existing `ScamAnalysisResult` Output:**
```json
{
  "risk_level": "low",
  "risk_score": 0,
  "suspicious_indicators": [],
  "explanation": "Rule-based analysis did not detect known college-scam warning signs in this message. A low score does not guarantee the message is genuine — always verify official portals independently.",
  "recommended_actions": [
    "Visit your college's official portal directly instead of clicking links inside messages."
  ],
  "analysis_provider": "rule_based",
  "is_fallback": false,
  "disclaimer": "Automated analysis is probabilistic and cannot guarantee that a message is safe or fraudulent. Always verify senders, links, and payment requests independently.",
  "detected_language": "en",
  "is_romanized": false,
  "detected_languages": ["en"],
  "confirmed_threats": [],
  "suspicious_characteristics": [],
  "informational_observations": [
    "Matches a college fee-notice topic; no warning signs detected. Always verify payment links end with your college's genuine .ac.in/.edu.in domain."
  ]
}
```
*Proposed optional extension fields (`Pending Keerthana's Approval`):* `"college_scam_category": "fake_college_fee"`, `"classification_label": null`, `"evidence_reference": null`. *(No invented `low_risk_unverified` label!)*

### D. Example 3 — Future `confirmed_fraud` Match (Only When Specific Verified Evidence Exists)
```json
{
  "risk_level": "critical",
  "risk_score": 100,
  "suspicious_indicators": [
    "Exact match to a verified official fake-notice record"
  ],
  "explanation": "This message matches a specific officially debunked notice recorded in CyberShield AI's verified threat list. Do not click links, share data, or send money.",
  "recommended_actions": [
    "Do not click any links, reply, or transfer money.",
    "Verify updates directly on the official government or university portal.",
    "If you already lost money or shared OTP/bank details, call 1930 (India) immediately and report at https://cybercrime.gov.in/."
  ],
  "analysis_provider": "rule_based",
  "is_fallback": false,
  "disclaimer": "Automated analysis is probabilistic and cannot guarantee that a message is safe or fraudulent. Always verify senders, links, and payment requests independently.",
  "detected_language": "en",
  "is_romanized": false,
  "detected_languages": ["en"],
  "confirmed_threats": [
    "Exact match to official published fact-check record (requires direct article/circular URL and verification date)."
  ],
  "suspicious_characteristics": [],
  "informational_observations": []
}
```
*Proposed optional extension fields (`Pending Keerthana's Approval`):* `"college_scam_category": "<matched_category>"`, `"classification_label": "confirmed_fraud"`, `"evidence_reference": "https://factcheck.pib.gov.in/<specific-published-post-id>"`. *(Placeholder illustrates format only — never emit without a real, verified record.)*

---

## 8. Future Backend Integration Blueprint & Items Pending Keerthana's Approval

### Recommended Modular Integration (When Approved for Phase 5)
1. **Data file:** `backend/app/data/college_scam_patterns.json` (category context keywords, patterns, weights, negation guards, official verification links).
2. **Service module:** `backend/app/services/college_scam_service.py` exposing `evaluate_college_scam_signals(text: str) -> CollegeScamSignals`.
3. **Minimal hooks in existing backend:**
   - `rule_engine.py`: Merge signals while deduplicating **all** shared categories (`CAT_OTP`, `CAT_CREDENTIALS`, `CAT_BANKING`, `CAT_INSTALL_APP`, `CAT_KYC_BLOCK`, `CAT_ADVANCE_PAYMENT`, `CAT_PRIZE_LOTTERY`, `CAT_URGENCY`, `CAT_JOB_INVESTMENT`, `suspicious_link`) and applying the single `+15` combo cap.
   - `url_service.py`: Reuse `_parse_url_features()` + `_host_matches_suffix()`; consider adding `edu.in` to `_MULTI_PART_PUBLIC_SUFFIXES` and education/regulator domains + fee/exam phishing keywords (`examfee`, `hallticket`, `admitcard`, `recheck`, `feepay`, `scholarship`).
   - `tests/test_college_scam.py`: Evaluate against `docs/college-scam-intelligence/college_scam_dataset.json` (targets: ≥90% recall on `suspicious` at `medium`+, ≤5% false positives on synthetic benign test examples, `0` `confirmed_fraud` outputs from regex alone).

### Summary Checklist — `Pending Keerthana's Approval`
- [ ] **Branch / merge strategy:** How to integrate `feature/college-scam-intelligence` with `origin/backend-keerthana`, `origin/frontend-bhuvana`, and `main`.
- [ ] **Scoring weight conflicts:**
  - `CAT_URGENCY` (`18` existing vs. `10` college-context)
  - `CAT_BANKING` (`30` existing vs. `22` `sensitive_doc_request`)
  - `CAT_JOB_INVESTMENT` (`18` existing vs. `25` `task_scam_pattern`)
  - `CAT_PRIZE_LOTTERY` (`25` existing vs. `16` `unrealistic_reward`)
  - APK rule (`35` in `rule_engine.py` vs. `40` in `url_service.py`)
- [ ] **Stacking & deduplication rules:** Single `+15` combo cap across Combos A–D + `_COMBO_INDICATOR`; shared-category precedence; whether `upi_pin_trap` + `personal_upi_qr` stack or subsume on the same sentence.
- [ ] **`url_service.py` updates:** Adding `edu.in` to `_MULTI_PART_PUBLIC_SUFFIXES`, adding `aicte-india.org`, `scholarships.gov.in`, `rbi.org.in`, `nta.ac.in`, `ugc.gov.in`, and fee/exam phishing keywords (without treating `.ac.in`/`.edu.in`/`.gov.in` as automatically trustworthy).
- [ ] **Optional schema & PostgreSQL persistence:** Whether to add `college_scam_category`, `classification_label`, and `evidence_reference` to `ScamAnalysisResult` / `MessageAnalysisResponse` and the `analysis_reports` table in `report_service.py`.
- [ ] **Other consumers & language scope:** Whether `gemini_service.py`, `chatbot_service.py`, and `/api/v1/analyze/url` should consume `college_scam_patterns.json`, and whether v1 is English-only or includes `multilingual_rules.py` support.
