# SCM Nexus — Toyota Integrated Supply Chain Management

**SCM Nexus** adalah aplikasi web *full-stack* untuk studi kasus **Supply Chain Management (SCM) otomotif (Toyota)** yang menyatukan 5 domain inti (*Demand, Procurement, Production/MRP, Inventory, Logistics*) bersama **Data Governance** dan **Supplier Portal** dalam satu sistem transaksional.

> **Batas Cakupan Akademik:** SCM Nexus adalah prototipe akademik berbasis publikasi terbuka Toyota (`TS202609`, `SDB25`), benchmark industri OICA (`OICA26`), dan transaksi simulasi/operasional. Aplikasi ini **bukan** sistem internal Toyota dan tidak terhubung langsung ke ERP, MES, TMS, atau DMS Toyota.

---

## Ringkasan Arsitektur & Alur Bisnis

### Arsitektur Sistem

```mermaid
flowchart TB
  subgraph Client["Frontend — React 19 + TypeScript + Vite 8 + Tailwind CSS"]
    Pub["Halaman Publik (EN)\nLanding · About · Access Guide"]
    App["Workspace Internal (ID)\nOverview · M1–M5 · Governance · Admin"]
    Sup["Supplier Portal\nTenant-Scoped PO & CAR"]
  end

  subgraph Server["Backend — Express 4 TypeScript Modular Monolith (/api/v1)"]
    Guard["Auth · CSRF · RBAC · Scope Policy · Zod Validation"]
    Domain["Pure Domain Engine (server/domain/rules.ts)\nForecast (SES/MA/SN) · MRP/EOQ · PO Valuation · CO2e"]
    Svc["Transactional Services (server/services/*)\nM1–M5 · Governance · Workflow · Audit · Ledger"]
    Worker["Background Job Runner (DB-tracked, in-process)"]
  end

  subgraph Storage["Persistence & Files (Dual Engine)"]
    SQLite[("SQLite (node:sqlite)\nDev / Demo / Automated Test")]
    PG[("PostgreSQL / Supabase\nProduction System of Record")]
    Files[("Local Upload Dir / Supabase Private Storage\nWorkbooks · CAR Evidence · POD")]
  end

  Pub & App & Sup -->|REST JSON + Session Cookie / Bearer| Guard
  Guard --> Svc
  Svc --> Domain
  Svc --> Worker
  Svc & Worker --> SQLite
  Svc & Worker --> PG
  Svc --> Files
```

### Alur Transaksi Lintas Modul (M1 → M5)

```mermaid
flowchart LR
  Data["Excel Toyota / OICA\n+ Dynamic CRUD"] --> M1["M1 Demand\nForecast (SN/MA/SES)\nDealer Order → Demand Plan"]
  M1 -->|"Gate 2-Tahap\nRELEASED_TO_PRODUCTION"| M3["M3 Production & MRP\nBOM Explosion · Netting\nLead-Time Offset & EOQ"]
  M3 -->|"SHORTAGE → PR"| M2["M2 Procurement\nSupplier Eligibility · CAR\nPR → PO (Valuasi) → Konfirmasi"]
  M2 -->|"GRN Komponen\n(Single-Owner M4)"| M4["M4 Inventory\nImmutable Ledger\nROP · DOS · Transfer · Swap"]
  M3 -->|"GI Material & FG Ref\n→ GRN Kendaraan Jadi"| M4
  M4 -->|"Alokasi Disetujui\n& Reservasi Stok"| M5["M5 Logistics\nShipment · Dispatch\nOrdered Tracking · POD · CO2e"]
```

---

## Fitur Utama & Peningkatan Terkini

| Modul | Kapabilitas Utama |
|---|---|
| **M1 — Demand & Sales Planning** | Analisis penjualan lintas wilayah dengan **Dynamic CRUD** (`USER-INPUT` terpisah dari `REAL_PUBLIC`), **Forecast Bulanan** (Seasonal Naive, Moving Average, dan **Single Exponential Smoothing $\alpha$**) lengkap dengan **WAPE, Bias, dan perbandingan akurasi metode**, Dealer Order, Demand Plan berversi dengan **gerbang 2 tahap** (`APPROVED` ≠ `RELEASED_TO_PRODUCTION`), dan rekomendasi TOSS. |
| **M2 — Supplier & Procurement** | Direktori pemasok & kualifikasi katalog (`lead_time_days`, `unit_price`), penilaian rubrik, Corrective Action Request (CAR) + lampiran bukti, multi-line PR → PO dengan **valuasi finansial otomatis** (`ordered_qty × unit_price`) dan KPI **Nilai PO Aktif**, serta **Supplier Portal** terisolasi per tenant (`SUP-001` / `SUP-002`). |
| **M3 — Production & Material Planning** | Manajemen pabrik, skenario kapasitas, revisi BOM aktif tunggal, Production Plan, **MRP immutable** dengan *netting* (`AVAILABLE`, `ON_ORDER`, `SHORTAGE`), **Lead-Time Backward Scheduling** (`Tgl Rilis Order = Need-By − Lead Time`) dan **Wilson EOQ** ($\lceil\sqrt{2DS/H}\rceil$), serta siklus hidup Production Order. |
| **M4 — Inventory & Warehouse Control** | Pemilik tunggal pembukuan stok fisik (**Single-Owner GRN**), buku besar *append-only* (`inventory_movements`) + *reversal*, Goods Receipt/Issue, transfer antar-gudang + pencatatan *shrinkage*, kebijakan ROP/DOS, peringatan stok, dan Dealer Stock Swap. |
| **M5 — Logistics & Fulfillment** | Alokasi kendaraan berpersetujuan + reservasi stok, skenario rute (darat/laut/kereta), Shipment & Dispatch, pelacakan *milestone* berurutan, Proof of Delivery (POD penuh/parsial + lampiran), dan estimasi CO2e kondisional (*"Belum dihitung"* jika faktor emisi kosong). |
| **Data Governance & Admin** | Pipeline impor Excel `stage → validate → publish` (Toyota `TS202609` 5 tab inti + 3 tab detail, OICA `OICA26` terisolasi), **Snapshot Reconciliation**, **Data Lineage**, Traceability Modal lintas dokumen, RBAC 8 peran + Record Scope, serta Audit Log menyeluruh. |

---

## Quick Start (Lokal)

### Prasyarat
- **Node.js** `>= 22.14` (menggunakan `node:sqlite` bawaan untuk dev/test)
- **npm** `>= 10`

### 1. Mode Development (SQLite Lokal — Tanpa Setup Database Eksternal)

```bash
npm install
npm run dev
```

Aplikasi (frontend + backend API) langsung tersedia di **`http://localhost:3000`**. Saat pertama kali berjalan, migrasi skema (v5) dan seed demo dijalankan otomatis pada `./data/scm_nexus.db`.

### 2. Pengujian, Type-Check & Build Production

```bash
npm run lint    # TypeScript check (tsc --noEmit)
npm test        # Unit, schema migration, parser, & full-stack API tests (SQLite in-memory)
npm run build   # Vite 8 code-split client build + esbuild server bundle (dist/server.mjs)
npm start       # Menjalankan server production dari dist/server.mjs
```

### 3. Docker Compose (Demo Lokal dengan PostgreSQL)

```bash
docker compose up --build
```

> Compose adalah konfigurasi **demo lokal** (PostgreSQL lokal + akun demo aktif, password default `DemoPass2026!`, di-bind ke `localhost:3000`). Untuk **production**, jalankan dengan `NODE_ENV=production`, `DATABASE_URL` PostgreSQL/Supabase, serta `INITIAL_ADMIN_EMAIL` dan `INITIAL_ADMIN_PASSWORD` (minimal 16 karakter); akun demo otomatis dinonaktifkan.

---

## Deploy ke Vercel

Frontend disajikan sebagai SPA statis dari `dist/`, sedangkan `/api/v1/*` dijalankan oleh satu Serverless Function ([api/index.ts](api/index.ts)). Konfigurasinya ada di [vercel.json](vercel.json). Docker tidak dipakai.

### Environment Variables

| Variabel | Wajib | Catatan |
|---|---|---|
| `DATABASE_URL` | Ya | String **Transaction pooler** (port `6543`) atau **Session pooler** (port `5432`) dari Supabase > Connect. Keduanya IPv4; host langsung `db.<ref>.supabase.co` hanya IPv6 dan tidak bisa dipakai. Untuk serverless disarankan Transaction pooler. |
| `SUPABASE_URL` | Ya | URL proyek Supabase. |
| `SUPABASE_SERVICE_ROLE_KEY` | Ya | Rahasia, hanya untuk server. Tanpa ini unggah lampiran dan impor workbook ditolak (503). |
| `SUPABASE_STORAGE_BUCKET` | Tidak | Default `scm-nexus-attachments` (bucket privat). |
| `APP_URL` | Ya | Domain deployment, dipakai pada tautan reset password. |
| `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD`, `INITIAL_ADMIN_NAME` | Saat inisialisasi | Password minimal 16 karakter. Akun `@scmnexus.demo` diblokir di production, kecuali `ALLOW_DEMO_ACCOUNTS=true`. |
| `SKIP_STARTUP_MIGRATIONS`, `SKIP_STARTUP_SEED` | Saat inisialisasi | Di Vercel default `true`, sehingga cold start tidak menjalankan migrasi dan seed. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Tidak | Email reset password. |
| `ALLOW_DEMO_ACCOUNTS` | Tidak | `true` membuat akun demo yang sudah ACTIVE di database bisa login. Password default-nya tertulis di README ini, jadi siapa pun yang membacanya bisa masuk sebagai admin. Hapus variabel ini untuk mematikannya. |
| `PG_POOL_MAX` | Tidak | Koneksi per instance, default `2` di Vercel. |

Jangan menambahkan `NODE_ENV` di dashboard: nilai `production` saat build membuat npm melewati devDependencies. Function sudah memakai `production` secara default.

### Langkah deploy

1. Di Vercel pilih **Add New > Project**, lalu impor repositori ini. Biarkan pengaturan build mengikuti `vercel.json`.
2. Isi Environment Variables di atas. Untuk deploy pertama tambahkan `SKIP_STARTUP_MIGRATIONS=false` dan `SKIP_STARTUP_SEED=false`.
3. Klik **Deploy**, buka `https://<domain>/api/v1/health`, lalu login dengan akun admin awal.
4. Hapus kedua variabel `SKIP_STARTUP_*` dan akun admin awal dari dashboard, lalu **Redeploy**.

Ulangi langkah 2 dan 4 untuk `SKIP_STARTUP_MIGRATIONS` setiap kali ada file migrasi baru.

### Keterbatasan serverless

- Request dan response function dibatasi sekitar **4,5 MB**. Lampiran (batas aplikasi 10 MB) dan workbook (15 MB) yang lebih besar dari itu ditolak Vercel dengan `413`.
- Job latar selalu dijalankan sinkron di dalam request (batas `maxDuration` 60 detik).
- Pembatas percobaan yang disimpan di memori berlaku per instance, bukan global.

---

## Konfigurasi Lingkungan

Prioritas pembacaan variabel: **Process Env → `.env.local` → `.env`**. Jangan pernah commit secret ke Git. Lihat `.env.example` sebagai template.

| Variabel | Default | Kegunaan |
|---|---|---|
| `PORT` | `3000` | Port HTTP server Express & Vite middleware. |
| `NODE_ENV` | `development` | `development` (Vite middleware) atau `production` (static `dist/`). |
| `DB_ENGINE` | Auto | `sqlite` atau `postgres`. Tanpa `DATABASE_URL`, development memakai SQLite. |
| `DATABASE_URL` | *(kosong)* | Connection string PostgreSQL/Supabase. Wajib untuk runtime production normal. |
| `DB_PATH` | `./data/scm_nexus.db` | Lokasi file database SQLite lokal. |
| `ALLOW_SQLITE_PRODUCTION` | `false` | Harus `true` jika sengaja memakai SQLite pada `NODE_ENV=production`. |
| `UPLOAD_DIR` | `./data/uploads` | Direktori penyimpanan lokal untuk workbook, bukti CAR, dan POD. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` | *(opsional)* | Mengaktifkan penyimpanan lampiran ke Supabase Private Storage (`scm-nexus-attachments`). |
| `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD`, `INITIAL_ADMIN_NAME` | *(wajib prod)* | Bootstrap admin pertama pada mode production (password ≥ 16 karakter). |
| `SEED_DEMO_PASSWORD` | `ScmNexusDemo!2026` | Password akun demo saat database pertama kali di-seed (`DemoPass2026!` di Compose). |
| `RUN_LIVE_SUPABASE_TESTS` | `false` | Set `true` untuk mengaktifkan tes read-only terhadap database PostgreSQL live. |
| `APP_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | *(opsional)* | Pengiriman email reset password (tanpa SMTP, token ditampilkan pada fallback dev). |

---

## Akun Demo & Batasan Akses (RBAC + Scope)

Password default lokal: **`ScmNexusDemo!2026`** (Docker Compose: **`DemoPass2026!`**).

| Peran (`role_code`) | Email | Scope Wilayah / Tenant | Tanggung Jawab Utama |
|---|---|---|---|
| **System Administrator** (`SYSTEM_ADMIN`) | `admin@scmnexus.demo` | Global | Semua modul, impor Excel, tata kelola data, pengguna, peran, pengaturan. |
| **Sales & Demand Planner** (`SALES_PLANNER`) | `sales@scmnexus.demo` | Global | Analisis penjualan, Dynamic CRUD fakta pasok, Forecast, Dealer Order, Demand Plan. |
| **Procurement Officer** (`PROCUREMENT_OFFICER`) | `procurement@scmnexus.demo` | Global | Pemasok & katalog harga/lead time, Assessment, CAR, PR, dan PO. |
| **Production & Material Planner** (`PRODUCTION_PLANNER`) | `production@scmnexus.demo` | Global | Pabrik, kapasitas, BOM, Production Plan, MRP (EOQ/Lead-Time), Production Order. |
| **Warehouse & Inventory Staff** (`WAREHOUSE_STAFF`) | `warehouse@scmnexus.demo` | `JAPAN` (`REG_JP`) | Saldo stok, GRN komponen & kendaraan jadi, GI, Transfer, Policy, Swap. |
| **Logistics Coordinator** (`LOGISTICS_COORDINATOR`) | `logistics@scmnexus.demo` | Global | Alokasi kendaraan, Route Scenario, Shipment, Dispatch, Tracking, POD, CO2e. |
| **Supplier Portal User A** (`SUPPLIER_USER`) | `supplier.a@scmnexus.demo` | `SUP-001` | Hanya melihat & mengonfirmasi PO serta menanggapi CAR milik `SUP-001`. |
| **Supplier Portal User B** (`SUPPLIER_USER`) | `supplier.b@scmnexus.demo` | `SUP-002` | Hanya melihat & mengonfirmasi PO serta menanggapi CAR milik `SUP-002`. |
| **Management / Auditor** (`MANAGEMENT_AUDITOR`) | `auditor@scmnexus.demo` | Global (Read-Only) | Dasbor eksekutif, laporan, lineage, audit log, dan traceability tanpa izin ubah. |

---

## Peta Direktori Proyek

```text
├── server.ts                  # Entrypoint HTTP server (Express + Vite dev / static prod)
├── server/
│   ├── config/                # Pemuatan variabel lingkungan (.env.local → .env)
│   ├── domain/                # Pure business rules & formulas (rules.ts + rules.test.ts)
│   ├── db/                    # Dual SQLite/PG adapter, schema.ts (v5), seed.ts, migrations 001–005
│   ├── services/              # Transactional domain services (M1–M5, Governance, Auth, Parsers)
│   ├── validation/            # Zod request validation schemas
│   └── routes/                # REST API router (/api/v1 — 161 route registrations)
├── src/
│   ├── pages/                 # Code-split lazy pages (Public EN + Workspace ID + Supplier Portal)
│   ├── components/            # AppShell, Primitives (InfoTooltip, Card, Modal), EntityExtensions
│   └── lib/                   # API client, authContext, router, Bahasa Indonesia formatters
├── docs/                      # Dokumentasi (indeks di docs/README.md)
│   ├── product/               # PRD, alur aplikasi, arahan desain
│   ├── technical/             # Arsitektur, API, skema DB, pengujian
│   ├── diagrams/              # Flowchart, DFD, user flow
│   ├── guides/                # Panduan pengguna & demo
│   ├── adr/                   # Architecture Decision Records
│   ├── audit/                 # Laporan audit & baseline
│   └── production/            # Status fitur & keterlacakan
├── scripts/                   # Migrasi, backup, restore, dan SQL utilitas
├── graphify-out/              # Graf pengetahuan kode (hasil generate 'graphify')
├── GLOSSARY.md                # Kamus istilah domain resmi
└── data toyota/               # (Git-ignored) Workbook lokal sumber Toyota & OICA
```

---

## Catatan Keamanan & Keterbatasan Teknis (Transparan)

1. **Dependensi `xlsx` (`0.18.5`)**: Terdaftar memiliki kerentanan High (*Prototype Pollution* & *ReDoS*) dari SheetJS tanpa patch resmi di registry npm. Dipertahankan sementara demi kompatibilitas penuh parser multi-sheet `.xlsx`/`.xls`/`.csv` Toyota & OICA; upload workbook dibatasi hanya untuk peran terotorisasi (`data.import`) dengan validasi ukuran & ekstensi.
2. **Background Jobs**: Status job direkam di tabel `background_jobs`, namun eksekusi dan retry dijalankan melalui timer *in-process* (bukan worker terdistribusi/durable lintas restart).
3. **Verifikasi PostgreSQL Live**: Suite `npm test` berjalan pada SQLite in-memory terisolasi. Tes integritas Supabase PostgreSQL bersifat *opt-in* (`RUN_LIVE_SUPABASE_TESTS=true`).

---

## Peta Dokumentasi Lanjutan

| Dokumen | Isi & Target Pembaca |
|---|---|
| [`GLOSSARY.md`](GLOSSARY.md) | Kamus resmi istilah SCM & provenance yang digunakan di seluruh aplikasi. |
| [`docs/guides/USER-GUIDE-AND-DEMO.md`](docs/guides/USER-GUIDE-AND-DEMO.md) | Panduan pengguna per peran, Dynamic CRUD, naskah demo presentasi 15 menit, & matriks Q&A dosen. |
| [`docs/technical/API-REFERENCE.md`](docs/technical/API-REFERENCE.md) | Referensi lengkap 161 endpoint REST `/api/v1`, kontrak keamanan, RBAC, scope, & idempotency. |
| [`docs/technical/DATABASE-SCHEMA.md`](docs/technical/DATABASE-SCHEMA.md) | Referensi 78/79 tabel (domain D1–D11), riwayat migrasi `001`–`005`, dan invarian integritas data. |
| [`docs/adr/`](docs/adr/) | Architecture Decision Records (`0001`–`0004`) untuk keputusan desain utama. |
| [`docs/technical/ARCHITECTURE.md`](docs/technical/ARCHITECTURE.md) | Desain arsitektur mendalam, alur data, dan tanggung jawab komponen. |
| [`docs/product/PRD_SCM_Nexus_Toyota.md`](docs/product/PRD_SCM_Nexus_Toyota.md) | Product Requirements Document awal & 67 kebutuhan fungsional (P0/P1). |
| [`docs/technical/TESTING-GUIDE.md`](docs/technical/TESTING-GUIDE.md) | Strategi dan panduan pengujian otomatis. |
| [`docs/production/`](docs/production/) | Catatan baseline audit, status fitur, dan matriks keterlacakan kebutuhan. |
