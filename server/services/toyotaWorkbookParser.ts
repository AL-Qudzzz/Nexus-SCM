import * as XLSX from 'xlsx';

export interface ParsedWorkbookRow {
  sheetName: string;
  sourceRow: number;
  rawPayload: Record<string, unknown>;
}

const TOYOTA_SHEET_MEASURE_MAP: Record<
  string,
  { measureGroup: 'SALES' | 'PRODUCTION' | 'EXPORTS' | 'ELECTRIFIED_SALES' | 'LEXUS_SALES'; defaultRegion: string }
> = {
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

const REGION_HEADER_ALIASES: Record<string, string> = {
  GLOBAL: 'GLOBAL',
  WORLD: 'GLOBAL',
  TOTAL: 'GLOBAL',
  JAPAN: 'JAPAN',
  DOMESTIC: 'JAPAN',
  OUTSIDE_JAPAN: 'OUTSIDE_JAPAN',
  OVERSEAS: 'OUTSIDE_JAPAN',
  NORTH_AMERICA: 'NORTH_AMERICA',
  'NORTH AMERICA': 'NORTH_AMERICA',
  NA: 'NORTH_AMERICA',
  EUROPE: 'EUROPE',
  EU: 'EUROPE',
  ASIA: 'ASIA',
  CHINA: 'CHINA',
};

function normalizePeriodCode(raw: unknown): { periodCode: string; periodGrain: 'ANNUAL' | 'MONTHLY' } | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (/^\d{4}$/.test(s)) return { periodCode: s, periodGrain: 'ANNUAL' };
  if (/^\d{4}-\d{2}$/.test(s)) return { periodCode: s, periodGrain: 'MONTHLY' };
  const slashMatch = s.match(/^(\d{4})\/(\d{1,2})$/);
  if (slashMatch) {
    return { periodCode: `${slashMatch[1]}-${slashMatch[2].padStart(2, '0')}`, periodGrain: 'MONTHLY' };
  }
  const monthNames: Record<string, string> = {
    JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06',
    JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12',
  };
  const mMatch = s.toUpperCase().match(/^([A-Z]{3})[- ](\d{4})$/);
  if (mMatch && monthNames[mMatch[1]]) {
    return { periodCode: `${mMatch[2]}-${monthNames[mMatch[1]]}`, periodGrain: 'MONTHLY' };
  }
  return null;
}

export function extractWorkbookRows(workbook: XLSX.WorkBook, sourceType: string): ParsedWorkbookRow[] {
  const results: ParsedWorkbookRow[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: null });
    const upperSheet = sheetName.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_');
    const sheetHint = TOYOTA_SHEET_MEASURE_MAP[upperSheet];

    if (sourceType === 'TOYOTA_MONTHLY_RESULTS' && jsonRows.length > 0) {
      const sampleKeys = Object.keys(jsonRows[0]).map((k) => k.trim());
      const hasFlatShape =
        sampleKeys.some((k) => k.toLowerCase() === 'period_code' || k.toLowerCase() === 'period') &&
        sampleKeys.some((k) => k.toLowerCase() === 'value');

      if (!hasFlatShape && sheetHint) {
        // Multi-sheet Toyota matrix layout: period column + regional/measure columns + optional YoY row/cols
        jsonRows.forEach((row, idx) => {
          const periodKey = Object.keys(row).find((k) => /period|year|month|date/i.test(k));
          const parsedPeriod = periodKey ? normalizePeriodCode(row[periodKey]) : null;
          if (!parsedPeriod) {
            results.push({
              sheetName,
              sourceRow: idx + 2,
              rawPayload: { ...row, _parserMode: 'TOYOTA_MATRIX_UNMAPPED' },
            });
            return;
          }

          for (const [colName, colVal] of Object.entries(row)) {
            if (colName === periodKey) continue;
            const normCol = colName.trim().toUpperCase().replace(/\s+/g, '_');
            if (normCol.includes('YOY') || normCol.includes('PCT') || normCol.includes('CHANGE')) continue;
            const mappedRegion = REGION_HEADER_ALIASES[normCol] || REGION_HEADER_ALIASES[colName.trim().toUpperCase()];
            if (!mappedRegion) continue;
            const yoyCol = Object.keys(row).find((k) =>
              k.toUpperCase().includes(normCol) && (k.toUpperCase().includes('YOY') || k.toUpperCase().includes('%'))
            );
            const regionMappingVersion =
              parsedPeriod.periodCode <= '2021-12' || (parsedPeriod.periodGrain === 'ANNUAL' && Number(parsedPeriod.periodCode) <= 2021)
                ? 'PRE_2022_01'
                : 'POST_2022_01';

            results.push({
              sheetName,
              sourceRow: idx + 2,
              rawPayload: {
                measure_group: sheetHint.measureGroup,
                region_code: mappedRegion,
                period_code: parsedPeriod.periodCode,
                period_grain: parsedPeriod.periodGrain,
                value: colVal,
                yoy_rate: yoyCol ? row[yoyCol] : null,
                region_mapping_version: regionMappingVersion,
                source_column: colName,
                _parserMode: 'TOYOTA_MATRIX',
              },
            });
          }
        });
        continue;
      }
    }

    jsonRows.forEach((r, idx) => {
      results.push({
        sheetName,
        sourceRow: idx + 2,
        rawPayload: r,
      });
    });
  }

  return results;
}
