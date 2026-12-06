# SCM Nexus — Build Baseline & Document Reconciliation

## 1. Selected Baseline Documents
All canonical documents attached in `/public/assets/aistudio/` were inspected prior to implementation:
- `PRD_SCM_Nexus_Toyota_ec9c883f.md` (v1.0, 1 Dec 2026) — Product scope, P0/P1 requirements (67 FRs: 56 P0, 11 P1, 0 P2), personas, NFRs, UAT-01–UAT-16.
- `SCM_Nexus_DFD_Level_0_1_2_0398cf3b.md` — Logical data stores D1–D11, data flows, CRUD matrix, provenance & event contracts.
- `SCM_Nexus_Complete_Flowchart_17b6d76d.md` — State machines, approval gates, button-level behaviors.
- `SCM_Nexus_User_Flow_Diagram_c424af63.md` — Role journeys U1–U9, Supplier Portal scoping, minor controls.
- `TECHNICAL-REQUIREMENTS_3b5d8842.md` — Testable constraints, HTTP status codes, API contract.
- `APP-FLOW_c303eb29.md` — Canonical route map and minor-to-major sequence.
- `ARCHITECTURE_35dc0a72.md` — Modular monolith topology, D1–D11 ownership, provenance & event envelope.
- `design_14d65250.md` — Editorial light logistics palette, typography, components, motion, responsive rules.
- `TESTING-GUIDE_9c6cc2c4.md` — Unit, integration, security, UI, E2E, UAT-01–UAT-16, Gates A–E.
- `IMPLEMENTATION_2bf343c6.md` — 12-week delivery roadmap and exit gates.
- `AI-AGENTS_0f4801c9.md` — Execution invariants and engineering rules.
- `DOCUMENT-CONSISTENCY-CHECK_acad91d7.md` — Verified conflict resolution baseline.

## 2. Explicit Conflict Resolutions Enforced in Code
1. **Demand Plan Two-Step Gate**: `Approval` transitions status to `APPROVED`. Only an explicit `Release to Production` action transitions status to `RELEASED_TO_PRODUCTION`. Production Plan creation strictly rejects `APPROVED` plans that are not yet `RELEASED_TO_PRODUCTION`.
2. **Supplier Receipt Ownership**: Supplier Portal confirmations (`CONFIRMED` / `PARTIAL_CONFIRMED`) update projected inbound only and never alter on-hand stock. Warehouse Staff owns physical GRN posting (`POST /api/v1/inventory/goods-receipts`), creating one ledger movement and one balance update atomically and idempotently. Procurement receipt progress views link to that single GRN.
3. **Finished-Goods Receipt Ownership**: Production Order completion creates a `fg_receipt_references` record (`PENDING_GRN`). Warehouse Staff posts the Finished-Goods GRN against that reference; only then do finished goods become `on_hand` / `available`.
4. **Stock Transfer In-Transit Model**: Transfer dispatch deducts origin `on_hand` and moves quantity into `in_transit`; destination `on_hand` increases only upon destination receipt posting.
5. **Dispatch / POD Inventory Model**: Allocation creates an `inventory_reservations` lock (`reserved` increases, `available` decreases). Dispatch deducts `on_hand` and releases `reserved`, recording an `in_transit` shipment state and append-only ledger entry. POD reconciles `accepted_qty + rejected_qty <= dispatched_outstanding_qty` and posts dealer receipt into managed dealer warehouse (`WH-DLR-*`) once without double-deduction.
6. **Forecast Decision Support**: Forecast runs (Seasonal Naive / Moving Average) compute WAPE & Bias (`N/A` if denominator/history insufficient) and never auto-create Dealer Orders, Demand Plans, PRs, or POs.
7. **Provenance & OICA Isolation**: `REAL_PUBLIC`, `CASE_REFERENCE`, `SYNTHETIC`, and `INDUSTRY_CONTEXT` remain separated in schema, API, UI labels, and exports. OICA rows reside in `industry_production_benchmarks` (D4) and are excluded from Toyota actual KPIs.
