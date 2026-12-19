# SCM NEXUS — IMPLEMENTATION GUIDE

| Metadata | Value |
|---|---|
| Product | SCM Nexus — Toyota Integrated Supply Chain Management |
| Document | `IMPLEMENTATION.md` |
| Version | 1.0 |
| Baseline | PRD v1.0 — 1 December 2026 |
| Status | Step-by-step delivery guide for the 12-week MVP roadmap |
| Related artifacts | PRD, UFD, Complete Flowchart, DFD, `ARCHITECTURE.md`, `AI-AGENTS.md`, `design.md`, `TECHNICAL-REQUIREMENTS.md`, `APP-FLOW.md`, `TESTING-GUIDE.md` |

> **Product boundary:** SCM Nexus is a conceptual/academic prototype built from public Toyota sources, historical case references, synthetic operational transactions and industry benchmarks. It is not Toyota's internal system. Do not build live Toyota internal integrations, live GPS or real supplier feeds as part of this plan.

---

## 0. Purpose and implementation rules

This document turns the approved PRD roadmap into actionable engineering work packages, dependencies, completion evidence and acceptance gates. It is a build guide, not permission to silently change product scope.

### 0.1 Source hierarchy and required reading

Before implementation, contributors must read:

1. `PRD_SCM_Nexus_Toyota.md` — scope, personas, route namespaces, functional IDs, NFR, UAT and 12-week roadmap.
2. `SCM_Nexus_User_Flow_Diagram.md` — role journeys and minor/major UI controls.
3. `SCM_Nexus_Complete_Flowchart.md` — business steps, validations and state transitions.
4. `SCM_Nexus_DFD_Level_0_1_2.md` — data stores, data movement and cross-domain contracts.
5. `TECHNICAL-REQUIREMENTS.md` — testable technical and data invariants.
6. `APP-FLOW.md` — canonical screen/route flow.
7. `ARCHITECTURE.md` — technology topology, domain boundaries and runtime.
8. `design.md` — visual tokens, component and motion behavior.
9. `TESTING-GUIDE.md` — test catalogue and release gates.
10. `AI-AGENTS.md` — contributor/agent rules.
11. Actual repository source, manifests, lockfiles, migrations, tests, environment examples and `git status`.

PRD scope and business meaning take precedence. A conflict must be recorded and resolved before coding affected functionality.

### 0.2 Canonical role set

Implementation must use the same eight authenticated roles and one public actor across UFD, Technical Requirements, App Flow and tests:

| UFD ID | Canonical role |
|---|---|
| U1 | Public Visitor / Guest |
| U2 | Regional Sales Planner |
| U3 | Procurement Staff |
| U4 | Production Planner |
| U5 | Warehouse Staff |
| U6 | Logistics Staff |
| U7 | Supplier Portal User |
| U8 | Management / Auditor |
| U9 | System Administrator |

The IDs are documentation aliases; authorization uses configured roles, permissions and record scopes.

### 0.3 Priority sequence

- **P0 first:** complete working demand-to-delivery core and all cross-module invariants.
- **P1 second:** implement only after Gates A–E/P0 regression remain green.
- **P2:** not currently defined as a PRD functional requirement; do not implement without approved change.
- **UX support:** deliver the minor controls and UI states together with their parent P0/P1 feature.

### 0.4 Non-negotiable implementation invariants

- One modular monolith, one PostgreSQL system of record and one async worker path.
- API base `/api/v1`; frontend never accesses PostgreSQL directly.
- `REAL_PUBLIC`, `CASE_REFERENCE`, `SYNTHETIC`, `INDUSTRY_CONTEXT` remain distinct.
- Every synthetic transaction has `data_status=SYNTHETIC` and `is_synthetic=true`.
- Supplier Portal data is scoped by authenticated supplier identity.
- A Demand Plan must be `Approved` and then explicitly `Released to Production` before Production Plan creation; approval alone is insufficient.
- MRP run is immutable and reproducible.
- Supplier confirmation is projected inbound only; physical GRN posts on-hand stock.
- Inventory ledger movements are append-only and atomic with balance updates.
- Transfer destination is not on-hand until destination receipt.
- Production material issue reduces raw material; production completion creates a finished-goods receipt reference; Warehouse GRN posting increases finished-goods on-hand stock.
- Allocation/reservation/dispatch/POD must reconcile quantities and be idempotent.
- Approval, workflow and audit metadata must be persisted.

---

## 1. Delivery lifecycle overview

```mermaid
flowchart TD
  A[Discovery and source audit] --> B[Data model and import foundation]
  B --> C[Application foundation: auth / RBAC / shell]
  C --> D[Demand and sales]
  D --> E[Supplier and procurement]
  E --> F[Production and MRP]
  F --> G[Inventory and warehouse]
  G --> H[Logistics and fulfillment]
  H --> I[Cross-module integration]
  I --> J[Testing and UAT]
  J --> K[Deployment and handover]
```

This sequence follows the PRD roadmap. The product gates below are more important than a calendar date: if a gate fails, do not mark its dependent phase complete just because a planned week has ended.

### 1.1 PRD 12-week roadmap alignment

| Week | Phase | Core work | Required exit artifact |
|---|---|---|---|
| 1 | Discovery & Data Audit | Confirm flows, roles, scope, source inventory, periods/units/sheets, gaps and provenance | Requirement baseline, source inventory, decisions log |
| 2 | Data Preparation & DB Design | Prepare June/September workbook ETL, normalize facts, region mapping, parameters, PostgreSQL schema/ERD | Staging dataset, schema/ERD, ETL validation report |
| 3 | Application Foundation | Repo, auth/RBAC, seed masters, audit, import console, app shell and design system | Homepage, login, protected role shell, permission baseline, import screens |
| 4–5 | Module 1: Demand & Sales | Sales dashboard, region filters, YoY semantics, baseline forecast, dealer order, demand plan approval | Operational Demand module; forecast metadata and approval |
| 6 | Module 2: Supplier & Procurement | Supplier aggregate/demo records, assessment, CAPA, PR/PO approvals and supplier confirmation | Procurement workflow ready with supplier scope |
| 7 | Module 3: Production & MRP | Production actual, plan, BOM, MRP, material status, shortage and production order | Production planning from released-to-production demand; MRP and production-order rules |
| 8 | Module 4: Inventory & Warehouse | Opening demo balances, ledger, GR/GI, transfer, policy, DoS, alert | Ledger updates balance and feeds MRP/procurement |
| 9 | Module 5: Logistics & Fulfillment | Export context, allocation, shipment, route/mode scenario, tracking, POD | Shipment workflow to delivery completion |
| 10 | Cross-module Integration | Demand→production→MRP→PO→supplier confirmation→raw-material Warehouse GRN→production completion→finished-goods receipt reference→finished-goods Warehouse GRN→inventory→shipment→dealer receipt; KPI integration | Repeatable end-to-end demo scenario and unified dashboard |
| 11 | Testing & UAT | Unit/integration/ETL/RBAC/audit/workflow/UAT and defect repair | Test report, issue log, UAT evidence/sign-off |
| 12 | Deployment & Handover | Deploy MVP, seed data, backup/restore, role guide, technical docs and demo rehearsal | Running MVP, deployment/runbook and handover pack |

---

## 2. Phase 0 — Repository and decision preparation

Perform once before the first code change and repeat when switching workstreams.

### 2.1 Repository inspection

1. Confirm working directory and inspect repository root.
2. Run `git status --short`; preserve uncommitted user work.
3. Identify frontend/backend directories and current branch/conventions.
4. Inspect `package.json`, lockfile, `pyproject.toml`/requirements, Dockerfiles, Compose, env examples, Alembic and test configuration.
5. Record actual framework/package versions. Do not assume a proposed directory tree already exists.
6. Search for existing reusable UI primitives, API clients, services and domain enums.
7. Confirm how tests and dev services are started in this repository before writing CI scripts.

### 2.2 Decisions to lock without inventing product behavior

| Decision | How to resolve |
|---|---|
| Node/Python/library versions | Inspect manifests/lockfiles, select compatible supported versions and pin them |
| Package manager | Reuse existing lockfile/package manager; do not regenerate unnecessarily |
| Authentication/session mechanism | Choose secure server-side session or token/cookie design; document CSRF, expiry, revocation and refresh behavior |
| Reverse proxy | Choose Nginx or Caddy, not both as a required runtime |
| Forecast default | Seasonal Naive where monthly history qualifies; Moving Average as comparison; validate data sufficiency |
| Region mapping | Preserve the source mapping version and effective period, especially the January 2022 classification change |
| Approval routes | Configure authorized role mapping in workflow settings; do not hard-code a newly invented approver |
| Stock policy | Configure by market/part/warehouse; do not apply historical 40–60 days globally |
| Supplier assessment score | Configurable rubric/weights; do not claim proprietary Toyota scoring |
| Demo seed accounts | Create by seed process; no credentials hard-coded in frontend or committed repository |

Deliver a `DECISIONS.md` or equivalent repository log when choices are finalized.

---

## 3. Week 1 — Discovery and data audit

### 3.1 Confirm requirements and workflow inventory

- Read PRD requirement catalogue and create a requirement-to-screen-to-API-to-test matrix.
- Confirm eight authenticated roles plus public guest (U1–U9 in UFD documentation).
- Confirm role permission matrix and supplier record scope.
- Confirm public routes, protected namespaces and child route mapping from `APP-FLOW.md`.
- Walk through every business workflow in the Complete Flowchart and UFD, including minor controls and exception states.
- Confirm P0/P1 classification against PRD. Record that no P2 functional requirement is currently defined.
- Review design tokens and decide which shared UI primitives need to be implemented first.

### 3.2 Audit source files and their semantics

For every source workbook/document, record:

- Source/document title and file reference.
- Date/snapshot version and checksum.
- Sheet/page inventory.
- Metric name, definition, period, grain, unit and geographic scope.
- Actual/reference/benchmark provenance class.
- Missing, `N/A`, duplicate and revision conventions.
- Region mapping version, including January 2022 change context.
- Any limitation or ambiguity that must be visible in the UI.

### 3.3 Exit criteria

- [ ] Scope and explicit exclusions agreed.
- [ ] Role and permission matrix confirmed.
- [ ] Screen inventory and route map trace to PRD/UFD/Flowchart.
- [ ] Source inventory and metric dictionary drafted.
- [ ] Data provenance rules documented.
- [ ] Open product/technical decisions recorded with owner/status.
- [ ] No unresolved blocking contradiction is hidden in an implementation assumption.

---

## 4. Week 2 — Data preparation and database design

### 4.1 Data ingestion pipeline

Build a deterministic pipeline with these stages:

1. **Receive:** admin upload to private storage; calculate checksum; create import batch.
2. **Inspect:** enumerate workbook sheets, headers, notes, source period and file metadata.
3. **Parse:** read supported sheets into staging rows; preserve raw references.
4. **Map:** map source columns to normalized metric/date/region/unit/period fields.
5. **Validate:** check schema, unit, period, grain, duplicate key, missing/N/A and region mapping.
6. **Reconcile:** compare June 2026 overlapping rows against September 2026 primary snapshot; do not append overlaps as duplicate actuals.
7. **Preview:** accepted/rejected counts, rejection reasons, metric totals and sample rows.
8. **Publish:** require administrator authorization; write normalized facts and lineage; record publish event/audit.
9. **Report:** expose import summary and source lineage.

September 2026 is the primary Toyota workbook in the PRD; June 2026 is a comparison snapshot. Preserve Notes as metadata/source notes. Import OICA into the separate industry benchmark data group (D4).

### 4.2 Data model and schema

Use the DFD's D1–D11 logical store catalogue:

- D1 Identity/RBAC/Sessions
- D2 Source Governance/Import Staging
- D3 Toyota Public Actuals
- D4 Industry Benchmarks
- D5 Master Data/Parameters
- D6 Demand
- D7 Supplier/Procurement
- D8 Production/MRP
- D9 Inventory/Warehouse
- D10 Logistics/Fulfillment
- D11 Workflow/Approvals/Audit/Notifications

Build conceptual ERD and constraints before creating domain migrations. Keep one PostgreSQL database with domain-owned table groups. Avoid a separate database per module.

### 4.3 Data integrity setup

- UUID primary keys and unique business document numbers.
- Foreign keys for real entity relationships.
- Numeric/decimal quantities and explicit units.
- Unique constraints for source natural keys, idempotency keys and relevant document identifiers.
- Immutable append-only inventory movements, workflow events and audit logs.
- Snapshot/version references for source mapping, forecast, BOM, capacity, stock policy, MRP and route scenarios.
- Transactions and row locks/optimistic version checks for inventory quantities and allocations.

### 4.4 Exit criteria — Gate A (Data Ready)

- [ ] Workbook import to staging succeeds.
- [ ] Sheet/column mapping and accepted/rejected row validation are visible.
- [ ] September 2026 normalized facts preserve source, period, grain, unit and region context.
- [ ] June overlap reconciliation does not create duplicate facts.
- [ ] OICA is separate from Toyota actuals.
- [ ] Required lineage is queryable.
- [ ] Provenance values and synthetic flags are enforced.
- [ ] ERD and migrations are reviewed.
- [ ] Test report for ETL reconciliation is green.

Gate A is required before treating Demand and Production public actual views as complete.

---

## 5. Week 3 — Application foundation

### 5.1 Frontend foundation

Implement in this order:

1. App root, global style tokens and typography from `design.md`.
2. Public shell: homepage, About, access information and footer.
3. Authentication pages: login, forgot password, reset password.
4. Protected workspace shell: sidebar, topbar, breadcrumbs and persistent data-trust banner.
5. Role-aware navigation and default overview.
6. Shared UI primitives: button, input, select, date/period filter, table, pagination, badge, tabs, dialog, drawer, toast, empty/error/loading/permission/conflict states.
7. API client and typed frontend domain contracts.
8. Global search, notification and profile shell interactions (complete their P0 behavior, not decorative placeholders).

Every button must navigate, submit, open a valid dialog/menu, or be disabled with a reason. Avoid dead controls.

### 5.2 Backend foundation

Implement:

- FastAPI app structure and `/api/v1` versioned routers.
- Configuration via environment variables.
- Database connection/session and SQLAlchemy base.
- Alembic migrations and startup health checks.
- Auth, secure password hashing, session lifecycle, reset-token lifecycle and rate limiting.
- RBAC and record scope policy services.
- Standard Pydantic request/response schemas and safe error envelope.
- Audit/workflow base services and correlation/request IDs.
- Async Celery + Redis bootstrap, job status model and health checks.
- Private storage adapter for workbook/evidence/POD files.
- Seed process for role accounts and demo master data.

### 5.3 P0 foundation checks

- [ ] Active account logs in; inactive account is denied.
- [ ] Logout revokes session.
- [ ] Password reset token is single-use/expiring and resets active sessions.
- [ ] Role landing/permissions are correct.
- [ ] Supplier scope is enforced in backend.
- [ ] Management/Auditor is read-only.
- [ ] Sensitive action audit is persisted.
- [ ] Global search cannot reveal unauthorized entities.
- [ ] Provenance chips/banner display correct status text.

---

## 6. Weeks 4–5 — Module 1: Demand & Sales Planning

### 6.1 Build sequence: minor to major

**Foundation and read path**
1. Sales Overview page shell and loading/empty/error states.
2. Metric, period grain, date, region, mapping-version and provenance selectors.
3. Apply/Reset, chart/table toggle, tooltip, sorting, pagination, drill-down, refresh and export.
4. Regional Analysis and source mapping warnings.

**Forecast path**
5. Forecast Run list/detail and configuration form.
6. Input data validation, Seasonal Naive and Moving Average baseline calculation.
7. Background job lifecycle where needed; run detail stores immutable input/method/parameter metadata.
8. WAPE/bias calculation and backtest view.
9. Submit/review/approve/reject workflow.

**Dealer order and demand plan path**
10. Synthetic Dealer Order CRUD and item lines.
11. Validation, actor/status/activity and optional recommendation placeholder only if P1 is implemented later.
12. Demand Plan builder from approved forecast and approved dealer orders.
13. Versioning/revision; submit/approve/release; enforce downstream eligibility.

### 6.2 Required business guards

- Annual and monthly grains remain separated.
- Sales, Lexus and electrified metrics are not added together when overlapping.
- Forecast cannot run on invalid/incomparable period data.
- Forecast output is a recommendation, not an autonomous transaction.
- Only approved/released Demand Plan can feed Production Planning.

### 6.3 Exit criteria — Gate B (Demand Approved)

- [ ] Public sales actuals display with correct metric/period/region status.
- [ ] Forecast can be run and reproduced from stored metadata.
- [ ] WAPE and bias formulas are test-covered; insufficient values show `N/A` reason.
- [ ] Dealer Orders are labelled synthetic and saved with actor/status.
- [ ] Demand Plan requires eligible forecast/order references.
- [ ] Approval and release history are persisted.
- [ ] Production cannot consume draft, under-review, approved-but-not-released, rejected or revised demand plans; only `Released to Production` is eligible.

---

## 7. Week 6 — Module 2: Supplier Collaboration & Procurement

### 7.1 Build sequence: minor to major

**Supplier visibility and sustainability**
1. Supplier Directory page, search/filter/sort/pagination and supplier aggregate visual.
2. Separate public aggregate from synthetic supplier master record.
3. Supplier detail, source/status badges and related records.
4. Assessment forms, rubric version, scores, evidence, review history.
5. Finding and Corrective Action lifecycle: assign, due date, response/evidence, review, revision, verify and close.

**Procurement workflow**
6. PR list/detail and create from MRP shortage contract (consume MRP reference even if Production module ships in Week 7; build service contract/fixture now and wire integration later).
7. PR approval/revision/rejection.
8. PO creation from approved PR, line/outstanding quantity and required approval checks.
9. PO send and supplier assignment.
10. Supplier Confirmation view and exception queue.
11. Supplier Portal route scope and confirmation submission.
12. Supplier Receipts progress view linked to GRN; do not create a duplicate physical stock post.

### 7.2 Ownership split

- Procurement manages supplier, assessment/CAPA, PR/PO, confirmation and receipt progress.
- Supplier Portal user confirms the assigned PO and submits corrective-action evidence.
- Warehouse Staff posts physical Goods Receipt (GRN) to the inventory ledger.
- Procurement receipt screens link to the physical GRN and display ordered/confirmed/received/outstanding quantities.

### 7.3 Exit criteria

- [ ] Public SDB25 aggregate and demo suppliers are visibly distinct.
- [ ] Assessment and CAPA are traceable and reviewable.
- [ ] PR links to originating MRP material requirement.
- [ ] PO sending is blocked until configured approvals finish.
- [ ] Supplier Portal cannot cross supplier scope.
- [ ] Confirmation updates projected inbound only.
- [ ] Receipt progress reconciles to one Warehouse GRN transaction.
- [ ] All procurement transactions are synthetic and audited.

---

## 8. Week 7 — Module 3: Production & Material Planning

### 8.1 Build sequence: minor to major

1. Production Overview with historical production actuals and filters.
2. Factory Master and synthetic factory references.
3. Capacity Scenarios with version, effective period, shifts/downtime/units and compare/select controls.
4. Production Plan list/detail; create only from Demand Plan in `Released to Production` state after approval.
5. Rolling three-month horizon, line generation, quantity edit, capacity check, freeze, approval and release.
6. BOM list/detail/editor with revision/effective date/part quantities.
7. MRP run setup, asynchronous worker execution, job status and immutable run snapshot.
8. MRP result detail; show gross/net requirement, stock, confirmed inbound, input versions and `AVAILABLE`/`SHORTAGE`/`ON_ORDER`.
9. Material Shortages filter and create linked PR draft.
10. Production Orders and progress events.
11. Material/capacity release gate and audited override.
12. Material Issue posting and Production Completion receipt-reference handoff to Warehouse; Warehouse GRN posting.

### 8.2 Important state and data rules

- Production plan must reference approved/released demand.
- Freeze edits require authorized exception and reason.
- MRP uses a known BOM revision, stock snapshot, confirmed inbound and parameter version.
- MRP rerun never overwrites old run.
- PO confirmation alone does not count as physical stock; include inbound only according to configured confirmed-inbound rule.
- Production execution posts raw material issue; completion creates a linked finished-goods receipt reference; Warehouse posts the GRN and its corresponding ledger/balance update.

### 8.3 Exit criteria — Gate C (MRP Complete)

- [ ] Production plan can only be created from a Demand Plan in `Released to Production` state after approval.
- [ ] Rolling three-month plan and freeze behavior work.
- [ ] BOM versions remain available and MRP records used revision.
- [ ] MRP outputs three required status classes with full input snapshot.
- [ ] Shortage creates linked PR draft.
- [ ] Production order release guard blocks invalid material/capacity state or requires approved audited override.
- [ ] Material issue/completion services produce correct linked movement.

---

## 9. Week 8 — Module 4: Inventory & Warehouse Control

### 9.1 Build sequence: minor to major

1. Inventory Overview, warehouse/item filters, stock KPIs and page states.
2. Warehouse Master for demo locations.
3. Stock Balances and ledger detail view with links to source transaction.
4. Opening synthetic balances and deterministic seed reconciliation.
5. Goods Receipt forms; source PO, partial quantity and outstanding quantity validation.
6. Goods Issue forms and availability checks.
7. Stock Transfer: draft, approval, dispatch/in-transit and destination receipt.
8. Stock Adjustment request, reason, before/after, approval and reversal behavior.
9. Stock Policy CRUD/version and low-stock/reorder alerts.
10. Reconciliation report between balance and immutable ledger.
11. P1 DoS and Dealer Stock Swap recommendation after P0 stable.

### 9.2 Transaction safety

- GR, GI, transfer, adjustment, production issue/completion and other inventory movements use explicit transactions.
- Balance mutation and corresponding ledger movement commit together or roll back together.
- Use row locks/optimistic version checks to prevent oversubscription.
- Idempotency protects retries.
- Posted movement cannot be edited/deleted.
- Transfer quantity remains in-transit until destination receipt.
- Alerts do not automatically mutate inventory or create PO.

### 9.3 Exit criteria — Gate D (Inventory Reconciled)

- [ ] Opening balance can reconcile to ledger.
- [ ] GRN increments on-hand and decreases outstanding PO quantity once.
- [ ] GI decrements available/on-hand according to configured stock model.
- [ ] Transfer has in-transit state and destination receipt.
- [ ] Adjustment approval/reason/audit work.
- [ ] `OnHand`, `Available`, `Reserved`, `OnOrder`, `InTransit`, `Quarantined` and `Blocked` are not conflated.
- [ ] Production issue reduces raw material; finished-goods on-hand increases only after Warehouse posts the GRN linked to production completion. Production completion alone does not change on-hand stock.
- [ ] Duplicate retries do not add a second movement.

---

## 10. Week 9 — Module 5: Logistics & Fulfillment

### 10.1 Build sequence: minor to major

1. Fulfillment Overview and shipment/exception lists.
2. Finished-goods availability view and allocation builder.
3. Allocation validation and approval; reserve stock atomically.
4. Shipment creation from approved allocation/reservation.
5. Carrier, mode and route scenario selectors; immutable scenario reference.
6. Shipment validation and Ready for Dispatch state.
7. Dispatch transaction and in-transit stock/fulfillment state.
8. Tracking timeline and event transitions.
9. Exception capture and resolution.
10. POD form, received/outstanding quantity reconciliation and partial delivery state.
11. P1 on-time/lead-time KPI and conditional CO2e calculation when data complete.

### 10.2 Scope and business rules

- Route scenario is demo and not live traffic optimization.
- Tracking is manual/simulated event-based and not live GPS/telematics.
- Shipment must link approved allocation and reservation.
- Dispatch cannot exceed reservation/available quantity.
- POD cannot exceed dispatched outstanding quantity.
- Destination dealer stock is updated only if demo dealer inventory is part of the configured data model.

### 10.3 Exit criteria — Gate E (Delivery Completed)

- [ ] Allocation cannot exceed available finished goods.
- [ ] Reservation prevents duplicate allocation.
- [ ] Shipment references approved allocation and reservation.
- [ ] Route/mode scenario version is retained.
- [ ] Dispatch is idempotent and updates in-transit state once.
- [ ] Tracking events are ordered and valid.
- [ ] POD quantity matches delivered/outstanding quantity.
- [ ] Partial delivery and discrepancy state are represented honestly.

---

## 11. Week 10 — Cross-module integration

### 11.1 Connect the end-to-end workflow

Wire and execute the chain in order:

1. Published public facts appear in Demand and Production analytics with correct provenance.
2. Sales Planner creates forecast and synthetic Dealer Order.
3. Demand Plan is approved/released.
4. Production Planner creates production plan from that demand plan.
5. BOM and capacity versions are selected.
6. MRP run calculates requirements.
7. If shortage exists, PR draft is created with the exact MRP requirement reference.
8. Procurement approves PR/PO; Supplier Portal user confirms assigned PO.
9. Warehouse posts physical GRN; projected inbound is converted into on-hand stock only through receipt.
10. Production order passes material/capacity checks, issues raw material and records completion.
11. Finished goods become available inventory.
12. Warehouse posts the finished-goods GRN linked to production completion; Logistics then allocates and reserves eligible finished goods.
13. Shipment is created, route/mode scenario selected and dispatched.
14. Tracking events and POD complete delivery.
15. Related records, notifications, audit and KPI views refresh through persisted records/events.

### 11.2 Integration hardening

- Add correlation IDs across related events and transactions.
- Add idempotency keys/unique constraints to retryable operations.
- Verify transactions and row-lock/version behavior under concurrency.
- Ensure background worker uses domain application services.
- Verify notifications are recipient-scoped and do not block business commits.
- Verify source/transaction provenance flows into reports and exports.
- Verify upstream/downstream detail links and activity views.

### 11.3 Exit criteria

- [ ] One deterministic demo order reaches delivered state.
- [ ] Every stage links to upstream/downstream IDs.
- [ ] Stock/PO/production/shipment quantity reconciliation passes.
- [ ] Audit/workflow events exist for consequential transitions.
- [ ] Retry and partial-processing tests pass.
- [ ] Management/Auditor can review but cannot mutate.

---

## 12. Week 11 — Testing, UAT and defect remediation

### 12.1 Test execution order

1. Lint/format/type checks and migration verification.
2. Backend domain unit tests.
3. Frontend component/interaction tests.
4. ETL parsing, metric grain, source and reconciliation tests.
5. API contract and RBAC/record-scope tests.
6. Transaction integration tests using PostgreSQL and worker dependencies.
7. Playwright smoke tests for public/auth/shared shell.
8. P0 end-to-end demand-to-delivery workflow.
9. PRD UAT-01–UAT-16 by appropriate user roles.
10. Responsive, accessibility and reduced-motion checks.
11. Performance p95 check against PRD target and documented load profile.
12. Backup/restore rehearsal and operations smoke tests.
13. P1 regression only after all P0 release gates pass.

### 12.2 Defect order

1. Unauthorized access, data leakage, incorrect provenance or duplicate/incorrect stock: Critical/Blocker.
2. Failed approval/state gate or broken demand-to-delivery link: Blocker/Major.
3. Incorrect calculations, period grain or source reconciliation: Major.
4. Broken primary action or invalid form recovery: Major.
5. Minor controls, layout, copy and non-blocking visual behavior: Minor.

Do not silence a failing test, remove business validation or loosen permission checks to make a demonstration pass.

### 12.3 Exit criteria

- [ ] Every P0 FR requirement has test evidence.
- [ ] PRD UAT-01–UAT-16 pass or approved exceptions are documented.
- [ ] Critical/Blocker defects are zero.
- [ ] Major defects affecting P0 are zero.
- [ ] Data reconciliation and provenance audits pass.
- [ ] Security/record-scope tests pass.
- [ ] P0 E2E scenario passes from source/import through POD.
- [ ] Test report and issue log are complete.

---

## 13. Week 12 — Deployment and handover

### 13.1 Deployment preparation

- Finalize Docker Compose services for frontend, API, PostgreSQL, Redis, Celery worker and selected reverse proxy.
- Keep development, test and demo environment configuration separate.
- Inject secrets via environment/secret management; never commit `.env` secrets.
- Prepare migration execution and rollback/restore procedure.
- Ensure private source/evidence/POD file storage is permission protected and backed up as needed.
- Prepare seed script for reference/demo master data and role accounts.
- Add API/worker/database health checks and structured logging.
- Verify no demo login secret is embedded in frontend bundle.

### 13.2 Handover package

- Source code and lockfiles.
- Database schema, Alembic migrations, ERD and data dictionary.
- ETL scripts, source inventory and import reconciliation report.
- Synthetic seed scripts and repeatable demo scenario.
- OpenAPI/API reference.
- Automated test suite and final test report.
- UAT evidence and known-issue register.
- Deployment and configuration guide.
- Backup/restore runbook and evidence.
- User guides for each role.
- Final architecture and design documents.

### 13.3 Exit criteria

- [ ] Demo environment deploys from documented instructions.
- [ ] Migrations and seed process succeed on a clean environment.
- [ ] Role logins and supplier scoping work.
- [ ] Core end-to-end demo can be repeated.
- [ ] Backup/restore has been tested.
- [ ] Health checks/logging are operational.
- [ ] User/technical documentation is handed over.

---

## 14. Implementation work packages by technical layer

### 14.1 Frontend

- Keep route components thin; domain UI in `features/<domain>`.
- Reuse design system tokens/components and existing library choices.
- Use typed API/domain contracts, no `any` shortcuts for domain data.
- Keep authoritative quantities, approvals and state calculations on backend.
- Provide loading, empty, validation, no-access, conflict, success, partial and exception states.
- Use server-side pagination/filtering for larger tables.
- Respect accessible labels, keyboard/focus and reduced-motion.
- Never make a button appear functional if no backend action is connected; disable with reason until supported.

### 14.2 Backend

- FastAPI routers are transport only.
- Pydantic validates request/response boundaries.
- Application services orchestrate domain use cases and transactions.
- Domain rules enforce state transitions and quantity constraints.
- Repositories isolate persistence/query details.
- Backend checks permission and record scope per request.
- Return safe API error envelope with request ID.
- Use timezone-aware timestamps and Decimal/Numeric quantities.
- Use worker for imports/forecast/MRP/large exports where heavy.

### 14.3 Database

- All schema changes through Alembic migrations.
- Never edit an already-applied migration; create a new migration.
- Add FK, unique, check constraints and indexes for important paths.
- Use transactions and row locks/optimistic concurrency for stock and allocation.
- Inventory movements/events/audit are append-only.
- Maintain reconciliation path from balance to ledger.
- Avoid hard deletion of referenced business records.

### 14.4 Background jobs

Async candidates in MVP: workbook parsing/validation/reconciliation/publish as appropriate, forecast calculation, MRP run and large report exports. Jobs must:

- Persist job type, request/actor reference, status, started/finished time and safe error summary.
- Be retry-safe/idempotent.
- Reuse domain services and retain provenance/audit context.
- Expose progress/status to the owning UI where needed.
- Never silently replace prior forecast/MRP snapshots.

---

## 15. Feature-to-test delivery checklist

| Workstream | Required primary references | Minimum tests before marking done |
|---|---|---|
| Public/auth/shared shell | PRD §4–5, UFD §3–5, Flowchart §1–3, design | Auth, route, RBAC, UI state, accessible controls |
| Data ingestion | PRD §6.2/§9, DFD P3/D2–D4 | Workbook parsing, source lineage, duplicate reconciliation, provenance, OICA separation |
| Demand | PRD §6.3/§8.1–8.2, DFD P5/D6 | Forecast formulas, periods/grain, dealer synthetic flag, approval guard |
| Procurement | PRD §6.4, DFD P6/D7, Flowchart Module 2 | Assessment/CAPA, MRP-linked PR, PO approval, supplier scope, confirmation vs receipt |
| Production | PRD §6.5/§8.3, DFD P7/D8 | Released-to-production demand guard, freeze, BOM snapshot, MRP, order release, issue/completion |
| Inventory | PRD §6.6/§8.4, DFD P8/D9 | Balance/ledger reconcile, atomic GR/GI, transfer, adjustment approval, idempotency |
| Logistics | PRD §6.7/§8.5, DFD P9/D10 | Allocation, reservation, dispatch, tracking state, POD quantity, partial delivery |
| Workflow/reporting/admin | PRD §6.8/§13–15, DFD P10/P11/D11 | Approval history, audit, notification, traceability, permission/config scope |

---

## 16. Change control and definition of done

### 16.1 Change request procedure

When a new feature or revised business rule is requested:

1. Identify affected PRD requirement(s), role(s), screens and data stores.
2. Classify P0/P1/P2; if new priority is not in PRD, obtain approval.
3. Update PRD first if product scope or business semantics change.
4. Update affected Flowchart, DFD, UFD, Technical Requirements, App Flow, Architecture/design as applicable.
5. Add/modify tests in `TESTING-GUIDE.md` and implementation tasks here.
6. Implement backend invariant before frontend affordance.
7. Run affected tests and regression suite.
8. Record changed documents, migration, test evidence and unresolved risks.

### 16.2 Feature Definition of Done

A feature is done only when:

- [ ] Requirement ID and priority identified.
- [ ] Role/permission and record scope enforced in backend.
- [ ] Route and screen mapped in App Flow/UFD.
- [ ] Data movement/storage follows DFD and Architecture.
- [ ] Provenance and source metadata are correct.
- [ ] Business state/quantity rules are implemented in service/domain layer.
- [ ] Loading/empty/validation/no-access/conflict/success/partial/exception states are handled where relevant.
- [ ] Tests cover success, invalid input, permission denial, concurrency/retry where relevant.
- [ ] Audit/workflow/notification record exists when required.
- [ ] Documentation is updated and no cross-document conflict remains.

### 16.3 MVP Definition of Done

MVP is complete only when all PRD §15.4 criteria and Gates A–E are satisfied. A set of screens that only looks complete, static charts, fake success buttons or disconnected module demos does not qualify as a functioning MVP.

---

**End of document — IMPLEMENTATION.md v1.0**
