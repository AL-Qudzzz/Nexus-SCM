# SCM NEXUS — DATA FLOW DIAGRAM (DFD)
## DFD Level 0, Level 1, Level 2, Data Stores, Data Dictionary, CRUD Matrix, and Integration Contracts

| Metadata | Detail |
|---|---|
| Product | SCM Nexus — Toyota Integrated Supply Chain Management |
| Source documents | `PRD_SCM_Nexus_Toyota.md` and `SCM_Nexus_Complete_Flowchart.md` |
| PRD baseline | Version 1.0 — 1 December 2026 |
| Artifact | Data Flow Diagram & Data Movement Specification |
| Scope | Public website/authentication, source-data ingestion, five SCM modules, workflow, reporting, administration |
| Architecture basis | Modular monolith, FastAPI, PostgreSQL, worker/queue for import, forecast, and MRP |
| Diagram language | Mermaid |
| Status | Design specification for database, API, backend domain services, and technical review |

> **Product and data boundary.** SCM Nexus is a conceptual/academic platform based on public Toyota sources, historical process references, synthetic operational transactions, and industry benchmarks. It is not Toyota's internal system. Public actual data, case references, simulated transactions, and industry benchmarks must remain distinguishable in every relevant data flow, data store, dashboard, and export.

---

# 0. DFD scope, notation, and modelling rules

## 0.1 What this DFD describes

This document describes where data originates, how it enters the application, which process transforms it, where it is stored, which process reads it next, and which output is returned to a user or another process.

This is not an activity flowchart:
- A **flowchart** describes sequence, decisions, user actions, and state transitions.
- A **DFD** describes data movement, transformation, storage, and exchange.
- Approval, validation, and business-rule decisions appear in a DFD only when they transform, accept, reject, or route data.

The detailed user actions and button behavior remain in `SCM_Nexus_Complete_Flowchart.md`. This document complements it by describing the data exchanged when those actions occur.

## 0.2 DFD notation

| Symbol in Mermaid | DFD meaning | Example |
|---|---|---|
| Rectangle `[E1: ...]` | External entity / data source / data recipient | Internal user, supplier user, source files |
| Rounded process `((P5.1 ...))` | Process that transforms or routes data | Create Demand Plan |
| Cylinder `[(D6: ...)]` | Data store / persisted data | Demand records |
| Arrow `-->` | Data flow | Demand plan payload |
| Arrow label | Name/content of data flow | Approved demand plan |
| Dashed arrow `-.->` | Read-only reference, notification, or optional relationship | Source metadata, notification |
| Process numbering | Decomposition hierarchy | P5 → P5.1 → P5.1.1 |

For this document:
- **Level 0** means the system context diagram: one SCM Nexus process and its external entities.
- **Level 1** decomposes SCM Nexus into its major data-processing processes.
- **Level 2** decomposes each major process into more detailed sub-processes.
- Store IDs (`D1`, `D2`, …) remain consistent across all levels.
- Process input/output at a child level must be reconcilable with the parent process. This is called **balancing**.

## 0.3 Important modelling decisions

1. Five modules are not five separate applications. They are domain processes in one modular monolith.
2. PostgreSQL is the shared persistent system of record. One module must not directly mutate another module's UI state.
3. Cross-module integration occurs through persisted domain records, controlled service operations, and workflow events.
4. The diagrams show logical data movement; they do not prescribe physical microservices.
5. Data ingestion, forecast, and MRP may run asynchronously through a worker/queue, but their input/output contracts remain part of the same logical DFD.
6. No direct integration with Toyota ERP, MES, TMS, or DMS is included in the MVP.
7. No live GPS/telematics feed is included. Logistics tracking is event-based and simulated.
8. No live supplier transaction feed is included. Supplier profiles, PO interactions, and individual receipt records are synthetic.
9. Any process that changes stock must produce a ledger movement and a corresponding balance change in one atomic database transaction.
10. Workflow event, audit, and notification records must not be confused with the operational business record itself.

---

# 1. External entities

External entities are people, systems, or files outside the logical SCM Nexus application boundary.

| ID | External entity | Role in DFD | Data sent to SCM Nexus | Data received from SCM Nexus |
|---|---|---|---|---|
| E1 | Public visitor / guest | Uses public website without a session | Page requests, navigation requests | Homepage, About, module overview, source/disclaimer information, login route |
| E2 | Internal operational user | Sales Planner, Procurement Staff, Production Planner, Warehouse Staff, Logistics Staff | Credentials, filters, CRUD forms, transaction commands, review comments, approval decisions | Role-specific dashboard, records, validation results, transaction status, notifications, reports |
| E3 | Supplier Portal user | External-facing synthetic supplier account | Credentials, PO confirmation, partial confirmation, ETA, exception note, corrective-action response/evidence, allowed profile updates | Assigned POs, assigned corrective actions, PO details, confirmation result, review result, notification |
| E4 | System Administrator | Manages users, permissions, source imports, master data, parameters, and configuration | User/role changes, uploads, source mappings, validation/publish commands, master/configuration changes | Import results, validation issues, user/role status, audit data, system configuration status |
| E5 | Management / Auditor | Read-only oversight role; logically distinct from operational users | Dashboard/report queries, filter criteria, audit/lineage queries | Consolidated KPI, report, approval history, source lineage, audit records |
| E6 | Public source documents/files | Files supplied to the application through an authorized upload | Toyota production/sales/export workbooks, Sustainability Data Book, Integrated Report, historical case paper, OICA workbook | No direct response; the application records source metadata and import outcome |

### 1.1 External entity boundaries

- E2, E3, E4, and E5 are user categories. They may use the same browser and authentication process but receive different permissions/data scopes.
- E6 is not a live external API. It represents files that an administrator provides to the import process.
- Public source files are not treated as operational Toyota transaction feeds.
- Supplier Portal records are demonstrative synthetic interactions and must be scoped to the authenticated supplier account.

---

# 2. Data stores

Data stores are logical PostgreSQL data groups. They may be implemented as separate tables, schemas, or domain-owned table groups while remaining in one database.

## 2.1 Data store catalogue

| Store ID | Data store | Principal tables/entities from PRD | Purpose | Data status |
|---|---|---|---|---|
| D1 | Identity, Roles, Permissions & Sessions | `users`, `roles`, `permissions`, role-permission assignments, user-role assignments, session/revocation records | Account identity, login context, RBAC and session state | Application security data |
| D2 | Source Governance & Import Staging | `source_documents`, `import_batches`, `import_rows`, `data_lineage`, `data_quality_issues`, source metadata, reconciliation results | Source catalog, file upload metadata, staging rows, data quality and lineage | Metadata for all provenance classes |
| D3 | Toyota Public Actuals & Public Aggregates | `sales_actuals`, `sales_by_region`, `production_actuals`, `production_by_region`, `export_actuals`, `exports_by_region`, `electrified_sales`, `lexus_sales`, public supplier/logistics aggregates where loaded | Normalized actual data from public Toyota workbooks/reports | `REAL_PUBLIC` |
| D4 | Industry Benchmarks | `industry_production_benchmarks` | OICA country/region production benchmark separated from Toyota actuals | `INDUSTRY_CONTEXT` |
| D5 | Master Data & Parameter Catalogue | `countries`, `regions`, `region_mapping_versions`, `periods`, `factories`, `vehicle_categories`, `vehicle_models_demo`, `parts_demo`, `warehouses_demo`, `dealers_demo`, `suppliers_demo`, `supplier_parts_demo`, carrier references, historical and synthetic parameter records | Shared reference/master records and scenario parameters | Mixed: public reference, `CASE_REFERENCE`, and `SYNTHETIC`; each row labelled |
| D6 | Demand Management | `forecast_runs`, `forecast_values`, `dealer_orders_demo`, `dealer_order_lines`, `demand_plans`, `demand_plan_lines` | Forecast, dealer demand, demand scenarios, approved demand plans | Forecast may be derived from public actuals; dealer order and plan transactions are `SYNTHETIC` |
| D7 | Supplier & Procurement Transactions | `supplier_assessments`, `supplier_assessment_items`, `corrective_actions`, `purchase_requests`, `purchase_request_lines`, `purchase_orders`, `purchase_order_lines`, `supplier_confirmations`, `supplier_receipts` | Supplier lifecycle, assessment, corrective action, PR, PO, confirmation and supplier receipt records | Operational transaction records are `SYNTHETIC` |
| D8 | Production & MRP | `bom_headers`, `bom_items`, `factory_capacity_scenarios`, `production_plans`, `production_plan_lines`, `mrp_runs`, `material_requirements`, `production_orders`, `production_progress_events` | Production plan, BOM, MRP result, shortage, production order and progress | Operational plans/BOM/capacity/orders are `SYNTHETIC`; historical source facts remain in D3 |
| D9 | Inventory & Warehouse | `inventory_balances`, `inventory_movements`, `goods_receipts`, `goods_issues`, `inventory_reservations`, `stock_transfers`, `stock_policies`, `stock_alerts` | Stock balances, immutable movements, receipt/issue, transfers, reservation, policies and alerts | Operational inventory is `SYNTHETIC` |
| D10 | Logistics & Fulfillment | `allocation_plans`, `allocation_lines`, `route_scenarios`, `shipments_demo`, `shipment_items`, `tracking_events`, `proof_of_delivery` | Allocation, routes, shipments, tracking and proof of delivery | Operational logistics is `SYNTHETIC` |
| D11 | Workflow, Approvals, Audit & Notifications | `approvals`, `approval_actions`, `workflow_events`, `audit_logs`, `notifications` | Approval queue/history, state-transition events, audit records and in-app notifications | Application event/security records, linked to all transaction provenance |

## 2.2 Data store design principles

- Each store has a stable owner domain, even though all stores use PostgreSQL.
- Each business record has a stable primary key and a readable document number where applicable.
- Store D11 records workflow/audit metadata. It does not replace the transaction record in D6–D10.
- D9 is the source of truth for operational stock balance and stock movement.
- D7 supplier confirmation is a source of **projected inbound**; it is not an on-hand stock movement.
- D3 and D4 must remain separate. OICA benchmark is not Toyota production actual.
- D2 stores source metadata and row-level lineage; it should not become an unstructured duplicate of every business table.
- D5 is the reference/master store. Transactional history remains in the appropriate domain store.
- Immutable/append-only records include inventory movements and workflow events. Corrections use reversal/adjustment records.

---

# 3. DFD Level 0 — System Context Diagram

**Single process:** P0 — SCM Nexus Integrated Supply Chain Management System.

```mermaid
flowchart LR
    E1[/'E1 — Public Visitor / Guest'/]
    E2[/'E2 — Internal Operational User'/]
    E3[/'E3 — Supplier Portal User'/]
    E4[/'E4 — System Administrator'/]
    E5[/'E5 — Management / Auditor'/]
    E6[/'E6 — Public Source Documents & Files'/]
    P0(("P0 — SCM NEXUS<br/>Integrated Supply Chain<br/>Management System"))

    E1 -->|Page requests, navigation, sign-in request| P0
    P0 -->|Public pages, module overview, source/disclaimer content| E1
    E2 -->|Credentials, filters, forecasts, orders, plans, operational commands, review input| P0
    P0 -->|Dashboard, analytics, business records, validations, workflow status, notifications| E2
    E3 -->|Supplier credentials, PO confirmations, ETA, exceptions, corrective-action responses/evidence| P0
    P0 -->|Assigned PO data, assigned corrective actions, confirmation/review outcomes| E3
    E4 -->|User/role changes, source uploads, import mapping, publish decisions, master/configuration updates| P0
    P0 -->|Import status, row validation, reconciliation, account/configuration status, audit feedback| E4
    E5 -->|Report queries, KPI filters, approval/audit/lineage queries| P0
    P0 -->|Consolidated reports, KPI, approval history, audit trail, data lineage| E5
    E6 -->|Source file contents and source metadata when uploaded| P0
```

## 3.1 Level 0 input/output balancing

| External entity | Input to P0 | Output from P0 |
|---|---|---|
| E1 Guest | Page/navigation request, login route request | Public website content and navigation response |
| E2 Internal user | Auth credentials, read queries, create/update commands, approval input | Auth result, role-specific screens/data, status, errors, notifications |
| E3 Supplier Portal user | Supplier credentials, confirmation, ETA, exception, evidence | Only assigned PO/action information and submission outcome |
| E4 System Administrator | Source file upload, user/role changes, data mapping, configuration, publish command | Import validation, reconciliation, publish status, administrative results |
| E5 Management/Auditor | KPI/report/audit/lineage queries | Read-only dashboard/report/traceability information |
| E6 Source files | Workbook/report/paper data and metadata | No direct response; source lineage and batch outcome are recorded internally |

### 3.2 Level 0 boundary exclusions

The context diagram intentionally does **not** show live flows from Toyota ERP, Toyota MES, Toyota TMS, Toyota DMS, live vehicle GPS/telematics, real supplier EDI/API feeds, or live commercial route/traffic optimization services. Those integrations are outside the PRD MVP scope.

---

# 4. DFD Level 1 — Decomposition of SCM Nexus

## 4.1 Level 1 process catalogue

| Process ID | Process name | Main input | Main output | Data stores |
|---|---|---|---|---|
| P1 | Public Website & Navigation | Guest page requests | Public pages, module overview, source/disclaimer content | Static application content; D2 for source metadata if viewed |
| P2 | Authentication, RBAC & Session Management | Credentials, session requests, account changes | Session, user context, authorized route, permission decision | D1 |
| P3 | Data Ingestion, Validation & Provenance | Source files, import mapping, validation/publish commands | Staged rows, normalized actuals, benchmarks, quality results, lineage | D2, D3, D4, D5 |
| P4 | Analytics, Dashboard & Reporting | KPI/report queries and data context | Dashboard widgets, charts, tables, exports, KPI definitions | Reads D2–D11 as needed; no business mutation |
| P5 | Demand & Sales Planning | Sales queries, forecast setup, dealer orders, demand plan operations | Forecasts, approved dealer orders, approved/released demand plans | D3, D5, D6, D9, D11 |
| P6 | Supplier Collaboration & Procurement | Supplier actions, assessments, PR/PO, confirmations, receipts | Supplier assessment, corrective action, PR, PO, confirmation, receipt | D5, D7, D8, D9, D11 |
| P7 | Production & Material Planning | Demand plan released to production, factory/capacity scenarios, BOM/MRP requests | Production plans, MRP, shortage/PR source, production orders, progress, production outputs | D5, D6, D7, D8, D9, D11 |
| P8 | Inventory & Warehouse Control | Receipts, issues, transfers, policies, reservations, adjustments | Stock balances, ledger movements, alerts, availability | D5, D6, D7, D8, D9, D10, D11 |
| P9 | Logistics & Fulfillment | Eligible demand, allocation, shipment, route, tracking, POD requests | Allocation, reservation, shipment, tracking, POD, fulfillment results | D5, D6, D9, D10, D11 |
| P10 | Workflow, Approval, Audit & Notification | Review submissions, decisions, events, recipient context | Approval decisions, event records, audit records, notifications | D1, D11 |
| P11 | Administration & Master Data | User/role/master/parameter/configuration commands | Updated access, master records, parameters and configuration | D1, D5, D9, D11 |

## 4.2 Level 1 DFD

```mermaid
flowchart LR
    E1[/'E1 Guest'/]
    E2[/'E2 Internal Users'/]
    E3[/'E3 Supplier Portal User'/]
    E4[/'E4 Administrator'/]
    E5[/'E5 Management / Auditor'/]
    E6[/'E6 Source Files'/]

    P1(("P1<br/>Public Website"))
    P2(("P2<br/>Authentication & RBAC"))
    P3(("P3<br/>Ingestion & Provenance"))
    P4(("P4<br/>Analytics & Reporting"))
    P5(("P5<br/>Demand & Sales"))
    P6(("P6<br/>Supplier & Procurement"))
    P7(("P7<br/>Production & MRP"))
    P8(("P8<br/>Inventory & Warehouse"))
    P9(("P9<br/>Logistics & Fulfillment"))
    P10(("P10<br/>Workflow, Approval,<br/>Audit & Notification"))
    P11(("P11<br/>Administration &<br/>Master Data"))

    D1[("D1 Identity / RBAC / Sessions")]
    D2[("D2 Source / Import / Quality / Lineage")]
    D3[("D3 Toyota Public Actuals / Aggregates")]
    D4[("D4 Industry Benchmark")]
    D5[("D5 Master Data / Parameters")]
    D6[("D6 Demand Records")]
    D7[("D7 Supplier / Procurement Records")]
    D8[("D8 Production / MRP Records")]
    D9[("D9 Inventory / Warehouse Records")]
    D10[("D10 Logistics / Fulfillment Records")]
    D11[("D11 Workflow / Audit / Notifications")]

    E1 -->|Page requests| P1
    P1 -->|Public content / navigation| E1
    E2 -->|Login credentials / session requests| P2
    E3 -->|Supplier credentials / session requests| P2
    E4 -->|Admin credentials / session requests| P2
    P2 <-->|Account and permission records| D1
    P2 -->|User context / role / permission scope| P5
    P2 -->|User context / role / permission scope| P6
    P2 -->|User context / role / permission scope| P7
    P2 -->|User context / role / permission scope| P8
    P2 -->|User context / role / permission scope| P9
    P2 -->|Admin authorization context| P11
    P2 -->|Authentication result| E2
    P2 -->|Supplier-scoped authentication result| E3
    P2 -->|Admin session result| E4

    E4 -->|Upload files / mappings / publish command| P3
    E6 -->|Workbook / report / source content| P3
    P3 <-->|Source, batch, staging, quality, lineage metadata| D2
    P3 -->|Normalized Toyota actuals and aggregates| D3
    P3 -->|Normalized OICA benchmark| D4
    P3 <-->|Region mapping / dimension lookup| D5
    P3 -->|Validation / reconciliation / publish result| E4

    E2 -->|Sales queries / forecast / dealer order / demand plan commands| P5
    P5 <-->|Public actuals read| D3
    P5 <-->|Region / model / dealer references| D5
    P5 <-->|Forecast / order / demand plan data| D6
    P5 <-->|Stock coverage read| D9
    P5 -->|Approval request| P10
    P10 -->|Approval outcome| P5

    E2 -->|Supplier / assessment / PR / PO / receipt commands| P6
    E3 -->|PO confirmation / corrective-action response| P6
    P6 <-->|Supplier / parts master read| D5
    P6 <-->|Assessment / corrective action / PR / PO / confirmation / receipt| D7
    P6 <-->|MRP shortage reference read| D8
    P6 -->|Physical receipt details| P8
    P6 -->|Approval request / supplier event| P10
    P10 -->|Approval outcome / notification instruction| P6
    P6 -->|Assigned supplier data / submission result| E3

    E2 -->|Production plan / BOM / MRP / order commands| P7
    P7 <-->|Demand plan and approved order data| D6
    P7 <-->|Factory / part / scenario parameters| D5
    P7 <-->|Production plan / BOM / MRP / order data| D8
    P7 <-->|Stock availability / reservation status| D9
    P7 <-->|Confirmed inbound quantity / ETA| D7
    P7 -->|Shortage reference / PR source data| P6
    P7 -->|Material issue / production completion data| P8
    P7 -->|Approval request / production event| P10
    P10 -->|Approval outcome| P7

    E2 -->|Receipt / issue / transfer / adjustment / policy commands| P8
    P8 <-->|Warehouse / item / part references| D5
    P8 <-->|Supplier receipt references| D7
    P8 <-->|Production issue / completion references| D8
    P8 <-->|Stock balances / movements / transfers / policy / alerts| D9
    P8 <-->|Allocation and shipment movement references| D10
    P8 -->|Stock coverage / availability| P5
    P8 -->|Material availability / movement result| P7
    P8 -->|Finished goods availability / reservation result| P9
    P8 -->|Approval request / stock event| P10
    P10 -->|Approval outcome| P8

    E2 -->|Allocation / shipment / route / tracking / POD commands| P9
    P9 <-->|Demand eligibility / order data| D6
    P9 <-->|Stock availability / reservation| D9
    P9 <-->|Shipment / allocation / tracking / POD data| D10
    P9 -->|Reservation / dispatch / delivery stock movement request| P8
    P9 -->|Fulfillment status / delivery feedback| P5
    P9 -->|Approval request / shipment event| P10
    P10 -->|Approval outcome| P9

    E2 -->|Approval decisions / review comments| P10
    E3 -->|Supplier response events| P10
    P10 <-->|User and approver permissions| D1
    P10 <-->|Approvals / events / audit / notifications| D11
    P10 -->|In-app notifications / approval result| E2
    P10 -->|Supplier-scoped notification / review result| E3
    P10 -->|Audit / approval history result| E5

    E4 -->|User / role / master / parameter / settings changes| P11
    P11 <-->|User / roles / permissions| D1
    P11 <-->|Master data / parameter records| D5
    P11 <-->|Policy and configuration records| D9
    P11 -->|Configuration audit event| P10
    P11 -->|Administrative result| E4

    E2 -->|Dashboard / report queries| P4
    E5 -->|KPI / report / lineage queries| P4
    P4 <-->|Source and lineage metadata read| D2
    P4 <-->|Toyota actuals read| D3
    P4 <-->|OICA benchmark read| D4
    P4 <-->|Master labels / mapping read| D5
    P4 <-->|Demand metrics read| D6
    P4 <-->|Procurement metrics read| D7
    P4 <-->|Production metrics read| D8
    P4 <-->|Inventory metrics read| D9
    P4 <-->|Logistics metrics read| D10
    P4 <-->|Workflow / audit metrics read| D11
    P4 -->|Role-scoped dashboard / report / export| E2
    P4 -->|Management report / KPI / traceability| E5
```

## 4.3 Level 1 balancing notes

- Visitor page requests are handled by P1.
- Authentication, account context, and authorization are handled by P2.
- Admin uploads and source reconciliation are handled by P3.
- Dashboard, KPI, exports, and reports are handled by P4.
- Demand, procurement, production, inventory, and logistics commands are handled by P5–P9.
- Supplier-specific commands are handled by P6 under E3's scoped session.
- Approval, audit, events, and notifications are handled by P10.
- User/role/master/parameter configuration is handled by P11.

## 4.4 Major data paths between modules

| Source process | Persisted handoff | Consumer process | Consumer use |
|---|---|---|---|
| P5 Demand | Demand plan in D6 after explicit release to production | P7 Production | Build production plan |
| P7 Production | MRP shortage and material requirement in D8 | P6 Procurement | Create PR draft |
| P6 Procurement | Supplier confirmation and confirmed inbound in D7 | P7 Production | Recalculate MRP using eligible inbound |
| P6 Procurement | Physical receipt reference in D7 | P8 Inventory | Post physical receipt and stock movement |
| P8 Inventory | Available stock and ledger in D9 | P7 Production | Evaluate material sufficiency |
| P7 Production | Material issue and production completion reference in D8 | P8 Inventory | Post issue to decrease raw material; post Warehouse GRN to increase finished goods |
| P8 Inventory | Finished goods availability in D9 | P9 Logistics | Check allocation eligibility |
| P9 Logistics | Allocation, reservation request, dispatch, POD data in D10 | P8 Inventory | Record reservation, dispatch movement, dealer receipt if managed |
| P9 Logistics | Fulfillment status in D10 | P5 Demand / P4 Analytics | Update order fulfillment visibility and KPI |
| P8 Inventory | Stock coverage in D9 | P5 Demand | Support demand recommendation and stock visibility |

---
# 5. DFD Level 2 — P1 Public Website & Navigation

**Parent process:** P1 — Public Website & Navigation  
**Input:** page/navigation requests from E1.  
**Output:** page content, navigation response, login route.

```mermaid
flowchart TD
    E1[/'E1 Public Visitor'/]
    P11(("P1.1 Resolve requested public route"))
    P12(("P1.2 Retrieve public page content"))
    P13(("P1.3 Retrieve module overview content"))
    P14(("P1.4 Retrieve source and methodology descriptions"))
    P15(("P1.5 Return navigation / authentication route"))
    D2[("D2 Source Catalog / metadata")]
    O[/'Public page response'/]

    E1 -->|GET /, /about, module anchor, data/method request| P11
    P11 -->|Route identifier| P12
    P12 -->|About/project content request| P13
    P13 -->|Module descriptions / workflow overview| O
    P12 -->|Source metadata request| P14
    P14 <-->|Source title, document code, public metadata| D2
    P12 -->|Sign-in navigation request| P15
    P15 -->|/login route| O
    P13 -->|Homepage / module content| O
    O -->|Rendered public response| E1
```

## 5.1 Public page data outputs

| Route/section | Data returned | Data source |
|---|---|---|
| `/` Homepage | Hero copy, five module summaries, workflow summary, provenance explanations, source list, disclaimer | Public application content; source references from D2 |
| `/about` | Project purpose, Toyota case-study context, conceptual limitations | Public application content |
| Modules section | Module number, title, function, route anchor | Public application content |
| Workflow section | Demand-to-delivery overview | Product workflow definition |
| Data & Method | Provenance definitions and source descriptions | D2 metadata and public application content |
| `/login` link | Login route only | Frontend navigation |

No private transaction data is exposed by P1.

---

# 6. DFD Level 2 — P2 Authentication, RBAC & Session Management

**Parent process:** P2 — Authentication, RBAC & Session Management  
**Input:** login credentials, session requests, forgot/reset requests, admin account changes.  
**Output:** session result, role/permission context, access denial, logout result.

```mermaid
flowchart TD
    E2[/'E2 Internal User'/]
    E3[/'E3 Supplier Portal User'/]
    E4[/'E4 System Administrator'/]
    P21(("P2.1 Receive authentication request"))
    P22(("P2.2 Validate credentials and rate limit"))
    P23(("P2.3 Load account and role"))
    P24(("P2.4 Resolve permissions and data scope"))
    P25(("P2.5 Create / refresh session"))
    P26(("P2.6 Revoke session / logout"))
    P27(("P2.7 Request password reset"))
    P28(("P2.8 Validate reset token and update password"))
    D1[("D1 Users / Roles / Permissions / Sessions")]
    D11[("D11 Audit / security events")]
    R[/'Authentication / access result'/]

    E2 -->|Internal email / password| P21
    E3 -->|Supplier email / password| P21
    E4 -->|Administrator credentials| P21
    P21 -->|Normalized authentication request| P22
    P22 <-->|Account credential state / lockout context| D1
    P22 -->|Verified identity or generic failure| P23
    P23 <-->|User account / active state / assigned roles| D1
    P23 -->|Active user identity| P24
    P24 <-->|Permission set / record scope| D1
    P24 -->|Authorized user context| P25
    P25 -->|Session token / revocation metadata| D1
    P25 -->|Security event| D11
    P25 -->|Session + role context| R
    R -->|Authorized session result| E2
    R -->|Supplier-scoped session result| E3
    R -->|Admin session result| E4

    E2 -->|Logout request| P26
    E3 -->|Logout request| P26
    E4 -->|Logout request| P26
    P26 -->|Revoke session| D1
    P26 -->|Logout/security event| D11
    P26 -->|Logout result| R

    E2 -->|Forgot password email request| P27
    E3 -->|Forgot password email request, where enabled| P27
    P27 -->|Reset token hash / expiry metadata| D1
    P27 -->|Generic reset request result| R

    E2 -->|Reset token + new password| P28
    E3 -->|Reset token + new password, where enabled| P28
    P28 <-->|Token status / user reference| D1
    P28 -->|Updated password hash / consumed token / session revocation| D1
    P28 -->|Password reset event| D11
    P28 -->|Reset result| R
```

## 6.1 Authentication data dictionary

| Data flow | Key fields | Validation |
|---|---|---|
| Login credentials | `email`, `password`, `client_context` | Email required/format; password required; rate limit |
| Verified identity | `user_id`, `account_status`, `role_ids` | Account must be active |
| Permission context | `permissions[]`, `resource_scope`, `role_code` | Must be loaded from server-side authorization store |
| Session record | `session_id`, `user_id`, `issued_at`, `expires_at`, `revoked_at` | Session must be revocable |
| Reset request | `email`, request metadata | Response must not reveal whether account exists |
| Reset token | token hash, expiry, used timestamp | One-time, not expired, linked to a valid account |
| Logout command | `session_id` | Revoke session and clear client state |

## 6.2 Access control data-flow rules

- Every protected route/action must be checked by the backend.
- The frontend may hide unauthorized controls, but this is not the security boundary.
- Supplier Portal queries must apply supplier ownership/scope in the backend.
- Password reset invalidates active sessions as specified by the PRD.
- Account deactivation blocks new authenticated access and permits session revocation.
- Management/Auditor receives read-only data access within authorized scope.

---

# 7. DFD Level 2 — P3 Data Ingestion, Validation & Provenance

**Parent process:** P3 — Data Ingestion, Validation & Provenance  
**Input:** source files, source metadata, mappings, import commands.  
**Output:** staging batches, normalized actuals, industry benchmarks, validation results, lineage.

```mermaid
flowchart TD
    E4[/'E4 System Administrator'/]
    E6[/'E6 Public Source Files'/]
    P31(("P3.1 Receive file and create import batch"))
    P32(("P3.2 Parse workbook / document"))
    P33(("P3.3 Map and normalize source fields"))
    P34(("P3.4 Validate rows and data semantics"))
    P35(("P3.5 Reconcile overlapping snapshots"))
    P36(("P3.6 Preview accepted / rejected rows"))
    P37(("P3.7 Publish normalized dataset"))
    P38(("P3.8 Create data lineage and import summary"))
    D2[("D2 Source / Import / Staging / Quality / Lineage")]
    D3[("D3 Toyota Public Actuals / Aggregates")]
    D4[("D4 Industry Benchmarks")]
    D5[("D5 Region / Period / Country / Metric Mappings")]

    E4 -->|Upload command, source code, mapping options| P31
    E6 -->|Original workbook / report / paper content| P31
    P31 -->|File reference, checksum, uploader, source metadata| D2
    P31 -->|Stored file reference| P32
    P32 -->|Parsed sheet/table/row/column payload| D2
    P32 -->|Parsed source structures| P33
    P33 <-->|Metric, unit, period, region mapping| D5
    P33 -->|Normalized staging rows| D2
    P33 -->|Normalized candidate records| P34
    P34 <-->|Validation rules and reference dimensions| D5
    P34 -->|Accepted/rejected rows and issues| D2
    P34 -->|Rows for snapshot comparison| P35
    P35 <-->|Existing overlapping facts / snapshot keys| D3
    P35 -->|Reconciliation results / selected snapshot version| D2
    P35 -->|Reconciled candidate rows| P36
    P36 -->|Preview counts and row samples| E4
    E4 -->|Publish approval / cancel / mapping correction| P36
    P36 -->|Publish-ready dataset| P37
    P37 -->|Toyota normalized actuals / aggregates| D3
    P37 -->|OICA benchmark values| D4
    P37 -->|Published batch state| D2
    P37 -->|Published fact references| P38
    P38 -->|Row-to-source lineage and batch summary| D2
    P38 -->|Import completion report| E4
```

## 7.1 Import sub-process and field mapping

| Sub-process | Input data | Transformation | Output |
|---|---|---|---|
| P3.1 Receive file | Uploaded file, source code, uploader | Store original file, compute checksum, create batch ID | `source_document`, `import_batch` |
| P3.2 Parse | Workbook sheets/rows/columns or report metadata | Extract structures without converting missing values to zero | Staging row payload |
| P3.3 Normalize | Source headers, metric labels, units, periods, regions | Map to canonical metric, period grain, unit, region, country | Normalized staging rows |
| P3.4 Validate | Normalized rows and dimensions | Validate required fields, period, unit, duplicates, value type, mapping | Accepted rows and `data_quality_issues` |
| P3.5 Reconcile | June and September 2026 snapshot overlaps | Compare same natural keys; select September as primary unless reconciliation indicates a revision requiring explicit handling | Reconciliation report |
| P3.6 Preview | Accepted/rejected staging rows | Calculate counts and present row issues | Preview result |
| P3.7 Publish | Approved publish command and valid rows | Upsert according to unique source key; preserve batch provenance | D3/D4 facts and published batch status |
| P3.8 Lineage | Published records and source row reference | Connect entity/fact row to source file/sheet/row/column | Data lineage and import summary |

## 7.2 Source normalization rules

| Source | Target store | Target data | Required treatment |
|---|---|---|---|
| Toyota workbook September 2026 | D3 | Sales, regional sales, production, regional production, exports, regional exports, electrified sales, Lexus sales | Primary quantitative source, through September 2026 |
| Toyota workbook June 2026 | D2 then D3 reconciliation | Overlapping public actuals | Reconciliation snapshot; do not append duplicate overlap |
| Sustainability Data Book 2025 | D3 and D2 | Supplier aggregate, sustainability/logistics aggregate indicators | Public aggregate only; not individual vendor transactions |
| Integrated Report 2024 | D2 and D5 | Process descriptions, supplier policy, E-TOSS context | `CASE_REFERENCE` metadata; not operational transaction logs |
| Historical Toyota SCM paper (2016) | D2 and D5 | Getsudo, TOSS, market-specific historical parameters | Preserve observed market, period, page, limitation |
| OICA 2026 workbook | D4 and D2 | Industry production benchmark | Must remain separate from Toyota actual |
| Synthetic seed dataset | D5 and transactional D6–D10 | Demo dealer, supplier, parts, BOM, stock, capacity, route, carrier, shipment | Mark `SYNTHETIC` and `is_synthetic=true` |

## 7.3 Mandatory source semantics

- Quantitative Toyota scope uses the `Toyota (incl. Lexus)` series defined by the workbook.
- Annual 2017–2023 and monthly 2024–2026 are separate period grains.
- Year-over-year rows are metadata/rates, not vehicle-count observations.
- Vehicle counts use the relevant vehicle unit.
- Missing/`N/A` values are not zero.
- Sales, production, and exports remain separate measures.
- Preserve region mapping version, including the documented classification note around January 2022.
- OICA benchmark must not be included in Toyota production or Toyota KPI aggregations.
- Supplier public aggregate figures must not be used to fabricate individual supplier records.

## 7.4 Import data-flow fields

| Flow | Important fields |
|---|---|
| File upload | `file_name`, `file_type`, `source_code`, `checksum`, `uploaded_by`, `uploaded_at` |
| Import batch | `batch_id`, `source_document_id`, `status`, `started_at`, `completed_at`, `row_count`, `accepted_count`, `rejected_count` |
| Parsed row | `sheet_name`, `source_row`, `source_columns`, `raw_values` |
| Normalized row | `metric_code`, `period_start`, `period_grain`, `period_type`, `region_id`, `country_id`, `value`, `unit`, `data_status` |
| Validation issue | `row_reference`, `field_name`, `issue_code`, `severity`, `message`, `resolution_status` |
| Reconciliation | `source_snapshot`, `comparison_snapshot`, `natural_key`, `previous_value`, `new_value`, `selected_value`, `decision_note` |
| Lineage | `source_file`, `source_document_code`, `source_sheet_or_page`, `source_row_reference`, `source_column_reference`, `import_batch_id`, `data_status`, `is_synthetic` |

---

# 8. DFD Level 2 — P4 Analytics, Dashboard & Reporting

**Parent process:** P4 — Analytics, Dashboard & Reporting  
**Input:** dashboard, KPI, report, drill-down, export, and lineage queries.  
**Output:** filtered metrics, KPI values, chart series, tables, reports, and exports.

```mermaid
flowchart TD
    E2[/'E2 Internal Operational User'/]
    E5[/'E5 Management / Auditor'/]
    P41(("P4.1 Receive report query and context"))
    P42(("P4.2 Resolve user data scope"))
    P43(("P4.3 Retrieve source actuals and benchmarks"))
    P44(("P4.4 Retrieve operational module records"))
    P45(("P4.5 Apply filters and metric definitions"))
    P46(("P4.6 Calculate KPIs and report aggregates"))
    P47(("P4.7 Prepare chart / table / export"))
    P48(("P4.8 Resolve source lineage"))
    D1[("D1 User / Permission Scope")]
    D2[("D2 Source Metadata / Lineage")]
    D3[("D3 Toyota Public Actuals")]
    D4[("D4 OICA Benchmark")]
    D5[("D5 Master Dimensions")]
    D6[("D6 Demand")]
    D7[("D7 Procurement")]
    D8[("D8 Production / MRP")]
    D9[("D9 Inventory")]
    D10[("D10 Logistics")]
    D11[("D11 Workflow / Audit")]

    E2 -->|Dashboard query / filters| P41
    E5 -->|Management report / audit / lineage query| P41
    P41 -->|Normalized report request| P42
    P42 <-->|User role and scope| D1
    P42 -->|Authorized query context| P43
    P42 -->|Authorized operational query context| P44
    P43 <-->|Sales / production / export / supplier aggregate facts| D3
    P43 <-->|Industry context only| D4
    P43 <-->|Period / region / metric dimensions| D5
    P44 <-->|Forecast / demand records| D6
    P44 <-->|Supplier / PR / PO records| D7
    P44 <-->|Plan / MRP / production records| D8
    P44 <-->|Stock / movement / alert records| D9
    P44 <-->|Allocation / shipment / POD records| D10
    P44 <-->|Approval / activity / audit metadata| D11
    P43 -->|Public/benchmark data result| P45
    P44 -->|Operational data result| P45
    P45 <-->|Metric definitions / mapping labels| D5
    P45 -->|Filtered comparable data| P46
    P46 -->|KPI values / aggregates| P47
    P47 -->|Charts / tables / downloadable report| E2
    P47 -->|Management KPI / report| E5
    P47 -->|Drill-down entity reference| P48
    P48 <-->|Source and lineage record| D2
    P48 -->|Lineage view| E2
    P48 -->|Lineage / source trace| E5
```

## 8.1 Analytics process rules

| Rule | Data-flow implication |
|---|---|
| Public actual and synthetic data remain separate | P4 applies provenance filters or returns separate data series |
| Sales, production, and exports are separate metrics | P4 must not aggregate them as one metric |
| Annual and monthly grain differ | P4 must not combine incompatible period grain into one time series |
| OICA is an industry benchmark | OICA result is returned only as benchmark context, never Toyota actual |
| Supplier public data is aggregate | P4 cannot create an individual supplier score from aggregate supplier statistics |
| KPI definition needs a compatible scope | P4 returns `N/A`/reason when required values/timestamps are missing |
| CO2e depends on complete activity/factor inputs | Return `Not calculated` when distance, mode, load/activity, or emission factor is absent |
| Audit and lineage are read-only for Management/Auditor | P4/P10 enforce read-only access |

## 8.2 KPI data dependencies

| KPI / report | Input store(s) | Data requirements |
|---|---|---|
| Sales by region | D3, D5, D2 | Period, metric, region mapping, units, lineage |
| YoY rate | D3, D5, D2 | Comparable period and metric |
| WAPE | D3, D6 | Actual and forecast values on compatible periods |
| Forecast bias | D3, D6 | Actual and forecast values, consistent sign convention |
| Order fulfilment ratio | D6, D10 | Eligible order quantity and delivered/fulfilled quantity |
| Assessment completion | D5, D7 | Supplier demo population and assessment state |
| PO confirmation rate | D7 | PO line sent and eligible confirmation |
| On-time receipt | D7 | Expected date and actual receipt timestamp |
| Production plan attainment | D8 | Planned/produced quantity with compatible scope |
| Material availability | D8, D9, D7 | Gross requirement, available stock, confirmed inbound |
| Inventory availability | D9 | On-hand, reserved, quarantine, blocked |
| Days of Supply | D9, D5, D6 or configured demand source | Available stock / average daily demand and selected period |
| On-time delivery | D10 | Delivered and promised timestamps |
| Shipment lead time | D10 | Dispatched and delivered timestamps |
| Route distance/mode mix | D10 | Route scenario and transport mode |
| CO2e estimate | D10 and configured emission-factor reference | Activity/distance, load, mode, applicable factor and factor version |

---
# 9. DFD Level 2 — P5 Demand & Sales Planning

**Parent process:** P5 — Demand & Sales Planning  
**Primary role:** Regional Sales Planner  
**Main output:** Demand Plan in `Released to Production` state → P7 Production & Material Planning. Approval and release are separate persisted transitions.

```mermaid
flowchart TD
    E2[/'E2 Regional Sales Planner'/]
    P51(("P5.1 Retrieve sales actuals"))
    P52(("P5.2 Perform regional analysis"))
    P53(("P5.3 Generate forecast run"))
    P54(("P5.4 Calculate backtesting metrics"))
    P55(("P5.5 Create / update dealer order"))
    P56(("P5.6 Generate order recommendation"))
    P57(("P5.7 Create demand plan"))
    P58(("P5.8 Aggregate forecast and approved orders"))
    P59(("P5.9 Submit / release demand plan"))
    D2[("D2 Source / Lineage")]
    D3[("D3 Toyota Sales Actuals")]
    D5[("D5 Region / Period / Dealer / Model / Variant / Parameters")]
    D6[("D6 Forecast / Dealer Order / Demand Plan")]
    D9[("D9 Inventory / Stock Coverage")]
    D11[("D11 Approval / Event / Audit")]

    E2 -->|Sales query filters| P51
    P51 <-->|Sales metric / period / region values| D3
    P51 <-->|Period / region mapping labels| D5
    P51 -->|Sales chart series / fact rows| E2
    P51 -->|Selected fact reference| D2

    E2 -->|Regional comparison filters| P52
    P52 <-->|Regional sales facts| D3
    P52 <-->|Region mapping version| D5
    P52 -->|Regional comparison / mapping warning| E2

    E2 -->|Forecast metric, region, input range, horizon, method, parameters| P53
    P53 <-->|Comparable historical actuals| D3
    P53 <-->|Metric / period / region configuration| D5
    P53 -->|Immutable forecast run and forecast values| D6
    P53 -->|Forecast run ID / job status| E2
    D6 -->|Forecast values and run metadata| P54
    P54 <-->|Actual evaluation window| D3
    P54 -->|WAPE, bias, backtesting result| D6
    P54 -->|Forecast detail / evaluation result| E2
    E2 -->|Submit forecast for review| P59
    P59 -->|Forecast approval request| D11

    E2 -->|Dealer order form / edit / submit| P55
    P55 <-->|Dealer / region / model / variant master| D5
    P55 -->|Dealer order and lines (SIMULATED)| D6
    P55 -->|Order status / validation result| E2

    E2 -->|Request order recommendation| P56
    P56 <-->|Demo model / variant / class reference| D5
    P56 <-->|Existing orders and demand history| D6
    P56 <-->|Dealer/demo stock coverage| D9
    P56 -->|Recommended quantity and explanatory factors| E2
    E2 -->|User accepted / adjusted quantity| P55

    E2 -->|Demand plan header / region / period| P57
    P57 <-->|Approved forecast reference| D6
    P57 <-->|Approved dealer order references| D6
    P57 -->|Demand plan draft / lines| D6
    P57 -->|Demand plan summary| E2

    D6 -->|Selected forecast and order quantities| P58
    P58 -->|Aggregated demand plan lines and version| D6
    P58 -->|Plan totals / source contribution| E2

    E2 -->|Submit for review / release request| P59
    P59 <-->|Demand plan and status| D6
    P59 <-->|Approval decision| D11
    P59 -->|Approved demand plan release data| D6
    P59 -->|Demand plan status and downstream reference| E2
```

## 9.1 Sales actual retrieval (P5.1)

**Input:** metric, period grain, year/date range, region/country, provenance filter.  
**Read:** D3 actual facts; D5 period and region dimensions; D2 lineage for selected facts.  
**Output:** KPI values, chart series, detail-table rows, source references.

Rules:
- Annual 2017–2023 and monthly 2024–September 2026 retain separate grain.
- Toyota sales (incl. Lexus), Lexus sales, and electrified sales remain separate metric selections.
- Do not double-count Lexus or electrified sales when those series are components/subsets of a total series.
- Missing values remain missing, not zero.

## 9.2 Regional analysis (P5.2)

**Input:** period, region, country, region mapping version.  
**Read:** D3 and D5.  
**Output:** region/country aggregates and mapping comparability warning.

Do not present cross-period regional comparisons as directly comparable when mapping versions are incompatible, unless a documented harmonization method is applied and disclosed.

## 9.3 Forecast run and backtesting (P5.3–P5.4)

| Data item | Required content |
|---|---|
| Forecast configuration | `metric_code`, `region_id`, `input_start`, `input_end`, `horizon`, `frequency`, `method`, `parameters` |
| Forecast run metadata | `forecast_run_id`, `generated_by`, `generated_at`, `source_data_version`, `method`, `status` |
| Forecast values | `period`, `forecast_value`, optional range |
| Backtesting | `actual_value`, `predicted_value`, evaluation period |
| Accuracy | WAPE and bias using documented formula/convention |

MVP method constraints:
- Seasonal naive requires comparable monthly history.
- Moving average uses a configured window.
- Annual 2017–2023 cannot be silently treated as monthly observations.
- Each run is immutable and reproducible using its input range, method, parameters, and source data version.
- Approval is performed through D11.

**WAPE**

\[
WAPE = \frac{\sum_t |Actual_t - Forecast_t|}{\sum_t Actual_t} \times 100\%
\]

**Forecast Bias convention**

\[
Bias = \frac{\sum_t (Forecast_t - Actual_t)}{\sum_t Actual_t} \times 100\%
\]

Positive bias means forecast tends to be higher than actual. If denominator is zero or required data is insufficient, return `N/A` with a reason.

## 9.4 Dealer order (P5.5)

**Input:** dealer code, region, requested period/date, demo vehicle model and variant, quantity, notes.  
**Read:** D5 for active dealer/model/variant.  
**Write:** D6 `dealer_orders_demo` and `dealer_order_lines`.  
**Validation:** active dealer/model, positive quantity, valid period/date.  
**Output:** order number, status, validation messages, `SIMULATED` provenance.

## 9.5 Demand recommendation (P5.6)

Read:
- Synthetic demand history and open orders from D6.
- Demo dealer stock/stock coverage from D9.
- Model, variant, class, and policy context from D5.

Output:
- Suggested quantity.
- Factors used: history, stock, open orders, variant class.
- No transaction is submitted automatically. User's decision returns to P5.5 to save an order.

## 9.6 Demand plan (P5.7–P5.9)

**Input:** plan name, period, region, selected approved forecast, selected approved dealer orders, scenario adjustments/notes.  
**Read/write:** D6.  
**Workflow:** submit/review/approve/reject/revise through D11.  
**Output:** only an approved and released demand plan is eligible for P7.

Plan lines must retain references to the forecast and dealer orders used to derive them. Revised plans create new versions instead of overwriting prior versions.

---

# 10. DFD Level 2 — P6 Supplier Collaboration & Procurement

**Parent process:** P6 — Supplier Collaboration & Procurement  
**Primary role:** Procurement Staff  
**Supplier-facing role:** Supplier Portal User  
**Main input:** supplier/assessment actions, MRP shortage, PR/PO commands, supplier confirmation.  
**Main output:** assessment, corrective action, PR, PO, supplier confirmation, physical receipt reference.

```mermaid
flowchart TD
    E2[/'E2 Procurement Staff / Warehouse Staff'/]
    E3[/'E3 Supplier Portal User'/]
    P61(("P6.1 Read supplier directory and aggregates"))
    P62(("P6.2 Create / review supplier assessment"))
    P63(("P6.3 Create and manage corrective action"))
    P64(("P6.4 Create purchase request from shortage/manual input"))
    P65(("P6.5 Review and approve purchase request"))
    P66(("P6.6 Create / approve / send purchase order"))
    P67(("P6.7 Provide supplier-scoped PO data"))
    P68(("P6.8 Receive supplier confirmation"))
    P69(("P6.9 Process physical supplier receipt reference"))
    D3[("D3 Public Supplier Aggregates")]
    D5[("D5 Supplier / Part / Warehouse Master")]
    D7[("D7 Supplier / Procurement Records")]
    D8[("D8 MRP / Material Shortage")]
    D11[("D11 Approval / Audit / Notification")]

    E2 -->|Supplier list/profile query| P61
    P61 <-->|Supplier and parts master| D5
    P61 <-->|Public aggregate supplier indicators| D3
    P61 -->|Supplier list / detail / aggregate context| E2

    E2 -->|Assessment rubric, score, evidence, notes| P62
    P62 <-->|Supplier demo record| D5
    P62 <-->|Assessment history and rubric items| D7
    P62 -->|Assessment record / findings| D7
    P62 -->|Assessment review request| D11
    D11 -->|Review decision / comments| P62
    P62 -->|Assessment status / finding result| E2

    P62 -->|Finding reference| P63
    E2 -->|Corrective action owner / due date / action details| P63
    E3 -->|Supplier response / evidence| P63
    P63 <-->|Corrective action / evidence / status| D7
    P63 -->|Review / verification request| D11
    D11 -->|Verification decision| P63
    P63 -->|Assigned corrective action / result| E3
    P63 -->|Corrective action status| E2

    P64 <-->|MRP shortage / requirement reference| D8
    E2 -->|Authorized manual PR details| P64
    P64 <-->|Part / supplier / warehouse references| D5
    P64 -->|PR header and lines| D7
    P64 -->|PR validation and source reference| E2

    E2 -->|PR submission / review input| P65
    P65 <-->|PR state and lines| D7
    P65 -->|Approval request| D11
    D11 -->|Approve / reject / revision result| P65
    P65 -->|PR decision and status| D7
    P65 -->|Approval result| E2

    E2 -->|PO creation / supplier / delivery dates / lines| P66
    P66 <-->|Approved PR and outstanding quantities| D7
    P66 <-->|Supplier-part eligibility| D5
    P66 -->|PO header and lines| D7
    P66 -->|PO approval request| D11
    D11 -->|PO approval decision| P66
    P66 -->|Approved PO / send instruction| D7
    P66 -->|PO status result| E2

    P66 -->|Approved PO reference and supplier assignment| P67
    P67 <-->|Supplier-scoped PO query| D7
    P67 <-->|Supplier account scope| D5
    P67 -->|Assigned PO detail only| E3

    E3 -->|Full/partial confirmation, ETA, exception note| P68
    P68 <-->|PO line outstanding quantity| D7
    P68 -->|Supplier confirmation| D7
    P68 -->|Confirmed inbound quantity and ETA reference| P7_IN["P7 / MRP reads eligible inbound from D7"]
    P68 -->|Confirmation event / notification request| D11
    P68 -->|Confirmation result| E3
    P68 -->|Supplier confirmation update| E2

    E2 -->|Physical receipt quantity and destination| P69
    P69 <-->|PO outstanding quantity / supplier confirmation| D7
    P69 <-->|Warehouse destination reference| D5
    P69 -->|Supplier receipt record| D7
    P69 -->|Physical receipt reference and quantity| D9_IN["P8 / Inventory posts physical receipt"]
    P69 -->|Receipt status / remaining quantity| E2
```

## 10.1 Supplier directory and public aggregate

| Data | Source | Store | Use |
|---|---|---|---|
| Supplier demo profile | Synthetic seed/admin maintenance | D5 | Transactional supplier selection |
| Supplier-part relationship | Synthetic seed/admin maintenance | D5 | Validate whether supplier can provide a demo part |
| Public Tier-1 supplier counts | Sustainability Data Book 2025 | D3, lineage D2 | Public aggregate dashboard context |
| Public assessment/program metrics | Sustainability Data Book 2025 | D3, lineage D2 | Aggregate sustainability context |

Public aggregate cannot be decomposed into individual demo supplier profiles or supplier-specific PO performance.

## 10.2 Supplier assessment and corrective-action data

| Data object | Key fields |
|---|---|
| Supplier assessment header | `assessment_id`, `supplier_id`, `assessment_period`, `assessor_id`, `reviewer_id`, `score`, `status`, `notes`, `data_status` |
| Assessment item | `assessment_item_id`, `assessment_id`, `rubric_category`, `score`, `finding`, `evidence_reference`, `notes` |
| Corrective action | `action_id`, `assessment_id`, `finding_reference`, `title`, `description`, `owner_id`, `due_date`, `status`, `reviewer_id`, `closure_notes` |
| Supplier response | `action_id`, `supplier_user_id`, `response_text`, `evidence_reference`, `submitted_at` |

Rubric categories:
1. Corporate management.
2. Human rights and labor.
3. Occupational health and safety.
4. Corporate ethics.
5. Environment.
6. Responsible supply chain management.
7. Responsible material sourcing.

Corrective action status: `Open → Assigned → Submitted → Under Review → Verified / Rejected → Closed`.

## 10.3 PR/PO data flows

### Purchase Request

| Field group | Data |
|---|---|
| Header | `pr_id`, `pr_number`, `requested_by`, `requested_at`, `status`, `source_type`, `source_mrp_run_id` |
| Line | `part_id`, `quantity`, `unit`, `need_by_date`, `plant_or_warehouse_id`, `material_requirement_id` |
| Approval | `approval_id`, `decision`, `approver_id`, `decision_at`, `comment` |

Source type can be MRP shortage or an authorized manual request.

### Purchase Order

| Field group | Data |
|---|---|
| Header | `po_id`, `po_number`, `supplier_id`, `order_date`, `expected_delivery_date`, `status`, `source_pr_id` |
| Line | `po_line_id`, `part_id`, `ordered_qty`, `unit`, `received_qty`, `outstanding_qty` |
| Supplier response | `confirmation_id`, `confirmed_qty`, `eta`, `exception_note`, `submitted_at` |
| Receipt | `supplier_receipt_id`, `po_line_id`, `received_qty`, `received_at`, `warehouse_id` |

MVP does not include actual supplier contract pricing, invoices, payments, or accounting.

## 10.4 Supplier Portal data scope

- E3 can read only PO records assigned to its supplier account.
- E3 can submit full or partial confirmation, ETA, and exception note.
- E3 can read and respond to assigned corrective actions only.
- E3 may see only permitted profile fields.
- Supplier confirmation changes projected inbound information; it does not post on-hand stock.
- Physical receipt must be recorded by the authorized warehouse role.

---

# 11. DFD Level 2 — P7 Production & Material Planning

**Parent process:** P7 — Production & Material Planning  
**Primary role:** Production Planner  
**Input:** demand plan in `Released to Production` state (after approval), factory/capacity scenario, BOM, inventory availability, confirmed supplier inbound.  
**Output:** production plan, MRP run, shortage/PR reference, production order, material issue and completion references.

```mermaid
flowchart TD
    E2[/'E2 Production Planner'/]
    P71(("P7.1 Retrieve public production actuals"))
    P72(("P7.2 Maintain factory and capacity scenario"))
    P73(("P7.3 Create production plan from released demand"))
    P74(("P7.4 Retrieve / maintain BOM revision"))
    P75(("P7.5 Execute BOM explosion and MRP"))
    P76(("P7.6 Classify material status and shortages"))
    P77(("P7.7 Create PR source data"))
    P78(("P7.8 Create and validate production order"))
    P79(("P7.9 Record production progress"))
    P710(("P7.10 Produce completion and material issue references"))
    D3[("D3 Toyota Public Production Actuals")]
    D5[("D5 Factory / Model / Part / Parameter Master")]
    D6[("D6 Demand Plans — approval/release state")]
    D7[("D7 Confirmed Inbound / Procurement References")]
    D8[("D8 Production Plan / BOM / MRP / Orders")]
    D9[("D9 Stock Availability / Reservation / Ledger")]
    D11[("D11 Approval / Events / Audit")]

    E2 -->|Production history query| P71
    P71 <-->|Historical production facts| D3
    P71 -->|Historical production trend| E2

    E2 -->|Factory and capacity scenario changes| P72
    P72 <-->|Factory/model/period reference| D5
    P72 -->|Capacity scenario version| D8
    P72 -->|Scenario validation/result| E2

    E2 -->|Production plan create/update request| P73
    P73 <-->|Approved demand plan and order references| D6
    P73 <-->|Factory/market mapping/capacity scenario references| D5
    P73 <-->|Plan version and status| D8
    P73 -->|Production plan approval request| D11
    D11 -->|Approve/reject/revise decision| P73
    P73 -->|Production plan status / release result| E2

    E2 -->|BOM create/edit/activate request| P74
    P74 <-->|Vehicle model / variant / parts| D5
    P74 <-->|Existing BOM revisions| D8
    P74 -->|BOM header/items/revision| D8
    P74 -->|BOM detail / validation| E2

    E2 -->|MRP run request| P75
    P75 <-->|Released production plan lines and BOM revision| D8
    P75 <-->|Available stock and reservation values| D9
    P75 <-->|Eligible confirmed inbound quantity / ETA| D7
    P75 <-->|Safety stock / lead time / lot parameters| D5
    P75 -->|MRP run and material requirement details| D8
    P75 -->|MRP job status / result reference| E2

    D8 -->|Gross/net requirements and MRP result| P76
    P76 -->|AVAILABLE / ON_ORDER / SHORTAGE classification| D8
    P76 -->|Shortage summary| E2

    D8 -->|Eligible shortage material requirements| P77
    P77 -->|PR draft source: part, qty, need-by, warehouse, MRP reference| D7
    P77 -->|PR draft reference| E2

    E2 -->|Production order create/release command| P78
    P78 <-->|Released plan, MRP status, BOM version| D8
    P78 <-->|Material availability and reservations| D9
    P78 <-->|Capacity scenario| D5
    P78 -->|Production order / approval or override request| D8
    P78 -->|Approval request for exception| D11
    D11 -->|Override/release approval decision| P78
    P78 -->|Production order status| E2

    E2 -->|Progress / hold / resume / completion data| P79
    P79 <-->|Production order state| D8
    P79 -->|Progress event history| D8
    P79 -->|Progress result| E2

    D8 -->|Material consumption and completion quantities| P710
    P710 -->|Goods issue source reference| D9
    P710 -->|Finished goods receipt source reference| D9
    P710 -->|Production completion state| D8
    P710 -->|Warehouse posting instruction / reference| E2
```

## 11.1 Production plan input/output

**Input from D6**
- Demand plan ID/version in `Released to Production` state, including release event/actor/time.
- Region and period.
- Model/variant demand quantities.
- Selected forecast/order contribution references.

**Input from D5**
- Factory reference.
- Market/factory mapping.
- Capacity scenario, shifts, downtime and scenario notes.

**Output to D8**
- Production plan header and lines.
- Plan version, period, region, factory, model/variant, planned quantity.
- Approval/release/freeze status.
- Source demand plan reference.

Rules:
- Production plan requires a demand plan with `Approved` status and an explicit `Released to Production` transition; approval alone is insufficient.
- Rolling horizon is three months in the demo planning process.
- Frozen period changes require controlled adjustment and authorization.
- Previous plan versions are preserved.

## 11.2 BOM data flow

| Data | Description |
|---|---|
| BOM header | Model/variant, revision, validity dates, state |
| BOM item | Part, quantity per vehicle, unit, optional scrap/yield factor |
| Effective revision | BOM revision valid for the planning date |
| BOM lineage | Plan/MRP run references the revision used |

All BOM records are synthetic demo data.

## 11.3 MRP data transformation

**Gross Requirement**

\[
GrossRequirement = PlannedProductionQty \times BOMQtyPerUnit
\]

**Net Requirement**

\[
NetRequirement = \max(0,\ GrossRequirement + SafetyStock - AvailableStock - ConfirmedInbound)
\]

Where:
- `AvailableStock` is calculated from on-hand minus reserved, quarantined, and blocked stock.
- `ConfirmedInbound` is included only when PO confirmation/status/ETA meets the configured eligibility policy.
- Unconfirmed PO quantities are not automatically treated as certain inbound supply.
- Scrap/yield factor, MOQ, lot size, and lead time may apply when configured in demo data.

### MRP result classifications

| Status | Meaning | Data output |
|---|---|---|
| `AVAILABLE` | Current available quantity covers requirement and policy | Material requirement with no procurement shortage |
| `ON_ORDER` | Eligible confirmed inbound is expected to cover all or part of requirement according to configured dates | Inbound reference and expected availability |
| `SHORTAGE` | Net requirement remains positive after eligible stock/inbound | Shortage quantity and PR source data |

Every MRP execution creates an immutable `mrp_run`. A rerun creates a new run with its own input snapshot and output.

## 11.4 Production order data flow

| Stage | Data produced |
|---|---|
| Order creation | Plan line, model/variant, factory, quantity, BOM/MRP reference |
| Release validation | Material status, available quantity, reserved quantity, capacity |
| Override request | Override reason, actor, requested exception |
| Release | Production order status, release actor/time |
| Progress | Event timestamp, progress/quantity, note, actor |
| Material issue | Part, issue quantity, warehouse, production order reference |
| Completion | Produced quantity, completion timestamp, order state |
| Finished goods receipt | Item/model, quantity, warehouse, production completion reference |

Production order release is blocked until material and capacity checks pass, unless an authorized override is approved and audited.

---
# 12. DFD Level 2 — P8 Inventory & Warehouse Control

**Parent process:** P8 — Inventory & Warehouse Control  
**Primary role:** Warehouse Staff  
**Input:** supplier receipt, production material consumption/completion, transfer, adjustment, allocation/dispatch/POD movement references.  
**Output:** stock balances, stock ledger, availability, reservations, transfers, stock policies, and alerts.

```mermaid
flowchart TD
    E2[/'E2 Warehouse Staff / Authorized Operations'/]
    P81(("P8.1 Read stock balance and ledger"))
    P82(("P8.2 Process supplier goods receipt"))
    P83(("P8.3 Process production completion receipt"))
    P84(("P8.4 Process goods issue"))
    P85(("P8.5 Process transfer and destination receipt"))
    P86(("P8.6 Process adjustment / reversal"))
    P87(("P8.7 Maintain stock policies"))
    P88(("P8.8 Calculate availability / DoS / ROP"))
    P89(("P8.9 Generate and acknowledge stock alerts"))
    P810(("P8.10 Generate dealer stock swap recommendation"))
    P811(("P8.11 Reserve / release stock"))
    D5[("D5 Warehouse / Item / Dealer / Policy Parameters")]
    D6[("D6 Dealer Orders / Demand")]
    D7[("D7 Supplier Receipt References")]
    D8[("D8 Production Issue / Completion References")]
    D9[("D9 Stock Balances / Movements / GR / GI / Transfer / Policy / Alerts")]
    D10[("D10 Allocation / Shipment / POD References")]
    D11[("D11 Approval / Audit / Event")]

    E2 -->|Stock query / filters| P81
    P81 <-->|Balance / ledger records| D9
    P81 -->|Stock balance / movement detail| E2

    D7 -->|Supplier receipt quantity and PO reference| P82
    P82 <-->|Warehouse / part master| D5
    P82 -->|GR record + inventory movement| D9
    P82 -->|PO received quantity reference| D7
    P82 -->|Receipt posting result| E2

    D8 -->|Production completion quantity / reference| P83
    P83 <-->|Finished goods item / warehouse master| D5
    P83 -->|Finished goods GR + stock movement| D9
    P83 -->|Completion receipt result| E2

    E2 -->|Goods issue request| P84
    D8 -->|Production consumption requirement| P84
    D10 -->|Dispatch/fulfillment issue reference where applicable| P84
    P84 <-->|Current available quantity| D9
    P84 -->|Goods issue + stock movement| D9
    P84 -->|Issue posting result| E2

    E2 -->|Transfer request / dispatch / receipt quantity| P85
    P85 <-->|Origin/destination warehouse and item| D5
    P85 <-->|Source stock availability| D9
    P85 -->|Transfer state and movement records| D9
    P85 -->|Transfer approval request| D11
    D11 -->|Approval decision| P85
    P85 -->|Transfer confirmation / discrepancy result| E2

    E2 -->|Adjustment / reversal request and reason| P86
    P86 <-->|Current balance and prior movement reference| D9
    P86 -->|Approval request| D11
    D11 -->|Adjustment approval result| P86
    P86 -->|Adjustment / reversal movement| D9
    P86 -->|Adjustment outcome| E2

    E2 -->|Stock policy create/update command| P87
    P87 <-->|Part / warehouse / market parameters| D5
    P87 -->|Policy version and active state| D9
    P87 -->|Policy update result| E2

    P88 <-->|On-hand / reserved / blocked / quarantine / in-transit| D9
    P88 <-->|Demand rate / order context| D6
    P88 <-->|Lead time / safety stock policy| D5
    P88 -->|Available / projected stock / DoS / ROP| E2

    P88 -->|Policy comparison result| P89
    P89 -->|Alert records| D9
    E2 -->|Acknowledge / review alert| P89
    P89 -->|Alert event / notification request| D11
    P89 -->|Alert result| E2

    P810 <-->|Dealer order / demand context| D6
    P810 <-->|Dealer stock / location stock| D9
    P810 <-->|Dealer / model / variant reference| D5
    P810 -->|Recommendation details, not a transfer| E2
    E2 -->|Accepted recommendation / transfer request| P85

    P811 <-->|Availability and reservations| D9
    P811 <-->|Allocation request reference| D10
    P811 -->|Reservation / release movement| D9
    P811 -->|Reservation result| E2
```

## 12.1 Inventory balance and ledger semantics

**Available quantity**

\[
Available = OnHand - Reserved - Quarantined - Blocked
\]

**Days of Supply**

\[
DoS = \frac{AvailableStock}{AverageDailyDemand}
\]

**Reorder Point**

\[
ROP = (AverageDailyDemand \times LeadTimeDays) + SafetyStock
\]

The demand-rate period and source must accompany DoS. Safety stock and lead time are configuration/demo parameters unless a source explicitly establishes them as a case reference.

## 12.2 Inventory transaction data

| Transaction | Input | D9 output | Balance impact |
|---|---|---|---|
| Opening balance | Synthetic opening inventory seed | Opening movement and balance | Establishes initial demo stock |
| Supplier goods receipt | Warehouse Staff posts GRN using supplier receipt ID, PO line, received quantity and destination warehouse | Goods receipt + movement | Increases on-hand |
| Production completion receipt | Production order/completion ID, item, quantity, warehouse | Goods receipt + movement | Increases finished goods on-hand |
| Goods issue — production | Production order, part, quantity, warehouse | Goods issue + movement | Decreases raw-material on-hand |
| Goods issue — dispatch | Shipment/allocation reference, item, quantity, warehouse | Goods issue/dispatch movement | Decreases available source stock or moves it to in-transit per selected model |
| Reservation | Allocation/production reservation reference | Reservation record | Reduces available quantity; does not reduce on-hand |
| Transfer dispatch | Transfer ID, source, destination, item, quantity | Transfer movement/state | Reduces source availability or creates in-transit stock |
| Transfer receive | Transfer ID, accepted quantity | Destination movement | Increases destination on-hand |
| Stock adjustment | Item, warehouse, counted variance, reason, approval | Adjustment movement | Changes balance through an auditable movement |
| Reversal | Original movement reference, reason, approval if required | Reversal movement | Offsets prior movement; original is retained |

## 12.3 Supplier confirmation vs receipt distinction

**Supplier confirmation**
- Stored in D7.
- Contains confirmed quantity, ETA, partial/full response, exception note.
- May inform projected inbound and MRP eligibility.
- Does not create on-hand quantity.
- Does not create a stock receipt movement.

**Physical goods receipt**
- Recorded by authorized Warehouse Staff.
- References the PO and supplier receipt.
- Creates D9 goods receipt and inventory movement.
- Updates stock balance and received quantity atomically.
- Updates PO received/outstanding status through D7 reference.

## 12.4 Stock transfer state data

`Draft → Requested → Approved → In Transit → Received / Cancelled`

A transfer has origin, destination, item/vehicle, requested/approved/dispatched/received/in-transit quantities, actor/timestamps, and discrepancy reason where applicable. In-transit quantity is not counted as on-hand at the destination until received.

## 12.5 Stock alert and recommendation data

| Output | Input data | Important fields |
|---|---|---|
| Low-stock alert | Available stock, active policy | Item, warehouse, current available, reorder point, safety stock |
| Safety-stock breach | Available/projected stock, policy | Threshold, shortage amount, policy version |
| DoS | Available stock and demand rate | Average daily demand, selected period, source |
| Dealer stock swap recommendation | Dealer demand and inventory across demo dealers | Origin, destination, item/variant, quantity, reason, DoS impact |
| Replenishment suggestion | Shortage and policy | Suggested PR source, not automatically submitted |

---

# 13. DFD Level 2 — P9 Logistics & Fulfillment

**Parent process:** P9 — Logistics & Fulfillment  
**Primary role:** Logistics Staff  
**Input:** eligible demand/order, finished goods availability, reservation, allocation, route/mode, tracking/POD data.  
**Output:** allocation, shipment, event timeline, POD, fulfillment status.

```mermaid
flowchart TD
    E2[/'E2 Logistics Staff / Authorized Operations'/]
    P91(("P9.1 Retrieve eligible demand / order"))
    P92(("P9.2 Validate finished goods availability"))
    P93(("P9.3 Create allocation and allocation lines"))
    P94(("P9.4 Request stock reservation"))
    P95(("P9.5 Create shipment and route scenario"))
    P96(("P9.6 Validate ready-to-dispatch shipment"))
    P97(("P9.7 Dispatch shipment"))
    P98(("P9.8 Record tracking event"))
    P99(("P9.9 Process delivery exception"))
    P910(("P9.10 Record proof of delivery"))
    P911(("P9.11 Calculate fulfillment KPI / outcome"))
    D5[("D5 Dealer / Model / Route / Carrier Master")]
    D6[("D6 Approved Dealer Orders / Demand Plans")]
    D9[("D9 Finished Goods / Reservation / Inventory Movements")]
    D10[("D10 Allocation / Route / Shipment / Tracking / POD")]
    D11[("D11 Approval / Event / Audit")]

    E2 -->|Demand eligibility query| P91
    P91 <-->|Approved order/demand and outstanding quantities| D6
    P91 -->|Eligible demand records| E2

    E2 -->|Allocation request / item / quantity / source| P92
    P92 <-->|Finished goods available stock| D9
    P92 <-->|Dealer / model / destination data| D5
    P92 -->|Availability and partial-allocation result| E2

    E2 -->|Allocation lines and quantity| P93
    P93 <-->|Eligible demand reference| D6
    P93 <-->|Validated availability| D9
    P93 -->|Allocation plan / lines| D10
    P93 -->|Allocation approval request where configured| D11
    P93 -->|Allocation result| E2

    P93 -->|Approved allocation reference| P94
    P94 <-->|Stock reservation state| D9
    P94 -->|Reservation record| D9
    P94 -->|Reservation reference| D10
    P94 -->|Reservation result| E2

    E2 -->|Shipment header, carrier, dates, mode, route| P95
    P95 <-->|Allocation and reservation references| D10
    P95 <-->|Carrier / route / destination reference| D5
    P95 -->|Route scenario / shipment / shipment items| D10
    P95 -->|Shipment detail| E2

    E2 -->|Ready-to-dispatch command| P96
    P96 <-->|Allocation quantity and reservation| D10
    P96 <-->|Current stock reservation| D9
    P96 -->|Dispatch validation result| E2

    E2 -->|Dispatch command and timestamp| P97
    P97 <-->|Shipment state and line quantities| D10
    P97 -->|Dispatch/tracking initial event| D10
    P97 -->|Inventory dispatch movement request| D9
    P97 -->|Dispatch result| E2

    E2 -->|Tracking event, timestamp, location label, note| P98
    P98 <-->|Current shipment state and event history| D10
    P98 -->|Append tracking event / current status| D10
    P98 -->|Event status result| E2

    E2 -->|Exception details / resolution note| P99
    P99 <-->|Shipment exception state| D10
    P99 -->|Exception event and resolution record| D10
    P99 -->|Exception notification request| D11
    P99 -->|Exception result| E2

    E2 -->|Receiver, time, accepted/rejected quantity, evidence| P910
    P910 <-->|Shipped and outstanding quantity| D10
    P910 -->|POD record and delivered quantity| D10
    P910 -->|Dealer inventory feedback / receipt movement request if managed| D9
    P910 -->|POD completion event| D11
    P910 -->|POD result| E2

    P911 <-->|Allocation / shipment / tracking / POD records| D10
    P911 <-->|Relevant inventory data| D9
    P911 <-->|Eligible order quantities| D6
    P911 -->|Fulfillment status and KPI values| E2
```

## 13.1 Allocation data flow

**Input:** eligible approved demand/order, finished goods available by warehouse/dealer, requested item/model/variant and quantity, partial allocation policy where configured.  
**Read:** D6 order/demand records; D9 finished goods balance/reservation data; D5 dealer, model, variant, destination references.  
**Write:** D10 allocation header and lines; D9 inventory reservation; D11 approval/event if required.  
**Output:** full/partial allocation result, outstanding quantity, reservation reference, eligibility for shipment.

**Constraint:** allocation must not exceed available finished goods. A partial allocation is permitted only where policy allows.

## 13.2 Shipment data flow

| Data object | Important fields |
|---|---|
| Shipment header | `shipment_id`, `shipment_number`, `allocation_id`, `origin_id`, `destination_id`, `carrier_id`, `transport_mode`, `route_scenario_id`, `planned_dispatch_at`, `promised_delivery_at`, `status` |
| Shipment item | `shipment_item_id`, `allocation_line_id`, `item_id`, `planned_qty`, `dispatched_qty`, `delivered_qty`, `outstanding_qty` |
| Route scenario | `route_scenario_id`, origin, destination, legs, mode, distance, assumptions, `data_status=SYNTHETIC` |
| Dispatch movement reference | `shipment_id`, `warehouse_id`, `item_id`, quantity, timestamp, movement type |

Only approved allocation/reserved quantity can be included in a shipment.

## 13.3 Tracking event data

Supported examples: `PICKED_UP`, `DEPARTED`, `IN_TRANSIT`, `ARRIVED_AT_HUB`, `OUT_FOR_DELIVERY`, `DELIVERED`, `EXCEPTION`.

Required event data: `tracking_event_id`, `shipment_id`, `event_type`, `event_timestamp`, `location_label` (demo), `actor_or_source`, `note`, `created_at`.

Tracking is event-based, not live GPS/telematics.

## 13.4 Proof of Delivery data

| Field | Description |
|---|---|
| `pod_id` | POD primary identifier |
| `shipment_id` | Shipment being received |
| `receiver_name_or_role` | Demo receiver identity/role |
| `delivered_at` | Delivery timestamp |
| `accepted_qty` | Quantity accepted |
| `rejected_qty` | Quantity rejected, if any |
| `evidence_reference` | Optional demo attachment |
| `discrepancy_note` | Reason for rejected/missing quantity |
| `created_by` | User who records POD |
| `data_status` | `SYNTHETIC` |

POD must validate against shipped outstanding quantity. Delivered quantity updates shipment fulfillment status and dealer demo inventory if dealer inventory is managed.

## 13.5 Logistics KPI requirements

- On-time delivery requires both `delivered_at` and `promised_delivery_at`.
- Shipment lead time requires `dispatched_at` and `delivered_at`.
- Allocation fulfilment requires requested/allocated/delivered quantities.
- Route distance and mode mix require a saved route/mode scenario.
- CO2e estimate requires relevant activity data and an emission factor with a source/version. If inputs are missing, display `Not calculated`.

---

# 14. DFD Level 2 — P10 Workflow, Approval, Audit & Notification

**Parent process:** P10 — Workflow, Approval, Audit & Notification  
**Input:** approval submissions, review decisions, status changes, domain events.  
**Output:** approval decisions, state-transition events, audit history, user notifications.

```mermaid
flowchart TD
    E2[/'E2 Internal User / Approver'/]
    E3[/'E3 Supplier Portal User'/]
    E5[/'E5 Management / Auditor'/]
    P101(("P10.1 Receive approval request"))
    P102(("P10.2 Resolve approver role and scope"))
    P103(("P10.3 Build approval inbox"))
    P104(("P10.4 Receive approval decision"))
    P105(("P10.5 Validate decision and state transition"))
    P106(("P10.6 Persist approval action and event"))
    P107(("P10.7 Create audit record"))
    P108(("P10.8 Resolve notification recipients"))
    P109(("P10.9 Deliver in-app notification"))
    P1010(("P10.10 Provide approval history and audit view"))
    D1[("D1 Users / Roles / Permissions")]
    D11[("D11 Approvals / Actions / Workflow Events / Audit Logs / Notifications")]

    P101 -->|Pending approval entity reference| P102
    P102 <-->|Role and approval scope| D1
    P102 -->|Eligible approval item| P103
    E2 -->|Approval inbox query| P103
    P103 <-->|Pending items and decision history| D11
    P103 -->|Role-scoped approval inbox| E2
    E2 -->|Approve / reject / request revision + comment| P104
    P104 -->|Requested decision payload| P105
    P105 <-->|Entity current state / approval policy| D11
    P105 -->|Valid decision command| P106
    P105 -->|Validation / invalid transition result| E2
    P106 -->|Approval action / updated decision state| D11
    P106 -->|Previous and new status / actor / timestamp| P107
    P107 -->|Audit record| D11
    P106 -->|Committed domain event| P108
    P108 <-->|Recipient role / user / scope| D1
    P108 -->|Notification payload and recipients| P109
    P109 -->|In-app notification/read state| D11
    P109 -->|Notification delivery outcome| E2
    P109 -->|Supplier-scoped notification| E3

    E5 -->|Approval history / audit query| P1010
    P1010 <-->|Approval and audit history| D11
    P1010 <-->|Permitted user scope| D1
    P1010 -->|Read-only approval history / audit trail| E5
```

## 14.1 Approval data structure

| Entity | Data |
|---|---|
| Approval request | `approval_id`, `entity_type`, `entity_id`, `submitted_by`, `submitted_at`, `required_role`, `status` |
| Approval action | `approval_action_id`, `approval_id`, `decision`, `approver_id`, `decision_at`, `comment` |
| Workflow event | `event_id`, `event_type`, `aggregate_type`, `aggregate_id`, `previous_status`, `new_status`, `actor_id`, `occurred_at`, `correlation_id`, `payload`, `schema_version` |
| Audit log | `audit_id`, `actor_id`, `action`, `entity_type`, `entity_id`, `before_value`, `after_value`, `timestamp`, `request_reference` |
| Notification | `notification_id`, `recipient_id`, `event_id`, `title`, `message`, `target_entity`, `read_at`, `created_at` |

## 14.2 Approval and audit rules

- Approve/reject/revise decisions store actor, timestamp, comment, and entity reference.
- Rejection requires a reason.
- A release/freeze/override/stock adjustment/import publish/user-role change is audited.
- Approval decisions change the business record state only through the authorized domain operation.
- The audit store is append-only for sensitive actions.
- Notification delivery is not a prerequisite to a business transaction being valid.
- Event consumers should be idempotent by `event_id`.
- A workflow event should retain `correlation_id` so connected transactions can be traced.

---

# 15. DFD Level 2 — P11 Administration & Master Data

**Parent process:** P11 — Administration & Master Data  
**Primary role:** System Administrator  
**Input:** user, role, permission, master data, parameter, and configuration commands.  
**Output:** persisted configuration/master records and administrative outcomes.

```mermaid
flowchart TD
    E4[/'E4 System Administrator'/]
    P111(("P11.1 Manage user accounts"))
    P112(("P11.2 Manage roles and permissions"))
    P113(("P11.3 Maintain reference/master data"))
    P114(("P11.4 Maintain synthetic operational master data"))
    P115(("P11.5 Maintain parameter catalogue"))
    P116(("P11.6 Maintain workflow/system configuration"))
    P117(("P11.7 Record administrative audit event"))
    D1[("D1 Users / Roles / Permissions / Sessions")]
    D5[("D5 Countries / Regions / Factories / Models / Parts / Dealers / Suppliers / Warehouses / Parameters")]
    D9[("D9 Stock Policies")]
    D11[("D11 Audit / Workflow / Notifications")]

    E4 -->|Create/edit/activate/deactivate user| P111
    P111 <-->|Account records| D1
    P111 -->|User account result| E4
    P111 -->|User change audit data| P117

    E4 -->|Create/edit role and permission assignments| P112
    P112 <-->|Roles / permissions / assignments| D1
    P112 -->|Role/permission result| E4
    P112 -->|Authorization change audit data| P117

    E4 -->|Country/region/factory/dimension changes| P113
    P113 <-->|Reference data| D5
    P113 -->|Master data result| E4
    P113 -->|Reference change audit data| P117

    E4 -->|Dealer/supplier/part/model/warehouse/carrier updates| P114
    P114 <-->|Synthetic master records| D5
    P114 -->|Master data result| E4
    P114 -->|Synthetic master audit data| P117

    E4 -->|Create/update/activate parameter| P115
    P115 <-->|Parameter versions / source references| D5
    P115 -->|Stock policy configuration when applicable| D9
    P115 -->|Parameter result| E4
    P115 -->|Parameter audit data| P117

    E4 -->|Approval route / notification / system setting changes| P116
    P116 -->|Workflow configuration change event| D11
    P116 -->|Configuration result| E4
    P116 -->|Configuration audit data| P117

    P117 -->|Administrative audit record| D11
    P117 -->|Audit confirmation| E4
```

## 15.1 Master data groups

| Master group | Example fields | Consumer process |
|---|---|---|
| Country / region | Code, name, hierarchy, mapping version, effective date | P3, P4, P5 |
| Period / metric | Period start/end, period grain/type, metric code, unit | P3, P4, P5 |
| Factory | Factory code, location/reference, active status | P7 |
| Vehicle model/variant | Model code, variant, category, active status | P5, P7, P8, P9 |
| Part | Part code, category, unit, active status | P6, P7, P8 |
| Supplier demo | Supplier code, region, status, demo contact | P6 |
| Supplier-part link | Supplier ID, part ID, eligibility | P6 |
| Dealer demo | Dealer code, region, location label, active status | P5, P8, P9 |
| Warehouse demo | Warehouse code, location, type, active status | P6, P7, P8, P9 |
| Route/carrier | Carrier code, mode, location references, route scenario | P9 |
| Scenario parameters | Capacity, shifts, downtime, safety stock, lead time, route assumptions | P5–P9 |

## 15.2 Parameter catalogue provenance

Each parameter requires parameter key/name, value and unit, scope, validity/effective period, provenance status, source reference and limitation where applicable, created/updated by, timestamps, version, and active state.

Historical paper values are `CASE_REFERENCE` with market, observed period, source page, and limitation. Synthetic planning inputs are `SYNTHETIC`. Neither should be presented as a current universal Toyota SLA.

---
# 16. Consolidated data-flow dictionary

This section gives consistent names for the principal data flows across the diagrams. Flow IDs can be reused in API documentation, sequence diagrams, integration tests, and implementation tickets.

## 16.1 Public, authentication, and governance flows

| Flow ID | Flow name | Producer | Consumer | Core payload |
|---|---|---|---|---|
| F-001 | Public page request | E1 | P1 | Route, path, navigation context |
| F-002 | Public page content | P1 | E1 | Homepage/About/modules/source/disclaimer content |
| F-003 | Login credentials | E2/E3/E4 | P2 | Email, password, client request context |
| F-004 | Authentication result | P2 | E2/E3/E4 | Success/failure, session, role, permitted route |
| F-005 | Permission context | P2 | P5–P11 | User ID, role, permission set, record scope |
| F-006 | Logout/revocation request | E2/E3/E4 | P2 | Session ID / revoke request |
| F-007 | Password reset request | E2/E3 | P2 | Email, reset token, new password request |
| F-008 | Source upload | E4/E6 | P3 | File bytes, source code, checksum, uploader |
| F-009 | Import batch metadata | P3 | D2 | Batch ID, file ID, status, counts, timestamps |
| F-010 | Parsed staging rows | P3 | D2 | Sheet, row, raw columns, parsed values |
| F-011 | Normalized candidate facts | P3 | D2 | Metric, period, region, value, unit, status |
| F-012 | Data quality issues | P3 | D2/E4 | Row, field, issue code, severity, resolution |
| F-013 | Reconciliation result | P3 | D2/E4 | Snapshot key, previous/new values, selection decision |
| F-014 | Published Toyota actuals | P3 | D3 | Validated sales, production, exports, related public facts |
| F-015 | Published OICA benchmark | P3 | D4 | Country/region, category, period, value, variation |
| F-016 | Data lineage | P3 | D2 | Source file, sheet/page, row/column, period, batch, provenance |
| F-017 | Dashboard/report query | E2/E5 | P4 | Metric, filter, period, region, data status |
| F-018 | Report/KPI response | P4 | E2/E5 | KPI, chart series, table, metadata, provenance |

## 16.2 Demand flows

| Flow ID | Flow name | Producer | Consumer | Core payload |
|---|---|---|---|---|
| F-101 | Sales actual query | E2 | P5.1 | Metric, period, region, grain, provenance |
| F-102 | Sales actual result | D3/P5.1 | E2/P5 | Values, YoY, period, region, lineage |
| F-103 | Regional comparison query | E2 | P5.2 | Region, country, mapping version, period |
| F-104 | Regional comparison result | P5.2 | E2 | Aggregated comparison, mapping note/warning |
| F-105 | Forecast configuration | E2 | P5.3 | Metric, region, input range, horizon, frequency, method |
| F-106 | Forecast run result | P5.3 | D6/E2 | Run ID, values, method, parameters, source version |
| F-107 | Backtesting metrics | P5.4 | D6/E2 | Actual/predicted, WAPE, bias, evaluation range |
| F-108 | Dealer order payload | E2 | P5.5 | Dealer, region, period, model, variant, quantity, date, notes |
| F-109 | Dealer order record | P5.5 | D6 | Order header/lines, status, actor, `SYNTHETIC` |
| F-110 | Demand recommendation request | E2 | P5.6 | Dealer/model/variant/period and target context |
| F-111 | Demand recommendation result | P5.6 | E2 | Suggested quantity, factors, stock/order context |
| F-112 | Demand plan composition | E2 | P5.7 | Approved forecast reference, approved dealer orders, region, period |
| F-113 | Demand plan record | P5.7/P5.8 | D6 | Plan header, lines, quantities, versions, source references |
| F-114 | Demand plan approval request | P5.9 | P10 | Plan ID/version, submitter, approval type |
| F-115 | Demand plan approval result | P10 | P5.9 | Decision, approver, comment, timestamp |
| F-116 | Approved demand release | P5.9 | D6/P7 | Approved plan version, explicit release event/actor/time, lines, quantities, period, region |

## 16.3 Procurement flows

| Flow ID | Flow name | Producer | Consumer | Core payload |
|---|---|---|---|---|
| F-201 | Supplier directory query | E2 | P6.1 | Search/filter criteria |
| F-202 | Supplier demo profile | D5/P6.1 | E2 | Supplier code, region, categories, status |
| F-203 | Public supplier aggregate | D3/P6.1 | E2 | FY, supplier count/category, scope footnote |
| F-204 | Assessment submission | E2 | P6.2 | Supplier, period, rubric scores, evidence, notes |
| F-205 | Assessment record/finding | P6.2 | D7/P6.3 | Assessment header/items, finding references |
| F-206 | Corrective action assignment | E2/P6.3 | D7/E3 | Action, owner, due date, status |
| F-207 | Supplier corrective response | E3 | P6.3 | Response, evidence, submitted timestamp |
| F-208 | Corrective action decision | P10/P6.3 | D7/E3 | Verified/rejected/return, reviewer, comment |
| F-209 | MRP shortage source | D8/P7 | P6.4 | MRP run, requirement ID, part, qty, need-by |
| F-210 | Manual PR request | E2 | P6.4 | Part, qty, need-by, warehouse, reason |
| F-211 | Purchase request | P6.4 | D7 | PR header/lines, source MRP, status |
| F-212 | PR approval request | P6.5 | P10 | PR ID/lines, requester, approval context |
| F-213 | PR approval result | P10 | P6.5 | Decision, reason, actor, timestamp |
| F-214 | PO creation data | E2/P6.6 | P6.6 | Approved PR, supplier, order date, expected date, lines |
| F-215 | Purchase order | P6.6 | D7 | PO header/lines, PR reference, status |
| F-216 | PO approval request | P6.6 | P10 | PO ID and approval context |
| F-217 | Approved/sent PO scope | P6.6 | P6.7/E3 | Supplier assignment and authorized PO details |
| F-218 | Supplier PO confirmation | E3 | P6.8 | PO line, confirmed qty, ETA, exception note |
| F-219 | Confirmed inbound projection | P6.8/D7 | P7/P8 | Eligible inbound qty, ETA, PO line, status |
| F-220 | Physical supplier receipt | E2/P6.9 | D7/P8 | PO line, received qty, destination, timestamp |
| F-221 | Supplier receipt status | P6.9 | D7/E2 | Received qty, outstanding qty, partial/full state |

## 16.4 Production and MRP flows

| Flow ID | Flow name | Producer | Consumer | Core payload |
|---|---|---|---|---|
| F-301 | Production history query | E2 | P7.1 | Period, region, metric |
| F-302 | Production actual result | D3/P7.1 | E2 | Public actuals and lineage |
| F-303 | Capacity scenario input | E2 | P7.2 | Factory, model, period, capacity, shifts, downtime |
| F-304 | Capacity scenario record | P7.2 | D8 | Scenario version, values, notes, provenance |
| F-305 | Released demand input | D6 | P7.3 | Approved plan/version, release event, region, period, model/variant qty |
| F-306 | Production plan | P7.3 | D8 | Plan header/lines, factory, scenario, versions |
| F-307 | BOM request/update | E2 | P7.4 | Model, variant, component, per-unit qty, revision, dates |
| F-308 | BOM revision | P7.4 | D8 | BOM header/items, effective dates, revision |
| F-309 | MRP run request | E2 | P7.5 | Released plan, BOM revision, run parameters |
| F-310 | MRP inventory input | D9 | P7.5 | On-hand, reserved, blocked, quarantined, available |
| F-311 | MRP inbound input | D7 | P7.5 | Confirmed inbound qty, ETA, eligibility |
| F-312 | MRP policy input | D5 | P7.5 | Safety stock, lead time, lot/scrap/yield parameters |
| F-313 | MRP result | P7.5/P7.6 | D8 | Gross/net requirement, material state, run snapshot |
| F-314 | Shortage source data | D8 | P7.7/P6.4 | Part, net requirement, need-by, MRP reference |
| F-315 | PR draft source | P7.7 | P6.4/D7 | Material shortage reference and required quantity |
| F-316 | Production order | P7.8 | D8 | Plan line, BOM/MRP reference, factory, quantity, status |
| F-317 | Release validation | P7.8 | E2/P10 | Material/capacity check, override reason, decision |
| F-318 | Production progress | E2/P7.9 | D8 | Status, progress, produced qty, timestamp, note |
| F-319 | Material issue reference | P7.10 | P8/D9 | Production order, item, qty, warehouse |
| F-320 | Production completion reference | P7.10 | P8/D9 | Production order, finished item, completed qty, destination |

## 16.5 Inventory and logistics flows

| Flow ID | Flow name | Producer | Consumer | Core payload |
|---|---|---|---|---|
| F-401 | Stock balance query | E2 | P8.1 | Item, warehouse, status, period |
| F-402 | Stock balance result | D9/P8.1 | E2 | On-hand, reserved, blocked, quarantine, available |
| F-403 | Supplier receipt input | D7/P6.9 | P8.2 | PO line, received qty, warehouse, receipt ID |
| F-404 | Production completion input | D8/P7.10 | P8.3 | Production order, item, completed qty |
| F-405 | Goods receipt | P8.2/P8.3 | D9 | Receipt header/lines and movement |
| F-406 | Goods issue command | E2/P7/P9 | P8.4 | Purpose, source record, item, qty, warehouse |
| F-407 | Goods issue result | P8.4 | D9 | Issue record and negative stock movement |
| F-408 | Transfer request | E2/P8.5 | P8.5 | Origin, destination, item, requested qty |
| F-409 | Transfer record | P8.5 | D9 | Transfer state, dispatch/receive movements, discrepancy |
| F-410 | Stock adjustment request | E2 | P8.6 | Item, warehouse, variance, reason, prior balance |
| F-411 | Stock adjustment decision | P10 | P8.6 | Approval/rejection and comment |
| F-412 | Adjustment/reversal movement | P8.6 | D9 | Movement type, quantity, original movement reference |
| F-413 | Stock policy update | E2/P11 | P8.7/D9 | Safety stock, ROP, lead time, MOQ, scope, version |
| F-414 | Availability/DoS/ROP result | P8.8 | E2/P5/P7/P9 | Available, average demand, DoS, ROP, source |
| F-415 | Stock alert | P8.9 | D9/D11/E2 | Item, warehouse, current value, threshold, reason |
| F-416 | Stock swap recommendation | P8.10 | E2 | Origin, destination, item, qty, stock impact, reasoning |
| F-417 | Reservation request | P9/P7 | P8.11 | Order/allocation/production reference, item, quantity |
| F-418 | Reservation record | P8.11 | D9 | Reserved qty, owner/reference, release state |
| F-419 | Eligible demand query | E2/P9 | P9.1 | Approved demand/order and outstanding qty |
| F-420 | Allocation request | E2 | P9.2/P9.3 | Demand, source, item, quantity, destination |
| F-421 | Allocation record | P9.3 | D10 | Allocation header/lines, approved qty, status |
| F-422 | Route and carrier scenario | E2/P9.5 | D5/D10 | Origin, destination, mode, distance, route legs |
| F-423 | Shipment record | P9.5 | D10 | Shipment, items, allocated qty, dates, carrier, route |
| F-424 | Dispatch movement request | P9.7 | P8/D9 | Shipment, item, dispatch qty, source warehouse |
| F-425 | Tracking event | E2/P9.8 | D10 | Event type, timestamp, location label, actor/source |
| F-426 | Delivery exception | E2/P9.9 | D10/D11 | Exception type, note, resolution state |
| F-427 | POD input | E2 | P9.10 | Receiver, delivered time, accepted/rejected qty, evidence |
| F-428 | POD record | P9.10 | D10 | POD details, delivered qty, discrepancy |
| F-429 | Dealer receipt feedback | P9.10 | P8/D9 | Dealer/location stock receipt if managed |
| F-430 | Fulfillment result | P9.11 | P5/P4/E2 | Fulfilled qty, shipment status, delivery timestamps, KPI inputs |

## 16.6 Workflow and administration flows

| Flow ID | Flow name | Producer | Consumer | Core payload |
|---|---|---|---|---|
| F-501 | Approval submission | P5–P9/P11 | P10 | Entity type/ID, status, required role, submitter |
| F-502 | Approval inbox data | D11/P10 | E2 | Pending entity, quantity/context, status |
| F-503 | Approval decision | E2 | P10 | Approve/reject/revise, comment |
| F-504 | Approval action | P10 | D11/domain process | Decision, actor, timestamp, comment |
| F-505 | Workflow event | P10/domain process | D11 | Previous/new state, event type, actor, time, correlation |
| F-506 | Audit record | P10/P11 | D11 | Action, entity, actor, timestamp, before/after, request ID |
| F-507 | Notification command | P10 | D11/E2/E3 | Recipient, title, message, target entity |
| F-508 | Notification read state | E2/E3 | D11 | Read/unread state and timestamp |
| F-509 | User/role change | E4 | P11/D1 | User data, role, active state, permission assignment |
| F-510 | Master data change | E4 | P11/D5 | Region, factory, model, part, supplier, dealer, warehouse, carrier |
| F-511 | Parameter change | E4 | P11/D5/D9 | Value, unit, scope, validity, provenance, version |
| F-512 | Configuration change audit | P11 | P10/D11 | Changed setting, actor, previous/new values |

---

# 17. Data dictionary — store-level contents

This is a logical data dictionary following the entity groups named in the PRD. Exact SQL types, nullability, indexes, and constraints are to be finalized in the database schema/ERD implementation.

## 17.1 D1 — Identity, Roles, Permissions & Sessions

| Entity | Principal fields | Notes |
|---|---|---|
| `users` | `user_id`, `email`, `password_hash`, `display_name`, `status`, `created_at`, `updated_at` | Password stored only as hash |
| `roles` | `role_id`, `role_code`, `role_name`, `description`, `status` | Admin, Sales Planner, Procurement, Production, Warehouse, Logistics, Supplier, Auditor |
| `permissions` | `permission_id`, `resource`, `action`, `scope_type` | Backend-enforced permissions |
| User-role assignment | `user_id`, `role_id`, `assigned_by`, `assigned_at` | Role assignment history |
| Role-permission assignment | `role_id`, `permission_id` | RBAC mapping |
| Session/revocation record | `session_id`, `user_id`, `issued_at`, `expires_at`, `revoked_at` | Session revocation and password-reset invalidation |

## 17.2 D2 — Source Governance & Import

| Entity | Principal fields | Notes |
|---|---|---|
| `source_documents` | `source_document_id`, `document_code`, `file_name`, `source_type`, `description`, `checksum`, `uploaded_by`, `uploaded_at` | Original source registry |
| `import_batches` | `batch_id`, `source_document_id`, `status`, `started_at`, `completed_at`, `row_count`, `accepted_count`, `rejected_count` | One batch per import execution |
| `import_rows` | `import_row_id`, `batch_id`, `sheet_name`, `source_row`, `raw_payload`, `normalized_payload`, `validation_status` | Staging and review |
| `data_quality_issues` | `issue_id`, `batch_id`, `row_reference`, `field_name`, `issue_code`, `severity`, `message`, `resolution_status` | Row/field-level import quality |
| `data_lineage` | `lineage_id`, `entity_type`, `entity_id`, `source_document_id`, `sheet_or_page`, `row_reference`, `column_reference`, `batch_id`, `data_status`, `is_synthetic` | Trace KPI/fact/record to origin |
| Reconciliation result | `reconciliation_id`, `batch_id`, `comparison_batch_id`, `natural_key`, `old_value`, `new_value`, `selected_value`, `decision_note` | June/September 2026 overlap comparison |

## 17.3 D3 — Toyota Public Actuals & Aggregates

| Entity | Principal fields | Notes |
|---|---|---|
| `sales_actuals` | `fact_id`, `period_start`, `period_grain`, `period_type`, `region_id`, `metric_code`, `value`, `unit`, `yoy_rate`, `lineage_id` | Total sales series |
| `sales_by_region` | `fact_id`, `period_start`, `period_grain`, `country_id/region_id`, `metric_code`, `value`, `unit`, `mapping_version`, `lineage_id` | Regional/country sales |
| `production_actuals` | Period, region, metric, value, unit, lineage | Actual production |
| `production_by_region` | Period, region/country, value, unit, mapping version, lineage | Regional production |
| `export_actuals` | Period, destination/scope, metric, value, unit, lineage | Export actuals |
| `exports_by_region` | Period, country/region, value, unit, mapping version, lineage | Regional exports |
| `electrified_sales` | Period, scope, value, unit, lineage | Separate electrified metric |
| `lexus_sales` | Period, scope, value, unit, lineage | Separate Lexus metric |
| Public aggregate indicators | Indicator code, period/FY, category, scope, value, unit, footnote, lineage | Supplier/logistics public aggregate only |

## 17.4 D4 — Industry Benchmarks

| Entity | Principal fields | Notes |
|---|---|---|
| `industry_production_benchmarks` | `benchmark_id`, `country_or_region`, `vehicle_category`, `period`, `ytd_value`, `variation`, `unit`, `lineage_id`, `data_status` | OICA; kept out of Toyota actual metrics |

## 17.5 D5 — Master Data & Parameters

| Entity | Principal fields | Notes |
|---|---|---|
| `countries` | `country_id`, `country_code`, `country_name` | Reference geography |
| `regions` | `region_id`, `region_code`, `region_name`, `parent_region_id` | Regional hierarchy |
| `region_mapping_versions` | `mapping_version_id`, `region_id`, `country_id`, `valid_from`, `valid_to`, `source_note` | Preserve classification changes |
| `periods` | `period_id`, `period_start`, `period_end`, `period_grain`, `period_type` | Period semantics |
| `factories` | `factory_id`, `factory_code`, `name/reference`, `location`, `status`, `data_status` | Factory reference; demo capacity is separate |
| `vehicle_categories` | `category_id`, `category_code`, `name` | Dimension |
| `vehicle_models_demo` | `model_id`, `model_code`, `name`, `category_id`, `status`, `is_synthetic` | Demo transaction model |
| `parts_demo` | `part_id`, `part_code`, `description`, `category`, `unit`, `status`, `is_synthetic` | Demo components |
| `warehouses_demo` | `warehouse_id`, `warehouse_code`, `location_label`, `warehouse_type`, `status`, `is_synthetic` | Warehouse master |
| `dealers_demo` | `dealer_id`, `dealer_code`, `region_id`, `location_label`, `status`, `is_synthetic` | Demo dealer master |
| `suppliers_demo` | `supplier_id`, `supplier_code`, `region_id`, `status`, `is_synthetic` | Demo supplier master |
| `supplier_parts_demo` | `supplier_id`, `part_id`, `lead_time_parameter_id`, `eligibility_status` | Supplier-part reference |
| Carrier/route master | Carrier code, mode, location references, status | Synthetic logistics reference |
| Parameter catalogue | `parameter_id`, `parameter_code`, `value`, `unit`, `scope`, `valid_from`, `valid_to`, `data_status`, `source_reference`, `version` | Historical or synthetic scenario parameter |

## 17.6 D6 — Demand Management

| Entity | Principal fields | Notes |
|---|---|---|
| `forecast_runs` | `forecast_run_id`, `metric_code`, `region_id`, input range, horizon, frequency, method, parameters, source data version, status, generated_by, generated_at | Immutable forecast run |
| `forecast_values` | `forecast_value_id`, `forecast_run_id`, `period`, `forecast_value`, optional lower/upper bounds | Forecast results |
| `dealer_orders_demo` | `dealer_order_id`, `dealer_id`, `region_id`, requested_period, requested_date, status, created_by, created_at, data_status | Synthetic order header |
| `dealer_order_lines` | `line_id`, `dealer_order_id`, `model_id`, variant/spec, quantity, unit | Synthetic order items |
| `demand_plans` | `demand_plan_id`, `plan_name`, period, region, version, status, forecast reference, submitted_by, approved_by | Demand plan header |
| `demand_plan_lines` | `line_id`, `demand_plan_id`, model/variant, planned quantity, source order references, source forecast references | Demand plan line/traceability |

## 17.7 D7 — Supplier & Procurement

| Entity | Principal fields | Notes |
|---|---|---|
| `supplier_assessments` | Assessment ID, supplier ID, period, score, reviewer, date, status, notes | Synthetic assessment |
| `supplier_assessment_items` | Item ID, assessment ID, rubric category, score, finding, evidence | Rubric result |
| `corrective_actions` | Action ID, assessment/finding reference, owner, due date, status, evidence, reviewer, closure notes | CAPA lifecycle |
| `purchase_requests` | PR ID/number, source MRP, requester, date, state | PR header |
| `purchase_request_lines` | PR line, part, quantity, need-by, warehouse/factory, MRP requirement | PR line |
| `purchase_orders` | PO ID/number, supplier, source PR, order date, expected date, status | PO header |
| `purchase_order_lines` | PO line, part, ordered qty, unit, received qty, outstanding qty | PO line |
| `supplier_confirmations` | Confirmation ID, PO line, confirmed qty, ETA, exception note, submitted timestamp | Projected inbound response |
| `supplier_receipts` | Receipt ID, PO line, received qty, received timestamp, warehouse reference | Physical receipt record; links to D9 posting |

## 17.8 D8 — Production & MRP

| Entity | Principal fields | Notes |
|---|---|---|
| `bom_headers` | BOM ID, model/variant, revision, validity, status | Synthetic BOM header |
| `bom_items` | BOM item ID, BOM ID, part, qty per unit, unit, optional scrap/yield | Synthetic BOM components |
| `factory_capacity_scenarios` | Scenario ID, factory, model, period, capacity, shifts, downtime, notes, version | Synthetic capacity |
| `production_plans` | Plan ID, demand plan ID, factory/scenario, region, period, version, status | Production plan |
| `production_plan_lines` | Plan line ID, model/variant, quantity, period, factory | Plan line |
| `mrp_runs` | MRP run ID, plan ID/version, BOM revision references, policy snapshot, run timestamp, status | Immutable run |
| `material_requirements` | Requirement ID, MRP run, part, gross requirement, available stock, confirmed inbound, safety stock, net requirement, status | MRP result |
| `production_orders` | Production order ID/number, plan line, model, factory, qty, status, release data | Production execution order |
| `production_progress_events` | Event ID, production order, progress/quantity, event time, note, actor | Immutable progress history |

## 17.9 D9 — Inventory & Warehouse

| Entity | Principal fields | Notes |
|---|---|---|
| `inventory_balances` | Balance ID, item, warehouse, on-hand, reserved, quarantine, blocked, updated_at | Operational stock balance |
| `inventory_movements` | Movement ID, item, warehouse, movement type, qty in/out, reference type/id, actor, timestamp, reversal reference | Append-only ledger |
| `goods_receipts` | GR ID, source type/reference, item, qty, warehouse, timestamp, status | Posted receipt |
| `goods_issues` | GI ID, purpose, source reference, item, qty, warehouse, timestamp, status | Posted issue |
| `inventory_reservations` | Reservation ID, source entity, item, warehouse, qty, status, timestamp | Reserved stock |
| `stock_transfers` | Transfer ID, origin, destination, item, requested/dispatched/received qty, status, timestamps | Transfer lifecycle |
| `stock_policies` | Policy ID, item/scope, safety stock, ROP, lead time, MOQ, demand-rate assumptions, version | Policy parameters |
| `stock_alerts` | Alert ID, item, warehouse, policy ID, severity, value, threshold, status, timestamp | Alert; does not automatically change stock |

## 17.10 D10 — Logistics & Fulfillment

| Entity | Principal fields | Notes |
|---|---|---|
| `allocation_plans` | Allocation ID, source demand/order, source warehouse, destination, status | Allocation header |
| `allocation_lines` | Allocation line, item, requested/allocated qty, reservation reference | Allocation line |
| `route_scenarios` | Route ID, origin, destination, mode, distance, legs, assumptions, version | Synthetic route |
| `shipments_demo` | Shipment ID/number, allocation ID, origin/destination, carrier, mode, route, planned dispatch, promised delivery, status | Synthetic shipment |
| `shipment_items` | Shipment item, allocation line, item, planned/dispatched/delivered/outstanding qty | Shipment line |
| `tracking_events` | Event ID, shipment ID, event type, timestamp, location label, actor/source, note | Event-based tracking |
| `proof_of_delivery` | POD ID, shipment ID, receiver, delivered timestamp, accepted/rejected qty, evidence, discrepancy | Delivery evidence |

## 17.11 D11 — Workflow, Approval, Audit & Notifications

| Entity | Principal fields | Notes |
|---|---|---|
| `approvals` | Approval ID, entity type/id, submitted by/at, required role, status | Approval request |
| `approval_actions` | Action ID, approval ID, decision, approver, decision timestamp, comment | Decision history |
| `workflow_events` | Event ID, type, aggregate type/id, previous/new status, actor, time, correlation ID, payload, schema version | Append-only event history |
| `audit_logs` | Audit ID, actor, action, entity, before/after, time, request reference | Sensitive-action history |
| `notifications` | Notification ID, recipient, event ID, title/message, target entity, read state, timestamp | In-app notifications |

---
# 18. CRUD / data-store interaction matrix

Legend:
- **C** = create
- **R** = read
- **U** = update through valid domain operation/version
- **D** = delete only for eligible drafts or unused reference records; posted/approved operational history is not physically deleted
- **A** = append-only event/movement
- **—** = no direct access

| Process | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 | D9 | D10 | D11 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| P1 Public Website | — | R | — | — | R (public labels) | — | — | — | — | — | — |
| P2 Auth/RBAC | C/R/U | — | — | — | — | — | — | — | — | — | A |
| P3 Ingestion/Provenance | R | C/R/U/A | C/R/U | C/R/U | R | — | — | — | — | — | A |
| P4 Analytics/Reporting | R (scope) | R | R | R | R | R | R | R | R | R | R |
| P5 Demand/Sales | R (scope) | R (lineage) | R | — | R | C/R/U | — | — | R | — | C/R/A |
| P6 Supplier/Procurement | R (scope) | R (lineage) | R (aggregate) | — | R | R (MRP source) | C/R/U/A | R | R (receipt context) | — | C/R/A |
| P7 Production/MRP | R (scope) | R (lineage) | R | — | R | R | R (inbound) | C/R/U/A | R/A (via inventory service) | — | C/R/A |
| P8 Inventory/Warehouse | R (scope) | R (lineage) | — | — | R | R (demand source) | R/U (receipt reference) | R/U (production reference) | C/R/U/A | R/U (logistics reference) | C/R/A |
| P9 Logistics/Fulfillment | R (scope) | R (lineage) | — | — | R | R | — | — | R/C/U/A (reservation/dispatch/POD feedback) | C/R/U/A | C/R/A |
| P10 Workflow/Approval | R | — | — | — | — | R/U (status through domain action) | R/U (status through domain action) | R/U (status through domain action) | R/U (status through domain action) | R/U (status through domain action) | C/R/A |
| P11 Administration | C/R/U | R | — | — | C/R/U | — | — | — | U (policy only, as authorized) | — | A |

## 18.1 CRUD interpretation cautions

- The matrix describes logical data-store interactions, not permission to directly edit another domain's tables.
- Cross-domain operations should use domain services/repositories or documented internal service interfaces.
- P7 can read D7 confirmed inbound; it should not directly change supplier confirmations.
- P8 posts stock movements; P6/P7/P9 provide source transaction references through the inventory domain operation.
- P10 stores approval/event/audit metadata; the owning business domain applies the resulting business-state transition.
- P4 is read-only.
- Inventory movements and workflow events are append-only.

---

# 19. Cross-module DFD — critical integration chains

## 19.1 Demand → Production → Procurement → Inventory → Production

```mermaid
flowchart LR
    P5(("P5 Demand"))
    D6[("D6 Demand Plans")]
    P7(("P7 Production / MRP"))
    D8[("D8 Production / MRP")]
    P6(("P6 Procurement"))
    D7[("D7 PR / PO / Confirmation / Receipt")]
    P8(("P8 Inventory"))
    D9[("D9 Stock / Ledger")]

    P5 -->|Approved and released demand plan| D6
    D6 -->|Eligible released plan and source lines| P7
    P7 -->|Production plan / MRP run / requirements| D8
    D8 -->|Shortage and material requirement| P6
    P6 -->|PR / approved PO / confirmation| D7
    D7 -->|Confirmed inbound quantity and ETA| P7
    P6 -->|Physical receipt reference| P8
    P8 -->|Receipt and stock movement| D9
    D9 -->|Updated stock availability| P7
    P7 -->|Material issue and completion reference| P8
    P8 -->|Goods issue and finished-goods receipt movements| D9
    D9 -->|Raw material / finished goods availability| P7
```

### Integration contract

| Producer | Stored object | Consumer | Processing result |
|---|---|---|---|
| P5 | Demand plan in `Released to Production` state, D6 | P7 | Production plan is built only from approved and released demand |
| P7 | MRP run and material requirements, D8 | P6 | Shortage becomes PR source |
| P6 | PR/PO/confirmation, D7 | P7 | Confirmed inbound informs MRP |
| P6 | Physical receipt reference, D7 | P8 | Warehouse posts goods receipt |
| P8 | Stock movements/balance, D9 | P7 | MRP/material availability recalculated |
| P7 | Material issue/completion reference, D8 | P8 | Warehouse posts consumption and finished goods |

## 19.2 Finished Goods → Allocation → Shipment → POD

```mermaid
flowchart LR
    D6[("D6 Approved Demand / Dealer Order")]
    P9A(("P9 Allocation"))
    D10[("D10 Allocation / Shipment / POD")]
    P8(("P8 Inventory"))
    D9[("D9 Finished Goods / Reservation / Movement")]
    P9B(("P9 Shipment / Tracking / POD"))
    P4(("P4 Analytics"))

    D6 -->|Eligible demand| P9A
    D9 -->|Available finished goods| P9A
    P9A -->|Allocation lines| D10
    P9A -->|Reservation request| P8
    P8 -->|Reservation record| D9
    D10 -->|Approved allocation / reservation reference| P9B
    P9B -->|Shipment and tracking events| D10
    P9B -->|Dispatch/POD inventory feedback| P8
    P8 -->|Stock movement and dealer receipt if managed| D9
    D10 -->|Fulfillment / POD records| P4
    D9 -->|Updated inventory status| P4
```

## 19.3 Supplier sustainability lifecycle

```mermaid
flowchart TD
    E2[/'Procurement Staff'/]
    E3[/'Supplier Portal User'/]
    P62(("P6.2 Assessment"))
    D7[("D7 Assessment / Corrective Action")]
    P63(("P6.3 Corrective Action"))
    P10(("P10 Approval / Notification"))
    E2 -->|Assessment scores, notes, evidence| P62
    P62 -->|Assessment/finding| D7
    D7 -->|Finding reference| P63
    P63 -->|Assignment and due date| D7
    P10 -->|Supplier notification| E3
    E3 -->|Response and evidence| P63
    P63 -->|Verification request| P10
    P10 -->|Reviewer decision| P63
    P63 -->|Verified/rejected/closed status| D7
    D7 -->|Assessment and CAPA status| E2
    P63 -->|Supplier response result| E3
```

## 19.4 Public data → analytics, separate from transactions

```mermaid
flowchart LR
    E6[/'Toyota public workbooks and reports'/]
    E4[/'Administrator'/]
    P3(("P3 Import / Normalize"))
    D2[("D2 Source / Lineage")]
    D3[("D3 Toyota Public Actuals")]
    D4[("D4 OICA Benchmark")]
    D6[("D6 Synthetic Demand")]
    D7[("D7 Synthetic Procurement")]
    D8[("D8 Synthetic Production")]
    D9[("D9 Synthetic Inventory")]
    D10[("D10 Synthetic Logistics")]
    P4(("P4 Analytics"))

    E4 -->|Upload and publish| P3
    E6 -->|Public source files| P3
    P3 -->|Source metadata and lineage| D2
    P3 -->|Toyota actual facts and public aggregates| D3
    P3 -->|OICA benchmark only| D4
    D2 -->|Source metadata| P4
    D3 -->|Public actuals| P4
    D4 -->|Industry benchmark context| P4
    D6 -->|Synthetic demand metrics| P4
    D7 -->|Synthetic procurement metrics| P4
    D8 -->|Synthetic production metrics| P4
    D9 -->|Synthetic inventory metrics| P4
    D10 -->|Synthetic fulfillment metrics| P4
```

P4 may present public actuals and synthetic operational measures side by side only with explicit data-status labels/filters. It must not imply that synthetic order, supplier, stock, or shipment transactions are Toyota's actual operational records.

---

# 20. Data integrity, transaction boundaries, and event contracts

## 20.1 Transactional boundaries

| Operation | Data stores affected | Must be atomic? | Reason |
|---|---|---:|---|
| Publish import batch | D2 + D3 or D4 | Yes, for batch publish consistency | A batch must not be marked published when facts failed to persist |
| Submit forecast run | D6 + D11 | Yes for run metadata and submission event; forecast computation may be a job | Preserve reproducibility and status |
| Approve demand plan | D6 + D11 | Yes | Status transition and approval audit must agree |
| Create PR from MRP | D8 read + D7 write + D11 event | Yes for PR lines and MRP source link | Prevent detached shortage requests |
| Approve/send PO | D7 + D11 | Yes | PO status and approval/event consistency |
| Supplier confirmation | D7 + D11 | Yes | Confirmation and event must not disagree |
| Supplier physical receipt | D7 + D9 + D11 | Yes | Received quantity, receipt, stock movement and balance must remain consistent |
| Material issue | D8 reference + D9 + D11 | Yes | Avoid double consumption/negative stock |
| Production completion receipt | D8 + D9 + D11 | Yes | Completion quantity and finished goods inventory must agree |
| Stock transfer dispatch/receive | D9 + D11 | Yes per leg | Keep source/in-transit/destination quantities consistent |
| Stock adjustment | D9 + D11 | Yes | Balance change and approval/audit must be traceable |
| Allocation/reservation | D6 read + D9 + D10 + D11 | Yes | Prevent double allocation/overselling |
| Shipment dispatch | D9 + D10 + D11 | Yes | Shipment state and inventory movement must be consistent |
| Tracking event | D10 + D11 | Yes | Timeline and event audit remain consistent |
| POD | D10 + D9 if dealer stock managed + D11 | Yes | Delivery quantity and destination inventory must agree |

## 20.2 Transaction safety

- Use database transactions for stock-impacting operations.
- Use row-level locking or optimistic concurrency to prevent over-allocation/double receipt.
- Use idempotency keys or equivalent deduplication for retried mutation requests.
- Keep a natural key/unique constraint for source rows to avoid duplicate import.
- Do not hard-delete posted/approved transactions.
- Correct historical movements with reversal or adjustment movements.
- Record transaction actor, timestamp, request reference, and linked business record.
- Keep workflow events append-only and use `correlation_id` for end-to-end traceability.

## 20.3 Event envelope

A domain event should carry at least:

```json
{
  "event_id": "uuid",
  "event_type": "DEMAND_PLAN_APPROVED",
  "aggregate_type": "demand_plan",
  "aggregate_id": "uuid",
  "previous_status": "UNDER_REVIEW",
  "new_status": "APPROVED",
  "actor_id": "uuid",
  "occurred_at": "ISO-8601 timestamp",
  "correlation_id": "uuid",
  "payload": {},
  "schema_version": 1
}
```

The object above is a structural example, not a seeded transaction or real Toyota record.

## 20.4 Provenance envelope

Every public fact, case-reference parameter, benchmark fact, or synthetic operational record must have provenance metadata or a link to an equivalent metadata record.

```json
{
  "data_status": "SYNTHETIC",
  "is_synthetic": true,
  "source_document_code": null,
  "source_file": null,
  "source_sheet_or_page": null,
  "source_row_reference": null,
  "import_batch_id": null,
  "created_by": "uuid",
  "created_at": "ISO-8601 timestamp",
  "scenario_id": "optional-scenario-uuid"
}
```

For a public fact, source file/document code, source sheet/page, source row/column, period, unit, import batch, and lineage reference are required.

---

# 21. Process specifications (mini-specifications)

This section expresses the principal processing logic behind each major DFD process. It gives backend developers a clear transformation contract without replacing the full API specification.

## 21.1 P3 — Publish import batch

**Inputs:** `batch_id`, validation status, publish authorization, normalized rows.  
**Preconditions:** batch exists and is not already published; user is authorized; validation report exists; required mapping is complete.

**Processing:**
1. Verify batch state.
2. Verify row acceptance/rejection summary.
3. Separate Toyota actual facts from OICA benchmark rows.
4. Apply source natural key/unique constraints.
5. Reconcile overlapping snapshots.
6. Persist accepted rows to D3 or D4.
7. Persist lineage and publish summary to D2.
8. Mark batch published in the same logical publish transaction.

**Outputs:** published batch ID, counts, fact references, lineage references, issues if any.

## 21.2 P5 — Create forecast run

**Inputs:** metric, region, input range, horizon, frequency, method, method parameters.  
**Preconditions:** compatible data grain and sufficient historical values.

**Processing:**
1. Retrieve actual values from D3.
2. Validate period grain and missing values.
3. Apply baseline method.
4. Calculate forecast values.
5. Calculate backtesting values and WAPE/bias where possible.
6. Save immutable run and output values to D6.
7. Submit for review through D11 when requested.

**Outputs:** forecast run ID, forecast values, method metadata, source data version, evaluation result.

## 21.3 P5 — Create demand plan

**Inputs:** region, period, selected forecast, approved dealer orders, scenario adjustments.  
**Preconditions:** selected forecast/orders are eligible and approved where required.

**Processing:**
1. Validate selected source record states.
2. Aggregate quantities by period, region, model/variant.
3. Prevent double counting of orders already included in another plan version, according to configured plan rules.
4. Record source references.
5. Save plan header, lines, version and draft status to D6.
6. Submit for approval through D11.
7. On approval and release, make the approved version available to P7.

**Outputs:** demand plan ID/version, lines, source contribution, approval and release state.

## 21.4 P6 — Create PR from shortage

**Inputs:** MRP run ID, material requirement IDs, part, net requirement, need-by date, destination.  
**Preconditions:** source MRP run exists and shortage remains eligible.

**Processing:**
1. Read selected material requirements from D8.
2. Check that request quantity does not exceed eligible net requirement unless a documented manual adjustment is allowed.
3. Map part and warehouse/supplier options from D5.
4. Create PR header and lines in D7.
5. Preserve source MRP and requirement references.
6. Submit PR for approval through D11.

**Outputs:** PR ID/number, PR lines, MRP source reference, approval state.

## 21.5 P6 — Supplier confirmation

**Inputs:** supplier user ID, PO ID/line ID, confirmed quantity, ETA, optional exception note.  
**Preconditions:** supplier account owns the PO; PO is sent/eligible; quantity does not exceed outstanding quantity under configured rules.

**Processing:**
1. Resolve supplier identity and scope via D1.
2. Read PO and outstanding quantity from D7.
3. Validate confirmation.
4. Store confirmation and status in D7.
5. Emit event to D11.
6. Expose eligible inbound projection to P7/P8.

**Outputs:** confirmation ID/status, ETA, confirmed quantity. No D9 on-hand movement is created.

## 21.6 P8 — Post goods receipt

**Inputs:** source receipt reference, item, quantity, warehouse.  
**Preconditions:** receipt source is valid; received quantity is positive and no greater than outstanding quantity; warehouse is active.

**Processing:**
1. Re-read outstanding quantity and relevant stock state inside transaction.
2. Lock source line/balance as required.
3. Create goods receipt.
4. Create positive inventory movement.
5. Update inventory balance.
6. Update received quantity/PO state or production receipt state.
7. Create audit/workflow event.

**Outputs:** receipt ID, movement ID, updated balance, remaining outstanding quantity, updated source status.

## 21.7 P7 — Run MRP

**Inputs:** released production plan, BOM revision, current inventory, eligible confirmed inbound, policy snapshot.  
**Preconditions:** plan released, BOM revision valid for planning period.

**Processing:**
1. Retrieve plan lines.
2. Explode BOM items.
3. Calculate gross requirements.
4. Read available stock from D9.
5. Read eligible inbound from D7.
6. Read safety stock/lead-time/MOQ parameters from D5.
7. Calculate net requirement.
8. Classify each part `AVAILABLE`, `ON_ORDER`, or `SHORTAGE`.
9. Persist immutable run and material requirement output in D8.

**Outputs:** MRP run ID, material requirement lines, shortage references, input snapshot.

## 21.8 P7/P8 — Production material issue and completion

**Material issue**
- Validate production order is eligible and stock is available.
- Create goods issue reference and negative stock movement.
- Update stock balance atomically.
- Retain production order and part references.

**Completion**
- Validate produced quantity against production order/allowed remaining quantity.
- Record progress/completion in D8.
- Create finished goods receipt reference.
- P8 posts positive movement to the finished goods warehouse after Warehouse Staff confirms the GRN.
- Production completion and the receipt reference are persisted in D8; the Warehouse inventory transaction posts the D9 movement/balance atomically.

## 21.9 P9 — Allocation and reservation

**Inputs:** eligible demand/order, item, destination, warehouse, requested quantity.  
**Preconditions:** demand is approved/eligible; quantity positive; finished goods available.

**Processing:**
1. Read outstanding demand from D6.
2. Read available finished goods from D9.
3. Evaluate full/partial allocation policy.
4. Create allocation plan/lines in D10.
5. Create inventory reservation in D9.
6. Preserve demand and warehouse references.
7. Submit for approval if configured.

**Outputs:** allocation ID, allocated quantity, outstanding demand, reservation ID.

## 21.10 P9 — Dispatch and POD

**Dispatch**
- Validate approved allocation and active reservation.
- Validate shipment items do not exceed reserved allocation quantity.
- Create dispatch event in D10.
- Post inventory dispatch/in-transit movement through P8/D9.
- Update shipment status.

**POD**
- Validate receiver, timestamp, accepted/rejected quantities, and outstanding shipped quantity.
- Create POD in D10.
- Update delivered quantity and shipment state.
- Post dealer inventory feedback in D9 if dealer warehouse is managed.
- Refresh fulfillment KPI inputs.

---

# 22. DFD balancing and consistency checklist

## 22.1 Level 0 → Level 1

- [ ] Guest requests are represented by P1.
- [ ] User credentials and sessions are represented by P2.
- [ ] Admin/file source imports are represented by P3.
- [ ] Dashboard and management report outputs are represented by P4.
- [ ] Operational commands are represented by P5–P9.
- [ ] Supplier Portal commands are represented by P6 and scoped E3.
- [ ] Approval, audit, event and notification flows are represented by P10.
- [ ] Admin/master configuration commands are represented by P11.
- [ ] No direct external system integration has been invented.

## 22.2 Level 1 → Level 2

- [ ] Every major Level 1 process has Level 2 decomposition.
- [ ] Each Level 2 diagram uses the same parent inputs and outputs.
- [ ] Process IDs and data store IDs remain consistent.
- [ ] Read and write directions are explicit.
- [ ] Data flow names describe payloads rather than user-interface events only.

## 22.3 Store/data integrity

- [ ] D3 is Toyota public actual/aggregate data only.
- [ ] D4 is OICA/industry benchmark only.
- [ ] D5 separates master/reference values from transactional history.
- [ ] D6 holds forecast, demo orders, and demand plans.
- [ ] D7 holds supplier assessment, corrective action, PR, PO, confirmation, receipt.
- [ ] D8 holds BOM, capacity scenario, production plan, MRP, production order/progress.
- [ ] D9 is inventory system of record.
- [ ] D10 holds allocation, route, shipment, tracking, POD.
- [ ] D11 holds approvals, workflow events, audit and notifications.
- [ ] D2 contains source metadata, staging, data quality and lineage.
- [ ] Each synthetic business record is explicitly marked.
- [ ] Inventory movements and workflow events are append-only.

## 22.4 Business handoff checks

- [ ] Only demand plans explicitly released to production after approval are inputs to production planning.
- [ ] MRP shortage links to PR.
- [ ] PO comes from approved PR or an authorized audited exception.
- [ ] Supplier confirmation updates inbound projection, not stock on hand.
- [ ] Physical receipt updates stock.
- [ ] Material issue reduces raw material stock.
- [ ] Production completion creates a finished-goods receipt reference; Warehouse Staff posts the GRN that adds finished-goods stock.
- [ ] Allocation checks available finished goods and reserves stock.
- [ ] Shipment originates from approved allocation/reservation.
- [ ] Dispatch produces a stock movement according to the selected model.
- [ ] POD updates fulfillment status and dealer inventory if managed.

---

# 23. Mapping DFD to implementation components

The PRD recommends a modular monolith. The following mapping preserves domain boundaries while keeping one application and one PostgreSQL instance.

| DFD process | Backend package | Main API groups from PRD | Main data-store group |
|---|---|---|---|
| P1 | `public_site` / frontend public routes | Public page routes | Static content / D2 source metadata |
| P2 | `auth`, `access_control` | `/api/v1/auth/*`, `/api/v1/me` | D1 |
| P3 | `data_ingestion`, `provenance` | `/api/v1/imports/*`, `/api/v1/data/sources`, `/api/v1/data/lineage/*` | D2, D3, D4, D5 |
| P4 | `analytics`, `reporting` | `/api/v1/dashboard/*`, `/api/v1/analytics/*`, report endpoints | Read D2–D11 |
| P5 | `demand` | `/api/v1/demand/*` | D3, D5, D6, D9, D11 |
| P6 | `procurement`, `supplier_portal` | `/api/v1/procurement/*`, `/api/v1/supplier-portal/*` | D5, D7, D8, D9, D11 |
| P7 | `production` | `/api/v1/production/*` | D5, D6, D7, D8, D9, D11 |
| P8 | `inventory` | `/api/v1/inventory/*` | D5, D6, D7, D8, D9, D10, D11 |
| P9 | `logistics` | `/api/v1/logistics/*` | D5, D6, D9, D10, D11 |
| P10 | `workflow`, `audit`, `notifications` | `/api/v1/approvals/*`, `/api/v1/audit-logs`, notifications endpoints | D1, D11 |
| P11 | `administration`, `master_data`, `configuration` | `/api/v1/admin/*` (route group to be finalized) | D1, D5, D9, D11 |

## 23.1 Async/background process mapping

The PRD identifies import, forecast, and MRP as operations that may return job IDs and be processed by a worker.

| Job | API/process | Queue/worker input | Worker output |
|---|---|---|---|
| Import parse/validate/publish | P3 | File ref, batch ID, mapping config | Import status, quality report, normalized rows, lineage |
| Forecast run | P5.3/P5.4 | Forecast config, source data version | Forecast values, backtest metrics, job status |
| MRP run | P7.5/P7.6 | Plan ID/version, BOM revisions, stock/inbound/policy snapshot | Material requirements, shortage classes, job status |
| Report export (if asynchronous) | P4.7 | Query/filter scope, format | Export file reference and status |

Workers must use the same domain services and data integrity rules as synchronous API requests.

---

# 24. Final design principles

1. **One system of record:** the five modules share one governed data model and controlled business services.
2. **Data status is first-class:** `REAL_PUBLIC`, `CASE_REFERENCE`, `SYNTHETIC`, and `INDUSTRY_CONTEXT` must never be silently blended.
3. **Data flow is traceable:** every public fact can be traced to source file/sheet/page/row; every synthetic transaction to actor/time/scenario and related transaction.
4. **Demand drives planning:** only demand plans approved and explicitly released to production enter production planning.
5. **Shortage triggers procurement:** MRP shortage is the source for PR; PO requires approval before supplier dispatch.
6. **Confirmation is not receipt:** confirmed inbound is a projection, while physical receipt is a stock event.
7. **Inventory is ledger-based:** stock changes only through receipt, issue, reservation, transfer, adjustment, reversal, dispatch and completion transactions.
8. **Production closes the material loop:** material issue decreases raw-material inventory; completion creates a receipt reference; Warehouse GRN posting increases finished-goods on-hand inventory.
9. **Fulfillment closes the demand loop:** allocation, shipment, tracking, and POD update fulfillment outcome and relevant KPIs.
10. **Workflow is transversal:** approval, audit, event and notification data accompany important business-state changes.
11. **No fake live integration:** no live ERP/MES/TMS/DMS, GPS, supplier EDI or real-time route service is implied by this MVP DFD.
12. **Reports are derived, not a second source of truth:** KPI calculations trace back to their supporting domain data and source metadata.

**End of DFD specification.**
