# Bharat Airlines 2.0

Fresh, research-grade dual-app airline simulator and commercial web platform built from **Prompts 1–5** (including Prompt 2 Final Merged Version, Prompt 3 realism modules 3.1–3.15, Prompt 4 architecture rules, and Prompt 5 Bharat Signature).

## Structure
- `packages/shared/` — Single source of truth: `#47143D` / `#C9A24B` / `#F8F3E8` theme, `भारत AIRLINES` SVG logo, enums, and REST API contract v2.
- `backend/` — Node.js 24 + Express 5 + TypeScript + Mongoose 9 + MongoDB + Zod + Vitest.
- `dashboard/` — Bharat Airlines Command Center (MD & staff admin app — React 19 + Vite 8 + Tailwind v4).
- `customer-web/` — Commercial customer website (React 19 + Vite 8 + Three.js, zero `demo`/`sample`/`test`/`mock`/`showcase` copy). Reusable 3D `.glb` models and cabin photos are already staged in `customer-web/public/`.
- `ml-service/` — Python 3.12 FastAPI ML microservice.

## Phase 1 Foundation Status
- 9-role least-privilege RBAC (`MD`, `FINANCE`, `SAFETY`, `ENGINEER`, `PILOT`, `STATION_MANAGER`, `SUPPLIER`, `CORPORATE`, `CUSTOMER`) with session revocation (`logout-all`) and login rate limiting.
- Standardized 5-value data labeling (`REAL`, `SIMULATED`, `ESTIMATED`, `MANUAL`, `UNVERIFIED`) + **Data Source Register**.
- Balanced **Double-Entry Accounting Ledger** (immutable entries, linked reversals, deferred vs flown ticket revenue separation, trial balance).
- **Idempotency-Key** middleware to prevent duplicate mutating requests.
- Separate **Simulation Clock** vs real-world wall clock.
- Immutable **Audit Event** log with linked corrections.
- **Free-Tier & Production Cost Dashboard** with limit warnings.

## Vercel API Configuration

The `dashboard` and `customer-web` projects must each define `VITE_API_URL` in Vercel as the deployed backend URL ending in `/api/v1` (for example, `https://<backend-domain>/api/v1`). This value is embedded during the frontend build, so redeploy both projects after changing it.

The backend project must define `CORS_ORIGINS` as a comma-separated list of the exact deployed frontend origins, without paths (for example, `https://bharat-airlines-2-s32p-two.vercel.app,https://<customer-web-domain>`). Redeploy the backend after changing this setting. Do not set a production frontend's `VITE_API_URL` to `localhost`.
