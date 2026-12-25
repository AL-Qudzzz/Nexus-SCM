# PRODUCT REQUIREMENTS DOCUMENT (PRD)

# SCM Nexus — Toyota Integrated Supply Chain Management

| Informasi | Nilai |
|---|---|
| Dokumen | Product Requirements Document (PRD) |
| Produk | SCM Nexus — Toyota Case Study |
| Versi | 1.0 |
| Tanggal | 1 Desember 2026 |
| Status | Baseline kebutuhan MVP |
| Platform | Responsive web application |
| Cakupan | 5 modul Supply Chain Management terintegrasi |
| Basis data aktual | Workbook Toyota sampai September 2026 |
| Target implementasi acuan | 12 minggu untuk MVP |

> **Pernyataan konteks dan penggunaan data**  
> SCM Nexus adalah prototipe/solusi konseptual untuk memodelkan integrasi proses supply chain berdasarkan sumber publik dan studi kasus Toyota yang dilampirkan. Dokumen ini tidak menyatakan bahwa Toyota mengalami kegagalan sistem internal atau tidak memiliki sistem SCM. Data publik, referensi proses historis, transaksi simulasi, dan benchmark industri harus tetap dibedakan di seluruh halaman, API, laporan, dan ekspor.

---

## 1. Ringkasan Eksekutif

SCM Nexus dirancang sebagai satu aplikasi web untuk menghubungkan lima proses utama dalam rantai pasok otomotif:

1. **Demand & Sales Planning** — analisis penjualan, forecast, pesanan dealer, dan persetujuan demand plan.
2. **Supplier Collaboration & Procurement** — direktori supplier demonstrasi, penilaian keberlanjutan, corrective action, purchase request, purchase order, konfirmasi, dan penerimaan.
3. **Production & Material Planning** — rencana produksi, skenario kapasitas, Bill of Materials (BOM), Material Requirements Planning (MRP), dan production order.
4. **Inventory & Warehouse Control** — saldo stok, stock ledger, goods receipt/issue, transfer, safety stock, reorder point, days of supply, dan dealer stock swap.
5. **Logistics & Fulfillment** — alokasi produk jadi, rencana shipment, pemilihan moda/rute, tracking berbasis event, proof of delivery, dan KPI distribusi.

Aplikasi dibangun sebagai **modular monolith** dengan satu database dan satu rangkaian workflow event. Modul tidak boleh menjadi lima aplikasi terpisah. Setiap keputusan dan transaksi harus memiliki identitas, status, aktor, timestamp, referensi asal, dan keterkaitan ke transaksi hulu/hilir.

Alur utama aplikasi adalah:

`Sales Actual + Dealer Demand → Forecast/Demand Plan → Production Plan → BOM/MRP → Procurement (bila shortage) → Warehouse Goods Receipt → Production Execution → Production Completion Reference → Warehouse Finished-Goods GRN → Finished Goods Inventory → Allocation → Shipment → Tracking → Proof of Delivery`.

### 1.1 Prinsip produk

- Satu sumber data aplikasi untuk seluruh modul.
- Alur end-to-end lebih penting daripada dashboard yang berdiri sendiri.
- Forecast dan rekomendasi bersifat *decision support*; keputusan final tetap melalui pengguna yang berwenang.
- Data simulasi harus dapat diproses secara nyata oleh workflow aplikasi, tetapi tidak boleh diklaim sebagai transaksi internal Toyota.
- Semua indikator harus dapat ditelusuri ke sumber, periode, definisi, unit, dan status datanya.
- Aturan historis dari paper Toyota harus disimpan sebagai parameter dengan tahun, pasar, dan halaman sumber; bukan diperlakukan sebagai SLA operasional terkini.

### 1.2 Hasil akhir MVP yang diharapkan

MVP dianggap berhasil ketika pengguna dapat login sesuai role, membaca data aktual Toyota, membuat transaksi demonstrasi, menyelesaikan proses demand-to-delivery sampai penerimaan, melihat dampak transaksi ke stok dan KPI, serta menelusuri sumber data dan audit trail pada setiap tahap.

---

## 2. Latar Belakang dan Masalah Bisnis

### 2.1 Konteks studi kasus

Studi kasus menggambarkan rantai pasok Toyota sebagai jaringan lintas wilayah yang melibatkan dealer, fungsi penjualan, kantor pusat, pabrik perakitan, pemasok komponen, gudang, dan distribusi. Perubahan permintaan dapat memengaruhi rencana produksi, kebutuhan komponen, persediaan, dan jadwal pengiriman.

Paper *Global Supply Chain Management in Toyota* menjelaskan bahwa koordinasi permintaan dan produksi mempertimbangkan pesanan dealer, prediksi permintaan, kemampuan pabrik, dan kemampuan penjualan. Paper juga menguraikan penyesuaian berdasarkan karakteristik pasar Jepang, Amerika Serikat, Eropa, dan China. Contoh yang relevan untuk desain sistem antara lain:

- Perencanaan produksi bulanan (*Getsudo/monthly production plan*) disusun melalui koordinasi fungsi penjualan dan produksi, diperbarui untuk horizon beberapa bulan, serta menjadi dasar aktivitas pemasok.
- Pada contoh China, TOSS memberi rekomendasi komposisi pemesanan berdasarkan histori penjualan, stok, pesanan berjalan, dan klasifikasi varian A/B/C/D. Rekomendasi tidak menggantikan keputusan dealer.
- Paper mencatat sebagian komponen yang dikirim dari Jepang ke China memerlukan sekitar 20 hari pada konteks studi tersebut. Lead time ini adalah parameter historis, bukan SLA saat ini.
- Paper mencatat dealer Amerika memelihara sekitar 40–60 hari stok dan menggunakan pertukaran stok antardealer sebagai salah satu alternatif pemenuhan. Angka tersebut terkait konteks historis paper, bukan target universal untuk aplikasi.
- Penyesuaian rencana produksi dapat dibatasi oleh kesiapan komponen dan asal komponen lintas negara.

Toyota Integrated Report 2024 menjelaskan kolaborasi pemasok, *Basic Purchasing Policies*, *Toyota Supplier Sustainability Guidelines*, survei, inspeksi, dan tindak lanjut perbaikan. Laporan yang sama menjelaskan E-TOSS sebagai pendekatan perencanaan transportasi yang menggunakan pemrosesan informasi, big data, dan informasi kendaraan komersial untuk mengidentifikasi perubahan volume muatan serta menyusun rute/operasi yang lebih efisien.

Sustainability Data Book 2025 menyediakan angka agregat supplier, tema penilaian, inisiatif logistik, dan indikator lingkungan. Data tersebut bukan transaksi supplier, stok gudang, ataupun tracking pengiriman per unit.

### 2.2 Masalah yang menjadi sasaran rancangan

| ID | Permasalahan rancangan | Dampak pada proses | Respons SCM Nexus |
|---|---|---|---|
| P1 | Kesenjangan informasi permintaan dan produksi | Data penjualan regional harus diterjemahkan menjadi forecast, demand plan, dan rencana produksi yang dapat ditinjau. | Integrasi sales actual, forecast, dealer order, demand plan, dan production planning. |
| P2 | Visibilitas supplier dan procurement | Data supplier publik bersifat agregat, sementara proses transaksi per supplier tidak tersedia pada lampiran. | Supplier portal demonstrasi, supplier assessment, corrective action, PR/PO, confirmation, dan receipt. |
| P3 | Ketergantungan material dan lead time | Kebutuhan material serta asal komponen dapat membatasi fleksibilitas produksi. | BOM, MRP, shortage detection, estimasi penerimaan, serta integrasi procurement dan inventory. |
| P4 | Pengendalian stok dan alokasi dealer | Ketersediaan stok harus dibaca bersama histori penjualan, pesanan, dan kebutuhan dealer. | Inventory ledger, days of supply, stock policy, reorder alert, transfer, dan dealer stock swap. |
| P5 | Keterlacakan distribusi | Ekspor publik hanya berupa agregat; detail shipment dan event pengiriman tidak tersedia. | Allocation, shipment, event tracking, proof of delivery, dan delivery KPI berbasis transaksi simulasi. |
| P6 | Konteks data yang terpisah | Pengguna sulit membedakan angka aktual, aturan historis, dan transaksi simulasi. | Data provenance, lineage, audit log, label sumber, serta filter kategori data. |

### 2.3 Rumusan masalah proyek

1. Bagaimana mengintegrasikan informasi penjualan dan permintaan dealer agar menjadi dasar perencanaan produksi yang terkoordinasi?
2. Bagaimana menghubungkan rencana produksi dengan kebutuhan material, pengadaan, dan status supplier agar risiko kekurangan komponen terlihat lebih awal?
3. Bagaimana membantu pemantauan persediaan dan rekomendasi pemenuhan kebutuhan dealer berdasarkan histori penjualan, pesanan, dan stok?
4. Bagaimana menyediakan keterlacakan distribusi dari kesiapan barang hingga penerimaan di tujuan?
5. Bagaimana menyajikan informasi lintas proses dalam satu platform sehingga keputusan supply chain memiliki konteks, status, dan sumber data yang jelas?

---

## 3. Tujuan, Sasaran, dan Batasan Produk

### 3.1 Tujuan utama

Membangun aplikasi SCM terintegrasi yang memungkinkan data aktual publik Toyota menjadi konteks analisis, sementara transaksi operasional yang tidak tersedia disimulasikan melalui alur kerja yang dapat dijalankan, disetujui, diperbarui, dan diaudit.

### 3.2 Sasaran produk

- Mengimpor dan menormalisasi data sales, production, exports, electrified sales, Lexus sales, data supplier agregat, indikator logistik, parameter historis, dan benchmark OICA.
- Menyediakan dashboard lintas modul dan dashboard berbasis role.
- Menyediakan baseline forecast yang dapat ditinjau dan disetujui planner.
- Mengubah demand plan yang disetujui menjadi production plan dan material requirement.
- Menghasilkan PR/PO ketika MRP mendeteksi kekurangan material.
- Memperbarui saldo stok melalui receipt, issue, transfer, dan adjustment yang tercatat.
- Mencegah alokasi kendaraan yang melebihi stok finished goods yang tersedia.
- Menyediakan shipment lifecycle sampai delivered dan proof of delivery.
- Memperlihatkan hubungan order → production → material → PO → inventory → shipment → delivery.
- Menyediakan audit trail dan data lineage pada aktivitas serta laporan penting.

### 3.3 Ruang lingkup MVP

**Termasuk:**

- Homepage publik, login, forgot password, aplikasi terproteksi, dashboard, dan navigasi role-based.
- Lima modul inti dengan CRUD, workflow status, validasi bisnis, approval, dan integrasi lintas modul.
- Import workbook Toyota September 2026 sebagai sumber utama dan workbook Juni 2026 sebagai snapshot rekonsiliasi.
- Import/seed referensi supplier, sustainability, logistics, historical case parameters, dan OICA benchmark.
- Data sintetis untuk dealer/order, supplier demo, parts, BOM, kapasitas, stok, PO, production order, carrier, route, shipment, tracking, dan POD.
- Dashboard KPI dan laporan dasar.
- Audit log, workflow event, notifikasi internal, role-based access control, backup, dan deployment Docker Compose.

**Tidak termasuk dalam MVP:**

- Integrasi langsung ke ERP, MES, TMS, DMS, atau sistem internal Toyota.
- Data pelanggan pribadi, VIN aktual, GPS/telematics aktual, lokasi armada live, ataupun identitas dealer/supplier Toyota yang tidak ada pada sumber.
- Harga kontrak supplier, invoice, pembayaran, accounting, atau sistem keuangan.
- Penghitungan kapasitas pabrik/model terkini dari sumber internal Toyota.
- Forecast AI/ML kompleks atau optimisasi rute komersial real-time.
- Klaim bahwa angka simulasi mewakili performa aktual Toyota.

### 3.4 Asumsi produk

- Aplikasi adalah prototipe akademik/konseptual yang dapat diuji secara operasional dengan data yang dilampirkan dan paket data simulasi.
- Transaksi sintetis harus memiliki penanda permanen `is_synthetic=true` dan `data_status=SYNTHETIC`.
- Setiap akun Supplier Portal adalah akun demonstrasi.
- Semua parameter skenario seperti lead time, kapasitas, stock policy, dan route distance dapat dikonfigurasi melalui master/configuration screen.
- Nilai target KPI numerik belum ditetapkan oleh sumber. Target produk akan disepakati setelah baseline simulasi ditentukan.

---

## 4. Pengguna, Persona, dan Hak Akses

### 4.1 Persona

| Persona / Role | Kebutuhan utama | Aktivitas dominan |
|---|---|---|
| System Administrator | Menjaga aplikasi, data, akun, konfigurasi, dan provenance. | Mengelola user/role, master data, import, data quality, parameter, dan audit log. |
| Regional Sales Planner | Membaca tren demand dan menyusun demand plan. | Melihat sales actual, membuat forecast, memasukkan dealer order demo, review, dan approval. |
| Procurement Staff | Menjaga ketersediaan komponen dan kolaborasi supplier. | Menilai supplier demo, membuat PR/PO, meminta konfirmasi, dan memproses receipt. |
| Production Planner | Menyelaraskan demand, kapasitas, BOM, dan material. | Menyusun production plan, menjalankan MRP, mengelola production order, dan progres produksi. |
| Warehouse Staff | Menjaga akurasi stok dan pergerakan barang. | Goods receipt/issue, transfer, adjustment, stock opname, dan monitoring stok. |
| Logistics Staff | Menjamin alokasi dan distribusi dapat ditelusuri. | Allocation, shipment planning, dispatch, tracking event, dan POD. |
| Supplier Portal User | Merespons transaksi supplier yang dialokasikan kepadanya. | Melihat PO demo, mengonfirmasi kuantitas/ETA, dan menindaklanjuti corrective action. |
| Management / Auditor | Membaca performa, risiko, sumber data, dan jejak keputusan. | Melihat control tower, laporan, approval history, lineage, dan audit tanpa mengubah transaksi. |

### 4.2 Matriks hak akses

Keterangan: **R** = read, **C** = create, **U** = update, **A** = approve/release, **—** = tidak diizinkan. Hak akses harus ditegakkan di backend, bukan hanya menyembunyikan tombol pada frontend.

| Area | Admin | Sales Planner | Procurement | Production Planner | Warehouse | Logistics | Supplier Portal | Management/Auditor |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Dashboard lintas modul | R | R | R | R | R | R | — | R |
| Sales actual & regional | R | R | R | R | — | R | — | R |
| Forecast / demand plan | R | C/U/A | R | R | — | — | — | R |
| Dealer order demo | R | C/U/A | R | R | R | R | — | R |
| Supplier demo & assessment | R/U | R | C/U/A | R | — | — | R terbatas | R |
| PR / PO | R | R | C/U/A | R | R terbatas | — | R terbatas | R |
| Production plan / BOM / MRP | R/U | R | R | C/U/A | R | R | — | R |
| Inventory / warehouse | R/U | R | R | R | C/U/A | R | — | R |
| Allocation / shipment / tracking | R | R | R | R | R | C/U/A | — | R |
| Data import / provenance | C/U/A | R terbatas | R terbatas | R terbatas | R terbatas | R terbatas | — | R |
| User / role / configuration | C/U/A | — | — | — | — | — | — | R |
| Audit log | R | R milik area | R milik area | R milik area | R milik area | R milik area | R terbatas | R |

### 4.3 Authentication dan akses

- Tidak ada pendaftaran publik terbuka pada MVP. Akun dibuat oleh administrator atau melalui mekanisme undangan.
- Login menggunakan email dan password; password disimpan dalam bentuk hash kuat.
- Setelah login, pengguna diarahkan ke dashboard sesuai role.
- Supplier Portal menggunakan role dan scope data terpisah sehingga supplier demo hanya melihat PO dan corrective action yang ditugaskan kepadanya.
- Forgot password menggunakan token sekali pakai yang memiliki masa berlaku dan invalidasi setelah digunakan.
- Session/token harus dapat dicabut ketika akun dinonaktifkan atau password di-reset.
- Aksi sensitif (approval, release, stock adjustment, user/role change, import publish) harus masuk audit log.

---

## 5. Arsitektur Informasi dan Daftar Halaman

### 5.1 Peta halaman publik

| Route | Halaman | Komponen dan perilaku |
|---|---|---|
| `/` | Homepage | Hero, ringkasan masalah, lima modul, alur demand-to-delivery, sumber data, batasan data, CTA login. |
| `/about` | About SCM Nexus | Tujuan proyek, studi kasus, pendekatan data provenance, dan disclaimer prototipe. |
| `/login` | Login | Email, password, show/hide, validasi, error state, link forgot password. |
| `/forgot-password` | Forgot Password | Form email, instruksi reset generik, dan status pengiriman. |
| `/reset-password` | Reset Password | Token validation, password baru, konfirmasi, dan hasil reset. |
| `/access` | Access Information | Penjelasan bahwa akses dibuat oleh administrator; bukan self-registration. |

### 5.2 Homepage publik (`/`)

Homepage menjadi pintu masuk produk dan harus berfungsi, bukan dekorasi statis.

**Urutan section yang direkomendasikan:**

1. **Navigation bar** — logo/wordmark SCM Nexus, About, Modules, Data & Method, Sign in.
2. **Hero** — headline “One connected view from demand to delivery”, ringkasan manfaat, CTA `Explore Modules` dan `Sign in`.
3. **Problem statement** — visual hubungan permintaan, produksi, pemasok, stok, dan distribusi.
4. **Five modules** — ringkasan fungsi lima modul dengan tautan ke section/detail.
5. **End-to-end workflow** — flow diagram ringkas dari demand sampai POD.
6. **Data transparency** — penjelasan `REAL_PUBLIC`, `CASE_REFERENCE`, `SYNTHETIC`, dan `INDUSTRY_CONTEXT`.
7. **Source library** — daftar workbook Toyota, paper 2016, Integrated Report 2024, Sustainability Data Book 2025, dan OICA benchmark.
8. **Disclaimer** — aplikasi adalah prototipe berbasis sumber publik dan data simulasi, bukan sistem internal Toyota.
9. **Footer** — navigasi, versi dokumen, dan sign-in.

**Acceptance:** seluruh navigasi bekerja, CTA sign-in menuju `/login`, tautan modul menggulir/berpindah dengan benar, layout responsif, dan tidak ada angka atau klaim Toyota yang tidak memiliki sumber.

### 5.3 Login dan pemulihan akun

**Login page** wajib menyediakan:
- Email dan password dengan validasi input.
- Tombol tampil/sembunyikan password.
- Loading state saat autentikasi berlangsung.
- Pesan error generik untuk kredensial salah (tidak membocorkan apakah email terdaftar).
- Rate limiting untuk percobaan login.
- Link Forgot Password.
- Redirect ke halaman yang diminta setelah autentikasi berhasil, selama role berhak mengaksesnya.

**Forgot/reset page** wajib menyediakan:
- Validasi email.
- Pesan respons yang tidak mengungkap keberadaan akun.
- Token reset sekali pakai dan expiry.
- Aturan password minimum yang dapat dikonfigurasi.
- Invalidasi sesi aktif setelah reset password.

### 5.4 Shell aplikasi setelah login

Layout aplikasi harus konsisten di seluruh modul.

**Sidebar:** Overview, Demand & Sales, Supplier & Procurement, Production & MRP, Inventory & Warehouse, Logistics & Fulfillment, Reports, Approvals, Data & Sources (role terbatas), Administration (admin).

**Top bar:** breadcrumb, global search, context selector (region/period/data status), notification center, user menu, dan environment indicator (`DEMO`).

**Global context:**
- Filter periode, region/country, metric, dan data status.
- Filter global harus terlihat jelas serta tidak mengubah transaksi tanpa persetujuan.
- Filter yang tidak relevan pada suatu halaman disembunyikan atau dinonaktifkan dengan alasan yang jelas.

**Data trust banner:** banner tetap pada app shell: `Prototype based on public, historical-reference, and simulated data`.

**Kebutuhan lintas halaman:**
- Empty state yang menjelaskan apa yang belum tersedia dan cara membuat/import data.
- Loading, success, validation error, permission denied, not found, conflict, dan server error states.
- Semua tabel memiliki pagination, sorting, filtering, dan kolom status.
- Detail record menyediakan tab `Overview`, `Related Records`, `Activity`, dan `Data Lineage` sesuai konteks.

### 5.5 Peta halaman aplikasi

```mermaid
flowchart TD
    A[Public Homepage] --> B[Login]
    B --> C{Role & Permission}
    C --> D[Control Tower / Overview]
    C --> E[Demand & Sales Planning]
    C --> F[Supplier & Procurement]
    C --> G[Production & MRP]
    C --> H[Inventory & Warehouse]
    C --> I[Logistics & Fulfillment]
    C --> J[Reports / Approvals]
    C --> K[Data & Administration]
    F --> L[Supplier Portal - scoped access]
```

| Kelompok | Route utama | Subhalaman MVP |
|---|---|---|
| Overview | `/app/overview` | Control Tower, attention queue, recent activity. |
| Demand & Sales | `/app/demand/*` | Sales Overview, Regional Analysis, Forecast Runs, Forecast Detail, Dealer Orders, Demand Plans. |
| Supplier & Procurement | `/app/procurement/*` | Supplier Directory, Supplier Detail, Assessment, Corrective Actions, PR, PO, PO Detail, Supplier Confirmations, Supplier Receipts. |
| Production & MRP | `/app/production/*` | Production Overview, Factory Master, Capacity Scenarios, Production Plans, Plan Detail, BOM, MRP Runs, Material Shortages, Production Orders, Production Progress. |
| Inventory & Warehouse | `/app/inventory/*` | Inventory Overview, Warehouse Master, Stock Balances, Stock Ledger, Goods Receipts, Goods Issues, Transfers, Stock Policies, Alerts, Dealer Stock Swap. |
| Logistics & Fulfillment | `/app/logistics/*` | Fulfillment Overview, Allocation, Shipment Plans, Shipment Detail, Route Scenarios, Tracking Timeline, Proof of Delivery. |
| Reports | `/app/reports/*` | Demand, procurement, production, inventory, logistics, cross-module traceability, OICA benchmark. |
| Approvals | `/app/approvals` | My Pending Approvals, Approval History. |
| Data & Sources | `/app/data/*` | Source Catalog, Import Center, Import Detail, Data Quality, Lineage Explorer, Parameter Catalog. |
| Administration | `/app/admin/*` | Users, Roles, Permissions, Master Data, Workflow Settings, Audit Logs, System Settings. |
| Supplier Portal | `/supplier/*` | Supplier Dashboard, Assigned POs, PO Confirmation, Corrective Actions, Profile. |

---

## 6. Kebutuhan Fungsional

Prioritas: **P0** = wajib untuk MVP berjalan; **P1** = penting setelah alur inti stabil; **P2** = pengembangan lanjutan.

### 6.1 Platform, autentikasi, dan dashboard

| ID | Prioritas | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-PLT-01 | P0 | Pengguna dapat login dan logout. | Login berhasil untuk akun aktif; akun nonaktif ditolak; logout mencabut sesi. |
| FR-PLT-02 | P0 | Sistem menerapkan RBAC di backend. | Endpoint dan aksi yang tidak berhak menghasilkan 403; tidak bergantung pada visibility tombol. |
| FR-PLT-03 | P0 | Sistem memiliki dashboard berbeda sesuai role. | Data card dan quick action sesuai role yang sedang login. |
| FR-PLT-04 | P0 | Sistem menyediakan notifikasi internal. | Perubahan approval/status penting menghasilkan notifikasi ke role terkait. |
| FR-PLT-05 | P0 | Sistem memiliki pencarian global terbatas. | Pencarian menemukan entity yang diizinkan pengguna dan tidak membocorkan record terlarang. |
| FR-PLT-06 | P0 | Sistem menyediakan audit log. | Aksi sensitif menyimpan actor, waktu, action, entity, before/after, dan request reference. |
| FR-PLT-07 | P0 | Sistem menyediakan global data status banner/chip. | Label provenance tampil pada dashboard, detail, tabel, dan export. |

### 6.2 Data ingestion, catalog, dan provenance

| ID | Prioritas | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-DATA-01 | P0 | Admin dapat mengunggah workbook ke staging. | File, checksum, uploader, batch, sheet list, timestamp, dan status tercatat. |
| FR-DATA-02 | P0 | Importer menormalisasi workbook Toyota September 2026. | Delapan sheet data terpetakan ke fact table; sheet Notes disimpan sebagai metadata/catatan sumber. |
| FR-DATA-03 | P0 | Workbook Juni 2026 digunakan sebagai snapshot pembanding. | Periode overlapping tidak di-append sebagai duplikasi; perbedaan nilai muncul pada rekonsiliasi. |
| FR-DATA-04 | P0 | Sistem menyimpan source lineage per baris aktual. | File, sheet, periode, row/column reference, unit, import batch, dan status data dapat dibuka dari record. |
| FR-DATA-05 | P0 | Sistem memisahkan status data. | `REAL_PUBLIC`, `CASE_REFERENCE`, `SYNTHETIC`, dan `INDUSTRY_CONTEXT` tidak tercampur. |
| FR-DATA-06 | P0 | Sistem menampilkan validasi sebelum publish. | Admin melihat rows accepted/rejected, alasan error, duplikasi, unit, periode, dan mapping region. |
| FR-DATA-07 | P0 | Sistem mengimpor OICA secara terpisah. | Data benchmark hanya tampil di menu Industry Benchmark dan tidak masuk KPI Toyota actual. |
| FR-DATA-08 | P1 | Pengguna dapat membuka Data Lineage Explorer. | Record dapat ditelusuri dari KPI → fact row → sheet/page → source document. |
| FR-DATA-09 | P1 | Admin dapat membandingkan snapshot Juni dan September 2026. | Sistem menampilkan perbedaan data overlap dan keputusan snapshot yang digunakan. |

### 6.3 Modul 1 — Demand & Sales Planning

**Tujuan:** menggabungkan penjualan aktual per waktu dan wilayah, menyediakan forecast dasar, serta menangani dealer demand demo sebagai masukan production plan.

**Halaman dan perilaku:**

1. **Sales Overview**
   - KPI sales global, Japan, outside Japan, dan perubahan YoY.
   - Grafik tahunan 2017–2023 dan bulanan 2024–September 2026.
   - Pemisahan penjualan Toyota (incl. Lexus), penjualan Lexus, dan penjualan kendaraan elektrifikasi.
   - Filter period grain, region, year, metric, dan provenance.
   - Klik grafik membuka tabel detail dan lineage.
2. **Regional Sales Analysis**
   - Perbandingan negara/region sesuai klasifikasi workbook.
   - Hierarki region dan negara jika tersedia pada workbook.
   - Catatan perubahan klasifikasi wilayah Januari 2022.
   - Tidak boleh membandingkan region lintas periode tanpa menampilkan versi mapping atau catatan harmonisasi.
3. **Forecast Runs**
   - Pilih metric, region, horizon, frequency, dan metode baseline.
   - MVP menyediakan *seasonal naive* ketika tersedia data bulanan sebanding dan *moving average* sebagai baseline alternatif.
   - Hasil forecast menyimpan input range, model/method, parameter, generated_at, versi data sumber, dan pengguna.
   - Hasil harus dapat dibandingkan terhadap histori (backtesting) sebelum disetujui.
4. **Forecast Detail**
   - Actual vs forecast, forecast range bila tersedia, WAPE, bias, dan catatan model.
   - Tombol `Submit for Review`, `Approve`, `Reject`, dan `Revise` sesuai role.
5. **Dealer Orders**
   - Membuat order dealer simulasi dengan dealer code demo, region, requested period, vehicle model demo, variant/specification demo, quantity, requested date, dan notes.
   - Validasi quantity positif, periode valid, dealer aktif, dan model/variant aktif.
   - Order detail menyimpan data status `SYNTHETIC`.
   - Rekomendasi jumlah order mempertimbangkan historis simulasi, stok demo, order berjalan, dan kelas A/B/C/D. Rekomendasi tidak auto-submit dan tidak menggantikan keputusan dealer.
6. **Demand Plans**
   - Gabungkan forecast terpilih dan order dealer yang disetujui.
   - Planner dapat membuat skenario demand per region/period.
   - Demand plan melalui review dan approval sebelum dikirim ke Modul 3. Approval dan release adalah dua aksi terpisah: hanya demand plan berstatus `Approved` yang kemudian menjalani aksi `Release to Production` dapat dipakai sebagai input Production Plan.

| ID | Prioritas | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-DMD-01 | P0 | Menampilkan histori sales aktual. | Data 2017–2023 tahunan, 2024–2025 bulanan, dan Jan–Sep 2026 tampil pada grain yang benar. |
| FR-DMD-02 | P0 | Memisahkan sales, Lexus sales, dan electrified sales. | Tidak ada penjumlahan ganda antara total sales dan kategori yang merupakan bagian dari sales. |
| FR-DMD-03 | P0 | Memfilter actual sales berdasarkan region dan period. | Filter bekerja konsisten dan menampilkan source status. |
| FR-DMD-04 | P0 | Membuat baseline forecast. | Forecast disimpan sebagai run dan dapat direproduksi dari input serta parameter yang tersimpan. |
| FR-DMD-05 | P0 | Menghitung WAPE dan forecast bias. | Formula, rentang data, dan aturan nilai kosong ditampilkan. |
| FR-DMD-06 | P0 | Mencatat dealer order demo. | Order dan item tersimpan sebagai `SYNTHETIC`; status dan actor tercatat. |
| FR-DMD-07 | P0 | Meninjau, menyetujui, dan me-release demand plan ke produksi. | Approval menghasilkan status `Approved`; setelah itu planner/role berwenang melakukan `Release to Production`. Hanya plan yang sudah `Approved` dan berstatus `Released to Production` yang dapat dipilih sebagai input Modul 3. |
| FR-DMD-08 | P1 | Menyajikan TOSS-style recommendation. | Sistem menyajikan rekomendasi beserta faktor histori, stok, dan order berjalan; pengguna tetap memutuskan. |
| FR-DMD-09 | P1 | Mencatat revisi demand dan alasan perubahan. | Versi sebelumnya tetap dapat dilihat dan perubahannya tercatat. |

### 6.4 Modul 2 — Supplier Collaboration & Procurement

**Tujuan:** menghubungkan material shortage dengan supplier demonstrasi dan transaksi procurement, serta menyediakan lifecycle assessment dan corrective action.

**Halaman dan perilaku:**

1. **Supplier Directory**
   - Daftar supplier demo dengan kode seperti `SUP-001`.
   - Filter kategori parts, region, status, assessment status, dan open corrective action.
   - Label yang jelas bahwa master supplier adalah data simulasi.
2. **Supplier Profile**
   - Profil supplier, komponen demo yang dipasok, kontak demonstrasi, assessment, PO terkait, konfirmasi, receipt, dan activity log.
   - Tidak menampilkan nama supplier Toyota aktual kecuali sumber resmi menyebutkannya dan data memang tersedia.
3. **Sustainability Assessment**
   - Checklist/rubric mencakup corporate management, human rights & labor, occupational health & safety, corporate ethics, environment, responsible supply chain management, dan responsible material sourcing.
   - Input assessment, evidence/reference, score, status, reviewer, date, dan notes.
   - Skor supplier demo tidak boleh digabung dengan statistik supplier publik Toyota.
4. **Corrective Actions**
   - Temuan assessment dapat menghasilkan corrective action.
   - Status: Open → Submitted → Under Review → Verified / Rejected / Closed.
   - Setiap tindakan menyimpan due date, owner, evidence, reviewer, dan closure notes.
5. **Purchase Requests**
   - PR dapat dibuat dari material shortage MRP atau dibuat manual oleh role berwenang.
   - Setiap PR line terkait part, quantity, need-by date, plant/warehouse, dan source MRP run (jika ada).
   - PR harus disetujui sebelum PO dibuat.
6. **Purchase Orders**
   - PO dibuat dari PR approved.
   - PO memiliki kode demo, supplier, order date, expected delivery date, lines, quantity, status, dan references.
   - Harga kontrak/terms aktual tidak tersedia dan berada di luar cakupan; jika dibutuhkan untuk demonstrasi, setiap nilai wajib diberi label simulasi dan tidak menjadi financial ledger.
7. **Supplier Confirmation / Portal**
   - Supplier demo melihat PO yang ditujukan kepadanya.
   - Supplier dapat mengonfirmasi quantity, partial quantity, dan estimated arrival date (ETA), atau memberikan exception note.
   - Perubahan konfirmasi masuk workflow event dan dapat mengubah projected inventory, bukan on-hand inventory.
8. **Supplier Receipts**
   - Receipt diproses oleh Warehouse Staff setelah barang diterima.
   - Receipt memperbarui stock ledger dan menaut ke PO line.

| ID | Prioritas | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-SUP-01 | P0 | Menampilkan supplier aggregate dari SDB25. | Data jumlah supplier ditampilkan berdasarkan FY dan kategori, disertai scope dan footnote sumber. |
| FR-SUP-02 | P0 | Membuat supplier demo. | Supplier demo menggunakan kode buatan, `is_synthetic=true`, dan tidak ditampilkan sebagai vendor Toyota asli. |
| FR-SUP-03 | P0 | Mencatat assessment dan hasil review. | Assessment menyimpan rubric, score, reviewer, evidence, period, dan status simulasi. |
| FR-SUP-04 | P0 | Membuat corrective action dari finding. | Finding dapat ditindaklanjuti, ditugaskan, diberi due date, dan ditutup setelah verifikasi. |
| FR-SUP-05 | P0 | Membuat PR dari MRP shortage. | PR membawa part, qty, need-by, plant/warehouse, dan referensi MRP. |
| FR-SUP-06 | P0 | Approval PR dan PO. | PO tidak dapat dikirim sebelum approval yang diwajibkan selesai. |
| FR-SUP-07 | P0 | Supplier mengonfirmasi PO. | Supplier Portal hanya dapat mengakses PO miliknya dan konfirmasi tersimpan sebagai transaksi simulasi. |
| FR-SUP-08 | P0 | Penerimaan fisik supplier menambah inventory melalui Warehouse GRN. | Warehouse Staff mem-posting receipt untuk kuantitas outstanding; GRN, ledger, balance dan PO status diperbarui dalam satu transaksi database. Procurement hanya memantau receipt progress dan tautan GRN. |
| FR-SUP-09 | P1 | Dashboard procurement. | Menampilkan confirmation rate, cycle time, open PO, overdue PO, dan on-time receipt dari data demo. |

### 6.5 Modul 3 — Production & Material Planning

**Tujuan:** mengubah demand plan yang telah di-approve dan di-release ke produksi menjadi rencana produksi, menghitung kebutuhan material dari BOM, memeriksa kapasitas skenario, dan mengirim shortage ke procurement.

**Halaman dan perilaku:**

1. **Production Overview**
   - Actual production trend berdasarkan workbook dan wilayah.
   - Ringkasan production plans demo, plan quantity, released orders, material shortage, dan progres.
   - Actual Toyota dan production plan simulasi tampil sebagai dua jenis data berbeda.
2. **Factory Master**
   - Factory reference berdasarkan lokasi/proses yang tersedia pada paper atau sumber yang valid.
   - Detail kapasitas dan shift calendar terkini tidak tersedia; kapasitas yang dipakai dalam simulasi harus menjadi skenario demo.
3. **Capacity Scenarios**
   - Kapasitas per factory/model/period, shift, planned downtime, dan scenario notes.
   - Pengguna dapat mengubah skenario dan membandingkan dampaknya ke rencana.
4. **Production Plan**
   - Konsolidasi demand plan yang sudah `Released to Production`, forecast pilihan, factory/market mapping, dan kapasitas skenario.
   - Mendukung rolling horizon tiga bulan sebagai pola perencanaan demo.
   - Bulan berjalan dapat memiliki status `FROZEN`; penyesuaian hanya dapat dilakukan dengan role dan alasan yang sesuai.
   - Setiap revisi plan menjadi versi baru, bukan menimpa riwayat.
5. **Bill of Materials (BOM)**
   - BOM header dan BOM item untuk model/variant demo.
   - Item mencakup component code demo, quantity per vehicle, unit, scrap/yield factor bila digunakan, validity dates, dan revision.
   - Semua BOM adalah sintetis.
6. **MRP Run**
   - BOM explosion dari production plan.
   - Hitung gross requirement, available stock, reserved quantity, confirmed inbound, safety stock, dan net requirement.
   - Hasil dibagi menjadi `AVAILABLE`, `SHORTAGE`, atau `ON_ORDER`.
   - Shortage dapat menghasilkan PR draft dengan link kembali ke MRP run.
7. **Production Orders**
   - Release dilakukan setelah kapasitas dan material check lulus atau pengecualian disetujui.
   - Status production order dan progress event dapat diperbarui oleh Production Planner.
   - Material issue mengurangi stok bahan. Production completion menghasilkan referensi penerimaan finished goods; Warehouse Staff mem-posting Goods Receipt di Modul 4. Finished goods baru menjadi on-hand/available setelah GRN tersebut diposting. Production Planner tidak membuat stock posting kedua.

| ID | Prioritas | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-PRD-01 | P0 | Menampilkan actual production per period/region. | Historical actual dapat difilter dan tetap diberi status `REAL_PUBLIC`. |
| FR-PRD-02 | P0 | Membuat factory/capacity scenario demo. | Capacity scenario memiliki provenance `SYNTHETIC` atau `CASE_REFERENCE` sesuai sumber. |
| FR-PRD-03 | P0 | Membuat production plan dari demand plan yang telah di-approve dan di-release ke produksi. | Production plan hanya dapat dibuat dari demand plan berstatus `Approved` yang sudah menjalani aksi `Release to Production`, dengan period/region yang sesuai. |
| FR-PRD-04 | P0 | Mendukung plan rolling tiga bulan dan plan freeze. | Frozen period tidak dapat diubah tanpa action/reason yang diotorisasi. |
| FR-PRD-05 | P0 | Mengelola BOM demo. | BOM version, effective date, item quantity, dan part linkage tersimpan. |
| FR-PRD-06 | P0 | Menjalankan MRP. | Hasil MRP dapat direproduksi dan memisahkan available, shortage, serta on-order. |
| FR-PRD-07 | P0 | Menghasilkan PR draft dari shortage. | PR mempertahankan referensi ke MRP run dan material requirement. |
| FR-PRD-08 | P0 | Mengelola production order. | Order tidak dapat release jika material/capacity belum memenuhi rule, kecuali ada override beralasan dan audit. |
| FR-PRD-09 | P0 | Menghubungkan production execution ke inventory. | Material issue mengurangi raw-material stock; production completion membuat receipt reference; Warehouse Staff mem-posting GRN yang menambah finished-goods stock secara atomik. |
| FR-PRD-10 | P1 | Menampilkan plan-vs-actual. | Perbandingan hanya dilakukan bila metric, period, region, dan grain sepadan; perbedaan grain diberi warning. |

### 6.6 Modul 4 — Inventory & Warehouse Control

**Tujuan:** menyediakan visibilitas stock demo, mengelola transaksi warehouse, dan memberi rekomendasi replenishment atau transfer.

**Halaman dan perilaku:**

1. **Inventory Overview**
   - Total available stock, reserved, on-order, in-transit, safety stock breach, low-stock alert, dan stock movement.
   - Pisahkan raw materials dan finished goods.
2. **Warehouse Master**
   - Warehouse code demo, lokasi simulasi, tipe gudang, status, dan area.
3. **Stock Balance**
   - Saldo per item, warehouse, bin (opsional), lot/batch (opsional), stock status, dan updated_at.
   - Saldo dibentuk dari opening balance simulasi dan stock movements; bukan dari angka publik Toyota.
4. **Stock Ledger**
   - Semua perubahan stok harus memiliki movement record yang immutable.
   - Koreksi dilakukan melalui reversal/adjustment, bukan mengedit mutasi historis.
5. **Goods Receipt / Goods Issue**
   - Goods Receipt menambah stok berdasarkan supplier receipt atau production completion.
   - Goods Issue mengurangi stok untuk production consumption atau dispatch.
6. **Stock Transfer**
   - Transfer dari warehouse asal ke warehouse tujuan dengan status Requested → Approved → In Transit → Received / Cancelled.
   - Saat dispatch, stok asal dikurangi atau masuk in-transit; saat receive, stok tujuan bertambah.
7. **Stock Policies & Alerts**
   - Parameter days-of-supply, safety stock, reorder point, minimum lot, dan lead time per market/part.
   - Sistem membuat alert saat projected stock di bawah kebijakan.
8. **Dealer Stock Swap**
   - Transfer kendaraan antar-dealer demo jika stok satu lokasi tidak sesuai demand dan lokasi lain memiliki stok tersedia.
   - Rekomendasi harus menjelaskan alasan, stock availability, dan dampak pada days of supply.

| ID | Prioritas | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-INV-01 | P0 | Menampilkan stock balance per warehouse/item. | Saldo konsisten dengan ledger dan dapat ditelusuri. |
| FR-INV-02 | P0 | Mendukung GRN dan goods issue. | Receipt menambah dan issue mengurangi saldo dalam satu transaksi atomik. |
| FR-INV-03 | P0 | Mendukung transfer antargudang/dealer demo. | In-transit tidak dihitung sebagai on-hand destination sampai diterima. |
| FR-INV-04 | P0 | Mendukung stock adjustment dengan approval. | Adjustment menyimpan alasan, aktor, nilai sebelum/sesudah, dan approval. |
| FR-INV-05 | P0 | Menghitung available, reserved, on-order, dan in-transit. | Semua komponen stok ditampilkan secara terpisah dan formula terdokumentasi. |
| FR-INV-06 | P0 | Memberikan low-stock/reorder alert. | Alert menggunakan policy yang aktif dan tidak mengubah stok otomatis. |
| FR-INV-07 | P0 | Memvalidasi ketersediaan sebelum reservation/allocation. | Transaksi gagal bila available quantity kurang, kecuali ada approval override. |
| FR-INV-08 | P1 | Menghitung days of supply. | Formula memakai demand rate dan period yang dipilih; hasil menampilkan sumber demand. |
| FR-INV-09 | P1 | Menyediakan dealer stock swap recommendation. | Pengguna dapat meninjau rekomendasi dan menyetujui transfer tanpa auto-transfer. |

### 6.7 Modul 5 — Logistics & Fulfillment

**Tujuan:** mengalokasikan finished goods ke dealer/market, membuat shipment, menjalankan status tracking berbasis event, dan mengonfirmasi penerimaan.

**Halaman dan perilaku:**

1. **Fulfillment Overview**
   - Available finished goods, allocation pending, shipment planned, in-transit, delivered, exception, dan on-time delivery.
   - Volume export publik dapat menjadi konteks distribusi agregat, bukan shipment transaction.
2. **Allocation**
   - Menerima demand/order yang eligible.
   - Memeriksa finished goods available pada warehouse/factory demo.
   - Mendukung partial allocation jika quantity tersedia tidak mencukupi dan policy mengizinkan.
   - Reservation dibuat sebelum shipment dibuat.
3. **Shipment Planning**
   - Shipment ID demo, origin, destination, item/quantity, carrier demo, transport mode, planned dispatch, promised delivery, dan route scenario.
   - Hanya item yang telah dialokasikan dapat dimasukkan ke shipment.
4. **Route Scenarios**
   - Data rute dan jarak adalah skenario simulasi.
   - Moda dapat mencakup road, rail, sea, atau kombinasi jika rute skenario tersedia.
   - MVP menggunakan pemilihan skenario berbasis rule; tidak mengklaim optimisasi live traffic.
5. **Tracking Timeline**
   - Event manual/simulasi seperti `PICKED_UP`, `DEPARTED`, `IN_TRANSIT`, `ARRIVED_AT_HUB`, `OUT_FOR_DELIVERY`, `DELIVERED`, `EXCEPTION`.
   - Tracking MVP berbasis event, bukan live GPS.
   - Event harus memiliki timestamp, location label (demo), actor/source, dan note.
6. **Proof of Delivery (POD)**
   - Konfirmasi penerimaan, nama penerima demo/role, timestamp, quantity accepted, quantity rejected (jika ada), dan attachment demonstrasi bila digunakan.
   - POD menandai fulfillment selesai untuk quantity yang diterima.
7. **Logistics KPI**
   - On-time delivery, shipment lead time, allocation fulfilment, route distance, transport mode mix, dan CO2e estimate jika emission factor dan aktivitas angkut tersedia.
   - Estimasi CO2e wajib diberi label simulasi dan menyimpan sumber faktor emisi.

| ID | Prioritas | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-LOG-01 | P0 | Membuat allocation dari finished goods availability. | Allocation tidak dapat melebihi available quantity. |
| FR-LOG-02 | P0 | Membuat shipment dari allocation approved. | Shipment item harus mengacu pada allocation dan reservation. |
| FR-LOG-03 | P0 | Memilih route/mode scenario. | Route/mode tersimpan sebagai skenario demo dan dapat ditelusuri. |
| FR-LOG-04 | P0 | Mencatat event tracking. | Event mengikuti state transition yang sah dan disimpan berurutan. |
| FR-LOG-05 | P0 | Menyelesaikan delivery melalui POD. | POD valid menandai delivered quantity dan menutup shipment sesuai quantity. |
| FR-LOG-06 | P0 | Mengubah stok saat dispatch dan receipt. | Dispatch memindahkan available ke in-transit/deducts sesuai model; POD memperbarui stok dealer demo bila dikelola. |
| FR-LOG-07 | P1 | Menghitung on-time delivery dan lead time. | KPI hanya menghitung shipment yang memenuhi kelengkapan timestamp. |
| FR-LOG-08 | P1 | Mengestimasi emisi transport. | CO2e tidak dihitung bila jarak, mode, load, atau faktor emisi tidak tersedia. |

### 6.8 Cross-module approvals, workflow events, dan traceability

| ID | Prioritas | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-WF-01 | P0 | Sistem menyediakan approval inbox terpusat. | Pengguna melihat permintaan approval sesuai role dan scope. |
| FR-WF-02 | P0 | Semua approval menyimpan keputusan dan alasan. | Approve/reject/revise menyimpan actor, timestamp, comment, dan reference entity. |
| FR-WF-03 | P0 | Sistem membuat workflow event. | Event utama tersimpan dengan entity, previous/new status, actor, timestamp, dan correlation ID. |
| FR-WF-04 | P0 | Detail record menampilkan hubungan hulu/hilir. | Pengguna dapat berpindah dari demand ke plan, MRP, PO, receipt, inventory, shipment, dan POD. |
| FR-WF-05 | P0 | Event dan mutasi penting idempotent. | Retry request tidak menggandakan receipt, stock movement, atau shipment event. |
| FR-WF-06 | P1 | Sistem menyediakan timeline end-to-end. | Satu demand/order dapat ditelusuri ke seluruh downstream records. |

---

## 7. Alur Bisnis End-to-End

### 7.1 Demand-to-delivery flow

```mermaid
flowchart TD
    A[Public Toyota Sales / Production / Export Data] --> B[Import & Data Validation]
    B --> C[Sales / Regional Analysis]
    C --> D[Forecast Run]
    D --> E[Planner Review & Approval]
    E --> F[Dealer Orders - Synthetic]
    F --> G[Demand Plan: Approved then Released to Production]
    G --> H[Production Plan - Rolling 3 Months]
    H --> I[BOM Explosion & MRP]
    I --> J{Material Sufficient?}
    J -->|Yes| K[Reserve Material]
    J -->|No| L[Create PR]
    L --> M[PR Approval]
    M --> N[PO Creation & Approval]
    N --> O[Supplier Portal Confirmation]
    O --> P[Projected Inbound Updated - Not On-Hand]
    P --> I
    P --> Q[Warehouse Staff posts Supplier GRN on physical arrival]
    Q --> I
    K --> R[Release Production Order]
    R --> S[Goods Issue / Material Consumption]
    S --> T[Production Completion Event]
    T --> U[Create Finished-Goods Receipt Reference]
    U --> V[Warehouse Staff posts Finished-Goods GRN]
    V --> W[Finished Goods Inventory Available]
    W --> X[Allocation to Dealer / Market]
    X --> Y[Shipment Planning & Dispatch]
    Y --> Z[Tracking Events]
    Z --> AA[Proof of Delivery]
    AA --> AB[Update Dealer Inventory & KPI]
    AB --> C
```

### 7.2 Dataflow antarmodul

```mermaid
flowchart LR
    M1["1. Demand & Sales Planning"] -->|Demand Plan Released to Production| M3["3. Production & Material Planning"]
    M3 -->|Material requirements / shortages| M2["2. Supplier Collaboration & Procurement"]
    M2 -->|Approved PO + supplier confirmation / projected inbound (not on-hand)| M4["4. Inventory & Warehouse Control"]
    M4 -->|Material availability| M3
    M3 -->|Production completion event + finished-goods receipt reference| M4
    M4 -->|Available finished goods| M5["5. Logistics & Fulfillment"]
    M5 -->|Delivery / dealer receipt feedback| M4
    M5 -->|Fulfillment status| M1
    M4 -->|Stock coverage| M1
```

### 7.3 Skenario operasional utama

**Skenario A — demand bertambah dan material tidak cukup**

1. Regional Sales Planner membuka Sales Overview dan melihat perubahan penjualan per region.
2. Planner menjalankan forecast baseline dan menginput dealer order demonstrasi.
3. Planner menggabungkan keduanya ke demand plan lalu mengirim untuk approval.
4. Setelah approved, Production Planner membuat production plan untuk period/region/factory scenario.
5. Planner menjalankan MRP; hasil menunjukkan sejumlah komponen `SHORTAGE`.
6. Sistem membuat PR draft berdasarkan net requirement dan need-by date.
7. Procurement Staff meninjau PR, membuat PO demo, lalu mengirimkannya ke Supplier Portal.
8. Supplier Portal mengonfirmasi quantity dan ETA. Status inbound berubah menjadi `ON_ORDER`, bukan on-hand.
9. Warehouse Staff memproses receipt ketika barang dianggap tiba. Stock ledger bertambah dan PO menjadi partially/fully received.
10. MRP dijalankan ulang; production order dirilis ketika material dan kapasitas memenuhi rule.
11. Goods issue mengurangi stok material; production completion menghasilkan referensi penerimaan finished goods dan Warehouse Staff mem-posting GRN untuk menambah stok finished goods.
12. Logistics Staff membuat allocation dan shipment; event tracking serta POD menutup pengiriman.
13. Dashboard menampilkan traceability dari demand sampai delivery.

**Skenario B — dealer kekurangan varian tetapi dealer lain memiliki stok**

1. Sistem membaca demand/order demo, inventory dealer demo, dan order berjalan.
2. Rekomendasi stock swap menunjukkan lokasi asal, tujuan, quantity, dan alasan rekomendasi.
3. Warehouse/role berwenang meninjau dan menyetujui transfer.
4. Transfer berstatus in-transit sampai diterima di lokasi tujuan.
5. Saldo asal dan tujuan berubah sesuai transaction ledger.
6. Sistem memperbarui status fulfillment dan stock coverage.

**Skenario C — supplier memiliki temuan sustainability**

1. Procurement Staff membuka Supplier Profile demo dan mengisi assessment.
2. Item yang tidak memenuhi kriteria menjadi finding.
3. Sistem membuat corrective action dengan owner dan due date.
4. Supplier Portal mengirim response/evidence.
5. Reviewer memeriksa bukti dan menutup atau mengembalikan tindakan.
6. Assessment completion dan open corrective action diperbarui pada dashboard.

### 7.4 State machine utama

| Entity | Status utama | Aturan transisi |
|---|---|---|
| Forecast Run | Draft → Generated → Under Review → Approved / Rejected / Superseded | Forecast tidak langsung menjadi plan; harus dipilih dan disetujui. |
| Dealer Order | Draft → Submitted → Approved / Rejected → Planned → Fulfilled / Cancelled | Hanya order approved yang dapat menjadi demand plan. |
| Demand Plan | Draft → Under Review → Approved → Released to Production / Rejected / Revised | `Approved` dan `Released to Production` adalah dua status/transisi berurutan; hanya setelah release event, plan dapat dipakai Modul 3. |
| Production Plan | Draft → Under Review → Approved → Released → Frozen → Completed / Cancelled | Frozen plan hanya dapat diubah melalui controlled adjustment. |
| PR | Draft → Submitted → Approved / Rejected → Converted to PO / Cancelled | PO harus merujuk PR approved atau memiliki alasan manual yang diaudit. |
| PO | Draft → Pending Approval → Approved → Sent → Acknowledged / Partially Confirmed → Partially Received → Received → Closed | Receipt tidak dapat melebihi outstanding quantity. |
| Supplier Corrective Action | Open → Assigned → Submitted → Under Review → Verified / Rejected → Closed | Closure harus disertai reviewer dan evidence/notes. |
| Transfer Order | Draft → Requested → Approved → In Transit → Received / Cancelled | Quantity asal diperiksa sebelum dispatch dan tujuan diperiksa saat receipt. |
| Production Order | Planned → Released → In Progress → Completed / On Hold / Cancelled | Release membutuhkan validasi kapasitas dan material. |
| Shipment | Planned → Allocated → Ready → Dispatched → In Transit → Delivered / Exception / Cancelled | Delivered memerlukan POD atau rule exception yang eksplisit. |

---

## 8. Aturan Bisnis dan Perhitungan

### 8.1 Forecast

- Forecast MVP bersifat baseline dan dapat diaudit.
- *Seasonal naive* digunakan ketika tersedia minimal 12 bulan historis yang sebanding: forecast suatu bulan mengacu pada realisasi bulan yang sama pada tahun sebelumnya.
- *Moving average* menjadi metode pembanding dengan window yang dapat dikonfigurasi.
- Hasil forecast disimpan sebagai run terpisah dengan method, parameter, input data version, horizon, region, metric, generated_at, dan user.
- Forecast tidak boleh dibuat dengan mencampur annual data 2017–2023 ke dalam deret monthly 2024–2026 seolah-olah observasi bulanan.
- Data yang belum lengkap, N/A, atau definisi periodenya berbeda harus ditandai dan tidak diimputasi diam-diam.

**WAPE:**

\[
WAPE = \frac{\sum_t |Actual_t - Forecast_t|}{\sum_t Actual_t} \times 100\%
\]

**Forecast Bias (konvensi yang digunakan aplikasi):**

\[
Bias = \frac{\sum_t (Forecast_t - Actual_t)}{\sum_t Actual_t} \times 100\%
\]

Nilai bias positif berarti forecast cenderung lebih tinggi daripada actual. Jika penyebut nol atau data tidak cukup, KPI ditampilkan sebagai `N/A` beserta alasannya.

### 8.2 Demand recommendation / ABCD

- Klasifikasi A/B/C/D dapat mengikuti pola historis TOSS yang dijelaskan paper, tetapi ambang klasifikasi harus dapat dikonfigurasi dan tidak dianggap sebagai batas resmi universal.
- Rekomendasi order mempertimbangkan demand history, stock on hand, reserved quantity, open orders, forecast, dan target stock policy.
- Sistem hanya menyajikan rekomendasi dan alasan; pengguna/dealer tetap memutuskan order.

### 8.3 Material Requirements Planning (MRP)

Untuk setiap production plan line dan BOM component:

\[
GrossRequirement = PlannedProductionQty \times BOMQtyPerUnit
\]

\[
NetRequirement = \max(0, GrossRequirement + SafetyStock - AvailableStock - ConfirmedInbound)
\]

Keterangan:
- `AvailableStock` = on-hand minus reserved, quarantine, atau blocked stock.
- `ConfirmedInbound` hanya memasukkan PO/receipt yang status serta ETA-nya memenuhi aturan konfigurasi. PO yang belum dikonfirmasi tidak otomatis dianggap pasti.
- Scrap/yield factor, minimum order quantity, lot size, dan lead time dapat diterapkan bila tersedia di BOM/supplier part configuration demo.
- Hasil MRP menandai part sebagai `AVAILABLE`, `SHORTAGE`, atau `ON_ORDER`.
- Setiap MRP run bersifat immutable; perubahan parameter menghasilkan run baru.

### 8.4 Inventory

**Available quantity:**

\[
Available = OnHand - Reserved - Quarantined - Blocked
\]

**Days of Supply:**

\[
DoS = \frac{AvailableStock}{AverageDailyDemand}
\]

**Reorder Point:**

\[
ROP = (AverageDailyDemand \times LeadTimeDays) + SafetyStock
\]

- Demand rate harus menyimpan period dan sumber yang digunakan.
- Safety stock dan lead time adalah parameter policy/demo, bukan angka aktual Toyota jika tidak disediakan sumber.
- Receipt, issue, transfer, adjustment, reservation, dispatch, dan completion harus menghasilkan stock movement.
- Balance tidak boleh diedit langsung dari halaman tabel; hanya melalui transaksi yang sah.

### 8.5 Logistics

- `On-time delivery` dihitung dari shipment delivered dengan `delivered_at <= promised_at` dibagi shipment delivered yang memiliki kedua timestamp.
- `Shipment lead time` = `delivered_at - dispatched_at`.
- Allocation hanya dapat menggunakan finished goods yang available.
- Dispatch mengurangi available finished goods dan memindahkan quantity ke in-transit atau mengurangi stok asal sesuai model inventori yang dipilih. Implementasi harus konsisten pada semua transaksi.
- POD memperbarui delivered quantity, status shipment, dan stok dealer demo jika dealer warehouse digunakan.
- CO2e estimate hanya boleh dihitung bila data aktivitas (misalnya distance, mass/load, mode) dan emission factor tersedia. Simpan versi faktor emisi. Bila tidak lengkap, tampilkan `Not calculated`, bukan angka perkiraan tanpa dasar.

### 8.6 Data period dan metric semantics

- Sales, production, dan exports adalah metric terpisah karena memiliki titik pencatatan yang berbeda.
- Sales Jepang dihitung berdasarkan registrations dan notifications serta dapat mencakup kendaraan yang diproduksi di luar Jepang.
- Definisi overseas sales dapat berbeda antarnegara.
- Japan production mencakup complete vehicles dan KD kits yang dihitung saat line-off di Jepang; overseas production mengecualikan KD kits dari Jepang dan dihitung saat line-off di lokasi.
- Exports dihitung saat ship loading.
- Annual total, monthly actual, YTD, dan comparison window (misalnya Apr–Sep) harus diberi `period_type` berbeda agar tidak dijumlahkan ganda.

---

## 9. Data, Sumber, dan Aturan Provenance

### 9.1 Klasifikasi data

| `data_status` | Makna | Contoh | Aturan UI & API |
|---|---|---|---|
| `REAL_PUBLIC` | Angka yang tersedia langsung dari workbook/laporan resmi Toyota. | Sales, production, exports; supplier aggregate; logistics indicators. | Label `PUBLIC DATA`; simpan source file, sheet/page, period, unit, dan lineage. |
| `CASE_REFERENCE` | Proses, prinsip, atau parameter historis dari paper dan laporan. | Getsudo planning, TOSS, stock-day, sourcing lead time, TPS/E-TOSS workflow. | Label `CASE REFERENCE`; tampilkan market, observed period, source page, limitation. |
| `SYNTHETIC` | Transaksi/master operasional yang tidak ada pada lampiran. | Dealer order, supplier demo, PO, BOM, kapasitas, stock ledger, shipment, tracking. | Label `SIMULATED`; `is_synthetic=true`; jangan gabungkan dengan actual tanpa pemisahan. |
| `INDUSTRY_CONTEXT` | Benchmark industri dari OICA. | Country/region vehicle production Q1 benchmark. | Label `INDUSTRY BENCHMARK`; hanya pada halaman pembanding industri. |

Semua record actual/reference/synthetic harus memiliki atau terhubung ke metadata provenance. Untuk transaksi simulasi, `is_synthetic=true` wajib diisi dan tidak boleh diubah menjadi false oleh pengguna biasa.

### 9.2 Inventaris sumber lampiran

| Kode | File | Isi yang digunakan | Status dan batas penggunaan |
|---|---|---|---|
| TS202609 | `production_sales_figures_202609_id.xlsx` | 9 sheet: Notes, Sales, Sales by Country/Region, Production, Production by Country/Region, Exports, Exports by Country/Region, Electrified Vehicle Sales, Lexus Sales. | Sumber utama kuantitatif; Toyota (incl. Lexus); tahunan 2017–2023, bulanan 2024–2025, Jan–Sep 2026. |
| TS202606 | `production_sales_figures_202606_3_id.xlsx` | Struktur sheet sejenis, dengan snapshot data 2026 sampai Juni. | Snapshot pembanding/rekonsiliasi. Jangan append data overlapping sebagai master rows kedua. |
| SDB25 | `sdb25_en.md` | Supplier initiative, SAQ/self-assessment, CDP Supply Chain, logistics, social supply chain data, quality. | Supplier dan logistics actual bersifat agregat; tidak menyediakan supplier transaction detail atau stok harian. |
| IR24 | `2024_001_integrated_en.md` | Toyota Production System, supplier collaboration, Basic Purchasing Policies, Supplier Sustainability Guidelines, E-TOSS. | Referensi proses/prinsip; bukan log PO, receipt, atau shipment. |
| TOM16 | `15_150401(3).pdf` | Global SCM Toyota; monthly plan, market adaptation, TOSS, component sourcing, stock and lead-time cases. | Parameter historis/studi kasus; wajib simpan page, market, observed period, dan limitation. |
| OICA26 | `Total-2026_id.xlsx` | Sheet TOTAL, Q1 country/region vehicle-production categories, YTD values dan variation. | Industry benchmark saja; bukan data produksi atau pangsa pasar Toyota. |
| Case Study | `CaseStudy(1).md` | Rumusan masalah, tujuan, lima modul, flow integrasi, data boundaries. | Basis framing dan konteks produk. |
| Proposal | `Proposal_SCM_Nexus_Toyota(1).docx` | Modul, pengguna, data, KPI, arsitektur, entity list, batasan, dan flow. | Basis utama scope dan kebutuhan produk. |
| Implementation Plan | `Implementation_Plan_SCM_Nexus_Toyota(1).docx` | ETL, synthetic dataset, roadmap 12 minggu, gates, acceptance, deliverables, DoD. | Basis rencana pelaksanaan MVP. |

### 9.3 Catatan data aktual Toyota

**Workbook September 2026 menjadi prioritas utama**, karena lebih baru dan mencakup data sampai September 2026. Workbook Juni 2026 dipertahankan untuk pemeriksaan revisi dan konsistensi.

Aturan ETL:

1. Pilih baris **Toyota (incl. Lexus)** untuk cakupan kuantitatif perusahaan. Jangan mencampur Daihatsu, Hino, atau group total ke seri Toyota.
2. Periode: annual 2017–2023, monthly 2024–2025, dan monthly Jan–Sep 2026.
3. Baris YoY di workbook menjadi atribut `yoy_rate`, bukan record kendaraan.
4. Gunakan `units=vehicles` untuk jumlah kendaraan.
5. Simpan `period_grain`, `period_type`, dan `period_start` secara terpisah.
6. Jika periode dan metric sama ada pada dua workbook, pilih snapshot September 2026 sebagai sumber utama, kecuali audit menemukan revisi yang harus ditandai.
7. Simpan region mapping version karena workbook menyebut adanya perubahan sebagian klasifikasi wilayah internal pada Januari 2022.
8. Angka kosong/N/A tidak boleh otomatis dianggap nol.
9. Periksa konsistensi annual vs monthly totals hanya ketika definisi dan periode sebanding.
10. Jangan menjumlahkan sales, production, dan exports menjadi satu metrik.

### 9.4 Supplier dan logistics actual dari SDB25

Data aggregate yang dapat dipakai pada dashboard supplier:

| Indikator jumlah supplier Tier-1 | FY2023 | FY2024 | FY2025 |
|---|---:|---:|---:|
| Total suppliers (Tier 1) | 11,167 | 11,349 | 11,759* |
| Japan (parts) | 477 | 480 | 487 |
| Overseas (parts) | 3,034 | 2,978 | 3,013 |
| Japan (equipment, logistics, etc.) | 1,267 | 1,264 | 1,267 |
| Overseas (equipment, logistics, etc.) | 6,389 | 6,627 | 6,992 |

`*` Scope footnote pada sumber: Toyota Motor Corporation dan 20 overseas companies. Angka aggregate tidak dapat dipecah menjadi profil vendor, kinerja PO, atau on-time delivery vendor individual.

SDB25 juga menyebut FY2025 menerima self-assessment dari 242 perusahaan besar di Jepang dan memberikan feedback hasil scoring. Program CDP Supply Chain 2024 menerima respons supplier yang mewakili sekitar 84% total purchasing value Toyota Motor Corporation. Angka-angka ini dipakai sebagai konteks agregat/program, bukan jumlah supplier demo.

SDB25 mencatat Logistics CO2 emissions di Jepang turun 11% dibandingkan level 2018 pada hasil 2024. Informasi ini adalah indikator pada scope laporan, bukan emisi shipment demo SCM Nexus. Contoh multimoda road/rail/sea dapat menjadi referensi rancangan transport mode.

### 9.5 Parameter historis TOM16

| Parameter / praktik | Nilai atau keterangan sumber | Cara penggunaan di aplikasi |
|---|---|---|
| Monthly production plan | Koordinasi penjualan-produksi; rencana rolling 3 bulan; proses review berulang. | Menjadi acuan workflow plan review, approval, dan rolling horizon. |
| TOSS | Klasifikasi varian A/B/C/D; sekitar 7 dari 80 spesifikasi Camry mewakili sekitar 80–90% penjualan pada konteks China yang dibahas. | Menjadi inspirasi rekomendasi order dan pengelompokan varian demo; bukan statistik global. |
| China component lead time | Beberapa komponen dari Jepang sekitar 20 hari dalam contoh paper. | Parameter scenario demo yang dapat diubah dan ditandai `CASE_REFERENCE`. |
| U.S. dealer stock | Sekitar 40–60 hari stok pada konteks paper. | Contoh policy scenario; bukan target default semua dealer/pasar. |
| Dealer stock swap | Dibahas sebagai cara pemenuhan kebutuhan antar-dealer; angka historis 25–30% dalam konteks pasar/periode paper yang dijelaskan proposal. | Parameter konteks dan skenario simulasi; tidak dianggap kondisi saat ini. |
| Market adjustment | Jepang, Eropa, China, dan AS memiliki karakteristik order/stock dan window penyesuaian yang berbeda. | Policy dapat ditentukan per market; jangan memakai satu rule global secara paksa. |

### 9.6 Industry benchmark OICA

- Workbook `Total-2026_id.xlsx` berisi sheet `TOTAL`, dengan 1.683 rows dan country/region, vehicle category, YTD Q1 period, values, dan variation.
- Data disimpan pada `industry_production_benchmarks` dan ditampilkan pada halaman `Industry Benchmark` terpisah.
- Tidak boleh masuk ke perhitungan actual Toyota, forecast Toyota, produksi Toyota, atau KPI Toyota.

### 9.7 Metadata wajib untuk data lineage

Setiap baris fact atau parameter minimal memiliki:

```text
source_file
source_document_code
source_sheet_or_page
source_row_reference
source_column_reference
source_period
period_grain
period_type
unit
import_batch_id
extracted_at
imported_at
data_status
is_synthetic
region_mapping_version (jika relevan)
```

Untuk transaksi simulasi yang dibuat pengguna, `source_file` boleh kosong, tetapi wajib ada `created_by`, `created_at`, `scenario_id` (jika ada), `data_status=SYNTHETIC`, dan `is_synthetic=true`.

---

## 10. Rancangan Data dan ERD Konseptual

### 10.1 Kelompok entitas

| Domain | Tabel/entitas inti | Fungsi |
|---|---|---|
| Source & Governance | `source_documents`, `import_batches`, `import_rows`, `data_lineage`, `data_quality_issues` | Pengelolaan file, batch import, rekonsiliasi, dan asal data. |
| Master Data | `countries`, `regions`, `region_mapping_versions`, `factories`, `vehicle_categories`, `periods`, `parts_demo`, `vehicle_models_demo`, `warehouses_demo`, `dealers_demo`, `suppliers_demo` | Referensi dimensi aktual dan master transaksi demo. |
| Public Actuals | `sales_actuals`, `sales_by_region`, `production_actuals`, `production_by_region`, `export_actuals`, `exports_by_region`, `electrified_sales`, `lexus_sales` | Fakta publik yang sudah dinormalisasi. |
| Industry Context | `industry_production_benchmarks` | Benchmark OICA yang terpisah dari actual Toyota. |
| Demand | `forecast_runs`, `forecast_values`, `dealer_orders_demo`, `dealer_order_lines`, `demand_plans`, `demand_plan_lines` | Forecast, order dealer, dan demand plan. |
| Supplier / Procurement | `supplier_parts_demo`, `supplier_assessments`, `supplier_assessment_items`, `corrective_actions`, `purchase_requests`, `purchase_request_lines`, `purchase_orders`, `purchase_order_lines`, `supplier_confirmations`, `supplier_receipts` | Assessment, CAPA, PR, PO, supplier response, dan receipt. |
| Production / MRP | `bom_headers`, `bom_items`, `factory_capacity_scenarios`, `production_plans`, `production_plan_lines`, `mrp_runs`, `material_requirements`, `production_orders`, `production_progress_events` | Perencanaan produksi, BOM, MRP, dan eksekusi simulasi. |
| Inventory | `inventory_balances`, `inventory_movements`, `goods_receipts`, `goods_issues`, `inventory_reservations`, `stock_transfers`, `stock_policies`, `stock_alerts` | Ledger stok dan policy. |
| Logistics | `allocation_plans`, `allocation_lines`, `route_scenarios`, `shipments_demo`, `shipment_items`, `tracking_events`, `proof_of_delivery` | Alokasi, transport, tracking, dan penerimaan. |
| Workflow | `users`, `roles`, `permissions`, `approvals`, `approval_actions`, `workflow_events`, `audit_logs`, `notifications` | Hak akses, keputusan, event, audit, dan notifikasi. |

### 10.2 ERD konseptual

```mermaid
erDiagram
    SOURCE_DOCUMENTS ||--o{ IMPORT_BATCHES : contains
    IMPORT_BATCHES ||--o{ DATA_LINEAGE : traces
    REGIONS ||--o{ SALES_ACTUALS : groups
    REGIONS ||--o{ PRODUCTION_ACTUALS : groups
    REGIONS ||--o{ EXPORT_ACTUALS : groups
    FORECAST_RUNS ||--o{ FORECAST_VALUES : produces
    DEALERS_DEMO ||--o{ DEALER_ORDERS_DEMO : submits
    DEALER_ORDERS_DEMO ||--o{ DEALER_ORDER_LINES : contains
    DEMAND_PLANS ||--o{ DEMAND_PLAN_LINES : contains
    DEMAND_PLAN_LINES }o--|| DEALER_ORDER_LINES : aggregates
    DEMAND_PLANS ||--o{ PRODUCTION_PLANS : feeds
    PRODUCTION_PLANS ||--o{ PRODUCTION_PLAN_LINES : contains
    BOM_HEADERS ||--o{ BOM_ITEMS : contains
    PRODUCTION_PLAN_LINES ||--o{ MRP_RUNS : evaluated_by
    MRP_RUNS ||--o{ MATERIAL_REQUIREMENTS : creates
    MATERIAL_REQUIREMENTS }o--o| PURCHASE_REQUEST_LINES : sourced_by
    PURCHASE_REQUESTS ||--o{ PURCHASE_REQUEST_LINES : contains
    PURCHASE_REQUESTS ||--o{ PURCHASE_ORDERS : converted_to
    SUPPLIERS_DEMO ||--o{ PURCHASE_ORDERS : receives
    PURCHASE_ORDERS ||--o{ PURCHASE_ORDER_LINES : contains
    PURCHASE_ORDER_LINES ||--o{ SUPPLIER_CONFIRMATIONS : confirmed_by
    PURCHASE_ORDER_LINES ||--o{ SUPPLIER_RECEIPTS : received_by
    WAREHOUSES_DEMO ||--o{ INVENTORY_BALANCES : stores
    INVENTORY_BALANCES ||--o{ INVENTORY_MOVEMENTS : changes
    PRODUCTION_ORDERS ||--o{ INVENTORY_MOVEMENTS : consumes_or_produces
    ALLOCATION_PLANS ||--o{ ALLOCATION_LINES : contains
    ALLOCATION_LINES ||--o{ SHIPMENT_ITEMS : fulfilled_by
    SHIPMENTS_DEMO ||--o{ SHIPMENT_ITEMS : contains
    SHIPMENTS_DEMO ||--o{ TRACKING_EVENTS : tracks
    SHIPMENTS_DEMO ||--o| PROOF_OF_DELIVERY : closes_with
    USERS ||--o{ AUDIT_LOGS : performs
    USERS ||--o{ APPROVALS : decides
    WORKFLOW_EVENTS }o--|| AUDIT_LOGS : correlates
```

### 10.3 Aturan integritas database

- Gunakan primary key UUID untuk entitas dan human-readable document number untuk PR/PO/order/shipment.
- Unique constraints untuk nomor dokumen, kombinasi source row natural key, dan external source identifiers.
- Foreign key wajib untuk relasi antarproses.
- Gunakan decimal/numeric untuk jumlah yang dapat memiliki pecahan; integer untuk vehicle counts bila sesuai definisi.
- Inventory ledger dan workflow events bersifat append-only; koreksi menggunakan reversal event.
- Hindari menghapus transaksi yang telah disetujui atau diproses; gunakan cancel/void dengan alasan dan audit.
- Setiap transaksi yang memengaruhi balance diproses dalam database transaction dan menggunakan row-level locking/optimistic concurrency agar tidak terjadi overselling atau double receipt.
- Simpan snapshot/version pada forecast, BOM, capacity scenario, stock policy, dan route scenario agar hasil dapat direproduksi.

---

## 11. Arsitektur Teknis yang Direkomendasikan

### 11.1 Keputusan arsitektur

Gunakan **modular monolith**: satu backend FastAPI, satu PostgreSQL, satu frontend Next.js, serta worker untuk import/forecast/MRP. Ini lebih sederhana untuk MVP dibanding microservices, tetapi batas domain dan API tetap dipisah per modul agar dapat dikembangkan bertahap.

### 11.2 Technology stack

| Layer | Teknologi | Peran |
|---|---|---|
| Frontend | Next.js + TypeScript | Routing, SSR/public pages, protected app, forms, dashboard, data tables. |
| Styling / UI | Tailwind CSS + reusable component system (mis. shadcn/ui) | Design token, form, dialog, table, navigation, accessible primitives. |
| Component animation | Motion | Hover, dialogs, tabs, list transitions, loading and micro-interactions. |
| Scroll animation | GSAP + ScrollTrigger | Animasi terarah pada homepage/landing storytelling; tidak dipakai untuk semua kontrol aplikasi. |
| Smooth scroll | Lenis | Smooth scroll pada landing/public long-form page; tidak menggantikan scroll native pada tabel/dashboard. |
| Charts | Recharts atau Apache ECharts | Grafik tren, comparison, time series, dan KPI. Pilih satu library utama untuk konsistensi. |
| Backend | FastAPI + Python | REST API, business rules, RBAC, workflow, MRP, forecast, reporting. |
| Validation / ORM | Pydantic + SQLAlchemy | Request/response validation dan persistence. |
| Migration | Alembic | Versi schema database. |
| Database | PostgreSQL | Master, actual, synthetic transaction, audit, event, provenance. |
| ETL | Python + openpyxl/pandas | Baca Excel, normalize, validate, deduplicate, lineage. |
| Background jobs | Celery + Redis (atau worker setara) | Import batch, forecast run, MRP run, dan proses berat. |
| File storage | Local volume pada MVP; S3-compatible storage saat production | File sumber, evidence, dan attachment POD demo. |
| Deployment | Docker Compose | Frontend, API, worker, Redis, PostgreSQL, reverse proxy. |
| Reverse proxy | Nginx atau Caddy | TLS termination, routing, static files, compression. |

### 11.3 Komunikasi komponen

```mermaid
flowchart TB
    U[User Browser] --> FE[Next.js Frontend]
    FE -->|HTTPS REST / JSON| API[FastAPI Modular Backend]
    API --> DB[(PostgreSQL)]
    API --> Q[Redis Queue]
    Q --> W[Python Worker]
    W --> DB
    W --> FS[File Storage]
    API --> FS
    API --> OBS[Logs / Metrics]
    W --> OBS
```

### 11.4 Backend domain modules

| Domain package | Tanggung jawab |
|---|---|
| `auth` | Login, refresh/session, password reset, user context. |
| `access_control` | Roles, permissions, scope checks. |
| `data_ingestion` | Upload, parsing, staging, validation, deduplication, publish. |
| `provenance` | Source catalog, data lineage, status data, source references. |
| `analytics` | KPI, aggregation, report queries. |
| `demand` | Sales actual query, forecast, dealer orders, demand plans. |
| `procurement` | Supplier, assessment, corrective action, PR, PO, confirmation, receipts. |
| `production` | Factory scenario, production planning, BOM, MRP, production orders. |
| `inventory` | Stock ledger, balance, receipt, issue, transfer, reservation, policy. |
| `logistics` | Allocation, route scenario, shipment, tracking, POD. |
| `workflow` | Approval engine, state transitions, domain events. |
| `audit` | Append-only audit log dan activity history. |
| `notifications` | In-app notifications dan read/unread state. |

### 11.5 Pola integrasi internal

- API melakukan validasi dan otorisasi sebelum memanggil domain service.
- Perubahan transaksi dan pencatatan event dilakukan dalam database transaction.
- Gunakan transactional outbox untuk event yang memicu worker/notifikasi agar tidak terjadi status berubah tetapi event hilang.
- Setiap event memiliki `event_id`, `event_type`, `aggregate_type`, `aggregate_id`, `correlation_id`, `actor_id`, `occurred_at`, `payload`, dan `schema_version`.
- Consumer harus idempotent berdasarkan `event_id`.
- Modul saling berintegrasi melalui service/event internal, bukan frontend yang menulis status langsung ke modul lain.

### 11.6 API convention

- Prefix: `/api/v1`.
- JSON request/response.
- Pagination: `page`, `page_size`, `sort`, `order` atau cursor bila volume besar.
- Filtering menggunakan query parameters yang terdokumentasi.
- Error format konsisten: `code`, `message`, `details`, `request_id`.
- Semua mutating request harus memvalidasi role, state transition, dan concurrency.
- Endpoint import/forecast/MRP mengembalikan job ID; progress diambil melalui status endpoint.

### 11.7 Endpoint inti (rancangan)

| Method | Endpoint | Kegunaan |
|---|---|---|
| POST | `/api/v1/auth/login` | Login. |
| POST | `/api/v1/auth/logout` | Logout/session revoke. |
| POST | `/api/v1/auth/forgot-password` | Meminta reset token. |
| POST | `/api/v1/auth/reset-password` | Mengganti password dengan token valid. |
| GET | `/api/v1/me` | Profil, role, permission, landing route. |
| GET | `/api/v1/dashboard/overview` | KPI ringkasan dan attention queue. |
| POST | `/api/v1/imports` | Upload/import source file ke staging. |
| GET | `/api/v1/imports/{batch_id}` | Status batch import. |
| POST | `/api/v1/imports/{batch_id}/validate` | Jalankan validasi. |
| POST | `/api/v1/imports/{batch_id}/publish` | Publish setelah validasi dan approval. |
| GET | `/api/v1/data/sources` | Source catalog. |
| GET | `/api/v1/data/lineage/{entity_type}/{entity_id}` | Lineage record. |
| GET | `/api/v1/analytics/sales` | Sales historical. |
| GET | `/api/v1/analytics/production` | Production historical. |
| GET | `/api/v1/analytics/exports` | Export historical. |
| POST | `/api/v1/demand/forecasts` | Membuat forecast run. |
| GET | `/api/v1/demand/forecasts/{id}` | Detail forecast. |
| POST | `/api/v1/demand/forecasts/{id}/submit` | Submit for review. |
| POST | `/api/v1/demand/forecasts/{id}/approve` | Approve forecast. |
| POST | `/api/v1/demand/dealer-orders` | Membuat dealer order demo. |
| POST | `/api/v1/demand/plans` | Membuat demand plan. |
| POST | `/api/v1/demand/plans/{id}/approve` | Approve demand plan. |
| GET/POST | `/api/v1/procurement/suppliers` | Daftar/buat supplier demo. |
| POST | `/api/v1/procurement/suppliers/{id}/assessments` | Membuat assessment. |
| POST | `/api/v1/procurement/corrective-actions` | Membuat corrective action. |
| POST | `/api/v1/procurement/purchase-requests` | Membuat PR. |
| POST | `/api/v1/procurement/purchase-orders` | Membuat PO dari PR approved. |
| POST | `/api/v1/supplier-portal/purchase-orders/{id}/confirm` | Supplier mengonfirmasi PO. |
| POST | `/api/v1/procurement/receipts` | Memproses supplier receipt. |
| POST | `/api/v1/production/plans` | Membuat production plan. |
| POST | `/api/v1/production/mrp-runs` | Menjalankan MRP. |
| GET | `/api/v1/production/mrp-runs/{id}` | Detail kebutuhan dan shortage. |
| POST | `/api/v1/production/orders/{id}/release` | Release production order. |
| POST | `/api/v1/production/orders/{id}/progress` | Progress event. |
| GET | `/api/v1/inventory/balances` | Stock balance. |
| GET | `/api/v1/inventory/ledger` | Stock movement ledger. |
| POST | `/api/v1/inventory/goods-receipts` | Goods receipt. |
| POST | `/api/v1/inventory/goods-issues` | Goods issue. |
| POST | `/api/v1/inventory/transfers` | Membuat stock transfer. |
| POST | `/api/v1/logistics/allocations` | Allocation finished goods. |
| POST | `/api/v1/logistics/shipments` | Membuat shipment. |
| POST | `/api/v1/logistics/shipments/{id}/events` | Tracking event. |
| POST | `/api/v1/logistics/shipments/{id}/pod` | Proof of delivery. |
| GET | `/api/v1/approvals` | Approval inbox. |
| POST | `/api/v1/approvals/{id}/decision` | Approval decision. |
| GET | `/api/v1/audit-logs` | Audit log (scoped). |

---

## 12. UX, Visual Design, dan Motion Specification

### 12.1 Arah visual

- Minimalis, tenang, dan berorientasi data; hindari tampilan yang ramai dengan card berulang, gradient berlebihan, glow, serta dekorasi yang tidak membantu pekerjaan.
- Gunakan warna dasar netral (off-white atau charcoal untuk mode gelap), teks kontras tinggi, garis pemisah halus, dan satu accent color untuk primary action/status penting.
- Gunakan typography yang mudah dibaca (mis. Inter/Geist) dengan hierarki yang konsisten.
- Gunakan grid dan spacing yang konsisten; berikan ruang cukup pada tabel, chart, dan form.
- Hindari penggunaan chart hanya untuk dekorasi. Setiap chart harus menjawab pertanyaan operasional tertentu.
- Status data dan workflow harus dapat dibedakan tanpa bergantung pada warna saja; sertakan label teks dan icon.

### 12.2 Design system

**Komponen reusable minimum:**

- `AppShell`, `Sidebar`, `Topbar`, `Breadcrumbs`, `ContextFilterBar`.
- `PageHeader`, `KpiSummary`, `ChartPanel`, `DataTable`, `FilterDrawer`.
- `StatusBadge`, `DataProvenanceBadge`, `SourceLineagePanel`.
- `ApprovalPanel`, `ActivityTimeline`, `RelatedRecords`, `EmptyState`.
- `FormSection`, `ValidatedInput`, `DateRangePicker`, `EntityPicker`.
- `ConfirmDialog`, `SideSheet`, `Toast`, `Skeleton`, `ErrorState`.

**Status/provenance label:**

- `PUBLIC DATA` untuk `REAL_PUBLIC`.
- `CASE REFERENCE` untuk `CASE_REFERENCE`.
- `SIMULATED` untuk `SYNTHETIC`.
- `INDUSTRY BENCHMARK` untuk `INDUSTRY_CONTEXT`.

Setiap badge selalu disertai penjelasan saat hover/click dan digunakan konsisten pada table, detail, report, dan export.

### 12.3 Penggunaan library animasi

| Library | Pemakaian | Batasan |
|---|---|---|
| Motion | Komponen UI: dialog, dropdown, tab, toast, menu, row highlight, page transition ringan. | Hindari animasi panjang pada form/transaksi; status perubahan harus segera terbaca. |
| GSAP + ScrollTrigger | Storytelling scroll pada homepage: hero reveal, flow section, modul section, source section. | Tidak digunakan untuk menggerakkan data table, chart axis, atau business-critical controls. |
| Lenis | Smooth scroll pada homepage/about page yang panjang. | Dashboard dan tabel menggunakan native scrolling agar keyboard, touch, dan nested scroll tetap terprediksi. |

**Aturan integrasi:**
- GSAP dan Motion tidak boleh mengontrol properti animasi yang sama pada elemen yang sama.
- Lenis harus dihentikan/dinonaktifkan pada reduced-motion preference dan tidak mematikan scroll native.
- Gunakan `prefers-reduced-motion` untuk mengurangi/meniadakan animasi.
- Animasi adalah enhancement, bukan syarat untuk memahami status atau menyelesaikan transaksi.
- Prioritaskan transform/opacity dan hindari layout thrashing.

### 12.4 Responsiveness dan accessibility

- Desktop-first untuk dashboard operasional; tetap usable pada tablet dan mobile.
- Tabel kompleks dapat berubah menjadi card/list atau horizontal scroll yang terkontrol pada viewport kecil.
- Semua input memiliki label; semua dialog dapat diakses keyboard; focus state harus jelas.
- Kontras teks dan status harus memadai; jangan mengandalkan warna saja.
- Chart menyediakan ringkasan tekstual atau table view.
- Target desain mengikuti WCAG 2.1 AA sejauh komponen yang digunakan mendukung.

### 12.5 UI behavior per halaman

- Tombol primary hanya satu per halaman/section sesuai konteks.
- Aksi destruktif atau yang mengubah stok memerlukan confirmation dialog.
- Approval dan release memerlukan ringkasan konsekuensi sebelum final submit.
- Setelah mutasi berhasil, halaman menampilkan transaction ID, status baru, dan related records.
- Saat terjadi conflict (misalnya stok sudah di-reserve pengguna lain), tampilkan latest balance dan minta pengguna mengulang keputusan; jangan overwrite diam-diam.

---

## 13. Dashboard, Laporan, dan KPI

### 13.1 Control Tower (lintas modul)

Dashboard `/app/overview` menampilkan:

- Demand: sales trend, forecast status, dealer order waiting approval.
- Production: production plan released, plan quantity, progress status, material shortage count.
- Procurement: open PR, open PO, pending supplier confirmations, overdue expected receipts.
- Inventory: raw material availability, finished goods availability, low-stock alert, in-transit stock.
- Logistics: allocation pending, shipment in transit, delivered, exception, on-time rate.
- Attention queue: approval pending, shortage, overdue supplier confirmation, inventory alert, shipment exception.
- Recent activity: event lintas modul dengan actor dan timestamp.

Semua widget harus tunduk pada context filter dan menyertakan status data. Jika widget memuat angka aktual dan simulasi, tampilkan dua nilai/sumber terpisah atau berikan filter eksplisit.

### 13.2 Definisi KPI

| Domain | KPI | Definisi ringkas | Sumber |
|---|---|---|---|
| Demand | Sales by region | Jumlah kendaraan per region/period sesuai definisi workbook. | `REAL_PUBLIC`. |
| Demand | YoY rate | Persentase perubahan terhadap periode pembanding yang tersedia; utamakan angka sumber jika tersedia. | `REAL_PUBLIC`. |
| Demand | WAPE | Total absolute forecast error dibagi total actual pada periode evaluasi. | Actual + forecast run. |
| Demand | Forecast bias | Selisih forecast vs actual dengan konvensi pada bagian 8.1. | Actual + forecast run. |
| Demand | Order fulfilment ratio | Quantity order demo yang terpenuhi dibagi quantity order eligible. | `SYNTHETIC`. |
| Supplier | Assessment completion | Supplier demo yang assessment-nya selesai dibagi supplier demo yang wajib dinilai. | Demo supplier + assessment. |
| Supplier | PO confirmation rate | PO line yang dikonfirmasi dibagi PO line yang dikirim dan eligible. | `SYNTHETIC`. |
| Supplier | Supplier on-time delivery | Receipt yang diterima pada/lebih awal dari expected date dibagi receipt eligible. | `SYNTHETIC`. |
| Production | Production plan attainment | Actual produced quantity / planned quantity untuk grain dan skenario yang setara. | Demo production; compare historical actual hanya bila sebanding. |
| Production | Material availability | Material tersedia dibanding gross requirement untuk MRP run. | `SYNTHETIC`. |
| Production | Shortage count | Jumlah item requirement dengan net requirement positif. | `SYNTHETIC`. |
| Inventory | Days of supply | Available stock / average daily demand. | Stock demo + demand baseline. |
| Inventory | Inventory accuracy | Hasil stock count vs system balance bila stock count demo dilakukan. | `SYNTHETIC`. |
| Inventory | Stockout count | Jumlah item/location yang available stock-nya nol saat ada demand. | `SYNTHETIC`. |
| Logistics | On-time delivery | Delivered shipment yang memenuhi promised date dibagi delivered shipment eligible. | `SYNTHETIC`. |
| Logistics | Shipment lead time | Delivered timestamp minus dispatched timestamp. | `SYNTHETIC`. |
| Logistics | Allocation fulfilment | Quantity teralokasi dibagi quantity demand eligible. | `SYNTHETIC`. |
| Logistics | Transport CO2e estimate | Estimasi berbasis activity data dan emission factor yang terdaftar. | `SYNTHETIC` / faktor referensi. |
| Integration | End-to-end traceability | Demand/order dengan hubungan downstream sampai delivery dibanding demand/order eligible. | Workflow events. |
| Governance | Audit completeness | Transaksi sensitif yang memiliki audit record lengkap dibanding transaksi sensitif. | `audit_logs`. |
| Data | Import reconciliation | Hasil rekonsiliasi accepted/rejected, duplicate, totals, unit, dan period checks. | `import_batches`. |

**Penting:** Proposal tidak menetapkan target numerik final untuk KPI. Jangan menambahkan target performa yang seolah berasal dari Toyota. Target aplikasi ditentukan setelah baseline simulasi dan UAT.

### 13.3 Reports

- Sales and regional trend report.
- Forecast evaluation report.
- Demand-to-production trace report.
- MRP shortage and procurement status report.
- Supplier assessment and corrective action report.
- Inventory movement and stock coverage report.
- Shipment tracking and fulfillment report.
- Cross-module traceability and audit report.
- Industry benchmark report (OICA), terpisah dari laporan Toyota actual.

Export CSV/XLSX/PDF (bila diimplementasikan) harus membawa generated timestamp, filter, data status, source references, dan disclaimer simulasi.

---

## 14. Non-Functional Requirements

| ID | Area | Requirement |
|---|---|---|
| NFR-01 | Performance | Halaman aplikasi umum memiliki target respons API p95 ≤ 2.5 detik pada beban MVP; query agregasi berat dapat dijalankan sebagai job/cache. |
| NFR-02 | Data volume | Tabel dan chart menggunakan pagination/aggregation; jangan mengirim semua raw rows ke browser. |
| NFR-03 | Reliability | Mutasi lintas tabel memakai transaksi database dan rollback bila salah satu langkah gagal. |
| NFR-04 | Consistency | Semua perubahan balance berasal dari inventory movement dan source transaction yang valid. |
| NFR-05 | Security | Password hash kuat, RBAC backend, rate limiting, secure cookies/token handling, CSRF protection sesuai pola auth, input validation, dan secret via environment variables. |
| NFR-06 | Authorization | Data supplier portal dibatasi ke supplier/PO yang terkait; management/auditor read-only. |
| NFR-07 | Auditability | Semua approve/reject/release, import publish, stock adjustment, user/role update, dan state transitions diaudit. |
| NFR-08 | Data integrity | Tidak boleh ada duplicate fact row untuk key metric/period/region/source version yang sama tanpa duplicate/revision flag. |
| NFR-09 | Provenance | Tidak ada angka actual/reference/synthetic tanpa data status dan source context. |
| NFR-10 | Accessibility | Form, table, navigation, dialogs, dan chart memiliki keyboard/focus/label support. |
| NFR-11 | Responsive | Layout dapat digunakan pada desktop, tablet, dan mobile; dashboard tetap memprioritaskan data clarity. |
| NFR-12 | Maintainability | Domain modules, schemas, services, and API contracts terpisah dan teruji. |
| NFR-13 | Observability | API dan worker memiliki structured logs, request ID, correlation ID, error tracking, dan health checks. |
| NFR-14 | Backup | PostgreSQL backup rutin dan prosedur restore diuji sebelum handover. |
| NFR-15 | Deployment | Dev, test, dan demo environment menggunakan konfigurasi terpisah; secrets tidak disimpan di source code. |

---

## 15. Pengujian dan Kriteria Penerimaan

### 15.1 Test layers

- **Unit test:** formula forecast, WAPE/bias, MRP netting, days of supply, ROP, state transitions, permission checks.
- **Integration test:** database transaction, PR/PO lifecycle, receipt → stock, production issue/completion → stock, allocation → shipment → POD.
- **ETL test:** parsing sheet, period normalization, YoY extraction, unit checks, duplicate handling, region mapping, source lineage.
- **API contract test:** schema, status code, RBAC, pagination, validation error, idempotency.
- **UI test:** homepage, login, role navigation, forms, tables, filters, approvals, error/empty/loading state.
- **End-to-end test:** satu demand order dari awal sampai delivered.
- **UAT:** Sales Planner, Procurement, Production, Warehouse, Logistics, Supplier Portal, Management/Auditor.

### 15.2 Acceptance gates

| Gate | Kriteria lulus | Dependensi |
|---|---|---|
| Gate A — Data Ready | Workbook berhasil diimpor; unit, period, region, source labels, data status, dan lineage lolos validasi. | Modul 1 dan 3 dapat dimulai. |
| Gate B — Demand Approved | Forecast dan dealer order demo dapat direview dan disetujui oleh Regional Sales Planner. | Production plan dapat dibuat. |
| Gate C — MRP Complete | Production plan memiliki BOM demo dan MRP menghasilkan available/shortage/on-order. | PR/PO dan reservation dapat berjalan. |
| Gate D — Inventory Reconciled | Warehouse GRN untuk PO menambah raw material; production issue mengurangi raw material; production completion membuat receipt reference dan Warehouse GRN menambah finished goods. | Fulfillment dapat mengalokasikan produk. |
| Gate E — Delivery Completed | Shipment memiliki item, status, event dispatch/delivered, dan POD demo. | KPI end-to-end dapat dihitung. |

### 15.3 Skenario UAT minimum

| ID | Skenario | Hasil yang diharapkan |
|---|---|---|
| UAT-01 | Pengunjung membuka homepage dan sign-in. | Homepage responsif, CTA bekerja, login menolak kredensial salah dan menerima akun valid. |
| UAT-02 | User dengan role Sales Planner membuka menu procurement admin. | Akses ditolak pada frontend dan backend. |
| UAT-03 | Admin mengimpor workbook 202609. | Staging, validation, sheet mapping, accepted/rejected rows, dan lineage tersimpan. |
| UAT-04 | Admin mengimpor workbook 202606. | Overlap dibandingkan, bukan ditambahkan sebagai actual duplicate. |
| UAT-05 | User membuka sales 2023 dan periode bulanan 2026. | Grain benar; annual dan monthly tidak dicampur; actual data diberi label. |
| UAT-06 | Sales Planner membuat dan menyetujui forecast/demand plan. | Forecast run dan approval tersimpan; demand plan dapat dipakai Modul 3. |
| UAT-07 | Production Planner membuat plan dan menjalankan MRP. | Gross/net requirement, available/on-order/shortage, dan MRP run ID terbentuk. |
| UAT-08 | MRP menghasilkan shortage lalu PR/PO dibuat. | PR merujuk material requirement; PO tidak dapat dikirim sebelum approval. |
| UAT-09 | Supplier demo mengonfirmasi PO. | Supplier Portal hanya melihat PO miliknya; confirmation memperbarui projected inbound. |
| UAT-10 | Warehouse menerima sebagian PO. | Receipt parsial memperbarui ledger dan PO outstanding quantity secara konsisten. |
| UAT-11 | Production order menjalankan issue dan completion. | Raw material berkurang; finished goods bertambah; kedua movement memiliki source reference. |
| UAT-12 | Logistics mengalokasikan dan membuat shipment. | Allocation tidak melebihi available finished goods dan reservasi tersimpan. |
| UAT-13 | Shipment dikirim, ditrack, dan diterima. | Event sequence valid; POD menandai delivered quantity; KPI delivery diperbarui. |
| UAT-14 | Pengguna membuka lineage dari KPI. | Source file/sheet/page, period, unit, data status, dan import batch dapat ditelusuri. |
| UAT-15 | Pengguna mencoba mengedit historical stock movement. | Sistem menolak direct edit; koreksi hanya melalui reversal/adjustment dengan audit. |
| UAT-16 | Shipment event atau receipt request dikirim ulang. | Idempotency mencegah duplicate movement/event. |

### 15.4 Definition of Done

MVP dinyatakan selesai apabila seluruh kondisi berikut terpenuhi:

1. Data publik yang tersedia berhasil diimpor, divalidasi, dan ditelusuri.
2. Lima modul dapat diakses sesuai role.
3. Proses demand-to-delivery dapat diselesaikan dari awal sampai akhir.
4. Transaksi sintetis selalu ditandai dan tidak tercampur tanpa label dengan data aktual.
5. Dashboard menggunakan definisi KPI yang terdokumentasi dan sumber data yang dapat dilacak.
6. Workflow event, approval, dan audit log berfungsi.
7. Test report, UAT evidence, user guide, deployment guide, schema/ERD, dan data dictionary tersedia.
8. Backup dan restore telah diuji.

---

## 16. Roadmap Implementasi MVP — 12 Minggu

Roadmap berikut mempertahankan urutan implementation plan yang diberikan; durasi adalah target rencana, bukan estimasi eksekusi otomatis.

| Minggu | Fase | Aktivitas utama | Deliverable / exit criteria |
|---|---|---|---|
| 1 | Discovery & Data Audit | Konfirmasi flow, role, scope, daftar sumber, period/unit/sheet, data gap, dan provenance. | Requirement baseline, source inventory, initial data dictionary. |
| 2 | Data Preparation & DB Design | ETL workbook 202609/202606, normalisasi fact tables, parameter catalog, schema PostgreSQL, ERD. | Staging dataset, ERD, ETL validation report. |
| 3 | Application Foundation | Repository, auth/RBAC, master data demo, audit log, import console, dashboard shell, design system. | Homepage, login, protected app shell, role permissions, import view. |
| 4–5 | Modul 1: Demand & Sales | Sales dashboard, regional filters, YoY, forecast baseline, dealer order, demand plan approval. | Modul Demand & Sales dapat digunakan dan forecast memiliki metadata. |
| 6 | Modul 2: Supplier & Procurement | Supplier aggregate, supplier demo, assessment, corrective action, PR/PO approval, confirmation. | Procurement workflow ready. |
| 7 | Modul 3: Production & MRP | Production actual, plan, BOM, MRP, material availability/shortage, production order. | Production Plan dan MRP hanya menggunakan demand plan yang sudah `Released to Production`. |
| 8 | Modul 4: Inventory & Warehouse | Opening balances demo, ledger, receipt/issue, transfer, policy, DoS, alerts. | Ledger memperbarui balance dan menjadi input MRP/procurement. |
| 9 | Modul 5: Logistics & Fulfillment | Export dashboard, allocation, shipment, mode/route scenario, tracking events, POD. | Shipment workflow sampai delivery completed. |
| 10 | Cross-module Integration | Sambungkan demand → production → MRP → PO → receipt → completion → inventory → shipment → dealer receipt; consolidated KPI. | End-to-end process dan unified dashboard. |
| 11 | Testing & UAT | Unit, integration, ETL reconciliation, RBAC, audit, workflow, UAT, defect fixing. | Test report, issue log, UAT sign-off. |
| 12 | Deployment & Handover | Deploy MVP, seed data, backup/restore, user guide, technical docs, demo scenario, handover. | Running MVP, deployment guide, data dictionary, final demo. |

---

## 17. Risiko dan Mitigasi

| Risiko | Dampak | Mitigasi produk/teknis |
|---|---|---|
| Data aktual agregat, bukan transaksi | Forecast dapat dibuat per periode/wilayah, tetapi dealer/variant-level tidak dapat divalidasi dari workbook. | Pisahkan actual fact dan transaksi demo; tampilkan source label di UI dan export. |
| Region classification berubah Januari 2022 | Trend regional lintas tahun dapat bias. | Simpan region mapping version; tampilkan note dan warning pada comparison. |
| Metric definition berbeda | Sales, production, dan exports berpotensi salah dijumlahkan. | Fact table terpisah, metric dictionary, definisi period, dan validasi ETL. |
| Supplier statistics agregat | Tidak dapat mengukur supplier individual. | Aggregate tetap `REAL_PUBLIC`; supplier profile/PO demo `SYNTHETIC`. |
| Paper 2016 historis | Lead time, stock-days, swap rate, dan factory data dapat dianggap kondisi saat ini. | Parameter catalog dengan validity period, market, source page, dan limitation; dapat diubah untuk scenario. |
| Data transaksi sintetis dikira actual Toyota | Risiko misrepresentasi dan kesimpulan keliru. | Persistent synthetic flag, banner aplikasi, label di halaman/detail/export, dan audit. |
| Import workbook revisi | Historical data dapat berubah dan duplicate rows dapat terbentuk. | Simpan file snapshot, checksum, batch history, duplicate key, dan comparison report. |
| Stock race condition | Double allocation/receipt dapat menghasilkan saldo negatif atau berlebih. | Database transaction, locking/concurrency check, idempotency key. |
| Scope creep forecasting/route optimization | MVP tertunda dan sulit diuji. | Batasi MVP pada baseline forecast dan rule-based route scenarios. |
| Animasi mengganggu interaksi data | Dashboard melambat atau aksesibilitas menurun. | Motion hanya untuk micro-interaction; GSAP/Lenis fokus di public pages; reduced motion. |
| Data sample tidak realistis | Hasil demo tidak representatif. | Seed rule terdokumentasi; demo data jelas dilabeli; skenario dapat diulang. |

---

## 18. Deliverables Teknis dan Dokumentasi

- Source code frontend Next.js/TypeScript.
- Source code backend FastAPI/Python.
- PostgreSQL schema, migration, ERD, dan data dictionary.
- ETL scripts untuk workbook Toyota Juni dan September 2026, supplier/logistics/reference extraction, dan OICA benchmark.
- Import validation/reconciliation report serta raw file metadata.
- Synthetic data seeding scripts untuk dealer, supplier, part, BOM, capacity, inventory, PO, shipment, dan tracking.
- Lima modul website dengan RBAC, dashboard, workflow, approval, event log, dan provenance.
- API documentation (OpenAPI/Swagger).
- Automated test suite, test report, UAT checklist, issue log.
- Docker Compose, environment template, backup/restore procedure, deployment guide.
- User guide per role, demo scenario, dan handover documentation.

---

## 19. Keputusan Desain yang Harus Dipertahankan

1. **Satu produk, lima modul, satu workflow.** Semua modul menggunakan master data, database, workflow events, audit log, dan provenance yang sama.
2. **Data aktual bukan transaksi.** Workbook Toyota menyediakan angka historis agregat, bukan dealer orders, PO, BOM, stok harian, atau shipment detail.
3. **Semua detail transaksi yang tidak tersedia adalah simulasi.** Data dealer, supplier demo, PO, BOM, inventory, production order, carrier, tracking, dan POD diberi label `SYNTHETIC`.
4. **Historical reference bukan SLA terkini.** Lead time/stock-day/swap rate dan parameter case paper disimpan dengan konteks pasar/tahun/halaman.
5. **OICA tetap terpisah.** Benchmark industri tidak pernah dicampur ke actual Toyota.
6. **KPI tidak diberi target palsu.** Formula dan sumber harus tampil; target numerik ditentukan setelah baseline prototipe.
7. **Transaksi harus berpengaruh ke modul lain.** PO receipt mengubah inventory; production issue/completion mengubah stock; dispatch/POD mengubah fulfillment/inventory; event mengalir ke dashboard dan audit.
8. **Animasi bukan pengganti interaksi.** GSAP, Motion, dan Lenis digunakan dengan scope jelas, performa, dan reduced-motion support.

---

## 20. Pertanyaan / Keputusan Implementasi yang Masih Perlu Dikunci

Bagian ini bukan penghambat desain PRD; ini adalah konfigurasi yang harus diputuskan sebelum implementasi final atau saat sprint terkait dimulai.

| Topik | Rekomendasi default untuk MVP | Catatan |
|---|---|---|
| Seed demo accounts | Buat akun demo per role melalui seed script; ganti password saat deploy non-local. | Kredensial tidak di-hardcode di source frontend. |
| Region/factory map | Gunakan region/country dari workbook dan factory reference dari paper sebagai referensi; factory capacity tetap demo. | Pisahkan actual location from scenario entities. |
| Forecast default | Seasonal naive untuk monthly series yang memenuhi syarat; moving average sebagai pembanding. | Tampilkan data sufficiency dan backtest. |
| Stock policy | Parameter per market/part/warehouse configurable. | Jangan menetapkan 40–60 days sebagai default global. |
| Supplier assessment scoring | Rubric dan bobot dapat dikonfigurasi. | Sumber menyebut topik penilaian, bukan seluruh bobot scoring internal. |
| Supplier/PO commercial data | Tidak menampilkan actual price/contract; harga demo opsional dan dikecualikan dari financial reporting. | Keuangan tidak masuk scope MVP. |
| Transport emissions | Hanya hitung bila distance/load/mode/factor tersedia. | Jika tidak lengkap, tampilkan N/A. |
| Tracking | Event-based manual/simulated. | Tidak ada live GPS di MVP. |
| Public sign-up | Disabled; account by admin/invitation only. | Menjaga kontrol role dan akses demo. |

---

## 21. Referensi Sumber

### Sumber utama yang dilampirkan

1. Tomino, T., Shintaku, J., & Kobayashi, M. (2016). **Global Supply Chain Management in Toyota**. *Akamon Management Review*, 15(4), 209–230. DOI: [10.14955/amr.150401](https://doi.org/10.14955/amr.150401). Rujukan proses yang relevan: monthly production plan (sekitar pp. 224–225), market adaptation dan sourcing constraints (pp. 225–227), TOSS/China dealer ordering (pp. 223–224), U.S. dealer stock dan stock swap (pp. 227–228).
2. Toyota Motor Corporation. **Toyota Integrated Report 2024**. Rujukan: Toyota Production System (p. 21), E-TOSS (p. 79), Value Chain Collaboration (pp. 121–122).
3. Toyota Motor Corporation. **Sustainability Data Book 2025**. Rujukan: supplier initiatives and self-assessment (pp. 16–17), logistics initiatives (pp. 26–27), social data supply chain (p. 127).
4. Toyota Motor Corporation. **Production, Sales and Export Figures — September 2026**. File: `production_sales_figures_202609_id.xlsx`.
5. Toyota Motor Corporation. **Production, Sales and Export Figures — June 2026**. File: `production_sales_figures_202606_3_id.xlsx`.
6. OICA Correspondents Survey. **World Motor Vehicle Production by Country/Region and Type — Q1 comparison**. File: `Total-2026_id.xlsx`. Dipakai hanya sebagai industry context.

### Dokumen proyek

7. `CaseStudy(1).md` — studi kasus, rumusan masalah, tujuan, flow, dan batasan data.
8. `Proposal_SCM_Nexus_Toyota(1).docx` — proposal modul, data, user role, KPI, architecture, dan entity design.
9. `Implementation_Plan_SCM_Nexus_Toyota(1).docx` — data preparation, ETL, synthetic datasets, roadmap 12 minggu, gates, acceptance criteria, dan Definition of Done.

---

**Akhir dokumen — PRD SCM Nexus v1.0**
