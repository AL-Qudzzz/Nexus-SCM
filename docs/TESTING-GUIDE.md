# SCM NEXUS — TESTING GUIDE

| Metadata | Value |
|---|---|
| Product | SCM Nexus — Toyota Integrated Supply Chain Management |
| Document | `TESTING-GUIDE.md` |
| Version | 1.0 |
| Baseline | PRD v1.0 — 1 December 2026 |
| Status | MVP test strategy, test catalogue and release quality gates |
| Related artifacts | PRD, UFD, Complete Flowchart, DFD, `TECHNICAL-REQUIREMENTS.md`, `APP-FLOW.md`, `ARCHITECTURE.md`, `AI-AGENTS.md`, `design.md`, `IMPLEMENTATION.md` |

> **Test-data rule:** SCM Nexus is a conceptual/academic prototype. Public Toyota facts, historical case references, synthetic transactions and industry benchmarks must remain distinct in fixtures, database state, screenshots, test reports and exports. Never use test results to claim Toyota's actual operational performance.

---

## 0. Purpose and quality principles

This guide defines the test approach for verifying that SCM Nexus is usable, secure, auditable, traceable and consistent across its five modules. Test the complete user journey from minor interface controls through major business transactions and cross-module handoffs.

### 0.1 Test objectives

1. Verify every P0 PRD requirement and its acceptance criteria.
2. Prove P0 demand-to-delivery flow works end to end.
3. Prove role permissions and record scope are enforced in backend APIs, not only in menus.
4. Prove inventory and fulfillment quantities remain consistent under retries, partial completion and concurrent requests.
5. Prove source facts preserve period, grain, unit, provenance and lineage.
6. Verify P1 behavior after P0 gates pass.
7. Verify responsive/accessibility behavior and failure states defined in UFD, Flowchart and design system.

### 0.2 Priority and severity

| Classification | Meaning |
|---|---|
| P0 test | Verifies a P0 product capability; must pass before MVP acceptance |
| P1 test | Verifies a P1 enhancement; run after P0 is stable |
| P2 | No P2 feature is defined in current PRD functional requirements; not in MVP test scope unless approved |
| Blocker | Prevents sign-in, critical data integrity, authorization, or completion of core transaction chain |
| Critical | Allows unauthorized/duplicate/incorrect stock or business state; release blocker |
| Major | Required feature unusable or materially incorrect with no safe workaround |
| Minor | Non-critical control, copy, spacing or low-impact rendering defect |

UX support controls inherit the priority of their parent capability. A filter on a P0 page is tested as part of that P0 page, not as a new feature.

### 0.3 Test layers

| Layer | Purpose | Primary tooling baseline |
|---|---|---|
| Static checks | Formatting, lint, type safety and dependency/config checks | Existing repository scripts |
| Unit | Formula, validator, state rule, permission policy and mapper | Pytest / frontend unit test framework already in repo |
| Integration | Services with real test database and transaction boundaries | Pytest + PostgreSQL test database |
| ETL/data quality | Workbook parsing, mapping, duplicate/reconciliation and lineage | Pytest fixtures and expected totals |
| API contract | Request/response schema, status, auth, scope, idempotency | FastAPI test client / API contract tooling |
| UI/component | Minor controls, forms, tables, keyboard/focus and state rendering | Existing frontend test tooling |
| E2E | Real role journey across screens and API | Playwright |
| UAT | Business acceptance by each actor | Role-based scripted scenarios and evidence |
| Operations | Container health, logs, backup/restore and deployment | Docker Compose and runbook checks |

---

## 1. Test environment and test data

### 1.1 Environment separation

- Unit tests use isolated deterministic data.
- Integration/API tests use a dedicated PostgreSQL test database and private test storage.
- E2E uses a dedicated test/demo environment with resettable seeded users and synthetic records.
- Never point automated mutation tests at real production data.
- Secrets and test credentials come from environment/secret configuration, never checked-in source.
- Jobs/worker execution is enabled in integration tests where required; use deterministic task execution for unit tests.

### 1.2 Test account matrix

| Account fixture | Role | Required test scope |
|---|---|---|
| `admin_test` | System Administrator | All permitted admin, source import, master/config and audit functions |
| `sales_test` | Regional Sales Planner | Demand screens and assigned read access elsewhere |
| `procurement_test` | Procurement Staff | Supplier/assessment/CAPA/PR/PO/confirmation and receipt visibility |
| `production_test` | Production Planner | Production plans, BOM, MRP and production orders |
| `warehouse_test` | Warehouse Staff | Warehouses, balances, ledger, GR/GI/transfers/adjustment |
| `logistics_test` | Logistics Staff | Allocation, shipment, route, tracking and POD |
| `supplier_a_test` | Supplier Portal User for supplier A | Only supplier A PO/CAPA scope |
| `supplier_b_test` | Supplier Portal User for supplier B | Only supplier B PO/CAPA scope; used for cross-supplier negative tests |
| `auditor_test` | Management / Auditor | Read-only oversight and permitted records |
| `guest_test` | Unauthenticated visitor | Public routes only |

Account names are test fixture aliases, not actual seeded credentials. The seed mechanism must provide disposable test credentials securely.

### 1.3 Minimum synthetic fixture set

Prepare deterministic fixture data:

- Public data: annual 2017–2023 and monthly 2024–2025 plus Jan–Sep 2026, with source rows, periods, units and region mapping versions.
- June 2026 and September 2026 overlapping workbook snapshots to test reconciliation without duplicate append.
- Separate sales, Lexus sales, electrified sales, production, exports and OICA benchmark facts.
- Demo regions/factory, model/variant, parts, supplier A/B, supplier-part links, warehouse A/B, dealer A/B, carrier and route scenarios.
- Approved and rejected demand plans, active/inactive BOM versions, capacity scenarios and stock policy versions.
- Material cases that produce `AVAILABLE`, `SHORTAGE` and `ON_ORDER` outcomes.
- PO with full and partial supplier confirmation; PO with no confirmation; partial and complete GRN cases.
- Inventory balances with on-hand, reserved, quarantined, blocked and in-transit quantities.
- Production order with material/capacity pass; production order blocked until override; raw material issue, completion receipt reference and Warehouse finished-goods GRN fixtures.
- Allocation with sufficient and insufficient stock; shipment with complete and partial POD; invalid tracking-state event.
- Every synthetic fixture must have `data_status=SYNTHETIC` and `is_synthetic=true`.

### 1.4 Expected test data discipline

- Do not derive individual supplier/dealer transactions from public aggregate statistics.
- Do not label any synthetic fixture `REAL_PUBLIC`.
- Do not mix OICA and Toyota actuals in a single actual KPI.
- Historical `CASE_REFERENCE` parameters must retain date, market, source page and limitation.
- Keep test inputs, expected outputs and random seeds fixed for reproducible runs.

---

## 2. Requirement coverage matrix

The following mapping must be maintained as code and tests evolve. PRD requirement IDs are the canonical traceability identifiers.

| PRD requirement ID | Priority | Primary verification |
|---|---|---|
| FR-PLT-01 | P0 | UAT-01; authentication/session tests |
| FR-PLT-02 | P0 | SEC-01–SEC-10; UAT-02 |
| FR-PLT-03 | P0 | UI-ROLE-01; role landing/quick-action matrix |
| FR-PLT-04 | P0 | IT-WF-01/02; UI-NOTIF-01 |
| FR-PLT-05 | P0 | SEC-11/12; UI-SEARCH-01 |
| FR-PLT-06 | P0 | IT-WF-01; audit completeness check |
| FR-PLT-07 | P0 | UT-SH-04/05/06; UI-PROV-01; export provenance check |
| FR-DATA-01 | P0 | IT-DATA-01 |
| FR-DATA-02 | P0 | IT-DATA-01 |
| FR-DATA-03 | P0 | IT-DATA-02; UAT-04 |
| FR-DATA-04 | P0 | IT-DATA-01; UAT-14 core lineage fields |
| FR-DATA-05 | P0 | UT-SH-04/05; IT-DATA-04 |
| FR-DATA-06 | P0 | IT-DATA-03 |
| FR-DATA-07 | P0 | IT-DATA-04 |
| FR-DATA-08 | P1 | P1-DATA-01 |
| FR-DATA-09 | P1 | P1-DATA-02 |
| FR-DMD-01 | P0 | UAT-05; ETL period-grain checks |
| FR-DMD-02 | P0 | UT-DMD-08 |
| FR-DMD-03 | P0 | UAT-05; UI filter tests |
| FR-DMD-04 | P0 | IT-DMD-01; UT-DMD-01–04 |
| FR-DMD-05 | P0 | UT-DMD-05–07 |
| FR-DMD-06 | P0 | UAT-06; synthetic CRUD/provenance test |
| FR-DMD-07 | P0 | IT-DMD-02; UAT-06 |
| FR-DMD-08 | P1 | P1-DMD-01; IT-P1-01 |
| FR-DMD-09 | P1 | P1-DMD-02 |
| FR-SUP-01 | P0 | Supplier aggregate source/metric test |
| FR-SUP-02 | P0 | Synthetic supplier CRUD/provenance test |
| FR-SUP-03 | P0 | Assessment integration/state test |
| FR-SUP-04 | P0 | CAPA state/evidence/review test; E2E-SUP-01 |
| FR-SUP-05 | P0 | IT-SUP-01; UAT-08 |
| FR-SUP-06 | P0 | IT-SUP-02; UAT-08 |
| FR-SUP-07 | P0 | IT-SUP-03/04; UAT-09; SEC-03/04 |
| FR-SUP-08 | P0 | IT-INV-01/02; UAT-10 |
| FR-SUP-09 | P1 | Procurement KPI regression from demo transactions |
| FR-PRD-01 | P0 | Production actual data/grain/provenance test |
| FR-PRD-02 | P0 | Capacity scenario CRUD/provenance test |
| FR-PRD-03 | P0 | UT-PRD-07; UAT-07 |
| FR-PRD-04 | P0 | UT-PRD-08; freeze/version integration test |
| FR-PRD-05 | P0 | UT-PRD-06; BOM version/integrity test |
| FR-PRD-06 | P0 | UT-PRD-01–06; UAT-07 |
| FR-PRD-07 | P0 | IT-SUP-01; UAT-08 |
| FR-PRD-08 | P0 | UT-PRD-09/10; production release integration test |
| FR-PRD-09 | P0 | IT-PRD-01; UAT-11 |
| FR-PRD-10 | P1 | P1-PRD-01 |
| FR-INV-01 | P0 | Inventory balance/ledger reconciliation; UT-INV-01 |
| FR-INV-02 | P0 | IT-INV-01/02; UAT-10/11 |
| FR-INV-03 | P0 | IT-INV-04; E2E-INV-01 |
| FR-INV-04 | P0 | UT-INV-06; adjustment approval/audit test |
| FR-INV-05 | P0 | UT-INV-01; inventory quantity component UI test |
| FR-INV-06 | P0 | UT-INV-07 |
| FR-INV-07 | P0 | UT-LOG-01; concurrent reservation/allocation test |
| FR-INV-08 | P1 | UT-INV-08/09; P1-INV-01 |
| FR-INV-09 | P1 | IT-P1-02; P1-INV-02 |
| FR-LOG-01 | P0 | UT-LOG-01; UAT-12 |
| FR-LOG-02 | P0 | UT-LOG-02; UAT-12 |
| FR-LOG-03 | P0 | Route scenario snapshot/version test |
| FR-LOG-04 | P0 | UT-LOG-03; UAT-13 |
| FR-LOG-05 | P0 | UT-LOG-04/05; UAT-13 |
| FR-LOG-06 | P0 | IT-LOG-02/03; UAT-13 |
| FR-LOG-07 | P1 | P1-LOG-01 |
| FR-LOG-08 | P1 | UT-LOG-06; P1-LOG-02 |
| FR-WF-01 | P0 | IT-WF-01; approval inbox scope test |
| FR-WF-02 | P0 | IT-WF-01; approval decision/reason test |
| FR-WF-03 | P0 | IT-WF-01; event envelope contract test |
| FR-WF-04 | P0 | IT-WF-03; UAT-14 record-link test |
| FR-WF-05 | P0 | UT-SH-07/08; UAT-16 |
| FR-WF-06 | P1 | P1-WF-01 |

---

## 3. Unit test catalogue

### 3.1 Forecast and metric calculations

| Test ID | Scenario | Expected result | Priority |
|---|---|---|---|
| UT-DMD-01 | Seasonal Naive on eligible monthly series | Forecast matches previous seasonal period rule and stores method/parameters | P0 |
| UT-DMD-02 | Moving Average with valid window | Forecast equals configured window average | P0 |
| UT-DMD-03 | Moving Average with invalid/non-positive window | Validation error; no run persisted | P0 |
| UT-DMD-04 | Insufficient history or incompatible period grain | Run blocked or result marked unavailable according to validation; no fabricated values | P0 |
| UT-DMD-05 | WAPE with non-zero sum of absolute actuals | Result equals `sum(abs(Forecast-Actual))/sum(abs(Actual))*100` | P0 |
| UT-DMD-06 | Forecast Bias | Result equals `sum(Forecast-Actual)/sum(Actual)*100`; positive means over-forecast | P0 |
| UT-DMD-07 | Zero denominator / no eligible observations | Display `N/A` with reason; no divide-by-zero | P0 |
| UT-DMD-08 | Sales/Lexus/electrified metric filtering | Values remain distinct; no double count | P0 |

### 3.2 MRP and production rules

| Test ID | Scenario | Expected result | Priority |
|---|---|---|---|
| UT-PRD-01 | Gross requirement from plan qty × BOM qty | Correct quantity and unit | P0 |
| UT-PRD-02 | Net requirement with available + confirmed inbound | Correct non-negative net quantity | P0 |
| UT-PRD-03 | Unconfirmed PO | Not treated as guaranteed confirmed inbound | P0 |
| UT-PRD-04 | MRP classification fully covered by eligible stock/inbound | `AVAILABLE` or `ON_ORDER` according to the configured classification rule | P0 |
| UT-PRD-05 | MRP classification with positive uncovered requirement | `SHORTAGE` | P0 |
| UT-PRD-06 | Change BOM/stock/policy after a run | Existing run remains immutable; new run uses new snapshot | P0 |
| UT-PRD-07 | Production plan sourced from a demand plan not in `Released to Production` (including Approved-but-not-released) | Reject plan creation; only Approved + Released to Production is eligible | P0 |
| UT-PRD-08 | Frozen period update without authorization/reason | Reject mutation | P0 |
| UT-PRD-09 | Material/capacity gate fails | Production order release blocked | P0 |
| UT-PRD-10 | Valid authorized override with reason | Override recorded and audited; transition allowed per workflow | P0 |

**Classification note:** `AVAILABLE`, `SHORTAGE` and `ON_ORDER` are the only required status labels. Exact treatment of partial inbound must follow the PRD/DFD MRP rule and be kept identical in service logic, UI and tests; do not invent a fourth status.

### 3.3 Inventory and logistics calculations

| Test ID | Scenario | Expected result | Priority |
|---|---|---|---|
| UT-INV-01 | Available quantity | `OnHand - Reserved - Quarantined - Blocked` | P0 |
| UT-INV-02 | Issue greater than available | Reject, no ledger or balance change | P0 |
| UT-INV-03 | GRN quantity greater than outstanding PO | Reject, no partial unintended posting | P0 |
| UT-INV-04 | Stock transfer dispatch | Source stock changes to in-transit per ledger model; destination on-hand unchanged | P0 |
| UT-INV-05 | Transfer receipt | Destination on-hand increases only for received quantity | P0 |
| UT-INV-06 | Adjustment without reason/approval | Reject posting | P0 |
| UT-INV-07 | Low-stock alert | Alert created from active policy; no stock movement/PO created | P0 |
| UT-INV-08 | Days of Supply with valid daily demand | `AvailableStock/AverageDailyDemand` with source/period | P1 |
| UT-INV-09 | Days of Supply with zero/missing demand | `N/A` plus explanation | P1 |
| UT-LOG-01 | Allocation > available finished goods | Reject/require permitted partial allocation | P0 |
| UT-LOG-02 | Shipment without approved allocation/reservation | Reject creation/validation | P0 |
| UT-LOG-03 | Invalid tracking transition | Reject event | P0 |
| UT-LOG-04 | POD quantity > outstanding dispatched quantity | Reject POD | P0 |
| UT-LOG-05 | Partial POD | Delivered and outstanding quantities reconcile; shipment not falsely fully delivered | P0 |
| UT-LOG-06 | Missing distance/mode/load/emission factor | CO2e = `N/A`, not zero or guessed | P1 |

### 3.4 Shared policy and provenance

| Test ID | Scenario | Expected result | Priority |
|---|---|---|---|
| UT-SH-01 | User has no configured permission | Backend denies by default | P0 |
| UT-SH-02 | Supplier A requests Supplier B record | Denied without data leakage | P0 |
| UT-SH-03 | Management/Auditor attempts mutation | Denied unless explicitly configured exception | P0 |
| UT-SH-04 | Synthetic entity creation | `SYNTHETIC` + `is_synthetic=true` persists | P0 |
| UT-SH-05 | `INDUSTRY_CONTEXT` used in Toyota actual KPI | Query/aggregation excludes it | P0 |
| UT-SH-06 | Required lineage field missing for public fact | Validation prevents publish or marks invalid; no silent lineage fabrication | P0 |
| UT-SH-07 | Repeated idempotency key with same request | Return original result or safe replay; no duplicate transaction | P0 |
| UT-SH-08 | Same key with conflicting payload | Conflict response; no second mutation | P0 |

---

## 4. Integration and transaction test catalogue

| Test ID | Flow | Preconditions | Verification | Priority |
|---|---|---|---|---|
| IT-DATA-01 | September 2026 import | Workbook fixture uploaded | Batch, sheets, eight data-sheet mapping, Notes metadata, checksum and row lineage persisted | P0 |
| IT-DATA-02 | June 2026 reconciliation | September snapshot already published | Overlap compared; no duplicate fact append; reconciliation decision retained | P0 |
| IT-DATA-03 | Import validation failure | Fixture contains invalid unit/period/duplicate/region | Rejected rows and error reasons are visible; publish blocked where required | P0 |
| IT-DATA-04 | OICA import | OICA workbook fixture | Stored in D4/industry status and excluded from Toyota actual aggregate | P0 |
| IT-DMD-01 | Forecast run | Eligible public history | Run record, values, input range, method, parameter/data version and actor saved | P0 |
| IT-DMD-02 | Demand plan approval and release | Forecast and dealer order exist | Approval changes state to `Approved`; explicit release changes state to `Released to Production`; Approved-but-not-released is rejected by Production selector | P0 |
| IT-SUP-01 | MRP shortage → PR | MRP requirement classified shortage | PR has MRP run and requirement IDs | P0 |
| IT-SUP-02 | PR → PO approval/send | PR approved; PO awaits approval | Send blocked until all configured approvals; successful send references supplier | P0 |
| IT-SUP-03 | Supplier confirmation | PO assigned to supplier A | Supplier A confirmation updates projected inbound; no inventory movement | P0 |
| IT-SUP-04 | Supplier scope | Supplier A and B records seeded | A cannot view/confirm B PO or assigned CAPA | P0 |
| IT-INV-01 | Partial/full supplier receipt | Approved PO with outstanding quantity | GRN and inventory movement created atomically; PO outstanding/receipt quantities updated once | P0 |
| IT-INV-02 | Failure halfway through GRN posting | Inject failure during transaction | Entire transaction rolls back; no partial balance/ledger inconsistency | P0 |
| IT-INV-03 | Goods issue | Available raw material | Ledger, balance and source reference commit atomically | P0 |
| IT-PRD-01 | Production completion → Warehouse GRN | Valid order with material issue/progress | Production completion creates receipt reference; Warehouse GRN posts finished goods; raw material issue reduces stock; source links persist | P0 |
| IT-INV-04 | Transfer dispatch/receipt | Approved transfer | In-transit quantity and source/destination balances reconcile through two stages | P0 |
| IT-LOG-01 | Allocation and reservation | Eligible finished goods available | Reservation reduces available; concurrent allocation cannot oversubscribe stock | P0 |
| IT-LOG-02 | Shipment dispatch | Approved allocation and reservation | Stock transitions to in-transit/fulfillment state once | P0 |
| IT-LOG-03 | Tracking and POD | Dispatched shipment | Ordered events valid; POD reconciles delivered/outstanding quantity | P0 |
| IT-WF-01 | Approval/audit/event/notification | Consequential business state change | Approval, workflow event and audit persisted; notification recipient scoped correctly | P0 |
| IT-WF-02 | Notification failure | Force notification adapter failure | Committed business transaction remains committed; notification retry/error is recorded | P0 |
| IT-WF-03 | Traceability | Complete demand-to-delivery chain | Upstream/downstream links resolve from demand to POD and correlation ID | P0 |
| IT-P1-01 | TOSS-style suggestion | History, stock and order fixtures | Explain factors; recommendation acceptance does not auto-create/submit order | P1 |
| IT-P1-02 | DoS and stock swap | Valid demand rate and candidate locations | DoS shows source/period; stock swap acceptance creates transfer draft only | P1 |

---

## 5. API contract and security test catalogue

### 5.1 Contract tests

For every implemented endpoint, verify:

- Request and response schema matches OpenAPI/Pydantic contract.
- Required/optional fields and enum values validate.
- Numeric quantities reject zero/negative when not allowed and preserve decimal precision.
- Unit and period semantics are explicit where applicable.
- Pagination, filtering and sorting are stable and bounded.
- Correct HTTP status codes are returned (`200`, `201`, `202`, `204`, `400`, `401`, `403`, `404`, `409`, `422`, `429`, `500` as defined in Technical Requirements).
- Errors have safe, consistent error code/message/details and request ID; no stack trace, SQL, secret or private path is returned.
- Async endpoints return job references and job status can be queried.
- Mutation endpoints require idempotency protection where required.

### 5.2 Authentication and authorization negative tests

| Test ID | Attempt | Expected result |
|---|---|---|
| SEC-01 | Unauthenticated request to protected endpoint | `401` |
| SEC-02 | Authenticated role without permission calls protected endpoint | `403` |
| SEC-03 | Supplier A reads supplier B PO via list, detail and guessed ID | No B data; deny/not-found behavior consistent with policy |
| SEC-04 | Supplier A submits confirmation for supplier B PO | `403` or scoped unavailable response; no mutation |
| SEC-05 | Auditor updates a business transaction | Denied |
| SEC-06 | Deactivated account reuses old session | Denied/session revoked |
| SEC-07 | Expired/used password-reset token | Denied; token cannot be replayed |
| SEC-08 | Repeated login attempts exceed configured policy | Rate-limited |
| SEC-09 | User attempts direct endpoint bypass despite hidden UI button | Backend still denies |
| SEC-10 | Self-approval where separation-of-duties is configured | Denied |
| SEC-11 | Notification links to inaccessible record | Target remains inaccessible |
| SEC-12 | User changes request body to another role/supplier ID | Server identity/scope remains authoritative |

### 5.3 Data privacy and upload tests

- Upload extension/content validation follows supported formats.
- File checksum and import batch association are retained.
- File storage is private and download access is permission-checked.
- Evidence and optional POD attachments are not publicly accessible by guessing a URL.
- Error output does not expose local absolute paths.
- CSV/XLSX/PDF export includes applied filters, generated time, data status, source references and synthetic disclaimer where applicable.

---

## 6. UI, minor interaction and accessibility tests

All controls listed in the UFD and Complete Flowchart button inventory are tested in the context of the screen where they appear.

### 6.1 Shared minor-control checklist

| Control | Test behavior | Expected result |
|---|---|---|
| Sidebar link | Click permitted and forbidden destinations | Correct page for permitted role; hidden or explained denial plus server enforcement for forbidden role |
| Breadcrumb | Click parent | Navigate to valid ancestor and preserve safe context |
| Search / Clear | Search, clear, empty query | Only scoped results; clear resets result state |
| Filters / Apply / Reset | Change one/multiple filters | Results match filters; reset restores documented defaults |
| Sort header | Toggle ascending/descending | Correct stable sort, including tie-break behavior |
| Pagination | Next/previous/page size | Correct subset and count; no duplicate/missing row caused by unstable paging |
| Table row / overflow menu | Open details/action | Correct record; action only when role and state allow |
| Tabs | Navigate tabs | Active tab and accessible keyboard behavior |
| Form Add/Remove line | Add and remove unsaved row | Totals/validation update; persisted lines are not silently deleted |
| Save Draft / Cancel | Save or discard changes | Clear persisted/draft result; unsaved warning when required |
| Submit / Confirm | Double-click/press Enter repeatedly | One request/transaction; loading disables duplicate submit |
| Export | Export filtered data | Filter context and provenance retained; no unauthorized records |
| Notification | Mark read/open target | Read state updates; destination authorization rechecked |
| Tooltip | Hover/focus | Same meaningful information available to keyboard users |
| Refresh | Trigger reload | Reloads current data; does not run a new forecast/MRP or post a transaction |

### 6.2 Role, notification, search and provenance UI tests

| Test ID | Scenario | Expected result | Priority |
|---|---|---|---|
| UI-ROLE-01 | Sign in as each supported role and inspect Overview | Correct role-specific cards, quick actions and navigation; supplier lands in Supplier Portal | P0 |
| UI-NOTIF-01 | Trigger approval/status event and open notification | Correct recipient receives notification; mark-read and linked route work with destination authorization | P0 |
| UI-SEARCH-01 | Search allowed and disallowed entity IDs | Allowed record opens; forbidden entity is not disclosed | P0 |
| UI-PROV-01 | Inspect public, reference, synthetic and OICA cards/tables/charts/export | Correct visible text label; meaning is not conveyed by color alone | P0 |

### 6.3 Universal state coverage

For every primary form and transaction screen, test relevant states:

- Initial, loading and pending submit.
- Empty dataset and filtered-empty dataset.
- Valid form and field-level validation errors.
- Server-side rejection and permission denial.
- Not-found and expired session.
- Conflict/stale version and concurrent stock change.
- Success with transaction ID, status and refreshed data.
- Partial receipt, partial transfer or partial POD where the feature permits it.
- Domain exception and recovery path.
- Disabled action with explanation when prerequisite is not met.

### 6.4 Accessibility/responsive tests

- Keyboard-only navigation through sidebar, search, table actions, tabs, menus, dialogs and forms.
- Visible focus indicator and logical tab order.
- Inputs have accessible labels; errors connect to fields; status is not color-only.
- Dialog focus is managed and returned to trigger after close.
- Charts have title/legend/summary or accessible alternative data table.
- Respect `prefers-reduced-motion`; no essential information depends on animation.
- Desktop/tablet/mobile layouts preserve task completion. Wide data tables may use horizontal scrolling when that is clearer than collapsing operational columns into cards.
- Confirm landing-page animations do not affect operational table/form responsiveness.

---

## 7. End-to-end and UAT scenarios

These scenarios retain the PRD's UAT-01–UAT-16 identifiers. Run them using the named role fixtures and synthetic data only.

| ID | Role | Scenario | Expected result | Priority |
|---|---|---|---|---|
| UAT-01 | Guest → user | Open homepage and sign in | Responsive public navigation; invalid credentials rejected generically; valid active account enters correct workspace | P0 |
| UAT-02 | Sales Planner | Attempt procurement-admin action | UI does not expose unauthorized action; direct API call is denied | P0 |
| UAT-03 | Admin | Import workbook 202609 | Staging, sheet mapping, validation, accepted/rejected rows and row lineage stored | P0 |
| UAT-04 | Admin | Import workbook 202606 | Overlap reconciled against September; not appended as duplicate actuals | P0 |
| UAT-05 | Sales/Management | View 2023 annual and 2026 monthly sales | Correct grains; metrics separate; provenance and region mapping visible | P0 |
| UAT-06 | Sales Planner | Create, approve and explicitly release demand plan | Approval and release are separate recorded actions; plan becomes eligible for Production only after `Released to Production` | P0 |
| UAT-07 | Production Planner | Attempt plan creation from approved-but-unreleased demand, then use released demand and run MRP | First attempt is rejected; released plan is accepted; MRP outputs required, available/on-order/shortage classifications and run ID | P0 |
| UAT-08 | Production + Procurement | Convert MRP shortage into PR/PO | PR links to MRP requirement; PO send blocked until required approval | P0 |
| UAT-09 | Supplier Portal | Supplier demo confirms assigned PO | Supplier scope enforced; confirmation changes projected inbound only | P0 |
| UAT-10 | Warehouse | Receive part of a PO | Partial GRN updates ledger and PO outstanding quantity atomically | P0 |
| UAT-11 | Production Planner → Warehouse | Record material issue and production completion, then post the linked finished-goods GRN | Raw material decreases on issue; finished goods increase only after Warehouse posts the GRN; both movements link to production order/completion | P0 |
| UAT-12 | Logistics | Allocate and create shipment | Allocation within available finished goods; reservation and shipment references stored | P0 |
| UAT-13 | Logistics | Dispatch, track and confirm delivery | Valid ordered events; POD quantity reconciles; delivery KPI only from valid timestamps | P0 |
| UAT-14 | Management/Auditor | Open lineage for KPI | Source file/sheet/page, period, unit, status and batch traceable for supported records | P0 core lineage fields; P1 Lineage Explorer UI |
| UAT-15 | Warehouse/Auditor | Attempt to edit historical stock movement | Direct edit denied; correction only through reversal/adjustment with reason and audit | P0 |
| UAT-16 | System/retry | Resend receipt or shipment event request | Idempotency prevents duplicate movement/event | P0 |

### 7.1 Additional role workflow tests

| Test ID | Role | Scenario | Expected result |
|---|---|---|---|
| E2E-SUP-01 | Procurement | Create assessment, finding and corrective action | Assignment, due date, evidence, review and closure history persist |
| E2E-SUP-02 | Supplier A/B | Attempt cross-supplier read and write | No cross-supplier access |
| E2E-INV-01 | Warehouse | Dispatch and receive warehouse transfer | Quantity is in-transit between stages and destination on-hand updates only at receipt |
| E2E-LOG-01 | Logistics | Partial POD then remaining POD | Delivered/outstanding quantity remains consistent and final state only after eligible completion |
| E2E-GOV-01 | Admin/Auditor | Change workflow settings and inspect audit | Admin change is audited; auditor can read but not mutate |

---

## 8. P1 regression suite

Run only after P0 Gates A–E are green. P1 tests must not weaken P0 invariants.

| ID | PRD requirement | Test focus | Pass condition |
|---|---|---|---|
| P1-DATA-01 | FR-DATA-08 | Lineage Explorer | Supported KPI traces through fact row to source document |
| P1-DATA-02 | FR-DATA-09 | June/September snapshot compare | Overlap differences and selected snapshot decision visible |
| P1-DMD-01 | FR-DMD-08 | TOSS-style recommendation | Recommendation explains history/stock/open-order factors; no auto-order |
| P1-DMD-02 | FR-DMD-09 | Demand revision | Previous versions and reason remain visible |
| P1-SUP-01 | FR-SUP-09 | Procurement KPI dashboard | KPI aggregates only demo transactions with documented definitions |
| P1-PRD-01 | FR-PRD-10 | Plan-vs-actual | Comparison warns/blocks incompatible grain, period, region or metric |
| P1-INV-01 | FR-INV-08 | Days of Supply | Formula, demand source and period shown; insufficient denominator gives N/A |
| P1-INV-02 | FR-INV-09 | Dealer Stock Swap | Recommendation can create transfer draft only; no auto-transfer |
| P1-LOG-01 | FR-LOG-07 | Delivery KPI | Complete eligible timestamps required |
| P1-LOG-02 | FR-LOG-08 | Transport CO2e | Missing distance/mode/load/factor gives N/A |
| P1-WF-01 | FR-WF-06 | End-to-end timeline | Demand/order traverses downstream records/events |

---

## 9. Performance, reliability and operational checks

### 9.1 Performance

- Measure common API p95 against PRD target ≤ 2.5 seconds under an agreed MVP test load.
- Test paginated table query and dashboard aggregation separately.
- Large imports, forecast/MRP and large exports must be asynchronous rather than blocking a normal web request.
- Check that the frontend does not load complete source workbook rows into memory unnecessarily.
- Verify chart rendering with representative data volume and no excessive re-rendering.

The PRD does not specify a numeric concurrency/user count or dataset-volume ceiling. Record the agreed load profile as a test assumption; do not invent a production-scale claim.

### 9.2 Reliability and recovery

- Test database rollback on failure inside GRN, GI, production posting, transfer, allocation/reservation, dispatch and POD transactions.
- Restart API and worker containers and verify health checks, queued job recovery policy and persisted transaction state.
- Verify that failed notification delivery does not revert a committed business transaction.
- Verify async import/forecast/MRP job state is visible as queued/running/succeeded/failed and that safe retry does not duplicate outputs.
- Execute PostgreSQL backup and restore before final handover; compare restored row counts/critical references and run smoke tests.

### 9.3 Observability

- API and worker logs include request ID/correlation ID and safe domain context.
- Errors are traceable without logging passwords, reset tokens, session secrets or uploaded file contents.
- Health checks cover API/database/worker dependencies.
- Audit logs are queryable by permitted roles and append-only.

---

## 10. CI pipeline and local execution guidance

The repository's actual package manager, scripts and test framework must be inspected before writing commands into automation. The pipeline should run the following conceptual stages in order:

1. Dependency install from lockfile (frozen/immutable mode where supported).
2. Format/lint and static type checks.
3. Backend unit tests.
4. Frontend unit/component tests.
5. Migration check against an empty database and upgrade path.
6. Integration/API contract tests using PostgreSQL and Redis/worker test services as needed.
7. ETL fixture/reconciliation tests.
8. Playwright smoke and critical E2E tests.
9. Build frontend/backend container images.
10. Security/dependency scan and artifact publication per repository policy.

### 10.1 Minimum merge gates

- No P0 unit, integration, API, ETL or E2E test failing.
- No known critical/high security issue left untriaged; authorization and transaction safety regressions are blockers.
- Migrations apply cleanly and preserve existing data.
- No secret or private source file committed.
- New/changed P0 behavior adds tests and updates affected documentation.
- Test evidence identifies commit/build, environment, fixture version, date and result.

### 10.2 Failure handling

When a test fails:
1. Record test ID, commit, environment, request/correlation ID and deterministic reproduction steps.
2. Classify severity and affected PRD requirement.
3. Determine whether failure is product logic, data fixture, environment, flaky test or document mismatch.
4. Fix the root cause; do not weaken assertions to create a green build.
5. Rerun targeted test, related regression set, then relevant E2E.
6. Update traceability matrix and known-issue list.

---

## 11. Release acceptance and evidence pack

### 11.1 Release checklist

- [ ] Gate A — Data Ready passed.
- [ ] Gate B — Demand Approved passed.
- [ ] Gate C — MRP Complete passed.
- [ ] Gate D — Inventory Reconciled passed.
- [ ] Gate E — Delivery Completed passed.
- [ ] All P0 requirement IDs have test evidence.
- [ ] P0 UAT-01–UAT-16 executed or a documented approved exception exists.
- [ ] Role matrix, supplier isolation and auditor read-only tests passed.
- [ ] No duplicate inventory movement/receipt/reservation/dispatch/tracking/POD under retry.
- [ ] Actual/reference/synthetic/industry data separation verified in UI and exports.
- [ ] Accessibility and responsive smoke tests passed.
- [ ] Backup/restore tested.
- [ ] Deployment/rollback, demo seed, test report and user guides available.

### 11.2 Test report template

| Field | Value |
|---|---|
| Build/commit | |
| Environment | |
| Test date | |
| Fixture/data version | |
| Test suite | |
| Total / passed / failed / skipped | |
| P0 failed requirement IDs | |
| P1 status | |
| Blocker/critical defects | |
| Security/authorization status | |
| Data reconciliation status | |
| Gate A–E status | |
| Evidence links | |
| Approved exceptions and owner | |
| Tester / reviewer | |

### 11.3 Final rule

A visually complete prototype is not a passed MVP. Release acceptance requires working domain transitions, server-side permissions, reproducible data, ledger reconciliation, idempotent operations, auditability and a complete demand-to-delivery test path.

---

**End of document — TESTING-GUIDE.md v1.0**
