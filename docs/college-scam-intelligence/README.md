# College-Specific Scam Intelligence — Research & Handoff Package

**Owner:** Aishwarya  
**Project:** CyberShield AI  
**Branch:** `feature/college-scam-intelligence`  
**Phase Status:** Phases 2–5A Complete (Documentation, Dataset, Rule Design & Backend Handoff Ready) · Phase 5B (Backend Integration) Pending Team Approval  
**Last Verified:** 2026-12-30

---

## Purpose

This folder contains the research documentation, official Indian source checklist, starter dataset, detection rule design, and backend handoff package for CyberShield AI's **College-Specific Scam Intelligence** feature. It helps students, developers, and reviewers understand how scammers target college students in India across five major categories:

1. Fake internship offers
2. Fake placement and job offers
3. Fake scholarship announcements
4. Fake examination notifications
5. Fake college announcements and fraudulent fee-payment links

---

## Files in This Folder

| File | What It Contains | Status |
| :--- | :--- | :--- |
| [README.md](./README.md) | Overview, file index, phase status, and glossary of terms | Ready |
| [research.md](./research.md) | Deep research for all 5 categories, separating verified facts from illustrative examples | Ready |
| [official_sources_checklist.md](./official_sources_checklist.md) | Verified Indian government/education portals, helplines, and verification checklist | Ready |
| [dataset_schema.md](./dataset_schema.md) | Standardized 10-field schema, label definitions, allowed warning-sign tags, and privacy rules | Ready |
| [college_scam_dataset.csv](./college_scam_dataset.csv) | 75-entry synthetic starter dataset in spreadsheet-friendly CSV format (`\|`-separated `warning_signs`) | Ready |
| [college_scam_dataset.json](./college_scam_dataset.json) | Matching 75-entry synthetic starter dataset in Python/backend-ready JSON format | Ready |
| [detection_rules_design.md](./detection_rules_design.md) | Weighted detection rule design aligned with `rule_engine.py` & `ScamAnalysisResult` (documentation only) | Ready |
| [integration_checklist.md](./integration_checklist.md) | File-by-file change map, required tests, Git coordination, and rollback plan | Ready |
| [backend_handoff.md](./backend_handoff.md) | Backend handoff summary and open decisions awaiting Keerthana's approval | Ready |

### Completed vs. Pending Work
- **Completed (this branch — documentation & data only):** Research report, official Indian source checklist, dataset schema, CSV and JSON starter datasets (75 entries), revised detection rule design, integration checklist, and backend handoff document.
- **Pending (Phase 5B — not started):** Backend implementation (`college_scam_patterns.json`, `college_scam_service.py`, `rule_engine.py` / `url_service.py` hooks, schema/DB decisions, and automated backend tests), plus any optional frontend display updates. No backend, frontend, Android, or database files have been modified on this branch.

---

## Prepared Dataset Summary (Phase 3 — Complete)

Both CSV and JSON starter datasets have been prepared and validated:

- **Formats:** Both `.csv` (for easy viewing in Excel/Google Sheets) and `.json` (for direct Python backend loading).
- **Size & balance:** `75` total examples (`15` per category across all five scam categories: `50` `suspicious` and `25` `legitimate`, with `0` `confirmed_fraud`).
- **Label categories:**
  - `legitimate` — Benign / genuine-style test examples (used to measure and reduce false positives). When `synthetic` is `true`, these are **synthetic benign test examples**, not verified real college announcements.
  - `suspicious` — Messages with heuristic warning signs that need independent verification (not confirmed proof of fraud).
  - `confirmed_fraud` — Reserved strictly for real-world examples supported by **specific, reliable evidence** tied directly to that exact message (never a general advisory alone, and never assigned to synthetic examples).
- **Data provenance:** All 75 practice examples are explicitly tagged as `source_type: "synthetic"` and `synthetic: true` with zero real personal data (no real phone numbers, roll numbers, OTPs, Aadhaar/PAN numbers, or bank details).

---

## Simple English Glossary (Beginner Guide)

| Term | Plain-English Meaning |
| :--- | :--- |
| **Phishing** | Tricking someone with a fake message, email, or website so they share passwords, OTPs, personal details, or money. |
| **Spoofed / Lookalike Domain** | A fake web address that looks almost like a real one (for example, adding extra words or using `.xyz` instead of `.gov.in` or `.ac.in`). |
| **Subdomain Trick** | Putting a trusted name at the front of an untrusted address (for example, `scholarships.gov.in.fake-site.xyz` belongs to `fake-site.xyz`, **not** the government). |
| **UPI Collect Request** | A request asking you to *pay* money on a UPI app. Scammers sometimes disguise it as a refund or scholarship credit. Remember: **entering your UPI PIN sends money; it never receives money.** |
| **DBT (Direct Benefit Transfer)** | A government system that sends scholarship money directly into a student's Aadhaar-linked bank account with no middleman. |
| **APK File** | An Android app installer file. Downloading APKs from WhatsApp/Telegram links instead of the Google Play Store can install spyware or banking malware. |
| **Golden Hour** | The critical first minutes/hours after a financial scam when calling **1930** can help authorities freeze the money before the scammer withdraws it. |
| **Heuristic / Rule-Based Detection** | Checking text for known warning signs (like "registration fee", "urgent", or shortened links) using rules written by humans. Warning signs indicate *risk*, not 100% proof. |
| **False Positive** | A safe, genuine college message that is mistakenly flagged as a scam. We include legitimate examples in the dataset to measure and reduce false positives. |
| **Synthetic Example** | A realistic example written safely from scratch for testing and learning, clearly labelled as made-up instead of claiming it is a real victim report. |
| **Data Provenance** | A clear label explaining *where* an example came from (for example, `synthetic` vs. `official_advisory`). |
