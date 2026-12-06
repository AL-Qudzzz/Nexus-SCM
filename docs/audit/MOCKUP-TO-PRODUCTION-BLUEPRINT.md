# Daftar Lengkap Fitur Mockup, Simulasi, Data Statis, Read-Only & Blueprint Penerapan Produksi

| Metadata Dokumen | Detail |
|---|---|
| **Tanggal Penyusunan** | 6 Desember 2026 |
| **Lokasi Folder Audit** | `docs/audit/MOCKUP-TO-PRODUCTION-BLUEPRINT.md` |
| **Dokumen Terkait** | `docs/audit/AUDIT-REPORT.md`, `docs/audit/PRD-CRUD-MATRIX.md` |
| **Tujuan** | Menginventarisasi secara tuntas seluruh fitur yang masih berupa **mockup, data statis, simulasi/stub, lampiran teks, dropdown hardcoded, data read-only, serta celah CRUD & akses berbasis login user/jobdesk**, beserta **desain penerapan nyata (DB, Backend API, RBAC/Scoping, Storage, Worker, & UI)** agar sistem berjalan penuh secara produksi. |

---

## Ringkasan Peta Masalah

Secara teknis, alur inti ERP/SCM (Demand → Production/MRP → Procurement/Supplier Portal → Warehouse Ledger → Logistics/POD) sudah terhubung ke backend Express + SQLite. Namun hasil audit menemukan **5 kelompok besar komponen yang masih berstatus mockup, statis, simulasi, atau belum terhubung penuh per login user**:

1. **Komponen UI & Konten Statis / Hardcoded** (termasuk **Dropdown Supplier hardcoded** di Admin, preview alur di Landing Page, default form statis, dan konsolidasi sub-route tanpa halaman detail).
2. **Mekanisme yang Masih Simulasi / Stub** (Worker asinkron yang sebenarnya jalan sinkron, Reset Password tanpa email SMTP, parser import Excel terbatas, dan bypass workflow approval pada Transfer & Allocation).
3. **Lampiran Dokumen CAR, POD, & Assessment yang Masih Teks Referensi** (belum ada upload/download file fisik, belum ada penyimpanan biner/metadata attachment).
4. **Celah CRUD Terintegrasi & Scoping Berdasarkan Login User / Fungsi / Jobdesk** (`region_scope` belum dijalankan di query, `Overview` & `Approvals` belum tersaring per jobdesk/role, belum ada CRUD edit/cancel draft, profil internal & filter kepemilikan data belum lengkap).
5. **Data & Fitur yang Masih Read-Only / Backend-Only / Belum Dibuat** (Master Data, BOM, Capacity, Stock Policies, Route Scenarios, Snapshot Reconciliation, Data Lineage, Role-Permission Matrix, TOSS Recommendation, dan Dealer Stock Swap).

---

## 1. Fitur UI Statis & Dropdown Hardcoded

### 1.1 Dropdown Supplier Hardcoded pada Provisioning User Admin
- **Lokasi Aktual:** `src/pages/OverviewAndGovernancePages.tsx` (baris `677–688`)
- **Kondisi Saat Ini (Mockup/Statis):**
  - Saat Admin memilih role `Supplier Portal User`, dropdown *Assigned Supplier* berisi `<option>` statis hardcoded untuk `SUP-001`, `SUP-002`, dan `SUP-003`.
  - Jika nanti supplier baru (`SUP-004`, dst.) ditambahkan, akun portal untuk supplier tersebut tidak dapat dipilih dari UI.
  - Di backend (`server/services/governanceService.ts:634–705`), `createUserAdmin` & `updateUserAdmin` belum memvalidasi apakah `supplierId` valid dan berstatus `ACTIVE` ketika role-nya adalah `ROLE_SUPPLIER_PORTAL`, dan sebaliknya mewajibkan `supplierId = null` untuk role internal.
- **Penerapan Produksi yang Benar:**
  - **Frontend:** Panggil `GET /api/v1/master-data` (atau `GET /api/v1/procurement/suppliers?status=ACTIVE`) saat `AdminPage` dimuat, lalu render daftar supplier secara dinamis dari database. Tambahkan filter/pencarian jika daftar supplier membesar.
  - **Backend (`governanceService.ts`):**
    1. Jika `role_code === 'SUPPLIER_PORTAL_USER'`, wajibkan `supplierId` ada di `suppliers_demo` dengan `status = 'ACTIVE'`; jika tidak, kembalikan `400/422`.
    2. Jika role internal, paksa `supplier_id = NULL` agar tidak ada kebocoran konteks portal.
    3. Terapkan validasi yang sama pada form edit user (`PATCH /admin/users/:id`).

### 1.2 Dropdown & Default Nilai Statis Lainnya di Form Modul
- **Lokasi Aktual:**
  - `src/pages/ProcurementPages.tsx` (baris `199, 388–432`): Form Create PO memakai default statis `SUP-002` / `PRT-002` dan dropdown part menampilkan seluruh part tanpa memfilter kecocokan dengan supplier (`supplier_parts_demo`).
  - `src/pages/InventoryPages.tsx` (baris `216, 422–426`): Form *Create Stock Transfer* meng-hardcode `itemType: 'PART'` dan hanya menampilkan dropdown `master.parts`, sehingga transfer **Finished Goods (`FINISHED_GOOD`)** antar gudang tidak bisa dilakukan lewat UI meskipun backend mendukungnya.
  - `src/pages/DemandPages.tsx` (baris `60–76, 194–213`): Pilihan `measure_group` dan `region_code` pada filter & modal *Run Forecast* ditulis statis di JSX, bukan dari `master-data.regions` / `parameter_catalog`.
- **Penerapan Produksi yang Benar:**
  - **Procurement:** Tambahkan relasi `supplier_parts_demo` ke payload `/master-data` atau endpoint `/procurement/suppliers/:id`, lalu filter otomatis pilihan Part di form PO berdasarkan `supplierId` yang dipilih (atau tandai part non-eligible jika belum terkualifikasi), disertai validasi backend `supplier_parts_demo.is_eligible = 1`.
  - **Inventory Transfer:** Tambahkan selector `Item Type` (`PART` vs `FINISHED_GOOD`) di modal Transfer agar bisa memilih Part (`parts_demo`) maupun Model Kendaraan (`vehicle_models_demo`), dan validasi ketersediaan stok asal sebelum submit.
  - **Demand:** Ambil opsi region secara dinamis dari tabel `regions WHERE is_active = 1` dan sediakan pilihan *snapshot* (`TS202609`, dll.) dari `source_documents`.

### 1.3 Landing Page: Interactive Workflow Preview, Data Layers, FAQ, & Direktori Peran
- **Lokasi Aktual:** `src/pages/PublicPages.tsx` (baris `45–249`, `766–904`)
- **Kondisi Saat Ini (Mockup/Statis):**
  - Hanya angka KPI Hero (`latestGlobalSales`, `latestGlobalProd`, `latestExports`) dan jumlah supplier `SDB25` yang diambil live dari `GET /api/v1/public/home-summary`.
  - Kartu interaktif *"Connected Operations"* (`STAGES` 5 tahap dengan badge `"Interactive sample flow"`), kartu `DATA_LAYERS`, `GOVERNANCE_PILLARS`, `ARCHITECTURE_FAQS`, dan tabel `ROLE_DIRECTORY` adalah array statis di kode React.
- **Penerapan Produksi yang Benar:**
  - **Opsi 1 (Landing Page Publik Tetap Aman):** Pertahankan pemisahan ketat agar data transaksi internal tidak bocor ke publik, namun sediakan endpoint agregat publik `GET /api/v1/public/home-summary` yang juga menyertakan jumlah ringkasan non-sensitif (mis. jumlah region aktif, total dataset terverifikasi, jumlah dokumen sumber) dan daftar `roles` publik non-email dari DB.
  - **Opsi 2 (CMS/Konfigurasi Konten):** Jika FAQ atau deskripsi layer perlu diperbarui tanpa deploy ulang kode, simpan di tabel `public_content_blocks` yang dapat diedit oleh `SYSTEM_ADMIN` dengan audit trail.

### 1.4 Rute Sub-Halaman yang Dikonsolidasi & Kontrol UX yang Hilang
- **Lokasi Aktual:** `src/App.tsx` (baris `109–143`), `src/components/layout/AppShell.tsx`
- **Kondisi Saat Ini:**
  - Rute seperti `/app/inventory/alerts` (tujuan klik notifikasi `NOTIF-003`), `/app/demand/regional-analysis`, `/app/demand/forecasts/:id`, `/app/procurement/assessments`, `/app/procurement/suppliers/:id`, `/app/production/bom`, `/app/production/orders/:id`, `/app/data/quality`, dan `/app/admin/audit-logs` hanya membuka halaman induk yang sama tanpa fokus tab, filter otomatis, atau tampilan detail.
  - Di `AppShell.tsx`: Belum ada *Breadcrumb*, tombol *Mark All Read* di drawer notifikasi (`POST /notifications/read-all`), *Data Lineage Drawer*, dan konfirmasi dialog sebelum aksi mutasi stok fisik (`Post Receipt`, `Dispatch`, `Complete Build`).
- **Penerapan Produksi yang Benar:**
  - Implementasikan halaman detail/tab terdedikasi (atau sinkronkan `pathname` dengan active tab & query filter otomatis, misalnya `/app/inventory/alerts` langsung membuka panel Alerts aktif).
  - Tambahkan `POST /api/v1/notifications/read-all`, komponen `Breadcrumb`, `ConfirmActionModal` untuk seluruh mutasi stok/status irreversible, serta `DataLineageDrawer`.

---

## 2. Mekanisme yang Masih Simulasi / Stub

### 2.1 Background Worker Asinkron (`enqueueBackgroundJob`)
- **Lokasi Aktual:** `server/services/workerService.ts` (`17–67`), `server/routes/api.ts` (`273, 632, 1043`), `server/services/demandService.ts`, `server/services/productionService.ts`, `server/services/governanceService.ts`
- **Kondisi Saat Ini (Simulasi):**
  - Endpoint `POST /demand/forecasts/run`, `POST /production/mrp-runs`, dan `POST /data/imports/:id/validate` mencatat baris status (`QUEUED → RUNNING → SUCCEEDED`) ke tabel `background_jobs`, tetapi secara default memanggil `runSync: true` (eksekusi sinkron di dalam request HTTP Express).
  - Jika `runSync: false` dikirim, eksekusi hanya memakai `setImmediate()` di memory proses Express yang sama—jika server restart di tengah proses, job hilang dan status menggantung di `RUNNING`.
- **Penerapan Produksi yang Benar:**
  - **Infrastruktur Queue:** Gunakan **BullMQ + Redis** (untuk runtime Node.js) atau **Celery + Redis** (`ARCHITECTURE.md`), dan jalankan proses worker terpisah (`server/worker.ts`) di luar proses web API.
  - **Alur Eksekusi Nyata:**
    1. API menulis record `background_jobs` status `QUEUED`, mendorong job payload `{ jobId, actorId, params }` ke Redis Queue, dan langsung mengembalikan HTTP `202 Accepted` beserta `{ jobId }`.
    2. Worker mengambil job, memperbarui status ke `RUNNING` + *heartbeat timestamp*, menjalankan kalkulasi Forecast/MRP/Import dalam transaksi DB, lalu mencatat `SUCCEEDED` atau `FAILED` (dengan *retry backoff* dan *dead-letter queue* untuk error transien).
    3. Frontend mem-polling `GET /api/v1/jobs/:jobId` (atau menerima push via SSE/WebSocket) dengan progress indicator hingga selesai.

### 2.2 Reset Password & Notifikasi Email (Tanpa SMTP / Email Provider)
- **Lokasi Aktual:** `server/services/authService.ts` (`234–267`), `src/pages/PublicPages.tsx` (`1508–1519`)
- **Kondisi Saat Ini (Simulasi):**
  - `POST /api/v1/auth/forgot-password` tidak mengirim email ke pengguna. Pada mode non-produksi, backend mengembalikan `devResetToken` langsung di body JSON dan frontend menampilkan tautan klik reset token langsung di halaman web.
  - Login screen (`/login`) masih menyediakan 1-click Demo Credential Autofill (`POST /api/v1/auth/demo-autofill`).
- **Penerapan Produksi yang Benar:**
  - **Email Service (`emailService.ts`):** Integrasikan provider email transaksional (SMTP via `nodemailer`, SendGrid, Postmark, atau AWS SES) via environment variable (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`).
  - **Keamanan Endpoint:**
    1. Hapus `devResetToken` dari respons API pada `NODE_ENV=production`—API hanya mengembalikan pesan generik (`200 OK`) agar penyerang tidak dapat menebak email terdaftar (*anti-enumeration*).
    2. Kirim tautan reset `https://<app-domain>/reset-password?token=...` lewat email (atau antrean worker email).
    3. Nonaktifkan endpoint `/auth/demo-autofill` dan sembunyikan kartu quick-login demo saat `NODE_ENV=production` dan `ENABLE_DEMO_AUTOFILL !== 'true'`.
    4. Gunakan email juga untuk *outbound alerts* (PO dikirim ke supplier, CAR mendekati due date, critical stock alert).

### 2.3 Parser Excel Import Workbook (`stageAndParseWorkbook`)
- **Lokasi Aktual:** `server/services/governanceService.ts` (`378–443`)
- **Kondisi Saat Ini (Parsial/Simulasi Format):**
  - Pipeline Staging → Validate → Publish + Deduplikasi sudah berjalan untuk workbook berkolom datar standar (`measure_group`, `region_code`, `period_code`, `value`).
  - Belum mampu mem-parsing struktur asli multi-sheet `TS202609.xlsx` (9 sheet dengan layout tabel horizontal Toyota, merged header tahun/bulan, dan catatan perubahan wilayah Jan 2022).
- **Penerapan Produksi yang Benar:**
  - Buat modul adapter `server/services/parsers/toyotaWorkbookParser.ts` yang mendeteksi profil workbook (`TOYOTA_TS_MULTI_SHEET` vs `STANDARD_FLAT_TABULAR`):
    1. Mengekstrak tiap sheet (`Sales`, `Production`, `Exports`, `Electrified`, `Lexus`, `Regions`) dengan pemetaan koordinat baris/kolom resmi dan metadata `source_sheet` + `source_row_ref`.
    2. Menangani pemisahan grain `ANNUAL` vs `MONTHLY` secara eksplisit serta memberi tag `mapping_version` (`PRE_2022_01` vs `POST_2022_01`).
    3. Jika format kolom tidak cocok dengan template mana pun, catat ke `data_quality_issues` dengan lokasi sheet & sel yang jelas.

### 2.4 Bypass Workflow Approval & Celah Guard State Transaksi
- **Lokasi Aktual & Kondisi Saat Ini:**
  1. **Stock Transfer (`server/services/inventoryService.ts:644`):** `createStockTransfer` langsung menyimpan status `APPROVED` (melewati `DRAFT`/`PENDING_APPROVAL` dan tidak masuk tabel `approvals`).
  2. **Vehicle Allocation (`server/services/logisticsService.ts:169`):** `createAllocation` langsung menyimpan status `RESERVED` dengan `approved_by: actor.userId` (melakukan *self-approval* meskipun `workflow_settings` untuk `ALLOCATION_PLAN` memiliki `prevent_self_approval = 1`).
  3. **Production `ISSUE_MATERIALS` (`server/services/productionService.ts:556`):** Mengizinkan status `['RELEASED', 'IN_PROGRESS']` memanggil aksi `ISSUE_MATERIALS`, sehingga pemanggilan kedua saat `IN_PROGRESS` memotong stok bahan baku untuk kedua kalinya.
  4. **Demand Plan `REVISE` (`server/services/demandService.ts:446`, `server/domain/rules.ts:165`):** Mengubah status menjadi `REVISED`, namun `DEMAND_PLAN_TRANSITIONS.REVISED = []` membuat status tersebut menjadi jalan buntu tanpa membuat versi baru.
- **Penerapan Produksi yang Benar:**
  - **Transfer & Allocation Approval:** Ketika `workflow_settings` aktif mewajibkan approval, `POST /inventory/transfers` & `POST /logistics/allocations` dibuat dalam status `PENDING_APPROVAL` (atau `DRAFT` → `SUBMIT`) dan mendaftarkan antrean di `approvals`. Reservasi stok (`reserved += qty`) baru terkunci atau berstatus `RESERVED` setelah disetujui oleh user berbeda sesuai kebijakan `prevent_self_approval`.
  - **Idempoten Material Issue:** Tambahkan kolom `materials_issued_at` pada `production_orders` (atau tabel `production_order_material_issues` per BOM item) dan tolak pemanggilan ulang `ISSUE_MATERIALS` jika material sudah di-issue penuh (atau hanya izinkan *delta issue* dengan `Idempotency-Key`).
  - **Demand Plan Revision Cloning:** Saat `REVISE` dipanggil pada plan yang `APPROVED` atau `RELEASED_TO_PRODUCTION`, tandai versi lama sebagai `REVISED` (arsip) dan otomatis buat record `demand_plans` baru (`parent_plan_id`, `version = old.version + 1`, `status = 'DRAFT'`) beserta salinan `demand_plan_lines` agar perencana dapat mengedit ulang dan mengajukannya kembali.

---

## 3. Lampiran Fisik CAR, Proof of Delivery (POD), & Assessment

- **Lokasi Aktual:**
  - **CAR:** `src/pages/SupplierPortalPages.tsx` (`282, 310–316`), `src/pages/ProcurementPages.tsx` (`149–152`), `server/db/schema.ts:509` (`evidence_reference TEXT NULL`), `server/services/procurementService.ts:231–258`.
  - **POD:** `src/pages/LogisticsPages.tsx` (`199–229`), `server/db/schema.ts:981` (`attachment_key TEXT NULL`), `server/services/logisticsService.ts:457–613`.
  - **Assessment:** `server/db/schema.ts:495` (`supplier_assessment_items.evidence_reference`).
- **Kondisi Saat Ini (Mockup Teks Referensi):**
  - **CAR:** Kolom input di portal supplier hanya menerima teks bebas (*placeholder* `"Evidence ref"`, atau otomatis diisi default string `'SOP-UPLOAD-2026'` jika kosong). Tidak ada mekanisme unggah file maupun unduh dokumen bukti di sisi Procurement Officer maupun Supplier.
  - **POD:** Kolom `attachment_key` sudah tersedia di skema SQLite `proof_of_delivery`, tetapi tidak pernah diisi oleh `recordPod`, tidak ada `<input type="file">` di UI `LogisticsPages.tsx`, dan tidak ada endpoint upload/download file bukti tanda terima/foto surat jalan.
- **Penerapan Produksi yang Benar (End-to-End File Attachment Architecture):**
  1. **Skema Database (`server/db/schema.ts`):**
     - Tambahkan tabel terpusat **`attachments`**:
       - `attachment_id TEXT PRIMARY KEY`
       - `entity_type TEXT NOT NULL CHECK(entity_type IN ('CAR', 'POD', 'ASSESSMENT_ITEM'))`
       - `entity_id TEXT NOT NULL`
       - `supplier_id TEXT NULL` *(untuk record-level isolation portal supplier)*
       - `original_filename TEXT NOT NULL`
       - `mime_type TEXT NOT NULL`
       - `file_size_bytes INTEGER NOT NULL`
       - `sha256_checksum TEXT NOT NULL`
       - `storage_driver TEXT NOT NULL CHECK(storage_driver IN ('LOCAL', 'S3'))`
       - `storage_key TEXT NOT NULL UNIQUE`
       - `uploaded_by TEXT NOT NULL REFERENCES users(user_id)`
       - `created_at TEXT NOT NULL`
     - Tautkan `evidence_attachment_id` di `corrective_actions` dan `attachment_id` / `attachment_key` di `proof_of_delivery`.
  2. **Storage Adapter (`server/services/storageService.ts`):**
     - Buat interface `putObject(key, buffer, contentType)`, `getObjectStream(key)`, dan `deleteObject(key)`.
     - Gunakan penyimpanan disk privat di `UPLOAD_DIR/attachments/{entity_type}/{yyyy-mm}/{uuid}.{ext}` (bukan di folder `public/`!) pada mode lokal, dan adapter **S3-compatible (AWS S3 / GCS / MinIO)** pada mode cloud produksi.
     - Jangan pernah mempercayai `originalname` sebagai path file—sanitasi ekstensi & generate `storage_key` berbasis UUID.
  3. **Validasi & Endpoint API (`server/routes/api.ts`):**
     - **Upload:** Gunakan `multer` (`memoryStorage`, max `10 MB` per file) pada endpoint `POST /api/v1/supplier-portal/corrective-actions/:id/submit` (menerima `multipart/form-data` atau JSON + `attachmentId` hasil pra-upload `POST /api/v1/attachments`) dan `POST /api/v1/logistics/shipments/:id/pod`.
     - **Validasi File:** Periksa ekstensi **dan** *magic bytes* (header biner aktual) hanya untuk format aman: `.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp` (tolak `.html`, `.svg`, `.exe`, skrip).
     - **Download Aman & Terotorisasi:** Buat `GET /api/v1/attachments/:id/download`:
       - Cek autentikasi (`requireAuth`).
       - Jika `entity_type === 'CAR'`, pastikan user adalah pemilik `procurement.read` / `audit.read` **atau** `SUPPLIER_PORTAL_USER` dengan `attachment.supplier_id === actor.supplierId` (tolak `403` jika supplier lain!).
       - Jika `entity_type === 'POD'`, wajibkan `logistics.read` atau `audit.read`.
       - Kirim header `Content-Disposition: attachment; filename="..."` dan `X-Content-Type-Options: nosniff`.
  4. **Frontend UI (`SupplierPortalPages.tsx`, `ProcurementPages.tsx`, `LogisticsPages.tsx`):**
     - Sediakan *drag-and-drop / file input* dengan validasi ukuran/tipe di klien, indikator progres upload, serta tombol **Download / Preview Bukti** (memanggil endpoint terautentikasi via `apiDownload`) pada kartu review CAR (Procurement & Supplier) dan riwayat POD (Logistics).
     - Hapus fallback string hardcoded `'SOP-UPLOAD-2026'`.

---

## 4. CRUD Terintegrasi Berbasis Login User, Fungsi, & Jobdesk

Sistem saat ini sudah memiliki login sesi, 8 role dengan 25 granular permissions (`roles`, `permissions`, `role_permissions`), serta isolasi ketat `supplier_id` di Portal Supplier. Namun untuk benar-benar menjadi **sistem CRUD terintegrasi yang tersimpan sesuai akun login dan tersaring akurat berdasarkan fungsi & jobdesk masing-masing user**, masih terdapat celah berikut:

### 4.1 `users.region_scope` Belum Diterapkan Sama Sekali
- **Lokasi Aktual:** `server/db/schema.ts:54`, `server/db/seed.ts:264` (`USR-WH` diset `'JAPAN'`, user lain `'GLOBAL'`), `server/services/governanceService.ts:648` (meng-hardcode `'GLOBAL'` saat Admin create user).
- **Kondisi Saat Ini (Mockup Metadata):** Nilai `region_scope` dimuat di `authService.ts` dan dikirim ke frontend, tetapi **tidak pernah dipakai untuk memfilter satu pun query API** (`inventoryService`, `demandService`, `productionService`, `logisticsService`), dan Admin tidak bisa mengubah `region_scope` user.
- **Penerapan Produksi yang Benar:**
  - **Backend Scoping Policy (`server/services/scopePolicy.ts`):**
    - Jika `actor.regionScope !== 'GLOBAL'`, filter query `warehouses_demo`, `factories`, `dealers_demo`, `inventory_balances`, `shipments_demo`, `demand_plans`, dan `dealer_orders_demo` agar hanya mengembalikan record dengan `region_code = actor.regionScope`.
    - Pada endpoint mutasi (`POST/PATCH`), tolak dengan `403 OUT_OF_REGION_SCOPE` jika user bercakupan wilayah spesifik (mis. `JAPAN`) mencoba memposting GRN/Transfer/Shipment pada gudang di wilayah lain (`NORTH_AMERICA` atau `EUROPE`).
  - **Admin UI & API:** Tambahkan dropdown pemilihan `regionScope` (diambil dinamis dari tabel `regions`) pada form Create User & Edit User (`AdminPage`).

### 4.2 Dashboard Overview & Approvals Queue Belum Tersaring per Jobdesk User
- **Lokasi Aktual:** `server/services/governanceService.ts:51–117`, `server/routes/api.ts:975–986`, `src/pages/OverviewAndGovernancePages.tsx:185`
- **Kondisi Saat Ini:**
  - `GET /api/v1/overview` mengembalikan KPI, `attentionQueue`, dan `recentAudit` yang identik untuk semua user internal—user Sales tetap mendapat `recentAudit` (meski tidak punya `audit.read`) dan melihat alert gudang di queue-nya; user Warehouse tetap melihat antrean approval Demand/Procurement yang bukan jobdesk-nya.
  - `GET /api/v1/approvals` mengembalikan seluruh approval lintas departemen tanpa memfilter `approvals.required_role_code`, dan UI `CentralApprovalsPage` menampilkan tombol Approve/Reject pada item milik departemen lain asalkan user punya salah satu izin `*.approve`.
- **Penerapan Produksi yang Benar:**
  - **`GET /api/v1/overview` Berbasis Jobdesk:**
    - Saring `kpis`, `moduleCounts`, dan `attentionQueue` sesuai permission modul user (`demand.read`, `procurement.read`, `production.read`, `inventory.read`, `logistics.read`).
    - Kembalikan `recentAudit` **hanya** jika user memegang `audit.read` atau `admin.users`; untuk role operasional lain, tampilkan *"My Recent Actions"* (`WHERE actor_id = actor.userId`).
  - **`GET /api/v1/approvals` & `CentralApprovalsPage`:**
    - Dukung filter scope: default menampilkan approval yang sesuai `required_role_code = actor.roleCode` (plus item yang dibuat oleh `actor.userId` dengan status *Submitted by Me*), sedangkan `SYSTEM_ADMIN` & `MANAGEMENT_AUDITOR` dapat melihat seluruh antrean.
    - Di UI, tampilkan badge penanggung jawab (*Assigned Role*) dan nonaktifkan tombol aksi jika `actor.roleCode !== a.required_role_code && actor.roleCode !== 'SYSTEM_ADMIN'`.

### 4.3 Ketiadaan Filter Kepemilikan User ("My Workspace") & Profil User Internal
- **Lokasi Aktual:** Seluruh service modul (`demandService`, `procurementService`, `productionService`, `inventoryService`, `logisticsService`), `src/App.tsx`, `src/components/layout/AppShell.tsx`
- **Kondisi Saat Ini:**
  - Data transaksi sudah menyimpan `created_by` / `submitted_by` / `posted_by` sesuai user login, tetapi **belum ada filter "Milik Saya / Tugas Saya"** (`?createdBy=me` atau tab *"My Drafts & Tasks"*) di API maupun UI.
  - Berbeda dengan Portal Supplier yang memiliki `/supplier/profile`, **user internal tidak memiliki halaman `/app/profile`** untuk melihat profil, wilayah kerja (`region_scope`), daftar hak akses jobdesk-nya, mengganti password sendiri saat sudah login, atau melihat/mencabut sesi perangkat yang aktif.
  - Global Search (`authorizedSearch` di `governanceService.ts:585–618`) baru mencari 4 entitas (`demand_plans`, `purchase_orders`, `production_orders`, `shipments_demo`) dan belum mencari `suppliers_demo`, `parts_demo`, `corrective_actions`, `purchase_requests`, `goods_receipts`, maupun `stock_alerts`.
- **Penerapan Produksi yang Benar:**
  - Tambahkan parameter query `?mine=true` atau `?owner=me` pada endpoint list modul utama dan toggle filter *"My Records Only"* di tabel UI.
  - Buat halaman **`/app/profile`** (untuk semua user terautentikasi) beserta endpoint:
    - `PATCH /api/v1/auth/me` (update display name),
    - `POST /api/v1/auth/change-password` (verifikasi password lama, simpan hash `scrypt` baru, revokasi session lain),
    - `GET /api/v1/auth/sessions` & `DELETE /api/v1/auth/sessions/:sessionId` (kelola sesi aktif).
  - Perluas `authorizedSearch` mencakup seluruh entitas yang izin `*.read`-nya dimiliki oleh `actor`.

### 4.4 Operasi CRUD Transaksi Kompleks yang Belum Lengkap (`Update`, `Cancel/Delete`, `Detail`, `Multi-Line UI`)
- **Lokasi Aktual:** `DemandPages.tsx`, `ProcurementPages.tsx`, `ProductionPages.tsx`, `InventoryPages.tsx`, `LogisticsPages.tsx`, serta service terkait.
- **Kondisi Saat Ini:** Mayoritas modul baru mendukung **Create + Read List + Transisi Status**, tetapi belum lengkap sebagai CRUD operasional:
  1. **Edit Draft (`PATCH`) Belum Ada:** Draft *Demand Plan*, *Dealer Order*, *Purchase Request*, *Purchase Order*, dan *Production Plan* tidak bisa diubah isi/kuantitas/tanggal/line-itemnya setelah tersimpan—harus membuat dokumen baru.
  2. **Cancel / Delete Draft Tidak Tersedia di UI (dan sebagian API):**
     - *Demand Plan* & *Dealer Order* tidak punya aksi `CANCEL`/`DELETE` draft.
     - *Purchase Request* (`CANCELLED` ada di schema) & *Purchase Order* (`CANCEL` ada di `procurementService.ts:562`) belum diekspos tombol Cancel-nya di `ProcurementPages.tsx`.
     - *Production Order* (`CANCEL` ada di schema), *Shipment* (`CANCELLED` sebelum dispatch), & *Allocation* (release reservasi sebelum dispatch) belum punya endpoint/tombol Cancel.
  3. **Form Modal UI Baru Mendukung 1 Line Item:** Modal create *Demand Plan*, *Dealer Order*, *PR*, *PO*, dan *Production Plan* hanya punya input 1 baris item, padahal skema DB & API backend menerima array `lines[]`.
  4. **Halaman Detail Kurang:** Belum ada view detail khusus untuk *Dealer Order* (`GET /demand/dealer-orders/:id`), *Supplier Assessment*, *Purchase Request*, dan *Stock Transfer*.
- **Penerapan Produksi yang Benar:**
  - Tambahkan endpoint `PATCH /api/v1/<modul>/<entitas>/:id` (khusus status `DRAFT` atau `REJECTED` dan milik pembuat/departemen berizin, disertai *optimistic locking* `version` & audit log `before`/`after`) serta `DELETE` / `POST .../cancel` dengan pelepasan relasi/reservasi (`inventory_reservations`, `linked_pr_id`).
  - Bangun komponen UI **`MultiLineItemsBuilder`** di modal form agar planner/procurement dapat menambah, mengubah, dan menghapus beberapa baris item sekaligus dalam satu dokumen.

---

## 5. Data & Modul yang Masih Read-Only, Backend-Only, atau Belum Ada

| # | Fitur / Tabel | Lokasi Aktual | Kondisi Saat Ini | Penerapan Produksi yang Benar |
|---|---|---|---|---|
| **1** | **Supplier Registry CRUD** (`suppliers_demo`, `supplier_parts_demo`) | `procurementService.ts`, `ProcurementPages.tsx:89–114` | Hanya `GET` list & detail; tidak bisa tambah, edit, nonaktifkan supplier, atau atur part terkualifikasi + lead time. | Tambah `POST /procurement/suppliers`, `PATCH /procurement/suppliers/:id`, `PUT /procurement/suppliers/:id/parts` + modal/drawer CRUD & halaman detail `/app/procurement/suppliers/:id`. |
| **2** | **Stock Policies CRUD & UI** (`stock_policies`) | `inventoryService.ts`, `InventoryPages.tsx:28` | Data `policies` sudah di-fetch dari `/inventory/policies-alerts`, tetapi **tidak pernah di-render di UI** dan tidak ada API ubah policy. | Render tabel `Stock Policies` di `InventoryPages`, tambah `POST`/`PATCH /inventory/policies` (`safety_stock`, `reorder_point`, `target_days_of_supply`), dan jalankan evaluasi ulang `stock_alerts` otomatis setelah policy diubah. |
| **3** | **BOM & Capacity Scenarios & Factories CRUD** (`factories`, `factory_capacity_scenarios`, `bom_headers`, `bom_items`) | `productionService.ts`, `ProductionPages.tsx:225–254` | Tampil read-only dari seed; tidak bisa buat pabrik baru, edit kapasitas bulanan, atau buat revisi BOM baru (`REV-B`). | Tambah CRUD API & form UI untuk Factory, Capacity Scenario per periode, serta Revision Cloning BOM (`POST /production/boms`, `POST /production/boms/:id/new-revision`) agar MRP histori tetap immutable. |
| **4** | **Route Scenarios CRUD & UI** (`route_scenarios`) | `logisticsService.ts:10–20`, `LogisticsPages.tsx:290–304` | Hanya dipakai sebagai dropdown di modal Create Shipment; tidak ada tabel manajemen rute atau CRUD. | Tambah section/halaman Route Scenarios + `POST`/`PATCH /logistics/route-scenarios` (mode, jarak km, lead time, faktor emisi CO2e) dengan proteksi agar rute shipment aktif tidak berubah historinya. |
| **5** | **Master Data Katalog CRUD** (`regions`, `vehicle_models_demo`, `parts_demo`, `warehouses_demo`, `dealers_demo`, `carriers_demo`) | `governanceService.ts:621`, `api.ts:171` | Seluruh master data bersifat *read-only* dari `seed.ts`. | Buat modul *Master Data Governance* di Admin (`/app/admin/master-data`) lengkap dengan `POST`/`PATCH` dan *soft-deactivation* (`is_active = 0`, cegah hapus fisik jika sudah dipakai transaksi). |
| **6** | **Snapshot Reconciliation (`TS202606` vs `TS202609`)** (`snapshot_reconciliations`) | `schema.ts:166`, `seed.ts:321–324` | Hanya 1 baris seed statis (`REC-001`), tidak pernah dihitung otomatis saat import/publish dan tidak ditampilkan di UI. | Hitung otomatis selisih antar snapshot pada `validateImportBatch` / `publishImportBatch`, sediakan `GET /api/v1/data/reconciliations`, dan tampilkan tabel perbandingan varians di `DataGovernancePage`. |
| **7** | **Data Lineage (`data_lineage`)** | `schema.ts:144`, `governanceService.ts:257` | Masih **0 baris** saat seed awal; tidak ada endpoint `GET /api/v1/data/lineage/:entityType/:entityId` dan tidak ada Lineage Drawer di UI. | Isi `data_lineage` pada seed awal serta setiap pembuatan Forecast/MRP/Import, ekspos API lineage, dan tambahkan **Lineage Drawer** yang bisa diklik dari angka KPI maupun baris tabel. |
| **8** | **Parameter Catalog (`TOM16`) & System Settings & Role-Permission Matrix** | `schema.ts:33, 296, 1077`, `OverviewAndGovernancePages.tsx` | `parameter_catalog` read-only; `system_settings` & `role_permissions` tidak punya endpoint edit maupun UI Admin. | Tambah `POST`/`PATCH /data/parameters` (berversi), `PATCH /admin/system-settings`, dan `PUT /admin/roles/:roleId/permissions` dengan pencatatan `before`/`after` di `audit_logs`. |
| **9** | **Aksi Backend yang Belum Terekspos di UI** | `DemandPages.tsx`, `ProductionPages.tsx`, `ProcurementPages.tsx` | Backend sudah punya endpoint untuk: **Review Forecast** (`/demand/forecasts/:id/review`), **Transisi Production Plan** (`/production/plans/:id/transition`), dan **Create/Review Supplier Assessment** (`/procurement/assessments`), tapi tombol/form-nya tidak ada di UI. | Hubungkan langsung tombol & modal di UI masing-masing halaman dengan kontrol permission (`demand.approve`, `production.approve`, `procurement.write`/`approve`). |
| **10** | **Goods Issue Mandiri (`GI`), Movement Reversal (`REVERSAL`), & Production Progress Events** | `schema.ts:715, 760, 795`, `inventoryService.ts:472` | `postGoodsIssue` hanya dipanggil internal oleh Production/Logistics; `REVERSAL` hanya ada di enum schema; `production_progress_events` belum punya endpoint/UI. | Tambah `POST /inventory/goods-issues` (scrap/sample/non-produksi), `POST /inventory/movements/:id/reverse` (hanya via approval, tulis delta berlawanan tanpa hapus baris lama), dan pencatatan *progress milestone* produksi di `ProductionPages`. |
| **11** | **Fitur PRD P1 yang Belum Dibuat Sama Sekali** (`FR-DMD-08` & `FR-INV-09`) | — | Rekomendasi **Dealer Order TOSS** (advisory berbasis stok/order berjalan) dan **Dealer Stock Swap** (pertukaran stok antar dealer) belum ada di backend maupun UI. | Bangun engine advisory read-only `GET /demand/dealer-orders/recommendations` (menampilkan saran alokasi model/qty ke order tanpa auto-commit) dan workflow *Stock Swap* antar gudang/dealer dengan approval kedua pihak. |

---

## 6. Kesenjangan Infrastruktur & Non-Fungsional (Transisi Prototipe → Produksi)

Jika aplikasi dipindahkan dari mode prototipe lokal (`Node.js + node:sqlite`) menuju lingkungan produksi skala penuh sesuai `PRD §11` dan `ARCHITECTURE.md`:

1. **Migrasi Database & Skema Inkremental:**
   - Saat ini `server/db/connection.ts` memakai `node:sqlite` lokal (`data/scm_nexus.db`) dengan 1 file DDL `SCHEMA_VERSION = 1` (`server/db/schema.ts`).
   - **Penerapan benar:** Gunakan **PostgreSQL** (`pg` / Drizzle / Prisma / SQLAlchemy + Alembic) agar mendukung replikasi, pooling koneksi, dan *row-level locking* lintas banyak worker/instance, serta jalankan skrip migrasi versi bertahap (`0001_init.sql`, `0002_attachments.sql`, dst.).
2. **Validasi Schema Terpusat & Pagination Server-Side:**
   - Validasi payload API saat ini ditulis manual per service; daftar tabel besar (`inventory_movements`, `audit_logs`, `public_supply_facts`, `purchase_orders`, `shipments_demo`) mengembalikan seluruh baris tanpa `LIMIT/OFFSET` atau cursor pagination.
   - **Penerapan benar:** Terapkan validator schema terpusat (**Zod**) di middleware Express untuk seluruh `req.body` & `req.query`, serta wajibkan `?page=&limit=&sort=&q=` di semua endpoint list.
3. **Observability & Pengujian E2E Browser (Playwright):**
   - Saat ini tes hanya mencakup `node:test` (`10` unit + `1` E2E API in-memory).
   - **Penerapan benar:** Tambahkan **Playwright E2E suite** (`UAT-01` s.d. `UAT-16` di `TESTING-GUIDE.md`) untuk menguji alur UI nyata termasuk upload/download lampiran file CAR/POD, isolasi login multi-user (Admin, Sales, Procurement, Production, Warehouse, Logistics, Supplier A/B, Auditor), dan larangan `region_scope` lintas wilayah.

---

## 7. Urutan Eksekusi Implementasi yang Disarankan

1. **Gelombang 1 (Integritas Alur, Keamanan, & Bug Logic):**
   - Perbaiki bug double-issue `ISSUE_MATERIALS`, cloning versi `REVISE` Demand Plan, approval guard Transfer & Allocation, validasi `supplier_id` + dropdown supplier dinamis di Admin, serta ekspos tombol Review Forecast / Transisi Production Plan / Assessment di UI.
2. **Gelombang 2 (User-Scoped CRUD, Jobdesk Isolation, & Lampiran Fisik):**
   - Terapkan penegakan `region_scope` & jobdesk-scoped `Overview`/`Approvals`; bangun tabel + endpoint upload/download fisik **CAR & POD** (`attachments` + `storageService`); lengkapi `PATCH`/`CANCEL` draft, `MultiLineItemsBuilder`, dan halaman `/app/profile`.
3. **Gelombang 3 (Master Data CRUD, Governance Lengkap, & Worker/Email Nyata):**
   - Lengkapi CRUD untuk Suppliers, BOM, Capacity, Stock Policies, Route Scenarios, Master Data, Role-Permission Matrix, Data Lineage Drawer, auto Snapshot Reconciliation, parser `TS202609.xlsx`, SMTP email service, serta migrasi Redis Worker & PostgreSQL jika menuju production rollout.
