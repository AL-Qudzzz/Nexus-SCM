import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import * as XLSX from 'xlsx';
import type { AuthUser } from './authService.ts';
import { AppError, newId, nowIso, sanitizeCsvCell, sha256 } from './helpers.ts';
import { recordAuditLog } from './workflowService.ts';
import { enqueueBackgroundJob } from './workerService.ts';
import { hashPassword } from '../db/seed.ts';
import { withTransaction } from '../db/connection.ts';

export function getPublicHomeSummary(db: DatabaseSync) {
  const latestGlobalSales = db
    .prepare(
      `SELECT period_code, value, yoy_rate, source_document_code
       FROM public_supply_facts
       WHERE data_status = 'REAL_PUBLIC' AND measure_group = 'SALES' AND region_code = 'GLOBAL' AND period_grain = 'MONTHLY'
       ORDER BY period_code DESC LIMIT 1`
    )
    .get();
  const latestGlobalProd = db
    .prepare(
      `SELECT period_code, value, yoy_rate, source_document_code
       FROM public_supply_facts
       WHERE data_status = 'REAL_PUBLIC' AND measure_group = 'PRODUCTION' AND region_code = 'GLOBAL' AND period_grain = 'MONTHLY'
       ORDER BY period_code DESC LIMIT 1`
    )
    .get();
  const latestExports = db
    .prepare(
      `SELECT period_code, value, yoy_rate, source_document_code
       FROM public_supply_facts
       WHERE data_status = 'REAL_PUBLIC' AND measure_group = 'EXPORTS' AND region_code = 'GLOBAL' AND period_grain = 'MONTHLY'
       ORDER BY period_code DESC LIMIT 1`
    )
    .get();
  const supplierAgg = db
    .prepare("SELECT fiscal_year, supplier_count, category FROM public_supplier_aggregates WHERE fiscal_year = 'FY2025' LIMIT 1")
    .get();
  const sourceDocuments = db.prepare('SELECT source_document_id, document_code, title, source_type, publication_period, data_status, notes FROM source_documents ORDER BY document_code ASC').all();

  return {
    latestGlobalSales,
    latestGlobalProd,
    latestExports,
    supplierAgg,
    sourceDocuments,
  };
}

export function getWorkspaceOverview(db: DatabaseSync, user: AuthUser) {
  const latestSales = db
    .prepare(
      `SELECT period_code, value, yoy_rate FROM public_supply_facts
       WHERE data_status = 'REAL_PUBLIC' AND measure_group = 'SALES' AND region_code = 'GLOBAL' AND period_grain = 'MONTHLY'
       ORDER BY period_code DESC LIMIT 1`
    )
    .get();
  const latestProd = db
    .prepare(
      `SELECT period_code, value, yoy_rate FROM public_supply_facts
       WHERE data_status = 'REAL_PUBLIC' AND measure_group = 'PRODUCTION' AND region_code = 'GLOBAL' AND period_grain = 'MONTHLY'
       ORDER BY period_code DESC LIMIT 1`
    )
    .get();

  const pendingApprovals = db.prepare("SELECT COUNT(*) as cnt FROM approvals WHERE status = 'PENDING'").get() as { cnt: number };
  const openAlerts = db.prepare("SELECT COUNT(*) as cnt FROM stock_alerts WHERE status = 'OPEN'").get() as { cnt: number };
  const activeShipments = db
    .prepare("SELECT COUNT(*) as cnt FROM shipments_demo WHERE status IN ('READY','DISPATCHED','IN_TRANSIT','PARTIALLY_DELIVERED','EXCEPTION')")
    .get() as { cnt: number };
  const openShortages = db
    .prepare("SELECT COUNT(*) as cnt FROM material_requirements WHERE status = 'SHORTAGE' AND linked_pr_id IS NULL")
    .get() as { cnt: number };

  const recentAudit = db
    .prepare('SELECT audit_id, actor_email, action, entity_type, entity_id, occurred_at FROM audit_logs ORDER BY occurred_at DESC LIMIT 8')
    .all();

  const attentionQueue = db
    .prepare(
      `SELECT approval_id as id, entity_type as type, entity_number as reference, status, submitted_at as timestamp, '/app/approvals' as targetRoute
       FROM approvals WHERE status = 'PENDING'
       UNION ALL
       SELECT alert_id as id, 'STOCK_ALERT' as type, item_code as reference, severity as status, created_at as timestamp, '/app/inventory/alerts' as targetRoute
       FROM stock_alerts WHERE status = 'OPEN'
       ORDER BY timestamp DESC LIMIT 10`
    )
    .all();

  const demandPlanCount = (db.prepare('SELECT COUNT(*) as cnt FROM demand_plans').get() as { cnt: number }).cnt;
  const poCount = (db.prepare('SELECT COUNT(*) as cnt FROM purchase_orders').get() as { cnt: number }).cnt;
  const mfgCount = (db.prepare('SELECT COUNT(*) as cnt FROM production_orders').get() as { cnt: number }).cnt;
  const balCount = (db.prepare('SELECT COUNT(*) as cnt FROM inventory_balances').get() as { cnt: number }).cnt;
  const shpCount = (db.prepare('SELECT COUNT(*) as cnt FROM shipments_demo').get() as { cnt: number }).cnt;

  return {
    roleCode: user.roleCode,
    kpis: {
      latestGlobalSales: latestSales,
      latestGlobalProduction: latestProd,
      pendingApprovals: pendingApprovals.cnt,
      openStockAlerts: openAlerts.cnt,
      activeShipments: activeShipments.cnt,
      unlinkedMrpShortages: openShortages.cnt,
    },
    moduleCounts: {
      demandPlans: demandPlanCount,
      purchaseOrders: poCount,
      productionOrders: mfgCount,
      inventoryBalances: balCount,
      shipments: shpCount,
    },
    attentionQueue,
    recentAudit,
  };
}

export function getExecutiveReportData(db: DatabaseSync) {
  const toyotaMonthly = db
    .prepare(
      `SELECT period_code, measure_group, region_code, value, yoy_rate, source_document_code
       FROM public_supply_facts
       WHERE data_status = 'REAL_PUBLIC' AND period_grain = 'MONTHLY' AND region_code = 'GLOBAL'
       ORDER BY period_code ASC`
    )
    .all();

  const toyotaAnnual = db
    .prepare(
      `SELECT period_code, measure_group, region_code, value, yoy_rate, region_mapping_version, source_document_code
       FROM public_supply_facts
       WHERE data_status = 'REAL_PUBLIC' AND period_grain = 'ANNUAL' AND region_code = 'GLOBAL'
       ORDER BY period_code ASC`
    )
    .all();

  const oicaBenchmarks = db
    .prepare(
      `SELECT * FROM industry_production_benchmarks WHERE data_status = 'INDUSTRY_CONTEXT' AND is_synthetic = 0 ORDER BY period_label DESC, country_or_region ASC`
    )
    .all();

  const supplierAggregates = db.prepare('SELECT * FROM public_supplier_aggregates ORDER BY fiscal_year DESC').all();

  return {
    toyotaMonthly,
    toyotaAnnual,
    oicaBenchmarks,
    supplierAggregates,
    isolationNotice:
      'OICA world vehicle production benchmarks (INDUSTRY_CONTEXT) are strictly isolated from Toyota public actuals (REAL_PUBLIC) and synthetic operational counts (SYNTHETIC).',
  };
}

export function buildDatasetExport(
  db: DatabaseSync,
  params: { dataset: string; format: 'csv' | 'json'; actor: AuthUser; requestId: string }
) {
  let rows: Record<string, unknown>[] = [];
  let provenance = 'SYNTHETIC';
  let sourceRef = 'SCM Nexus Operational Store';

  if (params.dataset === 'public_sales') {
    rows = db.prepare("SELECT * FROM public_supply_facts WHERE data_status = 'REAL_PUBLIC' ORDER BY period_grain, period_code").all() as Record<string, unknown>[];
    provenance = 'REAL_PUBLIC';
    sourceRef = 'TS202609';
  } else if (params.dataset === 'oica_benchmark') {
    rows = db.prepare("SELECT * FROM industry_production_benchmarks WHERE data_status = 'INDUSTRY_CONTEXT'").all() as Record<string, unknown>[];
    provenance = 'INDUSTRY_CONTEXT';
    sourceRef = 'OICA26';
  } else if (params.dataset === 'inventory_ledger') {
    rows = db.prepare('SELECT * FROM inventory_movements ORDER BY occurred_at DESC').all() as Record<string, unknown>[];
    provenance = 'SYNTHETIC';
    sourceRef = 'Operational Stock Ledger';
  } else if (params.dataset === 'shipments') {
    rows = db.prepare('SELECT * FROM shipments_demo ORDER BY created_at DESC').all() as Record<string, unknown>[];
    provenance = 'SYNTHETIC';
    sourceRef = 'Operational Logistics';
  } else if (params.dataset === 'audit_logs') {
    if (!params.actor.permissions.includes('audit.read')) {
      throw new AppError(403, 'FORBIDDEN', 'Role lacks audit.read permission.');
    }
    rows = db.prepare('SELECT * FROM audit_logs ORDER BY occurred_at DESC LIMIT 500').all() as Record<string, unknown>[];
    provenance = 'GOVERNANCE';
  } else {
    throw new AppError(400, 'INVALID_DATASET', `Unknown export dataset: ${params.dataset}`);
  }

  recordAuditLog(db, {
    actorId: params.actor.userId,
    actorEmail: params.actor.email,
    action: 'REPORT_EXPORTED',
    entityType: 'REPORT_EXPORT',
    entityId: params.dataset,
    after: { format: params.format, rowCount: rows.length, provenance },
    requestId: params.requestId,
  });

  if (params.format === 'json') {
    return {
      contentType: 'application/json',
      filename: `${params.dataset}_${nowIso().slice(0, 10)}.json`,
      body: JSON.stringify(
        {
          metadata: {
            dataset: params.dataset,
            provenance,
            sourceReference: sourceRef,
            exportedBy: params.actor.email,
            exportedAt: nowIso(),
            disclaimer: 'Public actuals (REAL_PUBLIC), OICA benchmarks (INDUSTRY_CONTEXT), and demo workflows (SYNTHETIC) remain separated.',
          },
          rows,
        },
        null,
        2
      ),
    };
  }

  const headers = rows.length ? Object.keys(rows[0]) : ['empty'];
  const metadataHeader = [
    `# Dataset: ${params.dataset}`,
    `# Provenance: ${provenance}`,
    `# Source: ${sourceRef}`,
    `# ExportedBy: ${params.actor.email}`,
    `# ExportedAt: ${nowIso()}`,
  ].join('\n');
  const csvLines = [
    metadataHeader,
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((row) => headers.map((h) => sanitizeCsvCell(row[h])).join(',')),
  ];
  return {
    contentType: 'text/csv; charset=utf-8',
    filename: `${params.dataset}_${nowIso().slice(0, 10)}.csv`,
    body: csvLines.join('\n'),
  };
}

export function listDataGovernance(db: DatabaseSync) {
  const sourceDocuments = db.prepare('SELECT * FROM source_documents ORDER BY document_code ASC').all();
  const importBatches = db
    .prepare(
      `SELECT ib.*, u.display_name as uploaded_by_name
       FROM import_batches ib
       LEFT JOIN users u ON u.user_id = ib.uploaded_by
       ORDER BY ib.started_at DESC`
    )
    .all();
  const qualityIssues = db
    .prepare('SELECT * FROM data_quality_issues ORDER BY CASE resolution_status WHEN \'OPEN\' THEN 0 ELSE 1 END, created_at DESC')
    .all();
  const reconciliations = db.prepare('SELECT * FROM snapshot_reconciliations ORDER BY created_at DESC').all();
  const parameters = db.prepare('SELECT * FROM parameter_catalog ORDER BY category ASC, parameter_code ASC').all();
  const lineage = db.prepare('SELECT * FROM data_lineage ORDER BY created_at DESC LIMIT 200').all();
  return { sourceDocuments, importBatches, qualityIssues, reconciliations, parameters, lineage };
}

export function stageAndParseWorkbook(
  db: DatabaseSync,
  params: {
    fileName: string;
    fileBuffer: Buffer;
    sourceType: 'TOYOTA_MONTHLY_RESULTS' | 'OICA_BENCHMARK' | 'PARAMETER_UPDATE';
    sourceDocumentCode?: string;
    uploadDir: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  const ext = path.extname(params.fileName).toLowerCase();
  if (!['.xlsx', '.xls', '.csv'].includes(ext)) {
    throw new AppError(400, 'INVALID_FILE_TYPE', 'Only .xlsx, .xls, and .csv files are allowed.');
  }
  const safeBase = path.basename(params.fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
  const baseDir = path.resolve(params.uploadDir);
  fs.mkdirSync(baseDir, { recursive: true });
  const batchId = newId('BATCH');
  const destPath = path.resolve(baseDir, `${batchId}_${safeBase}`);
  if (!destPath.startsWith(baseDir + path.sep)) {
    throw new AppError(400, 'INVALID_PATH', 'Invalid upload destination.');
  }
  fs.writeFileSync(destPath, params.fileBuffer);

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(params.fileBuffer, { type: 'buffer' });
  } catch {
    throw new AppError(400, 'PARSE_ERROR', 'Unable to parse spreadsheet workbook.');
  }

  const checksum = `sha256:${sha256(params.fileBuffer)}`;
  const now = nowIso();
  const sheets = workbook.SheetNames;

  return withTransaction(db, () => {
    const doc = params.sourceDocumentCode
      ? (db.prepare('SELECT source_document_id FROM source_documents WHERE document_code = ?').get(params.sourceDocumentCode) as
          | { source_document_id: string }
          | undefined)
      : undefined;

    db.prepare(
      `INSERT INTO import_batches (batch_id, source_document_id, source_type, file_name, storage_key, checksum, status, uploaded_by, started_at, row_count, sheets_json, notes_metadata)
       VALUES (?, ?, ?, ?, ?, ?, 'STAGED', ?, ?, 0, ?, ?)`
    ).run(batchId, doc?.source_document_id ?? null, params.sourceType, safeBase, path.basename(destPath), checksum, params.actor.userId, now, JSON.stringify(sheets), `Uploaded ${sheets.length} sheet(s)`);

    let totalRows = 0;
    const insRow = db.prepare(
      `INSERT INTO import_rows (import_row_id, batch_id, sheet_name, source_row, raw_payload_json, normalized_payload_json, validation_status)
       VALUES (?, ?, ?, ?, ?, NULL, 'PENDING')`
    );

    for (const sheetName of sheets) {
      const sheet = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: null });
      rows.forEach((r, idx) => {
        totalRows++;
        insRow.run(newId('IROW'), batchId, sheetName, idx + 2, JSON.stringify(r));
      });
    }

    db.prepare('UPDATE import_batches SET row_count = ? WHERE batch_id = ?').run(totalRows, batchId);

    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'IMPORT_BATCH_STAGED',
      entityType: 'IMPORT_BATCH',
      entityId: batchId,
      after: { fileName: safeBase, rowCount: totalRows, sheets },
      requestId: params.requestId,
    });

    return getImportBatchDetail(db, batchId);
  });
}

export function validateImportBatch(db: DatabaseSync, batchId: string, actor: AuthUser, requestId: string) {
  return enqueueBackgroundJob(db, {
    jobType: 'IMPORT_VALIDATION',
    actorId: actor.userId,
    requestRef: batchId,
    runSync: true,
    handler: () => {
      return withTransaction(db, () => {
        const batch = db.prepare('SELECT * FROM import_batches WHERE batch_id = ?').get(batchId) as
          | { batch_id: string; source_type: string; status: string }
          | undefined;
        if (!batch) throw new AppError(404, 'NOT_FOUND', 'Import batch not found.');

        const rows = db.prepare('SELECT * FROM import_rows WHERE batch_id = ? ORDER BY source_row ASC').all(batchId) as {
          import_row_id: string;
          sheet_name: string;
          source_row: number;
          raw_payload_json: string;
        }[];

        db.prepare('DELETE FROM data_quality_issues WHERE batch_id = ?').run(batchId);
        let accepted = 0;
        let rejected = 0;
        let dup = 0;
        const seenKeys = new Set<string>();
        const now = nowIso();

        const updRow = db.prepare('UPDATE import_rows SET normalized_payload_json = ?, validation_status = ? WHERE import_row_id = ?');
        const insIssue = db.prepare(
          `INSERT INTO data_quality_issues (issue_id, batch_id, row_reference, field_name, issue_code, severity, message, resolution_status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)`
        );

        for (const r of rows) {
          const payload = JSON.parse(r.raw_payload_json) as Record<string, unknown>;
          const rowRef = `${r.sheet_name}!R${r.source_row}`;

          if (batch.source_type === 'OICA_BENCHMARK') {
            const country = String(payload.country_or_region ?? payload.country ?? '').trim();
            const period = String(payload.period_label ?? payload.period ?? '').trim();
            const valRaw = payload.ytd_value ?? payload.value;
            const val = valRaw === null || valRaw === undefined || valRaw === '' ? null : Number(valRaw);

            if (!country || !period || val === null || !Number.isFinite(val)) {
              rejected++;
              updRow.run(null, 'REJECTED', r.import_row_id);
              insIssue.run(newId('DQI'), batchId, rowRef, 'country_or_region/period_label/ytd_value', 'MISSING_REQUIRED', 'ERROR', 'OICA row requires country_or_region, period_label, and numeric ytd_value.', now);
              continue;
            }
            const key = `${country}|${period}`;
            if (seenKeys.has(key)) {
              dup++;
              updRow.run(null, 'DUPLICATE_SKIPPED', r.import_row_id);
              continue;
            }
            seenKeys.add(key);
            accepted++;
            updRow.run(
              JSON.stringify({
                country_or_region: country,
                vehicle_category: String(payload.vehicle_category ?? 'All Vehicles'),
                period_label: period,
                ytd_value: val,
                variation_pct: payload.variation_pct !== undefined && payload.variation_pct !== null ? Number(payload.variation_pct) : null,
              }),
              'ACCEPTED',
              r.import_row_id
            );
          } else {
            const measure = String(payload.measure_group ?? payload.measure ?? 'SALES').toUpperCase();
            const region = String(payload.region_code ?? payload.region ?? 'GLOBAL').toUpperCase();
            const period = String(payload.period_code ?? payload.period ?? '').trim();
            const grain = /^\d{4}-\d{2}$/.test(period) ? 'MONTHLY' : /^\d{4}$/.test(period) ? 'ANNUAL' : null;
            const valRaw = payload.value;
            const val = valRaw === null || valRaw === undefined || valRaw === '' ? null : Number(valRaw);

            if (!grain || val === null || !Number.isFinite(val) || val < 0) {
              rejected++;
              updRow.run(null, 'REJECTED', r.import_row_id);
              insIssue.run(newId('DQI'), batchId, rowRef, 'period_code/value', 'INVALID_FACT_ROW', 'ERROR', 'Expected valid period_code (YYYY or YYYY-MM) and non-negative numeric value.', now);
              continue;
            }
            const key = `${measure}|${region}|${period}|${grain}`;
            if (seenKeys.has(key)) {
              dup++;
              updRow.run(null, 'DUPLICATE_SKIPPED', r.import_row_id);
              continue;
            }
            seenKeys.add(key);
            accepted++;
            updRow.run(
              JSON.stringify({
                measure_group: measure,
                region_code: region,
                period_code: period,
                period_grain: grain,
                value: val,
                yoy_rate: payload.yoy_rate !== undefined && payload.yoy_rate !== null ? Number(payload.yoy_rate) : null,
              }),
              'ACCEPTED',
              r.import_row_id
            );
          }
        }

        const nextStatus = accepted > 0 && rejected === 0 ? 'VALIDATED' : accepted > 0 ? 'VALIDATED' : 'VALIDATION_FAILED';
        db.prepare(
          'UPDATE import_batches SET status = ?, accepted_count = ?, rejected_count = ?, duplicate_count = ?, completed_at = ? WHERE batch_id = ?'
        ).run(nextStatus, accepted, rejected, dup, now, batchId);

        recordAuditLog(db, {
          actorId: actor.userId,
          actorEmail: actor.email,
          action: 'IMPORT_BATCH_VALIDATED',
          entityType: 'IMPORT_BATCH',
          entityId: batchId,
          after: { status: nextStatus, accepted, rejected, duplicate: dup },
          requestId,
        });

        return getImportBatchDetail(db, batchId);
      });
    },
  });
}

export function publishImportBatch(db: DatabaseSync, batchId: string, actor: AuthUser, requestId: string) {
  return withTransaction(db, () => {
    const batch = db.prepare('SELECT * FROM import_batches WHERE batch_id = ?').get(batchId) as
      | { batch_id: string; source_type: string; file_name: string; status: string }
      | undefined;
    if (!batch) throw new AppError(404, 'NOT_FOUND', 'Import batch not found.');
    if (batch.status !== 'VALIDATED') {
      throw new AppError(409, 'INVALID_STATE', 'Only VALIDATED import batches can be published.');
    }

    const acceptedRows = db
      .prepare("SELECT * FROM import_rows WHERE batch_id = ? AND validation_status = 'ACCEPTED'")
      .all(batchId) as { import_row_id: string; sheet_name: string; source_row: number; normalized_payload_json: string }[];

    const now = nowIso();
    let publishedCount = 0;

    if (batch.source_type === 'OICA_BENCHMARK') {
      const upsert = db.prepare(
        `INSERT INTO industry_production_benchmarks (benchmark_id, country_or_region, vehicle_category, period_label, ytd_value, variation_pct, unit, source_document_code, source_sheet, source_row_ref, import_batch_id, data_status, is_synthetic)
         VALUES (?, ?, ?, ?, ?, ?, 'vehicles', 'OICA26', ?, ?, ?, 'INDUSTRY_CONTEXT', 0)
         ON CONFLICT(country_or_region, vehicle_category, period_label, source_document_code) DO UPDATE SET ytd_value = excluded.ytd_value, variation_pct = excluded.variation_pct, import_batch_id = excluded.import_batch_id`
      );
      for (const r of acceptedRows) {
        const p = JSON.parse(r.normalized_payload_json);
        const bid = newId('OICA');
        upsert.run(bid, p.country_or_region, p.vehicle_category, p.period_label, p.ytd_value, p.variation_pct, r.sheet_name, `R${r.source_row}`, batchId);
        db.prepare(
          `INSERT INTO data_lineage (lineage_id, entity_type, entity_id, source_document_code, source_file, source_sheet_or_page, source_row_reference, source_period, import_batch_id, data_status, is_synthetic, created_by, created_at)
           VALUES (?, 'OICA_BENCHMARK', ?, 'OICA26', ?, ?, ?, ?, ?, 'INDUSTRY_CONTEXT', 0, ?, ?)`
        ).run(newId('LIN'), bid, batch.file_name, r.sheet_name, `R${r.source_row}`, p.period_label, batchId, actor.userId, now);
        publishedCount++;
      }
    } else {
      const upsertFact = db.prepare(
        `INSERT INTO public_supply_facts (fact_id, measure_group, scope_label, region_code, period_code, period_start, period_grain, period_type, value, yoy_rate, unit, region_mapping_version, source_document_code, source_sheet, source_row_ref, import_batch_id, data_status, is_synthetic)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTUAL', ?, ?, 'vehicles', 'POST_2022_01', 'TS202609', ?, ?, ?, 'REAL_PUBLIC', 0)
         ON CONFLICT(measure_group, scope_label, region_code, period_code, period_grain, period_type, source_document_code) DO UPDATE SET value = excluded.value, yoy_rate = excluded.yoy_rate, import_batch_id = excluded.import_batch_id`
      );
      for (const r of acceptedRows) {
        const p = JSON.parse(r.normalized_payload_json);
        const fid = newId('FACT');
        const periodStart = p.period_grain === 'MONTHLY' ? `${p.period_code}-01` : `${p.period_code}-01-01`;
        upsertFact.run(fid, p.measure_group, p.region_code, p.region_code, p.period_code, periodStart, p.period_grain, p.value, p.yoy_rate, r.sheet_name, `R${r.source_row}`, batchId);
        db.prepare(
          `INSERT INTO data_lineage (lineage_id, entity_type, entity_id, source_document_code, source_file, source_sheet_or_page, source_row_reference, source_period, period_grain, import_batch_id, data_status, is_synthetic, created_by, created_at)
           VALUES (?, 'PUBLIC_SUPPLY_FACT', ?, 'TS202609', ?, ?, ?, ?, ?, ?, 'REAL_PUBLIC', 0, ?, ?)`
        ).run(newId('LIN'), fid, batch.file_name, r.sheet_name, `R${r.source_row}`, p.period_code, p.period_grain, batchId, actor.userId, now);
        publishedCount++;
      }
    }

    db.prepare("UPDATE import_batches SET status = 'PUBLISHED', completed_at = ? WHERE batch_id = ?").run(now, batchId);

    recordAuditLog(db, {
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'IMPORT_BATCH_PUBLISHED',
      entityType: 'IMPORT_BATCH',
      entityId: batchId,
      after: { publishedCount },
      requestId,
    });

    return getImportBatchDetail(db, batchId);
  });
}

export function getImportBatchDetail(db: DatabaseSync, batchId: string) {
  const batch = db.prepare('SELECT * FROM import_batches WHERE batch_id = ?').get(batchId);
  if (!batch) throw new AppError(404, 'NOT_FOUND', 'Import batch not found.');
  const rows = db.prepare('SELECT * FROM import_rows WHERE batch_id = ? ORDER BY source_row ASC LIMIT 200').all(batchId);
  const issues = db.prepare('SELECT * FROM data_quality_issues WHERE batch_id = ? ORDER BY created_at ASC').all(batchId);
  const reconciliations = db.prepare('SELECT * FROM snapshot_reconciliations WHERE batch_id = ?').all(batchId);
  return { ...batch, rows, issues, reconciliations };
}

export function resolveQualityIssue(
  db: DatabaseSync,
  params: { issueId: string; status: 'RESOLVED' | 'ACCEPTED_EXCEPTION'; note: string; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, () => {
    const issue = db.prepare('SELECT * FROM data_quality_issues WHERE issue_id = ?').get(params.issueId);
    if (!issue) throw new AppError(404, 'NOT_FOUND', 'Quality issue not found.');
    db.prepare('UPDATE data_quality_issues SET resolution_status = ?, resolution_note = ? WHERE issue_id = ?').run(
      params.status,
      params.note,
      params.issueId
    );
    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: `QUALITY_ISSUE_${params.status}`,
      entityType: 'DATA_QUALITY_ISSUE',
      entityId: params.issueId,
      after: { status: params.status, note: params.note },
      requestId: params.requestId,
    });
    return db.prepare('SELECT * FROM data_quality_issues WHERE issue_id = ?').get(params.issueId);
  });
}

export function authorizedSearch(db: DatabaseSync, user: AuthUser, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const like = `%${q}%`;
  const results: { entityType: string; id: string; code: string; title: string; route: string; status: string }[] = [];

  if (user.roleCode === 'SUPPLIER_PORTAL_USER' && user.supplierId) {
    const pos = db
      .prepare('SELECT po_id, po_number, status FROM purchase_orders WHERE supplier_id = ? AND lower(po_number) LIKE ? LIMIT 10')
      .all(user.supplierId, like) as { po_id: string; po_number: string; status: string }[];
    for (const po of pos) {
      results.push({ entityType: 'PURCHASE_ORDER', id: po.po_id, code: po.po_number, title: `PO ${po.po_number}`, route: `/supplier/purchase-orders/${po.po_id}`, status: po.status });
    }
    return results;
  }

  if (user.permissions.includes('demand.read')) {
    const dps = db.prepare('SELECT demand_plan_id, plan_number, plan_name, status FROM demand_plans WHERE lower(plan_number) LIKE ? OR lower(plan_name) LIKE ? LIMIT 6').all(like, like) as {
      demand_plan_id: string; plan_number: string; plan_name: string; status: string;
    }[];
    for (const d of dps) {
      results.push({ entityType: 'DEMAND_PLAN', id: d.demand_plan_id, code: d.plan_number, title: d.plan_name, route: `/app/demand/plans/${d.demand_plan_id}`, status: d.status });
    }
  }
  if (user.permissions.includes('procurement.read')) {
    const pos = db.prepare('SELECT po_id, po_number, status FROM purchase_orders WHERE lower(po_number) LIKE ? LIMIT 6').all(like) as {
      po_id: string; po_number: string; status: string;
    }[];
    for (const p of pos) {
      results.push({ entityType: 'PURCHASE_ORDER', id: p.po_id, code: p.po_number, title: `Purchase Order ${p.po_number}`, route: `/app/procurement/purchase-orders/${p.po_id}`, status: p.status });
    }
  }
  if (user.permissions.includes('production.read')) {
    const mfg = db.prepare('SELECT production_order_id, order_number, status FROM production_orders WHERE lower(order_number) LIKE ? LIMIT 6').all(like) as {
      production_order_id: string; order_number: string; status: string;
    }[];
    for (const m of mfg) {
      results.push({ entityType: 'PRODUCTION_ORDER', id: m.production_order_id, code: m.order_number, title: `Production Order ${m.order_number}`, route: `/app/production/orders/${m.production_order_id}`, status: m.status });
    }
  }
  if (user.permissions.includes('logistics.read')) {
    const shps = db.prepare('SELECT shipment_id, shipment_number, status FROM shipments_demo WHERE lower(shipment_number) LIKE ? LIMIT 6').all(like) as {
      shipment_id: string; shipment_number: string; status: string;
    }[];
    for (const s of shps) {
      results.push({ entityType: 'SHIPMENT', id: s.shipment_id, code: s.shipment_number, title: `Shipment ${s.shipment_number}`, route: `/app/logistics/shipments/${s.shipment_id}`, status: s.status });
    }
  }

  return results;
}

export function listMasterData(db: DatabaseSync) {
  return {
    regions: db.prepare('SELECT * FROM regions ORDER BY region_code').all(),
    factories: db.prepare('SELECT * FROM factories ORDER BY factory_code').all(),
    models: db.prepare('SELECT * FROM vehicle_models_demo ORDER BY model_code').all(),
    parts: db.prepare('SELECT * FROM parts_demo ORDER BY part_code').all(),
    warehouses: db.prepare('SELECT * FROM warehouses_demo ORDER BY warehouse_code').all(),
    dealers: db.prepare('SELECT * FROM dealers_demo ORDER BY dealer_code').all(),
    suppliers: db.prepare('SELECT * FROM suppliers_demo ORDER BY supplier_code').all(),
    carriers: db.prepare('SELECT * FROM carriers_demo ORDER BY carrier_code').all(),
  };
}

export function createUserAdmin(
  db: DatabaseSync,
  params: { email: string; displayName: string; roleId: string; supplierId?: string | null; password: string; actor: AuthUser; requestId: string }
) {
  if (!params.email?.trim() || !params.displayName?.trim() || !params.password || params.password.length < 10) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Valid email, display name, and password (min 10 chars) are required.');
  }
  return withTransaction(db, () => {
    const existing = db.prepare('SELECT user_id FROM users WHERE lower(email) = ?').get(params.email.trim().toLowerCase());
    if (existing) throw new AppError(409, 'DUPLICATE_EMAIL', 'User with this email already exists.');
    const userId = newId('USR');
    const now = nowIso();
    db.prepare(
      `INSERT INTO users (user_id, email, password_hash, display_name, role_id, supplier_id, region_scope, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'GLOBAL', 'ACTIVE', ?, ?)`
    ).run(userId, params.email.trim().toLowerCase(), hashPassword(params.password), params.displayName.trim(), params.roleId, params.supplierId ?? null, now, now);

    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'USER_CREATED',
      entityType: 'USER',
      entityId: userId,
      after: { email: params.email.trim().toLowerCase(), roleId: params.roleId, supplierId: params.supplierId ?? null },
      requestId: params.requestId,
    });
    return db
      .prepare('SELECT u.user_id, u.email, u.display_name, u.role_id, u.supplier_id, u.status, r.role_code, r.role_name FROM users u JOIN roles r ON r.role_id = u.role_id WHERE u.user_id = ?')
      .get(userId);
  });
}

export function updateUserAdmin(
  db: DatabaseSync,
  params: { userId: string; status?: 'ACTIVE' | 'INACTIVE'; roleId?: string; supplierId?: string | null; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, () => {
    const existing = db.prepare('SELECT * FROM users WHERE user_id = ?').get(params.userId) as
      | { user_id: string; status: string; role_id: string; supplier_id: string | null }
      | undefined;
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'User not found.');
    const now = nowIso();
    const nextStatus = params.status ?? existing.status;
    const nextRole = params.roleId ?? existing.role_id;
    const nextSup = params.supplierId !== undefined ? params.supplierId : existing.supplier_id;

    db.prepare('UPDATE users SET status = ?, role_id = ?, supplier_id = ?, updated_at = ? WHERE user_id = ?').run(
      nextStatus,
      nextRole,
      nextSup,
      now,
      existing.user_id
    );
    if (nextStatus === 'INACTIVE') {
      db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now, existing.user_id);
    }

    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'USER_UPDATED',
      entityType: 'USER',
      entityId: existing.user_id,
      before: { status: existing.status, roleId: existing.role_id },
      after: { status: nextStatus, roleId: nextRole },
      requestId: params.requestId,
    });
    return db
      .prepare('SELECT u.user_id, u.email, u.display_name, u.role_id, u.supplier_id, u.status, r.role_code, r.role_name FROM users u JOIN roles r ON r.role_id = u.role_id WHERE u.user_id = ?')
      .get(existing.user_id);
  });
}
