# College-Specific Scam Intelligence — Backend Integration Checklist

**Prepared by:** Aishwarya  
**For:** Keerthana C (Backend) & Bhuvana (Frontend, if schema fields are added)  
**Current Branch:** `feature/college-scam-intelligence`  
**Status:** Phase 5A — Pre-Integration Checklist (Do NOT execute until Keerthana approves [backend_handoff.md](./backend_handoff.md))

---

## 1. Pre-Integration Approval Gate

- [ ] Keerthana reviewed [backend_handoff.md](./backend_handoff.md) and [detection_rules_design.md](./detection_rules_design.md).
- [ ] All 6 decision groups in Section 7 of `backend_handoff.md` are resolved and recorded.
- [ ] Team agreed on the target base branch (`origin/backend-keerthana` vs. unified `main`).
- [ ] Verified no uncommitted changes remain on any developer's working branch.

---

## 2. Proposed File-by-File Change Map (Phase 5B — Not Started)

### A. New Files to Add
| File Path | Purpose | Notes |
| :--- | :--- | :--- |
| `backend/app/data/college_scam_patterns.json` | Stores the 5 category context keyword lists, warning-sign regex patterns/weights, negation-guard phrases, and official Indian verification URLs | Keeps data separate from Python code for easy review and updates |
| `backend/app/services/college_scam_service.py` | Pure service module exposing `evaluate_college_scam_signals(text)` | Returns category, matched tags, score contribution, negation-filtered observations, and student advice |
| `backend/tests/test_college_scam.py` | Unit + dataset evaluation tests loading `docs/college-scam-intelligence/college_scam_dataset.json` | Verifies recall, false-positive rate, no double-counting, and `0` regex `confirmed_fraud` outputs |

### B. Existing Backend Files That May Need Minimal Edits
| File Path (`origin/backend-keerthana`) | Proposed Purpose of Change | Approval Needed |
| :--- | :--- | :--- |
| `backend/app/services/rule_engine.py` | Call `evaluate_college_scam_signals(normalized_text)` alongside `_RULES` and `MULTILINGUAL_RULES`; deduplicate **all** shared categories; enforce single `+15` combo cap | **Yes** — touches core detector & weights |
| `backend/app/services/url_service.py` | Add `edu.in` to `_MULTI_PART_PUBLIC_SUFFIXES`; add regulator/education domains (`aicte-india.org`, `scholarships.gov.in`, `rbi.org.in`, `nta.ac.in`, `ugc.gov.in`); add fee/exam phishing keywords (`examfee`, `hallticket`, `admitcard`, `recheck`, `feepay`, `scholarship`); preserve `_parse_url_features()` + `_host_matches_suffix()` | **Yes** — affects URL scanner & Android browser |
| `backend/app/models/schemas.py` | *Optional:* add `college_scam_category`, `classification_label`, and `evidence_reference` (all `default=None`) to `ScamAnalysisResult` / `MessageAnalysisResponse` | **Yes** — API contract change |
| `backend/app/services/report_service.py` | *Optional (only if persisting new fields):* add nullable columns to `analysis_reports` migration SQL and repository queries | **Yes** — Neon PostgreSQL schema change |
| `backend/API_CONTRACT.md` | Document any approved optional fields and updated behavior | **Yes** — keep API docs accurate |
| `backend/app/services/gemini_service.py` | *Optional / later:* mention the 5 college scam categories in Gemini's prompt if desired | Optional |
| `backend/app/services/chatbot_service.py` | *Optional / later:* align student Q&A with exam/fee-link advice | Optional |

### C. Files That Should **NOT** Need Changes in v1
- `backend/app/api/routes/message.py`, `screenshot.py`, `url.py`, `chat.py`, `emergency.py`, `incident.py`, `reports.py` *(existing routes automatically benefit via `rule_engine.py` and `url_service.py`)*
- `backend/app/services/ocr_service.py`
- `android/` *(automatically benefits when `/api/v1/analyze/url` improves)*
- `frontend/` *(stays 100% backwards-compatible if new fields remain optional with `default=None`; coordinate separately with Bhuvana if displaying college-category badges)*

---

## 3. Required Backend Tests (Phase 5B Verification)

### A. New College-Scam Tests (`backend/tests/test_college_scam.py`)
- [ ] **Dataset loading check:** Confirms all `75` entries (`15` per category) load cleanly from `college_scam_dataset.json`.
- [ ] **Recall check (`suspicious` = `50` entries):** Target ≥ `90%` flagged at `medium`, `high`, or `critical` (`risk_score >= 25`).
- [ ] **False-positive check (`legitimate` synthetic benign test examples = `25` entries):** Target ≤ `5%` flagged above `low` (ideally `0 / 25`).
- [ ] **Zero regex `confirmed_fraud` check:** Every pure rule-based result keeps `confirmed_threats == []`.
- [ ] **Negation & CSC ₹30 guard tests:** Specifically verify `CSI-INT-011`, `CSI-JOB-011`, `CSI-SCH-012`, `CSI-SCH-013`, `CSI-SCH-015`, `CSI-EXM-013`, `CSI-FEE-011`, `CSI-FEE-013`, `CSI-FEE-014`.
- [ ] **No double-counting tests:**
  - `subdomain_trick` + `lookalike_domain` on the same URL only scores `subdomain_trick`.
  - Combo bonuses cap at a single `+15` per message.
  - Shared existing categories (`CAT_OTP`, `CAT_BANKING`, `CAT_ADVANCE_PAYMENT`, `CAT_URGENCY`, etc.) never double-score.
- [ ] **Safe hostname parsing tests:**
  - Userinfo trick (`https://scholarships.gov.in@evil.example/`)
  - Query-before-slash (`https://scholarships.gov.in?next=evil.example`)
  - Subdomain trick (`https://scholarships.gov.in.verify-dbt.example/login`)
  - Trailing dot / uppercase / port (`https://SCHOLARSHIPS.GOV.IN.:443/`)
  - `edu.in` domain parsing (`https://erp.mycollege.edu.in` → registered domain `mycollege.edu.in`, NOT `edu.in`, and NOT treated as automatically trustworthy)
- [ ] **Damper invariant test:** Official-domain weak-signal damper never reduces a Tier 1 signal score below `25`.
- [ ] **Schema validation test:** Every returned dict validates cleanly against `ScamAnalysisResult` and `MessageAnalysisResponse` (including `explanation` and verbatim `UNCERTAINTY_DISCLAIMER`).

### B. Existing Backend Regression Suite (Must All Pass!)
Run from `backend/`:
```powershell
python -m unittest discover -s tests -v
```
- [ ] `test_ai_service.py`
- [ ] `test_api_v1.py`
- [ ] `test_chatbot.py`
- [ ] `test_emergency_incident.py`
- [ ] `test_main.py`
- [ ] `test_multilingual.py`
- [ ] `test_ocr_service.py`
- [ ] `test_reports.py`
- [ ] `test_url_service.py`

*(Also verify `GET /health`, `POST /api/v1/analyze/message`, `POST /api/v1/analyze/screenshot`, and `POST /api/v1/analyze/url` locally via FastAPI Swagger UI or `TestClient`.)*

---

## 4. Branch & Merge Coordination Requirements

Currently in this repository:
- `main` holds only root `README.md` and `.gitkeep` placeholders.
- `origin/backend-keerthana` holds the active FastAPI backend + `android/`.
- `origin/frontend-bhuvana` holds the active React/Vite frontend.
- `feature/college-scam-intelligence` holds **only** `docs/college-scam-intelligence/` (branched from `main`).

### Recommended Coordination Steps
1. **Merge docs first (zero risk):** Open a Pull Request for `docs/college-scam-intelligence/` from `feature/college-scam-intelligence` → agreed base branch (since it touches zero code files).
2. **Never force-push or rewrite shared branches** (`main`, `backend-keerthana`, `frontend-bhuvana`).
3. **Create a fresh integration branch** (or rebase cleanly after team agreement) from `origin/backend-keerthana` before writing Phase 5B backend code.
4. **Coordinate `schemas.py` / `report_service.py` changes** with Keerthana (Render/Neon deploy) and Bhuvana (Vercel frontend) before merging.
5. **Require PR review + passing `unittest` suite** before merging into `backend-keerthana` or `main`.

---

## 5. Rollback & Regression-Testing Checklist

### Safe Rollback Plan (If Integration Causes Issues in Staging/Production)
- [ ] **Git rollback:** Keep Phase 5B changes in a single, focused Pull Request (or clean small commits) so reverting is one command:
  ```powershell
  git revert -m 1 <merge-commit-sha>
  ```
- [ ] **Feature flag option (Recommended for Keerthana to consider):** Gate `college_scam_service` behind an env var such as `ENABLE_COLLEGE_SCAM_RULES=true|false` (or a clean early return) so rules can be disabled immediately on Render without redeploying code.
- [ ] **Database safety:** If new columns are added to `analysis_reports`, make them **nullable with defaults** so rolling back the Python app never breaks existing `INSERT`/`SELECT` queries.
- [ ] **Dataset & docs preserved:** Rolling back backend code must **not** delete `docs/college-scam-intelligence/`.

### Post-Rollback / Post-Deploy Regression Checks
- [ ] `GET /health` returns `200 OK` with `status: "ok"`.
- [ ] Non-college scams (UPI cashback, bank KYC, fake courier, OTP theft) still score identically to baseline.
- [ ] Existing multilingual test cases (`test_multilingual.py`) still pass without English college rules interfering.
- [ ] Screenshot OCR flow (`POST /api/v1/analyze/screenshot`) still returns `risk_level: null` for unreadable images.
- [ ] URL scanning (`POST /api/v1/analyze/url`) still recognizes existing bank domains (`sbi.bank.in`, `hdfc.bank.in`, `icici.bank.in`) and blocks dangerous schemes (`javascript:`, `data:`, `file:`).
- [ ] Report saving/listing/deleting (`reports.py`) still redacts sensitive info and respects `X-Client-Id` scoping.
