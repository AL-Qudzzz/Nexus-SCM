import * as XLSX from 'xlsx';
import type { ParsedWorkbookRow } from './toyotaWorkbookParser.ts';

type OicaPeriodColumn = {
  column: number;
  year: number;
  quarter: string;
};

function textValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function numericValue(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || /^(n\/a|[-–—]+)$/i.test(trimmed)) return null;
  const parsed = Number(trimmed.replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function parseOicaMatrix(sheetName: string, sheet: XLSX.WorkSheet): ParsedWorkbookRow[] | null {
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true }) as unknown[][];
  const headerIndex = matrix.findIndex((row) => {
    const labels = row.map((cell) => textValue(cell).toUpperCase());
    return ['SATUAN', 'UNITS', 'UNIT', 'COUNTRY', 'COUNTRY/REGION'].includes(labels[0]) && labels.some((label) => /^YTD\s+\d{4}$/.test(label));
  });
  if (headerIndex < 0) return null;

  const header = matrix[headerIndex];
  const periodRow = matrix[headerIndex + 1] ?? [];
  const periodColumns: OicaPeriodColumn[] = [];
  let variationColumn: { column: number; currentYear: number; comparisonYear: number } | null = null;

  for (let column = 0; column < header.length; column++) {
    const label = textValue(header[column]).toUpperCase().replace(/\s+/g, ' ');
    const periodMatch = label.match(/^YTD\s+(\d{4})$/);
    if (periodMatch) {
      const quarter = textValue(periodRow[column]).toUpperCase();
      if (/^Q[1-4]$/.test(quarter)) {
        periodColumns.push({ column, year: Number(periodMatch[1]), quarter });
      }
      continue;
    }

    const variationMatch = label.match(/^(?:PERUBAHAN|VARIATION|CHANGE|VAR\.?)\s+(\d{4})\s*\/\s*(\d{4})$/);
    if (variationMatch) {
      variationColumn = {
        column,
        currentYear: Number(variationMatch[1]),
        comparisonYear: Number(variationMatch[2]),
      };
    }
  }

  if (periodColumns.length < 2) return null;
  const sourceAgencyColumn = header.findIndex((cell) => ['SUMBER', 'SOURCE', 'SOURCES'].includes(textValue(cell).toUpperCase()));

  const rows: ParsedWorkbookRow[] = [];
  for (let rowIndex = headerIndex + 2; rowIndex < matrix.length; rowIndex++) {
    const row = matrix[rowIndex] ?? [];
    if (row.every((cell) => cell === null || cell === undefined || cell === '')) break;

    const countryOrRegion = textValue(row[0]);
    if (!countryOrRegion) continue;

    const sourceAgency = sourceAgencyColumn >= 0 ? textValue(row[sourceAgencyColumn]) : '';
    for (const period of periodColumns) {
      const value = numericValue(row[period.column]);
      if (value === null) continue;

      const comparison = variationColumn && period.year === variationColumn.currentYear
        ? numericValue(row[variationColumn.column])
        : null;
      const sourceColumns = [
        `YTD ${period.year} ${period.quarter} (${XLSX.utils.encode_col(period.column)})`,
      ];
      if (comparison !== null && variationColumn) {
        sourceColumns.push(
          `PERUBAHAN ${variationColumn.currentYear}/${variationColumn.comparisonYear} (${XLSX.utils.encode_col(variationColumn.column)})`
        );
      }
      if (sourceAgency) sourceColumns.push(`source agency ${sourceAgency} (${XLSX.utils.encode_col(sourceAgencyColumn)})`);

      rows.push({
        sheetName,
        sourceRow: rowIndex + 1,
        rawPayload: {
          country_or_region: countryOrRegion,
          vehicle_category: 'All Vehicles',
          period_label: `YTD ${period.year} ${period.quarter}`,
          ytd_value: value,
          // The OICA sheet stores changes as ratios, while the app displays percentage points.
          variation_pct: comparison === null ? null : Number((comparison * 100).toFixed(6)),
          source_column_reference: sourceColumns.join('; '),
          _parserMode: 'OICA_INDONESIAN_MATRIX',
        },
      });
    }
  }

  return rows;
}

export function extractOicaWorkbookRows(workbook: XLSX.WorkBook): ParsedWorkbookRow[] {
  const results: ParsedWorkbookRow[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const matrixRows = parseOicaMatrix(sheetName, sheet);
    if (matrixRows !== null) {
      results.push(...matrixRows);
      continue;
    }

    const flatRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: null });
    flatRows.forEach((row, index) => results.push({ sheetName, sourceRow: index + 2, rawPayload: row }));
  }

  return results;
}
