# College-Specific Scam Intelligence — Backend Handoff Document

**Prepared by:** Aishwarya  
**For:** Keerthana C (Backend Development Lead) & CyberShield AI Team  
**Source Branch:** `feature/college-scam-intelligence`  
**Target Integration Branch:** `origin/backend-keerthana` *(or agreed unified branch — pending team decision)*  
**Status:** Phase 5A — Handoff Ready for Review (No Backend Code Modified)

---

## 1. Executive Summary

This document summarizes the **College-Specific Scam Intelligence** research, dataset, and rule design completed on `feature/college-scam-intelligence`. Everything currently lives **solely inside `docs/college-scam-intelligence/`** so there are **zero merge conflicts** with `origin/backend-keerthana`, `origin/frontend-bhuvana`, or `main`.

### What Was Built (All Documentation & Data Only)
| File | Purpose | Status |
| :--- | :--- | :--- |
| [README.md](./README.md) | Package overview, glossary, and phase status | Ready |
| [research.md](./research.md) | Research report across all 5 categories (verified facts vs. synthetic illustrations) | Ready |
| [official_sources_checklist.md](./official_sources_checklist.md) | Verified Indian government/education portals, helplines, and verification checklists | Ready |
| [dataset_schema.md](./dataset_schema.md) | Standardized 10-field schema, label definitions, and privacy/placeholder rules | Ready |
| [college_scam_dataset.csv](./college_scam_dataset.csv) | 75-entry dataset (spreadsheet format, UTF-8, `\|`-separated `warning_signs`) | Ready |
| [college_scam_dataset.json](./college_scam_dataset.json) | Exact matching 75-entry dataset (Python/JSON array format) | Ready |
| [detection_rules_design.md](./detection_rules_design.md) | Revised detection rule design aligned with `ScamAnalysisResult` & `rule_engine.py` | Ready |
| [backend_handoff.md](./backend_handoff.md) | This handoff summary for Keerthana | Ready |
| [integration_checklist.md](./integration_checklist.md) | File-by-file change map, tests, Git coordination, and rollback plan | Ready |

---

## 2. Scope: The Five Assigned Scam Categories

| Category ID | Scam Category | Core Indian Official Verification Sources |
| :--- | :--- | :--- |
| `fake_internship` | Fake internship offers | AICTE National Internship Portal (`https://internship.aicte-india.org`) — strictly free |
| `fake_placement_job` | Fake placement and job offers | RBI (`https://www.rbi.org.in`, *Opportunities@RBI*), official careers pages, college T&P Cell |
| `fake_scholarship` | Fake scholarship announcements | National Scholarship Portal (`https://scholarships.gov.in` — `.gov.in` only, free OTR, CSC cap ₹30, DBT only) |
| `fake_exam_notification` | Fake examination notifications | UGC (`https://www.ugc.gov.in`), NTA (`https://www.nta.ac.in`), official university `.ac.in` portals |
| `fake_college_fee` | Fake college announcements & fee-payment links | ERNET India (`https://ernet.in` — registrar for `.ac.in`, `.edu.in`, `.res.in`), UGC recognition list, Accounts Office |

Cross-category Indian reporting channels included across all guidance:
- **National Cyber Crime Helpline:** `1930` (Golden Hour reporting for financial fraud)
- **National Cyber Crime Reporting Portal:** `https://www.cybercrime.gov.in`
- **DoT Sanchar Saathi — Chakshu:** `https://www.sancharsaathi.gov.in` (suspected fraud Calls/SMS/WhatsApp)
- **CERT-In:** `https://www.cert-in.org.in` / `incident@cert-in.org.in`

---

## 3. Summary of the 75-Entry Dataset

- **Total records:** `75` (exact **15 per category**)
- **Per-category split:** `10` `suspicious` + `5` `legitimate` (synthetic benign test examples) + `0` `confirmed_fraud`
- **Totals by label:** `50` `suspicious` · `25` `legitimate` · `0` `confirmed_fraud`
- **Provenance:** All `75` entries are explicitly tagged `source_type: "synthetic"` and `synthetic: true`.
- **CSV ↔ JSON parity:** Validated character-for-character across all 10 fields (`sample_id`, `category`, `message_text`, `source_type`, `synthetic`, `label`, `warning_signs`, `evidence_url`, `evidence_notes`, `expected_detection_reason`).
- **Privacy & safety:** Zero real names, phone numbers, email addresses, roll numbers, OTPs, or UPI IDs. Suspicious/demo links use RFC 2606 `.example` domains and bracketed placeholders (`[PERSONAL_UPI_ID]`, `[SHORTENED_LINK]`, `[PERSONAL_EMAIL]`, `https://erp.[college].ac.in`).

### Important Data-Integrity Notes
- **`legitimate` synthetic examples are benign test examples** created solely to measure false-positive resistance — they are **not** verified real college or government announcements.
- **`confirmed_fraud` is intentionally `0` in this initial batch** because general government advisories describe scam *patterns*, not proof for individual synthetic messages. The label remains reserved for future real incidents backed by specific, direct evidence URLs and verification dates.

---

## 4. Detection Rule Design Overview

Full details live in [detection_rules_design.md](./detection_rules_design.md). Key design highlights:

- **21 weighted warning signs** (matching `dataset_schema.md` 1-to-1) in 3 tiers:
  - **Tier 1 (`30–40` pts):** `upi_pin_trap`, `malicious_apk`, `otp_credential_request`, `subdomain_trick`, `leaked_paper_claim`
  - **Tier 2 (`18–28` pts):** `upfront_fee`, `personal_upi_qr`, `fake_account_change`, `task_scam_pattern`, `sensitive_doc_request`, `lookalike_domain`, `shortened_url`, `forced_forwarding`, `unverified_circular`
  - **Tier 3 (`10–16` pts):** `no_interview`, `unrealistic_reward`, `off_platform_chat`, `generic_email_domain`, `impersonation`, `pii_harvesting`, `urgency`
- **Topic keywords score `0` pts alone** (they only identify the college scam category).
- **Anti-double-counting:** Each warning-sign tag is scored once per message; `subdomain_trick` subsumes `lookalike_domain` on the same URL; proposed cap of **one `+15` combo bonus** across Combos A–D and existing `_COMBO_INDICATOR`.
- **Safe hostname parsing:** Must reuse `urllib.parse.urlsplit()` via `url_service._parse_url_features()` and `_host_matches_suffix(host, suffix)` — never naive `/` string splitting.
- **No auto-trust rule:** Suffixes like `.ac.in`, `.edu.in`, `.gov.in`, and `.res.in` are **never** treated as automatically trustworthy on their own.
- **False-positive guardrails:** Negation/safety-warning suppression (*"Never share OTPs"*, *"No application fee"*, *"Personal UPI payments are not accepted"*), official CSC ₹30 cap exception, weak-signal damper invariant (cannot reduce a Tier 1 score below `25`).
- **Safety guarantee:** Pure regex/heuristic rules **never** populate `confirmed_threats` or emit `confirmed_fraud`.

---

## 5. Proposed Backend Connection Architecture (Low-Impact & Modular)

```text
Incoming Message / Screenshot (OCR text) / URL
              │
              ▼
  Existing ai_service.py / rule_engine.py
              │
              ├── Existing _RULES + MULTILINGUAL_RULES
              │
              └── [NEW] college_scam_service.py
                        └── reads backend/app/data/college_scam_patterns.json
                        └── returns CollegeScamSignals (deduplicated against shared categories)
              │
              ▼
  Merged ScamAnalysisResult (0–100 score, risk_level, confirmed_threats=[], explanation, actions, disclaimer)
```

*(Optionally, `url_service.py` can also reuse the official domain/keyword list from `college_scam_patterns.json` for `/api/v1/analyze/url` and the Android Security Browser.)*

---

## 6. Existing Backend Schema & Scoring Compatibility Notes

Inspected read-only from `origin/backend-keerthana`:

### A. Scoring System (`backend/app/services/rule_engine.py`)
- **Compatible:** `0–100` clamped additive score and exact risk bands:
  - `low`: `0–24` · `medium`: `25–49` · `high`: `50–74` · `critical`: `75–100`
- **Confirmed heuristic behavior:** `rule_engine.py` already keeps `confirmed_threats = []` during rule-based analysis, matching Phase 4's safety rule.
- **Exact disclaimer string:** `UNCERTAINTY_DISCLAIMER` is preserved verbatim in all Phase 4 schema examples.

### B. Response Schema (`backend/app/models/schemas.py`)
- **Existing required fields (preserved 100%):** `risk_level`, `risk_score`, `suspicious_indicators`, `explanation` (`min_length=1`), `recommended_actions`, `analysis_provider`, `is_fallback`, `disclaimer`.
- **Existing optional fields (preserved 100%):** `detected_language`, `is_romanized`, `detected_languages`, `confirmed_threats`, `suspicious_characteristics`, `informational_observations`.
- **Existing route wrapper fields (`MessageAnalysisResponse`):** `success`, `is_placeholder`, `report_id`.
- **Proposed new optional fields (NOT added yet — backwards-compatible if approved):**
  - `college_scam_category: str | None = None`
  - `classification_label: str | None = None` (`suspicious` | `confirmed_fraud` | `None`)
  - `evidence_reference: str | None = None` *(only when `confirmed_threats` is non-empty)*

### C. URL Service (`backend/app/services/url_service.py`)
- **Confirmed gap:** `_MULTI_PART_PUBLIC_SUFFIXES` currently lists `gov.in`, `nic.in`, `bank.in`, and `ac.in`, **but `edu.in` is missing**. Adding `edu.in` improves accurate registered-domain parsing for Indian colleges without marking `.edu.in` automatically trustworthy.

---

## 7. Decisions Requiring Keerthana's Approval

Please confirm each item before Phase 5B (implementation) begins:

1. **Branch / Merge Strategy:** Should Phase 5B branch off `origin/backend-keerthana`, wait until `origin/backend-keerthana` merges to `main`, or merge `docs/college-scam-intelligence/` into `main` first?
2. **Scoring Weight Reconciliation (No existing weights altered yet):**
   - `CAT_URGENCY`: `18` (existing) vs. `10` (proposed college-context)
   - `CAT_BANKING` / `sensitive_doc_request`: `30` (existing) vs. `22` (proposed)
   - `CAT_JOB_INVESTMENT` / `task_scam_pattern`: `18` (existing) vs. `25` (proposed)
   - `CAT_PRIZE_LOTTERY` / `unrealistic_reward`: `25` (existing) vs. `16` (proposed)
   - `malicious_apk`: `35` (`rule_engine.py`) vs. `40` (`url_service.py`)
3. **Deduplication & Bonus Cap Rules:**
   - Approve capping combo bonuses at **one `+15` bonus per message** across Combos A–D and existing `_COMBO_INDICATOR`.
   - Confirm precedence when college rules overlap with existing categories (`CAT_OTP`, `CAT_CREDENTIALS`, `CAT_BANKING`, `CAT_INSTALL_APP`, `CAT_KYC_BLOCK`, `CAT_ADVANCE_PAYMENT`, `CAT_PRIZE_LOTTERY`, `CAT_URGENCY`, `CAT_JOB_INVESTMENT`, `suspicious_link`).
   - Decide whether `upi_pin_trap` (`40`) + `personal_upi_qr` (`26`) should stack (`66`) or subsume on the same sentence.
4. **`url_service.py` Updates:**
   - Approve adding `edu.in` to `_MULTI_PART_PUBLIC_SUFFIXES`.
   - Approve adding official education/regulator domains (`aicte-india.org`, `scholarships.gov.in`, `rbi.org.in`, `nta.ac.in`, `ugc.gov.in`) and college phishing keywords (`examfee`, `hallticket`, `admitcard`, `recheck`, `feepay`, `scholarship`).
5. **Optional Response Schema & PostgreSQL Persistence:**
   - Decide whether to add optional `college_scam_category`, `classification_label`, and `evidence_reference` fields to `ScamAnalysisResult` / `MessageAnalysisResponse` (and coordinate UI display with Bhuvana).
   - Decide whether Neon PostgreSQL table `analysis_reports` in `report_service.py` should add matching nullable columns or leave reports unchanged for v1.
6. **Additional Consumers & Language Scope:**
   - Confirm whether v1 college scam rules are English-only (with future `multilingual_rules.py` expansion) or should include regional terms immediately.
   - Confirm whether `gemini_service.py`, `chatbot_service.py`, or `/api/v1/analyze/url` should consume `college_scam_patterns.json` now or in a later milestone.
