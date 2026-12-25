# Database Schema Reference — SCM Nexus (Schema v5)

SCM Nexus mengoperasikan **skema relasional paritas ganda**:
- **PostgreSQL / Supabase (Production)**: **78 tabel** domain + `pg_schema_migrations`, dikelola melalui migrasi SQL berurutan di `server/db/migrations/001`–`005`.
- **SQLite (`node:sqlite`, Dev/Test)**: **79 tabel** (78 tabel domain + `schema_migrations`), dikelola secara paritas oleh `server/db/schema.ts` (`SCHEMA_VERSION = 5`).

---

## 1. Riwayat Migrasi Skema

| Versi | File PostgreSQL | Ringkasan Perubahan |
|---|---|---|
| **v1** | `001_initial_schema.sql` | 73 tabel inti (D1–D11), RBAC, provenance, M1–M5, buku besar inventori, dan indeks utama. |
| **v2** | `002_production_hardening.sql` | Menambah `attachments`, `production_order_material_issues`, `dealer_stock_swaps`; revisi berantai `demand_plans.parent_plan_id`; kolom progres/heartbeat `background_jobs`; perluasan status transfer & alokasi. |
| **v3** | `003_provenance_classification.sql` | Memperketat `CHECK` provenance pada `public_supply_facts` dan `industry_production_benchmarks` agar data seed simulasi selalu bertanda `SYNTHETIC (is_synthetic = 1)` terpisah dari `REAL_PUBLIC`/`INDUSTRY_CONTEXT`. |
| **v4** | `004_dynamic_crud_and_integrity.sql` | Menambah `document_sequences` (penomoran dokumen atomik), `supplier_parts_demo.unit_price`, status PO `REJECTED`, tipe pergerakan `TRANSFER_SHRINKAGE`, serta mendaftarkan dokumen `USER-INPUT` dan `USER-BENCHMARK`. |
| **v5** | `005_academic_scm_enhancements.sql` | Menambah kolom `forecast_runs.alpha` (`0.05..0.95`) dan memperluas `forecast_runs.method` untuk mendukung `'EXPONENTIAL_SMOOTHING'`. |

---

## 2. Katalog Tabel Berdasarkan Domain (D1–D11)

### D1 — Identity, Roles, Permissions & Sessions (7 tabel)
- `roles`, `permissions`, `role_permissions` — Matriks RBAC 8 peran standar + izin granular yang dapat dikonfigurasi admin.
- `users` — Akun internal & eksternal (`role_id`, `region_scope`, `supplier_id`, hash password `scrypt`).
- `sessions` — Sesi aktif beserta token CSRF dan waktu kedaluwarsa.
- `password_reset_tokens` — Token reset satu kali pakai (disimpan sebagai hash).
- `login_rate_limits` — Pelacakan percobaan login gagal untuk mitigasi brute-force.

### D2 — Source Governance, Import Staging, Quality & Lineage (6 tabel)
- `source_documents` — Katalog dokumen sumber resmi (`TS202609`, `TS202606`, `SDB25`, `OICA26`, `IR24`, `TOM16`) dan sumber non-resmi (`DEMO-TOYOTA`, `DEMO-OICA`, `USER-INPUT`, `USER-BENCHMARK`).
- `import_batches`, `import_rows` — Staging & hasil validasi per baris impor Excel (`STAGED → VALIDATED → PUBLISHED`).
- `data_quality_issues` — Anomali/penolakan baris impor beserta catatan resolusi.
- `data_lineage` — Jejak lengkap dari baris fakta hingga file, sheet, referensi baris, batch, dan versi pemetaan wilayah.
- `snapshot_reconciliations` — Resolusi konflik ketika dua publikasi melaporkan periode & metrik yang sama dengan nilai berbeda (`PRIMARY` vs `INCOMING`).

### D3 — Toyota Public Actuals & Aggregates (2 tabel)
- `public_supply_facts` — Seri bulanan & tahunan (`SALES`, `LEXUS_SALES`, `ELECTRIFIED_SALES`, `PRODUCTION`, `EXPORTS`) dengan constraint provenance ketat: `(data_status = 'REAL_PUBLIC' AND is_synthetic = 0) OR (data_status = 'SYNTHETIC' AND is_synthetic = 1)`.
- `public_supplier_aggregates` — Agregat jumlah pemasok Tier-1 dari `SDB25` (mis. `11.759` untuk FY2025), terpisah dari direktori pemasok simulasi.

### D4 — Industry Benchmarks — Terisolasi (1 tabel)
- `industry_production_benchmarks` — Data produksi otomotif OICA (`INDUSTRY_CONTEXT`) dan entri pembanding manual (`USER-BENCHMARK`, `SYNTHETIC`). Terpisah secara struktural dari `public_supply_facts`.

### D5 — Master Data & Parameter Catalog (12 tabel)
- `regions`, `countries`, `region_mapping_versions` — Hierarki wilayah global + histori perubahan definisi wilayah (`PRE_2022_01` vs `POST_2022_01`).
- `factories`, `vehicle_models_demo`, `parts_demo`, `warehouses_demo`, `dealers_demo`, `suppliers_demo`, `carriers_demo` — Master data operasional.
- `supplier_parts_demo` — Relasi kualifikasi pemasok ↔ komponen lengkap dengan `lead_time_days`, `unit_price`, dan `is_eligible`.
- `parameter_catalog` — Katalog parameter acuan studi kasus & asumsi perhitungan.

### D6 — Demand Management (6 tabel)
- `forecast_runs`, `forecast_values` — Eksekusi forecast bulanan (`SEASONAL_NAIVE`, `MOVING_AVERAGE`, `EXPONENTIAL_SMOOTHING`), parameter `window_size` / `alpha`, metrik evaluasi `wape` & `bias`, serta proyeksi per periode.
- `dealer_orders_demo`, `dealer_order_lines` — Pesanan unit kendaraan dari dealer.
- `demand_plans`, `demand_plan_lines` — Konsolidasi permintaan berversi (`parent_plan_id`) dengan status `APPROVED` terpisah dari `RELEASED_TO_PRODUCTION`.

### D7 — Supplier Collaboration & Procurement (8 tabel)
- `supplier_assessments`, `supplier_assessment_items` — Penilaian rubrik berkala & skor per kriteria.
- `corrective_actions` — CAR yang diterbitkan dari temuan penilaian, ditanggapi pemasok, dan diverifikasi.
- `purchase_requests`, `purchase_request_lines` — PR manual maupun turunan kekurangan MRP.
- `purchase_orders`, `purchase_order_lines` — PO ke pemasok terkualifikasi; valuasi dihitung dinamis terhadap `supplier_parts_demo.unit_price`.
- `supplier_confirmations` — Konfirmasi kuantitas & tanggal kirim dari Supplier Portal.

### D8 — Production & MRP (10 tabel)
- `factory_capacity_scenarios` — Skenario kapasitas unit per pabrik, model, dan periode.
- `bom_headers`, `bom_items` — Revisi BOM beserta kuantitas per unit & faktor *scrap*.
- `production_plans`, `production_plan_lines` — Jadwal produksi terikat pada Demand Plan `RELEASED_TO_PRODUCTION`.
- `mrp_runs`, `material_requirements` — Snapshot *netting* MRP (`AVAILABLE`, `ON_ORDER`, `SHORTAGE`) yang diperkaya secara real-time dengan *lead-time release date* dan Wilson EOQ.
- `production_orders`, `production_progress_events`, `fg_receipt_references` — Eksekusi perakitan, log progres, dan antrean `PENDING_GRN` kendaraan jadi untuk gudang.

### D9 — Inventory & Warehouse Control (9 tabel)
- `inventory_balances` — Saldo aktif per `(warehouse_id, item_type, item_id)` (`on_hand_qty`, `reserved_qty`, `quarantined_qty`, `blocked_qty`).
- `inventory_movements` — Buku besar *append-only* seluruh mutasi stok (`OPENING`, `GRN_SUPPLIER`, `GRN_PRODUCTION`, `GI_PRODUCTION`, `GI_DISPATCH`, `TRANSFER_DISPATCH`, `TRANSFER_RECEIPT`, `TRANSFER_SHRINKAGE`, `ADJUSTMENT`, `REVERSAL`, `DEALER_RECEIPT`) dengan `idempotency_key UNIQUE`.
- `goods_receipts`, `goods_issues`, `inventory_reservations`, `stock_transfers`, `stock_adjustments`, `stock_policies`, `stock_alerts` — Dokumen operasional, reservasi, kebijakan ROP, dan peringatan stok.

### D10 — Logistics & Fulfillment (5 tabel)
- `route_scenarios` — Moda transportasi (`ROAD`, `SEA`, `RAIL`), jarak (km), dan faktor emisi opsional (`emission_factor_kg_per_tkm`).
- `allocation_plans` — Alokasi kendaraan jadi berpersetujuan yang mengunci `inventory_reservations`.
- `shipments_demo`, `tracking_events`, `proof_of_delivery` — Eksekusi pengiriman, milestone pelacakan berurutan, dan bukti terima penuh/parsial.

### D11 — Workflow, Approvals, Audit, Notifications & System (12 tabel)
- `approvals`, `workflow_events`, `audit_logs`, `notifications` — Pusat persetujuan, keterlacakan lintas modul, jejak audit sebelum/sesudah mutasi, dan notifikasi peran.
- `background_jobs` — Status, percobaan, progres, dan hasil eksekusi job asinkron.
- `attachments` — Metadata lampiran terverifikasi SHA-256 pada storage privat.
- `production_order_material_issues` — Kunci *unique* per `production_order_id` untuk mencegah pengeluaran material ganda.
- `dealer_stock_swaps` — Pertukaran stok kendaraan jadi antar-dealer.
- `idempotency_keys`, `workflow_settings`, `system_settings`, `document_sequences` — Kontrol idempotensi, kebijakan alur kerja, konfigurasi sistem, dan generator nomor dokumen atomik.

---

## 3. Invarian Integritas Utama

1. **Rekonsiliasi Buku Besar**: Untuk setiap kombinasi `(warehouse_id, item_type, item_id)`, nilai `inventory_balances.on_hand_qty` harus selalu sama dengan $\sum \text{inventory\_movements.qty\_delta}$.
2. **Isolasi Provenance**: Baris `REAL_PUBLIC` dan `INDUSTRY_CONTEXT` selalu memiliki `is_synthetic = 0`, sedangkan seluruh transaksi demo dan entri `USER-INPUT` / `USER-BENCHMARK` selalu memiliki `is_synthetic = 1`.
3. **Kunci Pengeluaran Material Ganda**: `production_order_material_issues.production_order_id` bersifat `UNIQUE`, sehingga satu Production Order tidak pernah bisa mengeluarkan komponen dua kali.
4. **Nomor Dokumen Atomik**: `document_sequences` menggunakan increment atomik di dalam transaksi sehingga nomor dokumen (`PO-2026-003`, `FC-2026-002`, dll.) bebas *race condition*.
