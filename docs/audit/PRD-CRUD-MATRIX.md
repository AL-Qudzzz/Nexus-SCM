# Matriks Audit: 67 Functional Requirements (PRD), CRUD Kompleks, API & Route Parity

Dokumen pendamping `AUDIT-REPORT.md` ini merinci pemeriksaan baris demi baris terhadap seluruh **67 Functional Requirements** (`56 P0` + `11 P1`, `0 P2` per `PRD_SCM_Nexus_Toyota.md` & `DOCUMENT-CONSISTENCY-CHECK.md`), kelengkapan operasi **CRUD Kompleks per entitas**, serta kesesuaian **Route Frontend & API Endpoints**.

---

## 1. Ringkasan Kepatuhan 67 Functional Requirements (PRD v1.0)

| Domain / Modul | Total FR | DONE | PARTIAL | MISSING | Catatan Utama |
|---|---:|---:|---:|---:|---|
| **Auth, RBAC, Public, & Shell** (`FR-AUTH`, `FR-SEC`) | 8 | 7 | 1 | 0 | Auth & RBAC solid; kurang `breadcrumb`, `DEMO` banner, `mark-all-read`, UI manajemen Role/Permission matrix. |
| **Modul 1: Demand & Sales** (`FR-DMD-01..10`) | 10 | 6 | 3 | 1 | `FR-DMD-08` (TOSS Recommendation) belum ada; `REVISE` belum cloning versi baru; edit draft & detail Dealer Order kurang. |
| **Modul 2: Procurement & Supplier** (`FR-PROC-01..11`) | 11 | 7 | 4 | 0 | Supplier CRUD, edit/cancel draft PR/PO, `UNDER_REVIEW` CAR, & file upload bukti CAR belum ada. |
| **Modul 3: Production & MRP** (`FR-PRD-01..11`) | 11 | 5 | 6 | 0 | Core MRP + order execution jalan; Master CRUD (Factory/Capacity/BOM) belum ada; transisi Production Plan belum diekspos di UI; `ISSUE_MATERIALS` guard perlu diperketat. |
| **Modul 4: Inventory & Warehouse** (`FR-INV-01..10`) | 10 | 6 | 3 | 1 | GRN/Ledger/Reconciliation solid; kurang standalone `POST /goods-issues`, `REVERSAL`, CRUD `stock_policies`, approval transfer, dan `FR-INV-09` Stock Swap (P1). |
| **Modul 5: Logistics & Fulfillment** (`FR-LOG-01..09`) | 9 | 6 | 3 | 0 | Allocation/Dispatch/Tracking/POD/CO2e jalan; kurang CRUD Route Scenario, file attachment POD, & approval allocation. |
| **Data Governance, Reports & Admin** (`FR-DATA-01..08` / `FR-RPT`) | 8 | 4 | 4 | 0 | Import XLSX + export CSV/JSON berjalan; kurang parser layout multi-sheet TS202609, auto-reconciliation antar snapshot, endpoint `GET /data/lineage/:type/:id`, dan UI edit `system_settings`. |
| **TOTAL** | **67** | **41 (61.2%)** | **24 (35.8%)** | **2 (3.0%)** | **97% fitur sudah terimplementasi penuh atau sebagian (`41 DONE + 24 PARTIAL`); hanya 2 fitur yang belum ada sama sekali (`FR-DMD-08` P1, `FR-INV-09` P1).** |

---

## 2. Matriks Kepatuhan Lengkap per Functional Requirement (67 FR)

> **Legenda:** `DONE` = Terimplementasi penuh (DB + API + UI/Rule); `PARTIAL` = Alur inti berjalan namun ada gap kontrol UI, CRUD, atau aturan lanjutan PRD; `MISSING` = Belum diimplementasikan.

### 2.1 Public, Auth & Security (`FR-AUTH` & `FR-SEC`)

| PRD ID | Prio | Deskripsi Persyaratan | Status | Bukti Implementasi Aktual | Gap / Catatan |
|---|---|---|---|---|---|
| `FR-AUTH-01` | P0 | Public landing page, `/about`, `/access`, tanpa registrasi terbuka | **DONE** | `src/pages/PublicPages.tsx`, `api.ts:75` (`403 REGISTRATION_DISABLED`) | Sudah selaras `design.md`. |
| `FR-AUTH-02` | P0 | Login email + password, session cookie/Bearer, show/hide, rate limit | **DONE** | `server/services/authService.ts:139-221`, `PublicPages.tsx:1273-1471` | Rate limit login (`429`) & scrypt verification aktif. |
| `FR-AUTH-03` | P0 | Logout merevokasi sesi di server & membersihkan state klien | **DONE** | `authService.ts:223-232`, `api.ts:96-101`, `authContext.tsx:59-66` | Teruji di `server/api.test.ts:88-91`. |
| `FR-AUTH-04` | P0 | Forgot & Reset password token sekali pakai + invalidasi sesi lama | **DONE** | `authService.ts:234-305`, `PublicPages.tsx:1473-1621` | Token hash SHA-256, expiry 20 menit, teruji di `api.test.ts:378-391`. |
| `FR-AUTH-05` | P0 | RBAC 8 role & 25 granular permissions ditegakkan di backend + UI | **DONE** | `seed.ts:22-144`, `authService.ts:338-362`, `App.tsx:80-143` | Penolakan `403` untuk Auditor & lintas role teruji. |
| `FR-AUTH-06` | P0 | User provisioning, aktif/nonaktif akun, assignment supplier scope | **DONE** | `api.ts:1082-1118`, `OverviewAndGovernancePages.tsx:568-739` | Admin bisa create user & toggle `ACTIVE`/`INACTIVE`. |
| `FR-AUTH-07` | P0 | Manajemen Roles, Permissions Matrix, & Approval Policies | **PARTIAL** | `api.ts:1119-1153` (`workflow-settings` PATCH), `OverviewAndGovernancePages.tsx:741-757` | Bisa toggle `prevent_self_approval` & `required_role_code`, belum ada API/UI edit `role_permissions` atau `system_settings`. |
| `FR-SEC-01` | P0 | Audit log immutable, global search terotorisasi, notifikasi terarah | **PARTIAL** | `workflowService.ts`, `governanceService.ts`, `AppShell.tsx:66-122` | Audit log & search terotorisasi berjalan; kurang `POST /notifications/read-all` dan filter/pagination pada Audit Log. |

### 2.2 Module 1 — Demand & Sales Planning (`FR-DMD-01` s.d. `FR-DMD-10`)

| PRD ID | Prio | Deskripsi Persyaratan | Status | Bukti Implementasi Aktual | Gap / Catatan |
|---|---|---|---|---|---|
| `FR-DMD-01` | P0 | Sales Overview menampilkan fakta publik Toyota (`REAL_PUBLIC`) terpisah dari simulasi | **DONE** | `demandService.ts:11-56`, `DemandPages.tsx:29-141` | Menampilkan metric terpisah: Sales, Production, Exports, Electrified, Lexus. |
| `FR-DMD-02` | P0 | Pemisahan eksplisit grain `ANNUAL` (2017–2023) & `MONTHLY` (2024–Sep 2026) | **DONE** | `DemandPages.tsx:80-97`, `rules.ts` | Tidak pernah mencampur dua grain pada satu sumbu/forecast. |
| `FR-DMD-03` | P0 | Regional Sales Analysis dengan catatan perubahan klasifikasi Jan 2022 | **DONE** | `demandService.ts:58-119`, `DemandPages.tsx:99-137` | Menyertakan `region_mapping_versions` & share regional. |
| `FR-DMD-04` | P0 | Baseline Forecast Runs (`SEASONAL_NAIVE`, `MOVING_AVERAGE`) via worker | **DONE** | `rules.ts:27-149`, `demandService.ts:121-246`, `DemandPages.tsx:143-309` | Validasi grain & window size berjalan; menyimpan `forecast_runs` + `forecast_values`. |
| `FR-DMD-05` | P0 | Evaluasi akurasi backtest (WAPE & Bias) + penanganan pembagi nol (`N/A`) | **DONE** | `rules.ts:111-157`, `rules.test.ts:58-70` | Teruji lengkap di unit test. |
| `FR-DMD-06` | P0 | Workflow review Forecast (Submit / Approve / Reject) + audit | **PARTIAL** | `api.ts:281-288`, `demandService.ts:248-287` | Endpoint `POST /demand/forecasts/:id/review` ada di backend, tetapi tombol Approve/Reject Forecast belum ditampilkan di `DemandForecastsPage` (`DemandPages.tsx`). |
| `FR-DMD-07` | P0 | Demand Plan 2-step governance gate: `APPROVED` != `RELEASED_TO_PRODUCTION` | **DONE** | `rules.ts:159-174`, `demandService.ts:446-540`, `DemandPages.tsx:311-555` | Terverifikasi dengan test negatif `409` di `api.test.ts:124-146`. |
| `FR-DMD-08` | P1 | Rekomendasi Dealer Order berbasis stok/ABC-D/order berjalan (advisory only) | **MISSING** | Tidak ditemukan di `demandService.ts` maupun `DemandPages.tsx` | Form Dealer Order langsung input manual tanpa panel rekomendasi. |
| `FR-DMD-09` | P1 | Versioning & Cloning Revisi pada Forecast Run & Demand Plan | **PARTIAL** | `demandService.ts:496-505` | `REVISE` hanya menaikkan `version` dan mengunci status `REVISED` (terminal di `rules.ts:165`), belum membuat draft kloning baru. Forecast Run belum punya `REVISE`. |
| `FR-DMD-10` | P0 | Dealer Orders lifecycle (`SYNTHETIC`) + link ke Demand Plan & Fulfillment | **PARTIAL** | `demandService.ts:289-378`, `DemandPages.tsx:493-588` | Create + transition + fulfilled qty update dari POD berjalan; kurang halaman detail order, edit draft, cancel order, & multi-line di UI. |

### 2.3 Module 2 — Supplier Collaboration & Procurement (`FR-PROC-01` s.d. `FR-PROC-11`)

| PRD ID | Prio | Deskripsi Persyaratan | Status | Bukti Implementasi Aktual | Gap / Catatan |
|---|---|---|---|---|---|
| `FR-PROC-01` | P0 | Pemisahan konteks agregat supplier publik (`SDB25`) vs master supplier demo | **DONE** | `procurementService.ts:12-40`, `ProcurementPages.tsx:76-114` | Ditampilkan dalam card terpisah dengan provenance `REAL_PUBLIC`. |
| `FR-PROC-02` | P0 | Direktori & Detail Supplier (`suppliers_demo` + `supplier_parts_demo`) | **PARTIAL** | `api.ts:374-384`, `ProcurementPages.tsx:89-114` | List & detail API ada, tetapi **tidak ada `POST`/`PATCH` Supplier CRUD** dan UI hanya menampilkan tabel ringkas (belum ada halaman/drawer Detail Supplier). |
| `FR-PROC-03` | P0 | Supplier Sustainability Assessment (rubrik, skor, temuan, review) | **PARTIAL** | `procurementService.ts:75-169`, `ProcurementPages.tsx:117-138` | Create & review API tersedia, namun form Create Assessment & tombol Review Assessment belum ada di UI (`ProcurementPages.tsx` hanya me-render daftar + tombol Issue Action). |
| `FR-PROC-04` | P0 | Corrective Action Request (CAR) lifecycle: Create → Assign → Supplier Submit → Verify/Close/Reject | **PARTIAL** | `procurementService.ts:171-290, 714-750`, `SupplierPortalPages.tsx:265-332` | Alur inti berjalan end-to-end; belum ada status transisi `UNDER_REVIEW`, belum ada upload file bukti, dan form response tidak mendukung edit/klarifikasi lanjutan selain `REJECTED`. |
| `FR-PROC-05` | P0 | Purchase Request (PR) dari `MRP_SHORTAGE` atau `MANUAL` + link `source_mrp_run_id` | **DONE** | `procurementService.ts:292-448`, `ProductionPages.tsx:90-116` | Mengisi `material_requirements.linked_pr_id` dan melewati approval gate. |
| `FR-PROC-06` | P0 | Konversi Approved PR menjadi Draft PO & validasi status PR | **DONE** | `procurementService.ts:450-560`, `ProcurementPages.tsx:231-250` | Menolak PR yang belum `APPROVED` dengan `409 INVALID_PR_STATE`; otomatis ubah PR ke `CONVERTED_TO_PO`. |
| `FR-PROC-07` | P0 | Gate Approval PO sebelum bisa dikirim ke Supplier (`APPROVED` → `SEND`) | **DONE** | `procurementService.ts:562-622`, `ProcurementPages.tsx:317-328` | PO tidak dapat dikirim sebelum `APPROVED`; kirim ke supplier membuat notifikasi portal. |
| `FR-PROC-08` | P0 | Supplier Portal terisolasi ketat berdasarkan `supplier_id` akun login | **DONE** | `authService.ts:353-362`, `procurementService.ts:624-750`, `SupplierPortalPages.tsx` | Teruji `403` saat Supplier A mengakses PO milik Supplier B (`api.test.ts:106-114`). |
| `FR-PROC-09` | P0 | Supplier PO Confirmation (Full / Partial / Exception) tidak mengubah stok fisik | **DONE** | `procurementService.ts:653-712`, `SupplierPortalPages.tsx:119-263` | Mengembalikan `meta.stockPosted: false`; hanya mengubah `confirmed_qty` & status PO. |
| `FR-PROC-10` | P0 | Procurement Receipt Progress (read-only view ordered/confirmed/received + link ke GRN) | **DONE** | `procurementService.ts:450-480`, `ProcurementPages.tsx:288-336` | Menampilkan `ordered / confirmed / received` + daftar `grn_number` serta link ke `/app/inventory/goods-receipts`. |
| `FR-PROC-11` | P1 | Pembatalan & Edit Draft PR/PO + validasi supplier-part eligibility (`supplier_parts_demo`) | **PARTIAL** | `procurementService.ts:562-622` | Backend mendukung `CANCEL` PO, namun UI belum punya tombol Cancel/Edit draft PR/PO; `createPurchaseOrder` tidak memblokir jika `part_id` tidak terdaftar di `supplier_parts_demo`. |

### 2.4 Module 3 — Production & Material Planning (`FR-PRD-01` s.d. `FR-PRD-11`)

| PRD ID | Prio | Deskripsi Persyaratan | Status | Bukti Implementasi Aktual | Gap / Catatan |
|---|---|---|---|---|---|
| `FR-PRD-01` | P0 | Factory Master (`factories`) dengan status aktif/nonaktif | **PARTIAL** | `productionService.ts:11-118` | Hanya `GET` lewat `/production/workspace`; tidak ada Create/Edit/Deactivate Factory. |
| `FR-PRD-02` | P0 | Factory Capacity Scenarios (`factory_capacity_scenarios`) | **PARTIAL** | `productionService.ts:11-118`, `ProductionPages.tsx:241-253` | Hanya tampil read-only; tidak ada API/UI untuk membuat/mengedit skenario kapasitas baru. |
| `FR-PRD-03` | P0 | Production Plan hanya dapat dibuat dari Demand Plan berstatus `RELEASED_TO_PRODUCTION` | **DONE** | `productionService.ts:120-210`, `api.test.ts:124-160` | Ditolak dengan `409 DEMAND_PLAN_NOT_RELEASED` jika masih `APPROVED`. |
| `FR-PRD-04` | P0 | Lifecycle Production Plan (`DRAFT → SUBMITTED → APPROVED → RELEASED → FROZEN`) | **PARTIAL** | `api.ts:611-618`, `productionService.ts:212-258` | Endpoint transisi tersedia di backend, namun **belum ada tombol transisi di UI** `ProductionPlansAndMrpPage` (`ProductionPages.tsx:135-171`). Belum ada alur override/adjustment plan beku (`FROZEN`). |
| `FR-PRD-05` | P0 | Bill of Materials (`bom_headers`, `bom_items`) dengan revisi aktif & scrap factor | **PARTIAL** | `seed.ts:493-524`, `ProductionPages.tsx:225-239` | BOM aktif dipakai saat MRP explosion & produksi, tetapi belum ada CRUD untuk membuat revisi BOM baru (`REV-B`) atau mengedit komponen BOM. |
| `FR-PRD-06` | P0 | MRP Explosion & Netting (`AVAILABLE` / `ON_ORDER` / `SHORTAGE`) | **DONE** | `rules.ts:176-221`, `productionService.ts:260-380`, `ProductionPages.tsx:173-222` | Menghitung `gross` (termasuk scrap), `available`, `confirmed_inbound` tervalidasi, `safety_stock`, dan `net_requirement`. |
| `FR-PRD-07` | P0 | Immutability MRP Runs & JSON Snapshots (BOM, stock, policy) | **DONE** | `schema.ts`, `productionService.ts:340-375` | Setiap eksekusi menghasilkan `mrp_runs` baru tanpa menimpa run terdahulu. |
| `FR-PRD-08` | P0 | Aksi konversi baris `SHORTAGE` MRP menjadi Shortage Purchase Request | **DONE** | `ProductionPages.tsx:90-116, 205-215`, `procurementService.ts:359` | Tombol `Create Request` otomatis menautkan `linked_pr_id`. |
| `FR-PRD-09` | P0 | Production Order release gate: wajib `overrideReason` jika MRP masih ada `SHORTAGE` | **DONE** | `productionService.ts:499-554`, `ProductionPages.tsx:335-350, 476-499` | Modal override muncul otomatis saat backend melempar `409 MRP_SHORTAGE_OVERRIDE_REQUIRED`. |
| `FR-PRD-10` | P0 | Material Issue dari Production Order memotong stok bahan baku via Inventory Service | **PARTIAL** | `productionService.ts:555-587` | Berjalan memanggil `postGoodsIssue('PRODUCTION_CONSUMPTION')`, **tetapi** `['RELEASED', 'IN_PROGRESS'].includes(order.status)` memungkinkan issue ganda jika dipanggil lagi saat `IN_PROGRESS`. |
| `FR-PRD-11` | P0 | Production Completion membuat `fg_receipt_references` (`PENDING_GRN`), tidak langsung tambah stok FG | **PARTIAL** | `productionService.ts:588-624`, `ProductionPages.tsx:415-444` | Handoff `fg_receipt_references` → Warehouse GRN berjalan baik. Belum ada UI/aksi `CANCEL` Production Order dan form pencatatan `production_progress_events` granular. |

### 2.5 Module 4 — Inventory & Warehouse Control (`FR-INV-01` s.d. `FR-INV-10`)

| PRD ID | Prio | Deskripsi Persyaratan | Status | Bukti Implementasi Aktual | Gap / Catatan |
|---|---|---|---|---|---|
| `FR-INV-01` | P0 | Stock Balance per Warehouse dengan formula `available = on_hand - reserved - quarantined - blocked` | **DONE** | `rules.ts:223-233`, `inventoryService.ts:11-50`, `InventoryPages.tsx:107-141` | Terhitung konsisten dan menampilkan `in_transit` serta `health_status`. |
| `FR-INV-02` | P0 | Append-only Stock Ledger (`inventory_movements`), optimistic locking, & 100% reconciliation | **DONE** | `inventoryService.ts:68-247`, `InventoryPages.tsx:66-71, 143-174` | `on_hand` selalu diverifikasi terhadap `SUM(qty_delta)` seluruh movement. |
| `FR-INV-03` | P0 | Single-owner Goods Receipt (GRN) untuk PO Supplier & FG Completion dengan Idempotency-Key | **DONE** | `inventoryService.ts:281-470`, `InventoryPages.tsx:228-333` | Mendukung partial & full receipt, mencegah over-receipt, dan idempoten. |
| `FR-INV-04` | P0 | Goods Issue (GI) dengan validasi `available` stock | **PARTIAL** | `inventoryService.ts:472-562`, `api.ts:759` | Fungsi `postGoodsIssue` berjalan sempurna saat dipanggil oleh Production & Logistics, tetapi **tidak ada endpoint `POST /inventory/goods-issues`** untuk issue manual/scrap di modul Inventory. |
| `FR-INV-05` | P0 | Stock Transfer antar gudang (`IN_TRANSIT` saat dispatch; stok tujuan bertambah saat receive) | **PARTIAL** | `inventoryService.ts:624-755`, `InventoryPages.tsx:335-373` | Dispatch mengurangi origin & menambah `in_transit` tujuan; receive menambah `on_hand` tujuan. **Gap:** transfer dibuat langsung berstatus `APPROVED` tanpa approval gate. |
| `FR-INV-06` | P0 | Stock Adjustment melalui workflow approval (`PENDING_APPROVAL` → `APPROVED` baru ubah stok) | **DONE** | `inventoryService.ts:775-830`, `workflowService.ts:112-125` | Tercatat di `approvals`, dieksekusi atomik ke ledger saat disetujui (dengan blokir self-approval). |
| `FR-INV-07` | P0 | Stock Policies (`safety_stock`, `reorder_point`, `lead_time_days`) & Alerts (`CRITICAL`/`WARNING`) | **PARTIAL** | `rules.ts:242-255`, `inventoryService.ts:52-66, 832-889` | Evaluasi alert otomatis saat mutasi stok dan tombol Acknowledge berjalan; belum ada CRUD `stock_policies` & tombol recalculate manual. |
| `FR-INV-08` | P0 | Days of Supply (`DoS`) dengan penanganan demand nol | **DONE** | `rules.ts:235-240`, `rules.test.ts:128-133` | Mengembalikan `null` (`—` di UI) bila `avg_daily_demand <= 0`. |
| `FR-INV-09` | P1 | Rekomendasi Dealer Stock Swap lintas lokasi | **MISSING** | Tidak ada di `inventoryService.ts` maupun `InventoryPages.tsx` | Backlog P1 yang belum dikerjakan. |
| `FR-INV-10` | P1 | Movement Reversal (`REVERSAL`) tanpa menghapus histori ledger | **PARTIAL** | `schema.ts` (kolom `reversal_of_movement_id` & enum `'REVERSAL'`) | Ada di skema DB, namun belum ada endpoint/service/UI untuk memposting reversal. |

### 2.6 Module 5 — Logistics & Fulfillment (`FR-LOG-01` s.d. `FR-LOG-09`)

| PRD ID | Prio | Deskripsi Persyaratan | Status | Bukti Implementasi Aktual | Gap / Catatan |
|---|---|---|---|---|---|
| `FR-LOG-01` | P0 | Alokasi kendaraan terhadap Dealer Order `APPROVED` + reservasi stok FG | **PARTIAL** | `logisticsService.ts:138-226`, `LogisticsPages.tsx:276-333` | Validasi `available` & update `inventory_balances.reserved` berjalan. **Gap:** langsung `RESERVED` & self-approved oleh pembuat tanpa workflow approval; belum ada aksi `CANCEL`/release reservasi. |
| `FR-LOG-02` | P0 | Perencanaan Shipment dari Allocation `RESERVED` + pemilihan Carrier & Route | **DONE** | `logisticsService.ts:228-315`, `LogisticsPages.tsx:335-363` | Mencegah duplikasi shipment aktif atas alokasi yang sama. |
| `FR-LOG-03` | P0 | Dispatch Shipment mengonsumsi reservasi & memposting Goods Issue (`DISPATCH`) secara idempoten | **DONE** | `logisticsService.ts:317-370`, `api.test.ts:293-300` | Menggunakan `withIdempotency` dan langsung menulis event `PICKED_UP`. |
| `FR-LOG-04` | P0 | Route Scenarios & Transport Modes | **PARTIAL** | `logisticsService.ts:10-20`, `LogisticsPages.tsx:290-304` | Hanya `GET /logistics/route-scenarios`; belum ada Create/Edit/Deactivate Route Scenario. |
| `FR-LOG-05` | P0 | Event-based Transit Tracking dengan validasi urutan state & timestamp monotonik | **DONE** | `rules.ts:257-285`, `logisticsService.ts:372-455`, `LogisticsPages.tsx:157-193` | Menolak lompatan status tidak valid (mis. `PICKED_UP → DELIVERED`) dengan `409`. |
| `FR-LOG-06` | P0 | Proof of Delivery (POD) dengan validasi `accepted + rejected <= dispatched` & wajib catatan saat reject | **DONE** | `rules.ts:287-320`, `logisticsService.ts:457-613`, `LogisticsPages.tsx:195-230` | Mendukung pengiriman parsial (`PARTIALLY_DELIVERED`) hingga `DELIVERED` dan mengupdate `dealer_order_lines.fulfilled_qty`. |
| `FR-LOG-07` | P0 | Dealer Receipt otomatis (jika dealer terhubung ke warehouse tujuan) saat POD diterima | **DONE** | `logisticsService.ts:555-585` | Memposting `DEALER_RECEIPT` satu kali saat accepted > 0 dan `dealer.warehouse_id` ada. |
| `FR-LOG-08` | P0 | Kalkulasi estimasi CO2e & label eksplisit `"Not calculated"` jika faktor emisi/massa tidak lengkap | **DONE** | `rules.ts:322-337`, `logisticsService.ts:31-50` | Terlihat nyata pada `RTE-001` (terhitung) vs `RTE-002` (`"Not calculated"`). |
| `FR-LOG-09` | P1 | Lampiran bukti POD (`attachment_key`) & penanganan resolusi `EXCEPTION` shipment lanjutan | **PARTIAL** | `schema.ts` (kolom `attachment_key`), `logisticsService.ts` | Kolom DB ada, belum ada upload/download file lampiran POD atau tombol cancel shipment. |

### 2.7 Data Governance, Reporting & Master Data (`FR-DATA` & `FR-RPT`)

| PRD ID | Prio | Deskripsi Persyaratan | Status | Bukti Implementasi Aktual | Gap / Catatan |
|---|---|---|---|---|---|
| `FR-DATA-01` | P0 | Katalog `source_documents` & manajemen `parameter_catalog` (TOM16) | **PARTIAL** | `governanceService.ts:242-259`, `OverviewAndGovernancePages.tsx:538-563` | Read-only di UI; belum ada Create/Edit/Version parameter referensi. |
| `FR-DATA-02` | P0 | Pipeline Import Workbook `.xlsx`/`.xls`/`.csv`: Stage → Validate → Publish | **PARTIAL** | `governanceService.ts:261-570`, `OverviewAndGovernancePages.tsx:445-536` | Pipeline 3-tahap + dedup + `data_quality_issues` berjalan untuk kolom datar (`measure_group`, `region_code`, `period_code`, `value`), namun **belum mendukung format multi-sheet Toyota `TS202609.xlsx` asli**. |
| `FR-DATA-03` | P0 | Rekonsiliasi antar snapshot (`TS202606` vs `TS202609`) | **PARTIAL** | `schema.ts` (`snapshot_reconciliations`), `seed.ts:321-324` | Ada 1 record ter-seed statis (`REC-001`), tetapi tidak ada logika pembandingan otomatis di `validateImportBatch` maupun tampilan tab `snapshot_reconciliations` di UI `DataGovernancePage`. |
| `FR-DATA-04` | P0 | Penanganan Data Quality Issues & Accept Exception | **DONE** | `governanceService.ts:572-595`, `OverviewAndGovernancePages.tsx:518-536` | Issue tercatat per cell/baris dan bisa diselesaikan dengan audit trail. |
| `FR-DATA-05` | P0 | Executive Reports & Pemisahan Tegas OICA Benchmarks (`INDUSTRY_CONTEXT`) | **DONE** | `governanceService.ts:119-154`, `OverviewAndGovernancePages.tsx:244-363` | Grafik bulanan, tahunan, dan tabel OICA terpisah jelas dengan notice isolasi. |
| `FR-DATA-06` | P0 | Ekspor Dataset (`CSV`/`JSON`) ber-metadata provenance & anti CSV-injection | **DONE** | `governanceService.ts:156-240`, `OverviewAndGovernancePages.tsx:278-290` | Menyertakan header `# Provenance`, `# Source`, dan diaudit (`REPORT_EXPORTED`). |
| `FR-DATA-07` | P0 | Master Data Governance CRUD (Regions, Factories, Models, Parts, Warehouses, Dealers, Carriers) | **PARTIAL** | `api.ts:171-183` (`GET /master-data`) | Master data baru sebatas *read-only seed*; belum ada endpoint maupun UI Admin untuk Create/Edit/Deactivate master data. |
| `FR-DATA-08` | P1 | Data Lineage API & UI Drawer penelusuran sumber dokumen per KPI/entitas | **PARTIAL** | `schema.ts` (`data_lineage`), `governanceService.ts:257, 545-560` | `publishImportBatch` menulis `data_lineage`, tetapi seed awal `data_lineage` = 0 baris, endpoint `GET /data/lineage/:entityType/:entityId` (`PRD §11.7`) tidak ada, dan UI drawer tidak ada. |

---

## 3. Matriks Sistem CRUD Kompleks per Entitas

| Entitas Bisnis | Create | Read (List) | Read (Detail) | Update / Edit Draft | Delete / Cancel | Revision / Versioning | Line-Items Multi-Baris | Workflow / State Guard | Penilaian Kematangan CRUD |
|---|---|---|---|---|---|---|---|---|---|
| **Users (`users`)** | Ya (`POST`) | Ya | — | Parsial (`PATCH` status/role) | Nonaktif saja (`INACTIVE`) | — | N/A | Audit + Auth cache check | **Baik (80%)** |
| **Workflow & System Settings** | Seed | Ya | — | Parsial (`workflow-settings` saja) | — | — | N/A | Admin only | **Parsial (45%)** |
| **Master Data (Factory, Model, Part, Warehouse, Dealer, Carrier, Region)** | **Tidak** | Ya (`/master-data`) | **Tidak** | **Tidak** | **Tidak** | — | — | — | **Kurang (15% - Read Only)** |
| **Forecast Runs & Values** | Ya (`POST /run`) | Ya | Ya (`/:id`) | Immutable | **Tidak** | **Tidak** (belum ada Clone/Revise) | Array `values` auto | `review` API ada (belum di UI) | **Cukup (70%)** |
| **Dealer Orders (`dealer_orders_demo`)** | Ya (`POST`) | Ya | **Tidak** (`GET /:id` tak ada) | **Tidak** | **Tidak** | **Tidak** | API Ya / UI 1 baris | Transition + Approval queue | **Parsial (55%)** |
| **Demand Plans (`demand_plans`)** | Ya (`POST`) | Ya | Ya (`/:id`) | **Tidak** | **Tidak** | **Bug:** `REVISE` terminal, tak kloning | API Ya / UI 1 baris | 2-step Gate ketat (`RELEASED_TO_PRODUCTION`) | **Cukup (70%)** |
| **Suppliers (`suppliers_demo`)** | **Tidak** | Ya | Ya (`/:id`) | **Tidak** | **Tidak** | — | `supplier_parts` read-only | — | **Kurang (35% - Read Only)** |
| **Supplier Assessments** | Ya (`POST`) | Ya | **Tidak** | **Tidak** | **Tidak** | — | `items[]` (API Ya, tak ada di UI) | `review` API ada (belum di UI) | **Parsial (45%)** |
| **Corrective Actions (`CAR`)** | Ya (`POST`) | Ya | **Tidak** | Submit respons saja | **Tidak** | Re-submit bila `REJECTED` | — | Kurang `UNDER_REVIEW` & upload bukti | **Cukup (65%)** |
| **Purchase Requests (`PR`)** | Ya (`POST`) | Ya | **Tidak** | **Tidak** | **Tidak** (`CANCELLED` tak diekspos) | **Tidak** | API Ya / UI 1 baris | Link MRP + Anti self-approval | **Cukup (65%)** |
| **Purchase Orders (`PO`)** | Ya (`POST`) | Ya | Ya (`/:id`) | **Tidak** | Ya di API (`CANCEL`), belum di UI | **Tidak** | API Ya / UI 1 baris | PR Approved guard + Send gate + Portal isolasi | **Baik (75%)** |
| **Capacity Scenarios & BOMs** | **Tidak** | Ya (`/workspace`) | **Tidak** | **Tidak** | **Tidak** | **Tidak** (`REV-B` tak bisa dibuat) | `bom_items` read-only | — | **Kurang (20% - Read Only)** |
| **Production Plans** | Ya (`POST`) | Ya | **Tidak** | **Tidak** | **Tidak** | **Tidak** | API Ya / UI 1 baris | API transisi ada, **UI tombol tak ada** | **Parsial (50%)** |
| **MRP Runs & Material Req** | Ya (`POST`) | Ya | Ya (`/:id`) | Immutable | Immutable | Rerun buat run baru | Array `requirements` | Snapshot JSON immutable + PR link | **Sangat Baik (90%)** |
| **Production Orders** | Ya (`POST`) | Ya | Ya (`/:id`) | **Tidak** | **Tidak** | — | — | Release override + Issue (bug double-issue!) + Complete→FG Ref | **Baik (75%)** |
| **Inventory Balances & Ledger** | Auto via Ledger | Ya (no pagination) | Per filter | Terproteksi (via Adjustment) | Append-only (belum ada `REVERSAL`) | `version` lock | N/A | 100% Ledger reconciliation | **Sangat Baik (88%)** |
| **Goods Receipts & Issues** | GRN: Ya / GI: Internal only | Ya | **Tidak** | Immutable | **Tidak** | — | — | Single-owner Warehouse + Idempotency | **Baik (75%)** |
| **Stock Transfers & Adjustments** | Ya (`POST`) | Ya | **Tidak** | **Tidak** | **Tidak** | — | — | Adjustment via Approval; **Transfer bypass approval!** | **Cukup (65%)** |
| **Stock Policies & Route Scenarios** | **Tidak** | Ya | **Tidak** | **Tidak** | **Tidak** | — | — | Evaluasi alert otomatis | **Kurang (25% - Read Only)** |
| **Allocations & Shipments + POD** | Ya (`POST`) | Ya | Shipment Ya / Alloc Tidak | **Tidak** | **Tidak** | — | — | **Alloc bypass approval**; Dispatch idempoten; Tracking & POD ketat | **Baik (78%)** |
| **Data Import Batches** | Ya (Upload) | Ya | Ya (`/:id`) | Validasi/Resolve issue | **Tidak** | — | `import_rows[]` | Stage → Validate → Publish | **Baik (80%)** |

---

## 4. Kesesuaian Route Frontend (`APP-FLOW.md`) vs `src/App.tsx`

| Kelompok Route di `APP-FLOW.md` | Implementasi di `src/App.tsx` & `src/pages/*` | Status Parity |
|---|---|---|
| `/`, `/about`, `/access`, `/login`, `/forgot-password`, `/reset-password` | Seluruh 6 route publik & auth diimplementasikan sebagai komponen terpisah di `PublicPages.tsx`. | **100% Sesuai** |
| `/app/overview`, `/app/approvals`, `/app/reports`, `/app/reports/oica` | Tergambar ke `OverviewPage`, `CentralApprovalsPage`, `ReportsAndOicaPage` di `OverviewAndGovernancePages.tsx`. (`/app/reports/oica` digabung jadi 1 halaman). | **Sesuai (Konsolidasi)** |
| `/app/demand/sales`, `/regional-analysis`, `/forecasts`, `/forecasts/:id`, `/dealer-orders`, `/plans`, `/plans/:id` | Digabung ke 3 halaman di `DemandPages.tsx` (`DemandSalesPage`, `DemandForecastsPage`, `DemandPlansAndOrdersPage`). Sub-route detail `/forecasts/:id` & `/dealer-orders` tidak punya view khusus terpisah. | **Konsolidasi (~75%)** |
| `/app/procurement/suppliers`, `/:id`, `/assessments`, `/corrective-actions`, `/purchase-requests`, `/purchase-orders`, `/:id`, `/receipts` | Digabung ke 2 halaman di `ProcurementPages.tsx`. Belum ada halaman/drawer khusus `/suppliers/:id` dan `/purchase-orders/:id` di portal internal. | **Konsolidasi (~65%)** |
| `/app/production/overview`, `/factories`, `/capacity`, `/plans`, `/bom`, `/mrp-runs`, `/mrp-runs/:id`, `/orders`, `/:id` | Digabung ke 2 halaman di `ProductionPages.tsx`. `/production/orders/:id` & sub-halaman master digabung; belum ada tab navigator khusus. | **Konsolidasi (~65%)** |
| `/app/inventory/overview`, `/balances`, `/ledger`, `/goods-receipts`, `/goods-issues`, `/transfers`, `/adjustments`, `/policies`, `/alerts` | Digabung ke 2 halaman di `InventoryPages.tsx`. Route seperti `/inventory/alerts` dan `/inventory/goods-issues` merender halaman yang sama tanpa auto-scroll/filter fokus. | **Konsolidasi (~65%)** |
| `/app/logistics/overview`, `/allocations`, `/shipments`, `/:id`, `/:id/tracking`, `/:id/pod`, `/routes` | Semuanya ditangani oleh `LogisticsShipmentsPage` (`LogisticsPages.tsx`) dengan dukungan parameter `detailShipmentId`. | **Konsolidasi (~80%)** |
| `/app/data/sources`, `/imports`, `/quality`, `/parameters`, `/lineage` | Semua route `/app/data/*` merender `DataGovernancePage`. Panel `snapshot_reconciliations` dan `data_lineage` belum ditampilkan sebagai tabel/tab di UI. | **Konsolidasi (~60%)** |
| `/app/admin/users`, `/roles`, `/master-data`, `/settings`, `/audit-logs` | Semua route `/app/admin/*` merender `AdminPage`. Tab manajemen Roles & Master Data CRUD belum tersedia. | **Konsolidasi (~55%)** |
| `/supplier/dashboard`, `/purchase-orders`, `/purchase-orders/:id`, `/corrective-actions`, `/profile` | Seluruh 5 route Supplier Portal terisolasi lengkap di `SupplierPortalPages.tsx` dengan shell tersendiri (`SupplierPortalShell`). | **100% Sesuai** |
