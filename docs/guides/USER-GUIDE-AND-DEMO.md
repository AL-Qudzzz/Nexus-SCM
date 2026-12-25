# Panduan Pengguna & Naskah Demo Presentasi — SCM Nexus

Dokumen ini memandu pengguna baru, penguji, dan tim presentasi untuk memahami cara kerja setiap peran, alur **Excel + Dynamic CRUD**, serta skenario demo langsung selama **15 menit** menggunakan data bawaan (*seeded fixtures*) yang sudah terverifikasi.

---

## 1. Memahami Sumber Data: Excel Awal + Dynamic CRUD

SCM Nexus memisahkan data secara ketat berdasarkan **provenance** agar angka publik tidak pernah bercampur atau rusak saat pengguna bereksperimen:

1. **Excel / Workbook Resmi (`REAL_PUBLIC` / `INDUSTRY_CONTEXT`)** — Diimpor melalui menu **Tata Kelola Data** (`stage → validate → publish`). Baris bersertifikat ini **tidak bisa diubah atau dihapus langsung** oleh CRUD biasa; pembaruan resmi harus melalui batch baru dan *Snapshot Reconciliation*.
2. **Dynamic Operational CRUD (`USER-INPUT` / `USER-BENCHMARK`, status `SYNTHETIC`)** — Pengguna berizin dapat langsung menambah, mengubah, dan menghapus angka penjualan/produksi/ekspor bulanan atau tahunan di **Analisis Penjualan**, menambah benchmark di **Tata Kelola Data**, serta mengelola master data di **Administrasi** — **tanpa perlu membuat file Excel baru**.
3. **Filter Tampilan Sumber** — Pada halaman **Analisis Penjualan** dan **Forecast Permintaan**, pengguna dapat memilih mode `Gabungan (COMBINED)`, `Publik Resmi (OFFICIAL)`, `Operasional / CRUD (OPERATIONAL)`, atau `Otomatis (AUTO)` sehingga grafik, KPI, dan forecast langsung memperhitungkan entri CRUD baru secara *real-time*.

---

## 2. Panduan Ringkas per Peran (8 Peran / 9 Akun Demo)

Password default lokal: **`ScmNexusDemo!2026`** (Docker Compose: **`DemoPass2026!`**).

| Peran | Akun Login | Fokus Utama di Aplikasi |
|---|---|---|
| **Administrator** | `admin@scmnexus.demo` | Impor Excel (`stage → validate → publish`), rekonsiliasi snapshot, master data, pengguna/peran, kebijakan alur kerja, audit log. |
| **Sales & Demand Planner** | `sales@scmnexus.demo` | Analisis penjualan + CRUD fakta pasok, menjalankan Forecast (SN / MA / SES $\alpha$), membuat & menyetujui Dealer Order, menyusun & merilis Demand Plan. |
| **Procurement Officer** | `procurement@scmnexus.demo` | Mengelola pemasok & harga/lead time katalog, melakukan Supplier Assessment, menerbitkan & memverifikasi CAR, memproses PR → PO + memantau valuasi PO. |
| **Production & Material Planner** | `production@scmnexus.demo` | Mengelola pabrik, kapasitas, revisi BOM, membuat Production Plan (hanya dari Demand Plan berstatus `RELEASED_TO_PRODUCTION`), menjalankan MRP (EOQ & Tgl Rilis Order), mengelola Production Order. |
| **Warehouse & Inventory Staff** | `warehouse@scmnexus.demo` | Scope wilayah `JAPAN`. Membukukan GRN komponen (dari PO) dan GRN kendaraan jadi (dari produksi), GI, transfer antar-gudang, kebijakan stok (ROP/DOS), dan Dealer Stock Swap. |
| **Logistics Coordinator** | `logistics@scmnexus.demo` | Mengajukan & mereservasi Alokasi Kendaraan, mengelola Route Scenario, membuat & memberangkatkan Shipment, mencatat milestone Tracking berurutan, dan merekam POD + CO2e. |
| **Supplier Portal A / B** | `supplier.a@scmnexus.demo` / `supplier.b@scmnexus.demo` | Portal eksternal terisolasi per pemasok (`SUP-001` / `SUP-002`) untuk mengonfirmasi PO dan mengirim tanggapan + bukti CAR. |
| **Management / Auditor** | `auditor@scmnexus.demo` | Akses baca-saja (*read-only*) ke seluruh dasbor, laporan eksekutif, lineage, traceability, dan audit log. |

---

## 3. Data Seed Bawaan untuk Demo (Terverifikasi)

Gunakan ID berikut saat demo langsung agar alur berjalan lancar tanpa harus menebak data:

- **Dealer Orders**: `DO-2026-001` (`APPROVED`), `DO-2026-002` (`SUBMITTED`).
- **Demand Plans**: `DP-2026-001` (`RELEASED_TO_PRODUCTION` — siap masuk produksi), `DP-2026-002` (`APPROVED` — membuktikan gerbang 2 tahap karena belum dirilis ke produksi).
- **Procurement & Quality**: `ASM-2026-001` (Assessment), `CAR-2026-001` (Corrective Action), `PR-2026-001`, `PO-2026-001` (`SUP-001`), `PO-2026-002` (`SUP-002`).
- **Warehouses**: `WH-JP-RAW` (Bahan Baku Nagoya), `WH-JP-FG` (Kendaraan Jadi Tahara), `WH-NA-RAW` (Georgetown US — di luar scope `warehouse@scmnexus.demo`), `WH-DLR-01` (Dealer Tokyo).
- **Route Scenarios**: `RTE-TAHARA-TYO-ROAD` (faktor emisi lengkap → CO2e terhitung), `RTE-TAHARA-NA-SEA` (faktor emisi kosong → menampilkan *"Belum dihitung"* secara jujur).

---

## 4. Naskah Demo Presentasi Langsung (15 Menit)

### Menit 0–2 · Pembukaan & Halaman Publik (Bahasa Inggris)
1. Buka `http://localhost:3000`. Tunjukkan halaman publik yang menjelaskan studi kasus Toyota, pemisahan provenance (`REAL_PUBLIC`, `INDUSTRY_CONTEXT`, `SYNTHETIC`), dan angka agregat pemasok Tier-1 (`11.759` pemasok dari `SDB25`).
2. Klik **Sign In** dan tunjukkan *quick demo login* (hanya aktif di mode development/demo, dikunci otomatis di production).

### Menit 2–5 · M1 Demand, Dynamic CRUD & Perbandingan Metode Forecast
1. Login sebagai **`sales@scmnexus.demo`**.
2. Buka **Analisis Penjualan**: ubah filter sumber (`Gabungan` vs `Operasional / CRUD`), lalu klik **Tambah Data** untuk menambahkan 1 observasi penjualan bulanan baru (mis. `2026-10`, wilayah `GLOBAL`) — tunjukkan grafik & KPI langsung berubah tanpa membuat file Excel baru.
3. Buka **Forecast Permintaan**: jalankan forecast baru dengan metode **Pemulusan Eksponensial (SES)** (`alpha = 0.35`, horizon `6` bulan). Tunjukkan kartu **Perbandingan Akurasi Metode** yang menyandingkan WAPE & Bias antara *Seasonal Naive*, *Moving Average*, dan *Exponential Smoothing*.
4. Buka **Rencana Permintaan**: tunjukkan perbedaan `DP-2026-001` (`Dirilis ke produksi`) dan `DP-2026-002` (`Disetujui` — belum bisa dipakai untuk Production Plan).

### Menit 5–8 · M3 Production, MRP Netting, Lead-Time Offset & EOQ
1. Login sebagai **`production@scmnexus.demo`**.
2. Buka **Perencanaan Produksi & MRP**: pilih hasil MRP aktif.
3. Tunjukkan kolom *netting* (`Kebutuhan Kotor`, `Tersedia`, `Pasokan Masuk`, `Safety Stock`, `Kekurangan Bersih`), lalu sorot dua kolom keputusan akademik:
   - **Tgl Rilis Order** (*Lead-Time Backward Scheduling*: `Need-By Date − Lead Time` pemasok terkualifikasi).
   - **Saran EOQ** (Wilson EOQ $\lceil\sqrt{2DS/H}\rceil$ dengan hover `InfoTooltip` rumus).
4. Jika ada baris berstatus `Kekurangan`, tunjukkan tombol **Buat PR** satu klik yang meneruskan kekurangan MRP ke modul Procurement.

### Menit 8–10 · M2 Procurement, Valuasi PO & Isolasi Supplier Portal
1. Login sebagai **`procurement@scmnexus.demo`**.
2. Buka **Pengadaan & Pemasok**: tunjukkan KPI **Nilai PO Aktif** (`USD`) serta kolom **Estimasi Nilai** pada tabel `PO-2026-001` dan `PO-2026-002` yang dihitung otomatis dari katalog harga komponen pemasok.
3. Logout dan login sebagai **`supplier.a@scmnexus.demo`**: tunjukkan bahwa pemasok A hanya melihat PO dan CAR miliknya (`SUP-001`) dan tidak pernah bisa mengakses data `SUP-002` (backend mengembalikan `403 SUPPLIER_SCOPE_VIOLATION`).

### Menit 10–13 · M4 Inventory (Single-Owner GRN) & M5 Logistics (Tracking, POD, CO2e)
1. Login sebagai **`warehouse@scmnexus.demo`** (scope `JAPAN`): tunjukkan **Buku Besar Stok** (*append-only* + tombol jurnal balik) dan **Penerimaan Barang (GRN)** sebagai satu-satunya pintu masuk penambahan stok fisik.
2. Login sebagai **`logistics@scmnexus.demo`**: buka **Logistik & Pengiriman**, tunjukkan **Alokasi Kendaraan**, pengiriman aktif, validasi urutan milestone *tracking* (tidak bisa loncat langsung ke `DELIVERED`), serta perbandingan CO2e pada rute `RTE-TAHARA-TYO-ROAD` (terhitung) vs `RTE-TAHARA-NA-SEA` (*"Belum dihitung"*).

### Menit 13–15 · Data Governance, Traceability & Auditor Read-Only
1. Login sebagai **`auditor@scmnexus.demo`**: tunjukkan tombol **Lacak Alur (Traceability)** lintas dokumen, **Audit Log**, dan bukti bahwa semua tombol mutasi/edit tidak diizinkan bagi peran auditor.

---

## 5. Matriks Tanya Jawab Dosen (Q&A Defense)

| Pertanyaan Penguji | Jawaban Teknis Berbasis Fakta Sistem |
|---|---|
| *“Apakah angka operasional di aplikasi ini data asli internal Toyota?”* | Tidak. Hanya seri publikasi terbuka (`TS202609`, `SDB25`) dan benchmark OICA (`OICA26`) yang berstatus `REAL_PUBLIC` / `INDUSTRY_CONTEXT`. Seluruh transaksi operasional dan entri CRUD manual dikunci di level database (`CHECK` constraint) sebagai `SYNTHETIC` agar tidak pernah bercampur. |
| *“Kalau user menambah data lewat form aplikasi, apakah harus upload Excel ulang?”* | Tidak perlu. Fitur Dynamic CRUD menulis langsung ke database di bawah dokumen `USER-INPUT` / `USER-BENCHMARK` dan langsung terbaca di grafik, KPI, dan forecast, sementara angka impor Excel resmi tetap utuh. |
| *“Mengapa Demand Plan yang sudah `APPROVED` belum bisa dibuat Production Plan?”* | Karena kami menerapkan **Two-Step Demand Gate** sesuai tata kelola S&OP: persetujuan rencana permintaan (`APPROVED`) dipisahkan dari keputusan kapasitas/rilis eksekusi (`RELEASED_TO_PRODUCTION`), yang ditegakkan di pure domain rules dan backend. |
| *“Bagaimana mencegah selisih atau manipulasi stok antar modul?”* | Gudang (M4) adalah **Single-Owner** seluruh mutasi stok fisik. Setiap penerimaan (GRN), pengeluaran (GI), atau transfer menulis baris buku besar *append-only* (`inventory_movements`) secara atomik dengan *idempotency key*; kesalahan hanya boleh dikoreksi lewat *reversal* atau penyesuaian berpersetujuan. |
| *“Metode kuantitatif SCM apa saja yang benar-benar dihitung sistem?”* | 1) Demand Forecasting: *Seasonal Naive*, *Moving Average*, dan *Single Exponential Smoothing* ($\alpha$) + backtest WAPE & Bias; 2) MRP Netting + *Lead-Time Backward Scheduling* + Wilson EOQ; 3) Inventory: *Available Stock*, ROP, dan Days of Supply; 4) Procurement: Valuasi PO & OTD Pemasok; 5) Logistics: CO2e kondisional. Semuanya diuji unit test dengan nilai numerik terhitung. |
| *“Bagaimana bukti keamanan akses antar pemasok dan antar wilayah?”* | RBAC + *Record Scope* (`regionScope`, `supplierId`), proteksi CSRF, *Segregation of Duties* (anti *self-approval*), dan *rate limiting* login semuanya ditegakkan di backend Express dan diuji otomatis dalam `server/api.test.ts`. |
