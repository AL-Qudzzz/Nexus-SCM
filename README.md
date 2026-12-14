# SCM Nexus

SCM Nexus adalah prototipe akademik untuk memodelkan proses supply chain otomotif dengan studi kasus Toyota. Aplikasi menghubungkan data publik yang tersedia, benchmark industri, dan transaksi demonstrasi dalam satu workflow. Aplikasi ini **bukan** sistem internal Toyota dan tidak terhubung ke ERP, MES, DMS, atau sistem produksi Toyota.

## Cakupan aplikasi

- **Demand & Sales Planning**: data penjualan, forecast, pesanan dealer, dan demand plan.
- **Supplier Collaboration & Procurement**: supplier demo, penilaian, corrective action, purchase request/order, konfirmasi, dan penerimaan.
- **Production & Material Planning**: rencana produksi, kapasitas, BOM, MRP, dan production order.
- **Inventory & Warehouse**: saldo dan ledger stok, penerimaan/pengeluaran, transfer, serta kebijakan persediaan.
- **Logistics & Fulfillment**: alokasi, shipment, dispatch, event tracking, dan proof of delivery.
- **Data Governance**: katalog sumber, impor, validasi, publikasi, lineage, dan rekonsiliasi snapshot.

Alur demo lintas modul yang disiapkan adalah:

`Data penjualan + pesanan dealer → demand plan → production plan → BOM/MRP → procurement/receipt bila ada shortage → produksi → stok barang jadi → alokasi → shipment → tracking → proof of delivery`

Aktivitas operasional pada alur tersebut adalah **data sintetis untuk demonstrasi**, bukan catatan transaksi Toyota.

## Arsitektur dan database

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, Recharts, dan Lucide.
- **Backend**: Express modular monolith. Aturan bisnis dan workflow berada di `server/domain`, `server/services`, dan `server/routes`.
- **Database development/test**: SQLite melalui `node:sqlite`, default di `data/scm_nexus.db`. Migrasi dan seed awal dijalankan saat server mulai.
- **Database production**: PostgreSQL melalui `DATABASE_URL` (termasuk Supabase PostgreSQL). Runtime production tidak otomatis turun ke SQLite jika konfigurasi PostgreSQL tidak tersedia.
- **Penyimpanan upload**: Supabase private Storage jika `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` tersedia; selain itu file disimpan di disk pada `UPLOAD_DIR`.
- **Background jobs (batas implementasi saat ini)**: status job disimpan di database, tetapi dispatch/retry berjalan lewat timer di proses aplikasi (`setImmediate`/`setTimeout`). Tidak ada worker durable atau pemulihan job setelah restart; retry manual tidak tersedia.

OICA benchmark disimpan terpisah dari fakta Toyota dan tidak boleh dipakai sebagai KPI operasi Toyota. Status provenance membedakan data publik/benchmark dari data sintetis.

## Menjalankan secara lokal

### Prasyarat

- Node.js `>= 22.14`
- npm

### Development dengan SQLite

```bash
npm install
npm run dev
```

Server dan frontend tersedia di `http://localhost:3000`. Tanpa `DATABASE_URL`, development memakai SQLite. Lokasi database dapat diubah melalui `DB_PATH`.

### Tes, type check, dan build production

```bash
npm test
npm run lint
npm run build
npm start
```

`npm run lint` menjalankan pemeriksaan TypeScript (`tsc --noEmit`). `npm start` menjalankan bundle backend `dist/server.mjs` dan membutuhkan hasil `npm run build` terlebih dahulu. Dalam mode `NODE_ENV=production`, set `DATABASE_URL` ke PostgreSQL serta `INITIAL_ADMIN_EMAIL` dan `INITIAL_ADMIN_PASSWORD` untuk bootstrap administrator pertama (password minimal 16 karakter; `INITIAL_ADMIN_NAME` opsional). SQLite production hanya diizinkan jika `ALLOW_SQLITE_PRODUCTION=true` diatur secara eksplisit. `npm test` memakai database SQLite terisolasi dan tidak mengakses database jaringan secara default. Tes integritas Supabase/PostgreSQL hanya berjalan jika `RUN_LIVE_SUPABASE_TESTS=true` dan `DATABASE_URL` tersedia; tes tersebut read-only, tetapi koneksi live tetap belum terverifikasi pada lingkungan ini karena resolusi DNS gagal. Jalankan hanya terhadap database yang memang berhak kamu inspeksi; gunakan database test terisolasi untuk pengujian tulis atau migrasi.

### Docker Compose

```bash
docker compose up --build
```

Compose adalah konfigurasi **development/demo lokal**, bukan deployment production: aplikasi memakai PostgreSQL lokal, menjalankan Vite middleware, dan mengaktifkan akun demo. Compose sengaja mengabaikan `DATABASE_URL` serta kredensial Supabase dari environment host agar startup lokal tidak menjalankan migrasi atau seed pada database remote. Aplikasi hanya di-bind ke komputer ini pada `http://localhost:3000`; data PostgreSQL dan file upload disimpan pada named volume Docker. Password akun demo default adalah `DemoPass2026!` (dapat diubah melalui `SEED_DEMO_PASSWORD`). Jangan gunakan atau buka konfigurasi default ini ke jaringan publik. Untuk production, gunakan `NODE_ENV=production`, PostgreSQL yang dikelola sendiri/Supabase, serta bootstrap administrator melalui `INITIAL_ADMIN_EMAIL` dan `INITIAL_ADMIN_PASSWORD`.

## Konfigurasi lingkungan

Simpan konfigurasi lokal di environment atau `.env.local`; jangan commit secret. Prioritas konfigurasi runtime adalah variabel proses, lalu `.env.local`, lalu `.env` sebagai fallback. `.env.example` hanya template.

| Variabel | Kegunaan |
|---|---|
| `PORT` | Port HTTP, default `3000`. |
| `NODE_ENV` | `development` untuk Vite middleware; `production` untuk file hasil build. |
| `DB_ENGINE` | Pilihan `sqlite` atau `postgres`; default development memilih PostgreSQL bila `DATABASE_URL` ada, selain itu SQLite. |
| `DATABASE_URL` | Connection string PostgreSQL. Wajib untuk runtime production normal. |
| `DB_PATH` | Lokasi file SQLite, default `./data/scm_nexus.db`. |
| `ALLOW_SQLITE_PRODUCTION` | Harus bernilai `true` untuk mengizinkan SQLite pada mode production; PostgreSQL tetap pilihan normal. |
| `POSTGRES_PASSWORD` | Password database lokal Compose, default khusus pengembangan. |
| `UPLOAD_DIR` | Lokasi upload lokal, default `./data/uploads`. |
| `SUPABASE_URL` | URL project Supabase; dapat juga dibaca dari `VITE_SUPABASE_URL`. |
| `SUPABASE_SERVICE_ROLE_KEY` | Mengaktifkan upload ke private Supabase Storage. Simpan hanya di server, jangan pernah di frontend atau Git. |
| `SUPABASE_STORAGE_BUCKET` | Nama bucket private, default `scm-nexus-attachments`. |
| `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD` | Kredensial bootstrap administrator untuk production; password minimal 16 karakter. Wajib disediakan saat seed production pertama kali. |
| `INITIAL_ADMIN_NAME` | Nama tampilan administrator bootstrap; opsional. |
| `SEED_DEMO_PASSWORD` | Password akun demo saat akun seed pertama kali dibuat. Mengubah variabel ini tidak mengganti password akun yang sudah ada. |
| `APP_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Konfigurasi tautan aplikasi dan pengiriman email reset password. Tanpa SMTP, pengiriman email memakai fallback development. |

Untuk Supabase sebagai database, `DATABASE_URL` harus menunjuk ke database PostgreSQL project yang sesuai. Konfigurasi Supabase Storage bersifat terpisah dari koneksi database.

## Akun demo

Daftar berikut adalah akun demo untuk development/test. Password default tanpa Compose adalah `ScmNexusDemo!2026`; Compose memakai `DemoPass2026!`. Keduanya dapat diubah lewat `SEED_DEMO_PASSWORD` sebelum database diinisialisasi. Mengubah variabel setelah akun dibuat tidak mereset password. Pada production, akun demo tidak aktif; administrator awal dibuat dari `INITIAL_ADMIN_EMAIL` dan `INITIAL_ADMIN_PASSWORD`. Jangan gunakan password demo untuk deployment.

| Peran | Email |
|---|---|
| Administrator | `admin@scmnexus.demo` |
| Sales & Demand Planner | `sales@scmnexus.demo` |
| Procurement Officer | `procurement@scmnexus.demo` |
| Production & Material Planner | `production@scmnexus.demo` |
| Warehouse & Inventory Staff | `warehouse@scmnexus.demo` |
| Logistics Coordinator | `logistics@scmnexus.demo` |
| Supplier Portal A | `supplier.a@scmnexus.demo` |
| Supplier Portal B | `supplier.b@scmnexus.demo` |
| Management / Auditor | `auditor@scmnexus.demo` |

## Dataset, impor, dan batas cakupan

Gunakan **Data Governance** untuk memilih tipe sumber dan dokumen yang sesuai, lalu jalankan urutan `stage → validate → publish`. Publikasi impor resmi membutuhkan dokumen sumber yang cocok. Setelah dipublikasikan, fakta dan lineage disimpan di database—workbook tidak perlu dibuat ulang untuk setiap perubahan transaksi. Aksi CRUD pada modul operasional menulis record ke tabel domain masing-masing dan membaca perubahan dari database; tidak menghasilkan atau membutuhkan Excel baru. Jika `DATABASE_URL` aktif, runtime memakai PostgreSQL/Supabase kecuali `DB_ENGINE=sqlite` dipaksa; tanpa URL, development memakai SQLite lokal.

Workbook Toyota yang tersedia berisi disclosure publik, bukan transaksi rinci untuk BOM, stok komponen, PO, atau shipment. Karena itu angka penjualan/produksi tidak otomatis diubah menjadi record operasional tersebut. Data operasional demo tetap ditandai sintetis sampai ada sumber transaksi yang benar.

Workbook Toyota dan OICA diproses dengan format berikut:

- **Toyota (`TS202609`)**: parser mengenali lima tab inti (`Penjualan`, `Produksi`, `Ekspor`, `Penjualan Kendaraan Listrik`, `Penjualan Lexus`) serta tiga tab detail per negara/wilayah. Catatan workbook disimpan sebagai metadata batch. Fakta detail memakai scope `DETAIL_*`, tetap terpisah dari agregat regional, dan tidak ikut KPI, forecast, atau analisis regional. Label detail tingkat atas yang belum dipetakan ditolak saat validasi. Workbook Juni (`TS202606`) adalah snapshot terpisah untuk rekonsiliasi; jangan gabungkan sebagai master kedua.
- **Periode tahunan Toyota**: parser saat ini mengenali header tahunan 2017–2025 sesuai workbook. PRD menetapkan tahunan 2017–2023 dan bulanan mulai 2024; arti kolom tahunan 2024–2025 perlu dikonfirmasi sebelum aturan impor diubah. Saat ini kolom tersebut tetap disimpan sebagai tahunan.
- **OICA (`OICA26`)**: parser mengenali tabel utama pada tab `TOTAL`, termasuk baris wilayah, negara, dan total yang disediakan sumber, untuk kategori semua kendaraan dan periode YTD Q1 yang tersedia. Kolom perubahan disimpan sebagai persentase; sumber perbandingan 2026/2025 hanya diterapkan pada observasi YTD 2026. Tabel klasifikasi lanjutan setelah tabel utama, catatan, dan baris nonangka tidak diimpor. Baris agregat dan negara dipertahankan terpisah—aplikasi tidak menghitung ulang total dari negara.
- **Sumber lain**: katalog seed juga memuat referensi seperti `SDB25`, `IR24`, dan `TOM16`. Keberadaan entri katalog bukan berarti seluruh isi sumber tersebut telah diekstrak sebagai fakta terverifikasi ke database.
- **Transaksi operasional**: supplier demo, dealer order, stok, PO, produksi, shipment, tracking, dan POD adalah data simulasi kecuali lineage secara eksplisit menunjukkan sumber lain.

Workbook lokal yang disediakan di folder `data toyota/` diabaikan oleh `.gitignore` dan `.dockerignore`. Jangan menghapus pengecualian tersebut atau menambahkan workbook lokal ke commit/push.

## Dokumentasi terkait

- `docs/PRD_SCM_Nexus_Toyota.md` — tujuan produk, batasan, workflow, dan kebutuhan.
- `docs/ARCHITECTURE.md` — arsitektur target dan model data.
- `docs/APP-FLOW.md` — navigasi dan alur aplikasi.
- `docs/TESTING-GUIDE.md` — panduan pengujian.
- `docs/design.md` — arah visual UI.
