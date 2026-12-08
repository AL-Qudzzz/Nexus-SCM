# Bug Register — Production Hardening Status

| Bug ID | Severity | Location | Description | Resolution Status |
| --- | --- | --- | --- | --- |
| BUG-001 | Critical | `server/services/productionService.ts` | `ISSUE_MATERIALS` could trigger repeatedly on `IN_PROGRESS` orders. | **FIXED** — Tracked in `production_order_material_issues` + `materials_issued_at`, returning `409 MATERIALS_ALREADY_ISSUED`. |
| BUG-002 | High | `server/services/demandService.ts` | `REVISE` Demand Plan set `REVISED` without cloning an editable `DRAFT` v+1. | **FIXED** — Clones `DRAFT` v+1 with `parent_plan_id` and full lines. |
| BUG-003 | High | `server/services/inventoryService.ts` | Stock transfers bypassed approval workflow and could dispatch unapproved. | **FIXED** — Enforces `DRAFT -> REQUESTED -> APPROVED -> IN_TRANSIT -> RECEIVED | CANCELLED`. |
| BUG-004 | High | `server/services/logisticsService.ts` | Allocations self-approved directly into `RESERVED`. | **FIXED** — Supports `ALLOCATION_PLAN` approval queue and reservation release on reject/cancel. |
| BUG-005 | High | `server/services/procurementService.ts` | PO creation skipped `supplier_parts_demo.is_eligible = 1`. | **FIXED** — Rejects ineligible supplier-part pairs with `409 INELIGIBLE_SUPPLIER_PART`. |
| BUG-006 | High | `server/services/scopePolicy.ts` | `users.region_scope` & supplier scope unchecked across mutations/reads. | **FIXED** — Centralized regional/supplier/factory/warehouse policy guard returning `403`. |
| BUG-007 | Medium | `server/services/governanceService.ts` | `/overview` exposed `recentAudit` to roles without `audit.read`. | **FIXED** — Gated on `audit.read`/`admin.users` and role-scoped attention queues. |
| BUG-008 | Medium | `src/pages/OverviewAndGovernancePages.tsx` | Admin user form hardcoded supplier options and lacked `regionScope`. | **FIXED** — Dynamic master-data dropdowns and full `regionScope` support. |
| BUG-009 | Medium | `src/pages/InventoryPages.tsx` | Transfer form lacked finished goods selection. | **FIXED** — Supports `PART` and `FINISHED_GOOD` transfers plus Warehouse Master view. |
| BUG-010 | Medium | `src/components/ui/EntityExtensions.tsx`, `SupplierPortalPages.tsx`, `LogisticsPages.tsx` | Evidence relied on static text instead of real file uploads. | **FIXED** — Real multipart upload/download via `AttachmentsPanel` and `storageService.ts`. |
| BUG-011 | Medium | `src/lib/format.ts` | Legacy provenance text deviated from PRD §9.1/§12.2 tokens. | **FIXED** — Strictly renders `PUBLIC DATA`, `CASE REFERENCE`, `SIMULATED`, `INDUSTRY BENCHMARK`. |
| BUG-012 | Medium | `server/services/inventoryService.ts`, `server/services/productionService.ts`, `server/db/seed.ts` | Standalone GI UI purposes (`SCRAP`/`SAMPLE`/`MAINTENANCE`) violated DB check, `RESUME` after `START` dropped to `RELEASED`, and `data_lineage` seed omitted `source_document_code`. | **FIXED** — Normalized standalone GI operational reasons, fixed `RESUME` check against prior execution events, fixed `data_lineage` seed params, and updated `InventoryPages.tsx` toast to `issue_number`. |
