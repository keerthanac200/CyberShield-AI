# College-Specific Scam Intelligence — Research Package

**Owner:** Aishwarya  
**Project:** CyberShield AI  
**Branch:** `feature/college-scam-intelligence`  
**Phase Status:** Phase 2 (Research & Official Source Checklist) — Complete  
**Last Verified:** 2026-12-29

---

## Purpose

This folder contains the research documentation and official Indian source checklist for CyberShield AI's **College-Specific Scam Intelligence** feature. It helps students, developers, and reviewers understand how scammers target college students in India across five major categories:

1. Fake internship offers
2. Fake placement and job offers
3. Fake scholarship announcements
4. Fake examination notifications
5. Fake college announcements and fraudulent fee-payment links

---

## Files in This Folder

| File | What It Contains | Status |
| :--- | :--- | :--- |
| [README.md](./README.md) | Overview, glossary of terms, and phase status | Ready |
| [research.md](./research.md) | Deep research for all 5 categories, separating verified facts from illustrative examples | Ready |
| [official_sources_checklist.md](./official_sources_checklist.md) | Verified Indian government/education portals, helplines, and verification checklist | Ready |

*(Dataset files in **both CSV and JSON formats** will be added in Phase 3 after review and approval.)*

---

## Planned Dataset Specifications (Phase 3 — Not Created Yet)

These decisions are already approved for the next phase:

- **Formats:** Both `.csv` (for easy viewing in Excel/Google Sheets) and `.json` (for direct Python backend loading).
- **Initial size:** 75 total examples (15 per category).
- **Label categories:**
  - `legitimate` — Benign / genuine-style test examples (used to measure and reduce false positives). When `synthetic` is `true`, these are **synthetic benign test examples**, not verified real college announcements.
  - `suspicious` — Messages with heuristic warning signs that need independent verification (not confirmed proof of fraud).
  - `confirmed_fraud` — Reserved strictly for real-world examples supported by **specific, reliable evidence** tied directly to that exact message (never a general advisory alone, and never assigned to synthetic examples).
- **Data provenance:** All invented practice examples are explicitly tagged as `source_type: "synthetic"` and `synthetic: true` with zero real personal data (no real phone numbers, roll numbers, OTPs, Aadhaar/PAN numbers, or bank details).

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
