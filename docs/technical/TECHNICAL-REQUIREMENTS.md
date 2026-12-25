# SCM NEXUS — TECHNICAL REQUIREMENTS

| Metadata | Value |
|---|---|
| Product | SCM Nexus — Toyota Integrated Supply Chain Management |
| Document | `TECHNICAL-REQUIREMENTS.md` |
| Version | 1.0 |
| Baseline | PRD v1.0 — 1 December 2026 |
| Status | Technical specification baseline for MVP |
| Related artifacts | PRD, UFD, Complete Flowchart, DFD, `ARCHITECTURE.md`, `design.md`, `AI-AGENTS.md`, `APP-FLOW.md`, `TESTING-GUIDE.md`, `IMPLEMENTATION.md` |

> **Product boundary:** SCM Nexus is a conceptual/academic prototype based on public Toyota sources, historical case references, synthetic operational transactions, and industry benchmarks. It is not Toyota's internal system. It must not imply that the application is connected to Toyota internal systems or represents Toyota's live operational performance.

---

## 0. Document purpose and authority

This document converts the approved product scope into testable technical requirements. It defines what the implementation must satisfy across the browser, API, domain services, database, worker, file storage, security and operations.

### 0.1 Source-of-truth hierarchy

1. **PRD** controls product scope, requirement IDs, priority, personas, acceptance criteria and business meaning.
2. **DFD** controls logical data movement, process decomposition, data stores and data contracts.
3. **Complete Flowchart** controls business sequence, decisions and state transitions.
4. **UFD** controls role journeys, screens and user interactions from major to minor controls.
5. **ARCHITECTURE** controls technical topology, domain boundaries and technology decisions.
6. **design.md** controls visual tokens, components, responsive behavior and motion.
7. This document translates the above into verifiable technical constraints. It must not silently alter them.
8. `APP-FLOW.md`, `TESTING-GUIDE.md` and `IMPLEMENTATION.md` operationalize the requirements in this document.
9. `AI-AGENTS.md` defines contributor/agent behavior and must enforce all applicable rules above.

When a conflict is discovered, stop the affected implementation, record the conflict and its impact, resolve it against the higher-authority artifact, then update all affected documents. Do not silently select whichever wording is easiest to implement.

### 0.2 Requirement priority

| Priority | Meaning | Delivery rule |
|---|---|---|
| **P0** | Required for a usable MVP and the core demand-to-delivery chain | Must be implemented and pass its acceptance tests before MVP sign-off |
| **P1** | Important enhancement after the P0 path is stable | Implement only after P0 gates pass; do not block the P0 core unless separately approved |
| **P2** | Future extension not currently defined as a PRD functional requirement | Not part of this MVP; implement only after an approved scope change |
| **UX support** | Minor controls and states needed to operate a feature (filters, sorting, validation, confirmation, loading, empty/error state) | Implement alongside the parent feature; this label does not create a new business capability or change P0/P1 priority |
| **Scope guard** | Explicit limit or prohibition | Must be enforced in UI, API, data model and tests as applicable |

The PRD functional requirement catalogue assigns P0 and P1. It does not define a separate P2 feature set. Therefore no feature in this document is promoted to P2 by assumption.

---

## 1. Product scope and technical boundary

### 1.1 MVP capabilities

The application must provide one integrated web platform with five connected SCM modules:

1. Demand & Sales Planning.
2. Supplier Collaboration & Procurement.
3. Production & Material Planning.
4. Inventory & Warehouse Control.
5. Logistics & Fulfillment.

Cross-cutting capabilities are authentication and role-based access, overview/control tower, approvals, notifications, audit, data ingestion and provenance, master data and parameters, reports, cross-module traceability, and administration.

The core operational path is:

```text
Public Toyota Actuals + Synthetic Dealer Demand
  → Forecast / Demand Plan
  → Approved and Released Demand Plan
  → Production Plan
  → Versioned BOM + Capacity Scenario
  → Reproducible MRP
  → Procurement PR/PO only when shortage exists
  → Supplier Confirmation (projected inbound only)
  → Physical Goods Receipt (posts stock)
  → Production Order / Material Issue / Completion
  → Production Completion Reference → Warehouse GRN → Finished Goods Inventory
  → Allocation + Reservation
  → Shipment + Dispatch
  → Event-based Tracking
  → Proof of Delivery
  → Delivery / KPI / Audit / Traceability
```

Procurement is a conditional branch from an MRP shortage; it is not a mandatory PO stage when materials are already available.

### 1.2 Explicit exclusions

The MVP must not implement or imply:

- Direct integration with Toyota ERP, MES, TMS or DMS.
- Live supplier EDI/API or live supplier transaction feeds.
- Live GPS/telematics, real fleet tracking or live traffic optimization.
- Actual customer personal data or vehicle identification numbers (VINs).
- Actual Toyota supplier contracts, negotiated prices, invoices, payments or accounting.
- Unavailable current Toyota factory/model capacities or real individual supplier/dealer transaction records.
- Complex AI/ML forecasting, autonomous procurement or autonomous production decisions.
- Claims that synthetic records or demo KPIs represent Toyota's actual performance.

A simulated scenario is allowed only when its synthetic/reference status is visible and its rules are documented.

### 1.3 Data sources and provenance baseline

| `data_status` | UI label | Permitted content | Required guard |
|---|---|---|---|
| `REAL_PUBLIC` | `PUBLIC DATA` | Published Toyota facts and aggregates | Retain exact source, metric, period, grain, unit and applicable mapping version |
| `CASE_REFERENCE` | `CASE REFERENCE` | Historical process/parameter from the case paper or reports | Retain year/period, market, source page and limitation; never imply current universal SLA |
| `SYNTHETIC` | `SIMULATED` | Demo supplier, dealer, order, BOM, capacity, PO, stock, production, route, shipment, tracking and POD records | Persist `data_status=SYNTHETIC` and `is_synthetic=true` |
| `INDUSTRY_CONTEXT` | `INDUSTRY BENCHMARK` | OICA and other external industry context | Keep separate from Toyota actuals and exclude from Toyota actual KPI calculations |

A color alone is not a provenance label. Show text in charts, tables, details, dashboards and exports.

---

## 2. Actors, roles and access requirements

### 2.1 Canonical actors

| UFD ID | Role | Primary responsibility | Landing context |
|---|---|---|---|
| U1 | Public Visitor / Guest | Understand the product, data basis and access path | `/` |
| U2 | Regional Sales Planner | Review sales, run forecast, capture dealer demand and submit/approve demand plan according to assigned permission | `/app/overview` |
| U3 | Procurement Staff | Maintain demo suppliers, assessments/CAPA, PR/PO, supplier responses and inbound coordination | `/app/overview` |
| U4 | Production Planner | Create production plan, manage capacity/BOM, run MRP, create and execute production orders | `/app/overview` |
| U5 | Warehouse Staff | Post physical receipts/issues, transfers and adjustments; reconcile inventory | `/app/overview` |
| U6 | Logistics Staff | Allocate finished goods, plan/dispatch shipments, track events and capture POD | `/app/overview` |
| U7 | Supplier Portal User | Respond only to assigned supplier POs and corrective actions | `/supplier/dashboard` |
| U8 | Management / Auditor | Read-only oversight of dashboards, reports, approvals, audit and lineage | `/app/overview` |
| U9 | System Administrator | Manage access, master/configuration data, imports, provenance and audit | `/app/overview` |

UFD identifiers are documentation identifiers, not database role codes. The actual authorization decision must use configured roles, permissions and record scopes.

### 2.2 Permission baseline

`R` = read, `C` = create, `U` = update, `A` = approve/release, `—` = no access. The following matrix is the PRD baseline; backend permissions can be narrower by action and record scope.

| Area | Admin | Sales | Procurement | Production | Warehouse | Logistics | Supplier | Management/Auditor |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Cross-module dashboard | R | R | R | R | R | R | — | R |
| Sales actual / regional | R | R | R | R | — | R | — | R |
| Forecast / demand plan | R | C/U/A | R | R | — | — | — | R |
| Dealer order demo | R | C/U/A | R | R | R | R | — | R |
| Supplier demo / assessment | R/U | R | C/U/A | R | — | — | R limited | R |
| PR / PO | R | R | C/U/A | R | R limited | — | R limited | R |
| Production plan / BOM / MRP | R/U | R | R | C/U/A | R | R | — | R |
| Inventory / warehouse | R/U | R | R | R | C/U/A | R | — | R |
| Allocation / shipment / tracking | R | R | R | R | R | C/U/A | — | R |
| Data import / provenance | C/U/A | R limited | R limited | R limited | R limited | R limited | — | R |
| User / role / configuration | C/U/A | — | — | — | — | — | — | R |
| Audit log | R | R own area | R own area | R own area | R own area | R own area | R limited | R |

### 2.3 Authorization requirements

- Every protected API operation performs backend permission checks.
- Record-level scope is checked in addition to role. Supplier Portal users can only read/change records linked to their authenticated supplier identity.
- Management/Auditor is read-only unless an explicitly configured permission grants a specific exception.
- Hiding a control in the frontend is not authorization.
- An unknown role, inactive account, expired session or missing scope fails closed.
- Approval routes are resolved through configured workflow settings. Do not invent an additional approver role or hard-code one approver identity in a module.
- Separation-of-duties rules, including self-approval prevention where configured, are enforced by backend policy.

---

## 3. Functional requirements and traceability

Requirement IDs below are the PRD IDs and must be retained in issues, tests and release evidence.

### 3.1 Platform and authentication

| ID | Priority | Technical requirement | Verification |
|---|---|---|---|
| FR-PLT-01 | P0 | Login for active admin-created/invited accounts; logout revokes session | Auth integration + E2E |
| FR-PLT-02 | P0 | Backend RBAC and record-scope enforcement | API permission matrix + negative tests |
| FR-PLT-03 | P0 | Role-specific overview cards, attention queue and quick actions | UI role matrix |
| FR-PLT-04 | P0 | Internal notifications for important approval/status changes | Workflow integration test |
| FR-PLT-05 | P0 | Global search only returns entities the current user may access | Search scope security test |
| FR-PLT-06 | P0 | Append-only audit record for sensitive actions with actor/time/action/entity/before-after/request reference | Audit integration test |
| FR-PLT-07 | P0 | Persistent data-status banner/chips on dashboard, details, tables and exports | UI/export provenance test |

### 3.2 Data ingestion, catalogue and provenance

| ID | Priority | Technical requirement | Verification |
|---|---|---|---|
| FR-DATA-01 | P0 | Admin uploads workbook to private staging; persist checksum, uploader, batch, sheets, timestamp and status | Import API + storage test |
| FR-DATA-02 | P0 | Normalize the September 2026 Toyota workbook; map eight data sheets and retain Notes metadata | ETL fixture/reconciliation test |
| FR-DATA-03 | P0 | June 2026 workbook is a comparison snapshot; overlapping periods are not appended as duplicate facts | Snapshot reconciliation test |
| FR-DATA-04 | P0 | Store row-level public source lineage including file, sheet, period, row/column, unit, batch and status | Lineage query test |
| FR-DATA-05 | P0 | Keep four provenance classes distinct | Database + UI + export test |
| FR-DATA-06 | P0 | Validate before publish and expose accepted/rejected rows, errors, duplicates, units, periods and region mapping | Import workflow test |
| FR-DATA-07 | P0 | Import OICA separately and exclude it from Toyota actual KPIs | ETL + report isolation test |
| FR-DATA-08 | P1 | Lineage Explorer traces KPI → fact row → sheet/page → source document | Lineage E2E |
| FR-DATA-09 | P1 | Compare June/September 2026 overlapping snapshots and record selected snapshot decision | Reconciliation UI/API test |

### 3.3 Demand & Sales Planning

| ID | Priority | Technical requirement | Verification |
|---|---|---|---|
| FR-DMD-01 | P0 | Display correct historical grain: annual 2017–2023, monthly 2024–2025 and Jan–Sep 2026 | ETL + UI grain test |
| FR-DMD-02 | P0 | Keep total sales, Lexus sales and electrified sales as distinct measures; avoid double count | Metric aggregation test |
| FR-DMD-03 | P0 | Filter actuals by region and period with provenance | API/UI filter test |
| FR-DMD-04 | P0 | Persist reproducible baseline forecast runs with inputs and parameters | Forecast reproducibility test |
| FR-DMD-05 | P0 | Calculate and disclose WAPE and forecast bias, including insufficient-data behavior | Formula unit test |
| FR-DMD-06 | P0 | Persist synthetic dealer orders/items, status and actor | CRUD/API test |
| FR-DMD-07 | P0 | Review, approve and explicitly release the demand plan; only `Released to Production` plans are eligible for Production | Approval/release workflow guard test |
| FR-DMD-08 | P1 | TOSS-style advisory using history, stock and open orders; user decides | Recommendation explanation test |
| FR-DMD-09 | P1 | Version demand revisions and retain reasons/previous versions | Version/audit test |

### 3.4 Supplier Collaboration & Procurement

| ID | Priority | Technical requirement | Verification |
|---|---|---|---|
| FR-SUP-01 | P0 | Show public supplier aggregates from SDB25 with FY/category scope and source footnote | Provenance/metric test |
| FR-SUP-02 | P0 | Create synthetic suppliers using invented codes and persistent synthetic flag | CRUD/provenance test |
| FR-SUP-03 | P0 | Record assessment rubric, score, reviewer, evidence, period and simulated status | Assessment workflow test |
| FR-SUP-04 | P0 | Create assigned corrective action from finding; verify before closure | CAPA state test |
| FR-SUP-05 | P0 | Create PR from MRP shortage with part, quantity, need-by, plant/warehouse and MRP references | Integration test |
| FR-SUP-06 | P0 | Require configured approvals before PO can be sent | Negative workflow test |
| FR-SUP-07 | P0 | Supplier user confirms only its own PO; confirmation remains synthetic | Supplier-scope test |
| FR-SUP-08 | P0 | Physical supplier receipt processes only outstanding quantity and posts ledger/PO status atomically | Transaction test |
| FR-SUP-09 | P1 | Procurement dashboard shows demo confirmation rate, cycle time, open/overdue PO and on-time receipt | KPI tests |

**Receipt ownership clarification:** Procurement owns PO follow-up, supplier confirmation and expected-inbound reconciliation. Warehouse Staff owns the physical inventory posting for a received consignment through Goods Receipt (GRN). The procurement receipt view may display receipt progress and linked GRN; it must not create a second independent stock posting. Both functions reference the same receipt transaction and outstanding quantity.

### 3.5 Production & Material Planning

| ID | Priority | Technical requirement | Verification |
|---|---|---|---|
| FR-PRD-01 | P0 | Display public production actuals by period/region with `REAL_PUBLIC` | ETL/UI test |
| FR-PRD-02 | P0 | Create factory/capacity scenarios labelled synthetic or case reference | CRUD/provenance test |
| FR-PRD-03 | P0 | Create production plan only from a demand plan that is `Approved` and explicitly `Released to Production`, with matching period/region | Workflow guard test |
| FR-PRD-04 | P0 | Support rolling three-month plan and freeze; override requires authorized action/reason | Plan version/state test |
| FR-PRD-05 | P0 | Maintain demo BOM versions, effective date, item quantity and part link | BOM integrity test |
| FR-PRD-06 | P0 | Run reproducible MRP and classify available/shortage/on-order | MRP unit/integration tests |
| FR-PRD-07 | P0 | Create PR draft from shortage with references to MRP run and requirement | Cross-module test |
| FR-PRD-08 | P0 | Prevent production-order release when material/capacity rules fail unless audited authorized override | Negative/override test |
| FR-PRD-09 | P0 | Production material issue decreases raw material; production completion creates a finished-goods receipt reference and Warehouse GRN posting increases finished goods | Inventory integration test |
| FR-PRD-10 | P1 | Plan-vs-actual only when metric, period, region and grain are comparable | Analytics semantic test |

### 3.6 Inventory & Warehouse Control

| ID | Priority | Technical requirement | Verification |
|---|---|---|---|
| FR-INV-01 | P0 | Stock balance per item/warehouse reconciles to ledger | Reconciliation test |
| FR-INV-02 | P0 | GRN adds stock and Goods Issue reduces stock atomically | Transaction test |
| FR-INV-03 | P0 | Transfer has in-transit state; destination on-hand increases only after destination receipt | Transfer state test |
| FR-INV-04 | P0 | Stock adjustment requires reason/approval and records before/after | Workflow/audit test |
| FR-INV-05 | P0 | Show on-hand, available, reserved, on-order and in-transit separately with formulas | Calculation/UI test |
| FR-INV-06 | P0 | Low-stock/reorder alert uses active policy and never changes stock automatically | Policy test |
| FR-INV-07 | P0 | Check available quantity before reservation/allocation; reject insufficient quantity unless authorized override | Concurrency test |
| FR-INV-08 | P1 | Calculate days of supply with demand rate/period/source | DoS formula test |
| FR-INV-09 | P1 | Generate dealer stock-swap recommendation; acceptance creates a transfer draft, never auto-transfer | Recommendation test |

### 3.7 Logistics & Fulfillment

| ID | Priority | Technical requirement | Verification |
|---|---|---|---|
| FR-LOG-01 | P0 | Allocation cannot exceed available finished goods | Allocation/concurrency test |
| FR-LOG-02 | P0 | Shipment items reference approved allocation and reservation | Referential integrity test |
| FR-LOG-03 | P0 | Persist selectable route/mode demo scenario and its input version | Route snapshot test |
| FR-LOG-04 | P0 | Persist ordered tracking events and validate allowed state transitions | State machine test |
| FR-LOG-05 | P0 | Valid POD reconciles delivered quantity and outstanding shipment quantity | POD test |
| FR-LOG-06 | P0 | Dispatch moves stock to in-transit/fulfillment state per selected inventory model; POD updates demo dealer stock only if that stock is managed | Inventory/logistics integration test |
| FR-LOG-07 | P1 | Calculate on-time delivery and lead time only for complete eligible timestamps | KPI test |
| FR-LOG-08 | P1 | Estimate CO2e only when distance, mode, load and emission factor exist; otherwise `N/A` | Null/availability test |

### 3.8 Workflow, approval, event and traceability

| ID | Priority | Technical requirement | Verification |
|---|---|---|---|
| FR-WF-01 | P0 | Central approval inbox filtered by role and record scope | Approval query test |
| FR-WF-02 | P0 | Approve/reject/revise records actor, timestamp, comment and entity reference; rejection requires reason | Workflow test |
| FR-WF-03 | P0 | Main workflow events contain entity, old/new status, actor, timestamp and correlation ID | Event contract test |
| FR-WF-04 | P0 | Detail views link upstream/downstream demand, plan, MRP, PO, receipt, inventory, shipment and POD records | Traceability E2E |
| FR-WF-05 | P0 | Important events/mutations are idempotent; retry does not duplicate records/movements/events | Retry tests |
| FR-WF-06 | P1 | Provide full end-to-end timeline for eligible demand/order | Timeline test |

---

## 4. Screen and route requirements

The PRD defines route namespaces and pages, not every concrete child slug. `APP-FLOW.md` provides a canonical child-route convention beneath those namespaces. Route aliases or a different existing repository convention are acceptable only when they preserve the same page identity, access rules and navigation behavior.

| Area | Namespace from PRD | Required screen groups |
|---|---|---|
| Public | `/`, `/about`, `/login`, `/forgot-password`, `/reset-password`, `/access` | Homepage, About, access information and account recovery |
| Overview | `/app/overview` | Control Tower, role attention queue, recent activity |
| Demand | `/app/demand/*` | Sales Overview, Regional Analysis, Forecast Runs/Detail, Dealer Orders, Demand Plans |
| Procurement | `/app/procurement/*` | Supplier Directory/Detail, Assessment, Corrective Actions, PR, PO/Detail, Confirmations, Supplier Receipt Progress (read-only) |
| Production | `/app/production/*` | Production Overview, Factory Master, Capacity Scenarios, Plans/Detail, BOM, MRP Runs, Shortages, Production Orders/Progress |
| Inventory | `/app/inventory/*` | Inventory Overview, Warehouse Master, Balances, Ledger, GR, GI, Transfers, Policies, Alerts, Dealer Stock Swap |
| Logistics | `/app/logistics/*` | Fulfillment Overview, Allocation, Shipment Plans/Detail, Route Scenarios, Tracking Timeline, POD |
| Reports | `/app/reports/*` | Demand, Procurement, Production, Inventory, Logistics, Traceability, OICA Benchmark |
| Approvals | `/app/approvals` | Pending approvals and approval history |
| Data | `/app/data/*` | Source Catalog, Import Center/Detail, Data Quality, Lineage Explorer, Parameter Catalog |
| Administration | `/app/admin/*` | Users, Roles, Permissions, Master Data, Workflow Settings, Audit Logs, System Settings |
| Supplier Portal | `/supplier/*` | Supplier Dashboard, Assigned POs, PO Confirmation, Corrective Actions, Profile |

All screens must apply the shared UI behavior requirements in `design.md` and the common minor-control behavior in `APP-FLOW.md`.

---

## 5. Business rules and state constraints

### 5.1 Demand and forecast

- Historical grain must be preserved: annual 2017–2023; monthly 2024–2025 and January–September 2026. Do not merge annual and monthly values into one homogeneous series.
- Toyota sales (including Lexus), Lexus sales and electrified sales must not be double-counted.
- Forecast is decision support, not an autonomous order or production command.
- MVP baseline methods are Seasonal Naive and Moving Average as configured by the PRD/UFD. Persist method, parameters, input range, metric, region, data version, generated time and actor.
- WAPE and bias must disclose formula, eligible range and `N/A` reason where denominator/data is insufficient.
- Only an approved and released Demand Plan can feed a Production Plan.

### 5.2 Demand-plan versions and production planning

- Production plans retain version history; approval/release snapshots are never overwritten.
- A rolling three-month horizon is supported.
- A frozen period cannot be modified without permission, reason and audit/workflow record.
- Capacity scenario and BOM versions used by an MRP/production order must be retained.

### 5.3 MRP

For each production plan line and BOM component:

```text
GrossRequirement = PlannedProductionQty × BOMQtyPerUnit
NetRequirement = max(0, GrossRequirement + SafetyStock - AvailableStock - ConfirmedInbound)
AvailableStock = OnHand - Reserved - Quarantined - Blocked
```

- Confirmed inbound is included only when the PO/confirmation/ETA satisfies configured policy. An unconfirmed PO is not automatically certain inbound.
- Optional scrap/yield, MOQ, lot-size and lead-time rules apply only when a configured source/parameter exists.
- Classification values are exactly `AVAILABLE`, `SHORTAGE`, `ON_ORDER`.
- The MRP run is an immutable snapshot. A changed BOM, stock, inbound or parameter input requires a new run.
- A PR draft from shortage retains the MRP run and material requirement references.

### 5.4 Inventory and transfers

```text
Available = OnHand - Reserved - Quarantined - Blocked
DaysOfSupply = AvailableStock / AverageDailyDemand
```

- `AverageDailyDemand` must carry a defined source, selected period and unit. If zero/insufficient, DoS is `N/A`, not infinity or an invented value.
- All stock-changing operations append an inventory movement and update the balance in one database transaction.
- No direct edit/delete of a posted movement; correction uses reversal or adjustment.
- A reservation reduces available quantity and must prevent double allocation.
- Stock in transfer is in-transit, not destination on-hand until receipt.
- Low-stock/reorder alerts are recommendations and never create PO or stock movements automatically.
- Dealer stock swap is P1, recommendation-first; acceptance makes a transfer draft only.

### 5.5 Procurement and receipt distinction

- PR/PO created due to shortage retains source shortage references.
- PO send is blocked until all configured approvals are complete.
- Supplier confirmation changes projected inbound, not physical on-hand stock.
- Supplier Portal record visibility is supplier-scoped.
- A physical warehouse GRN is the only supplier receipt operation that posts on-hand stock. The receipt can be partial and may not exceed the outstanding PO quantity.
- Procurement's supplier receipt view must read/link the GRN progress rather than post a duplicate receipt.

### 5.6 Production execution

- Production order release validates material and capacity; override requires permission, reason and audit record.
- Material issue reduces raw-material inventory.
- Production completion creates a linked finished-goods receipt reference; Warehouse Staff posts the GRN that increases finished-goods on-hand inventory. Production service must not post a duplicate receipt.
- Material issue is posted against the production order; finished-goods receipt is posted by Warehouse against the completion reference. Each inventory posting is atomic with its ledger/balance update; the cross-role handoff remains traceable.

### 5.7 Allocation, shipment, tracking and POD

- Allocation is limited to eligible available finished goods.
- Shipment items must trace to approved allocation and reservation.
- Dispatch validates quantity, shipment readiness and inventory reservation; retry cannot dispatch twice.
- Tracking uses ordered manual/simulated events, not live GPS.
- Only valid state transitions can be appended.
- POD received quantity cannot exceed dispatched outstanding quantity. Partial delivery leaves a valid outstanding quantity/exception state as defined by the flowchart.
- If dealer demo inventory is managed, POD updates that destination balance once; do not create destination stock when the model does not manage dealer inventory.
- Delivery and transport KPI require complete source timestamps/inputs.

### 5.8 Approvals, events and audit

- Every approval decision records actor, time, decision, comment and target entity.
- Rejection, revision request, override, cancellation, stock adjustment, frozen-period change and controlled administrative changes require a reason where defined.
- Consequential state transitions write workflow events and audit evidence.
- Audit logs and workflow events are append-only.
- Notification failure must not reverse an otherwise valid committed business transaction.
- Event consumers and mutation endpoints must be idempotent.

---

## 6. Data architecture and storage constraints

### 6.1 Logical data stores

The logical D1–D11 catalogue is identical to the DFD and Architecture. These are domain ownership groups in one PostgreSQL database, not eleven databases.

| Store | Owner domain | Principal content |
|---|---|---|
| D1 | Identity and Access | Users, roles, permissions, assignments, sessions/revocations |
| D2 | Source Governance | Source documents, import batches/rows, data quality, reconciliation, lineage |
| D3 | Toyota Public Actuals | Public sales, production, exports, Lexus/electrified and allowed public aggregates |
| D4 | Industry Benchmarks | OICA and other industry facts, separate from D3 |
| D5 | Master Data and Parameters | Countries, regions/mapping versions, periods, factories, models, parts, demo suppliers/dealers/warehouses/carriers and parameter versions |
| D6 | Demand | Forecast runs/values, demo dealer orders/lines, demand plans/lines |
| D7 | Supplier and Procurement | Supplier assessments/items, corrective actions, PR/lines, PO/lines, confirmations, receipt references |
| D8 | Production and MRP | Capacity scenarios, production plans/lines, BOM, MRP runs/requirements, production orders/progress |
| D9 | Inventory | Balances, immutable movements, GR/GI, reservations, transfers, policies and alerts |
| D10 | Logistics | Allocation plans/lines, route scenarios, shipments/items, tracking events and POD |
| D11 | Workflow and Governance | Approvals/actions, workflow events, audit logs and notifications |

### 6.2 Core technical data requirements

- Use stable primary keys and readable unique document numbers for operational documents.
- Use foreign keys for relationships, unique constraints for source natural keys, and database-enforced idempotency constraints for retryable mutations.
- Use `NUMERIC/DECIMAL` for quantities and rates; do not use binary floating point for authoritative stock/quantity arithmetic.
- Store timestamps timezone-aware; render locale/timezone in the client.
- Store unit, period, period grain/type and metric code with fact values.
- Version source mappings, region mappings, forecast inputs, BOM, capacity, stock policy, route scenario and MRP inputs.
- Avoid hard-deleting referenced operational records. Use cancel/void/reversal with reason and audit.
- Keep raw source files in private storage and staging/normalized facts in PostgreSQL.
- PostgreSQL is the system of record. Redis is a broker/cache, never the business ledger.

### 6.3 Required provenance envelope

Where applicable, store:

```text
source_file / source_document_code
source_sheet_or_page
source_row_reference / source_column_reference
source_period / period_grain / period_type
metric_code / unit
import_batch_id / checksum
extracted_at / imported_at
data_status / is_synthetic
region_mapping_version
```

For synthetic records, additionally preserve creator, created time, scenario ID and upstream entity references. Do not attach fabricated source rows to synthetic transactions.

---

## 7. API and integration requirements

### 7.1 API baseline

- REST JSON API under `/api/v1`.
- Frontend communicates with FastAPI only; it never connects directly to PostgreSQL or Redis.
- Router handles HTTP transport, Pydantic handles request/response validation, application services coordinate use cases, domain logic enforces invariants, repositories handle persistence.
- Every mutation validates actor, permission, record scope, status transition, quantity and idempotency before commit.
- Long-running imports, forecast, MRP and large exports return an accepted job reference and are handled asynchronously.
- API contract documents must be generated/maintained with OpenAPI.

### 7.2 Logical endpoint groups

| Endpoint group | Responsibility |
|---|---|
| `/api/v1/auth/*` | Login, logout, password reset, current user/session |
| `/api/v1/users/*`, `/roles/*`, `/permissions/*` | Access administration |
| `/api/v1/overview/*` | Role-specific overview and attention queue |
| `/api/v1/demand/*` | Sales queries, forecasts, dealer orders and demand plans |
| `/api/v1/procurement/*` | Suppliers, assessment, CAPA, PR/PO, confirmation and receipt view |
| `/api/v1/production/*` | Factory, capacity, plans, BOM, MRP, shortage and production orders |
| `/api/v1/inventory/*` | Warehouse, balances, ledger, GR, issue, transfer, adjustment and policy |
| `/api/v1/logistics/*` | Allocation, route, shipment, tracking and POD |
| `/api/v1/approvals/*` | Pending approvals, decisions and history |
| `/api/v1/data/sources/*` | Source catalogue |
| `/api/v1/data/imports/*` | Upload, validation, reconciliation, publish and job status |
| `/api/v1/data/quality/*` | Data quality issues |
| `/api/v1/data/lineage/*` | Provenance queries |
| `/api/v1/reports/*` | KPI, reports and exports |
| `/api/v1/admin/*` | Master data, workflow and system settings |
| `/api/v1/notifications/*` | In-app notification lifecycle |

These are logical endpoint groups. Exact resource paths and payloads are finalized per use case and must not contradict the business contracts here or in the DFD.

### 7.3 HTTP and error semantics

| Status | Use |
|---|---|
| `200` | Successful read/update |
| `201` | Resource created |
| `202` | Async job accepted |
| `204` | Successful no-content response |
| `400` | Malformed request |
| `401` | Missing/invalid authentication |
| `403` | Authenticated but unauthorized/out of scope |
| `404` | Resource unavailable/not found within permitted scope |
| `409` | State/concurrency/idempotency conflict |
| `422` | Field/domain validation error |
| `429` | Rate limited |
| `500` | Generic internal error with request ID; no stack trace to client |

Error envelope baseline:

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

### 7.4 Cross-module event envelope

Business events must include at least:

```text
event_id, event_type, aggregate_type, aggregate_id,
previous_status, new_status, actor_id, occurred_at,
correlation_id, schema_version, payload
```

Events are persisted and traceable. Prefer a transactional outbox or an equivalent reliable commit/publish pattern where cross-process delivery is needed. Consumers must be idempotent.

---

## 8. Technology, runtime and deployment constraints

### 8.1 Approved baseline

| Layer | Baseline |
|---|---|
| Frontend | Next.js App Router + TypeScript |
| UI styling | Tailwind CSS + existing reusable accessible UI primitives |
| Small UI transitions | Motion |
| Public landing storytelling | GSAP + ScrollTrigger, selectively |
| Smooth scroll | Lenis only on public landing pages |
| Charts | Recharts |
| API/backend | FastAPI + Python |
| Validation | Pydantic |
| ORM | SQLAlchemy |
| Migrations | Alembic |
| Database | PostgreSQL |
| Background jobs | Celery + Redis |
| File storage | Private local volume behind a storage abstraction for MVP |
| Deployment | Docker Compose |
| Reverse proxy | Nginx or Caddy; select one in deployment design and document the decision |
| Tests | Pytest, frontend tests and Playwright E2E |

React Hook Form + Zod and TanStack Query are recommended in Architecture, not mandatory if the repository already has equivalent libraries. Inspect existing manifests/lockfiles before adding dependencies. Do not add microservices, Kubernetes, Kafka, GraphQL, another ORM or another chart library without an approved architecture decision.

### 8.2 Runtime constraints

- The target topology is a modular monolith plus asynchronous worker.
- PostgreSQL is the authoritative state store.
- Worker tasks must call the same domain/application services and preserve authorization context, audit and lineage rules; workers must not bypass business invariants.
- Redis is limited to broker/cache use.
- Private file storage is used for source workbooks, evidence and optional POD attachments; public access is denied by default.
- Separate development, test and demo configuration. Secrets are environment-injected and never committed.

### 8.3 Version policy

The uploaded baseline documents do not lock exact Node.js, Python, PostgreSQL, Redis, Celery or package versions. At implementation start:
1. Inspect existing package manifests, lockfiles, `pyproject.toml`/requirements and container images.
2. Retain compatible repository versions where possible.
3. Choose supported versions compatible with the selected library versions.
4. Pin exact versions in manifests/images and commit lockfiles.
5. Record the decision in the repository README or deployment guide.

Do not fabricate version numbers in this requirements document.

---

## 9. Non-functional requirements

| ID | Area | Requirement | Verification evidence |
|---|---|---|---|
| NFR-01 | Performance | Common application API target p95 ≤ 2.5 seconds under agreed MVP load; heavy aggregations may be jobs/cache | Load/performance report |
| NFR-02 | Data volume | Tables/charts use pagination/aggregation; raw full datasets are not sent to browser | API/UI payload inspection |
| NFR-03 | Reliability | Multi-table mutations use DB transactions and roll back on failure | Failure-injection tests |
| NFR-04 | Consistency | Balance changes arise only from valid inventory movements/source transactions | Reconciliation test |
| NFR-05 | Security | Strong password hashing, RBAC, secure session handling, rate limiting, CSRF protection appropriate to auth design, validation and secret management | Security checklist/tests |
| NFR-06 | Authorization | Supplier Portal is supplier-scoped; Management/Auditor is read-only | Permission/scope tests |
| NFR-07 | Auditability | Approval/rejection/release, import publish, stock adjustment, user/role update and key transitions are audited | Audit completeness test |
| NFR-08 | Data integrity | No duplicate public fact for same key/period/region/source version without explicit revision/duplicate handling | ETL/database test |
| NFR-09 | Provenance | Actual/reference/synthetic/benchmark values always retain data status and source context | Data lineage test |
| NFR-10 | Accessibility | Forms, tables, navigation, dialogs and charts support keyboard/focus/labels | Accessibility audit |
| NFR-11 | Responsive | Usable on desktop/tablet/mobile; data clarity takes precedence over decorative layout | Responsive test |
| NFR-12 | Maintainability | Domain modules, schemas, services and API contracts are separated and tested | Code review/architecture check |
| NFR-13 | Observability | API and worker structured logs, request ID, correlation ID, error tracking and health checks | Ops verification |
| NFR-14 | Backup | PostgreSQL backup schedule and restore procedure are tested before handover | Restore evidence |
| NFR-15 | Deployment | Dev/test/demo use separate configuration; no secrets in source | Deployment/security review |

---

## 10. Acceptance gates and delivery criteria

| Gate | Required condition | Unblocks |
|---|---|---|
| A — Data Ready | Source files imported; units, period grain, region mapping, provenance, lineage and reconciliation validate | Demand and public production analytics |
| B — Demand Released | Forecast and synthetic dealer order can be reviewed; demand plan is approved and explicitly released to production | Production plan |
| C — MRP Complete | Production Plan based on a `Released to Production` demand plan + BOM + capacity/stock inputs produces immutable MRP with available/shortage/on-order | PR/PO and production order workflow |
| D — Inventory Reconciled | Warehouse supplier GRN increases raw stock; production issue decreases raw stock; production completion creates a finished-goods receipt reference and Warehouse GRN increases finished stock; ledger reconciles | Fulfillment allocation |
| E — Delivery Completed | Allocation, shipment, valid tracking and POD complete with correct quantities and references | Delivery KPI/end-to-end sign-off |

MVP DoD must satisfy PRD §15.4: public data imported/traceable; all five modules accessible by role; demand-to-delivery complete; synthetic values labelled; documented KPI; workflow/approval/audit functioning; test/UAT and technical documentation available; backup/restore tested.

---

## 11. Decisions deliberately left configurable

The PRD leaves several values configurable or to be decided during the relevant implementation phase. Do not invent global defaults.

| Decision | Baseline handling |
|---|---|
| Demo accounts | Seed accounts per role; credentials are environment/seed managed and not hard-coded in frontend |
| Region/factory mapping | Preserve source region mapping versions; factory capacity remains demo/reference, not an actual Toyota capacity claim |
| Forecast default | Seasonal Naive when monthly history qualifies; Moving Average as comparison; validate data sufficiency |
| Stock policy | Configurable per market/part/warehouse; do not apply historical 40–60 stock-days globally |
| Supplier assessment score | Configurable rubric/weights; do not claim proprietary Toyota scoring weights |
| Supplier/PO price | No actual commercial price/contract; optional demo values are excluded from finance reporting |
| Transport emissions | Calculate only with valid distance, mode, load and factor; otherwise `N/A` |
| Tracking | Manual/simulated events only; no live GPS |
| Public registration | Disabled; admin-created or invitation-based accounts only |
| Reverse proxy | Choose Nginx or Caddy during deployment planning; not both as mandatory components |
| Runtime/package versions | Inspect repository and pin tested compatible versions |

---

## 12. Traceability map

| Technical area | Primary source | Implementation detail | Test detail |
|---|---|---|---|
| Role and screen navigation | PRD §4–5, UFD §1–17, Flowchart §2–4 | `APP-FLOW.md` | `TESTING-GUIDE.md` role navigation cases |
| Data import/provenance | PRD §6.2/§9, DFD P3/D2–D4 | Architecture data ingestion/provenance domains | ETL + lineage tests |
| Demand and forecast | PRD §6.3/§8.1–8.2, DFD P5, Flowchart Module 1 | Demand services and forecast worker | Formula/reproducibility tests |
| Procurement | PRD §6.4, DFD P6/D7, Flowchart Module 2 | Procurement service and supplier-scoped portal | PO approval/confirmation/receipt tests |
| Production/MRP | PRD §6.5/§8.3, DFD P7/D8 | Production/MRP services and worker | MRP, release guard, issue/completion tests |
| Inventory | PRD §6.6/§8.4, DFD P8/D9 | Inventory ledger and transactional posting | Balance reconciliation/concurrency tests |
| Logistics | PRD §6.7/§8.5, DFD P9/D10 | Allocation/shipment/tracking/POD services | Quantity/state/idempotency tests |
| Workflow/governance | PRD §6.8, DFD P10/D11 | Workflow, audit and notification domains | Approval/audit/outbox tests |
| UI behavior | `design.md`, UFD, Flowchart button inventory | Shared UI system and routes | Accessibility/UI state tests |

---

**End of document — TECHNICAL-REQUIREMENTS.md v1.0**
