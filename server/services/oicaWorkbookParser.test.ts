import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import { extractOicaWorkbookRows } from './oicaWorkbookParser.ts';

function makeOicaWorkbook(): XLSX.WorkBook {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ['Survei koresponden OICA'],
    [],
    ['Produksi kendaraan bermotor dunia menurut negara/wilayah dan jenis'],
    ['SATUAN', 'YTD 2019', 'YTD 2021', 'YTD 2026', 'PERUBAHAN 2026/2025', null, null, null, null, null, null, null, null, null, 'SUMBER'],
    ['SEMUA KENDARAAN', 'Q1', 'Q1', 'Q1'],
    ['EROPA', 5520758, 4635529, 4389193, 0.01, null, null, null, null, null, null, null, null, null, 'ACEA'],
    ['INDONESIA', 314901, 255312, 294050, 0.016, null, null, null, null, null, null, null, null, null, 'Gaikindo'],
    ['TOTAL', 23280547, 21104538, 22360148, -0.008],
    [],
    ['SATUAN', 'YTD 2019', 'YTD 2021'],
    ['NEGARA/WILAYAH MAJU', 'Q1', 'Q1'],
    ['NEGARA/WILAYAH BERKEMBANG', 11431739, 9675281],
  ]);
  XLSX.utils.book_append_sheet(workbook, sheet, 'TOTAL');
  return workbook;
}

test('parses only the primary OICA all-vehicles Q1 table and preserves its row provenance', () => {
  const rows = extractOicaWorkbookRows(makeOicaWorkbook());

  assert.equal(rows.length, 9);
  assert.equal(rows.some((row) => row.rawPayload.country_or_region === 'NEGARA/WILAYAH MAJU'), false);

  const indonesia2026 = rows.find(
    (row) => row.rawPayload.country_or_region === 'INDONESIA' && row.rawPayload.period_label === 'YTD 2026 Q1'
  );
  assert.ok(indonesia2026);
  assert.equal(indonesia2026.sourceRow, 7);
  assert.equal(indonesia2026.rawPayload.vehicle_category, 'All Vehicles');
  assert.equal(indonesia2026.rawPayload.ytd_value, 294050);
  assert.equal(indonesia2026.rawPayload.variation_pct, 1.6);
  assert.match(String(indonesia2026.rawPayload.source_column_reference), /YTD 2026 Q1 \(D\)/);
  assert.match(String(indonesia2026.rawPayload.source_column_reference), /PERUBAHAN 2026\/2025 \(E\)/);
  assert.match(String(indonesia2026.rawPayload.source_column_reference), /Gaikindo \(O\)/);

  const indonesia2019 = rows.find(
    (row) => row.rawPayload.country_or_region === 'INDONESIA' && row.rawPayload.period_label === 'YTD 2019 Q1'
  );
  assert.equal(indonesia2019?.rawPayload.variation_pct, null);
});

test('keeps existing flat OICA workbook imports supported', () => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([{ country_or_region: 'India', period_label: '2025 FY', ytd_value: 1 }]),
    'BENCHMARK'
  );

  const rows = extractOicaWorkbookRows(workbook);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].rawPayload.country_or_region, 'India');
});

test('parses English OICA matrix headers (UNITS, VARIATION, SOURCE) accurately', () => {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ['OICA Correspondents Survey'],
    [],
    ['World Motor Vehicle Production by Country and Type'],
    ['UNITS', 'YTD 2024', 'YTD 2026', 'VARIATION 2026/2025', 'SOURCE'],
    ['ALL VEHICLES', 'Q1', 'Q1'],
    ['JAPAN', 1850000, 1920000, 0.038, 'JAMA'],
    ['USA', 2500000, 2600000, 0.04, 'Ward'],
    ['TOTAL', 22000000, 22800000, 0.036, 'OICA'],
  ]);
  XLSX.utils.book_append_sheet(workbook, sheet, 'TOTAL');

  const rows = extractOicaWorkbookRows(workbook);
  assert.equal(rows.length, 6);
  const japan2026 = rows.find(
    (r) => r.rawPayload.country_or_region === 'JAPAN' && r.rawPayload.period_label === 'YTD 2026 Q1'
  );
  assert.ok(japan2026);
  assert.equal(japan2026.rawPayload.ytd_value, 1920000);
  assert.equal(japan2026.rawPayload.variation_pct, 3.8);
  assert.match(String(japan2026.rawPayload.source_column_reference), /JAMA/);
});
