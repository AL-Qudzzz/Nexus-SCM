# SCM Nexus — Documentation Consistency Audit

| Metadata | Value |
|---|---|
| Product | SCM Nexus — Toyota Integrated Supply Chain Management |
| Audit baseline | PRD v1.0 — 1 December 2026 and seven supporting documents supplied for this review |
| Audit output | Documentation reconciliation for the four new engineering documents and their companion specifications |
| Status | Completed — no unresolved blocking documentation conflict found in the reviewed scope |

## 1. Documents included

The audit compared the following source and companion documents:

1. `PRD_SCM_Nexus_Toyota.md`
2. `SCM_Nexus_User_Flow_Diagram.md`
3. `SCM_Nexus_Complete_Flowchart.md`
4. `SCM_Nexus_DFD_Level_0_1_2.md`
5. `ARCHITECTURE.md`
6. `AI-AGENTS.md`
7. `design.md`
8. `TECHNICAL-REQUIREMENTS.md`
9. `APP-FLOW.md`
10. `TESTING-GUIDE.md`
11. `IMPLEMENTATION.md`

The four new documents are derived from the PRD and supporting specifications. The source documents remain the product baseline; the revised companion copies clarify cross-document contracts and do not introduce new product scope.

## 2. Findings and corrections applied

### 2.1 Missing user journeys

The supplied UFD moved from the Sales Planner journey to the Production Planner journey without the Procurement Staff and Supplier Portal User journeys. Added the missing sections:

- Section 7 — U3 Procurement Staff.
- Section 8 — U7 Supplier Portal User.

The following UFD journey order is now continuous and aligned to the role catalogue: U1 Guest, U2 Sales Planner, U3 Procurement Staff, U7 Supplier Portal User, U4 Production Planner, U5 Warehouse Staff, U6 Logistics Staff, U8 Management/Auditor, U9 System Administrator. The UFD's role table uses the UFD IDs as documentation aliases; actual authorization remains permission- and record-scope-based.

### 2.2 Demand plan approval versus release

The PRD state machine contains both `Approved` and `Released to Production`. The earlier acceptance wording did not clearly distinguish them. The rule is now explicit in the PRD and all relevant companion documents:

1. A demand plan is submitted and approved.
2. An authorized user performs the distinct `Release to Production` action.
3. Only a demand plan in `Released to Production` state can be selected as a Production Plan input.
4. A plan that is `Approved` but not yet released is rejected by the Production selector and backend guard.

Updated `FR-DMD-07`, `FR-PRD-03`, UFD, flowchart, DFD, Technical Requirements, App Flow, Testing Guide, Implementation, Architecture and AI agent rules. Added negative test coverage for the approved-but-not-released case.

### 2.3 Supplier confirmation versus physical receipt

The documents now use one consistent operational boundary:

- Supplier Portal confirmation changes projected inbound / expected arrival only. It does not increase on-hand stock.
- Procurement owns supplier/PO follow-up and the receipt-progress view.
- Warehouse Staff verifies physical arrival and posts the Goods Receipt (GRN).
- The Procurement receipt-progress page links to the one Warehouse GRN; it does not create a duplicate receipt or ledger movement.
- GRN, stock ledger, balance and PO received/outstanding quantity are updated atomically and idempotently.

The supplied flowchart previously showed the Procurement `Supplier Receipts` page creating the physical receipt and stock movement. That flow was replaced by a read-only `Supplier Receipt Progress` view and the physical posting was left in the Warehouse workflow. The PRD, UFD, DFD, Architecture, Technical Requirements, App Flow, Testing Guide, Implementation and AI-AGENTS rules now use this same ownership boundary.

### 2.4 Production completion versus finished-goods posting

Production completion and finished-goods inventory posting are now explicitly separate:

- Production Planner records completion and creates a finished-goods receipt reference.
- Warehouse Staff receives the linked task and posts the finished-goods GRN.
- Finished goods become on-hand / eligible for allocation only after that GRN posts.
- Production does not create a second Warehouse stock posting.

Updated the PRD production requirements and end-to-end flow, Flowchart, UFD, DFD transaction dictionary, Technical Requirements, App Flow, Testing Guide, Implementation, Architecture and AI-AGENTS rules.

### 2.5 Priority and scope reconciliation

The priority baseline remains exactly as stated by the PRD:

| Priority | Functional requirements | Interpretation |
|---|---:|---|
| P0 | 56 | Required MVP workflow and safeguards |
| P1 | 11 | Important post-core enhancement |
| P2 | 0 | No P2 functional requirement is currently defined in the PRD |

UX-support controls such as filters, refresh, row actions, loading/empty/error states, dialogs and confirmation controls are treated as part of the parent feature. They do not silently create new business scope. The four new documents do not add an assumed P2 backlog.

## 3. Cross-document consistency matrix

| Contract | Canonical rule | Documents aligned |
|---|---|---|
| Product boundary | Conceptual/academic prototype; public Toyota facts, historical references, synthetic transactions and industry benchmarks are distinct; not Toyota's internal platform | PRD, UFD, Flowchart, DFD, Architecture, AI-AGENTS, Design, all four new docs |
| Actors | U1–U9 canonical role identifiers; Supplier Portal is scoped separately | UFD, Technical Requirements, App Flow, Testing Guide, Implementation |
| Route namespaces | `/`, auth routes, `/app/overview`, five module namespaces, reports, approvals, data, admin and `/supplier/*` | PRD, Technical Requirements, App Flow, Architecture/UFD route hierarchy |
| Provenance | `REAL_PUBLIC`, `CASE_REFERENCE`, `SYNTHETIC`, `INDUSTRY_CONTEXT`; textual labels and lineage | PRD, DFD, Design, Architecture, Technical Requirements, App Flow, Testing Guide, Implementation, AI-AGENTS |
| Demand gate | `Approved` plus explicit `Released to Production`; approval alone is insufficient | PRD, UFD, Flowchart, DFD, Architecture, Technical Requirements, App Flow, Testing Guide, Implementation, AI-AGENTS |
| MRP classification | `AVAILABLE`, `SHORTAGE`, `ON_ORDER`; immutable, versioned run inputs | PRD, Flowchart, DFD, Architecture, Technical Requirements, App Flow, Testing Guide, Implementation, AI-AGENTS |
| Supplier receipt | Confirmation = projected inbound; Warehouse GRN = physical posting; Procurement view links to GRN | PRD, UFD, Flowchart, DFD, Architecture, Technical Requirements, App Flow, Testing Guide, Implementation, AI-AGENTS |
| Production receipt | Production completion reference → Warehouse finished-goods GRN → finished-goods on-hand | PRD, UFD, Flowchart, DFD, Architecture, Technical Requirements, App Flow, Testing Guide, Implementation, AI-AGENTS |
| Inventory invariants | Ledger append-only, stock movement/balance atomic, available-quantity guards, transfer destination only on receipt, idempotency | PRD, DFD, Flowchart, Architecture, Technical Requirements, Testing Guide, Implementation, AI-AGENTS |
| Technology baseline | Next.js/TypeScript, FastAPI/Python, PostgreSQL, SQLAlchemy/Alembic, Celery/Redis, Docker Compose, Recharts | Architecture, Technical Requirements, Implementation, AI-AGENTS |
| Delivery roadmap | PRD-aligned 12-week plan, with dependency/exit gates | PRD, Implementation, Technical Requirements, Testing Guide |

## 4. Automated and structured checks

The following checks were run against the current Markdown files:

| Check | Result |
|---|---|
| Required documents exist and contain content | Pass |
| Markdown parsing for the reviewed documents | Pass — no parser errors |
| Fenced-code delimiter balance | Pass |
| PRD functional requirement IDs | 67 unique IDs |
| Technical Requirements traceability | 67/67 PRD IDs present; no extra IDs |
| Testing Guide traceability | 67/67 PRD IDs mapped; no missing IDs |
| Priority parity | Pass — 56 P0, 11 P1, 0 P2 in both PRD and Technical Requirements |
| Role identifiers | U1–U9 present in the role-focused documents |
| Route namespace parity | All declared PRD route namespaces present in App Flow and Technical Requirements |
| Provenance vocabulary | All four data-status values present in the document set |
| MRP status vocabulary | All three required statuses present in the technical, flow, architecture and test documents |
| Twelve-week implementation sequence | Matches the PRD phase ordering |

## 5. Intentional boundaries that remain configurable

The following are not documentation inconsistencies. They remain configurable or require an approved product/architecture decision because the PRD does not hard-code a single value:

- The exact approver identity and approval route for each transaction type.
- Some workflow parameter values, thresholds and market-specific stock policies.
- The choice between the supported reverse-proxy alternatives where the deployment setup has not selected one.
- Repository-specific library versions and whether an equivalent form/server-state library is already installed.
- Optional evidence/POD storage details, provided files remain private and use the documented storage abstraction.

Do not silently convert these open choices into universal Toyota operating rules.

## 6. Verification limits

This was a documentation-level audit. The application source repository, database migrations and running application were not supplied as part of this review, so application unit tests, integration tests, browser tests, API tests and deployment tests were not executed. Mermaid blocks were checked as Markdown/fenced content and reconciled for business flow, but they were not rendered by a dedicated Mermaid CLI in this environment.

The Testing Guide defines the test cases and release gates to execute once the application repository is available. This report does not claim that the application itself has passed those tests.
