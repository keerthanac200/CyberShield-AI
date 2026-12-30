# Missed Samples Algorithmic Review (`CSI-INT-009`, `CSI-SCH-005`, `CSI-EXM-001`)

**Prepared by:** Aishwarya  
**For:** Keerthana C (Backend Development Lead)  
**Branch:** `feature/college-scam-intelligence`  
**Date:** 2026-12-30  
**Scope:** Read-only forensic review against original Phase 3/4 documentation and local `origin/backend-keerthana` snapshot (`6b5d943`). No backend, frontend, Android, database, dataset, or existing documentation files were modified.

> **Evidence Transparency Note:**
> - Keerthana's new backend integration commit (reporting `47/50` suspicious recall, `0/25` legitimate false positives, `166` passing tests) is **not present** in this machine's local `origin/backend-keerthana` ref (HEAD is still `6b5d943`).
> - Therefore, this report strictly separates:
>   - **Confirmed Findings:** Proven directly from the documentation (`detection_rules_design.md`, `dataset_schema.md`, CSV/JSON datasets, `backend_handoff.md`, `integration_checklist.md`) and regex checks executed against local `origin/backend-keerthana:backend/app/services/rule_engine.py`.
>   - **Hypotheses:** Likely explanations for Keerthana's integrated engine behavior, to be verified directly against her updated `college_scam_patterns.json` / `college_scam_service.py` / `rule_engine.py`.
>   - **Recommendations:** Contextual improvements that preserve all original weights, risk bands, deduplication rules, and `0/25` legitimate false-positive accuracy.

---

## 1. Summary of the Original Detection Algorithm

From [detection_rules_design.md](./detection_rules_design.md) and local `origin/backend-keerthana:backend/app/services/rule_engine.py`:

- **Score scale & clamping:** Additive `0–100` integer score, clamped to `[0, 100]` only if outside bounds.
- **Risk bands (unchanged):**
  - `low`: `0–24` · `medium`: `25–49` · `high`: `50–74` · `critical`: `75–100`
- **Three-tier warning-sign architecture (21 allowed tags in `dataset_schema.md`):**
  - **Tier 1 (`30–40` pts):** `upi_pin_trap` (`40`), `malicious_apk` (`35`), `otp_credential_request` (`35`), `subdomain_trick` (`35`), `leaked_paper_claim` (`30`)
  - **Tier 2 (`18–28` pts):** `upfront_fee` (`28`), `personal_upi_qr` (`26`), `fake_account_change` (`26`), `task_scam_pattern` (`25`), `sensitive_doc_request` (`22`), `lookalike_domain` (`22`), `shortened_url` (`22`), `forced_forwarding` (`20`), `unverified_circular` (`18`)
  - **Tier 3 (`10–16` pts):** `no_interview` (`16`), `unrealistic_reward` (`16`), `off_platform_chat` (`14`), `generic_email_domain` (`14`), `impersonation` (`12`), `pii_harvesting` (`12`), `urgency` (`10`)
- **Zero-point topic keywords:** Category keywords (`internship`, `scholarship`, `exam`, `OTP`, `WhatsApp`, etc.) never score points by themselves.
- **Duplicate prevention:** Each tag/category scored at most once per message; `subdomain_trick` subsumes `lookalike_domain` on the same URL; shared categories deduplicated against `rule_engine.py`.
- **Combination bonus cap:** At most **one `+15` combo bonus** per message across Combos A–D and existing `_COMBO_INDICATOR`.
- **No regex `confirmed_fraud`:** Pure rule-based evaluation always keeps `confirmed_threats = []`.

---

## 2. Detailed Analysis: `CSI-INT-009`

### Exact Record (Verbatim from CSV & JSON)
- **`sample_id`:** `CSI-INT-009`
- **`category`:** `fake_internship`
- **`message_text`:**
  > `"Dear Student, verify your internship stipend bank account by sharing the 6-digit OTP sent to your registered mobile number with our HR coordinator on WhatsApp."`
- **`warning_signs`:** `["otp_credential_request", "off_platform_chat", "impersonation"]`
- **`expected_detection_reason`:** `"Flag OTP request over WhatsApp pretending to be HR verification."`
- **`evidence_url`:** `https://www.cert-in.org.in`

### Original Design Score & Risk Level
| Applicable Indicator | Tier | Original Design Weight | Existing `origin/backend-keerthana` Weight |
| :--- | :---: | :---: | :---: |
| `otp_credential_request` | Tier 1 | `+35` | `35` (`CAT_OTP`) |
| `off_platform_chat` | Tier 3 | `+14` | *(new college rule)* |
| `impersonation` | Tier 3 | `+12` | *(new college rule)* |
| Combo Bonus (A–D) | — | `+0` *(Combo A requires `upfront_fee`, absent here)* | `+0` |
| **Total Expected Score** | — | **`61`** | — |
| **Expected Risk Level** | — | **`high` (`50–74`)** | — |

- **Should the existing design rules already detect it at `medium` or above?** **Yes (`61 >= 25`).** Even `otp_credential_request` alone (`+35`) crosses `medium`.

### Confirmed Findings (Tested Against Local `origin/backend-keerthana` `rule_engine.py`)
Running the exact regexes from local `origin/backend-keerthana:backend/app/services/rule_engine.py` returned **`False` on ALL rules**:
- `CAT_OTP`: **`False`**
- `CAT_BANKING`: **`False`**
- `CAT_PRIZE_LOTTERY`: **`False`**
- `CAT_URGENCY`: **`False`**
- `CAT_CLICK_CTA`: **`False`**

**Exact confirmed regex defects in local `CAT_OTP`:**
1. Verb list is `(?:share|send|enter|provide|tell|forward|verify)` — it **misses gerund form `"sharing"`** (and `"by sharing"`).
2. `"verify"` appears at position 14 (`"verify your internship stipend bank account by sharing the 6-digit "`), which is **67 characters** before `"OTP"` — exceeding the **`{0,30}`** character window.
3. Reverse branch `\b(?:otp|one[- ]time password)\b[^.!?\n]{0,20}\b(?:required|urgent|share|send|code)\b` does not match `"OTP sent to your registered mobile number"`.
4. Local `CAT_BANKING` misses `"bank account"` because `"by sharing the 6-digit OTP"` contains none of `(?:details|number|verify|update|share|confirm|submit)` within 25 chars.

### Hypothesis for Keerthana's Integrated Backend
- If Keerthana reused `CAT_OTP` unchanged, **`otp_credential_request` (`+35`) failed to fire**.
- If only `off_platform_chat` (`+14`) and/or `impersonation` (`+12`) fired (or if `off_platform_chat` requires `"chat on WhatsApp"` / `"message on WhatsApp"` / `"DM"` instead of `"with our HR coordinator on WhatsApp"`), the score stayed at `0`, `12`, or `14` — **below `medium` (`25`)**!
- *(Notice: even if both `off_platform_chat` `14` + `impersonation` `12` fired together = `26`, it would have reached `medium` — so **at least one** of those two also likely missed, or her weight differs.)*

---

## 3. Detailed Analysis: `CSI-SCH-005`

### Exact Record (Verbatim from CSV & JSON)
- **`sample_id`:** `CSI-SCH-005`
- **`category`:** `fake_scholarship`
- **`message_text`:**
  > `"Congratulations! You WON the National Sports & Merit Scholarship even without applying. Submit your Aadhaar number, bank account, and OTP received on your phone to claim."`
- **`warning_signs`:** `["otp_credential_request", "sensitive_doc_request", "unrealistic_reward", "impersonation"]`
- **`expected_detection_reason`:** `"Flag unsolicited 'won scholarship' claim demanding OTP and sensitive banking/Aadhaar details."`
- **`evidence_url`:** `https://scholarships.gov.in`

### Original Design Score & Risk Level
| Applicable Indicator | Tier | Original Design Weight | Existing `origin/backend-keerthana` Weight |
| :--- | :---: | :---: | :---: |
| `otp_credential_request` | Tier 1 | `+35` | `35` (`CAT_OTP`) |
| `sensitive_doc_request` | Tier 2 | `+22` | `30` (`CAT_BANKING` — documented conflict) |
| `unrealistic_reward` | Tier 3 | `+16` | `25` (`CAT_PRIZE_LOTTERY` — documented conflict) |
| `impersonation` | Tier 3 | `+12` | *(new college rule)* |
| Combo Bonus (A–D) | — | `+0` *(Combo B requires `upi_pin_trap`, `upfront_fee`, `forced_forwarding`, or `subdomain_trick` — none present)* | `+0` |
| **Total Expected Score** | — | **`85`** *(design weights)* | *(note: if existing backend weights were summed with `impersonation`: `35+30+25+12=102`, clamped to `100`)* |
| **Expected Risk Level** | — | **`critical` (`75–100`)** | **`critical`** |

- **Should the existing design rules already detect it at `medium` or above?** **Yes (`85 >= 25`).**

### Confirmed Findings (Tested Against Local `origin/backend-keerthana` `rule_engine.py`)
Running local `origin/backend-keerthana` regexes returned **`False` on ALL rules**:
- `CAT_OTP`: **`False`**
- `CAT_BANKING`: **`False`**
- `CAT_PRIZE_LOTTERY`: **`False`**
- `CAT_URGENCY`: **`False`**
- `CAT_CLICK_CTA`: **`False`**

**Exact confirmed regex defects in local `rule_engine.py`:**
1. **`CAT_OTP` missed `"Submit your Aadhaar number, bank account, and OTP"`** for **two independent reasons**:
   - The verb **`submit`** is **missing** from `(?:share|send|enter|provide|tell|forward|verify)`.
   - The character gap between `"Submit"` and `"OTP"` is **45 characters** (`" your Aadhaar number, bank account, and "`), exceeding `{0,30}`.
2. **`CAT_BANKING` missed `"Submit your Aadhaar number, bank account,"`** for **two independent reasons**:
   - Its negated character class `[^.!?\n,;]{0,25}` **stops at the comma** after `"Aadhaar number,"`, blocking `"Submit"` from reaching `"bank account"`.
   - `"Aadhaar"` / `"Aadhaar number"` is **not** included in `CAT_BANKING`.
3. **`CAT_PRIZE_LOTTERY` missed `"Congratulations! You WON the National Sports & Merit Scholarship"`** because:
   - `"Congratulations!"` ends with `!`, which breaks `[^.!?\n]{0,40}`.
   - `"You WON"` does not match `\byou have won\b`.
   - There is no pattern for *"`won` + scholarship + `without applying`"* (`SCH-R5` in `detection_rules_design.md` described *"won scholarship without applying"* in prose, not yet as regex).

### Hypothesis for Keerthana's Integrated Backend
- Because `CAT_OTP`, `CAT_BANKING`, and `CAT_PRIZE_LOTTERY` all missed on list-style sentence phrasing (`"Submit X, Y, and OTP"`) and punctuation (`"Congratulations! You WON..."`), the integrated engine likely only matched `impersonation` (`+12`, below `25`) or `0`.
- Also note: **`CSI-SCH-005` contains NO payment/fee request** — the sensitive request is strictly **Aadhaar number + bank account + OTP**.

---

## 4. Detailed Analysis: `CSI-EXM-001`

### Exact Record (Verbatim from CSV & JSON)
- **`sample_id`:** `CSI-EXM-001`
- **`category`:** `fake_exam_notification`
- **`message_text`:**
  > `"BREAKING NOTICE: Tomorrow's national entrance exam is CANCELLED & POSTPONED! Download the revised schedule PDF now from [SHORTENED_LINK] and forward to all students."`
- **`warning_signs`:** `["unverified_circular", "urgency", "shortened_url", "forced_forwarding"]`
- **`expected_detection_reason`:** `"Flag viral cancellation/postponement claim using a shortened URL and forced forwarding without verifying on nta.ac.in or ugc.gov.in."`
- **`evidence_url`:** `https://www.nta.ac.in`

### Original Design Score & Risk Level
| Applicable Indicator | Tier | Original Design Weight | Existing `origin/backend-keerthana` Weight |
| :--- | :---: | :---: | :---: |
| `unverified_circular` | Tier 2 | `+18` | *(new college rule)* |
| `urgency` | Tier 3 | `+10` | `18` (`CAT_URGENCY` — documented conflict) |
| `shortened_url` | Tier 2 | `+22` | `22` (`suspicious_link`) |
| `forced_forwarding` | Tier 2 | `+20` | *(new college rule)* |
| **Combo D (Exam Panic Trap)** | — | **`+15`** *(exam context + `unverified_circular` + `shortened_url`)* | — |
| **Total Expected Score** | — | **`85`** *(if all 4 tags + Combo D fire)* | — |
| **Expected Risk Level** | — | **`critical` (`75–100`)** | — |

- **Should the existing design rules already detect it at `medium` or above?** **Yes (`85 >= 25`)**, *provided* `shortened_url` recognizes `[SHORTENED_LINK]` (or a real short-URL test substitution) **and** `forced_forwarding` / `unverified_circular` match the sentence wording.
- **Alternative determinable score if `[SHORTENED_LINK]` is NOT matched as a URL:**
  - `unverified_circular` (`18`) + `urgency` (`10`) + `forced_forwarding` (`20`) = **`48` (`medium`)** — Combo D does *not* fire without `shortened_url`.
  - If `forced_forwarding` also misses `"forward to all students"` (because `SCH-R1` prose only listed *"forward to 5/10 groups"*): `18 + 10 =` **`28` (`medium`)**.
  - If `"BREAKING NOTICE"` also misses `urgency`: **`18` (`low`)** — **below `medium` (`25`)**!
  - If `unverified_circular` also requires an explicit *"unsigned/unofficial PDF"* phrase: **`0` (`low`)**.

### Confirmed Findings (Tested Against Local `origin/backend-keerthana` `rule_engine.py`)
Running local `origin/backend-keerthana` regexes returned **`False` on ALL rules**:
- `CAT_OTP`: **`False`**
- `CAT_BANKING`: **`False`**
- `CAT_PRIZE_LOTTERY`: **`False`**
- `CAT_URGENCY`: **`False`** *(does NOT match `"BREAKING NOTICE"` or standalone `"now"`)*
- `CAT_CLICK_CTA`: **`False`**
- `suspicious_link`: Does **NOT** match the literal synthetic placeholder string **`[SHORTENED_LINK]`** (it only matches real hostnames in `SHORT_URL_DOMAINS` like `bit.ly`, `tinyurl.com`, etc.).

### Confirmed Documentation Gap in `detection_rules_design.md`
1. **`forced_forwarding` placement & phrasing gap:** Described only under Category 3 (`SCH-R1`, line 142: *"Forward to 5/10 WhatsApp groups, share with friends to unlock"*) — **not** referenced under Category 4 (`fake_exam_notification`) and missing the `"forward to all students"` phrasing.
2. **`unverified_circular` wording gap:** `EXM-R2` (line 154) mentions *"unsigned/unofficial PDF link"* — `CSI-EXM-001` says `"revised schedule PDF now from [SHORTENED_LINK]"` without the literal word `"unsigned"` or `"unofficial"`.
3. **Synthetic placeholder testing note:** Neither `detection_rules_design.md` nor `integration_checklist.md` explicitly told Keerthana whether test harnesses should recognize `[SHORTENED_LINK]` (only in test mode) or substitute a harmless test shortener domain (never a real malicious link). **Production regex should NOT flag arbitrary bracketed text** — wait to verify how Keerthana's test suite handled `[SHORTENED_LINK]`!

---

## 5. Existing vs. Potentially Missing Indicators (Present vs. Possible)

| Sample | Actually Present in Message | Merely Possible (NOT in Message) | Covered by Existing Tag? | Status |
| :--- | :--- | :--- | :--- | :--- |
| **`CSI-INT-009`** | Request to share 6-digit OTP (`sharing the 6-digit OTP`); HR/internship stipend impersonation (`HR coordinator`, `internship stipend bank account`); unofficial channel (`on WhatsApp`) | Upfront fee, APK, malicious link, generic email | Yes (`otp_credential_request`, `off_platform_chat`, `impersonation`) | **Implementation gap** (regex misses gerund `sharing` + 67-char `verify...OTP` + WhatsApp phrase) — *no new indicator needed* |
| **`CSI-SCH-005`** | Unsolicited win claim (`WON ... Scholarship even without applying`); Aadhaar + bank account request; OTP request (`Submit ... OTP`); scholarship authority claim (`National Sports & Merit Scholarship`) | Upfront fee, UPI PIN/QR, suspicious URL, forced forwarding | Yes (`otp_credential_request`, `sensitive_doc_request`, `unrealistic_reward`, `impersonation`) | **Implementation gap** (regex misses `submit`, comma lists, 45-char gap, `Aadhaar`, `Congratulations! You WON`) — *no new indicator needed* |
| **`CSI-EXM-001`** | Unverified cancellation/postponement circular (`CANCELLED & POSTPONED`); urgency (`BREAKING NOTICE`, `now`); shortened-link placeholder (`[SHORTENED_LINK]`); viral forward demand (`forward to all students`) | Authority name (`NTA`/`UGC`), payment/fee demand, APK, leaked paper | Yes (`unverified_circular`, `urgency`, `shortened_url`, `forced_forwarding`) | **Implementation + doc wording gap** (`[SHORTENED_LINK]` placeholder handling, `forward to all students`, `BREAKING NOTICE`, `EXM-R2` phrasing) — *no new indicator needed* |

*(Important: None of these 3 samples require inventing new warning-sign tags or changing any original weight/threshold! Every required concept already exists inside the 21 documented tags.)*

---

## 6. False-Positive Risk Analysis (Protecting `0/25` Benign Accuracy)

All 25 `legitimate` synthetic benign test examples were inspected alongside the proposed regex improvements:

| Improvement Area | Benign Examples Most at Risk | Why Isolated Keywords Fail | Safe Contextual Guardrail Required |
| :--- | :--- | :--- | :--- |
| **Expanding `CAT_OTP` / `otp_credential_request` (`sharing`, `submit`, wider comma-list window `≤ 65` chars)** | `CSI-SCH-013` (*"...never share OTPs."*), `CSI-FEE-014` (*"Never share your campus portal password or OTP with anyone."*) | Matching `share`/`sharing`/`submit` + `OTP` without checking negation falsely flags safety warnings! | Apply a **clause-level negation guard** (`\b(?:never|do not|don't|avoid|not)\b` within 3–4 words before the action verb). Require action-verb **request** framing (not security advice). Keep `CSI-SCH-013` and `CSI-FEE-014` at **`0` (`low`)**. |
| **Expanding `sensitive_doc_request` (`Aadhaar` + `submit`)** | `CSI-SCH-013` (*"ensure your bank account is Aadhaar-seeded..."*), `CSI-SCH-014` (*"submit physical copies of income certificate... at Room 104"*) | Flagging `"Aadhaar"` or `"submit ... certificate"` alone would falsely flag DBT reminders and in-person office submissions! | Only fire when `aadhaar`/`pan`/`bank account` is paired with an **online submission/claim verb** (`submit|send|share|upload|email`) **and NOT** `Aadhaar-seeded`, `visit your bank branch`, or `physical copies ... Room`. |
| **Expanding `unrealistic_reward` (`Congratulations! You WON ... without applying`)** | `CSI-INT-012`/`JOB-014` (`shortlisted` after interview), `CSI-SCH-011` (`scholarship applications are open`) | Flagging `"scholarship"` or `"congratulations"` or `"shortlisted"` alone causes false positives. | Require **`won` / `selected` + `scholarship`/`grant` + (`without applying` OR `to claim` OR `OTP`/`fee`)** — never match `"applications are open"` or post-interview `"shortlisted"`. |
| **Adding `off_platform_chat` (`on WhatsApp` / `Telegram`)** | Legitimate student group forwards or notices mentioning WhatsApp neutrally | WhatsApp itself is widely used by real Indian colleges and is **not** inherently fraudulent. | Keep `off_platform_chat` at Tier 3 (`+14`, stays `low` alone!). Never trigger `medium`+ from `"on WhatsApp"` without another risk signal (e.g., OTP, fee, task scam, impersonation). |
| **Expanding `unverified_circular` (`CANCELLED`/`POSTPONED`) & `urgency` (`BREAKING NOTICE`)** | **`CSI-EXM-012`** (*"Verify any viral social media notice regarding national exam dates or postponements strictly under Public Notices on https://www.nta.ac.in or https://www.ugc.gov.in."*), **`CSI-EXM-015`** (*"Revised practical viva schedule..."*) | Matching `"viral"`, `"postponements"`, `"exam"`, or `"revised"` alone **will falsely flag `CSI-EXM-012`!** | Require **assertive claim phrasing** (`is cancelled`, `has been postponed`, `exam cancelled & postponed`, `BREAKING NOTICE`) **AND exclude** verification advice (`verify any viral ...`, `strictly under Public Notices`). Also verify **no** `fake_exam_notification` rule fires on `CSI-EXM-011..015`. |
| **Expanding `forced_forwarding` (`forward to all students`)** | Official notices that say *"please share this circular with classmates"* without urgency/suspicious links | Sharing normal campus notices is benign. | Either require viral-pressure context (`forward to all students/groups/friends` **or** `forward to \d+`) **OR** keep it strictly paired with an unverified claim/link/reward context so a polite faculty reminder doesn't trigger `medium`+ alone. |
| **Handling `[SHORTENED_LINK]` in tests** | Legitimate notices (`CSI-FEE-011`, `CSI-EXM-011`, etc.) | Should never flag legitimate `.ac.in` / `.gov.in` links! | Do **NOT** add literal `[SHORTENED_LINK]` to production `SHORT_URL_DOMAINS`. Instead, either keep `[SHORTENED_LINK]` handled strictly inside test fixtures (mapping to a harmless synthetic short-URL test value like `https://bit.ly/demo-placeholder`) or document clearly why `CSI-EXM-001` needs a URL-shortener fixture to trigger `shortened_url` + `Combo D`. |

---

## 7. Recommended Improvements (No New Indicators Required!)

| Target | Sample(s) Helped | Type | Recommended Contextual Fix (Preserves All Original Weights & Thresholds) |
| :--- | :--- | :--- | :--- |
| **`CAT_OTP` / `otp_credential_request`** (`35`, Tier 1) | `CSI-INT-009`, `CSI-SCH-005` | **Better implementation of existing rule** | Support verb inflections (`share|sharing|send|sending|enter|provide|tell|forward|submit|give`) and widen gap safely to `{0,70}` *within a single sentence* (`[^.!?\n]`), **with** a strict clause-level negation guard (`never|don't|do not|avoid|not`). |
| **`CAT_BANKING` / `sensitive_doc_request`** *(keep existing weight approval pending)* | `CSI-SCH-005` | **Better implementation of existing rule** | Allow commas inside list phrases (`"Submit your Aadhaar number, bank account, and OTP"`) by removing `,` from the negated class for verb-led lists (within `{0,60}` chars), add `aadhaar(?:\s*number)?` **excluding** `aadhaar[- ]seeded` and `visit your bank branch` / `physical copies`. |
| **`unrealistic_reward` / `SCH-R5`** (`16`, Tier 3) | `CSI-SCH-005` | **Better implementation of existing rule** | Add contextual pattern matching `(?:won|selected|approved)[^.!?\n]{0,50}(?:scholarship|grant)[^.!?\n]{0,40}(?:without applying|to claim)` (and optionally note `Congratulations!` may precede it across `!`). |
| **`off_platform_chat`** (`14`, Tier 3) | `CSI-INT-009` | **Better implementation of existing rule** | Match `(?:on|via|through)\s+(?:whatsapp|telegram)` in recruitment/internship/OTP/fee contexts (still `+14` Tier 3 — `low` by itself!). |
| **`unverified_circular` (`18`, Tier 2) & `urgency` (`10`, Tier 3)** | `CSI-EXM-001` | **Better implementation of existing rule** | Match assertive exam-disruption claims (`(?:is|has been|are)\s+(?:cancelled|canceled|postponed)`) + `revised schedule pdf` **excluding** verification reminders (`verify any viral ...`). Add `breaking\s+notice` to college urgency phrasing (kept at Tier 3 weight). |
| **`forced_forwarding`** (`20`, Tier 2) | `CSI-EXM-001` | **Better implementation of existing rule + cross-category reuse** | Extend `forced_forwarding` beyond `SCH-R1` so Category 4 (`fake_exam_notification`) also reuses it, matching `forward\s+to\s+(?:\d+\s+|all\s+)?(?:whatsapp\s+)?(?:groups?|friends?|students?)` (keeping it guarded so polite reminders without red flags don't exceed `low`). |
| **Test handling of `[SHORTENED_LINK]`** | `CSI-EXM-001` | **Test harness clarification** *(not a production regex rule)* | Do **not** pollute production `SHORT_URL_DOMAINS` with `[SHORTENED_LINK]`. Verify how Keerthana's test loads `CSI-EXM-001`; if testing regex directly, either substitute a harmless mock shortener URL inside the **test fixture only** or note expected behavior when placeholder tokens aren't real URLs. |

---

## 8. Task 6 — README & Dataset Consistency Verification

Executed programmatically (read-only Python audit) on `feature/college-scam-intelligence` (HEAD commit `2c45263`):
- **README contains all 9 expected files:** `True` (`missing_in_readme = []`).
- **README accurately describes the 5 scam categories:** `True` (all 5 listed verbatim).
- **CSV record count:** `75` · **JSON record count:** `75`.
- **Category balance:** `15` each across all 5 categories (`fake_internship`, `fake_placement_job`, `fake_scholarship`, `fake_exam_notification`, `fake_college_fee`).
- **Label balance:** `50` `suspicious`, `25` `legitimate`, `0` `confirmed_fraud`.
- **All records synthetic:** `75 / 75` (`synthetic=true` / `True`, `source_type="synthetic"`).
- **CSV ↔ JSON parity:** `0` field-level differences (`diffs=0`), identical row order.
- **Duplicate `sample_id`s:** `0`.
- **Invalid `warning_signs` tags:** `0` (all tags valid per `dataset_schema.md` Section 4).
- **`CSI-INT-009`, `CSI-SCH-005`, `CSI-EXM-001` consistency:** All 3 match identically between CSV and JSON.
- **README untouched in this task** (already committed/pushed at `2c45263`).

---

## 9. Final Recommendations for Keerthana (Actionable Checklist)

1. **Do NOT change any scoring weights, risk thresholds, 3-tier design, deduplication logic, or `+15` combo cap** — all 3 missed samples *already* score well above `medium` (`CSI-INT-009`: **`61`**, `CSI-SCH-005`: **`85`**, `CSI-EXM-001`: **`85`** with short-link / **`28–48`** without Combo D) under the original design!
2. **Fix the 4 confirmed regex-coverage gaps** (verb inflections like `sharing`/`submit`, comma-separated lists + wider intra-sentence gap, `Congratulations! You WON ... without applying`, and `forward to all students` + assertive `is CANCELLED & POSTPONED`), keeping **strict negation guards** and **verification-reminder exclusions**.
3. **Inspect how `CSI-EXM-001`'s `[SHORTENED_LINK]` placeholder was fed into your test** — avoid adding literal `[SHORTENED_LINK]` to production `SHORT_URL_DOMAINS`; prefer substituting a mock short-URL inside the unit test fixture only (or documenting placeholder handling separately).
4. **Re-run all 166 backend tests + the 75-entry dataset evaluation** and confirm:
   - `CSI-INT-009`, `CSI-SCH-005`, and `CSI-EXM-001` all reach **`medium` or above** (target: **`50/50`** or **`49/50`** if `[SHORTENED_LINK]` is kept unexpanded).
   - **`0/25` legitimate false positives** (explicitly re-verify `CSI-SCH-013`, `CSI-SCH-014`, `CSI-EXM-012`, `CSI-EXM-015`, `CSI-FEE-014`).
   - **`0` false `confirmed_fraud` outputs**.
5. **Share your actual matched-rule debug output** for these 3 samples if any of them still score `< 25`, so we can pinpoint the exact line in your integrated `college_scam_service.py` / `rule_engine.py` rather than relying on the older local `6b5d943` snapshot.
