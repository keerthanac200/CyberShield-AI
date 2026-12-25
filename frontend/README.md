# CyberShield AI — Frontend

Frontend web interface for **CyberShield AI**, built with React, Vite, Tailwind CSS v4, React Router v7, and Lucide React.

> **Demo Data Notice:** The current Stage 3.2 frontend uses **static demo and placeholder data only** (including fictitious `.demo.local` hostnames and RFC 5737 documentation IP addresses). **Backend API integration is pending** — no live telemetry, authentication, or server endpoints are connected yet.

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
| `/` | Dashboard | Overview KPI demo cards, interactive Threat Activity SVG chart (`24H`/`7D`/`30D`), sample category breakdown, and searchable/filterable Recent Security Alerts. |
| `/threat-detection` | Threat Detection | Sample threat detection queue with search, severity/status filters, expandable checklists, and previewable `Loading` / `Empty` / `Error` UI states. |
| `/security-analysis` | Security Analysis | Interactive risk domain explorer, sample posture checks, threat category breakdown, conceptual workflow explanation, and previewable UI states. |
| `/reports` | Reports | Sample report cards with search/type/status filters, detail modal with report outline, and previewable UI states (export disabled until backend integration). |
| `/settings` | Settings | Organized settings sections with working local browser-only controls (`localStorage`, no backend sync). |
| `*` | Not Found | Fallback 404 page linking back to the Dashboard. |

## Tech Stack

- **React** `^19.3.1`
- **Vite** `^8.4.6`
- **Tailwind CSS** `^4.3.5` (`@tailwindcss/vite`)
- **React Router DOM** `^7.18.8`
- **Lucide React** `^1.96.0`

## Backend API Readiness

Environment-based API base URL configuration (e.g. `VITE_API_BASE_URL` via `.env.example` and a client module in `src/services/`) is **not configured yet** because backend integration has not started. The `src/services/` folder is already prepared for future integration.
