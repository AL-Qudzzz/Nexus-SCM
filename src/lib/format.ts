const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Draf',
  SUBMITTED: 'Diajukan',
  UNDER_REVIEW: 'Ditinjau',
  REVIEWED: 'Selesai ditinjau',
  APPROVED: 'Disetujui',
  REJECTED: 'Ditolak',
  REVISION_REQUESTED: 'Perlu revisi',
  RELEASED: 'Dirilis',
  RELEASED_TO_PRODUCTION: 'Dirilis ke produksi',
  CONVERTED_TO_PO: 'Dikonversi ke PO',
  PARTIALLY_CONVERTED: 'Sebagian ke PO',
  ALLOCATED: 'Dialokasikan',
  PARTIALLY_ALLOCATED: 'Dialokasikan sebagian',
  PENDING: 'Menunggu',
  PENDING_APPROVAL: 'Menunggu persetujuan',
  PENDING_GRN: 'Menunggu GRN',
  PARTIAL_GRN: 'GRN sebagian',
  PARTIALLY_CONFIRMED: 'Konfirmasi sebagian',
  PARTIALLY_RECEIVED: 'Diterima sebagian',
  PARTIALLY_DELIVERED: 'Terkirim sebagian',
  CONFIRMED: 'Dikonfirmasi',
  SENT: 'Dikirim ke pemasok',
  PLANNED: 'Direncanakan',
  READY: 'Siap kirim',
  DISPATCHED: 'Diberangkatkan',
  IN_PROGRESS: 'Berjalan',
  IN_TRANSIT: 'Dalam perjalanan',
  ARRIVED_AT_HUB: 'Tiba di hub',
  OUT_FOR_DELIVERY: 'Sedang diantar',
  DELIVERED: 'Terkirim',
  RECEIVED: 'Diterima',
  COMPLETED: 'Selesai',
  AVAILABLE: 'Tersedia',
  RESERVED: 'Direservasi',
  ON_ORDER: 'Dalam pesanan',
  SHORTAGE: 'Kekurangan',
  BELOW_ROP: 'Di bawah ROP',
  WARNING: 'Stok rendah',
  CRITICAL: 'Kritis',
  HEALTHY: 'Aman',
  OPEN: 'Terbuka',
  ASSIGNED: 'Ditugaskan',
  ACKNOWLEDGED: 'Diakui',
  RESOLVED: 'Ditangani',
  CLOSED: 'Ditutup',
  ACTIVE: 'Aktif',
  INACTIVE: 'Nonaktif',
  STAGED: 'Siap validasi',
  VALIDATED: 'Tervalidasi',
  VALIDATION_FAILED: 'Validasi gagal',
  PUBLISHED: 'Dipublikasikan',
  QUEUED: 'Antre',
  RUNNING: 'Diproses',
  SUCCEEDED: 'Berhasil',
  FAILED: 'Gagal',
  DEAD_LETTER: 'Gagal permanen',
  EXCEPTION: 'Pengecualian',
  CANCELLED: 'Dibatalkan',
  ON_HOLD: 'Ditahan',
  FULL: 'Penuh',
  PARTIAL: 'Sebagian',
  VERIFIED: 'Terverifikasi',
  POSTED: 'Dibukukan',
  FULFILLED: 'Terpenuhi',
  ACCEPTED_EXCEPTION: 'Pengecualian diterima',
  GENERATED: 'Tersedia',
  PRIMARY: 'Data utama',
  INCOMING: 'Data masuk',
};

const TOKEN_LABELS: Record<string, string> = {
  SYNTHETIC: 'Baseline',
  SYNTHETIC_DEMO: 'Data baseline',
  // Regions
  GLOBAL: 'Global',
  JAPAN: 'Jepang',
  OUTSIDE_JAPAN: 'Di luar Jepang',
  NORTH_AMERICA: 'Amerika Utara',
  EUROPE: 'Eropa',
  ASIA: 'Asia',
  CHINA: 'Tiongkok',
  LATIN_AMERICA: 'Amerika Latin',
  OCEANIA: 'Oseania',
  MIDDLE_EAST: 'Timur Tengah',
  AFRICA: 'Afrika',
  OTHER: 'Lainnya',

  // Measures & forecast
  SALES: 'Penjualan',
  PRODUCTION: 'Produksi',
  EXPORTS: 'Ekspor dari Jepang',
  ELECTRIFIED_SALES: 'Penjualan Kendaraan Listrik',
  LEXUS_SALES: 'Penjualan Lexus',
  MONTHLY: 'Bulanan',
  ANNUAL: 'Tahunan',
  SEASONAL_NAIVE: 'Naif Musiman',
  MOVING_AVERAGE: 'Rata-rata Bergerak',
  EXPONENTIAL_SMOOTHING: 'Pemulusan Eksponensial',

  // Entities & Master Data
  AUTH: 'Autentikasi',
  SESSION: 'Sesi',
  SYSTEM: 'Sistem',
  USER: 'Pengguna',
  ROLE: 'Peran',
  APPROVAL: 'Persetujuan',
  WORKFLOW_SETTING: 'Kebijakan Alur Kerja',
  SYSTEM_SETTING: 'Pengaturan Sistem',
  DEMAND_PLAN: 'Rencana Permintaan',
  DEALER_ORDER: 'Pesanan Dealer',
  DEALER_STOCK_SWAP: 'Pertukaran Stok Dealer',
  DEALER_SWAP: 'Pertukaran Stok Dealer',
  FORECAST_RUN: 'Forecast',
  FORECAST: 'Forecast',
  PURCHASE_REQUEST: 'Permintaan Pembelian (PR)',
  PR: 'Permintaan Pembelian (PR)',
  PURCHASE_ORDER: 'Pesanan Pembelian (PO)',
  PO: 'Pesanan Pembelian (PO)',
  SUPPLIER_PO: 'PO Pemasok',
  SUPPLIER_ASSESSMENT: 'Penilaian Pemasok',
  ASSESSMENT: 'Penilaian Pemasok',
  CORRECTIVE_ACTION: 'Tindakan Perbaikan (CAR)',
  CAR: 'Tindakan Perbaikan (CAR)',
  PRODUCTION_PLAN: 'Rencana Produksi',
  PRODUCTION_ORDER: 'Order Produksi',
  CAPACITY_SCENARIO: 'Skenario Kapasitas',
  BOM: 'Bill of Materials (BOM)',
  MRP_RUN: 'Proses MRP',
  FG_RECEIPT_REF: 'Antrean GRN Kendaraan Jadi',
  FG_RECEIPT_REFERENCE: 'Antrean GRN Kendaraan Jadi',
  GOODS_RECEIPT: 'Penerimaan Barang (GRN)',
  GOODS_ISSUE: 'Pengeluaran Barang',
  INVENTORY_MOVEMENT: 'Pergerakan Stok',
  STOCK_ADJUSTMENT: 'Penyesuaian Stok',
  STOCK_TRANSFER: 'Transfer Stok',
  STOCK_ALERT: 'Peringatan Stok',
  STOCK_POLICY: 'Kebijakan Stok',
  ALLOCATION_PLAN: 'Alokasi Kendaraan',
  ALLOCATION: 'Alokasi Kendaraan',
  ROUTE_SCENARIO: 'Skenario Rute',
  SHIPMENT: 'Pengiriman',
  IMPORT_BATCH: 'Batch Impor',
  SNAPSHOT_RECONCILIATION: 'Rekonsiliasi Snapshot',
  DATA_QUALITY_ISSUE: 'Masalah Kualitas Data',
  QUALITY_ISSUE: 'Masalah Kualitas Data',
  PARAMETER_CATALOG: 'Katalog Parameter',
  PUBLIC_SUPPLY_FACT: 'Fakta Pasok',
  INDUSTRY_BENCHMARK: 'Benchmark Industri',
  OPERATIONAL_FACT: 'Data Operasional',
  REPORT_EXPORT: 'Ekspor Laporan',
  PRODUCTION_COMPLETION: 'Produksi Selesai',
  TOYOTA_MONTHLY_RESULTS: 'Data Bulanan Toyota',
  OICA_BENCHMARK: 'Benchmark OICA',
  IMPORT_VALIDATE: 'Validasi Impor',

  // Movements & Types
  GRN_PO: 'GRN dari PO',
  GRN_FG: 'GRN Kendaraan Jadi',
  GI_PRODUCTION: 'Pengeluaran ke Produksi',
  GI_DISPATCH: 'Pengeluaran Pengiriman',
  TRANSFER_OUT: 'Transfer Keluar',
  TRANSFER_IN: 'Transfer Masuk',
  TRANSFER_SHRINKAGE: 'Selisih Transfer',
  SHRINKAGE: 'Selisih Stok',
  REVERSAL: 'Jurnal Balik',
  ADJUSTMENT: 'Penyesuaian Stok',
  MANUAL: 'Manual',
  MRP_SHORTAGE: 'Kekurangan MRP',
  MODEL: 'Model Kendaraan',
  PART: 'Komponen',
  FINISHED_GOOD: 'Kendaraan Jadi',
  FINISHED_GOODS: 'Kendaraan Jadi',
  RAW_MATERIAL: 'Bahan Baku',
  DEALER: 'Dealer',
  MIXED: 'Campuran',
  WAREHOUSE: 'Gudang',
  CARRIER: 'Ekspedisi',
  SUPPLIER: 'Pemasok',
  FACTORY: 'Pabrik',
  VEHICLE: 'Kendaraan',
  ROAD: 'Darat',
  SEA: 'Laut',
  RAIL: 'Kereta Api',

  // Simple Transition Actions
  SUBMIT: 'Diajukan',
  APPROVE: 'Disetujui',
  REJECT: 'Ditolak',
  REVISE: 'Direvisi',
  CANCEL: 'Dibatalkan',
  RELEASE: 'Dirilis',
  RELEASE_TO_PRODUCTION: 'Dirilis ke produksi',
  FREEZE: 'Dibekukan',
  SEND: 'Dikirim',
  DISPATCH: 'Diberangkatkan',
  COMPLETE: 'Diselesaikan',
  PROPOSE: 'Diajukan',
  START: 'Dimulai',
  PROGRESS: 'Progres dicatat',
  HOLD: 'Ditahan',
  RESUME: 'Dilanjutkan',
  ISSUE_MATERIALS: 'Material dikeluarkan',

  // Auth, Session & System Audit Actions
  LOGIN_SUCCEEDED: 'Masuk berhasil',
  LOGIN_FAILED: 'Masuk gagal',
  LOGOUT: 'Keluar sesi',
  SESSION_REVOKED: 'Sesi dicabut',
  PROFILE_UPDATED: 'Profil diperbarui',
  PASSWORD_CHANGED: 'Kata sandi diubah',
  PASSWORD_RESET_REQUESTED: 'Reset kata sandi diminta',
  PASSWORD_RESET_COMPLETED: 'Reset kata sandi selesai',
  SYSTEM_SEED_INITIALIZED: 'Inisialisasi basis data awal',
  USER_CREATED: 'Pengguna dibuat',
  USER_UPDATED: 'Pengguna diperbarui',
  ROLE_PERMISSIONS_UPDATED: 'Izin peran diperbarui',
  WORKFLOW_SETTING_UPDATED: 'Kebijakan alur kerja diperbarui',
  SYSTEM_SETTING_UPDATED: 'Pengaturan sistem diperbarui',
  ATTACHMENT_UPLOADED: 'Lampiran diunggah',
  REPORT_EXPORTED: 'Laporan diekspor',

  // Dynamic CRUD & Governance Audit Actions
  SUPPLY_FACT_CREATED: 'Data pasok ditambahkan',
  SUPPLY_FACT_UPDATED: 'Data pasok diperbarui',
  SUPPLY_FACT_DELETED: 'Data pasok dihapus',
  BENCHMARK_CREATED: 'Benchmark ditambahkan',
  BENCHMARK_UPDATED: 'Benchmark diperbarui',
  BENCHMARK_DELETED: 'Benchmark dihapus',
  IMPORT_BATCH_STAGED: 'Batch impor diunggah',
  IMPORT_BATCH_VALIDATED: 'Batch impor divalidasi',
  IMPORT_BATCH_PUBLISHED: 'Batch impor dipublikasikan',
  SNAPSHOT_RECONCILIATION_DECIDED: 'Rekonsiliasi snapshot diputuskan',
  PARAMETER_CREATED: 'Parameter dibuat',
  PARAMETER_UPDATED: 'Parameter diperbarui',
  PARAMETER_DEACTIVATED: 'Parameter dinonaktifkan',

  // M1–M5 Audit Actions & Workflow Events
  FORECAST_RUN_CREATED: 'Forecast dibuat',
  DEMAND_PLAN_CREATED: 'Rencana permintaan dibuat',
  DEMAND_PLAN_UPDATED: 'Rencana permintaan diperbarui',
  DEMAND_PLAN_DRAFT_CLONED: 'Revisi draf rencana permintaan dibuat',
  DEALER_ORDER_CREATED: 'Pesanan dealer dibuat',
  DEALER_ORDER_UPDATED: 'Pesanan dealer diperbarui',
  SUPPLIER_CREATED: 'Pemasok ditambahkan',
  SUPPLIER_UPDATED: 'Pemasok diperbarui',
  SUPPLIER_PARTS_UPDATED: 'Katalog komponen pemasok diperbarui',
  SUPPLIER_ASSESSMENT_CREATED: 'Penilaian pemasok dibuat',
  SUPPLIER_ASSESSMENT_UPDATED: 'Penilaian pemasok diperbarui',
  SUPPLIER_ASSESSMENT_SUBMITTED: 'Penilaian pemasok diajukan',
  CORRECTIVE_ACTION_CREATED: 'Tindakan perbaikan dibuat',
  CAR_SUPPLIER_SUBMITTED: 'Tanggapan CAR pemasok diajukan',
  CAR_UNDER_REVIEW: 'CAR sedang ditinjau',
  PURCHASE_REQUEST_CREATED: 'PR dibuat',
  PR_UPDATED: 'PR diperbarui',
  PO_CREATED: 'PO dibuat',
  PO_UPDATED: 'PO diperbarui',
  SUPPLIER_PO_CONFIRMED: 'Konfirmasi PO pemasok dicatat',
  FACTORY_CREATED: 'Pabrik ditambahkan',
  FACTORY_UPDATED: 'Pabrik diperbarui',
  CAPACITY_SCENARIO_CREATED: 'Skenario kapasitas dibuat',
  CAPACITY_SCENARIO_UPDATED: 'Skenario kapasitas diperbarui',
  BOM_REVISION_CREATED: 'Revisi BOM dibuat',
  BOM_ITEMS_UPDATED: 'Komponen BOM diperbarui',
  BOM_ACTIVATED: 'BOM diaktifkan',
  PRODUCTION_PLAN_CREATED: 'Rencana produksi dibuat',
  PRODUCTION_PLAN_UPDATED: 'Rencana produksi diperbarui',
  MRP_RUN_COMPLETED: 'Proses MRP selesai',
  PRODUCTION_ORDER_CREATED: 'Order produksi dibuat',
  GOODS_RECEIPT_POSTED: 'GRN dibukukan',
  GOODS_ISSUE_POSTED: 'Pengeluaran barang dibukukan',
  INVENTORY_MOVEMENT_REVERSED: 'Jurnal stok dibalik',
  STOCK_ADJUSTMENT_REQUESTED: 'Penyesuaian stok diajukan',
  STOCK_POLICY_UPSERTED: 'Kebijakan stok diperbarui',
  STOCK_ALERT_ACKNOWLEDGED: 'Peringatan stok diakui',
  STOCK_ALERTS_RECALCULATED: 'Peringatan stok dihitung ulang',
  STOCK_TRANSFER_CREATED: 'Transfer stok dibuat',
  STOCK_TRANSFER_DISPATCHED: 'Transfer stok diberangkatkan',
  STOCK_TRANSFER_RECEIVED: 'Transfer stok diterima',
  DEALER_SWAP_CREATED: 'Pertukaran stok dealer diajukan',
  ALLOCATION_DRAFT_CREATED: 'Draf alokasi dibuat',
  ALLOCATION_SUBMITTED: 'Alokasi diajukan',
  ALLOCATION_RESERVED: 'Alokasi direservasi',
  ROUTE_SCENARIO_CREATED: 'Skenario rute dibuat',
  ROUTE_SCENARIO_UPDATED: 'Skenario rute diperbarui',
  SHIPMENT_CREATED: 'Pengiriman dibuat',
  SHIPMENT_DISPATCHED: 'Pengiriman diberangkatkan',
  SHIPMENT_TRACKING_LOGGED: 'Milestone pelacakan dicatat',
  SHIPMENT_CANCELLED: 'Pengiriman dibatalkan',
  SHIPMENT_EXCEPTION_RESOLVED: 'Kendala pengiriman diselesaikan',
  POD_RECORDED: 'Bukti terima (POD) dicatat',
};

const COMPOSITE_ACTION_SUFFIXES: Record<string, string> = {
  CREATED: 'dibuat',
  UPDATED: 'diperbarui',
  DELETED: 'dihapus',
  SUBMIT: 'diajukan',
  SUBMITTED: 'diajukan',
  APPROVE: 'disetujui',
  APPROVED: 'disetujui',
  REJECT: 'ditolak',
  REJECTED: 'ditolak',
  REVISE: 'direvisi',
  REVISION_REQUESTED: 'diminta revisi',
  UNDER_REVIEW: 'ditinjau',
  REVIEWED: 'selesai ditinjau',
  CANCEL: 'dibatalkan',
  CANCELLED: 'dibatalkan',
  RELEASE: 'dirilis',
  RELEASE_TO_PRODUCTION: 'dirilis ke produksi',
  FREEZE: 'dibekukan',
  SEND: 'dikirim',
  DISPATCH: 'diberangkatkan',
  DISPATCHED: 'diberangkatkan',
  COMPLETE: 'diselesaikan',
  COMPLETED: 'diselesaikan',
  PROPOSE: 'diajukan',
  START: 'dimulai',
  PROGRESS: 'diperbarui progresnya',
  HOLD: 'ditahan',
  RESUME: 'dilanjutkan',
  ISSUE_MATERIALS: 'material dikeluarkan',
  ACCEPTED_EXCEPTION: 'pengecualian diterima',
  VERIFIED: 'terverifikasi',
  CLOSED: 'ditutup',
  RESERVED: 'direservasi',
};

// Sources that get a header hint; everyday operational data carries no label.
export const HINTED_SOURCES = ['REAL_PUBLIC', 'INDUSTRY_CONTEXT', 'CASE_REFERENCE'];

const PROVENANCE_LABELS: Record<string, string> = {
  REAL_PUBLIC: 'Data publik',
  CASE_REFERENCE: 'Referensi kasus',
  SYNTHETIC: 'Baseline',
  INDUSTRY_CONTEXT: 'Benchmark industri',
  OPERATIONAL: 'Input operasional',
  USER_INPUT: 'Input pengguna',
  LIVE_OPERATIONAL: 'Operasional langsung',
};

const PROVENANCE_DESCRIPTIONS: Record<string, string> = {
  REAL_PUBLIC: 'Angka resmi dari publikasi terbuka Toyota (impor workbook terverifikasi).',
  CASE_REFERENCE: 'Parameter acuan studi kasus logistik dan transportasi.',
  SYNTHETIC: 'Data awal yang disiapkan sistem, bukan publikasi resmi.',
  INDUSTRY_CONTEXT: 'Statistik produksi otomotif global (OICA) sebagai pembanding, terpisah dari total perusahaan.',
  OPERATIONAL: 'Data yang dicatat atau diubah langsung melalui transaksi dan CRUD aplikasi.',
  USER_INPUT: 'Data yang ditambahkan atau diubah langsung oleh pengguna di aplikasi.',
  LIVE_OPERATIONAL: 'Agregasi langsung dari transaksi operasional berjalan.',
};

function normalizeTokenKey(token: string): string {
  return token
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[\s-]+/g, '_')
    .toUpperCase();
}

export function formatStatusLabel(status: string | null | undefined): string {
  if (!status) return 'Tidak diketahui';
  const upper = normalizeTokenKey(status);
  if (STATUS_LABELS[upper]) return STATUS_LABELS[upper];
  return titleCaseWords(upper.replace(/_/g, ' '));
}

export function formatDomainToken(token: string | null | undefined): string {
  if (!token) return '-';
  const upper = normalizeTokenKey(token);
  if (TOKEN_LABELS[upper]) return TOKEN_LABELS[upper];

  const masterMatch = upper.match(/^MASTER_([A-Z_]+)_(CREATED|UPDATED|DELETED)$/);
  if (masterMatch) {
    const [, entityKey, verbKey] = masterMatch;
    const entityLabel = TOKEN_LABELS[entityKey] || titleCaseWords(entityKey.replace(/_/g, ' '));
    const verbLabel = COMPOSITE_ACTION_SUFFIXES[verbKey] || verbKey.toLowerCase();
    return `Data master ${entityLabel.toLowerCase()} ${verbLabel}`;
  }

  for (const suffix of Object.keys(COMPOSITE_ACTION_SUFFIXES).sort((a, b) => b.length - a.length)) {
    const marker = `_${suffix}`;
    if (upper.endsWith(marker)) {
      const prefix = upper.slice(0, -marker.length);
      if (TOKEN_LABELS[prefix]) {
        return `${TOKEN_LABELS[prefix]} ${COMPOSITE_ACTION_SUFFIXES[suffix]}`;
      }
    }
  }

  return titleCaseWords(upper.replace(/_/g, ' '));
}

export function formatProvenanceLabel(status: string | null | undefined): string {
  if (!status) return 'Tidak diketahui';
  const upper = normalizeTokenKey(status);
  if (PROVENANCE_LABELS[upper]) return PROVENANCE_LABELS[upper];
  return formatStatusLabel(status);
}

export function formatProvenanceDescription(status: string | null | undefined): string {
  if (!status) return 'Sumber data belum diklasifikasikan.';
  const upper = normalizeTokenKey(status);
  return PROVENANCE_DESCRIPTIONS[upper] || 'Klasifikasi asal data tercatat pada sistem.';
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '-';
  return Number(value).toLocaleString('id-ID');
}

export function formatCurrencyUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '-';
  return `USD ${Number(value).toLocaleString('id-ID', { maximumFractionDigits: 2 })}`;
}

export function titleCaseWords(input: string): string {
  const lower = input.trim().toLowerCase();
  if (!lower) return '';
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}
