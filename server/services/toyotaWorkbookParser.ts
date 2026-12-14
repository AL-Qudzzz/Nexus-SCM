import * as XLSX from 'xlsx';

export interface ParsedWorkbookRow {
  sheetName: string;
  sourceRow: number;
  rawPayload: Record<string, unknown>;
}

type ToyotaMeasure = 'SALES' | 'PRODUCTION' | 'EXPORTS' | 'ELECTRIFIED_SALES' | 'LEXUS_SALES';
type ToyotaSheetDefinition = {
  measureGroup: ToyotaMeasure;
  sectionPolicy: 'TOYOTA' | 'TOTAL' | 'NONE';
  rowKind: 'REGIONAL' | 'EXPORT';
};

const TOYOTA_SHEET_DEFINITIONS: Record<string, ToyotaSheetDefinition> = {
  PENJUALAN: { measureGroup: 'SALES', sectionPolicy: 'TOYOTA', rowKind: 'REGIONAL' },
  PRODUKSI: { measureGroup: 'PRODUCTION', sectionPolicy: 'TOYOTA', rowKind: 'REGIONAL' },
  EKSPOR: { measureGroup: 'EXPORTS', sectionPolicy: 'TOYOTA', rowKind: 'EXPORT' },
  PENJUALAN_KENDARAAN_LISTRIK: { measureGroup: 'ELECTRIFIED_SALES', sectionPolicy: 'TOTAL', rowKind: 'REGIONAL' },
  PENJUALAN_LEXUS: { measureGroup: 'LEXUS_SALES', sectionPolicy: 'NONE', rowKind: 'REGIONAL' },
};

const LEGACY_TOYOTA_SHEET_MAP: Record<string, { measureGroup: ToyotaMeasure; defaultRegion: string }> = {
  SALES: { measureGroup: 'SALES', defaultRegion: 'GLOBAL' },
  PRODUCTION: { measureGroup: 'PRODUCTION', defaultRegion: 'GLOBAL' },
  EXPORTS: { measureGroup: 'EXPORTS', defaultRegion: 'JAPAN' },
  ELECTRIFIED: { measureGroup: 'ELECTRIFIED_SALES', defaultRegion: 'GLOBAL' },
  ELECTRIFIED_SALES: { measureGroup: 'ELECTRIFIED_SALES', defaultRegion: 'GLOBAL' },
  LEXUS: { measureGroup: 'LEXUS_SALES', defaultRegion: 'GLOBAL' },
  LEXUS_SALES: { measureGroup: 'LEXUS_SALES', defaultRegion: 'GLOBAL' },
  GLOBAL_SALES: { measureGroup: 'SALES', defaultRegion: 'GLOBAL' },
  REGIONAL_BREAKDOWN: { measureGroup: 'SALES', defaultRegion: 'JAPAN' },
};

const TOYOTA_DETAIL_SHEET_DEFINITIONS: Record<string, { measureGroup: ToyotaMeasure }> = {
  PENJUALAN_PER_NEGARA_WILAYAH: { measureGroup: 'SALES' },
  PRODUKSI_PER_NEGARA_WILAYAH: { measureGroup: 'PRODUCTION' },
  EKSPOR_PER_NEGARA_WILAYAH: { measureGroup: 'EXPORTS' },
};

const TOYOTA_DETAIL_REGION_CODES: Record<string, string> = {
  'amerika utara': 'NORTH_AMERICA',
  'amerika latin': 'LATIN_AMERICA',
  eropa: 'EUROPE',
  asia: 'ASIA',
  oseania: 'OCEANIA',
  'timur tengah': 'MIDDLE_EAST',
  afrika: 'AFRICA',
};

const MONTH_CODES: Record<string, string> = {
  JAN: '01', JANUARY: '01', FEB: '02', FEBRUARY: '02', MAR: '03', MARCH: '03',
  APR: '04', APRIL: '04', MAY: '05', MEI: '05', JUN: '06', JUNE: '06',
  JUL: '07', JULY: '07', AUG: '08', AGT: '08', AGU: '08', AGUSTUS: '08',
  SEP: '09', SEPT: '09', SEPTEMBER: '09', OCT: '10', OKT: '10', OKTOBER: '10',
  NOV: '11', NOVEMBER: '11', DEC: '12', DES: '12', DESEMBER: '12',
};

function normalizeSheetName(sheetName: string): string {
  return sheetName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function normalizePeriodCode(raw: unknown): { periodCode: string; periodGrain: 'ANNUAL' | 'MONTHLY' } | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1900 && raw <= 2100) {
    return { periodCode: String(raw), periodGrain: 'ANNUAL' };
  }

  const value = String(raw).trim();
  if (/^\d{4}$/.test(value)) return { periodCode: value, periodGrain: 'ANNUAL' };
  if (/^\d{4}-\d{2}$/.test(value)) return { periodCode: value, periodGrain: 'MONTHLY' };

  const slashMatch = value.match(/^(\d{4})\/(\d{1,2})$/);
  if (slashMatch && Number(slashMatch[2]) >= 1 && Number(slashMatch[2]) <= 12) {
    return { periodCode: `${slashMatch[1]}-${slashMatch[2].padStart(2, '0')}`, periodGrain: 'MONTHLY' };
  }

  const monthMatch = value.toUpperCase().match(/^([A-Z]+)\.?\s*[- ]?\s*(\d{4})$/);
  if (monthMatch && MONTH_CODES[monthMatch[1]]) {
    return { periodCode: `${monthMatch[2]}-${MONTH_CODES[monthMatch[1]]}`, periodGrain: 'MONTHLY' };
  }
  return null;
}

function numericValue(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value || /^[-–—―－]+$/.test(value)) return null;
  const parsed = Number(value.replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function getToyotaSectionMarker(row: unknown[], periodColumn: number): string {
  return row
    .slice(0, periodColumn)
    .filter((cell): cell is string => typeof cell === 'string')
    .join(' ')
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function mapToyotaRegion(label: string): string | null {
  const normalized = label.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
  if (/^(penjualan|produksi) global\b/.test(normalized)) return 'GLOBAL';
  if (/^(penjualan|produksi) di jepang\b/.test(normalized)) return 'JAPAN';
  if (/^(penjualan|produksi) di luar jepang\b/.test(normalized)) return 'OUTSIDE_JAPAN';
  return null;
}

function hasVisibleLabel(row: unknown[], periodColumn: number): boolean {
  return row.slice(0, periodColumn).some((cell) => typeof cell === 'string' && cell.trim().length > 0);
}

function parseToyotaMatrix(
  sheetName: string,
  sheet: XLSX.WorkSheet,
  definition: ToyotaSheetDefinition
): ParsedWorkbookRow[] {
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true }) as unknown[][];
  const headerIndex = matrix.findIndex((row) => row.filter((cell) => normalizePeriodCode(cell)).length >= 2);
  if (headerIndex < 0) return [];

  const header = matrix[headerIndex];
  const periodColumns = header
    .map((value, column) => ({ column, period: normalizePeriodCode(value) }))
    .filter((entry): entry is { column: number; period: NonNullable<typeof entry.period> } => entry.period !== null);
  const firstPeriodColumn = periodColumns[0]?.column;
  if (firstPeriodColumn === undefined) return [];

  const result: ParsedWorkbookRow[] = [];
  let targetSection = definition.sectionPolicy === 'NONE';

  for (let rowIndex = headerIndex + 1; rowIndex < matrix.length; rowIndex++) {
    const row = matrix[rowIndex];
    const sectionMarker = getToyotaSectionMarker(row, firstPeriodColumn);

    if (definition.sectionPolicy === 'TOYOTA') {
      if (/\btoyota\b/.test(sectionMarker)) targetSection = true;
      else if (/\bdaihatsu\b|\bhino\b|\btotal\b/.test(sectionMarker)) targetSection = false;
    } else if (definition.sectionPolicy === 'TOTAL') {
      if (/\btotal\b/.test(sectionMarker)) targetSection = true;
      else if (/\bhev\b|\bmhev\b|\bphev\b|\bfcev\b|\bbev\b/.test(sectionMarker)) targetSection = false;
    }

    if (!targetSection || !hasVisibleLabel(row, firstPeriodColumn)) continue;
    const rowLabel = sectionMarker;
    const regionCode = definition.rowKind === 'EXPORT' ? (/\btoyota\b/.test(rowLabel) ? 'JAPAN' : null) : mapToyotaRegion(rowLabel);
    if (!regionCode) continue;

    const nextRow = matrix[rowIndex + 1] ?? [];
    const hasYoyRow = !hasVisibleLabel(nextRow, firstPeriodColumn);

    for (const { column, period } of periodColumns) {
      const value = numericValue(row[column]);
      if (value === null) continue;

      const rawYoy = hasYoyRow ? numericValue(nextRow[column]) : null;
      const year = Number(period.periodCode.slice(0, 4));
      result.push({
        sheetName,
        sourceRow: rowIndex + 1,
        rawPayload: {
          measure_group: definition.measureGroup,
          region_code: regionCode,
          period_code: period.periodCode,
          period_grain: period.periodGrain,
          value,
          // Toyota's workbook stores YoY ratios as decimals (for example 0.077 = 7.7%).
          yoy_rate: rawYoy === null ? null : Number((rawYoy * 100).toFixed(6)),
          region_mapping_version: year <= 2021 ? 'PRE_2022_01' : 'POST_2022_01',
          source_column: String(header[column]),
          _parserMode: 'TOYOTA_INDONESIAN_MATRIX',
        },
      });
    }
  }

  return result;
}

function normalizeDetailLabel(label: string): string {
  return label.normalize('NFKC').replace(/\*+\d*$/, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function detailScopeSlug(label: string): string {
  return normalizeSheetName(label.replace(/\*+\d*$/, '')) || 'UNLABELLED';
}

function cleanCountryLabel(label: string): string {
  return label.replace(/\*+\d*$/, '').trim();
}

function parseToyotaDetailMatrix(
  sheetName: string,
  sheet: XLSX.WorkSheet,
  measureGroup: ToyotaMeasure
): ParsedWorkbookRow[] {
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true }) as unknown[][];
  const headerIndex = matrix.findIndex((row) => row.filter((cell) => normalizePeriodCode(cell)).length >= 2);
  if (headerIndex < 0) return [];

  const header = matrix[headerIndex];
  const periodColumns = header
    .map((value, column) => ({ column, period: normalizePeriodCode(value) }))
    .filter((entry): entry is { column: number; period: NonNullable<typeof entry.period> } => entry.period !== null);
  const periodColumnSet = new Set(periodColumns.map(({ column }) => column));
  const firstPeriodColumn = periodColumns[0]?.column;
  if (firstPeriodColumn === undefined) return [];

  const result: ParsedWorkbookRow[] = [];
  let activeRegionCode = 'OUTSIDE_JAPAN';

  for (let rowIndex = headerIndex + 1; rowIndex < matrix.length; rowIndex++) {
    const row = matrix[rowIndex];
    const labelCell = row
      .slice(0, firstPeriodColumn)
      .map((cell, column) => ({ cell, column }))
      .filter((entry): entry is { cell: string; column: number } => typeof entry.cell === 'string' && entry.cell.trim().length > 0)
      .at(-1);
    if (!labelCell) continue;

    const sourceLabel = labelCell.cell.trim();
    const label = normalizeDetailLabel(sourceLabel);
    const countryLabel = cleanCountryLabel(sourceLabel);
    const isTotal = label === 'total' || /^(penjualan|produksi) global$/.test(label);
    const isOutsideJapanTotal = /^(penjualan|produksi) di luar jepang$/.test(label);
    const detailRegionCode = TOYOTA_DETAIL_REGION_CODES[label];
    const isStandaloneCountry = label === 'jepang' || label === 'australia';
    const isOtherBucket = label === 'lainnya' || label.startsWith('gcc');
    const hasValues = periodColumns.some(({ column }) => numericValue(row[column]) !== null);
    if (!hasValues) continue;

    let regionCode: string;
    let scopeLabel: string;
    let countryName: string | null = null;
    let unmapped = false;

    if (isTotal) {
      regionCode = measureGroup === 'EXPORTS' ? 'GLOBAL' : 'GLOBAL';
      scopeLabel = 'DETAIL_TOTAL:GLOBAL';
    } else if (isOutsideJapanTotal) {
      regionCode = 'OUTSIDE_JAPAN';
      activeRegionCode = regionCode;
      scopeLabel = 'DETAIL_TOTAL:OUTSIDE_JAPAN';
    } else if (detailRegionCode) {
      activeRegionCode = detailRegionCode;
      regionCode = detailRegionCode;
      scopeLabel = `DETAIL_REGION:${detailRegionCode}`;
    } else if (isStandaloneCountry) {
      regionCode = label === 'jepang' ? 'JAPAN' : 'OCEANIA';
      activeRegionCode = regionCode;
      countryName = countryLabel;
      scopeLabel = `DETAIL_COUNTRY:${regionCode}:${detailScopeSlug(sourceLabel)}`;
    } else if (label === 'lainnya' && labelCell.column < 2) {
      regionCode = 'OTHER';
      scopeLabel = `DETAIL_OTHER:${detailScopeSlug(sourceLabel)}`;
    } else if (labelCell.column >= 2 && isOtherBucket) {
      regionCode = activeRegionCode;
      scopeLabel = `DETAIL_OTHER:${activeRegionCode}:${detailScopeSlug(sourceLabel)}`;
    } else if (labelCell.column >= 2) {
      regionCode = activeRegionCode;
      countryName = countryLabel;
      scopeLabel = `DETAIL_COUNTRY:${activeRegionCode}:${detailScopeSlug(sourceLabel)}`;
    } else {
      regionCode = activeRegionCode;
      scopeLabel = `DETAIL_UNMAPPED:${detailScopeSlug(sourceLabel)}`;
      unmapped = true;
    }

    for (const { column, period } of periodColumns) {
      const value = numericValue(row[column]);
      if (value === null) continue;

      const hasCompanionPeriodColumn = periodColumnSet.has(column + 1);
      const rawYoy = hasCompanionPeriodColumn ? null : numericValue(row[column + 1]);
      const year = Number(period.periodCode.slice(0, 4));
      result.push({
        sheetName,
        sourceRow: rowIndex + 1,
        rawPayload: {
          measure_group: measureGroup,
          region_code: regionCode,
          scope_label: scopeLabel,
          country_name: countryName,
          period_code: period.periodCode,
          period_grain: period.periodGrain,
          value,
          yoy_rate: rawYoy === null ? null : Number((rawYoy * 100).toFixed(6)),
          region_mapping_version: year <= 2021 ? 'PRE_2022_01' : 'POST_2022_01',
          source_column: String(header[column]),
          ...(unmapped ? { detail_label: sourceLabel, _parserMode: 'TOYOTA_DETAIL_UNMAPPED' } : { _parserMode: 'TOYOTA_DETAIL_MATRIX' }),
        },
      });
    }
  }

  return result;
}

export function extractWorkbookNotes(workbook: XLSX.WorkBook): Array<{ sheetName: string; sourceRow: number; text: string }> {
  const notes: Array<{ sheetName: string; sourceRow: number; text: string }> = [];

  for (const sheetName of workbook.SheetNames) {
    if (!['CATATAN', 'NOTES'].includes(normalizeSheetName(sheetName))) continue;
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: null, raw: true }) as unknown[][];
    rows.forEach((row, index) => {
      const text = row
        .filter((cell) => cell !== null && cell !== undefined && String(cell).trim() !== '')
        .map((cell) => String(cell).trim())
        .join(' ');
      if (text) notes.push({ sheetName, sourceRow: index + 1, text });
    });
  }

  return notes;
}

function parseLegacyToyotaMatrix(
  sheetName: string,
  rows: Record<string, unknown>[],
  measure: { measureGroup: ToyotaMeasure; defaultRegion: string }
): ParsedWorkbookRow[] {
  const result: ParsedWorkbookRow[] = [];
  rows.forEach((row, index) => {
    const periodKey = Object.keys(row).find((key) => /period|year|month|date/i.test(key));
    const period = periodKey ? normalizePeriodCode(row[periodKey]) : null;
    if (!period) {
      result.push({ sheetName, sourceRow: index + 2, rawPayload: { ...row, _parserMode: 'TOYOTA_MATRIX_UNMAPPED' } });
      return;
    }

    for (const [columnName, rawValue] of Object.entries(row)) {
      if (columnName === periodKey) continue;
      const regionCode = columnName.trim().toUpperCase().replace(/\s+/g, '_');
      if (!['GLOBAL', 'JAPAN', 'OUTSIDE_JAPAN', 'NORTH_AMERICA', 'EUROPE', 'ASIA', 'CHINA'].includes(regionCode)) continue;
      const year = Number(period.periodCode.slice(0, 4));
      result.push({
        sheetName,
        sourceRow: index + 2,
        rawPayload: {
          measure_group: measure.measureGroup,
          region_code: regionCode || measure.defaultRegion,
          period_code: period.periodCode,
          period_grain: period.periodGrain,
          value: rawValue,
          yoy_rate: null,
          region_mapping_version: year <= 2021 ? 'PRE_2022_01' : 'POST_2022_01',
          source_column: columnName,
          _parserMode: 'TOYOTA_LEGACY_MATRIX',
        },
      });
    }
  });
  return result;
}

export function extractWorkbookRows(workbook: XLSX.WorkBook, sourceType: string): ParsedWorkbookRow[] {
  const results: ParsedWorkbookRow[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const normalizedSheetName = normalizeSheetName(sheetName);
    const flatRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: null });
    const sampleKeys = flatRows.length ? Object.keys(flatRows[0]).map((key) => key.trim().toLowerCase()) : [];
    const isFlatImport = sampleKeys.some((key) => ['period_code', 'period'].includes(key)) && sampleKeys.includes('value');

    if (sourceType === 'TOYOTA_MONTHLY_RESULTS') {
      const definition = TOYOTA_SHEET_DEFINITIONS[normalizedSheetName];
      if (definition) {
        const parsed = parseToyotaMatrix(sheetName, sheet, definition);
        if (parsed.length > 0) {
          results.push(...parsed);
          continue;
        }
      }

      const detailDefinition = TOYOTA_DETAIL_SHEET_DEFINITIONS[normalizedSheetName];
      if (detailDefinition) {
        results.push(...parseToyotaDetailMatrix(sheetName, sheet, detailDefinition.measureGroup));
        continue;
      }

      if (isFlatImport) {
        flatRows.forEach((row, index) => results.push({ sheetName, sourceRow: index + 2, rawPayload: row }));
        continue;
      }

      const legacyMeasure = LEGACY_TOYOTA_SHEET_MAP[normalizedSheetName];
      if (legacyMeasure) {
        results.push(...parseLegacyToyotaMatrix(sheetName, flatRows, legacyMeasure));
      }
      // Non-data tabs remain outside the fact parser; Notes are extracted separately as metadata.
      continue;
    }

    flatRows.forEach((row, index) => results.push({ sheetName, sourceRow: index + 2, rawPayload: row }));
  }

  return results;
}
