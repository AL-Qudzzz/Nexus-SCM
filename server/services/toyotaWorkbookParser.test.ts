import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import { extractWorkbookNotes, extractWorkbookRows } from './toyotaWorkbookParser.ts';

function makeWorkbook(): XLSX.WorkBook {
  const workbook = XLSX.utils.book_new();
  const sales = XLSX.utils.aoa_to_sheet([
    ['Penjualan'],
    [],
    [null, null, null, 2023, 'Sep.2026', 'Total Kumulatif 2026'],
    [null, 'Toyota (termasuk Lexus)'],
    [null, null, 'Penjualan Global', 10307395, 860107, 7515873],
    [null, null, null, 0.077369788, -0.048237106, null],
    [null, null, 'Penjualan di Jepang', 1672970, 130467, 1190352],
    [null, null, null, 0.297749183, 0.091389752, null],
    [null, null, 'Penjualan di Luar Jepang', 8634425, 729640, 6325521],
    [null, null, null, 0.043050345, -0.028775734, null],
    [null, 'Daihatsu'],
    [null, null, 'Penjualan Global', 790441, 61740],
    [null, 'Total'],
    [null, null, 'Penjualan Global', 11233039, 921847],
  ]);
  XLSX.utils.book_append_sheet(workbook, sales, 'Penjualan');

  const production = XLSX.utils.aoa_to_sheet([
    ['Produksi'],
    [],
    [null, null, null, 2023, 'Sep.2026'],
    [null, 'Toyota (termasuk Lexus)'],
    [null, null, 'Produksi Global', 10033171, 889079],
    [null, null, null, 0.111497729, 0.000632558],
    [null, null, 'Produksi di Jepang', 3370752, 319195],
    [null, null, null, 0.269104133, -0.053831752],
    [null, null, 'Produksi di Luar Jepang', 6662419, 569884],
    [null, null, null, 0.045790073, -0.028730777],
    [null, 'Daihatsu'],
    [null, null, 'Produksi Global', 1325149, 100089],
  ]);
  XLSX.utils.book_append_sheet(workbook, production, 'Produksi');

  const exports = XLSX.utils.aoa_to_sheet([
    ['Ekspor dari Jepang'],
    [],
    [null, null, 2017, 2018, 2023, 'Jan.2024', 'Sep.2026', 'Kumulatif 2026'],
    [null, 'Toyota (termasuk Lexus)', 1816855, 1890215, 1950137, 135205, 176640, 1515411],
    [null, null, 0.052074002, 0.040377465, 0.168781112, 0.55794847, 0.10640997, 0.010902782],
    [null, 'Daihatsu', 2, 1, 0, 0, 0],
    [null, 'Hino', 79395, 81585, 60765, 3933, 0],
    [null, 'Total', 1896252, 1971801, 2010902, 139138, 176640],
  ]);
  XLSX.utils.book_append_sheet(workbook, exports, 'Ekspor');

  const electrified = XLSX.utils.aoa_to_sheet([
    ['Penjualan Kendaraan Listrik'],
    [],
    [null, null, null, null, 2023, 'Sep.2026'],
    [null, 'HEV'],
    [null, null, 'Penjualan Global', null, 3420078, 362212],
    [null, null, null, null, 0.313888989, 0.124418916],
    [null, 'Total'],
    [null, null, 'Penjualan Global', null, 3679631, 435602],
    [null, null, null, null, 0.349691796, 0.124418916],
    [null, null, 'Penjualan di Jepang', null, 919620, 64866],
    [null, null, null, null, 0.584557278, 0.124418916],
    [null, null, 'Penjualan di Luar Jepang', null, 2760011, 370736],
    [null, null, null, null, 0.286172167, 0.124418916],
  ]);
  XLSX.utils.book_append_sheet(workbook, electrified, 'Penjualan Kendaraan Listrik');

  const lexus = XLSX.utils.aoa_to_sheet([
    ['Penjualan Lexus'],
    [],
    [null, null, null, null, 2023, 'Sep.2026'],
    [null, null, 'Penjualan Global', null, 824258, 64288],
    [null, null, null, null, 0.317986159, 0.012441892],
    [null, null, 'Penjualan di Jepang', null, 94647, 5347],
    [null, null, null, null, 1.294305869, 0.124418916],
    [null, null, 'Penjualan di Luar Jepang', null, 729611, 58941],
    [null, null, null, null, 0.249036616, 0.124418916],
    [null, null, null, 'Amerika Utara', 355606, 25000],
  ]);
  XLSX.utils.book_append_sheet(workbook, lexus, 'Penjualan Lexus');

  const detail = XLSX.utils.aoa_to_sheet([
    ['Toyota (termasuk Lexus) Penjualan per Negara atau Wilayah'],
    [],
    [null, null, null, 2023, 'Jan.2024', null, 'Feb.2024', null],
    [null, 'Penjualan Global', null, 1000, 100, 0.1, 110, 0.1],
    [null, 'Penjualan di Luar Jepang', null, 800, 80, 0.1, 90, 0.1],
    [null, 'Amerika Utara', null, 500, 50, 0.1, 55, 0.1],
    [null, null, 'Amerika Serikat (AS)', 450, 45, 0.1, 49.5, 0.1],
    [null, null, 'Kanada', 50, 5, 0.1, 5.5, 0.1],
    [null, 'Asia', null, 200, 20, 0.1, 22, 0.1],
    [null, null, 'Indonesia', 20, 2, 0.1, 2.2, 0.1],
    [null, 'Jepang', null, 200, 20, 0.1, 22, 0.1],
    [null, 'Lainnya', null, 100, 10, 0.1, 11, 0.1],
  ]);
  XLSX.utils.book_append_sheet(workbook, detail, 'Penjualan per Negara-Wilayah');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['Catatan'], ['Revisi data']]), 'Catatan');
  return workbook;
}

test('parses Toyota Indonesian matrix sheets without importing duplicate sections or summaries', () => {
  const parsed = extractWorkbookRows(makeWorkbook(), 'TOYOTA_MONTHLY_RESULTS');

  const sales = parsed.filter((row) => row.sheetName === 'Penjualan');
  assert.equal(sales.length, 6);
  assert.deepEqual(
    sales.find((row) => row.rawPayload.region_code === 'GLOBAL' && row.rawPayload.period_code === '2023')?.rawPayload,
    {
      measure_group: 'SALES',
      region_code: 'GLOBAL',
      period_code: '2023',
      period_grain: 'ANNUAL',
      value: 10307395,
      yoy_rate: 7.736979,
      region_mapping_version: 'POST_2022_01',
      source_column: '2023',
      _parserMode: 'TOYOTA_INDONESIAN_MATRIX',
    }
  );
  assert.equal(sales.some((row) => row.rawPayload.value === 790441 || row.rawPayload.value === 11233039), false);
  assert.equal(sales.find((row) => row.rawPayload.period_code === '2026-09' && row.rawPayload.region_code === 'GLOBAL')?.rawPayload.value, 860107);

  const production = parsed.filter((row) => row.sheetName === 'Produksi');
  assert.equal(production.length, 6);
  assert.equal(production.some((row) => row.rawPayload.value === 1325149), false);

  const exports = parsed.filter((row) => row.sheetName === 'Ekspor');
  assert.equal(exports.length, 5);
  assert.ok(exports.every((row) => row.rawPayload.region_code === 'JAPAN'));
  assert.equal(exports.find((row) => row.rawPayload.period_code === '2023')?.rawPayload.yoy_rate, 16.878111);

  const electrified = parsed.filter((row) => row.rawPayload.measure_group === 'ELECTRIFIED_SALES');
  assert.equal(electrified.length, 6);
  assert.equal(electrified.some((row) => row.rawPayload.value === 3420078), false);

  const lexus = parsed.filter((row) => row.rawPayload.measure_group === 'LEXUS_SALES');
  assert.equal(lexus.length, 6);
  assert.equal(lexus.some((row) => row.rawPayload.value === 355606), false);

  const detailRows = parsed.filter((row) => row.sheetName === 'Penjualan per Negara-Wilayah');
  assert.equal(detailRows.length, 27);
  assert.equal(detailRows.some((row) => row.rawPayload.scope_label === 'DETAIL_REGION:NORTH_AMERICA'), true);
  assert.deepEqual(
    detailRows.find((row) => row.rawPayload.country_name === 'Amerika Serikat (AS)' && row.rawPayload.period_code === '2024-01')?.rawPayload,
    {
      measure_group: 'SALES',
      region_code: 'NORTH_AMERICA',
      scope_label: 'DETAIL_COUNTRY:NORTH_AMERICA:AMERIKA_SERIKAT_AS',
      country_name: 'Amerika Serikat (AS)',
      period_code: '2024-01',
      period_grain: 'MONTHLY',
      value: 45,
      yoy_rate: 10,
      region_mapping_version: 'POST_2022_01',
      source_column: 'Jan.2024',
      _parserMode: 'TOYOTA_DETAIL_MATRIX',
    }
  );
  assert.ok(extractWorkbookNotes(makeWorkbook()).some((note) => note.text.includes('Revisi data')));
});
