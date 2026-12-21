import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatCurrencyUsd,
  formatDomainToken,
  formatNumber,
  formatProvenanceDescription,
  formatProvenanceLabel,
  formatStatusLabel,
} from './format.ts';

test('formats workflow, audit actions, and data-provenance labels in Bahasa Indonesia', () => {
  assert.equal(formatStatusLabel('PENDING_APPROVAL'), 'Menunggu persetujuan');
  assert.equal(formatStatusLabel('REVIEWED'), 'Selesai ditinjau');
  assert.equal(formatDomainToken('ELECTRIFIED_SALES'), 'Penjualan Kendaraan Listrik');
  assert.equal(formatDomainToken('RAW_MATERIAL'), 'Bahan Baku');
  assert.equal(formatDomainToken('LOGIN_SUCCEEDED'), 'Masuk berhasil');
  assert.equal(formatDomainToken('SYSTEM_SEED_INITIALIZED'), 'Inisialisasi basis data awal');
  assert.equal(formatDomainToken('SESSION'), 'Sesi');
  assert.equal(formatDomainToken('SYSTEM'), 'Sistem');
  assert.equal(formatDomainToken('SUPPLY_FACT_CREATED'), 'Data pasok ditambahkan');
  assert.equal(formatDomainToken('BENCHMARK_UPDATED'), 'Benchmark diperbarui');
  assert.equal(formatDomainToken('MASTER_WAREHOUSE_CREATED'), 'Data master gudang dibuat');
  assert.equal(formatDomainToken('PO_REJECT'), 'Pesanan Pembelian (PO) ditolak');
  assert.equal(formatDomainToken('DemandPlanCreated'), 'Rencana permintaan dibuat');
  assert.equal(formatDomainToken('GoodsReceiptPosted'), 'GRN dibukukan');
  assert.equal(formatProvenanceLabel('SYNTHETIC'), 'Data simulasi');
  assert.equal(formatProvenanceLabel('OPERATIONAL'), 'Input operasional');
  assert.ok(formatProvenanceDescription('REAL_PUBLIC').length > 10);
  assert.equal(formatDomainToken('EXPONENTIAL_SMOOTHING'), 'Pemulusan Eksponensial');
  assert.equal(formatCurrencyUsd(null), '-');
  assert.match(formatCurrencyUsd(12500), /^USD /);
  assert.equal(formatStatusLabel(null), 'Tidak diketahui');
  assert.equal(formatNumber(null), '-');
});
