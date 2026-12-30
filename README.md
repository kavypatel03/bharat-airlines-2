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

## How to run

### Prerequisites
- Node.js 22+ (tested on Node 24) and npm
- MongoDB — either **local MongoDB** (`mongodb://127.0.0.1:27017/bharat_airlines_2`) or a **MongoDB Atlas free tier (M0)** connection string (`mongodb+srv://...`)

### 1. Configure environment variables
Copy each `.env.example` to `.env` (never commit `.env`):
- `backend/.env`:
  - `PORT=4000`
  - `NODE_ENV=development`
  - `MONGODB_URI=mongodb://127.0.0.1:27017/bharat_airlines_2` (or your Atlas M0 URI)
  - `JWT_SECRET=<random 32+ character string>`
  - `CORS_ORIGINS=http://localhost:5173,http://localhost:5174`
  - `MD_INITIAL_EMAIL=md@bharatairlines.in`
  - `MD_INITIAL_PASSWORD=<strong unique password, 16+ characters for production>`
  - `PAYMENT_MODE=sandbox`
- `dashboard/.env`:
  - `VITE_API_URL=http://localhost:4000/api/v1`
- `customer-web/.env`:
  - `VITE_API_URL=http://localhost:4000/api/v1`

### 2. Install dependencies
Run inside each app folder:
```bash
cd backend && npm ci
cd ../dashboard && npm ci
cd ../customer-web && npm ci
```

### 3. Seed & start order (ports)
Seeding runs automatically and idempotently when the backend boots (Chart of Accounts, Data Source Register, Free-Tier Cost Register, Simulation Clock, MD account, AOC checklist, stations, traffic right placeholder, approved vendor/inventory, aircraft tail, sample schedules `BH402`/`BH403`/`BH510`, competitor benchmarks, and AI governance registry).

Start in this order (three separate terminals):
1. **Backend API (`:4000`):** `cd backend && npm run dev` — verify at `http://localhost:4000/api/v1/health`
2. **MD Command Center (`:5173`):** `cd dashboard && npm run dev` — open `http://localhost:5173`
3. **Customer Website (`:5174`):** `cd customer-web && npm run dev` — open `http://localhost:5174`

### 4. Checks & tests
- Backend typecheck, build & tests (uses isolated `*_test` database):
  `cd backend && npm run typecheck && npm run build && npm test`
- Dashboard typecheck & build:
  `cd dashboard && npx tsc --noEmit && npm run build`
- Customer web typecheck, build & forbidden-word copy gate:
  `cd customer-web && npx tsc --noEmit && npm run build && npm run check:copy`

## Vercel API Configuration

The `dashboard` and `customer-web` projects must each define `VITE_API_URL` in Vercel as the deployed backend URL ending in `/api/v1` (for example, `https://<backend-domain>/api/v1`). This value is embedded during the frontend build, so redeploy both projects after changing it.

The backend project must define `CORS_ORIGINS` as a comma-separated list of the exact deployed frontend origins, without paths (for example, `https://bharat-airlines-2-s32p-two.vercel.app,https://<customer-web-domain>`). Redeploy the backend after changing this setting. Do not set a production frontend's `VITE_API_URL` to `localhost`.

## Fix Plan Progress (Steps 0–9)

| Step | Scope | Status | Notes |
| --- | --- | --- | --- |
| 0 | Clean repo, `.gitignore`, README, green baseline | **Done** | Commit `db82d016` |
| 1A | Workflow engine (`LEASE_AIRCRAFT`, `PURCHASE_AIRCRAFT`, `PUBLISH_ROUTE`, idempotent 7-step cascade) | **Done** | Commit `f3aa0f6f` |
| 1B | `ApprovalPolicy`, routine-action filtering, dashboard live checklist & Workflows tab | **Done** | Commit `03d3fa46` |
| 2 | `runTick(now)` with DB lock, 7 agent modules, `worker.ts`, `.github/workflows/tick.yml`, Agents tab | **Done** | Commit `883dd9a3` |
| 3 | Full 9-state flight lifecycle, great-circle tracking, delay chain, local Wikimedia aircraft photos, Fleet Board & Live Map | **Done** | Commit `8c10df16` (`A321` reuses `a320neo.jpg` family photo) |
| 4 | Independent Bank Agent scoring, exact-to-rupee EMI engine, 3-month/low-cash tests, Loans/Leases/History CSV pages | **Done** | Commit `6fafb809` |
| 5 | DB-grounded AI Assistant (`chat`, `confirm`, `briefing`, `meeting`), emergency stop impact guard, prompt-injection safety | **Done** | Commit `4d189a4a` (plans stored in-memory for single-node; move to MongoDB for multi-instance serverless) |
| 6 | All 12 OCC operational desks, early weather warning before delay, safety-gated dispatch release | **Done** | Commit `a7d95499` (weather warnings in-memory) |
| 7 | Customer core backend (Hotel contracts, shared bus dynamic pricing, loyalty miles ledger, promo codes, AES-256-GCM passport, OTP) | **Partly** | Commit `beb6bcc8`; frontend `catalog.ts` hotel/taxi UI wiring, email provider (Brevo/Resend), Razorpay webhook & `react-router` split pending |
| 8 | Shared `theme.json` (Midnight Green / Pearl & Charcoal / Teal), updated SVG mark, skippable splash loader | **Partly** | Commit `ab0c54c0`; GSAP/Lenis scroll film, Draco/KTX2 compression, instanced seat GLB & Lighthouse audit pending |
| 9 | Full end-to-end backend story test (`fullStory.e2e.test.ts`), security checklist, free hosting plan | **Done** | Playwright browser E2E not added yet |

## Security Checklist
- `helmet` security headers enabled
- Strict `CORS_ORIGINS` allowlist in production
- Zod request validation on mutating endpoints
- Rate limiting on login and `/assistant/chat`
- `bcryptjs` password hashing & short-lived JWTs with `logout-all` session revocation
- AES-256-GCM passport encryption (`PASSPORT_ENCRYPTION_KEY`)
- SHA-256 hashed 6-digit OTPs with 10-minute expiry and 5-attempt cap
- Immutable double-entry journal entries & audit event logging
- `TICK_SECRET` header required on `POST /api/v1/internal/tick`
- Zero `node_modules/`, `dist/`, or `.env` files committed

## Free Hosting Plan
- **Frontends (`dashboard`, `customer-web`):** Vercel Hobby (free)
- **Backend API:** Vercel serverless or any free Node host (`npm run build && npm start`)
- **Database:** MongoDB Atlas M0 free tier
- **Simulation Tick:**
  - Local / always-on: `cd backend && npm run worker`
  - Serverless: GitHub Actions `.github/workflows/tick.yml` every 5 minutes (requires `API_URL` and `TICK_SECRET` repository secrets)
