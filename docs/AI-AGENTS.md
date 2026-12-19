# AI-AGENTS.md — SCM NEXUS ENGINEERING INSTRUCTIONS

## 1. Purpose

This file gives persistent instructions to AI coding agents and human contributors working on SCM Nexus.

**Source of truth:** use the PRD, UFD, Complete Flowchart, DFD, `TECHNICAL-REQUIREMENTS.md`, `APP-FLOW.md`, `ARCHITECTURE.md`, `design.md`, `TESTING-GUIDE.md` and `IMPLEMENTATION.md` together. PRD controls product scope/business meaning; DFD controls data movement; Flowchart controls business states; UFD/App Flow control user-facing navigation and interactions; Architecture controls technical topology; Design controls visual behavior. Do not invent workflows, data, permissions, integrations or business claims to fill gaps.

SCM Nexus is a conceptual/academic prototype based on public Toyota sources, historical case references, synthetic operational transactions and industry benchmarks. It is not Toyota's internal system.

## 2. Read before coding

Before changing code, inspect:
1. `PRD_SCM_Nexus_Toyota.md` — requirements, priorities, acceptance criteria and scope.
2. `SCM_Nexus_User_Flow_Diagram.md` — role journeys and minor/major interactions.
3. `SCM_Nexus_Complete_Flowchart.md` — process sequence and state transitions.
4. `SCM_Nexus_DFD_Level_0_1_2.md` — data movement, stores and provenance.
5. `TECHNICAL-REQUIREMENTS.md` — testable technical/business constraints.
6. `APP-FLOW.md` — canonical page routes, navigation and interaction flow.
7. `ARCHITECTURE.md` — stack, component boundaries and runtime design.
8. `design.md` — design tokens, components, responsive and motion rules.
9. `TESTING-GUIDE.md` — test catalogue, requirement traceability and release gates.
10. `IMPLEMENTATION.md` — delivery sequence, dependencies and exit criteria.
11. Existing source, tests, migrations, package manifests and configuration.

If documents conflict, do not silently choose. Identify the conflict and impact; follow the newest explicitly approved requirement. Keep affected documents consistent.

## 3. Product invariants — never violate

### 3.1 Provenance

| Stored status | UI label | Meaning |
|---|---|---|
| `REAL_PUBLIC` | PUBLIC DATA | Actual public Toyota source data |
| `CASE_REFERENCE` | CASE REFERENCE | Historical practice/parameter with source, year, market and limitation |
| `SYNTHETIC` | SIMULATED | Demo master and operational transactions |
| `INDUSTRY_CONTEXT` | INDUSTRY BENCHMARK | OICA or other industry context |

Rules:
- Never label synthetic suppliers, dealers, POs, stock, BOM, capacity, shipments or tracking as Toyota actuals.
- Never infer individual supplier/dealer transactions from aggregate public statistics.
- Never treat historical parameters as current Toyota SLAs.
- Never mix OICA and Toyota actuals without separate labels.
- Keep data status, unit, period, grain, source and mapping version in reports/exports.
- Synthetic transactions require `data_status=SYNTHETIC` and `is_synthetic=true`.
- Public facts retain source file/document, sheet/page, row/column, period, unit and import batch where applicable.

### 3.2 Scope boundaries

Do not implement or imply:
- Direct Toyota ERP/MES/TMS/DMS integration.
- Live supplier EDI/API.
- Live GPS/telematics or real fleet tracking.
- Live traffic/commercial route optimization.
- Actual customer personal data or VIN.
- Supplier contract pricing, invoices, payments or accounting.
- Current Toyota factory/model capacity from unavailable internal data.
- Complex AI/ML forecasting or autonomous procurement/production.
- Claims that demo KPI or synthetic transactions represent Toyota performance.

If a request requires one of these, request an approved scope change or implement only a clearly labelled simulation where the PRD allows it.

### 3.3 Business invariants

- Only a Demand Plan in `Released to Production` state after approval is a valid input for Production Plan creation; `Approved` alone is insufficient.
- Production Plans are versioned; revisions never overwrite approved/released history.
- Frozen periods require authorized override and reason.
- MRP results are reproducible snapshots with BOM, stock and parameter versions.
- MRP classifies requirements as `AVAILABLE`, `SHORTAGE` or `ON_ORDER`.
- MRP shortage can create linked PR draft retaining MRP/requirement references.
- PO cannot be sent before required approval.
- Supplier Portal users access only supplier-linked records.
- Supplier confirmation changes projected inbound only; it is not physical receipt.
- Only physical Goods Receipt posts on-hand stock.
- Inventory ledger is immutable; correction uses reversal/adjustment.
- Inventory movement and balance update are atomic.
- Available quantity is checked before issue, reservation, allocation and dispatch.
- Transfer stock is not on-hand at destination until received.
- Material issue decreases raw material. Production completion creates a finished-goods receipt reference; Warehouse Staff posts the GRN that increases finished-goods on-hand stock.
- Allocation cannot exceed eligible available finished goods; reservation prevents double allocation.
- Shipment items link to approved allocation/reservation.
- Tracking events are append-only and follow valid state transitions.
- POD reconciles to dispatched outstanding quantity.
- Retry must not duplicate receipts, issues, reservations, dispatches, events or POD.
- Management/Auditor is read-only unless explicitly permitted otherwise.
- Approval stores actor, timestamp, decision, comment and target record.
- Consequential state changes create workflow/audit records.

## 4. Architecture rules

- Use a **modular monolith**, not microservices.
- Frontend: Next.js App Router + TypeScript.
- UI: Tailwind CSS and the existing reusable component system.
- Backend: FastAPI + Python.
- Validation: Pydantic.
- ORM: SQLAlchemy.
- Migrations: Alembic.
- Database: PostgreSQL.
- Background tasks: Celery + Redis (or explicitly approved equivalent).
- File storage: private local volume for MVP through a storage abstraction.
- Deployment: Docker Compose.
- Charts: Recharts baseline; do not add another chart library without approval.
- API base: `/api/v1`.
- PostgreSQL is the system of record; Redis is not a business database.
- Frontend never connects directly to PostgreSQL.
- Cross-module state changes use backend application services and persisted records/events, not frontend state shortcuts.

## 5. Repository inspection protocol

Before editing:
1. Run `pwd` and inspect repository root.
2. Inspect `git status --short`; do not overwrite uncommitted user work.
3. Inspect package manifests, lockfiles, `pyproject.toml`/requirements, Compose, env examples, migrations and tests.
4. Identify actual framework/library versions; do not assume target directories already exist.
5. Search for reusable components/services before creating duplicates.
6. Read relevant code and tests.
7. Identify frontend, API, service, schema, worker and migration impact.

Never delete/regenerate lockfiles without reason, replace configuration wholesale when a focused edit works, move large directory trees without need, commit secrets/private data, or claim tests passed without running them and checking exit status.

## 6. Coding standards

### 6.1 General

- Prefer readable, explicit code.
- Keep functions/components focused.
- Use domain-specific names and explicit state transitions.
- Avoid TypeScript `any`; define API/domain types.
- Add Python type hints to public functions and service interfaces.
- Keep business rules out of UI components and HTTP routers.
- Avoid duplicate formulas/status definitions.
- Use enums/constants for stable states.
- Do not swallow exceptions or return fake success.
- Comment non-obvious business constraints, not every line.
- Keep changes scoped to the requested feature.

### 6.2 Frontend

- Use TypeScript strict mode where supported.
- Follow existing App Router patterns.
- Keep pages thin; domain UI belongs in `features/<domain>`.
- Reuse buttons, dialogs, forms, tables, filters, status and provenance badges.
- Use semantic HTML, accessible labels, keyboard focus and operable controls.
- Respect reduced-motion preferences; avoid excessive animation in operational screens.
- Keep native scrolling in tables/workspaces.
- Implement loading, empty, error, no-access, validation, conflict and success states.
- Do not hard-code production data; test/demo fixtures must be clearly labelled.
- Do not calculate authoritative inventory/approval state in the browser.
- Separate server state from transient UI state.
- Use server pagination/filtering for large tables.
- Every visible action must work or be disabled with an explanation.

### 6.3 Backend

- FastAPI routers handle transport only.
- Validate requests/responses with Pydantic.
- Put use-case orchestration in application services.
- Enforce business invariants in backend/domain logic, not only UI validation.
- Keep transaction boundaries explicit.
- Enforce permission and record scope on every protected endpoint.
- Return consistent safe error codes/messages.
- Use timezone-aware timestamps; format for locale in frontend.
- Use Decimal/Numeric for fractional quantities, not binary float.
- Include explicit units for quantities and rates.
- Never expose SQL traces, stack traces, secrets or internal paths to clients.

### 6.4 Database and migrations

- Use Alembic for every schema change.
- Never edit an already-applied migration; create a new migration.
- Add FK, unique constraints and indexes for important query paths.
- Use transactions for multi-table operations.
- Use row locks or optimistic version checks for stock/quantity concurrency.
- Add idempotency constraints for retryable mutations.
- Do not hard-delete referenced operational records.
- Inventory movements, workflow events and audit logs are append-only.
- Correct with reversal/adjustment/cancellation events.
- Persist provenance and lineage references.
- Derived balances must have a reliable reconciliation path to ledger movements.

### 6.5 Python and data processing

- Use deterministic parsing and normalization.
- Preserve original source row references.
- Validate sheet, header, period, unit, grain, region mapping and metric definition.
- Record accepted, rejected and duplicate counts.
- Never silently drop invalid rows.
- Make imports idempotent.
- Keep public actuals separate from benchmarks and synthetic transactions.
- Store source and transformation metadata.
- Use reproducible snapshots for forecast and MRP.
- Do not silently change metric formulas or region mapping.

## 7. API and integration standards

- Prefix routes with `/api/v1`.
- Use consistent plural resource naming and JSON schemas.
- Use ISO 8601 timezone-aware timestamps.
- Use consistent pagination metadata and error envelopes.
- Use status codes: `201` create, `202` queued job, `401` unauthenticated, `403` unauthorized, `404` unavailable/not found, `409` conflict, `422` validation, `429` rate limited.
- Use idempotency keys for stock mutations, supplier receipt, transfer dispatch/receipt, shipment dispatch, tracking and POD.
- Revalidate record state/version on every mutation.
- Never trust a frontend-supplied role as authorization proof.
- Do not leak data outside region/warehouse/supplier scope.
- API clients must handle expired sessions, permission errors, validation, conflict and background-job states.

## 8. Security checklist

- Passwords stored only as strong salted hashes.
- Reset tokens one-time and expiring; reset invalidates active sessions.
- Login/reset responses do not disclose email existence.
- Rate-limit authentication and sensitive endpoints.
- Use secure session/cookie settings and appropriate CSRF protection.
- Keep secrets in environment variables/secret manager; never commit them.
- Validate upload type, size and content.
- Store files privately and authorize downloads.
- Never trust user-provided filenames/paths.
- Do not log passwords, tokens, reset links or secrets.
- Enforce supplier scope and auditor read-only in backend.
- Audit sensitive user/role/permission/configuration changes.
- Prevent self-approval where configured.

## 9. UI and design standards

SCM Nexus is a professional operational supply-chain application. Optimize for clarity and task completion, not decoration.

- Prioritize hierarchy, alignment, spacing and readability.
- Use consistent typography and restrained color.
- Color is secondary; always show text status.
- Keep `PUBLIC DATA`, `CASE REFERENCE`, `SIMULATED` and `INDUSTRY BENCHMARK` explicit.
- KPI cards show unit, period, definition/source and provenance.
- Tables show loading, empty, error and pagination states.
- Forms show units, required fields, inline validation and helper text.
- Confirmation dialogs explain consequences.
- No fake logos, testimonials or unsupported Toyota claims.
- Avoid excessive gradients, glassmorphism, decorative icons and motion that reduce task clarity.
- Homepage may be expressive; operational screens must be efficient.
- Every UFD route resolves to a real page or clearly documented placeholder.

## 10. Testing requirements

### Backend
- Unit tests for calculations, transitions, quantity rules and provenance.
- API tests for authentication, permission, scope and validation.
- Integration tests for transaction boundaries and rollback.
- Concurrency tests for stock reservation, receipt and allocation.
- Idempotency tests for retryable operations.
- Import tests for parsing, mapping, duplicates, unit/period validation and reconciliation.
- Worker tests for success, failure and retry.

### Frontend
- Component tests for forms, tables, status/provenance labels and dialogs.
- Route/access tests for role navigation.
- Form validation tests.
- API loading/error/empty/conflict state tests.
- Keyboard/focus accessibility checks.

### End-to-end minimum scenarios
1. Active user login/logout; inactive user rejected.
2. Unauthorized API returns 403.
3. Supplier cannot access another supplier's PO.
4. Public data import and lineage.
5. Forecast → approval → demand plan.
6. Demand Plan explicitly released to production after approval → Production Plan.
7. MRP shortage → linked PR → approved PO.
8. Supplier confirmation changes inbound but not on-hand.
9. Physical receipt updates ledger/balance atomically.
10. MRP rerun recognizes receipt.
11. Material issue reduces raw material.
12. Production completion creates a finished-goods receipt reference; Warehouse Staff posts the GRN before finished goods become on-hand/available.
13. Allocation cannot exceed available quantity.
14. Duplicate receipt/dispatch/POD retry does not double-post.
15. Invalid shipment tracking transition is rejected.
16. POD quantity reconciliation.
17. Audit/workflow history exists.
18. OICA and Toyota actuals remain distinct.
19. Export includes provenance and filter metadata.

## 11. Definition of Done

A feature is not complete until:
- Route and role permissions are defined.
- UFD and business state transitions are satisfied.
- Backend validation and authorization exist.
- Persistence/migration is complete where needed.
- Audit/workflow/lineage requirements are met.
- Loading/empty/error/success/conflict states exist.
- Relevant tests pass.
- Lint, typecheck and production build pass.
- Documentation is updated.
- No scope or provenance invariant is violated.

## 12. AI agent execution workflow

For every task:
1. **Understand:** identify relevant PRD/UFD/DFD sections and expected behavior.
2. **Inspect:** repository status, source files, dependencies and tests.
3. **Plan:** list files/layers to change and data/permission/state impact.
4. **Implement:** make the smallest complete vertical slice (UI → API → service → DB/worker).
5. **Validate:** run targeted tests, then broader tests/build/lint/typecheck.
6. **Review:** inspect diff for scope creep, security, provenance, duplicate logic and regressions.
7. **Document:** update API/domain docs and affected artifacts.
8. **Report:** summarize changes, tests actually run, limitations and next steps.

Do not skip inspection. Do not claim commands passed unless they were actually executed and exit status checked.

## 13. Change management

Update relevant docs when changing:
- Role/permission → PRD, UFD, auth/API docs.
- Workflow state/approval → PRD, UFD, Functional Flowchart, DFD.
- Data fields/relationships → DFD, schema/data dictionary and API schemas.
- Provenance/source handling → PRD, DFD, import docs and UI.
- Runtime/deployment → `ARCHITECTURE.md`, Compose/env docs.
- Feature/priority → PRD and UFD.
- API behavior → OpenAPI/API docs and tests.

For significant architecture change, create an ADR with Context, Decision, Alternatives, Consequences and Migration/Rollback.

## 14. Agent completion report

Use this format:

```text
## Summary
- What changed and why.

## Files changed
- List files and purpose.

## Validation
- Exact tests/build/lint/typecheck commands run.
- Pass/fail results.

## Business and security checks
- Roles, transitions, provenance, audit and idempotency reviewed.

## Remaining work
- Known gaps and follow-up tasks.
```

## 15. Priority handling

- **P0:** complete and test integrated MVP workflow first.
- **P1:** implement after P0 is stable.
- **P2:** do not implement unless explicitly requested or approved. The current PRD does not define P2 functional requirements; do not create an assumed P2 backlog.
- UX polish does not justify expanding business scope.
- A disabled/out-of-scope control must never pretend to perform an action.

## 16. Final agent rule

Build SCM Nexus as one traceable, permission-aware and provenance-aware application. Prefer correct business state, data integrity and transparent source context over visual shortcuts or speculative features.
