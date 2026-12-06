# Laporan Audit Menyeluruh — SCM Nexus (Toyota Integrated Supply Chain Management)

| Metadata Audit | Detail |
|---|---|
| **Tanggal Audit** | 6 Desember 2026 |
| **Basis Dokumen Pembanding** | `PRD_SCM_Nexus_Toyota.md` (v1.0), `IMPLEMENTATION.md`, `TECHNICAL-REQUIREMENTS.md`, `ARCHITECTURE.md`, `APP-FLOW.md`, `TESTING-GUIDE.md`, `design.md`, `SCM_Nexus_Complete_Flowchart.md`, `DOCUMENT-CONSISTENCY-CHECK.md` |
| **Lingkup Pemeriksaan** | Frontend (`src/`), Backend API & Services (`server/`), Skema & Data SQLite (`server/db/`, `data/scm_nexus.db`), Suite Pengujian (`server/*.test.ts`), dan Konfigurasi Runtime |
| **Status Uji Teknis Saat Audit** | `npm run build` (**PASS**), `npm run lint` (`tsc --noEmit`: **PASS**), `npm test` (**11/11 PASS**: 10 unit domain + 1 E2E full-stack API) |

---

## 1. Ringkasan Eksekutif & Penentuan Tahap Progress

### 1.1 Posisi Progress Saat Ini pada Roadmap PRD (12 Minggu & Gate A–E)

Berdasarkan analisis implementasi di seluruh lapisan kode terhadap **Roadmap 12 Minggu (`PRD §12` & `IMPLEMENTATION.md §1–5`)** serta **Exit Gates A–E (`IMPLEMENTATION.md §3`)**:

- **Posisi Saat Ini:** Berada di **akhir Fase 5 / transisi ke Fase 6 (sekitar Minggu 9–10 dari 12 minggu, ~72–75% penyelesaian MVP fungsional P0)** pada **jalur arsitektur prototipe full-stack Node.js + SQLite** (bukan stack produksi Python/PostgreSQL/Celery yang tertulis di dokumen spesifikasi awal).
- **Kualitas Core Transactional Backbone:** Sangat kuat. Seluruh alur bisnis kritis *end-to-end* **Demand → Production & MRP → Procurement & Supplier Portal → Warehouse GRN/GI → Logistics Allocation, Shipment, Tracking & POD** sudah berjalan nyata di atas transaksi database ACID dengan 75 tabel relasional, *optimistic locking*, *idempotency key*, *append-only ledger*, dan *RBAC + Supplier Record Isolation* di sisi server.
- **Kelemahan Utama:**
  1. **Kelengkapan CRUD Kompleks & Master Data:** Mayoritas modul baru mengimplementasikan **Create + Read List + State Transition**, tetapi **belum memiliki endpoint maupun UI untuk Update/Edit draft, Cancel/Delete, Revision/Version Cloning, Line-Item Editing, dan Master Data CRUD** (Factory, Model, Part, Supplier, Warehouse, Carrier, BOM, Capacity Scenario, Stock Policy, Route Scenario).
  2. **Kesesuaian Arsitektur Target & Testing:** Stack aktual memakai **React SPA (Vite) + Express + `node:sqlite` + in-process sync worker**, berbeda dari target **Next.js + FastAPI + PostgreSQL + Alembic + Celery/Redis + Playwright** pada `PRD §11` dan `ARCHITECTURE.md`.
  3. **Cakupan Halaman Detail, Filter/Pagination, & Governance Lanjutan:** Beberapa route di `APP-FLOW.md` dikonsolidasikan menjadi halaman tab/gabungan; belum ada pagination/sorting server-side pada tabel besar, unggah lampiran POD/CAR, parser layout workbook multi-sheet Toyota TS202609 asli, serta rekonsiliasi otomatis lintas snapshot (`TS202606` vs `TS202609`).

### 1.2 Evaluasi Gate A–E (`IMPLEMENTATION.md §3`)

| Gate | Cakupan Gate di `IMPLEMENTATION.md` | Status Saat Ini | Ringkasan Temuan Aktual |
|---|---|---|---|
| **Gate A** | Foundation & Auth/RBAC + Data Import Pipeline (Minggu 1–3) | **PASS DENGAN CATATAN** (~80%) | Auth session cookie/Bearer, scrypt hash, rate-limit login, 8 role/25 permission, RBAC server-side, single-use password reset, dan XLSX staging/validate/publish berjalan. **Catatan:** Parser import memakai format kolom datar generik (`measure_group`, `region_code`, `period_code`, `value`), bukan parser 9-sheet layout resmi `TS202609.xlsx`; `snapshot_reconciliations` hanya ter-seed statis (`REC-001`), belum terhitung otomatis saat validasi batch. |
| **Gate B** | Demand & Sales + Two-Step Demand Release Gate (Minggu 4–5) | **PASS DENGAN CATATAN** (~82%) | `REAL_PUBLIC` sales (880 fakta ter-seed), pemisahan grain `ANNUAL` vs `MONTHLY`, Seasonal Naive & Moving Average + WAPE/Bias, Dealer Orders, serta Demand Plan 2-step gate (`APPROVED` != `RELEASED_TO_PRODUCTION`) berjalan & teruji. **Catatan:** Belum ada endpoint rekomendasi Dealer Order (`TOSS` / `FR-DMD-08`), detail dealer order, edit/cancel draft, dan aksi `REVISE` hanya mengubah status menjadi `REVISED` (terminal) tanpa cloning versi baru. |
| **Gate C** | Procurement, Supplier Portal & Production/MRP (Minggu 6–7) | **PASS DENGAN CATATAN** (~78%) | Production Plan guard, BOM explosion & MRP netting (`AVAILABLE`/`ON_ORDER`/`SHORTAGE`), Shortage PR link, PO approval/send, Supplier Portal isolasi per `supplier_id`, dan Production Order release override + `ISSUE_MATERIALS` + `COMPLETE` → `fg_receipt_references` berjalan penuh. **Catatan:** Belum ada CRUD untuk Supplier, BOM, Capacity Scenario, & Factory; PR/PO draft tidak bisa diedit atau dicancel dari UI; `CAR` tidak punya state `UNDER_REVIEW` atau upload bukti; Production Order tidak punya tombol/aksi `CANCEL` & `PROGRESS` event UI. |
| **Gate D** | Inventory Ledger, Logistics, POD & Reports (Minggu 8–10) | **PASS DENGAN CATATAN** (~76%) | Warehouse single-owner GRN (`SUPPLIER_PO` & `PRODUCTION_COMPLETION`), `calculateAvailableStock`, `inventory_movements` *append-only* + rekonsiliasi 100%, Stock Adjustment approval, Transfer dispatch/receive, Allocation reservation, Dispatch idempoten, Ordered Tracking Events, POD partial/full validation + CO2e `"Not calculated"`, serta ekspor CSV/JSON ber-provenance berjalan. **Catatan:** Transfer & Allocation melewati fase `DRAFT`/`APPROVAL` (langsung `APPROVED`/`RESERVED`); tidak ada endpoint `POST /inventory/goods-issues` mandiri, reversal movement, CRUD Stock Policy, CRUD Route Scenario, Dealer Stock Swap (`P1`), dan upload file POD. |
| **Gate E** | Security, NFR, UX Polish & Full Test Suite (Minggu 11–12) | **BELUM LULUS / IN PROGRESS** (~45%) | Build & typecheck bersih, 11 tes `node:test` lulus mencakup kontrak bisnis inti. Namun **belum ada** Playwright E2E browser test, belum ada load/stress test, belum ada server-side pagination/sorting, belum ada error/404 page khusus, dan masih ada gap visual/kontrol minor terhadap `design.md` dan `APP-FLOW.md`. |

### 1.3 Skor Kematangan per Lapisan

| Lapisan Sistem | Perkiraan Kelengkapan | Catatan Penilaian |
|---|---|---|
| **Skema Database & Seed Data** | **92%** | 75 tabel SQLite lengkap dengan `CHECK` constraints, FK, indeks kunci, dan 880+ baris fakta publik + transaksi demo ter-rekonsiliasi (`server/db/schema.ts`, `server/db/seed.ts`). |
| **Domain Rules & State Invariants** | **88%** | Seluruh formula matematis inti (Forecast, MRP netting, Available stock, ROP/DoS, POD, CO2e, tracking state machine) terenkapsulasi murni di `server/domain/rules.ts` dan teruji unit test. |
| **Integrasi Data Antar Modul** | **85%** | Alur berantai D2D (*Demand → Production → MRP → PR → PO → Supplier → GRN → Production Issue/Complete → FG GRN → Allocation → Shipment → POD*) terhubung secara transaksional, dengan beberapa titik *bypass* status pada Transfer & Allocation. |
| **Backend API & Sistem CRUD Kompleks** | **62%** | Create & state transition kuat, namun **Edit/Update, Delete/Cancel, Pagination, Master Data CRUD, dan Document Revision** belum lengkap di banyak entitas. |
| **Frontend UI/UX & Route Coverage** | **70%** | Landing page editorial (`PublicPages.tsx`), shell autentikasi, dan 8 halaman workspace sangat bersih dan fungsional, tetapi menggabungkan banyak sub-route menjadi halaman tunggal sehingga fitur detail/drawer/filter lanjutan dari `APP-FLOW.md` belum tersedia. |
| **Arsitektur Infrastruktur & QA Suite** | **40%** | Prototipe berjalan stabil di Node/SQLite + `node:test`, namun belum sesuai spesifikasi PostgreSQL/FastAPI/Celery/Alembic/Playwright di PRD & `ARCHITECTURE.md`. |

---

## 2. Audit Arsitektur & Teknologi (`PRD §11`, `ARCHITECTURE.md`, `TECHNICAL-REQUIREMENTS.md`)

| Komponen | Target di PRD / `ARCHITECTURE.md` | Implementasi Aktual di Repo | Status Kesesuaian | Dampak & Catatan |
|---|---|---|---|---|
| **Frontend Framework** | Next.js (App Router) + React + TypeScript | React 19 + Vite 8 SPA + custom client router (`src/lib/router.tsx`) | **Deviasi Terencana** | Ringan dan cepat untuk prototipe iFrame AI Studio; tidak ada SSR/Next App Router. |
| **Backend API** | Python FastAPI + Pydantic | Node.js + Express 4 + TypeScript (`server.ts`, `server/routes/api.ts`) | **Deviasi Terencana** | Seluruh business logic terstruktur rapi dalam 7 service (`server/services/*.ts`), validasi input dilakukan manual per service (tanpa schema validator seperti Zod/Pydantic). |
| **Database Engine & Migrasi** | PostgreSQL + SQLAlchemy + Alembic | `node:sqlite` (`DatabaseSync` WAL mode) di `server/db/connection.ts`; skema tunggal `SCHEMA_VERSION = 1` di `server/db/schema.ts` | **Deviasi Terencana** | `docker-compose.yml` mendefinisikan `postgres` & `redis` di `profiles: [external-db]`, namun tidak ada kode koneksi Postgres maupun migrasi inkremental. Skema SQLite sudah mendukung foreign keys & `CHECK` constraints ketat. |
| **Background Worker** | Celery + Redis | In-process `enqueueBackgroundJob` (`workerService.ts`) tercatat di tabel `background_jobs`; saat ini dipanggil dengan `runSync: true` | **Parsial / Simulasi** | Semua endpoint Forecast Run, MRP Run, dan Import Validate memakai `runSync: true` (`demandService.ts:242`, `productionService.ts:265`, `governanceService.ts:346`), sehingga eksekusi sebenarnya sinkron meskipun status job `QUEUED → RUNNING → SUCCEEDED` dicatat di DB. |
| **Object / File Storage** | Private object storage / local volume abstraksi | Disk lokal `UPLOAD_DIR` via `multer.memoryStorage()` untuk import XLSX/CSV (`governanceService.ts:278`) | **Parsial** | Berfungsi untuk import workbook (max 15 MB, sanitasi basename & path traversal check). Belum ada endpoint upload/download file bukti untuk **CAR** dan **POD**. |
| **Testing Stack** | Pytest + Playwright E2E + Vitest | `tsx --test` (`server/domain/rules.test.ts`, `server/api.test.ts`) | **Parsial** | 11 test (`10 unit + 1 E2E API scenario`) berjalan cepat (~2.3s) dan menguji in-memory SQLite. Belum ada Playwright browser test dan belum ada UI component test. |

---

## 3. Audit Backend, Keamanan, & Skema Database

### 3.1 Struktur Database (`server/db/schema.ts` & `data/scm_nexus.db`)
- **Total Tabel Aktif:** **75 tabel** mencakup seluruh domain: Auth/RBAC (`users`, `roles`, `permissions`, `role_permissions`, `sessions`, `password_reset_tokens`, `login_rate_limits`), Master & Data Layer (`source_documents`, `import_batches`, `import_rows`, `data_quality_issues`, `snapshot_reconciliations`, `data_lineage`, `parameter_catalog`, `regions`, `countries`, `region_mapping_versions`, `factories`, `vehicle_models_demo`, `parts_demo`, `suppliers_demo`, `supplier_parts_demo`, `warehouses_demo`, `dealers_demo`, `carriers_demo`), Modul 1–5 lengkap dengan line items, serta Governance (`approvals`, `audit_logs`, `workflow_events`, `notifications`, `background_jobs`, `idempotency_keys`, `workflow_settings`, `system_settings`).
- **Temuan Data di `data/scm_nexus.db` Saat Audit:**
  - `public_supply_facts`: **880 baris** (`REAL_PUBLIC`, mencakup `SALES`, `PRODUCTION`, `EXPORTS`, `LEXUS_SALES`, `ELECTRIFIED_SALES` across `ANNUAL` 2017–2023 dan `MONTHLY` 2024-01 s.d. 2026-09).
  - `industry_production_benchmarks`: **6 baris** (`OICA26`, `INDUSTRY_CONTEXT`).
  - `public_supplier_aggregates`: **4 baris** (`SDB25`, `REAL_PUBLIC`).
  - `inventory_balances`: **11 baris** cocok 1:1 dengan `inventory_movements`: **11 baris** (`OPENING`).
  - **Tabel yang Masih 0 Baris saat Seed Awal:** `data_lineage` (baru terisi jika upload+publish import baru lewat API; seed awal tidak mengisi `data_lineage`!), `goods_receipts`, `goods_issues`, `fg_receipt_references`, `stock_transfers`, `stock_adjustments`, `tracking_events`, `proof_of_delivery`, `supplier_confirmations` (wajar karena menunggu aksi user, namun artinya saat login pertama tampilan tabel transaksi riwayat tertentu masih kosong hingga dijalankan).

### 3.2 Audit Keamanan & RBAC (`server/services/authService.ts`, `server/routes/api.ts`)
- **Kelebihan Terverifikasi:**
  - **Password Hashing:** Menggunakan `crypto.scryptSync` dengan random salt 16-byte dan `crypto.timingSafeEqual` (`seed.ts:6-20`).
  - **Session & Cookie:** Token acak 32-byte di-hash SHA-256 sebelum disimpan di tabel `sessions`; cookie `HttpOnly` adaptif HTTPS proxy (`SameSite=None; Secure; Partitioned` bila HTTPS, `SameSite=Lax` bila HTTP lokal), plus dukungan header `Authorization: Bearer`.
  - **Anti-CSRF Sederhana:** Pengecekan `Origin` vs `Host` untuk mutasi berbasis cookie (`authService.ts:315-328`).
  - **Rate Limiting & Password Reset:** `login_rate_limits` memblokir `MAX_LOGIN_ATTEMPTS` selama `LOCK_MINUTES` dengan HTTP `429`. Reset password memakai token sekali pakai kedaluwarsa 20 menit dan merevokasi seluruh session aktif (`authService.ts:269-305`).
  - **Public Registration Disabled:** `POST /api/v1/auth/register` selalu menolak dengan `403 REGISTRATION_DISABLED`.
  - **RBAC & Record-Level Isolation:** `requirePermission(...)` mengecek 25 granular permissions dari DB; `requireSupplierPortal` mengunci user `SUPPLIER_PORTAL_USER` dan service melakukan filter ketat `supplier_id = actor.supplierId` (terbukti dengan test `403` untuk PO milik supplier lain).
  - **CSV Formula Injection Protection:** `sanitizeCsvCell` di `helpers.ts:73-81` mengawali karakter `= + - @ \t \r` dengan `'`.
- **Celah / Catatan Keamanan:**
  1. `POST /api/v1/auth/demo-autofill` (`api.ts:134-154`) mengembalikan password demo plaintext bila `NODE_ENV !== 'production'` atau `ENABLE_DEMO_AUTOFILL === 'true'`. Harus dipastikan `ENABLE_DEMO_AUTOFILL` tetap `false`/unset di environment produksi.
  2. `forgot-password` mengembalikan `devResetToken` dalam payload JSON ketika `NODE_ENV !== 'production'` (`authService.ts:265`). Aman untuk dev/test, wajib `NODE_ENV=production` saat rilis.
  3. **Input Validation Manual:** Tidak menggunakan schema library terpusat (Zod/Joi); validasi tipe payload di `api.ts` mengandalkan pengecekan manual per fungsi service.
  4. **File Upload Disk Cleanup:** `stageAndParseWorkbook` menyimpan file ke `UPLOAD_DIR` sebelum transaksi DB; jika validasi ekstensi lolos tapi transaksi DB gagal, file orphan tertinggal di disk.

---

## 4. Audit Integrasi Data Antar Modul & State Invariants

Seluruh alur bisnis kritis diuji terhadap `PRD §8`, `DOCUMENT-CONSISTENCY-CHECK.md`, dan `SCM_Nexus_Complete_Flowchart.md`:

### 4.1 Matriks Invarian Lintas Modul

| # | Invarian Kritis (`PRD` / `DOCUMENT-CONSISTENCY-CHECK`) | Lokasi Implementasi | Status | Bukti & Catatan |
|---|---|---|---|---|
| **1** | **Pemisahan 4 Kelas Provenance** (`REAL_PUBLIC`, `CASE_REFERENCE`, `SYNTHETIC`, `INDUSTRY_CONTEXT`) | `schema.ts`, `demandService.ts`, `governanceService.ts` | **PATUH** | Query `demand/sales` & `home-summary` memfilter `data_status = 'REAL_PUBLIC'`; OICA di tabel terpisah `industry_production_benchmarks` (`INDUSTRY_CONTEXT`); ekspor CSV/JSON menyertakan header provenance. |
| **2** | **Annual (2017–2023) vs Monthly (2024–Sep 2026) tidak boleh dicampur dalam seri forecast** | `rules.ts` (`runBaselineForecast`), `demandService.ts` | **PATUH** | Ditolak dengan error jika grain campuran atau bukan `MONTHLY` (`rules.test.ts` UT-DMD-04 lulus). |
| **3** | **Two-Step Demand Gate (`APPROVED` != `RELEASED_TO_PRODUCTION`)** | `rules.ts:159-174`, `demandService.ts:446`, `productionService.ts:132` | **PATUH** | `ProductionPlan` menolak Demand Plan berstatus `APPROVED` dengan `409 DEMAND_PLAN_NOT_RELEASED`. Baru lolos setelah `RELEASE_TO_PRODUCTION`. |
| **4** | **MRP Netting, Immutability, & `confirmed_inbound` Validated** | `rules.ts`, `productionService.ts:260-380` | **PATUH** | `runMrpJob` hanya menghitung `confirmed_inbound` dari PO berstatus `ACKNOWLEDGED`, `PARTIALLY_CONFIRMED`, atau `PARTIALLY_RECEIVED` dengan `confirmed_qty > 0` (`productionService.ts:304`). Menghasilkan `mrp_runs` baru (immutable) dengan JSON snapshot BOM/stock/policy. |
| **5** | **Shortage MRP → PR → PO Traceability** | `procurementService.ts:327-448` | **PATUH** | Pembuatan PR mengisi `source_mrp_run_id` dan memperbarui `material_requirements.linked_pr_id`; pembuatan PO dari PR memvalidasi `pr.status === 'APPROVED'` dan memindahkan PR ke `CONVERTED_TO_PO`. |
| **6** | **Supplier Confirmation = Proyeksi Inbound Saja; Fisik Stok Hanya via Warehouse GRN** | `procurementService.ts:624-712`, `inventoryService.ts:281-404` | **PATUH** | Konfirmasi supplier hanya mengupdate `confirmed_qty` + status PO (`stockPosted: false`). Hanya `POST /inventory/goods-receipts` (role `WAREHOUSE_STAFF`/`SYSTEM_ADMIN`) yang menambah `on_hand` dan menulis `inventory_movements`. |
| **7** | **Production Order Release Override & Material Issue** | `productionService.ts:499-624` | **PATUH DENGAN BUG MINOR** | Release ditolak (`409 MRP_SHORTAGE_OVERRIDE_REQUIRED`) jika MRP punya `SHORTAGE` tanpa `overrideReason`. `ISSUE_MATERIALS` memanggil `postGoodsIssue('PRODUCTION_CONSUMPTION')`. **Bug minor:** Di `productionService.ts:556`, aksi `ISSUE_MATERIALS` mengizinkan status `['RELEASED', 'IN_PROGRESS']`, sehingga berpotensi memicu pemotongan bahan baku ganda jika `ISSUE_MATERIALS` dipanggil dua kali saat masih `IN_PROGRESS`. |
| **8** | **Production Completion → FG Receipt Reference → Warehouse FG GRN** | `productionService.ts:588-624`, `inventoryService.ts:406-470` | **PATUH** | Aksi `COMPLETE` tidak menambah `on_hand` barang jadi, melainkan membuat `fg_receipt_references` (`PENDING_GRN`) dan notifikasi ke `USR-WH`. Stok FG bertambah hanya setelah Warehouse memposting GRN `PRODUCTION_COMPLETION`. |
| **9** | **Ledger Append-Only, Optimistic Locking & 100% Reconciliation** | `inventoryService.ts:68-200`, `inventoryService.ts:217-247` | **PATUH** | Update `inventory_balances` selalu memakai `WHERE balance_id = ? AND version = ?` inside `withTransaction` + insert ke `inventory_movements` (`OPENING`, `GRN_PO`, `GRN_FG`, `GI_PRODUCTION`, `GI_DISPATCH`, `TRANSFER_OUT`, `TRANSFER_IN`, `ADJUSTMENT`, `DEALER_RECEIPT`). Endpoint `/inventory/ledger` memverifikasi `on_hand === SUM(qty_delta)` untuk seluruh SKU. |
| **10** | **Logistics Allocation, Idempotent Dispatch, Ordered Tracking & POD** | `logisticsService.ts:138-613`, `rules.ts:235-337` | **PATUH DENGAN CATATAN** | Allocation mengecek `calculateAvailableStock` & mengunci `inventory_reservations`. Dispatch memanggil `postGoodsIssue` (`DISPATCH`, consuming reservation) dibungkus `withIdempotency`. Tracking memvalidasi urutan event & timestamp monotonik. POD memvalidasi `accepted + rejected <= outstanding`, memperbarui `dealer_order_lines.fulfilled_qty`, dan menghitung CO2e (`"Not calculated"` jika faktor emisi kosong). **Catatan:** Allocation dibuat langsung berstatus `RESERVED` (`approved_by: actor.userId`, melewati tahap review/approval). |
| **11** | **Prevent Self-Approval Policy** | `workflowService.ts:39-145` | **PATUH** | `workflow_settings` per tipe entitas menegakkan `prevent_self_approval = 1` kecuali diubah Admin, berlaku baik di `CentralApprovals` maupun transisi langsung di modul (PR/PO/DemandPlan/ProductionPlan). |

---

## 5. Audit Sistem CRUD Kompleks

Pemeriksaan mendalam terhadap kapabilitas CRUD pada entitas bisnis menunjukkan pola yang seragam: **alur transaksi maju (*Create + Read List + Workflow Transition*) sangat matang, namun operasi pemeliharaan (*Update/Edit, Delete/Cancel, Revision Cloning, Multi-line UI, dan Master Data CRUD*) masih tertinggal.**

Ringkasan temuan utama (matriks rinci per entitas tersedia di `docs/audit/PRD-CRUD-MATRIX.md`):

1. **Master Data CRUD Tidak Tersedia di API maupun UI (`FR-ADM-05`, `FR-PRD-01`, `FR-PRD-02`, `FR-LOG-04`):**
   - `GET /api/v1/master-data` bersifat *read-only*. Belum ada endpoint `POST`/`PATCH`/`DELETE` untuk **Factories, Vehicle Models, Parts, Warehouses, Dealers, Carriers, Regions, Parameter Catalog, BOM Headers/Items, Capacity Scenarios, Stock Policies, dan Route Scenarios**.
   - **Supplier Master (`suppliers_demo`)** hanya punya `GET` (`procurementService.ts`); belum ada `POST /procurement/suppliers` maupun `PATCH` edit/aktivasi/deaktivasi supplier padahal tercantum eksplisit di `APP-FLOW.md §6.2`.
2. **Ketiadaan Operasi Edit/Update Draft & Pembatalan (Cancel/Delete):**
   - **Demand Plans & Dealer Orders:** Tidak bisa mengedit line item ketika masih `DRAFT`, tidak ada endpoint detail `GET /demand/dealer-orders/:id`, dan tidak bisa membatalkan Dealer Order. Aksi `REVISE` pada Demand Plan (`demandService.ts:446`) mengubah status menjadi `REVISED`, namun di `rules.ts:165` `DEMAND_PLAN_TRANSITIONS.REVISED = []` — artinya status `REVISED` menjadi jalan buntu (*dead-end*) tanpa cloning versi baru (`version + 1` di `DRAFT`).
   - **Purchase Requests & Purchase Orders:** PR & PO draft tidak bisa diedit line-nya via endpoint `PATCH`; UI `ProcurementOrdersPage.tsx` tidak menampilkan tombol `Cancel` meskipun backend PO mendukung `CANCEL` dan schema PR mendukung `CANCELLED`.
   - **Production Plans & Production Orders:** Production Plan belum memiliki kontrol UI untuk transisi (`SUBMIT`/`APPROVE`/`RELEASE`/`FREEZE`) meski endpoint `POST /production/plans/:id/transition` sudah ada di backend! Juga belum ada dialog/alur adjustment atas plan yang sudah `RELEASED`/`FROZEN` (`FR-PRD-04`). Production Order tidak punya tombol/aksi `CANCEL` dan form pencatatan *progress event* bertahap.
3. **Bypass Workflow Approval pada Transfer & Allocation:**
   - `POST /inventory/transfers` (`inventoryService.ts:644`) langsung membuat transfer dengan `status = 'APPROVED'` (melewati status `DRAFT`/`PENDING_APPROVAL` dan tanpa record di tabel `approvals`).
   - `POST /logistics/allocations` (`logisticsService.ts:169`) langsung membuat alokasi berstatus `RESERVED` dengan `approved_by: actor.userId` (self-approved tanpa workflow approval).
4. **Keterbatasan Form Multi-Line di UI:**
   - Modal create di `DemandPages.tsx` (Demand Plan & Dealer Order), `ProcurementPages.tsx` (PR & PO), dan `ProductionPages.tsx` (Production Plan) baru mendukung **1 line item per submit** secara UI, meskipun skema DB dan API backend sudah menerima array `lines[]`.
5. **Ketiadaan Fitur CRUD Khusus di Inventory & Governance:**
   - Tidak ada endpoint mandiri `POST /inventory/goods-issues` (`FR-INV-04`), tidak ada endpoint *reversal* movement (`REVERSAL` ada di enum `schema.ts` tetapi belum diimplementasi), tidak ada CRUD `stock_policies`, dan belum ada **Dealer Stock Swap (`FR-INV-09`, P1)**.
   - Data Governance: tidak ada endpoint `GET /data/lineage/:entityType/:entityId` seperti di `PRD §11.7`; `AdminPage` belum bisa mengelola Roles/Permissions matrix atau `system_settings` via API.

---

## 6. Audit Fitur UI/UX & Kesesuaian dengan `APP-FLOW.md` & `design.md`

### 6.1 Peta Route: Konsolidasi Halaman di `src/App.tsx`
- **Public Website (`/`, `/about`, `/access`, `/login`, `/forgot-password`, `/reset-password`):** Implementasi visual sangat rapi dan selaras dengan arahan editorial `design.md` (GSAP ScrollTrigger, Lenis smooth scroll, `prefers-reduced-motion`, ilustrasi isometrik 3D di `src/assets/images/`, role quick-fill di `/login`, tanpa registrasi publik).
- **Authenticated App Shell (`AppShell.tsx`):** Menyediakan sidebar berbasis permission, global search (`/search`), dan notification drawer (`/notifications`). **Kekurangan vs `design.md §6.1–6.4`:**
  - Belum ada **breadcrumb**, **persistent DEMO / data-trust banner**, **global period/region context selector**, dan tombol **Mark all as read** pada notifikasi.
  - Sidebar belum memiliki mode *collapsible* (76px vs 248px).
- **Route Consolidation:** Banyak sub-route dari `APP-FLOW.md` (mis. `/app/demand/regional-analysis`, `/app/procurement/assessments`, `/app/procurement/corrective-actions`, `/app/production/capacity`, `/app/production/bom`, `/app/production/mrp-runs`, `/app/inventory/alerts`, `/app/inventory/ledger`, `/app/logistics/allocations`, `/app/logistics/routes`, `/app/data/quality`, `/app/admin/audit-logs`) diarahkan ke halaman gabungan yang sama di `src/App.tsx:109-143`, tanpa state tab/scroll fokus ke section spesifik tersebut (misalnya klik notif `/app/inventory/alerts` membuka `InventoryBalancesAndLedgerPage` secara umum).

### 6.2 Kontrol Minor, Pagination, & UX Detail
- **Pagination & Server-Side Filtering (`NFR-02`):** Seluruh daftar tabel operasional (Balances, Ledger, Shipments, Audit Logs, PR/PO, Demand Plans) mengambil seluruh baris sekaligus tanpa pagination (`page`/`limit`), sort header, atau server-side search/filter.
- **Konfirmasi Aksi Stok/Destruktif (`design.md §8.7`):** Tombol `Post Receipt` di `InventoryPages.tsx`, `Dispatch` di `LogisticsPages.tsx`, dan `Complete Build` di `ProductionPages.tsx` langsung menembak API tanpa dialog konfirmasi eksplisit.
- **Lineage Drawer (`design.md §11.1`, `FR-DATA-08`):** Belum ada panel/drawer *Data Lineage* yang bisa dibuka dari KPI atau tabel untuk menelusuri baris transaksi hingga `source_document_code` + `source_sheet` + `source_row_ref`.

---

## 7. Rekomendasi Tindak Lanjut Prioritas

Untuk menyelesaikan sisa ~25–28% gap menuju penyelesaian MVP (`Gate D–E`) dan kesiapan produksi:

### Prioritas 1 — Perbaikan Integritas Alur & Bug Logic (Urgent / P0)
1. **Perbaiki Guard `ISSUE_MATERIALS` (`server/services/productionService.ts:556`):** Larang pemanggilan `ISSUE_MATERIALS` ulang bila status Production Order sudah `IN_PROGRESS` (atau lacak `issued_qty` per BOM item) untuk mencegah pemotongan stok komponen ganda.
2. **Perbaiki State Machine `REVISED` pada Demand Plan (`server/domain/rules.ts:165` & `demandService.ts`):** Saat `REVISE` dipanggil, kloning menjadi versi baru (`version + 1`, `status = 'DRAFT'`) atau izinkan `REVISED → UNDER_REVIEW` + endpoint `PATCH /demand/plans/:id` agar revisi bukan jalan buntu.
3. **Tambahkan Workflow Aksi Production Plan di UI (`ProductionPages.tsx`):** Ekspos tombol `Submit`, `Approve`, `Release`, dan `Freeze` yang backend-nya sudah tersedia di `POST /production/plans/:id/transition`.
4. **Selesaikan Transisi CAR (`procurementService.ts`):** Tambahkan status `UNDER_REVIEW` dan izin bagi Procurement untuk me-review/mengembalikan CAR serta endpoint `DELETE`/`CANCEL` untuk PR & PO draft.

### Prioritas 2 — Kelengkapan CRUD Kompleks & Master Data (P0)
1. **Master Data CRUD API & Admin/Module UI:** Tambahkan endpoint `POST`/`PATCH` untuk `suppliers_demo` (wajib untuk Gate C / `APP-FLOW §6.2`), `bom_headers`/`bom_items`, `factory_capacity_scenarios`, `stock_policies`, `route_scenarios`, serta katalog master (`factories`, `parts`, `models`, `warehouses`, `dealers`, `carriers`).
2. **Draft Editing & Multi-Line Builder:** Tambahkan endpoint `PATCH` untuk draft `DemandPlan`, `DealerOrder`, `PurchaseRequest`, `PurchaseOrder`, dan `ProductionPlan`, serta dukungan tambah/hapus banyak baris (`lines[]`) di modal UI.
3. **Standalone Goods Issue & Transfer/Allocation Approval Guard:** Ekspos `POST /inventory/goods-issues` untuk issue non-produksi/scrap dan aktifkan tahap approval pada `StockTransfer` & `AllocationPlan` sesuai `workflow_settings`.

### Prioritas 3 — Data Governance, NFR & UX Polish (P0/P1)
1. **Parser Workbook Toyota TS202609 & Snapshot Reconciliation Otomatis:** Adaptasikan `stageAndParseWorkbook` agar mendukung struktur sheet resmi Toyota (Sales, Production, Exports, Regions) selain format datar, dan jalankan pembandingan otomatis ke tabel `snapshot_reconciliations` + isi `data_lineage` saat seeding awal.
2. **App Shell & UX Parity (`design.md`):** Tambahkan breadcrumb, persistent `DEMO` provenance banner, tombol `Mark all as read`, dialog konfirmasi sebelum mutasi stok/POD, server-side pagination + filter tabel, dan **Data Lineage Drawer** (`GET /api/v1/data/lineage/:entityType/:entityId`).
3. **Pengujian E2E Browser & Infrastruktur Target (Jika Dibutuhkan Produksi):** Tambahkan Playwright E2E suite untuk seluruh skenario `UAT-01` s.d. `UAT-16` (`TESTING-GUIDE.md`) dan tentukan apakah aplikasi tetap pada arsitektur portable Node/SQLite atau dimigrasikan ke PostgreSQL + Redis worker sesuai `ARCHITECTURE.md`.
