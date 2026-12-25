# Graph Report - Nexus-SCM  (2026-12-25)

## Corpus Check
- 102 files · ~276,092 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 6 file(s) not represented in the graph (top: (none) 3, .example 1, .lock 1)

## Summary
- 1088 nodes · 3527 edges · 35 communities (34 shown, 1 thin omitted)
- Extraction: 92% EXTRACTED · 8% INFERRED · 0% AMBIGUOUS · INFERRED: 290 edges (avg confidence: 0.87)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Backend Services & Database Layer
- React Frontend Pages & UI
- API Routes & Zod Validation
- Server Entry & Supabase Scripts
- PRD, Design & Delivery Playbook
- DFD Logical Data Flows
- ADRs, Audits & User Flows
- Complete Functional Flowchart
- Docker Compose Deployment
- Auth, RBAC & Session Middleware
- Dev Dependencies & Tooling
- Runtime Package Dependencies
- Toyota Excel Workbook Parser
- REST API & Architecture Spec
- Supply Chain Domain Rules
- Database Seeding & Permissions
- TypeScript Compiler Configuration
- Requirements & Spec Governance
- Domain Glossary & DB Invariants
- OICA Excel Workbook Parser
- Supabase Client & File Storage
- Schema Reference & SPA Shell
- Vite Build & Tailwind Config
- Data Provenance & Lineage Model
- NPM Workspace Scripts
- App Navigation & Role Routing
- Hero 3D Supply Chain Visual
- Frontend Supabase Client Config
- M3 Production 3D Card Visual
- M5 Logistics 3D Card Visual
- M1 Demand 3D Card Visual
- M4 Inventory 3D Card Visual
- M2 Procurement 3D Card Visual
- Multer File Upload Dependency
- TOSS Glossary Term

## God Nodes (most connected - your core abstractions)
1. `AppError` - 128 edges
2. `withTransaction()` - 104 edges
3. `recordAuditLog()` - 96 edges
4. `nowIso()` - 85 edges
5. `newId()` - 78 edges
6. `createApiRouter()` - 42 edges
7. `apiFetch()` - 39 edges
8. `AppRouterView()` - 37 edges
9. `Button()` - 37 edges
10. `AlertBanner()` - 36 edges

## Surprising Connections (you probably didn't know these)
- `MRP Netting, Available Stock & Days-of-Supply Formulas` --semantically_similar_to--> `BOM & Material Requirements Planning (MRP)`  [INFERRED] [semantically similar]
  docs/TECHNICAL-REQUIREMENTS.md → GLOSSARY.md
- `Seven Explicit Code-Enforced Conflict Resolutions` --references--> `Finished Goods Receipt Reference`  [INFERRED]
  docs/BUILD-BASELINE.md → GLOSSARY.md
- `MRP Netting, Available Stock & Days-of-Supply Formulas` --semantically_similar_to--> `Available Stock & Append-Only Inventory Ledger`  [INFERRED] [semantically similar]
  docs/TECHNICAL-REQUIREMENTS.md → GLOSSARY.md
- `Canonical Actor IDs (U1–U9) & Role Dashboards` --semantically_similar_to--> `RBAC 8-Role Model & Scoped Demo Accounts`  [INFERRED] [semantically similar]
  docs/APP-FLOW.md → README.md
- `PostgreSQL background_jobs & In-Process Execution Gap` --semantically_similar_to--> `Known Security & Technical Limitations (xlsx, In-Process Jobs, Live PG)`  [INFERRED] [semantically similar]
  docs/ARCHITECTURE.md → README.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Four-Tier Data Provenance & Lineage Model** — glossary_real_public, glossary_industry_context, glossary_synthetic_operational_entry, glossary_case_reference, glossary_data_lineage, glossary_snapshot_reconciliation [EXTRACTED 1.00]
- **Integrated End-to-End Automotive SCM Chain (M1–M5 & Supplier Portal)** — readme_data_governance_pipeline, readme_m1_demand_sales_planning, readme_m2_supplier_procurement, readme_supplier_portal, readme_m3_production_mrp, readme_m4_inventory_warehouse, readme_m5_logistics_fulfillment [EXTRACTED 1.00]
- **Coordinated SCM Nexus Engineering Specification Set** — docs_technical_requirements_spec, docs_app_flow_spec, docs_architecture_spec, docs_ai_agents_guide, docs_document_consistency_check_audit, docs_build_baseline_doc [EXTRACTED 1.00]
- **SCM Nexus Five Integrated Core Modules** — docs_prd_scm_nexus_toyota_module_1_demand_sales, docs_prd_scm_nexus_toyota_module_2_supplier_procurement, docs_prd_scm_nexus_toyota_module_3_production_mrp, docs_prd_scm_nexus_toyota_module_4_inventory_warehouse, docs_prd_scm_nexus_toyota_module_5_logistics_fulfillment [EXTRACTED 1.00]
- **Cross-Layer Data Provenance Governance** — docs_prd_scm_nexus_toyota_data_provenance_taxonomy, docs_implementation_nine_stage_etl_pipeline, docs_design_data_trust_ui_system, docs_user_guide_and_demo_hybrid_excel_dynamic_crud, docs_testing_guide_integration_transaction_tests [INFERRED 0.85]
- **MVP Acceptance Gates & Security Enforcement Chain** — docs_prd_scm_nexus_toyota_acceptance_gates_a_e, docs_implementation_non_negotiable_invariants, docs_testing_guide_uat_01_to_16, docs_testing_guide_security_negative_tests, docs_user_guide_and_demo_express_security_enforcement [INFERRED 0.85]
- **End-to-End Demand-to-Delivery Five-Module Workflow** — docs_scm_nexus_user_flow_diagram_demand_sales_journey, docs_scm_nexus_user_flow_diagram_production_mrp_journey, docs_scm_nexus_user_flow_diagram_procurement_journey, docs_scm_nexus_user_flow_diagram_supplier_portal_isolation, docs_scm_nexus_user_flow_diagram_inventory_warehouse_journey, docs_scm_nexus_user_flow_diagram_logistics_fulfillment_journey [EXTRACTED 1.00]
- **SCM Nexus Architectural Decision Pillars** — docs_adr_0001_typescript_modular_monolith_adr_0001, docs_adr_0002_dual_sqlite_postgres_adapter_adr_0002, docs_adr_0003_provenance_isolation_with_dynamic_crud_adr_0003, docs_adr_0004_single_owner_warehouse_grn_ledger_adr_0004, docs_production_architecture_decisions_adr_003_private_attachments, docs_production_architecture_decisions_adr_004_scope_policy [INFERRED 0.95]
- **Audit-to-Production-Hardening Verification Lifecycle** — docs_audit_audit_report_comprehensive_audit, docs_audit_mockup_to_production_blueprint_blueprint, docs_audit_prd_crud_matrix_fr_compliance_matrix, docs_production_bug_register_defect_register, docs_production_baseline_audit_hardening_baseline, docs_production_feature_status_tracker, docs_production_requirement_traceability_matrix [INFERRED 0.95]
- **Five-Module Demand-to-Delivery Operational Chain** — docs_scm_nexus_complete_flowchart_module_demand_sales, docs_scm_nexus_complete_flowchart_module_production_mrp, docs_scm_nexus_complete_flowchart_module_procurement, docs_scm_nexus_complete_flowchart_module_inventory_warehouse, docs_scm_nexus_complete_flowchart_module_logistics_fulfillment [EXTRACTED 1.00]
- **Single-Authority Warehouse Physical Stock Posting Boundary** — docs_scm_nexus_complete_flowchart_supplier_portal, docs_scm_nexus_complete_flowchart_supplier_receipt_progress, docs_scm_nexus_complete_flowchart_production_orders_progress, docs_scm_nexus_complete_flowchart_goods_receipt_issue, docs_scm_nexus_complete_flowchart_stock_balances_ledger [EXTRACTED 1.00]
- **Platform Governance, Provenance and Transaction Integrity Layer** — docs_scm_nexus_complete_flowchart_rbac_app_shell, docs_scm_nexus_complete_flowchart_data_provenance_boundary, docs_scm_nexus_complete_flowchart_approvals_notifications, docs_scm_nexus_complete_flowchart_audit_traceability, docs_scm_nexus_complete_flowchart_transaction_safety_ui_states, docs_scm_nexus_complete_flowchart_data_sources_import [INFERRED 0.95]
- **Demand -> Production -> Procurement -> Inventory -> Production Material Loop** — docs_scm_nexus_dfd_level_0_1_2_p5_demand_sales_planning, docs_scm_nexus_dfd_level_0_1_2_d6_demand_management, docs_scm_nexus_dfd_level_0_1_2_p7_production_mrp, docs_scm_nexus_dfd_level_0_1_2_d8_production_mrp, docs_scm_nexus_dfd_level_0_1_2_p6_supplier_procurement, docs_scm_nexus_dfd_level_0_1_2_d7_supplier_procurement, docs_scm_nexus_dfd_level_0_1_2_p8_inventory_warehouse, docs_scm_nexus_dfd_level_0_1_2_d9_inventory_warehouse [EXTRACTED 1.00]
- **Finished Goods -> Allocation -> Reservation -> Shipment -> POD -> Fulfillment KPI Chain** — docs_scm_nexus_dfd_level_0_1_2_d6_demand_management, docs_scm_nexus_dfd_level_0_1_2_d9_inventory_warehouse, docs_scm_nexus_dfd_level_0_1_2_p8_inventory_warehouse, docs_scm_nexus_dfd_level_0_1_2_p9_logistics_fulfillment, docs_scm_nexus_dfd_level_0_1_2_d10_logistics_fulfillment, docs_scm_nexus_dfd_level_0_1_2_p4_analytics_reporting [EXTRACTED 1.00]
- **Async Worker Queue Pipelines (Import, Forecast, MRP, Report Export)** — docs_scm_nexus_dfd_level_0_1_2_async_worker_queue, docs_scm_nexus_dfd_level_0_1_2_p3_data_ingestion_provenance, docs_scm_nexus_dfd_level_0_1_2_forecasting_backtesting_wape_bias, docs_scm_nexus_dfd_level_0_1_2_bom_explosion_mrp_engine, docs_scm_nexus_dfd_level_0_1_2_p4_analytics_reporting [EXTRACTED 1.00]

## Communities (35 total, 1 thin omitted)

### Community 0 - "Backend Services & Database Layer"
Cohesion: 0.06
Nodes (173): DbClient, isUniqueConstraintError(), withTransaction(), calculateAvailableStock(), DemandPlanStatus, AuthUser, logoutSession(), revokeUserSession() (+165 more)

### Community 1 - "React Frontend Pages & UI"
Cohesion: 0.06
Nodes (153): lucide-react, react, recharts, AboutPage, AccessGuidePage, AdminPage, App(), AppRouterView() (+145 more)

### Community 2 - "API Routes & Zod Validation"
Cohesion: 0.04
Nodes (95): AuthedRequest, upload, activeStatusEnum, adminUserCreateSchema, adminUserUpdateSchema, allocationCreateSchema, allocationTransitionSchema, approvalDecideSchema (+87 more)

### Community 3 - "Server Entry & Supabase Scripts"
Cohesion: 0.09
Nodes (30): dotenv@^17.2.3, dotenv, main(), main(), api(), loginAs(), startTestServer(), createServerApp() (+22 more)

### Community 4 - "PRD, Design & Delivery Playbook"
Cohesion: 0.06
Nodes (38): Authenticated Enterprise App Shell & Five-Module Page Patterns, Reusable Component Library, 13-Page Figma Structure & Prototype Flows A–G, Public Website Sitemap & 9-Section Editorial Homepage, Responsive Breakpoints (320px–1440px+) & Accessibility Standards, Design System & Interaction Specification (design.md v1.0), Design Tokens (Color Palettes, Module Accents, Inter/Manrope Typography, Spacing & Radii), Canonical Role Set U1–U9, PRD-First Change Control & Feature/MVP Definition of Done (+30 more)

### Community 5 - "DFD Logical Data Flows"
Cohesion: 0.12
Nodes (48): Async Background Worker Queue (Import, Forecast, MRP, Report Export), BOM Explosion & MRP Net Requirement Engine (P7.4-P7.6), D10 Logistics & Fulfillment Store, D11 Workflow, Approvals, Audit & Notifications Store, D1 Identity, Roles, Permissions & Sessions, D2 Source Governance & Import Staging, D3 Toyota Public Actuals & Public Aggregates, D4 Industry Benchmarks (OICA) (+40 more)

### Community 6 - "ADRs, Audits & User Flows"
Cohesion: 0.06
Nodes (30): Comprehensive SCM Nexus Audit Report (Dec 2026), Eleven Cross-Module Invariants Audit Matrix, Exit Gates A-E Readiness Evaluation, Priority 1-3 Audit Remediation Recommendations, Mockup-to-Production Blueprint, Read-Only, Backend-Only & 3-Wave Rollout Backlog, Simulation Stubs & Workflow Bypass Remediation, Static UI, Hardcoded Dropdowns & Consolidated Sub-Route Gaps (+22 more)

### Community 7 - "Complete Functional Flowchart"
Cohesion: 0.08
Nodes (38): System Administration and Master Data Governance, Finished-Goods Allocation and Reservation, Central Approval Inbox and Notifications, Audit Log and End-to-End Traceability, Authentication and Session Lifecycle, BOM Management, MRP Runs and Material Shortages, Data & Sources, Import Center, Lineage Explorer and Parameter Catalog, Synthetic Dealer Orders (+30 more)

### Community 8 - "Docker Compose Deployment"
Cohesion: 0.06
Nodes (37): build, container_name, depends_on, environment, healthcheck, ports, volumes, postgres (+29 more)

### Community 9 - "Auth, RBAC & Session Middleware"
Cohesion: 0.12
Nodes (27): verifyPassword(), asyncHandler(), createApiRouter(), getActor(), getReqId(), ok(), buildAuthMiddleware(), requireAuth() (+19 more)

### Community 10 - "Dev Dependencies & Tooling"
Cohesion: 0.12
Nodes (23): devDependencies, autoprefixer@^10.4.21, esbuild@^0.27.0, tailwindcss@^4.3.3, tsx@^4.21.0, @types/express@^4.17.21, @types/node@^22.14.0, @types/react@^19.3.0 (+15 more)

### Community 11 - "Runtime Package Dependencies"
Cohesion: 0.08
Nodes (24): dependencies, express@^4.21.2, gsap@^3.15.1, lenis@^1.3.30, lucide-react@^0.546.0, nodemailer@^10.6.4, pg@^8.23.1, react@^19.0.1 (+16 more)

### Community 12 - "Toyota Excel Workbook Parser"
Cohesion: 0.15
Nodes (21): cleanCountryLabel(), detailScopeSlug(), extractWorkbookNotes(), extractWorkbookRows(), getToyotaSectionMarker(), hasVisibleLabel(), LEGACY_TOYOTA_SHEET_MAP, mapToyotaRegion() (+13 more)

### Community 13 - "REST API & Architecture Spec"
Cohesion: 0.14
Nodes (17): M1 Demand & Dynamic CRUD Endpoints (/demand/*), Approvals, Reports, Data Governance & Admin Endpoints, M4 Inventory & Warehouse Endpoints (/inventory/*), M5 Logistics & Fulfillment Endpoints (/logistics/*), M2 Procurement & Supplier Portal Endpoints (/procurement/*, /supplier-portal/*), M3 Production & MRP Endpoints (/production/*), REST API Reference (/api/v1 — 161 Routes), ARCHITECTURE.md System Architecture Specification (+9 more)

### Community 14 - "Supply Chain Domain Rules"
Cohesion: 0.15
Nodes (20): addMonths(), ALLOWED_TRACKING_NEXT, assertDemandPlanTransition(), assertValidTrackingTransition(), calculateDaysOfSupply(), calculateForecastAccuracy(), calculateMrpOrderGuidance(), calculatePoValuation() (+12 more)

### Community 15 - "Database Seeding & Permissions"
Cohesion: 0.18
Nodes (16): ensureProductionAdmin(), ensureV2SeedExtensions(), generateMonthlySeries(), getDemoSeedPassword(), hashPassword(), PERMISSIONS, ProductionAdmin, PUBLIC_SUPPLIER_AGGREGATES (+8 more)

### Community 16 - "TypeScript Compiler Configuration"
Cohesion: 0.11
Nodes (17): compilerOptions, allowImportingTsExtensions, allowJs, experimentalDecorators, isolatedModules, jsx, lib, module (+9 more)

### Community 17 - "Requirements & Spec Governance"
Cohesion: 0.17
Nodes (9): 19 Minimum End-to-End Verification Scenarios, AI-AGENTS.md Engineering Instructions, Legacy Target Stack (Next.js App Router + FastAPI + Alembic + Celery/Redis), BUILD-BASELINE.md Build Baseline & Reconciliation, Documentation Consistency Audit Report, PRD 67 Functional Requirement Priority Parity (56 P0, 11 P1, 0 P2), Functional Requirements Catalogue (67 FRs: FR-PLT to FR-WF), Non-Functional Requirements (NFR-01 to NFR-15) (+1 more)

### Community 18 - "Domain Glossary & DB Invariants"
Cohesion: 0.14
Nodes (9): Versioned Schema Migrations (001–005), MRP Netting, Available Stock & Days-of-Supply Formulas, Allocation Plan, Route Scenario, Shipment & POD, BOM & Material Requirements Planning (MRP), Forecast Run (Seasonal Naive / MA / SES), GRN, GI, ROP, DOS & Dealer Stock Swap, PR, PO & Supplier Catalog Eligibility, Supplier Assessment & Corrective Action Request (CAR) (+1 more)

### Community 19 - "OICA Excel Workbook Parser"
Cohesion: 0.22
Nodes (8): xlsx@^0.18.5, xlsx, extractOicaWorkbookRows(), numericValue(), OicaPeriodColumn, parseOicaMatrix(), textValue(), ParsedWorkbookRow

### Community 20 - "Supabase Client & File Storage"
Cohesion: 0.29
Nodes (10): getSupabaseServiceClient(), getSupabaseStatus(), probeSupabaseConnection(), SupabaseRuntimeStatus, ALLOWED_MIME_BY_EXT, assertEntityUploadOrReadAccess(), detectMagicMime(), downloadAttachment() (+2 more)

### Community 21 - "Schema Reference & SPA Shell"
Cohesion: 0.20
Nodes (7): Logical Data Stores (D1–D11), D11 Workflow, Jobs, Attachments & Document Sequences Tables, D6–D10 Operational Tables (Demand, Procurement, Production, Inventory, Logistics), Database Schema Reference v5 (78 PG / 79 SQLite Tables), Google Fonts Typography (DM Sans, Manrope, Plus Jakarta Sans, JetBrains Mono), index.html SPA Root Shell, /src/main.tsx Client Bootstrap Script

### Community 22 - "Vite Build & Tailwind Config"
Cohesion: 0.20
Nodes (6): @tailwindcss/vite@^4.3.3, vite@^8.3.0, @vitejs/plugin-react@^6.1.1, @tailwindcss/vite, vite, @vitejs/plugin-react

### Community 23 - "Data Provenance & Lineage Model"
Cohesion: 0.25
Nodes (7): D1–D5 Core Tables (Identity, Source Governance, Public Facts, OICA, Master), Provenance Envelope & Cross-Module Event Envelope, Case Reference (CASE_REFERENCE), Data Lineage, Industry Benchmark (INDUSTRY_CONTEXT), Certified Public Fact (REAL_PUBLIC), Operational Entry (SYNTHETIC / USER-INPUT)

### Community 24 - "NPM Workspace Scripts"
Cohesion: 0.22
Nodes (9): scripts, build, build:server, clean, dev, lint, preview, start (+1 more)

### Community 25 - "App Navigation & Role Routing"
Cohesion: 0.25
Nodes (4): Canonical Actor IDs (U1–U9) & Role Dashboards, Canonical Route Map (Public, /app/*, /supplier/*), APP-FLOW.md Canonical Navigation & Interaction Map, RBAC 8-Role Model & Scoped Demo Accounts

### Community 26 - "Hero 3D Supply Chain Visual"
Cohesion: 0.50
Nodes (7): Blue Air Freight Cargo Plane, Central Blue Cargo Freight Truck, Glowing Connected Logistics Route Network, 3D Isometric Supply Chain Hero Illustration, Multimodal Supply Chain Orchestration Visual Metaphor, Floating Parcel Package Cube, Stacked Intermodal Shipping Container Clusters

### Community 27 - "Frontend Supabase Client Config"
Cohesion: 0.29
Nodes (4): @supabase/supabase-js@^2.120.0, @supabase/supabase-js, supabasePublishableKey, supabaseUrl

### Community 28 - "M3 Production 3D Card Visual"
Cohesion: 0.43
Nodes (6): Production Conveyor Belt Output Chute, Sawtooth-Roof Manufacturing Facility, Factory Loading Dock and Delivery Vehicle, M3 Production Supply Chain Module, M3 Production 3D Factory Card Illustration, Twin Industrial Smokestacks with Gold Accent Rings

### Community 29 - "M5 Logistics 3D Card Visual"
Cohesion: 0.48
Nodes (5): Blue 3D Box Delivery Truck, Cream Rounded Isometric Base Platform, Gold-Rimmed White Map Location Pin, M5 Logistics 3D Card Illustration, Logistics and Real-Time Shipment Tracking

### Community 30 - "M1 Demand 3D Card Visual"
Cohesion: 0.53
Nodes (5): Five-Step Isometric Ascending Bar Chart, Module 1 Demand Forecasting Feature Card, Curved Upward Growth Trajectory with Terminal Sphere, M1 Demand Forecasting 3D Card Icon, Golden Yellow Peak Highlight Bar

### Community 31 - "M4 Inventory 3D Card Visual"
Cohesion: 0.47
Nodes (5): Shipping Handling Symbols (Up, Fragile, Keep Dry), Module 4 Inventory Management Feature Card Visual, M4 Inventory 3D Card Illustration, Stacked Blue and Amber Cargo Crates and Boxes, Wooden Shipping Pallet

### Community 32 - "M2 Procurement 3D Card Visual"
Cohesion: 0.70
Nodes (4): M2 Procurement 3D Card Illustration, M2 Verified Procurement and Supply Assurance, Isometric 3D Blue Shipping Container, Floating 3D Shield with White Checkmark

### Community 33 - "Multer File Upload Dependency"
Cohesion: 0.33
Nodes (4): multer@^2.5.0, @types/multer@^2.3.0, multer, @types/multer

## Ambiguous Edges - Review These
- `Legacy Target Stack (Next.js App Router + FastAPI + Alembic + Celery/Redis)` → `TypeScript Modular Monolith (Express + React 19 / Vite 8)`  [AMBIGUOUS]
  docs/AI-AGENTS.md · relation: conceptually_related_to
- `Auth Session Cookie, Bearer, X-CSRF-Token & Rate-Limiting Contract` → `Authentication Flow, Shared Shell & Universal Page States`  [AMBIGUOUS]
  docs/API-REFERENCE.md · relation: conceptually_related_to
- `Modular Monolith Architecture (Next.js + FastAPI + PostgreSQL + Celery/Redis)` → `Express Backend RBAC, Region/Supplier Scope & Automated Verification (server/api.test.ts)`  [AMBIGUOUS]
  docs/USER-GUIDE-AND-DEMO.md · relation: conceptually_related_to
- `P6 Supplier Collaboration & Procurement` → `D6 Demand Management Store`  [AMBIGUOUS]
  docs/SCM_Nexus_DFD_Level_0_1_2.md · relation: shares_data_with

## Knowledge Gaps
- **37 isolated node(s):** `Operational Entry (SYNTHETIC / USER-INPUT)`, `Case Reference (CASE_REFERENCE)`, `WAPE & Forecast Bias`, `TOSS Recommendation`, `Supplier Assessment & Corrective Action Request (CAR)` (+32 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 215 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `React Frontend Pages & UI` to `Dev Dependencies & Tooling`, `Runtime Package Dependencies`?**
  _High betweenness centrality (0.066) - this node is a cross-community bridge._
- **What connects `Operational Entry (SYNTHETIC / USER-INPUT)`, `Case Reference (CASE_REFERENCE)`, `WAPE & Forecast Bias` to the rest of the system?**
  _37 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Backend Services & Database Layer` be split into smaller, more focused modules?**
  _Cohesion score 0.06237816764132553 - nodes in this community are weakly interconnected._
- **Why does `express` connect `Runtime Package Dependencies` to `API Routes & Zod Validation`, `Auth, RBAC & Session Middleware`, `Dev Dependencies & Tooling`, `Server Entry & Supabase Scripts`?**
  _High betweenness centrality (0.048) - this node is a cross-community bridge._
- **Should `React Frontend Pages & UI` be split into smaller, more focused modules?**
  _Cohesion score 0.05561483899315799 - nodes in this community are weakly interconnected._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `Legacy Target Stack (Next.js App Router + FastAPI + Alembic + Celery/Redis)` and `TypeScript Modular Monolith (Express + React 19 / Vite 8)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **What is the exact relationship between `Auth Session Cookie, Bearer, X-CSRF-Token & Rate-Limiting Contract` and `Authentication Flow, Shared Shell & Universal Page States`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._