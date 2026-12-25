# CyberShield AI — Frontend

Frontend web interface for **CyberShield AI**, built with React, Vite, Tailwind CSS v4, React Router v7, and Lucide React.

> **Stage 4 Integration Notice:** Live backend API integration is active for **Health Check**, **Scam Message Analyzer**, **Screenshot Scam Detection**, **Emergency Assistance**, and **What If I Already Clicked?**. Dashboard KPIs, charts, alert queues, posture domains, and report catalogs remain **static demo and placeholder data only**.

## Prerequisites

- **Node.js** (v18+ or current LTS recommended)
- **npm** (included with Node.js)

## Getting Started

Navigate into the `frontend/` directory from the repository root:

```bash
cd frontend
```

### Install dependencies

```bash
npm install
```

*(On Windows PowerShell if script execution policy blocks `npm`, use `npm.cmd install`.)*

### Start the development server

```bash
npm run dev
```

Vite will start the local dev server (by default at `http://localhost:5173/`).

### Build for production

```bash
npm run build
```

Production assets are emitted to `frontend/dist/` (ignored by Git).

### Preview the production build

```bash
npm run preview
```

## Available Frontend Routes

| Route | Page | Description |
| :--- | :--- | :--- |
| `/` | Dashboard | Live backend health status strip + overview KPI demo cards, Threat Activity chart, sample category breakdown, and Recent Security Alerts. |
| `/threat-detection` | Threat Detection | Sample threat detection queue with search, severity/status filters, expandable checklists, and previewable `Loading` / `Empty` / `Error` UI states (demo data). |
| `/security-analysis` | Security Analysis | Live **Message Analyzer** & **Screenshot Scanner** connected to the backend, plus illustrative posture domains (demo data). |
| `/emergency` | Emergency Assistance | Live **Emergency Guidance** (`1930` & `https://cybercrime.gov.in/`) and **What If I Already Clicked?** recovery workflow. |
| `/reports` | Reports | Sample report cards with search/type/status filters, detail modal with report outline, and previewable UI states (demo data; export disabled). |
| `/settings` | Settings | Local browser-only preferences (`localStorage`) plus live backend connectivity diagnostics under **Data & Environment**. |
| `*` | Not Found | Fallback 404 page linking back to the Dashboard. |

## Tech Stack

- **React** `^19.3.1`
- **Vite** `^8.4.6`
- **Tailwind CSS** `^4.3.5` (`@tailwindcss/vite`)
- **React Router DOM** `^7.18.8`
- **Lucide React** `^1.96.0`

## Backend API Configuration

The centralized API service layer lives in `src/services/` (`apiConstants.js`, `apiClient.js`, `cybershieldApi.js`).

- Default base URL: `https://cybershield-ai-1w3o.onrender.com`
- Override via `VITE_API_BASE_URL` in a local `.env` file (see `.env.example`; for local backend dev use `http://127.0.0.1:8000`).

### Integrated Endpoints
- `GET /health`
- `POST /api/v1/analyze/message`
- `POST /api/v1/analyze/screenshot`
- `GET /api/v1/emergency/{category}`
- `POST /api/v1/incident/what-if-clicked`
