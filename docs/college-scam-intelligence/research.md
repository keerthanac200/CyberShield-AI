# College-Specific Scam Intelligence Research

**Project:** CyberShield AI  
**Branch:** `feature/college-scam-intelligence`  
**Scope:** Student-targeted cyber scams in India (5 assigned categories)  
**Last Verified:** 2026-12-29

> **Transparency Note — Verified Facts vs. Illustrative Examples:**  
> Throughout this document:
> - **Verified Official Information** is backed by genuine Indian government, regulator, or education portals listed in [official_sources_checklist.md](./official_sources_checklist.md).
> - **Illustrative Examples (Synthetic)** are **made-up demonstration phrases/scenarios** written to show common patterns safely without copying real victims' personal data. They are **not** real-world incident logs or proof that any specific real organization committed fraud.
> - Automated scam checks are **probabilistic**. Red flags mean "pause and verify independently," not a guarantee that a message is fraudulent or safe.

---

## Executive Summary

College students in India are heavily targeted by digital fraud because they actively search for internships, campus placements, scholarships, exam schedules, and online fee-payment links—often under tight deadlines and high stress. Scammers exploit WhatsApp groups, Telegram channels, SMS, email, and lookalike websites to imitate trusted institutions, demand upfront fees, steal personal data, or push UPI/APK traps.

Existing CyberShield AI backend branches (`origin/backend-keerthana`) already cover general scams (OTP, KYC, banking, prize/lottery, shortened links, and student chatbot Q&A for internships/scholarships), but they lack structured **college-specific detection intelligence** covering:

1. Fake internship offers
2. Fake placement and job offers
3. Fake scholarship announcements
4. Fake examination notifications
5. Fake college announcements and fraudulent fee-payment links

This research lays the foundation for CyberShield AI's dataset (Phase 3) and detection rules (Phase 4–5).

---

## Cross-Category Scam Tactics (Common to All 5 Types)

These tactics repeatedly show up across Indian official cybercrime advisories (I4C / Cyber Dost, CERT-In, DoT Chakshu, NPCI, PIB Fact Check):

1. **Artificial Urgency & Fear:** Tight deadlines ("within 2 hours", "seat cancelled today", "last chance to pay fine") designed to stop students from verifying with their college office.
2. **Upfront Fee Demands:** Asking for "registration fee", "processing charge", "security deposit", "GST", "laptop shipping fee", or "verification fee" before giving an opportunity or releasing money.
3. **Off-Platform Communication:** Moving students away from official `.ac.in` / `.edu.in` / `.gov.in` portals to personal Gmail accounts, WhatsApp chats, Telegram groups, or random Google Forms.
4. **Lookalike Links & Shortened URLs:** Using URL shorteners or domains mimicking official portals (especially non-`.gov.in` / non-`.ac.in` extensions).
5. **UPI Collect Requests & QR Traps:** Asking students to scan a QR code or enter a UPI PIN to *receive* a stipend, refund, or scholarship (official NPCI guidance confirms entering a UPI PIN **only sends money**).
6. **Malicious APK Files:** Sending Android `.apk` installer files disguised as scholarship apps, exam admit-card viewers, or student portals (flagged in MHA/I4C advisories).
7. **Credential & Identity Harvesting:** Collecting passwords, OTPs, ATM/UPI PINs, or unverified copies of Aadhaar/PAN/bank details.

*(Note: AI-generated, error-free messages and cloned voices are also highlighted in CERT-In warnings, meaning "good grammar" no longer proves a message is genuine.)*

---

## Category 1: Fake Internship Offers

### A. Verified Official Information
- **AICTE National Internship Portal (`https://internship.aicte-india.org`):** Operated under the Ministry of Education, Government of India, providing verified internships for AICTE, UGC, and IGNOU students. Official portal guidance explicitly states that registration and applications are **free of charge** for students.
- **Official Advisory Pattern:** Advisories regarding fake AICTE/government internship offers note that scammers misuse government logos, send unsolicited selection emails or WhatsApp/Telegram messages promising high stipends, redirect students to external Google Forms or personal UPI handles, and demand upfront payments (such as registration, training, laptop, or security deposit fees).

### B. Common Channels
- Email (often from free/personal email domains pretending to be HR or a ministry)
- WhatsApp forwards and college-adjacent Telegram groups
- Social media posts (Instagram/LinkedIn DMs)

### C. Key Red Flags / Detection Indicators
- Upfront fees labelled as *registration fee*, *training fee*, *certificate fee*, *kit/laptop deposit*, or *verification charge*
- High stipend promised with *no interview* or *instant selection*
- Unsolicited message claiming selection for an internship the student never applied to
- Recruiter uses a generic email (e.g., `@gmail.com`) instead of an official company/institution domain
- Payment requested via personal UPI ID, QR code, or off-portal link instead of a verified portal dashboard
- Requests for Aadhaar/PAN/bank credentials or OTPs before independent verification

### D. Illustrative Example (Synthetic — For Pattern Understanding Only)
> *"Congratulations! You are selected for a Govt-approved Remote AI Internship (₹25,000/month stipend, no interview). Pay ₹499 refundable registration fee via UPI before 6 PM today to confirm your seat."*

### E. Legitimate Lookalikes (To Reduce False Positives!)
Real internships *can* mention stipends, deadlines, offer letters, or application portals. Signs of a legitimate notice include:
- Hosted on an official portal (e.g., `internship.aicte-india.org`, verified company careers page, or college `.ac.in` noticeboard)
- Zero payment required to apply or join
- Verified interview/selection process matching an application the student actually submitted

### F. Student Verification Steps
1. Log in directly to `https://internship.aicte-india.org` or the company's official careers page (do **not** click the message link).
2. Confirm with your college Training & Placement / Internship coordinator.
3. Check that the sender's email domain matches the company's real website.

---

## Category 2: Fake Placement and Job Offers

### A. Verified Official Information
- **Reserve Bank of India (RBI) / *RBI Kehta Hai* (`https://www.rbi.org.in`):** Official RBI public warnings emphasize that fake recruitment scams use fabricated letterheads, lookalike websites/domains, public email accounts, false urgency ("other candidates are waiting"), and upfront fee demands (registration, processing, training, or security deposits). RBI states it **never** charges fees for recruitment through agents or unofficial links, and all genuine openings appear strictly on `https://www.rbi.org.in`.
- **I4C / Cyber Dost & Sanchar Saathi (Chakshu) Advisories:** Highlight fake part-time job and "task" scams targeting students over WhatsApp and Telegram—promising easy daily pay for liking videos, writing reviews, or rating hotels. Scammers often pay a small initial amount to build trust before trapping victims into paying large "pre-paid task deposits."

### B. Common Channels
- WhatsApp & Telegram "part-time" / "work-from-home" task groups
- Fake campus-placement or HR recruitment emails with PDF offer letters
- Unsolicited SMS/calls claiming MNC or PSU selection

### C. Key Red Flags / Detection Indicators
- "Easy daily income" for simple tasks (liking YouTube videos, rating hotels, clicking ads)
- Small "bonus" paid first followed by demands to *recharge*, *upgrade*, or send *pre-paid deposits*
- Fake offer letter requesting security deposit, laptop shipping fee, background-check fee, or bond deposit
- Claims of instant selection at a famous company or PSU/bank without an official interview/exam
- Pressure to reply immediately or risk losing the seat to another candidate
- Moving communication exclusively to Telegram/WhatsApp with unknown numbers

### D. Illustrative Example (Synthetic — For Pattern Understanding Only)
> *"Urgent HR Update: Shortlisted for Campus Associate Role (Work From Home, ₹3,000–₹5,000/day). Complete 3 simple rating tasks on Telegram or deposit ₹1,500 refundable onboarding charge to unlock your offer letter."*

### E. Legitimate Lookalikes (To Reduce False Positives!)
Real campus placement notices often sound urgent (e.g., *"Submit resume by 5 PM for tomorrow's drive"*) and mention salaries or CTC. Legitimate signals include:
- Sent via the official college placement cell email (`.ac.in` / `.edu.in`) or verified campus portal
- Clear interview/assessment rounds, real corporate email domain, and **zero** fee to get hired

### F. Student Verification Steps
1. Check directly with your college Training & Placement Cell.
2. Search the company's official careers site manually (do not trust phone numbers or links inside the offer letter).
3. Remember: real employers pay *you* — they never ask you to pay to unlock a job or task.

---

## Category 3: Fake Scholarship Announcements

### A. Verified Official Information
- **National Scholarship Portal — NSP (`https://scholarships.gov.in`):** Official centralized Government of India platform for central and state scholarships. Verified rules:
  - Always verify that the website ends strictly in **`.gov.in`** (specifically `https://scholarships.gov.in`).
  - **One-Time Registration (OTR)** on NSP is **free of cost**.
  - If applying via an authorized **Common Service Centre (CSC)**, the maximum fixed charge for the entire process (including OTR, biometrics, and form filling) is capped at **₹30** (inclusive of taxes).
  - Genuine scholarships are disbursed via **Direct Benefit Transfer (DBT)** into the student's Aadhaar-seeded bank account — no official asks for OTPs, ATM/UPI PINs, or processing charges to release funds.
- **I4C & Government Fact-Check Advisories:** Warn against viral WhatsApp/SMS messages announcing fake schemes (such as fabricated laptop or cash grant schemes), lookalike domains imitating NSP, upfront "GST/processing fee" demands, and QR-code/UPI PIN traps disguised as "claim your scholarship."

### B. Common Channels
- Viral WhatsApp and SMS forwards ("Forward to 5 groups to unlock scholarship")
- Fake lookalike websites (e.g., using `.com`, `.org`, `.xyz`, `.in` instead of `.gov.in`)
- Phone calls claiming to be from a "scholarship release officer"

### C. Key Red Flags / Detection Indicators
- Claims you *won* or were *selected* for a scholarship you never applied to
- Non-`.gov.in` link pretending to be a government scholarship portal
- Requests for "processing fee", "file release charge", "tax", or "GST" to receive grant money
- Asking you to **scan a QR code**, approve a **UPI collect request**, or enter **UPI PIN / OTP** to receive a credit
- Asking you to download an unofficial `.apk` app to check scholarship status
- Forced forwarding ("share with 10 friends/groups to activate link")

### D. Illustrative Example (Synthetic — For Pattern Understanding Only)
> *"National Student Merit Grant Approved! ₹18,000 is ready for transfer. Pay ₹199 file verification charge or scan this QR code and enter your UPI PIN to receive the amount directly."*

### E. Legitimate Lookalikes (To Reduce False Positives!)
Real scholarship notices mention amounts, deadlines, eligibility, Aadhaar seeding, and online applications. Legitimate signals include:
- Links strictly to `scholarships.gov.in`, verified state `.gov.in` portals, or official college `.ac.in` notices
- Zero private fees, no OTP/UPI PIN requests, and clear official circular dates

### F. Student Verification Steps
1. Open `https://scholarships.gov.in` directly in your browser.
2. Confirm with your college's scholarship nodal officer / admin office.
3. Cross-check viral government scheme claims against **PIB Fact Check** or official ministry notices.

---

## Category 4: Fake Examination Notifications

### A. Verified Official Information
- **University Grants Commission (`https://www.ugc.gov.in`):** Official source for public notices, regulatory updates, and the list of fake/unrecognized universities violating the UGC Act.
- **National Testing Agency (`https://www.nta.ac.in`):** Official portal for national exam announcements, schedules, admit cards, and public notices.
- **Verified Scam Trends (Official Advisories):** Both UGC and NTA warn against fabricated PDF circulars circulating on WhatsApp, Telegram, and X claiming exams are postponed or cancelled, as well as fraudulent claims selling "leaked question papers" or "guaranteed answer keys" for money via UPI/QR codes. Neither UGC nor NTA requests fees or payments through personal UPI handles, QR codes, or messaging apps.

### B. Common Channels
- Forged PDF notices shared on Telegram, WhatsApp, and X
- Telegram/WhatsApp groups selling "leaked papers", "grace marks", or "guaranteed pass"
- Fake SMS/email links claiming urgent hall-ticket/admit-card download or re-evaluation payment

### C. Key Red Flags / Detection Indicators
- Offers to sell *leaked question papers*, *answer keys*, *internal marks*, or *guaranteed pass*
- Viral PDF notice claiming sudden exam cancellation/postponement with no matching post on the official portal
- Unofficial links for *admit card*, *hall ticket*, *result*, or *re-evaluation fee* (not on `.ac.in`, `.edu.in`, `.gov.in`, or `nta.ac.in`)
- Demands for urgent exam/re-checking/backlog-clearance fees via personal UPI ID or QR code
- APK file attachment pretending to be an "Exam Results Viewer" or "Admit Card App"
- Spelling/formatting inconsistencies, missing official circular/reference numbers, or blurry copied logos

### D. Illustrative Example (Synthetic — For Pattern Understanding Only)
> *"BREAKING NOTICE: Tomorrow's semester exam postponed! Download the updated hall ticket APK or pay ₹350 re-validation fee immediately via UPI to avoid exam hall debarment."*

### E. Legitimate Lookalikes (To Reduce False Positives!)
Real exam notices genuinely use urgent wording (*"Last date to pay exam fee without late fine"*, *"Download hall ticket before exam day"*). Legitimate signals include:
- Published on the official university/NTA portal (`.ac.in` / `.edu.in` / `.gov.in`)
- Contains verifiable circular number, authorized signatory, and uses the official student portal payment gateway (never personal UPI)

### F. Student Verification Steps
1. Check the "Latest News" / "Public Notices" section on `https://www.ugc.gov.in`, `https://www.nta.ac.in`, or your university's official `.ac.in` website.
2. Confirm with your department HOD, class coordinator, or exam cell before acting or forwarding a notice to classmates.
3. Never pay for "leaked papers" or "changed marks" — those are always scams (and also serious academic/legal violations).

---

## Category 5: Fake College Announcements and Fraudulent Fee-Payment Links

### A. Verified Official Information
- **ERNET India (`https://ernet.in` / `https://registry.ernet.in`):** Autonomous scientific society under MeitY, Government of India, and the **exclusive official registrar** for Indian academic domain extensions:
  - `.ac.in` — Academic institutions, colleges, and universities
  - `.edu.in` — Specialized higher education institutions and colleges
  - `.res.in` — Research institutions
  - `.school.in` / `.alumni.in` — Schools and alumni networks  
  Only recognized institutions that submit signed authorization letters and proof of affiliation/recognition are granted these domains.
- **NPCI / UPI Safety Rules & DoT Chakshu Guidance:** Payments made through unofficial UPI collect requests, personal QR codes, or unknown external links are high-risk. Entering a UPI PIN **always debits** money from your account. Suspected fraud calls/SMS/WhatsApp messages can be reported via **Chakshu** on `https://www.sancharsaathi.gov.in`.
- **Fake Universities Warning (UGC):** UGC regularly publishes an official list of unrecognized/self-styled institutions on `https://www.ugc.gov.in`.

### B. Common Channels
- Spoofed WhatsApp messages or emails imitating the Principal, Accounts Office, Hostel Warden, or Class Representative
- Lookalike fee-payment websites (e.g., `college-feepay.xyz`, `university-portal.top`)
- Fake QR-code posters or forwarded PDF circulars with modified bank/UPI details

### C. Key Red Flags / Detection Indicators
- Sudden claim of *unpaid tuition/hostel/library/exam dues* with threat of *hall-ticket hold*, *fine*, or *suspension within hours*
- Notice says the "college bank account has changed" and provides a *personal* UPI ID, phone number, or QR code instead of the official ERP/student portal
- Web address does **not** end in the college's genuine `.ac.in` / `.edu.in` domain (or uses a subdomain trick like `mycollege.ac.in.feepay-now.xyz`)
- Shortened links (`bit.ly`, `tinyurl.com`, etc.) hiding the real destination of a payment page
- Unsolicited requests for student portal login passwords or OTPs ("verify student account or it will be deleted")
- Urgent "fake emergency" impersonation pretending to be faculty/warden asking a student to send money immediately

### D. Illustrative Example (Synthetic — For Pattern Understanding Only)
> *"Accounts Dept Urgent: Your semester hostel fee of ₹8,500 is marked pending due to a portal upgrade. Clear it in 2 hours at https://college-fee-pay.example.xyz or scan the attached personal QR code to prevent de-registration."*

*(Note: `.example.xyz` is a harmless placeholder domain used purely for illustration.)*

### E. Legitimate Lookalikes (To Reduce False Positives!)
Real college accounts notices regularly remind students about tuition/hostel/library fee deadlines and fines. Legitimate signals include:
- Published inside the college's official ERP/student portal on its verified `.ac.in` / `.edu.in` domain
- Official college bank account / authorized payment gateway (never an individual's personal UPI ID)
- Verified with the Accounts Office or official faculty group (not an unknown newly-joined number)

### F. Student Verification Steps
1. Check the exact end of the URL before the first `/` (must match your college's real `.ac.in` or `.edu.in` domain).
2. Log in directly to your college's official ERP/payment portal from a bookmark — never through a link inside an urgent message.
3. Call or visit the college Accounts Office / Hostel Office in person if any message mentions "new bank details" or urgent penalties.

---

## Mapping to CyberShield AI Detection Design (For Next Phases)

| Category ID | Display Name | Highest-Signal Patterns to Include Later |
| :--- | :--- | :--- |
| `fake_internship` | Fake Internship Offer | Stipend + no interview, registration/training/laptop fee, personal UPI, generic email domain |
| `fake_placement_job` | Fake Placement / Job Offer | Daily task pay (Telegram/WhatsApp), prepaid deposit, fake offer letter fee, unrealistic salary |
| `fake_scholarship` | Fake Scholarship Announcement | Unsolicited grant/laptop win, non-`.gov.in` link, processing fee/GST, UPI PIN/QR to "receive" |
| `fake_exam_notification` | Fake Examination Notification | Leaked paper/answer key, fake postponement notice, admit-card APK, unofficial re-eval link |
| `fake_college_fee` | Fake College Announcement / Fee Link | Sudden dues/suspension threat, personal QR/UPI, "account changed", non-`.ac.in`/`.edu.in` fee link |

---

## Limitations & Ethical Notes
1. **No guarantee of safety/fraud:** Presence of a keyword (like "scholarship" or "exam fee") does **not** make a message a scam. Context and URL domain matter.
2. **Dataset privacy:** Never collect or commit real students' names, phone numbers, screenshots with personal data, bank details, or active phishing URLs (use safe placeholders like `.example` / `[LINK]` / `[UPI_ID]`).
3. **Evolving scams:** Scammers regularly change wording and move to regional languages or AI-generated text, so this research should be reviewed and updated periodically.
4. **Verified vs. Synthetic:** Only advisories grounded in official sources are cited as verified facts; example messages in this document are explicitly synthetic illustrations.
