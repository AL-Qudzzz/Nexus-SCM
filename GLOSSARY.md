# Glossary

Bahasa domain terpadu untuk **SCM Nexus**. Istilah di bawah mendefinisikan konsep bisnis yang disepakati di seluruh modul; gunakan nama ini secara konsisten pada antarmuka, diskusi tim, dan dokumentasi.

## Provenance & Tata Kelola Data

**Certified Public Fact (`REAL_PUBLIC`)**
Angka penjualan, produksi, ekspor, atau agregat pemasok yang diimpor dari publikasi terbuka resmi (seperti workbook Toyota `TS202609` atau `SDB25`) melalui alur validasi dan publikasi.
_Avoid:_ data dummy, data lokal, input manual.

**Industry Benchmark (`INDUSTRY_CONTEXT`)**
Statistik produksi otomotif global dari pihak ketiga (OICA) yang disimpan terpisah sebagai konteks pembanding dan tidak pernah digabung ke total operasional perusahaan.
_Avoid:_ angka perusahaan, KPI Toyota.

**Operational Entry (`SYNTHETIC` / `USER-INPUT`)**
Rekaman transaksi simulasi atau entri CRUD manual yang dibuat langsung di aplikasi untuk menguji alur kerja tanpa mencemari fakta publik bersertifikat.
_Avoid:_ data resmi, disclosure publik.

**Case Reference (`CASE_REFERENCE`)**
Parameter acuan studi kasus historis (misalnya jarak rute atau faktor emisi dari literatur) yang dijadikan baseline perhitungan.

**Data Lineage**
Jejak asal-usul suatu nilai hingga dokumen sumber, nomor lembar/baris, batch impor, dan versi pemetaan wilayahnya.

**Snapshot Reconciliation**
Keputusan eksplisit untuk memilih versi angka primer atau versi baru ketika dua publikasi terbuka melaporkan periode dan metrik yang sama dengan nilai berbeda.

## Demand & Sales Planning (M1)

**Forecast Run**
Eksekusi proyeksi bulanan berbasis seri historis menggunakan metode *Seasonal Naive*, *Moving Average*, atau *Single Exponential Smoothing* ($\alpha$) yang dilengkapi evaluasi akurasi WAPE dan Bias.
_Avoid:_ target penjualan, pesanan pasti.

**WAPE (Weighted Absolute Percentage Error)**
Rasio total kesalahan absolut terhadap total aktual pada periode *backtest*; makin kecil nilainya, makin akurat model proyeksi.

**Forecast Bias**
Kecenderungan arah kesalahan proyeksi relatif terhadap aktual; nilai positif berarti *over-forecast* dan nilai negatif berarti *under-forecast*.

**Dealer Order**
Permintaan unit kendaraan dari dealer pada periode tertentu yang dapat ditinjau dan disetujui sebelum dikonsolidasikan ke rencana permintaan.

**Demand Plan**
Konsolidasi proyeksi permintaan dan pesanan dealer yang melalui gerbang dua tahap: persetujuan (`APPROVED`) terpisah dari rilis ke produksi (`RELEASED_TO_PRODUCTION`).
_Avoid:_ menyamakan status disetujui dengan siap produksi.

**TOSS (Toyota Ordering & Supply System) Recommendation**
Saran alokasi atau pemesanan ulang berbasis perbandingan pesanan dealer terhadap stok kendaraan jadi dan riwayat permintaan.

## Supplier Collaboration & Procurement (M2)

**Supplier Assessment**
Evaluasi kinerja pemasok berkala menggunakan rubrik terstruktur (kualitas, pengiriman, keberlanjutan) yang menghasilkan skor total dan temuan audit.

**Corrective Action Request (CAR)**
Tindak lanjut perbaikan formal yang diterbitkan dari temuan penilaian pemasok, ditanggapi pemasok melalui portal, dan ditutup setelah verifikasi bukti.

**Purchase Request (PR)**
Permintaan pengadaan komponen internal—baik dibuat manual maupun diturunkan otomatis dari kekurangan material MRP—sebelum dikonversi menjadi pesanan pembelian.

**Purchase Order (PO)**
Pesanan pembelian komponen ke pemasok terkualifikasi lengkap dengan valuasi nilai berbasis harga katalog, konfirmasi pemasok, dan pelacakan penerimaan.

**Supplier Catalog Eligibility**
Status kualifikasi yang menentukan apakah pemasok tertentu diperbolehkan memasok komponen tertentu beserta *lead time* dan harga satuannya.

## Production & Material Planning (M3)

**Bill of Materials (BOM)**
Daftar komponen beserta jumlah per unit dan faktor *scrap* untuk merakit satu model kendaraan; hanya satu revisi yang berstatus aktif per model.

**Production Plan**
Rencana jadwal perakitan pada pabrik dan skenario kapasitas tertentu yang hanya dapat dibuat dari Demand Plan berstatus `RELEASED_TO_PRODUCTION`.

**Material Requirements Planning (MRP)**
Perhitungan *netting* kebutuhan komponen terhadap stok tersedia, *safety stock*, dan pasokan masuk terkonfirmasi untuk mengklasifikasikan status `AVAILABLE`, `ON_ORDER`, atau `SHORTAGE`.

**Recommended Order Release Date**
Tanggal rilis pesanan pembelian yang dihitung mundur dari *need-by date* dikurangi *lead time* pemasok terkualifikasi (*lead-time backward scheduling*).

**Economic Order Quantity (EOQ)**
Ukuran lot pemesanan optimal menurut rumus Wilson $\lceil\sqrt{2DS/H}\rceil$ sebagai panduan kuantitas pembelian saat terjadi kekurangan material.

**Production Order**
Perintah kerja perakitan di lantai pabrik yang mengikuti siklus hidup terkendali, mengeluarkan komponen dari gudang tepat sekali, dan menghasilkan referensi penerimaan kendaraan jadi.

**Finished Goods Receipt Reference**
Antrean serah terima unit kendaraan yang telah selesai dirakit di pabrik sebelum dibukukan masuk ke gudang oleh staf inventori.

## Inventory & Warehouse Control (M4)

**Available Stock**
Jumlah stok yang benar-benar bebas dipakai atau dialokasikan: $\text{On Hand} - \text{Reserved} - \text{Quarantined} - \text{Blocked}$.
_Avoid:_ menyamakan stok fisik (*on hand*) dengan stok bebas pakai.

**Inventory Ledger**
Buku besar pergerakan stok bersifat *append-only* (tidak pernah dihapus atau diubah mundur); koreksi hanya dilakukan melalui jurnal balik (*reversal*) atau penyesuaian resmi.

**Goods Receipt Note (GRN)**
Dokumen pembukuan penerimaan fisik—baik komponen dari PO pemasok maupun kendaraan jadi dari produksi—yang menjadi satu-satunya cara resmi menambah stok gudang.

**Goods Issue (GI)**
Dokumen pengeluaran stok dari gudang ke lini produksi atau pengiriman logistik.

**Reorder Point (ROP)**
Ambang batas stok minimum ($\text{Permintaan Harian} \times \text{Lead Time} + \text{Safety Stock}$) yang memicu peringatan pengisian ulang.

**Days of Supply (DOS)**
Estimasi berapa hari stok tersedia dapat memenuhi permintaan harian rata-rata; bernilai tidak tersedia apabila permintaan harian nol atau kosong.

**Dealer Stock Swap**
Pertukaran unit kendaraan jadi antar-gudang dealer untuk menyeimbangkan kekurangan dan kelebihan stok tanpa menunggu produksi baru.

## Logistics & Fulfillment (M5)

**Allocation Plan**
Rencana pembagian stok kendaraan jadi dari gudang ke pesanan dealer yang harus melalui persetujuan sebelum mengunci reservasi stok.

**Route Scenario**
Model rute distribusi (darat, laut, atau kereta) yang memuat jarak, estimasi transit, dan faktor emisi opsional untuk perhitungan jejak karbon.

**Shipment**
Dokumen pengiriman kendaraan jadi yang terikat pada alokasi tereservasi, diberangkatkan dari gudang, dan dilacak melalui urutan *milestone* yang tervalidasi.

**Proof of Delivery (POD)**
Konfirmasi penerimaan fisik di dealer (penuh atau sebagian, termasuk unit ditolak) beserta bukti lampiran yang menutup saldo pengiriman.

## Keamanan & Tata Kelola Alur Kerja

**Record Scope**
Pembatasan akses data berdasarkan wilayah operasi (`regionScope`) atau identitas pemasok (`supplierId`) yang ditegakkan di lapisan server.

**Segregation of Duties (SoD)**
Aturan bahwa pembuat dokumen tidak dapat menyetujui dokumennya sendiri guna mencegah persetujuan sepihak.
