# SCM NEXUS — APPLICATION FLOW

| Metadata | Value |
|---|---|
| Product | SCM Nexus — Toyota Integrated Supply Chain Management |
| Document | `APP-FLOW.md` |
| Version | 1.0 |
| Baseline | PRD v1.0 — 1 December 2026 |
| Status | Canonical route, screen and navigation reference for MVP |
| Depends on | PRD, UFD, Complete Flowchart, DFD, `design.md`, `ARCHITECTURE.md`, `TECHNICAL-REQUIREMENTS.md` |

> SCM Nexus is a conceptual/academic prototype using public Toyota information, historical case references, synthetic operational transactions and industry benchmarks. It is not Toyota's internal system. Supplier, dealer, order, stock, production, route, shipment, tracking and POD transactions in the demonstration are simulated.

---

## 0. Purpose, conventions and source alignment

`APP-FLOW.md` connects the role-level journeys in the UFD with the page structure and business processes in the Complete Flowchart. It is the canonical navigation map for implementation. It does not replace the PRD's requirements or the DFD's data contracts.

### 0.1 Reading levels

| Level | Meaning | Example |
|---|---|---|
| 0 — Product journey | Public entry to authenticated workspace and logout | Homepage → Login → Overview |
| 1 — Role journey | The end-to-end task for each actor | Sales planner → Demand Plan Released to Production |
| 2 — Screen navigation | Page-to-page navigation and route | Demand Overview → Forecast Detail |
| 3 — Major interaction | Primary action that creates or changes a business record | Run Forecast, Approve PR, Dispatch Shipment |
| 4 — Minor interaction | Filters, tabs, sort, pagination, tooltips, row menus, confirmation dialogs and transient UI state | Apply Filter, Clear Search, Show/Hide Password |
| 5 — Validation/state | Loading, empty, invalid, no access, conflict, success, partial, exception | Insufficient stock → allocation blocked |
| 6 — Cross-module handoff | Persisted record/event feeds the next domain | MRP shortage → PR draft |

**Build principle:** implement the global shell and shared minor controls first, then read-only/CRUD pages, then business state transitions, then cross-module workflows. A minor control never substitutes for the actual domain operation.

### 0.2 Priority labels

- **P0:** PRD-required MVP capability; must pass before MVP sign-off.
- **P1:** PRD enhancement after the P0 core is stable.
- **P2:** not defined as a current PRD functional requirement; excluded unless formally approved.
- **UX support:** supporting control/state delivered with its parent feature and not a separate business requirement.
- **Scope guard:** prohibited live capability or misleading representation.

The PRD feature inventory assigns P0 and P1. This document does not invent P2 product functions.

### 0.3 Canonical actor IDs

| ID | Role | UFD role |
|---|---|---|
| U1 | Public Visitor / Guest | U1 |
| U2 | Regional Sales Planner | U2 |
| U3 | Procurement Staff | U3 |
| U4 | Production Planner | U4 |
| U5 | Warehouse Staff | U5 |
| U6 | Logistics Staff | U6 |
| U7 | Supplier Portal User | U7 |
| U8 | Management / Auditor | U8 |
| U9 | System Administrator | U9 |

IDs are for documentation only. The API uses configured roles, permissions and entity scope.

---

## 1. Route and screen map

The PRD specifies route namespaces (for example `/app/demand/*`) rather than every child slug. The child routes below are the recommended concrete route convention beneath those namespaces. If the repository already has an established route convention, map to it while preserving page purpose, permissions and parent namespaces.

### 1.1 Public and authentication routes

| Route | Screen | Main role | Main actions |
|---|---|---|---|
| `/` | Homepage | U1 | Explore modules, About, Data & Method, Sign in |
| `/about` | About SCM Nexus | U1 | Read purpose, case context and prototype boundary |
| `/access` | Access Information | U1 | Understand admin-managed/invitation access; return to login |
| `/login` | Login | U1 | Authenticate |
| `/forgot-password` | Forgot Password | U1 | Request generic reset instructions |
| `/reset-password` | Reset Password | U1 | Validate one-time token and set new password |

No public self-registration route is allowed in the MVP.

### 1.2 Authenticated workspace routes

| Parent namespace | Canonical child route | Screen |
|---|---|---|
| `/app/overview` | `/app/overview` | Control Tower / role-specific overview |
| `/app/demand/*` | `/app/demand/sales` | Sales Overview |
|  | `/app/demand/regional-analysis` | Regional Sales Analysis |
|  | `/app/demand/forecasts` | Forecast Runs |
|  | `/app/demand/forecasts/[forecastId]` | Forecast Detail |
|  | `/app/demand/dealer-orders` | Dealer Orders |
|  | `/app/demand/dealer-orders/[orderId]` | Dealer Order Detail |
|  | `/app/demand/plans` | Demand Plans |
|  | `/app/demand/plans/[planId]` | Demand Plan Detail |
| `/app/procurement/*` | `/app/procurement/suppliers` | Supplier Directory |
|  | `/app/procurement/suppliers/[supplierId]` | Supplier Detail |
|  | `/app/procurement/assessments` | Supplier Assessments |
|  | `/app/procurement/assessments/[assessmentId]` | Assessment Detail |
|  | `/app/procurement/corrective-actions` | Corrective Actions |
|  | `/app/procurement/purchase-requests` | Purchase Requests |
|  | `/app/procurement/purchase-requests/[prId]` | PR Detail |
|  | `/app/procurement/purchase-orders` | Purchase Orders |
|  | `/app/procurement/purchase-orders/[poId]` | PO Detail |
|  | `/app/procurement/confirmations` | Supplier Confirmations |
|  | `/app/procurement/receipts` | Supplier Receipt Progress (read/link to physical GRN) |
| `/app/production/*` | `/app/production` | Production Overview |
|  | `/app/production/factories` | Factory Master |
|  | `/app/production/capacity-scenarios` | Capacity Scenarios |
|  | `/app/production/plans` | Production Plans |
|  | `/app/production/plans/[planId]` | Production Plan Detail |
|  | `/app/production/bom` | Bill of Materials |
|  | `/app/production/mrp-runs` | MRP Runs |
|  | `/app/production/mrp-runs/[mrpRunId]` | MRP Run Detail |
|  | `/app/production/shortages` | Material Shortages |
|  | `/app/production/orders` | Production Orders |
|  | `/app/production/orders/[productionOrderId]` | Production Order / Progress |
| `/app/inventory/*` | `/app/inventory` | Inventory Overview |
|  | `/app/inventory/warehouses` | Warehouse Master |
|  | `/app/inventory/balances` | Stock Balances |
|  | `/app/inventory/ledger` | Stock Ledger |
|  | `/app/inventory/goods-receipts` | Goods Receipts / GRN |
|  | `/app/inventory/goods-issues` | Goods Issues |
|  | `/app/inventory/transfers` | Stock Transfers |
|  | `/app/inventory/stock-policies` | Stock Policies |
|  | `/app/inventory/alerts` | Stock Alerts |
|  | `/app/inventory/dealer-stock-swap` | Dealer Stock Swap Recommendations (P1) |
| `/app/logistics/*` | `/app/logistics` | Fulfillment Overview |
|  | `/app/logistics/allocations` | Allocation |
|  | `/app/logistics/shipments` | Shipment Plans |
|  | `/app/logistics/shipments/[shipmentId]` | Shipment Detail |
|  | `/app/logistics/route-scenarios` | Route Scenarios |
|  | `/app/logistics/shipments/[shipmentId]/tracking` | Tracking Timeline |
|  | `/app/logistics/shipments/[shipmentId]/pod` | Proof of Delivery |
| `/app/reports/*` | `/app/reports/demand` | Demand Report |
|  | `/app/reports/procurement` | Procurement Report |
|  | `/app/reports/production` | Production Report |
|  | `/app/reports/inventory` | Inventory Report |
|  | `/app/reports/logistics` | Logistics Report |
|  | `/app/reports/traceability` | Cross-module Traceability |
|  | `/app/reports/industry-benchmark` | OICA Industry Benchmark |
| `/app/approvals` | `/app/approvals` | Pending Approvals and Approval History |
| `/app/data/*` | `/app/data/sources` | Source Catalog |
|  | `/app/data/imports` | Import Center |
|  | `/app/data/imports/[batchId]` | Import Detail |
|  | `/app/data/quality` | Data Quality |
|  | `/app/data/lineage` | Lineage Explorer (P1) |
|  | `/app/data/parameters` | Parameter Catalog |
| `/app/admin/*` | `/app/admin/users` | Users |
|  | `/app/admin/roles` | Roles and Permissions |
|  | `/app/admin/master-data` | Master Data |
|  | `/app/admin/workflow-settings` | Workflow Settings |
|  | `/app/admin/audit-logs` | Audit Logs |
|  | `/app/admin/system-settings` | System Settings |

### 1.3 Supplier Portal routes

**PRD namespace:** `/supplier/*`. The concrete child routes below remain inside that namespace.

| Route | Screen | Role | Scope |
|---|---|---|---|
| `/supplier/dashboard` | Supplier Dashboard | U7 | Authenticated supplier only |
| `/supplier/purchase-orders` | Assigned POs | U7 | POs linked to the logged-in supplier |
| `/supplier/purchase-orders/[poId]` | Supplier PO Detail | U7 | Must validate PO supplier linkage on every request |
| `/supplier/purchase-orders/[poId]/confirmation` | PO Confirmation | U7 | Submit confirmation/partial confirmation, ETA and exception note |
| `/supplier/corrective-actions` | Assigned Corrective Actions | U7 | Only actions assigned to that supplier |
| `/supplier/corrective-actions/[actionId]` | Corrective Action Detail | U7 | Submit response/evidence for assigned action |
| `/supplier/profile` | Supplier Profile | U7 | Only permitted demo contact/profile fields |

Supplier Portal does not expose the internal workspace, other suppliers, all procurement data, commercial contract pricing or accounting.

---

## 2. Global entry, authentication and shared shell

### 2.1 Public visitor flow

```mermaid
flowchart TD
  A([Open /]) --> B[Homepage]
  B --> C{Visitor intent}
  C -->|Learn purpose| D[/about]
  C -->|Read access policy| E[/access]
  C -->|Explore modules| F[Modules section]
  C -->|Enter application| G[/login]
  D --> G
  E --> G
  F --> G
  B --> H[Data & Method / source transparency]
  H --> G
```

**Homepage minor controls:** wordmark → `/`; About → `/about`; Modules → section anchor; Data & Method → source/provenance anchor; Explore Modules → module section; module card → module explanation; Sign in → `/login`; source item → configured source reference/metadata; footer links → corresponding route/anchor. Links must have a real target; no fake testimonials, customer logos or unsupported Toyota claims.

### 2.2 Authentication flow

```mermaid
flowchart TD
  A[/login] --> B[Enter email + password]
  B --> C{Client validation}
  C -->|Invalid| B
  C -->|Valid| D[Submit credentials]
  D --> E{Server authentication + active account}
  E -->|Fail| F[Generic error / rate limit]
  F --> G{Next action}
  G -->|Retry| B
  G -->|Forgot| H[/forgot-password]
  G -->|Leave| I[/]
  H --> J[Generic reset response]
  J --> K[/reset-password?token=...]
  K --> L{Single-use token valid and unexpired?}
  L -->|No| M[Expired/invalid reset state]
  M --> H
  L -->|Yes| N[Set new password]
  N --> O[Invalidate sessions]
  O --> A
  E -->|Success| P[Create secure session]
  P --> Q[Resolve role + permissions + record scope]
  Q --> R{Account active and permitted?}
  R -->|No| S[Access denied]
  R -->|Yes| T{Supplier role?}
  T -->|Yes| U[/supplier/dashboard]
  T -->|No| V[/app/overview]
```

**Minor controls and security:** email required/format; password required/masked; Show/Hide toggles visibility without clearing input; submit disabled while pending; Enter submits once; forgot link navigates; generic auth/reset response prevents account enumeration; login attempts are rate-limited; no public sign-up; logout revokes session; inactive accounts are denied. “Remember me” is not required by the PRD and must not be added unless the selected session policy explicitly supports it.

### 2.3 Post-login shared workspace

```mermaid
flowchart LR
  A[Authenticated session] --> B[Resolve role / permissions / scope]
  B --> C[Shared shell + data trust banner]
  C --> D[Role-specific overview]
  C --> E[Sidebar navigation]
  C --> F[Topbar context controls]
  C --> G[Notifications]
  C --> H[Profile / logout]
```

**Sidebar:** Overview; Demand & Sales; Supplier & Procurement; Production & MRP; Inventory & Warehouse; Logistics & Fulfillment; Reports; Approvals; Data & Sources (restricted); Administration (administrator only). Supplier Portal has its own scoped navigation.

**Topbar minor controls:** breadcrumbs; global authorized search; period selector; region/country selector; data-status selector; notification bell; mark-as-read; mark-all-as-read; notification target link; user menu; profile; sign out; DEMO environment indicator. Context selectors only affect supported reads; they must never mutate business transactions.

**Shared controls:** page title/description; status/provenance labels; tabs; search/clear; filters/apply/reset; sortable headers; pagination/page size; row actions; refresh; export; back-to-list preserving filters; detail tabs (Overview, Related Records, Activity, Data Lineage where appropriate); form Save Draft, Validate, Preview, Submit, Cancel, Reset, Add/Remove Line and Confirm.

### 2.4 Persistent provenance and data trust

The workspace and relevant detail/table/chart/export surfaces must use the same four provenance labels:

| Stored status | Visible label | Meaning |
|---|---|---|
| `REAL_PUBLIC` | `PUBLIC DATA` | Public Toyota facts/aggregates |
| `CASE_REFERENCE` | `CASE REFERENCE` | Historical case practice/parameter with year, market, source and limitation |
| `SYNTHETIC` | `SIMULATED` | Demo master and operational transactions |
| `INDUSTRY_CONTEXT` | `INDUSTRY BENCHMARK` | OICA or other industry context, separate from Toyota actuals |

Labels must not rely on color alone. Synthetic records must retain `is_synthetic=true`; OICA must not be included in Toyota actual KPIs.

### 2.5 Universal page and action states

| State | System/UI behavior | User next action |
|---|---|---|
| Loading | Skeleton/progress; prevent duplicate submit | Wait for result |
| Empty | Explain why empty and next valid action | Create/import/filter if permitted |
| Validation error | Field-level and summary messages | Correct data |
| Permission denied | No unauthorized data leakage | Return or request access |
| Not found | Generic resource-unavailable state | Back to list |
| Conflict | Current record/stock changed | Refresh and re-evaluate |
| Server error | Safe message and request reference | Retry only when operation is safe |
| Success | Confirmation, record ID/status and refreshed state | Open detail/continue |
| Disabled | Explain missing prerequisite or permission | Complete prerequisite |
| Partial completion | Show completed and outstanding quantity | Continue permitted remainder flow |
| Exception | Persistent exception state and activity event | Resolve/acknowledge/follow up |

---

## 3. Role landing page and dashboard flow

| Role | Overview emphasis | Quick actions |
|---|---|---|
| U9 System Administrator | Import status/data quality, users/roles, configuration, audit | Upload source, view import, manage users, master data |
| U2 Sales Planner | Sales trends, forecast runs, dealer orders and demand plans | Create Forecast, Dealer Order, Demand Plan |
| U3 Procurement Staff | Suppliers, assessments/CAPA, PR/PO, supplier confirmations, expected receipts | New Assessment, Open PR/PO queue, Review Confirmation |
| U4 Production Planner | Production actual, plan, capacity, BOM/MRP and shortages | Create Capacity Scenario, Production Plan, Run MRP |
| U5 Warehouse Staff | Raw/finished stock, low-stock alerts, GR/GI/transfer | New GRN, Goods Issue, Transfer, Adjustment Request |
| U6 Logistics Staff | Allocation, finished goods availability, in-transit shipments, exceptions/POD | Create Allocation, Shipment, Add Tracking Event |
| U7 Supplier Portal User | Assigned POs, confirmations and corrective-action tasks | Confirm PO, Report Exception, Submit Evidence |
| U8 Management/Auditor | KPI, reports, approval history, audit, data lineage | Open Reports, Approval History, Lineage |

Cards, counts and actions must reflect both the role and the authenticated user's record scope. A dashboard card is a read/query view; it does not itself post a transaction.

---

## 4. U2 — Regional Sales Planner: Demand & Sales Planning

**Main output:** approved and released Demand Plan for Production Planning.

```mermaid
flowchart TD
  A[Demand Overview] --> B[Sales Overview]
  B --> C[Regional Analysis]
  B --> D[Forecast Runs]
  D --> E[Forecast Detail / Backtest]
  E --> F[Submit for Review]
  F --> G[Approval]
  G --> H[Approved Forecast]
  B --> I[Dealer Orders]
  I --> J[Dealer Order Detail]
  J --> K[Optional P1 recommendation]
  H --> L[Demand Plan]
  I --> L
  L --> M[Demand Plan Detail]
  M --> N[Submit for Review]
  N --> O[Approve / Revise / Reject]
  O -->|Approved and released| P[Eligible for Production]
```

### 4.1 Sales Overview and Regional Analysis

**Major capability (P0):** inspect historical public actuals by supported metric, period and region.

**Minor controls:** metric selector (Toyota sales incl. Lexus, Lexus sales, electrified sales); annual/monthly grain selector; year/date range; region/country; mapping version/note; provenance filter; Apply/Reset; chart-point drill-down; table view; sort/pagination; tooltip metric/unit/source definition; View Lineage; Export with source metadata; Refresh.

**Guards:** annual 2017–2023 and monthly 2024–2026 are not one homogeneous series; sales/Lexus/electrified metrics must not be double-counted; region mapping change around January 2022 requires version/context warning when comparisons cross mapping versions.

### 4.2 Forecast Runs and Forecast Detail

**Major capability (P0):** create reproducible baseline forecast runs and show WAPE/bias.

**Minor controls:** Create Forecast Run; select metric/region; input start/end; horizon; frequency; method (Seasonal Naive / Moving Average); moving-average window if applicable; Validate Inputs; Run Forecast; Cancel; Compare Backtest; Submit for Review; Approve/Reject if authorized; Revise to a new version; Export. Display method/parameters, training/input range, data version, output range, WAPE, bias, source status, actor and timestamp.

**P1:** forecast revisions remain versioned with reason (`FR-DMD-09`). Do not overwrite previous run history.

### 4.3 Dealer Orders

**Major capability (P0):** create synthetic dealer demand orders and lines.

**Minor controls:** Create; choose dealer/region/period/request date/model/variant; positive quantity; note; Get Recommendation; Accept Recommendation (copies suggestion but remains editable); Save Draft; Submit; Approve/Reject where permission applies; revise/cancel eligible draft; row search/filter/sort/page; order history and activity. Every dealer order displays `SIMULATED`.

**P1:** TOSS-style recommendation is advisory only (`FR-DMD-08`); the dealer/user decides the order.

### 4.4 Demand Plans

**Major capability (P0):** combine eligible forecast and approved dealer orders, review and approve/release plan.

**Minor controls:** Create Plan; plan name; period/region; Select Approved Forecast; Add Approved Dealer Orders; Add/Edit/Remove unsaved line; quantity edit; Recalculate Totals; Save Draft; Submit for Review; Approve; Reject/Request Revision with reason; view versions; release. A plan is not eligible for Production until it reaches the approved/released state required by the workflow.

---

## 5. U3 — Procurement Staff: Supplier Collaboration & Procurement

**Main output:** approved PO, supplier confirmation/projection and reconciled physical receipt status. Procurement is a conditional branch when MRP reports shortage.

```mermaid
flowchart TD
  A[Procurement Overview] --> B[Supplier Directory]
  B --> C[Supplier Detail]
  C --> D[Assessment]
  D --> E[Finding]
  E --> F[Corrective Action]
  F --> G[Supplier response/evidence]
  G --> H[Procurement review / close]
  I[MRP Shortage] --> J[Create linked PR Draft]
  J --> K[PR Detail / Validation]
  K --> L[Submit for Approval]
  L --> M{Approved?}
  M -->|No - Revise| K
  M -->|Rejected| N[PR closed/rejected with reason]
  M -->|Yes| O[Create PO from PR]
  O --> P[PO Detail / Approval]
  P --> Q{Required PO approvals complete?}
  Q -->|No| P
  Q -->|Yes| R[Send PO to assigned demo supplier]
  R --> S[Supplier Confirmation]
  S --> T[Projected inbound updated]
  T --> U[Warehouse receives physical goods via GRN]
  U --> V[Receipt progress reconciled to PO]
```

### 5.1 Supplier Directory and Supplier Detail

**Major capability (P0):** display SDB25 supplier aggregate separately from individual synthetic supplier master records; create and maintain demo suppliers.

**Minor controls:** search/clear; filters by status/region/category; sort/pagination; Create Supplier; edit eligible fields; Activate/Deactivate where safe; open supplier detail; related parts/PO/assessment/CAPA tabs; activity; provenance/source footnote; export permitted rows. Synthetic supplier uses invented demo code and persistent `SYNTHETIC` label.

### 5.2 Sustainability Assessment and Corrective Actions

**Major capability (P0):** create assessment, record findings and create corrective actions that require review before closure.

**Minor controls:** choose supplier; period; rubric version; enter criterion response/score; attach evidence; Save Draft; Validate; Submit for Review; Approve/Reject; create Finding; assign owner; set due date; record response; upload evidence; request revision; verify evidence; close action. Score rubric/weights are configurable and must not be represented as a proprietary Toyota scoring method.

### 5.3 Purchase Request (PR)

**Major capability (P0):** create PR from MRP shortage with traceable source requirement.

**Minor controls:** Create from shortage; prefill part/quantity/need-by/factory/warehouse/MRP reference; edit permissible fields; add line; validate positive quantity and active part/supplier context; Save Draft; Submit for Approval; Approve/Reject/Request Revision; show approval timeline; prevent detached/untraceable PR from shortage-generated handoff.

### 5.4 Purchase Order (PO)

**Major capability (P0):** create/approve/send PO while enforcing approval policy.

**Minor controls:** Create from approved PR; view PR/MRP link; supplier; line/quantity; requested date/ETA; select configured demo supplier; save draft; validate outstanding quantity; submit approval; show approval state; send only after required approvals; cancel eligible unsent draft with reason; view history and status. Do not implement invoice/payment/accounting.

### 5.5 Supplier Confirmations and Supplier Receipt Progress

**Major capability (P0):** display supplier response and reconcile projected inbound versus physical receipt.

**Minor controls:** filter by PO/status/ETA; open confirmation; show ordered, confirmed, received and outstanding quantities separately; supplier response history; flag ETA/quantity exception; procurement can review/acknowledge exception; navigate to linked warehouse GRN. Supplier confirmation affects projected inbound only; no on-hand stock movement occurs at confirmation time.

**Ownership rule:** Procurement manages supplier/PO lifecycle and receipt visibility; Warehouse Staff physically posts GRN. `Supplier Receipts` must link to the GRN and cannot create a duplicate posting.

**P1:** procurement dashboard KPIs are deferred until core P0 transactions are stable.

---

## 6. U7 — Supplier Portal User

**Main output:** submit a supplier-scoped PO confirmation or corrective-action response.

```mermaid
flowchart TD
  A[/supplier/dashboard] --> B[Assigned PO list]
  A --> C[Assigned Corrective Actions]
  B --> D[Supplier PO Detail]
  D --> E[Confirm / Partial Confirm]
  E --> F[Enter confirmed qty + ETA + note]
  F --> G{Validation + supplier scope pass?}
  G -->|No| F
  G -->|Yes| H[Submit confirmation]
  H --> I[Projected inbound updated; Procurement notified]
  C --> J[Corrective Action Detail]
  J --> K[Submit response / evidence]
  K --> L[Procurement review]
  L --> M{Accepted?}
  M -->|No| N[Revision requested]
  N --> K
  M -->|Yes| O[Corrective action verified/closed]
```

### 6.1 Supplier Dashboard and Assigned POs

**Major capability (P0):** expose only the authenticated supplier's assigned PO and corrective-action work.

**Minor controls:** list search/filter/sort/pagination; open PO; read PO items/dates/status; display ordered/previously confirmed/received/outstanding quantity; open confirmation form; view response history; notification link; profile limited to allowed demo fields.

### 6.2 PO Confirmation

**Major capability (P0):** submit confirmation or partial confirmation.

**Minor controls:** select confirmation type; enter confirmed quantity (positive and no greater than allowed outstanding quantity); ETA; exception reason/note when needed; Validate; Submit; Cancel; show success/reference and submission history. Server rechecks supplier-to-PO linkage and current PO state at submit time.

A confirmation changes expected/projected inbound only. It does not post Goods Receipt, change on-hand stock, or mark material physically received.

### 6.3 Corrective Action Response

**Major capability (P0):** submit response/evidence against assigned corrective action.

**Minor controls:** show requirement/finding/due date; enter response; attach evidence to private storage; Submit; view status; respond to revision request; no action outside supplier scope is accessible.

### 6.4 Supplier Profile

Only permitted demo contact/profile fields can be viewed or updated. A Supplier Portal account cannot change its supplier identity, access other supplier records, browse all supplier assessments, or edit a PO created by another supplier.

---

## 7. U4 — Production Planner: Production & Material Planning

**Main output:** versioned production plan, immutable MRP snapshot, released production order, production completion event and finished-goods receipt reference handed to Warehouse.

```mermaid
flowchart TD
  A[Production Overview] --> B[Factory Master / Capacity Scenarios]
  A --> C[Demand Plans Released to Production]
  C --> D[Create Production Plan]
  B --> D
  D --> E[Plan Detail / rolling 3-month horizon]
  E --> F[Freeze / Submit / Approve / Release]
  F --> G[Select active BOM revision]
  G --> H[Run MRP]
  H --> I{Material state}
  I -->|AVAILABLE| J[Production order can proceed if capacity valid]
  I -->|ON_ORDER| K[Review inbound and availability timing]
  I -->|SHORTAGE| L[Create linked PR draft - Procurement]
  K --> J
  L --> M[Procurement approves PR/PO and sends PO]
  M --> N[Supplier confirmation updates projected inbound only]
  N --> H2[Re-run MRP with confirmed inbound; classify ON_ORDER where applicable]
  H2 --> I
  N --> O[Warehouse posts physical GRN when goods arrive]
  O --> H3[Re-run MRP with updated stock snapshot]
  H3 --> I
  J --> N[Create Production Order]
  N --> O[Material + capacity gate]
  O -->|Fail| P[Request authorized override with reason]
  O -->|Pass| Q[Release / Start Production]
  P --> Q
  Q --> R[Material Issue]
  R --> S[Progress Events]
  S --> T[Complete Production]
  T --> U[Create finished-goods receipt reference]
  U --> V[Warehouse posts finished-goods GRN]
  V --> W[Finished Goods Inventory updated]
```

### 7.1 Production Overview, Factory Master and Capacity Scenarios

**P0:** show public production actuals by period/region; maintain demo factory and capacity scenario.

**Minor controls:** period/region/provenance filters; Apply/Reset; actual/plan selector where comparable; factory search/detail; create/edit demo capacity; set effective period, shifts, downtime and capacity values with units; compare scenario; select scenario; save/activate version; show source or synthetic label. Capacity is not represented as actual current Toyota factory capacity.

### 7.2 Production Plans

**P0:** create plan only from a demand plan that is `Approved` and explicitly `Released to Production`; support rolling three-month plan and freeze.

**Minor controls:** Create Plan; choose Demand Plan in `Released to Production` state; choose factory/capacity scenario; set period/region/horizon; generate/edit lines; recalculate; inspect capacity warnings; Save Draft; Submit for Review; Approve/Reject/Request Revision; Release; Freeze Period; Request Adjustment; compare versions; show immutable approval/release history. Any frozen-period override needs permission, reason and audit.

### 7.3 BOM Management

**P0:** maintain versioned synthetic BOM with effective date and part quantities.

**Minor controls:** search model/variant; Create BOM; select model/variant; revision identifier; effective date range; Add/Remove unsaved component; enter quantity and unit; Validate part links and effective dates; Save Draft; Activate Revision; Duplicate Revision; view prior revisions. An MRP run must retain the exact BOM version used.

### 7.4 MRP Runs and Material Shortages

**P0:** create reproducible MRP snapshots and classify each requirement as `AVAILABLE`, `SHORTAGE` or `ON_ORDER`.

**Minor controls:** choose released production plan; select date/input versions; Run MRP; show job status (queued/running/succeeded/failed); refresh; open MRP detail; filter by part/status/factory/need-by; sort/pagination; inspect gross/net requirement, available stock, inbound, safety stock and source versions; export run summary; Create PR Draft for eligible shortage. Rerun creates a new immutable MRP ID; never overwrite an existing snapshot.

### 7.5 Production Orders and Progress

**P0:** create and manage production order; block release if material/capacity conditions fail except authorized audited override; post material issue and completion to inventory.

**Minor controls:** create order from plan; inspect linked MRP/BOM; Check Material; Check Capacity; Request Override; approve override if configured; Release; Start; Add Progress Event; Put On Hold; Resume; Record Material Issue; Complete Production; create/view the linked finished-goods receipt reference; show raw-material ledger entry and finished-goods ledger entry only after Warehouse posts GRN; view history. Production must not directly post the Warehouse receipt.

**P1:** plan-vs-actual comparison only when metric, period, region and grain are comparable (`FR-PRD-10`).

---

## 8. U5 — Warehouse Staff: Inventory & Warehouse Control

**Main output:** consistent stock balances backed by immutable inventory movements.

```mermaid
flowchart TD
  A[Inventory Overview] --> B[Stock Balances]
  A --> C[Stock Ledger]
  A --> D[Warehouse Master]
  A --> E[Goods Receipt]
  A --> F[Goods Issue]
  A --> G[Transfer]
  A --> H[Stock Policy / Alerts]
  E --> I[Validate source + outstanding qty]
  I --> J[Post GRN atomically]
  F --> K[Check available stock]
  K --> L[Post issue atomically]
  G --> M[Submit / approve transfer]
  M --> N[Dispatch to in-transit]
  N --> O[Destination receive]
  H --> P[Alert / acknowledgement only]
```

### 8.1 Inventory Overview, Balances and Ledger

**P0:** show balance by warehouse/item and separately expose on-hand, available, reserved, on-order and in-transit values.

**Minor controls:** warehouse/item/part/category filters; search/clear; Apply/Reset; sort/pagination; balance drill-down; View Ledger; unit display; provenance status; refresh; export authorized results. Ledger row is immutable; user can open source receipt/issue/transfer/adjustment/production reference.

### 8.2 Warehouse Master

**P0:** manage eligible demo warehouses under configured admin/warehouse permissions.

**Minor controls:** search; create/edit eligible demo warehouse; status active/inactive; type/location; view stock and transaction dependencies; deactivate only when no new transactions can target it; preserve historical references.

### 8.3 Goods Receipt (GRN)

**P0:** post physical receipt from approved supplier/PO or other configured eligible source.

**Minor controls:** New GRN; select PO/source; display ordered, confirmed, received and outstanding quantities; enter received quantity by line; partial receipt support; record arrival date and evidence; Validate; confirm post; show receipt ID, ledger movement and remaining PO quantity. Quantity above outstanding is rejected. Duplicate retry does not create another receipt.

### 8.4 Goods Issue

**P0:** issue raw material or other eligible stock only when available quantity is sufficient.

**Minor controls:** New Issue; select warehouse/item/source production order; enter quantity and reason; Check Availability; Validate; Confirm Issue; show ledger/balance result. For production material issue, the production-order service records the issue linked to the order; Warehouse can inspect the posted movement. Do not make a second manual issue for the same production event.

### 8.5 Stock Transfers

**P0:** transfer between demo warehouse/dealer locations with a persistent in-transit state.

**Minor controls:** Create Transfer; source/destination; item/quantity; availability check; Submit Approval; Approve; Dispatch; Receive Transfer; Report Discrepancy; view source and destination movement references; partial receipt if configured by source flow. Dispatch moves quantity to in-transit; destination on-hand increases only on receipt. Retries are idempotent.

### 8.6 Stock Adjustment, Policies and Alerts

**P0:** authorized adjustment with reason/approval; active stock policy and low-stock alert.

**Minor controls:** Request Adjustment; display before/after quantities; enter reason/evidence; Submit; Approve/Reject; post adjustment/reversal; create/edit/activate stock policy; select scope/effective date; Recalculate Alerts; Acknowledge Alert; filter severity/status; open related stock. Alerts do not automatically update inventory or create purchase orders.

**P1:** Days of Supply and Dealer Stock Swap recommendation. DoS must display demand source/period. Accepting a stock-swap recommendation creates a transfer draft only; no auto-transfer (`FR-INV-08`, `FR-INV-09`).

---

## 9. U6 — Logistics Staff: Logistics & Fulfillment

**Main output:** allocated and reserved finished goods, dispatched shipment, valid event timeline and POD.

```mermaid
flowchart TD
  A[Fulfillment Overview] --> B[Allocation]
  B --> C[Check eligible finished goods]
  C --> D{Available quantity sufficient?}
  D -->|No| E[Show shortage / revise quantity]
  E --> B
  D -->|Yes| F[Create allocation]
  F --> G[Submit / approve allocation]
  G --> H[Reserve stock]
  H --> I[Create shipment]
  I --> J[Select carrier + transport mode + route scenario]
  J --> K[Validate / Ready for Dispatch]
  K --> L[Dispatch]
  L --> M[In-transit + tracking events]
  M --> N[Capture POD]
  N --> O{POD qty and state valid?}
  O -->|No| P[Exception / discrepancy]
  P --> N
  O -->|Yes| Q[Delivered/partial delivered + stock reconcile]
```

### 9.1 Fulfillment Overview and Allocation

**P0:** allocate finished goods without exceeding available quantity and reserve them against double allocation.

**Minor controls:** dealer/market/period filters; view demand; item and quantity selection; Check Finished Goods Availability; Partial Allocate; Submit; Approve; Reserve Stock; inspect quantity available/reserved; show allocation history and links to demand/production/inventory; refresh and export. Insufficient available stock blocks submission unless an authorized override path is explicitly configured.

### 9.2 Shipment Planning and Route Scenarios

**P0:** create shipment from approved allocation/reservation; select and retain demo route/mode scenario.

**Minor controls:** Create Shipment; choose approved allocation; add eligible items/quantities; select demo carrier; select transport mode; select route scenario; view origin/destination and scenario inputs; Validate Shipment; Ready for Dispatch; Cancel eligible draft; show references. Route scenarios are simulated/configured and do not use live traffic or live GPS.

### 9.3 Dispatch and Tracking Timeline

**P0:** dispatch shipment and append ordered valid events.

**Minor controls:** validate reserved quantity/readiness; Dispatch confirmation; show dispatched time; add Tracking Event; select allowed event type/state; event timestamp/note/evidence; Report Exception; Resolve Exception; view timeline sorted by occurred time; reject invalid state transition or duplicate event; display event provenance `SIMULATED`.

### 9.4 Proof of Delivery

**P0:** reconcile POD quantity to dispatched outstanding quantity and complete delivery correctly.

**Minor controls:** Create POD; record received quantity, recipient/confirmation details and timestamp; attach evidence privately if supported; Validate POD; Confirm Delivery; Report Delivery Discrepancy; show delivered/outstanding quantities; export POD where permitted. Received quantity cannot exceed outstanding dispatched quantity. Partial delivery leaves a valid remaining quantity and exception/follow-up state rather than falsely marking all units delivered.

**P1:** on-time delivery, shipment lead time and CO2e estimate only when all required values are present (`FR-LOG-07`, `FR-LOG-08`).

---

## 10. Shared governance and cross-cutting screens

### 10.1 Approval Inbox and History

**P0:** role-scoped approvals with durable decisions.

Minor controls: Pending/History tabs; filter by type/status/date/submitter; search; open target record; view required role and supporting evidence; Approve; Reject; Request Revision; decision confirmation; mandatory rejection/revision comment; timeline; history filtering/export if permitted. Approval state changes only through the backend workflow service.

### 10.2 Reports and Cross-module Traceability

**P0:** core module reports and record-level upstream/downstream references. Report filters must preserve period, region, metric, provenance, source grain and units.

Minor controls: choose report; select filters; Apply/Reset; chart drill-down; table; sort/pagination; tooltip/metric definition; open record; Export CSV/XLSX/PDF only where implemented, including generation time, filters, data status, sources and simulation disclaimer.

**P1:** full Lineage Explorer and end-to-end timeline enhancements where identified by PRD (`FR-DATA-08`, `FR-WF-06`).

**OICA:** dedicated Industry Benchmark view; never combine OICA production with Toyota actuals in the same actual KPI.

### 10.3 Data & Sources

**P0:** Source Catalog, Import Center, Import Detail, Data Quality and Parameter Catalog needed to validate/publish source data and configure scenario inputs.

Minor controls: upload file; select source type; parse workbook; choose/map sheet/columns; validate; preview accepted/rejected rows; download error report; reconcile June/September snapshots; publish validated batch with admin permission; cancel unpublished batch; inspect checksum/sheets/period/unit/source; review quality issue; search parameters; create/edit/activate/deactivate version; retain provenance/validity/scope. P1 Lineage Explorer provides KPI → fact → source trace.

### 10.4 Administration

**P0:** Users, Roles/Permissions, Master Data, Workflow Settings, Audit Logs and supported System Settings.

Minor controls: create/edit user; assign role; activate/deactivate; trigger secure password reset; create/edit role; assign/remove permission; test-access preview if implemented; create/edit/activate/deactivate master record; view dependencies; configure approval route/notification rule; preview state transition; save; cancel; view audit history. All configuration changes are audited. No public self-registration.

### 10.5 Notifications, Global Search, Profile and Audit

**P0:** notification list and links, global authorized search, profile/session controls and audit records.

Minor controls: open notification; mark one/all read; navigate linked entity only after authorization; search by allowed ID/code/name; clear search; profile; sign out; view activity; filter audit log by actor/action/entity/date. A notification link must not bypass destination authorization.

---

## 11. End-to-end handoff: demand to delivery

| Step | User / service owner | Input | Action and business guard | Output / next owner |
|---|---|---|---|---|
| 1 | Admin / Data ingestion | Public source workbooks | Stage, normalize, validate and publish; prevent June/September overlap duplication | Public facts + provenance → Sales/Production analytics |
| 2 | U2 Sales Planner | Public sales history + demo dealer demand | Run baseline forecast; capture demo dealer order; review and approve plan | Approved/released Demand Plan → U4 |
| 3 | U4 Production Planner | Demand Plan in `Released to Production` state + factory/capacity + BOM | Create rolling production plan; respect freeze; run immutable MRP | Material requirements → U3/U5/U4 |
| 4A | U3 Procurement Staff | MRP shortage requirement | Create linked PR; approve; create and approve PO; send | Approved PO → U7/U5 |
| 4B | U7 Supplier Portal | Assigned PO | Confirm/partially confirm quantity and ETA; supplier scope enforced | Projected inbound only → U3/U4 |
| 5 | U5 Warehouse Staff | Physical goods + approved PO | Post partial/full GRN and ledger atomically | On-hand raw material + receipt link → U4 |
| 6 | U4 Production Planner | Released plan + material/capacity | Release production order; issue material; record progress; complete | Raw stock decreases; finished stock increases → U5/U6 |
| 7 | U6 Logistics Staff | Approved demand/allocation | Allocate and reserve finished goods; create shipment | Shipment ready → U6 dispatch |
| 8 | U6 Logistics Staff | Ready shipment | Dispatch; record event-based tracking; capture POD | In-transit/delivered state and destination receipt where managed |
| 9 | System / U8 Management | Events, stock and source records | Refresh permitted KPI, timeline, reports and audit view | End-to-end traceability |

### 11.1 Cross-module invariants

- Approval/release status is a backend business state, not a frontend toggle.
- Supplier confirmation is not physical receipt.
- Physical receipt, issue, transfer and adjustment are ledger-backed atomic transactions.
- Production issue/completion are explicit stock-posting operations.
- Allocation and reservation cannot oversubscribe available finished goods.
- Dispatch and POD cannot exceed the linked reservation/shipment quantities.
- Retry must not duplicate any stock or fulfillment mutation.
- Every downstream record preserves upstream IDs and correlation references.
- Provenance follows the source/transaction; a public source row must never be attached to a synthetic transaction as if it created that transaction.

---

## 12. Screen implementation sequence: minor to major

| Order | Build first | Then implement | Completion check |
|---|---|---|---|
| 1 — Shared minor controls | App shell, breadcrumb, sidebar, topbar, context selectors, search, notifications, table/form primitives, status/provenance chips, loading/empty/error states | Role-based menu visibility and route guards | All controls have valid destinations/actions and accessible states |
| 2 — Read-only major screens | Overview cards, sales/public actual views, supplier aggregate, production actual, inventory read views, report shells | Filters, sorting, pagination, drill-down and exports where required | Data grain, unit, source and permission scope are correct |
| 3 — Source and master data | Source upload/staging/validation/publish; country/region/master/parameter screens | Audit, data quality and lineage links | Gate A passes |
| 4 — Module CRUD and versions | Forecast runs, dealer orders, assessments/CAPA, PR/PO drafts, capacity, BOM, production plans, GR/GI/transfers, route/shipments | Edit/version, validation, detail tabs and record history | No state transition bypass or overwritten history |
| 5 — Workflow gates | Approval Inbox, submit/approve/reject/revise/release/freeze, supplier confirmation | Notification/audit events and role-scoped queues | Gate B and C pass |
| 6 — Inventory/production transactions | MRP, PR generation, GRN posting, material issue/completion, reservation | Concurrency, idempotency, ledger reconciliation | Gate D passes |
| 7 — Fulfillment transactions | Allocation, shipment readiness, dispatch, tracking, POD | Partial delivery and exception states | Gate E passes |
| 8 — P1 enhancements | DoS, stock swap, recommendations, detailed procurement/logistics KPIs, lineage/timeline, plan-vs-actual, CO2e when inputs complete | Additional reporting and comparison states | P0 remains green; P1 tests pass independently |

---

## 13. Route, permission and quality acceptance checklist

- [ ] Public routes match the PRD and have working navigation.
- [ ] No public self-registration is present.
- [ ] Each of the eight authenticated roles lands in the correct workspace and sees only permitted actions.
- [ ] Supplier Portal verifies supplier scope on all list, detail and mutation requests.
- [ ] Canonical child routes remain inside PRD route namespaces.
- [ ] Filters, sort, pagination, row actions, tabs and back navigation preserve expected context.
- [ ] Every primary control performs its advertised behavior or is disabled with a reason.
- [ ] Every form has client feedback and authoritative server validation.
- [ ] Every P0 business mutation has permission, state, quantity, idempotency and audit checks as applicable.
- [ ] All operational transactions display `SIMULATED` where synthetic.
- [ ] Loading, empty, invalid, no-access, not-found, conflict, success, partial and exception states are designed and tested.
- [ ] Keyboard and reduced-motion behavior follow `design.md`.
- [ ] No live GPS, live supplier feed or Toyota internal integration is implied.

---

**End of document — APP-FLOW.md v1.0**
