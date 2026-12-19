# SCM NEXUS — SYSTEM ARCHITECTURE

## 1. Purpose and baseline

This document explains the application structure, technology stack, runtime components, domain boundaries, data flow, security, deployment and engineering decisions for SCM Nexus.

| Metadata | Value |
|---|---|
| Product | SCM Nexus — Toyota Integrated Supply Chain Management |
| Architecture | Modular Monolith + Asynchronous Worker |
| Baseline | PRD v1.0, 1 December 2026 |
| Frontend | Next.js + TypeScript |
| Backend | FastAPI + Python |
| Database | PostgreSQL |
| Queue/cache | Redis |
| Worker | Celery |
| Deployment | Docker Compose |

> SCM Nexus is a conceptual/academic prototype based on public Toyota sources, historical case references, synthetic operational transactions and industry benchmarks. It is not Toyota's internal system. No direct Toyota ERP/MES/TMS/DMS, live supplier feed or live GPS integration is included.

## 2. Architecture goals

1. One integrated application for five connected SCM domains.
2. Clear domain boundaries without premature microservices.
3. PostgreSQL as the system of record.
4. Asynchronous imports, forecast and MRP.
5. Backend-enforced RBAC and record scope.
6. Source provenance, workflow history and auditability.
7. Atomic/idempotent inventory, procurement, production and fulfillment mutations.
8. Distinct public actual, historical reference, synthetic and industry benchmark data.

## 3. Architecture decisions

| Layer | Decision | Purpose |
|---|---|---|
| Application topology | Modular monolith | One backend deployment with isolated domain packages |
| Frontend | Next.js App Router + TypeScript | Public pages, protected workspace and supplier portal |
| API | FastAPI REST under `/api/v1` | Typed contracts and Python domain/data tooling |
| ORM/schema | SQLAlchemy + Alembic | Persistence and versioned schema migrations |
| Validation | Pydantic | Request/response and domain-boundary validation |
| Database | PostgreSQL | Relational system of record |
| Jobs | Celery + Redis | Import, forecast, MRP and large exports |
| UI | Tailwind CSS + reusable accessible component primitives | Consistent responsive design |
| Component animation | Motion | Small interaction transitions |
| Landing animation | GSAP + ScrollTrigger, selectively | Homepage storytelling only |
| Smooth scroll | Lenis on public landing pages only | Do not replace native dashboard/table scroll |
| Charts | Recharts baseline | One consistent chart library |
| Deployment | Docker Compose | Reproducible MVP deployment |
| Reverse proxy | Nginx or Caddy; choose one | TLS termination and routing |
| Testing | Pytest, frontend tests and Playwright E2E | Unit/API/integration/browser coverage |

Do not add microservices, Kubernetes, Kafka, GraphQL, a second ORM or a second chart library without an approved architecture decision.

## 4. System context

```mermaid
flowchart TB
 Guest[Public Visitor] --> Browser[Browser]
 Internal[Internal Users] --> Browser
 Supplier[Supplier Portal User] --> Browser
 Admin[System Administrator] --> Browser
 Auditor[Management / Auditor] --> Browser
 Browser --> FE[Next.js Web Application]
 FE -->|HTTPS REST JSON| API[FastAPI Modular Backend]
 API --> DB[(PostgreSQL)]
 API --> Redis[(Redis)]
 Redis --> Worker[Celery Worker]
 Worker --> DB
 API --> Files[(Private File Storage)]
 Worker --> Files
 API --> Logs[Logs and Metrics]
 Worker --> Logs
```

### Runtime responsibilities

| Component | Responsibility | Must not do |
|---|---|---|
| Browser | Render UI and collect user input | Be the only authorization layer |
| Next.js | Routing, forms, UI state, API client, charts/tables | Connect directly to PostgreSQL or calculate authoritative stock |
| FastAPI | Auth, RBAC, domain rules, workflow, transactions | Run heavy ETL/MRP synchronously in a web request |
| PostgreSQL | Persist authoritative business state | Be mutated by frontend |
| Redis | Broker/cache | Become the business system of record |
| Celery worker | Long-running imports/forecast/MRP/exports | Bypass domain rules, audit or lineage |
| File storage | Source files, evidence and optional POD attachments | Be publicly readable by default |
| Reverse proxy | TLS and routing | Contain business rules |

## 5. High-level component architecture

```mermaid
flowchart LR
 subgraph Client[Client Layer]
  Public[Public Website]
  Workspace[Internal Workspace]
  Portal[Supplier Portal]
  SharedUI[Shared UI Components]
 end
 subgraph App[Application Domains]
  Auth[Auth and RBAC]
  Demand[Demand]
  Procurement[Procurement]
  Production[Production and MRP]
  Inventory[Inventory]
  Logistics[Logistics]
  Data[Data and Provenance]
  Reports[Analytics and Reports]
  Workflow[Approvals, Events and Notifications]
  Admin[Administration]
 end
 subgraph Infra[Infrastructure]
  Repos[Repositories / SQLAlchemy]
  Jobs[Job Dispatcher]
  Storage[Storage Adapter]
 end
 PG[(PostgreSQL)]
 R[(Redis)]
 FS[(Private File Volume)]
 Public --> SharedUI
 Workspace --> SharedUI
 Portal --> SharedUI
 SharedUI --> Auth
 SharedUI --> Demand
 SharedUI --> Procurement
 SharedUI --> Production
 SharedUI --> Inventory
 SharedUI --> Logistics
 SharedUI --> Data
 SharedUI --> Reports
 SharedUI --> Workflow
 SharedUI --> Admin
 Auth --> Repos
 Demand --> Repos
 Procurement --> Repos
 Production --> Repos
 Inventory --> Repos
 Logistics --> Repos
 Data --> Repos
 Reports --> Repos
 Workflow --> Repos
 Admin --> Repos
 Repos --> PG
 Data --> Jobs
 Demand --> Jobs
 Production --> Jobs
 Jobs --> R
 Storage --> FS
```

## 6. Frontend architecture

### 6.1 Technology responsibilities

| Technology | Responsibility |
|---|---|
| Next.js App Router | Route hierarchy, layouts, public rendering and protected routes |
| TypeScript | Typed props, API contracts, state and domain-safe UI |
| Tailwind CSS | Responsive layout, design tokens and utility styling |
| Reusable UI primitives | Buttons, forms, dialogs, menus, tables, tabs and accessible controls |
| Motion | Small state transitions |
| GSAP + ScrollTrigger | Limited landing-page storytelling |
| Lenis | Public landing page only |
| Recharts | KPI and trend visualizations |
| React Hook Form + Zod (recommended) | Form state and client schema validation; backend remains authoritative |
| TanStack Query (recommended) | Server state, cache, mutation lifecycle and invalidation |

If the repository already has equivalent libraries, inspect and reuse them rather than adding duplicates.

### 6.2 Suggested frontend directory

```text
frontend/
├── public/{images,icons}/
├── src/
│   ├── app/
│   │   ├── (public)/{page.tsx,about/}
│   │   ├── (auth)/{login/,forgot-password/,reset-password/}
│   │   ├── (workspace)/app/
│   │   │   ├── overview/ demand/ procurement/ production/
│   │   │   ├── inventory/ logistics/ reports/ approvals/
│   │   │   └── data/ admin/
│   │   └── (supplier)/supplier/
│   ├── components/{ui,layout,data-display,forms,feedback,provenance}/
│   ├── features/{auth,demand,procurement,production,inventory,logistics,reports,approvals,data-governance,administration}/
│   ├── lib/{api,auth,permissions,formatting,validation}/
│   ├── hooks/ types/ styles/
├── tests/
└── package.json
```

This is a target layout, not an instruction to restructure an existing repository blindly.

### 6.3 Frontend rules

- Keep route components thin; domain UI belongs in `features/<domain>`.
- Reuse table, filter, form, status and provenance components.
- Use server-side pagination/filtering for large datasets.
- Separate server state from transient UI state.
- Never put authoritative business calculations only in React.
- Hiding a button is not authorization.
- Implement loading, empty, error, no-access, conflict and success states.
- Preserve filter context when navigating list/detail/back.
- Show units, period, grain, source and provenance for important metrics.
- Keep native scrolling in dashboards/tables; respect reduced-motion and keyboard accessibility.

## 7. Backend architecture

### 7.1 Domain packages

| Package | Responsibility |
|---|---|
| `auth` | Login, logout, session, reset and user context |
| `access_control` | Roles, permissions, record scopes and policy checks |
| `data_ingestion` | Upload, parsing, staging, validation, deduplication and publish |
| `provenance` | Source catalog, data status and lineage |
| `master_data` | Countries, regions, models, parts, factories and demo entities |
| `analytics` | KPI definitions and aggregations |
| `demand` | Sales queries, forecast, dealer orders and demand plans |
| `procurement` | Supplier assessment, CAPA, PR, PO, confirmation and receipt |
| `production` | Capacity scenarios, plans, BOM, MRP, orders and progress |
| `inventory` | Balances, ledger, GR, issue, reservation, transfer, adjustment, policy and alerts |
| `logistics` | Allocation, routes, shipment, tracking and POD |
| `workflow` | Approval routes, decisions and workflow events |
| `notifications` | In-app notification lifecycle |
| `audit` | Append-only audit records |
| `reports` | Cross-domain reporting and exports |
| `administration` | Users, roles, master, workflow and system settings |

### 7.2 Suggested backend directory

```text
backend/
├── app/
│   ├── main.py
│   ├── api/{router.py,v1/}
│   ├── core/{config.py,security.py,database.py,permissions.py,exceptions.py,logging.py}
│   ├── domains/
│   │   ├── auth/ access_control/ data_ingestion/ provenance/
│   │   ├── master_data/ analytics/ demand/ procurement/
│   │   ├── production/ inventory/ logistics/ workflow/
│   │   ├── notifications/ audit/ reports/ administration/
│   ├── workers/{celery_app.py,tasks/}
│   ├── integrations/storage/
│   └── shared/{enums,pagination,idempotency,provenance}/
├── alembic/
├── scripts/
├── tests/{unit,integration,api,fixtures}/
├── pyproject.toml
└── Dockerfile
```

### 7.3 Request execution path

```text
HTTP Router
 → Authentication / Permission / Scope dependency
 → Pydantic request schema
 → Application service / use case
 → Domain rules
 → Repository / SQLAlchemy
 → PostgreSQL transaction
 → Pydantic response schema
```

- Router: HTTP transport only.
- Schema: request/response validation.
- Service: coordinates use case and transaction boundary.
- Domain rules: status transitions, quantities, approvals and calculations.
- Repository: persistence/query boundary.
- Worker: asynchronous task orchestration.
- Audit/workflow: persist consequential changes in the same transaction or via a reliable transactional outbox.

Do not place all business logic in routers or ORM event hooks.

## 8. Data architecture

### 8.1 Logical data stores

| Store | Domain | Purpose |
|---|---|---|
| D1 | Identity/RBAC | Users, roles, permissions and sessions |
| D2 | Source governance | Source catalog, imports, staging, quality and lineage |
| D3 | Toyota public actuals | Normalized public sales, production, export, Lexus and electrified facts |
| D4 | Industry benchmarks | OICA and other industry benchmark facts |
| D5 | Master/parameters | Regions, models, parts, factories, warehouses, demo entities and versioned parameters |
| D6 | Demand | Forecasts, dealer orders and demand plans |
| D7 | Supplier/procurement | Assessments, CAPA, PR, PO, confirmations and receipts |
| D8 | Production/MRP | Capacity, production plans, BOM, MRP, requirements, orders and progress |
| D9 | Inventory | Balances, movements, receipts, issues, reservations, transfers, policies and alerts |
| D10 | Logistics | Allocations, routes, shipments, tracking and POD |
| D11 | Workflow/governance | Approvals, actions, events, audit and notifications |

These are logical ownership groups, not separate databases.

MRP material requirement state values are exactly `AVAILABLE`, `SHORTAGE` and `ON_ORDER`, matching the PRD, DFD and Technical Requirements. MRP runs are immutable snapshots; changing BOM, stock, inbound or parameter inputs creates a new run.

### 8.2 Provenance model

| `data_status` | UI label | Meaning |
|---|---|---|
| `REAL_PUBLIC` | PUBLIC DATA | Actual public Toyota source data |
| `CASE_REFERENCE` | CASE REFERENCE | Historical process/parameter with date, market and source |
| `SYNTHETIC` | SIMULATED | Demo master or operational transaction |
| `INDUSTRY_CONTEXT` | INDUSTRY BENCHMARK | OICA or other industry context |

Minimum lineage metadata where applicable:

```text
source_file, source_document_code, source_sheet_or_page,
source_row_reference, source_column_reference, source_period,
period_grain, period_type, unit, import_batch_id,
extracted_at, imported_at, data_status, is_synthetic,
region_mapping_version
```

For user-created synthetic records:

```text
created_by, created_at, scenario_id,
data_status=SYNTHETIC, is_synthetic=true,
upstream_entity_type, upstream_entity_id
```

Do not invent source metadata. Do not attach public source rows to user-created synthetic transactions.

### 8.3 Database invariants

- UUID primary keys; unique human-readable document numbers for PR, PO, order, transfer and shipment.
- Foreign keys for real relationships; unique constraints for source natural keys and idempotency keys.
- `NUMERIC/DECIMAL` for fractional quantities; explicit units and period grain.
- Inventory movements, workflow events and audit logs are append-only.
- Correct historical movements with reversal/adjustment, never direct edits.
- Do not hard-delete processed transactions; use cancel/void with reason and audit.
- Stock mutations use database transactions and row locks or optimistic concurrency.
- Snapshot/version forecast, BOM, capacity, stock policy, MRP and route inputs.
- Supplier confirmation is projected inbound, not on-hand stock.
- OICA remains separate from Toyota actuals.

## 9. Cross-module integration

```mermaid
flowchart TD
 Demand[Demand Plan Released to Production] --> Plan[Production Plan]
 Plan --> MRP[MRP Run]
 MRP -->|Shortage| PR[Purchase Request]
 PR --> PO[Purchase Order]
 PO --> Confirm[Supplier Confirmation]
 Confirm -->|Projected inbound only| MRP
 Confirm --> Receipt[Warehouse GRN / Physical Goods Receipt]
 Receipt --> RM[Raw Material Inventory]
 RM --> MRP
 MRP -->|Material available| Order[Production Order]
 Order --> Issue[Material Issue]
 Issue --> Progress[Production Progress]
 Progress --> Completion[Production Completion]
 Completion --> FGRef[Finished-Goods Receipt Reference]
 FGRef -->|Warehouse posts GRN| FG[Finished Goods Inventory]
 FG --> Allocation[Allocation and Reservation]
 Allocation --> Shipment[Shipment Dispatch]
 Shipment --> Tracking[Tracking Events]
 Tracking --> POD[Proof of Delivery]
 POD --> Dealer[Dealer Demo Inventory / Fulfillment]
 Dealer --> Reports[Reports and Traceability]
```

Rules:
- A module reads another domain's records through application-service/repository boundaries, not frontend state mutation.
- Each business record has one authoritative owner.
- Cross-module changes use explicit service operations and persisted workflow events.
- Use a transactional outbox for reliable post-commit notifications/jobs when needed.
- Use idempotency for receipt, issue, reservation, dispatch, tracking and POD.
- Retry must not duplicate stock movements or workflow events.

### Supplier confirmation vs physical receipt

1. Supplier confirmation persists expected quantity and ETA.
2. MRP/inventory projection may count it as inbound according to policy.
3. On-hand stock does not change.
4. Warehouse Staff verifies physical arrival and posts the physical Goods Receipt (GRN).
5. Receipt atomically creates one inventory movement and updates balance/PO received quantity.

Procurement owns supplier/PO follow-up and receipt-progress visibility. Its `Supplier Receipts` screen links to the Warehouse GRN; it must not post stock independently or create a duplicate movement.

## 10. API architecture

### 10.1 Conventions

- Base path `/api/v1`; JSON; ISO 8601 timezone-aware timestamps.
- Explicit units and pagination for collections.
- Consistent error envelope and machine-readable error codes.
- FastAPI generates OpenAPI; never expose secrets in URLs/logs.
- Retryable mutations accept idempotency keys.

Example success:

```json
{"data": {}, "meta": {"request_id": "server-generated-id"}}
```

Example error:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The submitted data is invalid.",
    "details": [{"field": "quantity", "reason": "Must be greater than zero."}],
    "request_id": "server-generated-id"
  }
}
```

### 10.2 Endpoint groups

| Prefix | Responsibility |
|---|---|
| `/auth/*` | Login, logout, reset, current user/session |
| `/users/*`, `/roles/*`, `/permissions/*` | Access administration |
| `/overview/*` | Role-specific overview and attention queue |
| `/demand/*` | Sales query, forecast, dealer orders and plans |
| `/procurement/*` | Supplier, assessment, CAPA, PR, PO, confirmations and receipts |
| `/production/*` | Factory, capacity, plan, BOM, MRP, shortage, production orders |
| `/inventory/*` | Warehouse, balance, ledger, GR, issue, transfer, adjustment and policy |
| `/logistics/*` | Allocation, route, shipment, tracking and POD |
| `/approvals/*` | Pending approvals, decisions and history |
| `/data/sources/*` | Source catalog |
| `/data/imports/*` | Upload, validation, reconciliation, publish and job status |
| `/data/quality/*` | Data quality issues |
| `/data/lineage/*` | Provenance queries |
| `/reports/*` | KPI, reports and exports |
| `/admin/*` | Master data, workflow and system settings |
| `/notifications/*` | In-app notifications |

This is logical grouping; finalize exact endpoint names from implemented use cases.

### 10.3 HTTP behavior

`200` read/update; `201` create; `202` async job accepted; `204` no-content; `400` malformed; `401` unauthenticated; `403` unauthorized/out of scope; `404` unavailable/not found; `409` conflict; `422` validation; `429` rate limited; `500` generic internal error with request ID.

## 11. Authentication and authorization

Roles: System Administrator, Regional Sales Planner, Procurement Staff, Production Planner, Warehouse Staff, Logistics Staff, Supplier Portal User, Management/Auditor.

- Backend authorization for every protected endpoint and mutation.
- Check permission and record scope, not only role name.
- Supplier Portal only sees records linked to its authenticated supplier.
- Management/Auditor is read-only unless explicitly granted another permission.
- Enforce configured separation of duties.
- Strong password hashing and rate limiting.
- Prefer secure HttpOnly SameSite cookies for browser sessions; add CSRF protection appropriate to selected design.
- Reset tokens are single-use and expire; password reset invalidates sessions.
- Password reset response must not reveal whether email exists.

## 12. Background jobs

| Job | Trigger | Worker responsibility |
|---|---|---|
| Import parse/validate | File upload | Parse, normalize, validate, deduplicate, reconcile |
| Import publish | Authorized publish | Persist normalized data and lineage |
| Forecast | Planner starts run | Execute baseline method and persist values/metrics |
| MRP | Planner starts run | BOM explosion, stock netting and shortage classification |
| Report export | User requests export | Generate scoped export with filters/provenance |
| Large aggregation | Heavy report | Compute/cache read model |

Job lifecycle: `QUEUED → RUNNING → SUCCEEDED | FAILED`; retry moves through `RETRY_QUEUED`. Persist job ID, type, requester, input snapshot, status, timestamps, safe error summary and retry count.

## 13. File storage

- Store source workbooks, evidence and optional POD attachments in private storage.
- Persist metadata/file reference in PostgreSQL, not large binaries in business rows.
- Use random storage keys; never trust uploaded filename as a path.
- Validate file type, size and content; scan in production where supported.
- Authorize every download; never serve uploaded files from public static directory.
- Use a storage adapter so local MVP volume can migrate to S3-compatible storage.

## 14. Analytics and reporting

- Document KPI formula, unit, period, grain, eligibility and exclusions.
- Use aggregated queries/read models; do not send all raw data to the browser.
- Keep public actuals, synthetic transactions, historical references and benchmarks distinct.
- Annual 2017–2023 and monthly 2024 onward are not one homogeneous series.
- Region mapping changes around January 2022 must be visible in comparisons.
- OICA is not Toyota actual production.
- Exports include timestamp, filters, data status, source references and simulation disclaimer.
- Do not invent Toyota KPI targets.

## 15. Observability and operations

Structured logs should include timestamp, severity, environment, request/correlation ID, safe actor ID, route/job type, duration and outcome/error code. Never log passwords, tokens, reset links, secrets or private file contents.

Health checks: frontend readiness; API liveness/readiness; PostgreSQL; Redis; worker heartbeat/queue; file storage.

Back up PostgreSQL and private file storage. Document retention and restore. Test restore into non-production; a successful scheduled command alone is not proof of recoverability.

## 16. Deployment topology

```mermaid
flowchart TB
 Internet[HTTPS Browser] --> Proxy[Reverse Proxy]
 Proxy --> FE[Next.js Container]
 Proxy --> API[FastAPI Container]
 API --> DB[(PostgreSQL Volume)]
 API --> R[(Redis)]
 R --> Worker[Celery Worker]
 Worker --> DB
 API --> Files[(Private File Volume)]
 Worker --> Files
```

Compose services: `frontend`, `api`, `worker`, `redis`, `postgres`, `proxy`. Persistent volumes are required for PostgreSQL and private files; Redis persistence depends on environment/job design.

Environment rules:
- Commit `.env.example` with placeholders only.
- `.env` is local and Git-ignored.
- Separate development/test/production configuration.
- Inject production secrets through deployment secret management.
- Never use production credentials/data in test fixtures.
- Disable debug and verbose SQL logging in production.

## 17. Quality attributes

| Area | Requirement |
|---|---|
| Performance | General API p95 target ≤ 2.5s under MVP load; heavy work becomes job/cache |
| Reliability | Multi-table mutation uses transaction and rollback |
| Consistency | Balance changes originate from valid movements |
| Security | Password hashing, backend RBAC, secure sessions, rate limits, validation, secret management |
| Authorization | Supplier scope and auditor read-only enforced server-side |
| Integrity | FK, unique constraints, idempotency and concurrency controls |
| Traceability | Important records link to source/upstream/downstream events |
| Maintainability | Domain boundaries and typed contracts |
| Accessibility | Keyboard access, focus visibility and semantic controls |
| Responsiveness | Desktop operational workspace plus tablet/mobile support |
| Reproducibility | Versioned inputs for forecast, MRP, BOM, capacity and route |

## 18. Implementation sequence

1. Inspect repository, scaffold and environment.
2. PostgreSQL schema, Alembic, config, logging and health checks.
3. Auth, RBAC, scope enforcement and audit foundation.
4. Frontend design system, public pages and protected shell.
5. Source catalog, import staging, validation, provenance and public actuals.
6. Demand & Sales.
7. Procurement and Supplier Portal.
8. Production & MRP.
9. Inventory & Warehouse.
10. Logistics & Fulfillment.
11. Approval, notifications, traceability and cross-module integration.
12. Reports, administration, UAT, backup/restore and deployment hardening.

## 19. Explicit non-goals

No direct Toyota ERP/MES/TMS/DMS; live supplier EDI/API; live GPS/telematics; live traffic optimization; actual customer/VIN; supplier contract price/invoice/payment/accounting; current internal factory capacity; complex AI/ML forecast; autonomous business decisions.

## 20. Architecture checklist

- [ ] One modular backend and PostgreSQL system of record.
- [ ] Domain ownership and API groups documented.
- [ ] Long-running work uses workers.
- [ ] Backend RBAC and record-scope checks enforced.
- [ ] Provenance represented in schema and UI.
- [ ] Inventory mutations atomic and idempotent.
- [ ] Workflow and audit events persisted.
- [ ] File storage private and access-controlled.
- [ ] Reports preserve definitions and lineage.
- [ ] Docker Compose starts the full app.
- [ ] Backup/restore tested.
- [ ] No out-of-scope live integration implied.

**Status:** target architecture baseline. Record material changes in an Architecture Decision Record (ADR).

## 21. Documentation contracts and consistency

**Demand release rule:** approval and release are separate transitions. Only a demand plan in `Approved` status that has completed the explicit `Release to Production` action may be consumed by Production Planning.

The following documents are a coordinated specification set. They are separate views of the same product, not independent opportunities to redefine behavior.

| Document | Owns | Must remain aligned with |
|---|---|---|
| `PRD_SCM_Nexus_Toyota.md` | Product scope, actors, feature IDs/priorities, acceptance criteria, business rules and roadmap | All documents |
| `SCM_Nexus_User_Flow_Diagram.md` | Role journeys, page behavior and minor-to-major interactions | PRD, Flowchart, DFD, `APP-FLOW.md` |
| `SCM_Nexus_Complete_Flowchart.md` | Process sequence, decisions, validation and state transitions | PRD, DFD, UFD, Technical Requirements |
| `SCM_Nexus_DFD_Level_0_1_2.md` | Data flows, stores D1–D11, entities and transaction contracts | PRD, domain packages and database model |
| `TECHNICAL-REQUIREMENTS.md` | Testable technical and data constraints | PRD, Architecture, DFD, Testing Guide |
| `APP-FLOW.md` | Canonical child-route convention, screen navigation and user actions | PRD route namespaces, UFD, Flowchart and Design |
| `design.md` | Visual language, components, interaction appearance, responsive/motion behavior | APP-FLOW and UFD; it must not override business state |
| `TESTING-GUIDE.md` | Test layers, cases, requirement coverage and release gates | PRD IDs, Technical Requirements and Implementation |
| `IMPLEMENTATION.md` | Ordered engineering work packages and phase exit criteria | PRD 12-week roadmap and all acceptance gates |
| `AI-AGENTS.md` | Contributor/AI execution rules | Every specification above |

### 21.1 Canonical rules

- P0/P1 classifications are inherited from PRD functional requirement IDs. No P2 functional requirement is assumed where the PRD has not defined one.
- UFD role order is U1 guest, U2 Sales, U3 Procurement, U4 Production, U5 Warehouse, U6 Logistics, U7 Supplier Portal, U8 Management/Auditor and U9 Administrator.
- Concrete frontend child routes may be mapped under PRD route namespaces; they must not change the namespace, role access or screen purpose.
- Supplier confirmation is projected inbound. Warehouse GRN is the physical stock-posting action. Procurement receipt visibility links to the physical GRN.
- A single physical receipt creates one ledger movement and one balance update, atomically and idempotently.
- Minor controls (search, filter, tabs, sort, pagination, confirmation and UI states) inherit the parent feature priority; they do not create new business scope.
- Public actuals, historical case references, synthetic transactions and industry benchmarks remain distinct in schema, UI, reports and exports.

### 21.2 Change protocol

When a requirement, workflow, permission, data contract or technology decision changes, update the owning document first and then every dependent document. Run the cross-document checks and relevant tests described in `TESTING-GUIDE.md` before considering the change complete.

