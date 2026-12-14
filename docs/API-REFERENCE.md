# REST API Reference — SCM Nexus (`/api/v1`)

Seluruh endpoint backend diekspos di bawah prefix **`/api/v1`** oleh `server/routes/api.ts` (total **161 registrasi route** pada 21 kelompok domain).

---

## 1. Kontrak Umum & Keamanan

### Autentikasi & Sesi
- **Cookie Sesi**: `scm_nexus_session` (`HttpOnly`, `SameSite=Lax`, `Secure` di production) atau header `Authorization: Bearer <token>`.
- **Proteksi CSRF**: Untuk permintaan mutasi (`POST`, `PUT`, `PATCH`, `DELETE`) berbasis cookie, kirim header `X-CSRF-Token` sesuai token sesi yang dikembalikan oleh `/auth/login` atau `/auth/session` (permintaan dengan header `Authorization: Bearer` dikecualikan dari CSRF cookie).
- **Rate Limiting**: Endpoint `/auth/login` membatasi percobaan gagal per email/IP (`login_rate_limits`).

### Otorisasi & Record Scope
- **RBAC**: Setiap endpoint memverifikasi izin granular (mis. `demand.read`, `demand.write`, `demand.approve`, `procurement.write`, `inventory.write`, `logistics.write`, `data.import`, `admin.manage`).
- **Record Scope**: Pengguna ber-scope wilayah (seperti `warehouse@scmnexus.demo` pada `JAPAN`) ditolak dengan `403 REGION_SCOPE_VIOLATION` bila mengakses gudang/pabrik wilayah lain. Pengguna `SUPPLIER_USER` ditolak dengan `403 SUPPLIER_SCOPE_VIOLATION` bila mengakses PO/CAR milik pemasok lain.
- **Segregation of Duties (SoD)**: Pembuat dokumen non-admin ditolak dengan `403 SELF_APPROVAL_FORBIDDEN` bila mencoba menyetujui dokumennya sendiri.

### Idempotency
Endpoint mutasi stok dan transaksi kritikal mendukung header **`Idempotency-Key`**. Pengiriman ulang dengan key dan payload identik mengembalikan respons sebelumnya; pengiriman ulang dengan key sama tetapi payload berbeda mengembalikan **`409 IDEMPOTENCY_CONFLICT`**.

### Format Respons & Kode Error

```json
// Sukses
{ "ok": true, "data": { ... }, "meta": { "requestId": "req_..." } }

// Error
{ "ok": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [...] }, "meta": { "requestId": "req_..." } }
```

| HTTP | Kode Umum | Arti |
|---|---|---|
| `400` | `VALIDATION_ERROR`, `FORECAST_VALIDATION_ERROR`, `NO_SERIES_DATA` | Input gagal validasi Zod atau aturan domain. |
| `401` | `UNAUTHORIZED` | Sesi tidak ada atau kedaluwarsa. |
| `403` | `FORBIDDEN`, `CSRF_INVALID`, `REGION_SCOPE_VIOLATION`, `SUPPLIER_SCOPE_VIOLATION`, `SELF_APPROVAL_FORBIDDEN` | Pelanggaran RBAC, CSRF, scope, atau SoD. |
| `404` | `NOT_FOUND` | Entitas tidak ditemukan. |
| `409` | `INVALID_STATE`, `DUPLICATE_CODE`, `INELIGIBLE_SUPPLIER_PART`, `INSUFFICIENT_STOCK`, `IDEMPOTENCY_CONFLICT`, `IMMUTABLE_OFFICIAL_FACT` | Pelanggaran state machine, stok, keunikan, atau proteksi data resmi. |
| `429` | `RATE_LIMITED` | Terlalu banyak percobaan login gagal. |

---

## 2. Daftar Lengkap Endpoint (`/api/v1`)

### Health & Public (2)
| Method | Path | Akses | Deskripsi |
|---|---|---|---|
| `GET` | `/health` | Publik | Status server, engine database aktif, dan latensi koneksi. |
| `GET` | `/public/home-summary` | Publik | Ringkasan publik (penjualan global, ekspor, dan agregat pemasok `SDB25` terbaru). |

### Authentication, Sessions & Profile (13)
| Method | Path | Akses | Deskripsi |
|---|---|---|---|
| `POST` | `/auth/register` | Publik | Registrasi pengguna baru (jika diizinkan kebijakan sistem). |
| `POST` | `/auth/login` | Publik | Login email/password, mengeluarkan cookie sesi & token CSRF. |
| `POST` | `/auth/logout` | Auth | Mencabut sesi aktif saat ini. |
| `GET` | `/auth/session` | Auth | Cek status sesi, peran, izin, scope, dan token CSRF aktif. |
| `GET` | `/auth/me` | Auth | Profil pengguna yang sedang masuk. |
| `PATCH` | `/auth/me` | Auth | Memperbarui `displayName` pengguna saat ini. |
| `PATCH` | `/auth/profile` | Auth | Alias pembaruan profil pengguna. |
| `GET` | `/auth/sessions` | Auth | Daftar seluruh sesi aktif milik pengguna. |
| `DELETE` | `/auth/sessions/:sessionId` | Auth | Mencabut sesi spesifik milik pengguna. |
| `POST` | `/auth/change-password` | Auth | Mengubah password dengan validasi password lama. |
| `POST` | `/auth/forgot-password` | Publik | Meminta token reset password satu kali pakai. |
| `POST` | `/auth/reset-password` | Publik | Menyelesaikan reset password memakai token valid. |
| `POST` | `/auth/demo-autofill` | Dev/Demo | Daftar akun demo untuk quick-login (dinonaktifkan di production). |

### Overview, Master Data, Search, Workflow, Notifications, Jobs & Attachments (13)
| Method | Path | Akses | Deskripsi |
|---|---|---|---|
| `GET` | `/overview` | Auth | KPI ringkasan eksekutif & antrean perhatian sesuai peran/scope. |
| `GET` | `/master-data` | Auth | Data referensi (wilayah, model, komponen, gudang, dealer, pemasok, pabrik, ekspedisi). |
| `GET` | `/search` | Auth | Pencarian terotorisasi lintas dokumen (PO, PR, Plan, Shipment, dsb.). |
| `GET` | `/workflow/traceability` | Auth | Ringkasan keterlacakan alur kerja. |
| `GET` | `/workflows/trace/:entityType/:entityId` | Auth | Jejak hulu-hilir dokumen, event workflow, dan audit terkait. |
| `GET` | `/notifications` | Auth | Daftar notifikasi milik pengguna. |
| `PATCH` | `/notifications/:id/read` | Auth | Menandai satu notifikasi sudah dibaca. |
| `POST` | `/notifications/read-all` | Auth | Menandai seluruh notifikasi sudah dibaca. |
| `GET` | `/jobs` | Auth | Riwayat background jobs (`IMPORT`, `FORECAST`, `MRP`). |
| `GET` | `/jobs/:jobId` | Auth | Detail & progres satu background job. |
| `GET` | `/attachments` | Auth | Daftar lampiran untuk suatu entitas (`entityType`, `entityId`). |
| `POST` | `/attachments` | Auth | Unggah lampiran (validasi magic-bytes PDF/gambar, maks 10 MB, SHA-256). |
| `GET` | `/attachments/:id/download` | Auth | Unduh file lampiran dengan cek RBAC & scope. |

### M1 — Demand & Sales Planning (20)
| Method | Path | Izin | Deskripsi |
|---|---|---|---|
| `GET` | `/demand/sales` | `demand.read` | Seri penjualan/produksi/ekspor (filter `measureGroup`, `regionCode`, `periodGrain`, `sourceMode`). |
| `POST` | `/demand/sales-facts` *(alias `/data/supply-facts`)* | `demand.write` | **Dynamic CRUD**: tambah fakta pasok operasional (`USER-INPUT`, `SYNTHETIC`). |
| `PATCH` | `/demand/sales-facts/:id` *(alias `/data/supply-facts/:id`)* | `demand.write` | Ubah fakta pasok operasional (menolak baris `REAL_PUBLIC`). |
| `DELETE` | `/demand/sales-facts/:id` *(alias `/data/supply-facts/:id`)* | `demand.write` | Hapus fakta pasok operasional (menolak baris `REAL_PUBLIC`). |
| `GET` | `/demand/regional-analysis` | `demand.read` | Perbandingan performa lintas wilayah beserta versi pemetaan wilayah. |
| `GET` | `/demand/forecasts` | `demand.read` | Daftar riwayat eksekusi forecast beserta `wape`, `bias`, dan `alpha`. |
| `GET` | `/demand/forecasts/:id` | `demand.read` | Detail forecast run beserta nilai horizon bulanannya. |
| `POST` | `/demand/forecasts/run` | `demand.write` | Jalankan forecast (`SEASONAL_NAIVE`, `MOVING_AVERAGE`, atau `EXPONENTIAL_SMOOTHING` + `alpha` 0.05–0.95). |
| `POST` | `/demand/forecasts/:id/review` | `demand.approve` | Tinjau/setujui/tolak forecast run (SoD ditegakkan). |
| `GET` | `/demand/dealer-orders` | `demand.read` | Daftar pesanan dealer beserta baris model. |
| `GET` | `/demand/dealer-orders/recommendations` | `demand.read` | Rekomendasi TOSS berbasis stok FG & pesanan dealer. |
| `GET` | `/demand/dealer-orders/:id` | `demand.read` | Detail satu pesanan dealer. |
| `POST` | `/demand/dealer-orders` | `demand.write` | Buat pesanan dealer multi-baris. |
| `PATCH` | `/demand/dealer-orders/:id` | `demand.write` | Ubah draf pesanan dealer. |
| `POST` | `/demand/dealer-orders/:id/transition` | `demand.write` / `demand.approve` | Transisi status (`SUBMITTED`, `APPROVED`, `REJECTED`, `CANCELLED`). |
| `GET` | `/demand/plans` | `demand.read` | Daftar Demand Plan beserta versi & barisnya. |
| `GET` | `/demand/plans/:id` | `demand.read` | Detail satu Demand Plan. |
| `POST` | `/demand/plans` | `demand.write` | Buat Demand Plan baru. |
| `PATCH` | `/demand/plans/:id` | `demand.write` | Ubah draf Demand Plan. |
| `POST` | `/demand/plans/:id/transition` | `demand.write` / `demand.approve` | Transisi termasuk `APPROVE`, **`RELEASE_TO_PRODUCTION`** (gerbang 2 tahap), dan `REVISE` (kloning versi). |

### M2 — Procurement & Supplier Collaboration (23)
| Method | Path | Izin | Deskripsi |
|---|---|---|---|
| `GET` | `/procurement/kpis` | `procurement.read` | KPI pemasok: cakupan penilaian, penutupan CAR, konfirmasi PO, OTD, dan **`totalActivePoValue`**. |
| `GET` | `/procurement/suppliers` | `procurement.read` | Daftar pemasok + agregat publik `SDB25`. |
| `POST` | `/procurement/suppliers` | `procurement.write` | Tambah pemasok baru. |
| `GET` | `/procurement/suppliers/:id` | `procurement.read` | Profil pemasok & katalog komponen terkualifikasi. |
| `PATCH` | `/procurement/suppliers/:id` | `procurement.write` | Perbarui profil & status pemasok. |
| `PUT` | `/procurement/suppliers/:id/parts` | `procurement.write` | Atur katalog komponen, `leadTimeDays`, `unitPrice`, & `isEligible`. |
| `GET` | `/procurement/assessments` | `procurement.read` | Daftar penilaian pemasok. |
| `POST` | `/procurement/assessments` | `procurement.write` | Buat penilaian rubrik pemasok. |
| `PATCH` | `/procurement/assessments/:id` | `procurement.write` | Ubah draf penilaian pemasok. |
| `POST` | `/procurement/assessments/:id/review` | `procurement.approve` | Tinjau/selesaikan penilaian pemasok. |
| `GET` | `/procurement/corrective-actions` | `procurement.read` | Daftar Corrective Action Requests (CAR). |
| `POST` | `/procurement/corrective-actions` | `procurement.write` | Terbitkan CAR dari penilaian pemasok. |
| `POST` | `/procurement/corrective-actions/:id/transition` | `procurement.write` | Pindahkan CAR `SUBMITTED` → `UNDER_REVIEW`. |
| `POST` | `/procurement/corrective-actions/:id/verify` | `procurement.approve` | Verifikasi penutupan (`CLOSED`) atau penolakan (`REJECTED`) CAR. |
| `GET` | `/procurement/purchase-requests` | `procurement.read` | Daftar Purchase Request (manual & dari MRP shortage). |
| `POST` | `/procurement/purchase-requests` | `procurement.write` | Buat PR multi-baris. |
| `PATCH` | `/procurement/purchase-requests/:id` | `procurement.write` | Ubah draf PR. |
| `POST` | `/procurement/purchase-requests/:id/transition` | `procurement.write` / `procurement.approve` | Transisi status PR (`SUBMIT`, `APPROVE`, `REJECT`, `CANCEL`). |
| `GET` | `/procurement/purchase-orders` | `procurement.read` | Daftar PO dilengkapi `unit_price`, `estimated_line_value`, dan **`estimated_total_value`**. |
| `GET` | `/procurement/purchase-orders/:id` | `procurement.read` | Detail PO, valuasi, konfirmasi pemasok, dan GRN terkait. |
| `POST` | `/procurement/purchase-orders` | `procurement.write` | Buat PO (menolak komponen tidak terkualifikasi dengan `409 INELIGIBLE_SUPPLIER_PART`). |
| `PATCH` | `/procurement/purchase-orders/:id` | `procurement.write` | Ubah draf PO. |
| `POST` | `/procurement/purchase-orders/:id/transition` | `procurement.write` / `procurement.approve` | Transisi status PO (`SUBMIT`, `APPROVE`, `REJECT`, `SEND`, `CANCEL`). |

### Supplier Portal — Tenant-Scoped (6)
| Method | Path | Izin | Deskripsi |
|---|---|---|---|
| `GET` | `/supplier-portal/dashboard` | `supplier_portal.read` | Ringkasan PO & CAR khusus `actor.supplierId`. |
| `GET` | `/supplier-portal/purchase-orders` | `supplier_portal.read` | Daftar PO milik pemasok yang login. |
| `GET` | `/supplier-portal/purchase-orders/:id` | `supplier_portal.read` | Detail PO milik sendiri (`403` jika milik pemasok lain). |
| `POST` | `/supplier-portal/purchase-orders/:id/confirmations` | `supplier_portal.write` | Konfirmasi kuantitas & jadwal kirim per baris PO. |
| `GET` | `/supplier-portal/corrective-actions` | `supplier_portal.read` | Daftar CAR milik pemasok yang login. |
| `POST` | `/supplier-portal/corrective-actions/:id/submit` | `supplier_portal.write` | Kirim tanggapan & referensi bukti perbaikan CAR. |

### M3 — Production & Material Planning (18)
| Method | Path | Izin | Deskripsi |
|---|---|---|---|
| `GET` | `/production/workspace` | `production.read` | Agregat pabrik, kapasitas, BOM, Production Plan, MRP, Order, & FG Receipt Refs (ter-scope wilayah). |
| `GET` | `/production/attainment` | `production.read` | KPI pencapaian rencana vs realisasi produksi. |
| `POST` | `/production/factories` | `production.write` | Tambah pabrik baru. |
| `PATCH` | `/production/factories/:id` | `production.write` | Perbarui data pabrik. |
| `POST` | `/production/capacity-scenarios` | `production.write` | Buat skenario kapasitas pabrik. |
| `PATCH` | `/production/capacity-scenarios/:id` | `production.write` | Ubah skenario kapasitas. |
| `POST` | `/production/boms` | `production.write` | Buat revisi draf BOM baru. |
| `PUT` | `/production/boms/:id/items` | `production.write` | Atur daftar komponen & faktor *scrap* pada draf BOM. |
| `POST` | `/production/boms/:id/activate` | `production.approve` | Aktifkan revisi BOM (otomatis menonaktifkan revisi aktif lama). |
| `GET` | `/production/plans/:id` | `production.read` | Detail Production Plan. |
| `POST` | `/production/plans` | `production.write` | Buat Production Plan (wajib Demand Plan berstatus `RELEASED_TO_PRODUCTION`). |
| `PATCH` | `/production/plans/:id` | `production.write` | Ubah draf Production Plan. |
| `POST` | `/production/plans/:id/transition` | `production.write` / `production.approve` | Transisi status Production Plan (`SUBMIT`, `APPROVE`, `FREEZE`, `CANCEL`). |
| `POST` | `/production/mrp-runs` | `production.write` | Jalankan snapshot MRP immutable terhadap Production Plan. |
| `GET` | `/production/mrp-runs/:id` | `production.read` | Detail hasil netting MRP + **`lead_time_days`, `recommended_order_release_date`, dan `eoq_suggested_qty`**. |
| `POST` | `/production/orders` | `production.write` | Buat Production Order terikat pada Plan, BOM aktif, dan MRP Run. |
| `GET` | `/production/orders/:id` | `production.read` | Detail Production Order & riwayat progres. |
| `POST` | `/production/orders/:id/action` | `production.write` | Aksi siklus hidup (`RELEASE`, `START`, `PROGRESS`, `HOLD`, `RESUME`, `ISSUE_MATERIALS`, `COMPLETE`). |

### M4 — Inventory & Warehouse Control (22)
| Method | Path | Izin | Deskripsi |
|---|---|---|---|
| `GET` | `/inventory/warehouses` | `inventory.read` | Daftar gudang (difilter `regionScope`). |
| `GET` | `/inventory/balances` | `inventory.read` | Saldo stok (`on_hand`, `reserved`, `quarantined`, `blocked`, `available`, `dos`). |
| `GET` | `/inventory/ledger` | `inventory.read` | Buku besar pergerakan stok *append-only*. |
| `POST` | `/inventory/movements/:id/reverse` | `inventory.approve` | Membuat jurnal balik (`REVERSAL`) atas pergerakan stok. |
| `GET` | `/inventory/goods-receipts` | `inventory.read` | Riwayat GRN komponen & kendaraan jadi. |
| `POST` | `/inventory/goods-receipts` | `inventory.write` | Membukukan GRN fisik (dari `SUPPLIER_PO` atau `PRODUCTION_FG`, mendukung `Idempotency-Key`). |
| `GET` | `/inventory/goods-issues` | `inventory.read` | Riwayat Goods Issue. |
| `POST` | `/inventory/goods-issues` | `inventory.write` | Membukukan pengeluaran stok (produksi / dispatch / manual). |
| `GET` | `/inventory/transfers` | `inventory.read` | Daftar transfer stok antar-gudang. |
| `POST` | `/inventory/transfers` | `inventory.write` | Buat permintaan transfer stok. |
| `POST` | `/inventory/transfers/:id/transition` | `inventory.write` / `inventory.approve` | Ajukan, setujui, tolak, atau batalkan transfer. |
| `POST` | `/inventory/transfers/:id/dispatch` | `inventory.write` | Berangkatkan transfer keluar dari gudang asal. |
| `POST` | `/inventory/transfers/:id/receive` | `inventory.write` | Terima transfer di gudang tujuan (mencatat `TRANSFER_SHRINKAGE` bila ada selisih). |
| `GET` | `/inventory/policies-alerts` | `inventory.read` | Kebijakan safety stock / ROP & daftar peringatan stok aktif. |
| `POST` | `/inventory/policies` | `inventory.write` | Simpan/perbarui kebijakan safety stock & ROP. |
| `POST` | `/inventory/alerts/recalculate` | `inventory.write` | Evaluasi ulang status peringatan stok terhadap saldo terkini. |
| `POST` | `/inventory/adjustments` | `inventory.write` | Ajukan penyesuaian stok (terkendali approval). |
| `POST` | `/inventory/alerts/:id/acknowledge` | `inventory.write` | Akui peringatan stok. |
| `GET` | `/inventory/dealer-swaps/recommendations` | `inventory.read` | Rekomendasi pertukaran stok antar-dealer. |
| `GET` | `/inventory/dealer-swaps` | `inventory.read` | Daftar pertukaran stok dealer. |
| `POST` | `/inventory/dealer-swaps` | `inventory.write` | Ajukan pertukaran stok antar-dealer. |
| `POST` | `/inventory/dealer-swaps/:id/transition` | `inventory.write` / `inventory.approve` | Transisi status pertukaran stok dealer. |

### M5 — Logistics & Fulfillment (14)
| Method | Path | Izin | Deskripsi |
|---|---|---|---|
| `GET` | `/logistics/route-scenarios` | `logistics.read` | Daftar skenario rute (jarak, moda, faktor emisi). |
| `POST` | `/logistics/route-scenarios` | `logistics.write` | Tambah skenario rute baru. |
| `PATCH` | `/logistics/route-scenarios/:id` | `logistics.write` | Perbarui parameter skenario rute. |
| `GET` | `/logistics/allocations` | `logistics.read` | Daftar rencana alokasi kendaraan jadi. |
| `POST` | `/logistics/allocations` | `logistics.write` | Buat draf alokasi dari pesanan dealer disetujui. |
| `POST` | `/logistics/allocations/:id/transition` | `logistics.write` / `logistics.approve` | Transisi alokasi (`SUBMIT`, `APPROVE`, `RESERVE`, `REJECT`, `CANCEL`). |
| `GET` | `/logistics/shipments` | `logistics.read` | Daftar pengiriman lengkap dengan estimasi CO2e. |
| `GET` | `/logistics/shipments/:id` | `logistics.read` | Detail pengiriman, riwayat tracking, & POD. |
| `POST` | `/logistics/shipments` | `logistics.write` | Buat pengiriman dari alokasi berstatus `RESERVED`. |
| `POST` | `/logistics/shipments/:id/dispatch` | `logistics.write` | Berangkatkan pengiriman & bukukan pengeluaran barang (`GI_DISPATCH`). |
| `POST` | `/logistics/shipments/:id/cancel` | `logistics.write` | Batalkan pengiriman sebelum diberangkatkan. |
| `POST` | `/logistics/shipments/:id/resolve-exception` | `logistics.write` | Selesaikan status kendala (`EXCEPTION`) pengiriman. |
| `POST` | `/logistics/shipments/:id/tracking` | `logistics.write` | Catat milestone pelacakan (urutan divalidasi state machine). |
| `POST` | `/logistics/shipments/:id/pod` | `logistics.write` | Rekam Proof of Delivery (penuh/parsial, menolak over-delivery dengan `409`). |

### Approvals, Reports, Data Governance & Administration (30)
| Kelompok | Method & Path | Deskripsi |
|---|---|---|
| **Approvals (2)** | `GET /approvals`, `POST /approvals/:id/decide` | Pusat persetujuan lintas modul & keputusan approve/reject (SoD aktif). |
| **Reports (2)** | `GET /reports/executive`, `GET /reports/export` | Laporan eksekutif (OICA terisolasi) & ekspor CSV/JSON ber-provenance. |
| **Data Governance (15)** | `GET /data/governance`, `GET/POST/PATCH/DELETE /data/benchmarks[/:id]`, `GET /data/lineage[/:entityType/:entityId]`, `POST /data/imports`, `GET /data/imports/:id`, `POST /data/imports/:id/{validate,publish}`, `POST /data/quality-issues/:id/resolve`, `POST /data/reconciliations/:id/decide`, `POST/PATCH /data/parameters[/:id]` | Katalog dokumen sumber, Dynamic CRUD benchmark, pipeline impor Excel `stage → validate → publish`, resolusi isu kualitas, rekonsiliasi snapshot, lineage, & parameter acuan. |
| **Administration (11)** | `POST/PATCH /admin/master-data/:entityType[/:id]`, `GET/POST/PATCH /admin/users[/:id]`, `GET /admin/roles`, `PUT /admin/roles/:id/permissions`, `GET /admin/settings`, `PATCH /admin/workflow-settings/:id`, `PATCH /admin/system-settings/:key`, `GET /admin/audit-logs` | CRUD master data, manajemen pengguna & izin peran, kebijakan alur kerja/sistem, dan audit log terpaginasi. |
