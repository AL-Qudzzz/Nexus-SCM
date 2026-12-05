# SCM Nexus — Toyota Integrated Supply Chain Management

**SCM Nexus** is an end-to-end, role-based Supply Chain Management (SCM) platform covering public data transparency (`TS202609`, `TS202606`, `SDB25`, `IR24`, `TOM16`, `OICA26`), Demand & Sales Planning, Supplier Collaboration & Procurement, Production & Material Planning (BOM + MRP), Inventory & Warehouse Control (atomic Goods Receipt, Goods Issue, and Transfers), Logistics & Fulfillment (Allocations, Dispatch, Ordered Tracking, Proof of Delivery), an isolated Supplier Portal, Central Approvals, Data Governance, and System Administration.

---

## Architecture Overview

- **Frontend (`/src`)**: React 19 + TypeScript + Tailwind CSS v4 + Recharts + Lucide icons + GSAP/Lenis motion (respects `prefers-reduced-motion`). History API SPA routing across public pages (`/`), authenticated workspace (`/app/*`), and isolated Supplier Portal (`/supplier/*`).
- **Backend (`/server`)**: Express modular monolith (`server.ts`, `/server/routes/api.ts`) with domain calculation rules (`/server/domain/rules.ts`), application services (`/server/services/*`), async job worker (`background_jobs`), scrypt password hashing, single-use reset tokens, server-side fail-closed RBAC, idempotency protection, and immutable audit logging.
- **Database (`/server/db`)**: Relational schema (`D1–D11`) running on Node 22 `node:sqlite` (`PRAGMA foreign_keys = ON`, WAL mode) persisted to `./data/scm_nexus.db` with transactional ACID updates (`withTransaction`). Container profile also provides PostgreSQL 16 + Redis services via `docker-compose.yml`.

---

## Running Locally

### Prerequisites
- Node.js `>= 22.14`

### 1. Install & Start Development Server
```bash
npm install
npm run dev
```
The full-stack Express + Vite server listens on `http://localhost:3000`. On first boot, the relational schema (`schema.ts`) and baseline dataset (`seed.ts`) are initialized automatically.

### 2. Run Automated Tests, Typecheck & Build
```bash
# Unit tests (domain calculations, MRP, WAPE/Bias, inventory, tracking/POD)
# + Full-stack API, RBAC, Supplier isolation, E2E Demand-to-Delivery, & Ledger reconciliation tests
npm test

# TypeScript static validation
npm run lint

# Production bundle
npm run build
npm start
```

### 3. Docker Compose
```bash
docker compose up --build
```
App listens on `http://localhost:3000` with persistent `/data` volume and `/api/v1/health` healthcheck. Optional external Postgres/Redis services can be started with `docker compose --profile external-db up`.

---

## Environment Variables

See `.env.example` for optional overrides:
- `PORT` (default `3000`)
- `DB_PATH` (default `./data/scm_nexus.db`)
- `UPLOAD_DIR` (default `./data/uploads`)
- `SEED_DEMO_PASSWORD` (optional override for seeded demo users; defaults to `ScmNexusDemo!2026` during initial DB seed)

---

## Seeded Role Accounts (Synthetic Demo Environment)

All seeded accounts authenticate against the database (`users` table) using per-user salted `scrypt` password hashes. Default seeded password (unless overridden via `SEED_DEMO_PASSWORD` before first seed): `ScmNexusDemo!2026`.

| Role | Email | Landing Route | Scope |
|---|---|---|---|
| System Administrator | `admin@scmnexus.demo` | `/app/overview` | Full workspace, data governance, users, workflow & audit |
| Sales & Demand Planner | `sales@scmnexus.demo` | `/app/overview` | Demand analytics, forecasts, dealer orders, demand plans + release |
| Procurement Officer | `procurement@scmnexus.demo` | `/app/overview` | Suppliers, assessments, CARs, purchase requests, purchase orders |
| Production & Material Planner | `production@scmnexus.demo` | `/app/overview` | Capacity, BOM, production plans, MRP explosions, production orders |
| Warehouse & Inventory Staff | `warehouse@scmnexus.demo` | `/app/overview` | Goods Receipts (GRN), Goods Issues, stock transfers, policies |
| Logistics Coordinator | `logistics@scmnexus.demo` | `/app/overview` | Allocations/reservations, shipments, dispatch, tracking, POD |
| Supplier Portal (Supplier A) | `supplier.a@scmnexus.demo` | `/supplier/dashboard` | Scoped strictly to `SUP-001` POs, ETA confirmations, CARs |
| Supplier Portal (Supplier B) | `supplier.b@scmnexus.demo` | `/supplier/dashboard` | Scoped strictly to `SUP-002` POs, ETA confirmations, CARs |
| Management & Compliance Auditor | `auditor@scmnexus.demo` | `/app/overview` | Strict read-only executive oversight, OICA reports & audit log |

---

## Data Provenance & Governance

Every record and visualization carries an explicit provenance class:
- `REAL_PUBLIC` (`PUBLIC DATA`): Official Toyota Motor Corporation statistics (`TS202609`, `TS202606`, `SDB25`, `IR24`).
- `CASE_REFERENCE` (`CASE REFERENCE`): Literature baseline parameters (`TOM16`).
- `INDUSTRY_CONTEXT` (`INDUSTRY BENCHMARK`): OICA world production statistics (`OICA26`), isolated in `industry_production_benchmarks` and excluded from Toyota operational KPIs.
- `SYNTHETIC` (`SIMULATED`): Operational transaction workflow tables (`dealer_orders`, `purchase_orders`, `production_orders`, `inventory_balances`, `shipments`, etc.) flagged with `is_synthetic = 1`.
