# College-Specific Scam Intelligence — Dataset Schema

**Project:** CyberShield AI  
**Branch:** `feature/college-scam-intelligence`  
**Phase:** Phase 3 — Initial Starter Dataset (75 Entries)  
**Files Covered:**
- `college_scam_dataset.csv` (spreadsheet-friendly format)
- `college_scam_dataset.json` (backend/Python-friendly format)

---

## 1. Dataset Overview & Balance

| Category ID | Description | `legitimate` | `suspicious` | `confirmed_fraud` | Total |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `fake_internship` | Fake internship offers & stipends | 5 | 10 | 0 | **15** |
| `fake_placement_job` | Fake placement, HR, & daily-task jobs | 5 | 10 | 0 | **15** |
| `fake_scholarship` | Fake scholarships, grants, & laptop schemes | 5 | 10 | 0 | **15** |
| `fake_exam_notification` | Fake exam notices, hall tickets, & leaked papers | 5 | 10 | 0 | **15** |
| `fake_college_fee` | Fake college circulars & fee-payment links | 5 | 10 | 0 | **15** |
| **Total** | | **25** | **50** | **0** | **75** |

### Why Are There `0` `confirmed_fraud` Entries in This Initial Batch?
Following strict evidence integrity rules:
- **Every message in this starter dataset is a `synthetic` practice example** written from scratch so there is zero personal data and zero risk of spreading real phishing links.
- A general government advisory (for example, "AICTE warns against paid internships") explains a *scam pattern* — it does **not** prove that an individual invented message is a real, verified fraud incident.
- Therefore, all risky synthetic examples are honestly labelled **`suspicious`** (meaning they contain warning signs that warrant independent verification).
- The label **`confirmed_fraud`** is **kept in the schema** and reserved strictly for future real entries that include a **specific, verifiable evidence record** (such as a direct PIB Fact Check article URL, an official university fake-notice PDF URL, or a documented police/cybercrime advisory tied to that exact message).

---

## 2. Field Definitions

Both `college_scam_dataset.csv` and `college_scam_dataset.json` contain the exact same 10 fields for every row:

| Field Name | Data Type (JSON) | Format (CSV) | Required | Plain-English Explanation |
| :--- | :--- | :--- | :---: | :--- |
| `sample_id` | string | string | Yes | Unique ID for each entry (e.g., `CSI-INT-001`, `CSI-JOB-001`, `CSI-SCH-001`, `CSI-EXM-001`, `CSI-FEE-001`). |
| `category` | string (enum) | string | Yes | One of: `fake_internship`, `fake_placement_job`, `fake_scholarship`, `fake_exam_notification`, `fake_college_fee`. |
| `message_text` | string | string | Yes | The message text to evaluate (written safely with placeholders — never real PII or active scam links). |
| `source_type` | string (enum) | string | Yes | Where the record came from. In this starter batch, all 75 rows are `synthetic`. Future real records may use `official_fact_check`, `official_advisory`, or `anonymized_user_report`. |
| `synthetic` | boolean | `true` / `false` | Yes | `true` if the message was invented safely for practice/testing; `false` only for genuine real-world documented items. |
| `label` | string (enum) | string | Yes | Ground-truth category: `legitimate`, `suspicious`, or `confirmed_fraud`. |
| `warning_signs` | array of strings | pipe-separated (`a\|b\|c`) | Yes | Machine-readable list of red-flag tags present in the message (empty `[]` / `""` for `legitimate` entries). |
| `evidence_url` | string (URL) | string | Yes | Official Indian portal URL providing the general verification context or rule used to design/evaluate the example. |
| `evidence_notes` | string | string | Yes | Plain-English explanation of the evidence status (explicitly distinguishes synthetic benign test examples, synthetic suspicious pattern examples, and future verified real-world items). |
| `expected_detection_reason` | string | string | Yes | What CyberShield AI should tell a student when analyzing this message (including why *legitimate* notices should **not** trigger false alarms). |

---

## 3. Allowed Values (Enums)

### `category`
- `fake_internship`
- `fake_placement_job`
- `fake_scholarship`
- `fake_exam_notification`
- `fake_college_fee`

### `source_type`
- `synthetic` *(used for all 75 initial entries)*
- `official_fact_check` *(reserved for future entries with direct fact-check post URLs)*
- `official_advisory` *(reserved for future entries with direct circular/advisory URLs)*
- `anonymized_user_report` *(reserved for future verified, redacted submissions)*

### `label` (Standardized Classification Terminology)

| Label Value | Plain-English Equivalent | Exact Meaning | Evidence Requirement |
| :--- | :--- | :--- | :--- |
| `legitimate` | Benign / genuine-style | Safe, non-fraudulent communication used to test and reduce **false positives**. **Important:** When `synthetic` is `true` (as in all 25 rows of this starter batch), these are **synthetic benign test examples** — they are **not** verified real college or government announcements. | For `synthetic: true`: general style reference. For `synthetic: false`: verified source record. |
| `suspicious` | Risky / needs verification | Contains one or more heuristic warning signs (red flags) resembling documented scam patterns. Indicates *risk*, **not** confirmed proof of fraud. | Pattern-level alignment with documented official advisories (e.g., general AICTE/RBI/NSP/UGC/NTA/ERNET/CERT-In guidance). |
| `confirmed_fraud` | Confirmed fraudulent | **Reserved strictly** for real-world messages proven fraudulent by **specific, reliable evidence tied directly to that exact message or incident** (never a general advisory alone, and never assigned to synthetic messages). | Direct article/circular/fact-check URL or official case record identifying that specific message/campaign. |

*(Every `synthetic: true` example in this dataset has `label` set to either `legitimate` or `suspicious` — never `confirmed_fraud`.)*

---

## 4. Common `warning_signs` Tags

| Tag | Plain-English Meaning |
| :--- | :--- |
| `upfront_fee` | Asks for registration, processing, training, kit, tax, or deposit fees |
| `urgency` | Pressures the student with tight deadlines or fear of losing a seat/hall ticket |
| `no_interview` | Promises instant selection without an interview or assessment |
| `unrealistic_reward` | Promises unusually high stipend, easy daily pay, or unrequested cash grant |
| `generic_email_domain` | Pretends to be official/corporate using a free personal email placeholder |
| `off_platform_chat` | Moves the conversation to personal WhatsApp/Telegram or random forms |
| `personal_upi_qr` | Asks for payment via personal UPI ID, phone number, or QR code |
| `upi_pin_trap` | Tricks student into entering a UPI PIN / approving collect request to "receive" money |
| `otp_credential_request` | Asks for OTP, password, PIN, or banking/portal login details |
| `sensitive_doc_request` | Requests Aadhaar/PAN/bank copies before proper verification |
| `lookalike_domain` | Uses an unofficial domain imitating a college or government portal |
| `subdomain_trick` | Puts a trusted domain name in front of an untrusted host (e.g., `scholarships.gov.in.claim.example`) |
| `shortened_url` | Hides the real destination using a link-shortener placeholder |
| `malicious_apk` | Asks to download an `.apk` installer file outside official app stores |
| `forced_forwarding` | Demands forwarding to multiple friends/groups to "unlock" a reward |
| `leaked_paper_claim` | Claims to sell leaked question papers, answer keys, or changed marks |
| `unverified_circular` | Claims sudden exam cancellation/postponement without official reference |
| `fake_account_change` | Claims the college's bank/payment account suddenly changed |
| `task_scam_pattern` | Simple online tasks (likes/ratings) with prepaid deposit trap |
| `impersonation` | Pretends to be Principal, HOD, Warden, HR, or a government body |
| `pii_harvesting` | Collects personal details through an unverified external form |

---

## 5. Privacy & Safe Placeholder Rules

To keep this dataset 100% safe and privacy-respecting:
- **No real personal data:** No real student names, roll numbers, phone numbers, email addresses, Aadhaar/PAN numbers, or UPI IDs.
- **No live malicious links:** Fake/suspicious demo URLs use RFC 2606-reserved `.example` domains (guaranteed never to resolve to real websites) or bracketed placeholders like `[SHORTENED_LINK]`, `[PERSONAL_UPI_ID]`, and `[PERSONAL_EMAIL]`.
- **Legitimate notice templates:** Use safe placeholders such as `[college-name].ac.in` / `https://erp.[college].ac.in` or genuine verified Indian government portals (`https://internship.aicte-india.org`, `https://scholarships.gov.in`, `https://www.nta.ac.in`, `https://www.ugc.gov.in`, `https://www.rbi.org.in`).

---

## 6. CSV vs. JSON Consistency Rule

- `college_scam_dataset.json` is an array of 75 objects.
- `college_scam_dataset.csv` has a header row plus 75 data rows in the **exact same order**.
- `warning_signs` is an array in JSON and a `|`-separated string in CSV.
- Every other field matches character-for-character (UTF-8 encoded).
