# Laporan Lengkap Perubahan, Masalah, Solusi & Sisa Masalah — SCM Nexus

> **Repository:** `https://github.com/AL-Qudzzz/Nexus-SCM.git` (lokal di [c:/Users/HP/Documents/PROJECT/SCM Nexus](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus), `HEAD` tetap di `84cb1f9`, belum ada `git commit`/`push`).  
> **Server Lokal:** Sudah dimatikan (`npm run dev` dibersihkan).  
> **File Terlindungi (Tidak Disentuh):** [`.env`](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/.env) (`13:30:37`), `.env.local` (`17:21:42`), `data/scm_nexus.db` (`14:00:50`), dan `data toyota/` (`14:43:07`).

---

## 1. Ringkasan Posisi Git & Statistik Perubahan

Dibandingkan `origin/main` (`84cb1f9`), working tree saat ini mencatat:
- **43 file terlacak dimodifikasi (`M`)**: `14.903 insertions(+)`, `5.787 deletions(-)`
- **12 file baru (`??`)**: `.dockerignore`, `Dockerfile`, [003_provenance_classification.sql](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/db/migrations/003_provenance_classification.sql), [004_dynamic_crud_and_integrity.sql](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/db/migrations/004_dynamic_crud_and_integrity.sql), [schema.test.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/db/schema.test.ts), [envConfig.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/envConfig.ts), [loadEnv.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/loadEnv.ts), [runtimeConfig.test.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/runtimeConfig.test.ts), [oicaWorkbookParser.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/services/oicaWorkbookParser.ts), [oicaWorkbookParser.test.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/services/oicaWorkbookParser.test.ts), [toyotaWorkbookParser.test.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/services/toyotaWorkbookParser.test.ts), [format.test.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/src/lib/format.test.ts).
- **3 staged deletions (`D` di Git index saja, file fisik masih di disk):** `data/scm_nexus.db`, `data/scm_nexus.db-shm`, `data/scm_nexus.db-wal` (efek `git rm --cached` agar DB lokal tidak ter-commit lagi setelah `.gitignore` meng-ignore `data/` & `data toyota/`).

---

## 2. Kronologi Perubahan: GitHub Temanmu vs Zed AI (`gpt 6 luna`) vs Perbaikan Swarm

### A. Basis Awal di GitHub (`1cfc946`..`84cb1f9`, Temanmu)
- Aplikasi monolith modular Express 4 + React 19 + Vite 8, adapter ganda SQLite (`node:sqlite`) & PostgreSQL (`pg.Pool`), 77/78 tabel, modul M1–M5, Supplier Portal terisolasi, *append-only inventory ledger*, dan dokumentasi PRD/DFD/Flowchart/Production.
- Namun memiliki beberapa bug pasca-*hardening* `84cb1f9` (mismatch kontrak Assessment/Gudang/PO/Attainment/Transfer FG/Allocation, *lost update* `STOCK_ADJUSTMENT` & POD, email reset password produksi terputus, dan klaim `docs/production/*` terlalu optimistis).

### B. Yang Diubah Zed AI (`gpt 6 luna`, Sebelum Sesi Swarm Ini)
1. **Hal positif dari `gpt 6 luna`:**
   - Menulis ulang parser workbook Toyota & membuat parser OICA berbahasa Indonesia agar sesuai file sumber `data toyota/`.
   - Menambahkan migrasi Schema v3 (`003_provenance_classification.sql`) agar data seed formula lama (`BATCH-SEED-001`) tidak lagi diklaim sebagai `REAL_PUBLIC`, melainkan `SYNTHETIC` (`DEMO-TOYOTA` / `DEMO-OICA`).
   - Memperbaiki hardcoded `'TS202609'`/`'POST_2022_01'` saat `publishImportBatch`, memblokir `@scmnexus.demo` saat `NODE_ENV=production`, menambahkan `Dockerfile`, `envConfig.ts`, serta mengoreksi klaim berlebihan di `docs/production/*.md`.
2. **Masalah/regresi yang ditinggalkan `gpt 6 luna`:**
   - Mengubah UI ke Bahasa Indonesia setengah jalan (sebagian `DemandPages.tsx` & `OverviewAndGovernancePages.tsx` berbahasa campuran Inggris–Indonesia, muncul string `"Gudangs"`/`"Komponens"`, sementara M2–M5 & `EntityExtensions.tsx` masih 100% Inggris).
   - Menambahkan regex faktual salah (`PRE_2022_01` → `'post-2022'`) di `DemandPages.tsx`.
   - Tidak menyesuaikan `getExecutiveReportData`, `buildDatasetExport`, dan `getProductionAttainment` setelah reklasifikasi v3 sehingga ketiganya mengembalikan `[]` jika belum impor Excel.
   - Parser OICA hanya mendukung header Bahasa Indonesia (`SATUAN`/`PERUBAHAN`), dan region detail Toyota (`LATIN_AMERICA`, `OCEANIA`, dll.) belum terdaftar di `regions`.
   - Melewatkan seluruh bug kontrak UI-API M2–M5, celah *lost update*, email reset password, dan teks *AI-slop* UI.

### C. Masalah & Solusi yang Diterapkan Tim Swarm

#### 1. Data Dinamis (Excel Awal + CRUD Langsung & Pipeline Transaksi ke Analitik)
- **Masalah:** Tabel fakta pasokan (`public_supply_facts`) dan benchmark industri (`industry_production_benchmarks`) sebelumnya hanya bisa diisi via seed atau upload Excel, sehingga pengguna tidak bisa menambah/mengubah data langsung dari aplikasi tanpa membuat file Excel baru. Selain itu beberapa laporan/grafik mengosongkan data setelah reklasifikasi Schema v3.
- **Solusi:**
  - **CRUD Fakta Supply/Penjualan (`POST/PATCH/DELETE /api/v1/demand/sales-facts` & `/api/v1/data/supply-facts`):** Diterapkan di [demandService.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/services/demandService.ts), [api.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/routes/api.ts), dan [DemandPages.tsx](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/src/pages/DemandPages.tsx) dengan filter `source_mode` (`COMBINED`, `OFFICIAL`, `OPERATIONAL`, `USER_INPUT`) serta pemilihan `sourceMode` di Forecast. Baris resmi `REAL_PUBLIC` dilindungi (`403 OFFICIAL_RECORD_PROTECTED`), sementara baris CRUD (`USER-INPUT`) bertanda `SYNTHETIC` dan langsung masuk grafik, pangsa wilayah, laporan, dan audit/lineage.
  - **CRUD Benchmark Industri (`GET/POST/PATCH/DELETE /api/v1/data/benchmarks`):** Diterapkan di [governanceService.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/services/governanceService.ts) & [OverviewAndGovernancePages.tsx](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/src/pages/OverviewAndGovernancePages.tsx) (baris resmi OICA `INDUSTRY_CONTEXT` dilindungi `403`).
  - **Master Data CRUD 7 Entitas Penuh:** Menambah `FACTORY` + validasi ketat enum gudang + mode Edit & status toggle pada `MODEL`, `PART`, `WAREHOUSE`, `DEALER`, `CARRIER`, `FACTORY`, dan `SUPPLIER`.
  - **Aliran Transaksi Operasional Live:** Penyelesaian produksi, FG GRN, pemenuhan Dealer Order, POD, PO, saldo stok, dan entri CRUD kini otomatis teragregasi ke `/overview` (`liveOperations`), `/reports/executive` (`liveOperationalSummary`, `operationalMonthly`, `operationalAnnual`, `allBenchmarks`), `/demand/sales` (`operationalActivity`), dan `/production/attainment` (`operationalProductionContext`).

#### 2. Perbaikan Backend, Skema v4, Keamanan & Domain M1–M5
- **Skema v4 (SQLite + PostgreSQL):** [schema.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/db/schema.ts) dan [004_dynamic_crud_and_integrity.sql](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/db/migrations/004_dynamic_crud_and_integrity.sql) menambahkan `document_sequences`, `supplier_parts_demo.unit_price`, status PO `REJECTED`, mutasi `TRANSFER_SHRINKAGE`, dokumen `DOC-USER-INPUT-*`, setting approval `DEALER_STOCK_SWAP`, serta 5 region detail (`REG_LA`, `REG_OC`, `REG_ME`, `REG_AF`, `REG_OTH`).
- **Auth, Validasi & Infra Lokal:**
  - `/auth/forgot-password` memanggil `dispatchPasswordResetWithEmail` ([authService.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/services/authService.ts)) tanpa bergantung `devResetToken`; link reset di [emailService.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/services/emailService.ts) diperbaiki ke `/reset-password?token=...`.
  - Reset window `login_rate_limits` + limit per IP; pengetatan CSRF (`Origin`/`Referer` wajib untuk mutasi berbasis cookie); `/auth/demo-autofill` dibatasi ke akun seed terverifikasi; rute `/assets/aistudio` diblokir `404` dan `/favicon.ico` ditangani `204` di [server.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server.ts); validasi Zod diperluas dari `5` menjadi **`81` panggilan `parseOrThrow`** di [api.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/routes/api.ts) & [schemas.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/validation/schemas.ts); `await db.close()` ditambahkan di [supabase-backup.mjs](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/scripts/supabase-backup.mjs).
- **Concurrency, Scope & Domain M1–M5:**
  - Penomoran dokumen atomik lewat `document_sequences` + tahun dinamis ([helpers.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/services/helpers.ts)).
  - Pengecekan *optimistic locking* (`changes === 0` → `409 CONCURRENCY_CONFLICT`) pada `STOCK_ADJUSTMENT` ([workflowService.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/services/workflowService.ts)) dan POD dealer receipt ([logisticsService.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/services/logisticsService.ts)).
  - Penambahan `assertRegionScope`/`assertWarehouseScope`/`assertDealerScope` di `getSupplierDetail`, `recordProofOfDelivery`, dan `transitionDealerSwap`.
  - Perbaikan `getRegionalAnalysis` ([demandService.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/services/demandService.ts)) agar `latestPeriod` pangsa wilayah tidak blank ketika ada data `GLOBAL` periode baru.
  - Perbaikan M2–M5 & Governance: assessment rubric/status, PO `REJECT`, PR parsial, `(1 + scrap_factor)` pada `ISSUE_MATERIALS`, update `completed_qty` saat `PROGRESS`, `TRANSFER_SHRINKAGE`, approval `DEALER_STOCK_SWAP`, `TOM16_VEHICLE_MASS`, penghormatan keputusan `PRIMARY` pada `snapshot_reconciliations`, link traceability `/app/production/mrp-runs/:id`, dan header OICA Inggris.

#### 3. Overhaul UI Minimalis (Hover `InfoTooltip`) & Perbaikan Kontrak UI-API
- **Minimalis & Anti-AI-Slop:** Komponen **`InfoTooltip`** (hover/focus/klik-pin/`Esc`) & `ProvenanceTag` ditambahkan di [Primitives.tsx](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/src/components/ui/Primitives.tsx), seluruh label disatukan ke Bahasa Indonesia enterprise ([format.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/src/lib/format.ts)), teks filler/mockup landing & banner berulang dihilangkan ([PublicPages.tsx](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/src/pages/PublicPages.tsx), [AppShell.tsx](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/src/components/layout/AppShell.tsx), [OverviewAndGovernancePages.tsx](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/src/pages/OverviewAndGovernancePages.tsx), [ProcurementPages.tsx](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/src/pages/ProcurementPages.tsx), [SupplierPortalPages.tsx](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/src/pages/SupplierPortalPages.tsx)), dan penjelasan rumus/aturan dipindah ke ikon hover `(i)`.
- **Kontrak UI-API Diperbaiki:** Hasil grep di seluruh `src/` mengonfirmasi **`0` referensi rusak tersisa** (Assessment `rubricCategory`/`REVIEWED`, `unit_price`, PO `REJECT`, Warehouse enum, Production `attainmentPct`/`total_completed_qty`/`materials_issued_at`/`occurred_at`/BOM `DRAFT`, `BUG-009` Transfer `PART`+`FINISHED_GOOD` di [InventoryPages.tsx](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/src/pages/InventoryPages.tsx), modal Alokasi/Shipment/Tracking/Rute di [LogisticsPages.tsx](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/src/pages/LogisticsPages.tsx), `att.created_at` di [EntityExtensions.tsx](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/src/components/ui/EntityExtensions.tsx), `ev.aggregate_type`, dan `l.line_id`).

---

## 3. Hasil Verifikasi Teknis Terbaru (Dijalankan Setelah Seluruh Edit)

| Pemeriksaan | Hasil Observasi Aktual |
|---|---|
| `npm run lint` (`tsc --noEmit`) | **Exit 0** (0 error) |
| `npx tsc --noEmit --strict` | **Exit 0** (0 error) |
| `npm test` | **Exit 0 — 30 test: 29 PASS, 0 FAIL, 1 SKIPPED** (`Live Supabase PostgreSQL Non-Destructive Connectivity & Seed Integrity Check # SKIP Set RUN_LIVE_SUPABASE_TESTS=true to opt in to the live database check.`) |
| `npm run build` (`vite build` + `build:server`) | **Exit 0** (`vite`: `2275` modules dalam `1.50s` → JS `1,602.55 kB` [gzip `385.33 kB`], CSS `44.48 kB`; `dist/server.mjs` `684.4 kb` dalam `34ms`). Vite mengeluarkan warning ukuran chunk `> 500 kB`. |
| `npm audit --omit=dev` | **Exit 1 — 1 High Severity Vulnerability** pada `xlsx *` (`GHSA-4r6h-8v6p-xvw6` Prototype Pollution & `GHSA-5pgg-2g8v-p4x9` ReDoS, **belum ada fix tersedia**). |

---

## 4. Masalah & Batasan yang Masih Ada Secara Jujur (Belum Terselesaikan)

1. **Keamanan Dependensi & Konflik `npm ci` ([package.json](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/package.json), [Dockerfile](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/Dockerfile)):**
   - Paket **`xlsx`** masih menyimpan kerentanan *High Severity* tanpa patch resmi (butuh migrasi ke library seperti `exceljs` jika ingin bebas CVE).
   - Konflik peer **`esbuild@^0.25.0`** vs kebutuhan Vite 8 (`^0.27.0 || ^0.28.0`) belum diubah di `package.json`, sehingga `npm ci` (termasuk di `Dockerfile:6`) tetap gagal tanpa flag `--legacy-peer-deps`.
   - Paket **`@google/genai`** dan **`motion`** masih tercatat di `package.json` meskipun referensi kode sumbernya `0`.
2. **Koneksi Live Supabase PostgreSQL & Migrasi v3/v4 Belum Teruji Online:**
   - Tes konektivitas live PostgreSQL masih **SKIPPED** (butuh `RUN_LIVE_SUPABASE_TESTS=true` + jaringan/DNS yang menjangkau `DATABASE_URL`). Artinya migrasi [003_provenance_classification.sql](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/db/migrations/003_provenance_classification.sql) dan [004_dynamic_crud_and_integrity.sql](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/db/migrations/004_dynamic_crud_and_integrity.sql) diverifikasi via SQLite `:memory:` dan inspeksi SQL, **belum dieksekusi langsung ke database PostgreSQL remote**.
3. **Background Job Worker & Restore Script ([workerService.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server/services/workerService.ts), [supabase-restore.mjs](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/scripts/supabase-restore.mjs)):**
   - Eksekusi & retry job masih memakai **`setImmediate` / `setTimeout` di memori proses** (`workerService.ts:104, 126`); job yang sedang `QUEUED` atau retry tidak akan pulih jika server restart.
   - `scripts/supabase-restore.mjs` (L30) masih berupa *stub* yang hanya mencetak instruksi manual `pg_restore` / `psql`.
4. **Ukuran Bundle, Aset Gambar Yatim & Folder `public/assets/aistudio/`:**
   - Bundle JS frontend berukuran **`1.602,55 kB`** (`> 500 kB`) karena belum memakai code-splitting (`React.lazy`).
   - Seluruh **9 gambar JPG** di [src/assets/images/](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/src/assets/images) kini berstatus tidak terpakai (`0` referensi di `src/` / `index.html`) setelah elemen dekoratif mockup AI-slop dihapus.
   - 13 file dokumen internal di [public/assets/aistudio/](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/public/assets/aistudio) masih ikut tersalin ke `dist/assets/aistudio/` saat build (aman jika dijalankan lewat [server.ts](file:///c:/Users/HP/Documents/PROJECT/SCM%20Nexus/server.ts) yang memblokir `/assets/aistudio` dengan `404`, namun tetap akan terekspos bila `dist/` di-serve langsung oleh Nginx/Vercel tanpa rule blokir).
5. **Pengujian Browser Otomatis Permanen & Kedalaman Model SCM:**
   - Belum ada file test **Playwright** permanen di dalam `npm test` (verifikasi browser saat QA dijalankan secara interaktif oleh agen QA, bukan test regresi permanen di repo).
   - Secara metodologi SCM tingkat lanjut: Forecast M1 masih memakai *Seasonal Naive* / *Moving Average* agregat (belum *Holt-Winters* / disagregasi per SKU), MRP M3 masih *single-level BOM* tanpa *backward scheduling* & *lot-sizing* (MOQ/EOQ), dan Procurement M2 memiliki `unit_price` per part tetapi belum menghitung nilai total PO atau *3-way invoice matching*.
6. **Ketidakseragaman Dokumentasi Lama (`docs/*.md`):**
   - 9 file di `docs/` (termasuk `PRD_SCM_Nexus_Toyota.md`, `TECHNICAL-REQUIREMENTS.md`, `IMPLEMENTATION.md`, `TESTING-GUIDE.md`, `AI-AGENTS.md`, `design.md`, `DOCUMENT-CONSISTENCY-CHECK.md`, `SCM_Nexus_DFD_Level_0_1_2.md`, dan 2 kemunculan di `ARCHITECTURE.md`) masih menyebut teknologi konsep awal (`Next.js`, `FastAPI`, `SQLAlchemy`, `Celery`, `Pytest`, `Playwright`), dan `docs/production/*.md` belum diperbarui lagi untuk mencatat penambahan Schema v4 + Dynamic CRUD setelah perubahan `gpt 6 luna`.
7. **Status Git Masih Uncommitted:** Seluruh 43 file `M`, 12 file `??`, dan 3 staged deletion `data/scm_nexus.db*` masih berada di working tree lokal menunggu review & keputusan commit-mu.
