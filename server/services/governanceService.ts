import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';
import type { DbClient } from '../db/adapter.ts';
import { getSupabaseServiceClient, getSupabaseStatus } from '../db/supabaseClient.ts';
import type { AuthUser } from './authService.ts';
import { AppError, isUniqueConstraintError, newId, nowIso, sanitizeCsvCell, sha256 } from './helpers.ts';
import { recordAuditLog } from './workflowService.ts';
import { enqueueBackgroundJob } from './workerService.ts';
import { hashPassword } from '../db/seed.ts';
import { withTransaction } from '../db/connection.ts';
import { extractWorkbookRows } from './toyotaWorkbookParser.ts';
import { getAllowedApprovalEntityTypes, isGlobalScope } from './scopePolicy.ts';

export async function getPublicHomeSummary(db: DbClient) {
  const latestGlobalSales = await db.get(
    `SELECT period_code, value, yoy_rate, source_document_code
     FROM public_supply_facts
     WHERE data_status = 'REAL_PUBLIC' AND measure_group = 'SALES' AND region_code = 'GLOBAL' AND period_grain = 'MONTHLY'
     ORDER BY period_code DESC LIMIT 1`
  );
  const latestGlobalProd = await db.get(
    `SELECT period_code, value, yoy_rate, source_document_code
     FROM public_supply_facts
     WHERE data_status = 'REAL_PUBLIC' AND measure_group = 'PRODUCTION' AND region_code = 'GLOBAL' AND period_grain = 'MONTHLY'
     ORDER BY period_code DESC LIMIT 1`
  );
  const latestExports = await db.get(
    `SELECT period_code, value, yoy_rate, source_document_code
     FROM public_supply_facts
     WHERE data_status = 'REAL_PUBLIC' AND measure_group = 'EXPORTS' AND region_code = 'GLOBAL' AND period_grain = 'MONTHLY'
     ORDER BY period_code DESC LIMIT 1`
  );
  const supplierAgg = await db.get(
    "SELECT fiscal_year, supplier_count, category FROM public_supplier_aggregates WHERE fiscal_year = 'FY2025' LIMIT 1"
  );
  const sourceDocuments = await db.all(
    'SELECT source_document_id, document_code, title, source_type, publication_period, data_status, notes FROM source_documents ORDER BY document_code ASC'
  );

  return {
    latestGlobalSales,
    latestGlobalProd,
    latestExports,
    supplierAgg,
    sourceDocuments,
  };
}

export async function getWorkspaceOverview(db: DbClient, user: AuthUser) {
  const latestSales = await db.get(
    `SELECT period_code, value, yoy_rate FROM public_supply_facts
     WHERE data_status = 'REAL_PUBLIC' AND measure_group = 'SALES' AND region_code = 'GLOBAL' AND period_grain = 'MONTHLY'
     ORDER BY period_code DESC LIMIT 1`
  );
  const latestProd = await db.get(
    `SELECT period_code, value, yoy_rate FROM public_supply_facts
     WHERE data_status = 'REAL_PUBLIC' AND measure_group = 'PRODUCTION' AND region_code = 'GLOBAL' AND period_grain = 'MONTHLY'
     ORDER BY period_code DESC LIMIT 1`
  );

  const allowedApprovalTypes = getAllowedApprovalEntityTypes(user);
  const allPendingApprovals = await db.all<{
    id: string;
    type: string;
    reference: string;
    status: string;
    timestamp: string;
    targetRoute: string;
  }>(
    `SELECT approval_id as id, entity_type as type, entity_number as reference, status, submitted_at as timestamp, '/app/approvals' as "targetRoute"
     FROM approvals WHERE status = 'PENDING' ORDER BY submitted_at DESC`
  );
  const scopedApprovals = allPendingApprovals.filter((a) => allowedApprovalTypes.includes(a.type));

  const alertQuery = isGlobalScope(user)
    ? `SELECT a.alert_id as id, 'STOCK_ALERT' as type, a.item_code as reference, a.severity as status, a.created_at as timestamp, '/app/inventory/alerts' as "targetRoute"
       FROM stock_alerts a WHERE a.status = 'OPEN' ORDER BY a.created_at DESC`
    : `SELECT a.alert_id as id, 'STOCK_ALERT' as type, a.item_code as reference, a.severity as status, a.created_at as timestamp, '/app/inventory/alerts' as "targetRoute"
       FROM stock_alerts a
       JOIN warehouses_demo w ON w.warehouse_id = a.warehouse_id
       JOIN regions r ON r.region_id = w.region_id
       WHERE a.status = 'OPEN' AND upper(r.region_code) = upper(?)
       ORDER BY a.created_at DESC`;
  const scopedAlerts = isGlobalScope(user)
    ? await db.all<{ id: string; type: string; reference: string; status: string; timestamp: string; targetRoute: string }>(alertQuery)
    : await db.all<{ id: string; type: string; reference: string; status: string; timestamp: string; targetRoute: string }>(
        alertQuery,
        user.regionScope!
      );

  const activeShipments = isGlobalScope(user)
    ? await db.get<{ cnt: number }>(
        "SELECT COUNT(*) as cnt FROM shipments_demo WHERE status IN ('READY','DISPATCHED','IN_TRANSIT','PARTIALLY_DELIVERED','EXCEPTION')"
      )
    : await db.get<{ cnt: number }>(
        `SELECT COUNT(*) as cnt FROM shipments_demo s
         JOIN warehouses_demo w ON w.warehouse_id = s.origin_warehouse_id
         JOIN regions r ON r.region_id = w.region_id
         WHERE s.status IN ('READY','DISPATCHED','IN_TRANSIT','PARTIALLY_DELIVERED','EXCEPTION') AND upper(r.region_code) = upper(?)`,
        user.regionScope!
      );

  const openShortages = await db.get<{ cnt: number }>(
    "SELECT COUNT(*) as cnt FROM material_requirements WHERE status = 'SHORTAGE' AND linked_pr_id IS NULL"
  );

  const canReadAudit = user.permissions.includes('audit.read') || user.permissions.includes('admin.users');
  const recentAudit = canReadAudit
    ? await db.all('SELECT audit_id, actor_email, action, entity_type, entity_id, occurred_at FROM audit_logs ORDER BY occurred_at DESC LIMIT 8')
    : [];

  const attentionQueue = [...scopedApprovals, ...scopedAlerts]
    .sort((a, b) => (b.timestamp > a.timestamp ? 1 : -1))
    .slice(0, 10);

  const demandPlanCount = Number(
    (isGlobalScope(user)
      ? await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM demand_plans')
      : await db.get<{ cnt: number }>(
          'SELECT COUNT(*) as cnt FROM demand_plans dp JOIN regions r ON r.region_id = dp.region_id WHERE upper(r.region_code) = upper(?)',
          user.regionScope!
        ))?.cnt ?? 0
  );
  const poCount = Number((await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM purchase_orders'))?.cnt ?? 0);
  const mfgCount = Number((await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM production_orders'))?.cnt ?? 0);
  const balCount = Number(
    (isGlobalScope(user)
      ? await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM inventory_balances')
      : await db.get<{ cnt: number }>(
          'SELECT COUNT(*) as cnt FROM inventory_balances b JOIN warehouses_demo w ON w.warehouse_id = b.warehouse_id JOIN regions r ON r.region_id = w.region_id WHERE upper(r.region_code) = upper(?)',
          user.regionScope!
        ))?.cnt ?? 0
  );
  const shpCount = Number(
    (isGlobalScope(user)
      ? await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM shipments_demo')
      : await db.get<{ cnt: number }>(
          'SELECT COUNT(*) as cnt FROM shipments_demo s JOIN warehouses_demo w ON w.warehouse_id = s.origin_warehouse_id JOIN regions r ON r.region_id = w.region_id WHERE upper(r.region_code) = upper(?)',
          user.regionScope!
        ))?.cnt ?? 0
  );

  return {
    roleCode: user.roleCode,
    regionScope: user.regionScope,
    kpis: {
      latestGlobalSales: latestSales,
      latestGlobalProduction: latestProd,
      pendingApprovals: scopedApprovals.length,
      openStockAlerts: scopedAlerts.length,
      activeShipments: Number(activeShipments?.cnt ?? 0),
      unlinkedMrpShortages: Number(openShortages?.cnt ?? 0),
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

export async function getExecutiveReportData(db: DbClient) {
  const toyotaMonthly = await db.all(
    `SELECT period_code, measure_group, region_code, value, yoy_rate, source_document_code
     FROM public_supply_facts
     WHERE data_status = 'REAL_PUBLIC' AND period_grain = 'MONTHLY' AND region_code = 'GLOBAL'
     ORDER BY period_code ASC`
  );

  const toyotaAnnual = await db.all(
    `SELECT period_code, measure_group, region_code, value, yoy_rate, region_mapping_version, source_document_code
     FROM public_supply_facts
     WHERE data_status = 'REAL_PUBLIC' AND period_grain = 'ANNUAL' AND region_code = 'GLOBAL'
     ORDER BY period_code ASC`
  );

  const oicaBenchmarks = await db.all(
    `SELECT * FROM industry_production_benchmarks WHERE data_status = 'INDUSTRY_CONTEXT' AND is_synthetic = 0 ORDER BY period_label DESC, country_or_region ASC`
  );

  const supplierAggregates = await db.all('SELECT * FROM public_supplier_aggregates ORDER BY fiscal_year DESC');

  return {
    toyotaMonthly,
    toyotaAnnual,
    oicaBenchmarks,
    supplierAggregates,
    isolationNotice:
      'OICA world vehicle production benchmarks (INDUSTRY_CONTEXT) are strictly isolated from Toyota public actuals (REAL_PUBLIC) and synthetic operational counts (SYNTHETIC).',
  };
}

export async function buildDatasetExport(
  db: DbClient,
  params: { dataset: string; format: 'csv' | 'json'; actor: AuthUser; requestId: string }
) {
  let rows: Record<string, unknown>[] = [];
  let provenance = 'SYNTHETIC';
  let sourceRef = 'SCM Nexus Operational Store';

  if (params.dataset === 'public_sales') {
    rows = await db.all<Record<string, unknown>>(
      "SELECT * FROM public_supply_facts WHERE data_status = 'REAL_PUBLIC' ORDER BY period_grain, period_code"
    );
    provenance = 'REAL_PUBLIC';
    sourceRef = 'TS202609';
  } else if (params.dataset === 'oica_benchmark') {
    rows = await db.all<Record<string, unknown>>(
      "SELECT * FROM industry_production_benchmarks WHERE data_status = 'INDUSTRY_CONTEXT'"
    );
    provenance = 'INDUSTRY_CONTEXT';
    sourceRef = 'OICA26';
  } else if (params.dataset === 'inventory_ledger') {
    rows = await db.all<Record<string, unknown>>('SELECT * FROM inventory_movements ORDER BY occurred_at DESC');
    provenance = 'SYNTHETIC';
    sourceRef = 'Operational Stock Ledger';
  } else if (params.dataset === 'shipments') {
    rows = await db.all<Record<string, unknown>>('SELECT * FROM shipments_demo ORDER BY created_at DESC');
    provenance = 'SYNTHETIC';
    sourceRef = 'Operational Logistics';
  } else if (params.dataset === 'audit_logs') {
    if (!params.actor.permissions.includes('audit.read')) {
      throw new AppError(403, 'FORBIDDEN', 'Role lacks audit.read permission.');
    }
    rows = await db.all<Record<string, unknown>>('SELECT * FROM audit_logs ORDER BY occurred_at DESC LIMIT 500');
    provenance = 'GOVERNANCE';
  } else {
    throw new AppError(400, 'INVALID_DATASET', `Unknown export dataset: ${params.dataset}`);
  }

  await recordAuditLog(db, {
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

export async function listDataGovernance(db: DbClient) {
  const sourceDocuments = await db.all('SELECT * FROM source_documents ORDER BY document_code ASC');
  const importBatches = await db.all(
    `SELECT ib.*, u.display_name as uploaded_by_name
     FROM import_batches ib
     LEFT JOIN users u ON u.user_id = ib.uploaded_by
     ORDER BY ib.started_at DESC`
  );
  const qualityIssues = await db.all(
    "SELECT * FROM data_quality_issues ORDER BY CASE resolution_status WHEN 'OPEN' THEN 0 ELSE 1 END, created_at DESC"
  );
  const reconciliations = await db.all('SELECT * FROM snapshot_reconciliations ORDER BY created_at DESC');
  const parameters = await db.all('SELECT * FROM parameter_catalog ORDER BY category ASC, parameter_code ASC');
  const lineage = await db.all('SELECT * FROM data_lineage ORDER BY created_at DESC LIMIT 200');
  return { sourceDocuments, importBatches, qualityIssues, reconciliations, parameters, lineage };
}

export async function stageAndParseWorkbook(
  db: DbClient,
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
  const maxSetting = await db.get<{ setting_value: string }>(
    "SELECT setting_value FROM system_settings WHERE setting_key = 'max_upload_mb'"
  );
  const maxUploadMb = Math.max(1, Number(maxSetting?.setting_value || 15));
  if (params.fileBuffer.length > maxUploadMb * 1024 * 1024) {
    throw new AppError(400, 'FILE_TOO_LARGE', `Workbook exceeds maximum allowed upload size (${maxUploadMb} MB).`);
  }

  const ext = path.extname(params.fileName).toLowerCase();
  if (!['.xlsx', '.xls', '.csv'].includes(ext)) {
    throw new AppError(400, 'INVALID_FILE_TYPE', 'Only .xlsx, .xls, and .csv files are allowed.');
  }
  const safeBase = path.basename(params.fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
  const batchId = newId('BATCH');
  const relStorageKey = `import_batches/${batchId}_${safeBase}`;

  // Stage to Supabase private bucket when configured; otherwise write locally
  let storageKey = path.basename(relStorageKey);
  const sbClient = getSupabaseServiceClient();
  const sbStatus = getSupabaseStatus();
  let storedRemotely = false;
  if (sbClient) {
    const contentType =
      ext === '.csv'
        ? 'text/csv'
        : ext === '.xls'
          ? 'application/vnd.ms-excel'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const { error } = await sbClient.storage.from(sbStatus.storageBucket).upload(relStorageKey, params.fileBuffer, {
      contentType,
      upsert: false,
    });
    if (!error) {
      storedRemotely = true;
      storageKey = relStorageKey;
    }
  }

  if (!storedRemotely) {
    const baseDir = path.resolve(params.uploadDir);
    fs.mkdirSync(baseDir, { recursive: true });
    const destPath = path.resolve(baseDir, `${batchId}_${safeBase}`);
    if (!destPath.startsWith(baseDir + path.sep)) {
      throw new AppError(400, 'INVALID_PATH', 'Invalid upload destination.');
    }
    fs.writeFileSync(destPath, params.fileBuffer);
  }

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(params.fileBuffer, { type: 'buffer' });
  } catch {
    throw new AppError(400, 'PARSE_ERROR', 'Unable to parse spreadsheet workbook.');
  }

  const checksum = `sha256:${sha256(params.fileBuffer)}`;
  const now = nowIso();
  const sheets = workbook.SheetNames;
  const parsedRows = extractWorkbookRows(workbook, params.sourceType);

  return withTransaction(db, async () => {
    const doc = params.sourceDocumentCode
      ? await db.get<{ source_document_id: string }>(
          'SELECT source_document_id FROM source_documents WHERE document_code = ?',
          params.sourceDocumentCode
        )
      : undefined;

    await db.run(
      `INSERT INTO import_batches (batch_id, source_document_id, source_type, file_name, storage_key, checksum, status, uploaded_by, started_at, row_count, sheets_json, notes_metadata)
       VALUES (?, ?, ?, ?, ?, ?, 'STAGED', ?, ?, ?, ?, ?)`,
      batchId,
      doc?.source_document_id ?? null,
      params.sourceType,
      safeBase,
      storageKey,
      checksum,
      params.actor.userId,
      now,
      parsedRows.length,
      JSON.stringify(sheets),
      `Uploaded ${sheets.length} sheet(s), parsed ${parsedRows.length} row(s)`
    );

    for (const pr of parsedRows) {
      await db.run(
        `INSERT INTO import_rows (import_row_id, batch_id, sheet_name, source_row, raw_payload_json, normalized_payload_json, validation_status)
         VALUES (?, ?, ?, ?, ?, NULL, 'PENDING')`,
        newId('IROW'),
        batchId,
        pr.sheetName,
        pr.sourceRow,
        JSON.stringify(pr.rawPayload)
      );
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'IMPORT_BATCH_STAGED',
      entityType: 'IMPORT_BATCH',
      entityId: batchId,
      after: { fileName: safeBase, rowCount: parsedRows.length, sheets, storedRemotely },
      requestId: params.requestId,
    });

    return getImportBatchDetail(db, batchId);
  });
}

export async function validateImportBatch(db: DbClient, batchId: string, actor: AuthUser, requestId: string) {
  return enqueueBackgroundJob(db, {
    jobType: 'IMPORT_VALIDATION',
    actorId: actor.userId,
    requestRef: batchId,
    runSync: true,
    handler: async ({ updateProgress }) => {
      await updateProgress(15, 'Loading staged import rows');
      return withTransaction(db, async () => {
        const batch = await db.get<{ batch_id: string; source_type: string; status: string }>(
          'SELECT * FROM import_batches WHERE batch_id = ?',
          batchId
        );
        if (!batch) throw new AppError(404, 'NOT_FOUND', 'Import batch not found.');

        const rows = await db.all<{
          import_row_id: string;
          sheet_name: string;
          source_row: number;
          raw_payload_json: string;
        }>('SELECT * FROM import_rows WHERE batch_id = ? ORDER BY source_row ASC', batchId);

        await db.run('DELETE FROM data_quality_issues WHERE batch_id = ?', batchId);
        await db.run('DELETE FROM snapshot_reconciliations WHERE batch_id = ?', batchId);
        let accepted = 0;
        let rejected = 0;
        let dup = 0;
        const seenKeys = new Set<string>();
        const now = nowIso();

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
              await db.run('UPDATE import_rows SET normalized_payload_json = ?, validation_status = ? WHERE import_row_id = ?', null, 'REJECTED', r.import_row_id);
              await db.run(
                `INSERT INTO data_quality_issues (issue_id, batch_id, row_reference, field_name, issue_code, severity, message, resolution_status, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)`,
                newId('DQI'),
                batchId,
                rowRef,
                'country_or_region/period_label/ytd_value',
                'MISSING_REQUIRED',
                'ERROR',
                'OICA row requires country_or_region, period_label, and numeric ytd_value.',
                now
              );
              continue;
            }
            const key = `${country}|${period}`;
            if (seenKeys.has(key)) {
              dup++;
              await db.run('UPDATE import_rows SET normalized_payload_json = ?, validation_status = ? WHERE import_row_id = ?', null, 'DUPLICATE_SKIPPED', r.import_row_id);
              continue;
            }
            seenKeys.add(key);
            accepted++;
            await db.run(
              'UPDATE import_rows SET normalized_payload_json = ?, validation_status = ? WHERE import_row_id = ?',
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
              await db.run('UPDATE import_rows SET normalized_payload_json = ?, validation_status = ? WHERE import_row_id = ?', null, 'REJECTED', r.import_row_id);
              await db.run(
                `INSERT INTO data_quality_issues (issue_id, batch_id, row_reference, field_name, issue_code, severity, message, resolution_status, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)`,
                newId('DQI'),
                batchId,
                rowRef,
                'period_code/value',
                'INVALID_FACT_ROW',
                'ERROR',
                'Expected valid period_code (YYYY or YYYY-MM) and non-negative numeric value.',
                now
              );
              continue;
            }
            const key = `${measure}|${region}|${period}|${grain}`;
            if (seenKeys.has(key)) {
              dup++;
              await db.run('UPDATE import_rows SET normalized_payload_json = ?, validation_status = ? WHERE import_row_id = ?', null, 'DUPLICATE_SKIPPED', r.import_row_id);
              continue;
            }
            seenKeys.add(key);
            accepted++;

            const existingFact = await db.get<{ value: number | null; source_document_code: string }>(
              `SELECT value, source_document_code FROM public_supply_facts
               WHERE measure_group = ? AND region_code = ? AND period_code = ? AND period_grain = ? AND data_status = 'REAL_PUBLIC'
               LIMIT 1`,
              measure,
              region,
              period,
              grain
            );

            if (existingFact && existingFact.value !== null) {
              const variance = Number((val - Number(existingFact.value)).toFixed(2));
              if (variance !== 0) {
                await db.run(
                  `INSERT INTO snapshot_reconciliations (reconciliation_id, batch_id, comparison_snapshot_code, natural_key, primary_value, comparison_value, variance, selected_snapshot, decision_note, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                  newId('REC'),
                  batchId,
                  existingFact.source_document_code,
                  key,
                  Number(existingFact.value),
                  val,
                  variance,
                  'INCOMING',
                  `Overlap detected vs ${existingFact.source_document_code} (delta ${variance >= 0 ? '+' : ''}${variance}).`,
                  now
                );
              }
            }

            await db.run(
              'UPDATE import_rows SET normalized_payload_json = ?, validation_status = ? WHERE import_row_id = ?',
              JSON.stringify({
                measure_group: measure,
                region_code: region,
                period_code: period,
                period_grain: grain,
                value: val,
                yoy_rate: payload.yoy_rate !== undefined && payload.yoy_rate !== null ? Number(payload.yoy_rate) : null,
                region_mapping_version: payload.region_mapping_version ?? 'POST_2022_01',
              }),
              'ACCEPTED',
              r.import_row_id
            );
          }
        }

        const nextStatus = accepted > 0 && rejected === 0 ? 'VALIDATED' : accepted > 0 ? 'VALIDATED' : 'VALIDATION_FAILED';
        await db.run(
          'UPDATE import_batches SET status = ?, accepted_count = ?, rejected_count = ?, duplicate_count = ?, completed_at = ? WHERE batch_id = ?',
          nextStatus,
          accepted,
          rejected,
          dup,
          now,
          batchId
        );

        await updateProgress(95, `Validated ${rows.length} rows (${accepted} accepted, ${rejected} rejected)`);

        await recordAuditLog(db, {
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

export async function publishImportBatch(db: DbClient, batchId: string, actor: AuthUser, requestId: string) {
  return withTransaction(db, async () => {
    const batch = await db.get<{ batch_id: string; source_type: string; file_name: string; status: string }>(
      'SELECT * FROM import_batches WHERE batch_id = ?',
      batchId
    );
    if (!batch) throw new AppError(404, 'NOT_FOUND', 'Import batch not found.');
    if (batch.status !== 'VALIDATED') {
      throw new AppError(409, 'INVALID_STATE', 'Only VALIDATED import batches can be published.');
    }

    const acceptedRows = await db.all<{
      import_row_id: string;
      sheet_name: string;
      source_row: number;
      normalized_payload_json: string;
    }>("SELECT * FROM import_rows WHERE batch_id = ? AND validation_status = 'ACCEPTED'", batchId);

    const now = nowIso();
    let publishedCount = 0;

    if (batch.source_type === 'OICA_BENCHMARK') {
      for (const r of acceptedRows) {
        const p = JSON.parse(r.normalized_payload_json);
        const bid = newId('OICA');
        await db.run(
          `INSERT INTO industry_production_benchmarks (benchmark_id, country_or_region, vehicle_category, period_label, ytd_value, variation_pct, unit, source_document_code, source_sheet, source_row_ref, import_batch_id, data_status, is_synthetic)
           VALUES (?, ?, ?, ?, ?, ?, 'vehicles', 'OICA26', ?, ?, ?, 'INDUSTRY_CONTEXT', 0)
           ON CONFLICT(country_or_region, vehicle_category, period_label, source_document_code) DO UPDATE SET ytd_value = excluded.ytd_value, variation_pct = excluded.variation_pct, import_batch_id = excluded.import_batch_id`,
          bid,
          p.country_or_region,
          p.vehicle_category,
          p.period_label,
          p.ytd_value,
          p.variation_pct,
          r.sheet_name,
          `R${r.source_row}`,
          batchId
        );
        await db.run(
          `INSERT INTO data_lineage (lineage_id, entity_type, entity_id, source_document_code, source_file, source_sheet_or_page, source_row_reference, source_period, import_batch_id, data_status, is_synthetic, created_by, created_at)
           VALUES (?, 'OICA_BENCHMARK', ?, 'OICA26', ?, ?, ?, ?, ?, 'INDUSTRY_CONTEXT', 0, ?, ?)`,
          newId('LIN'),
          bid,
          batch.file_name,
          r.sheet_name,
          `R${r.source_row}`,
          p.period_label,
          batchId,
          actor.userId,
          now
        );
        publishedCount++;
      }
    } else {
      for (const r of acceptedRows) {
        const p = JSON.parse(r.normalized_payload_json);
        const fid = newId('FACT');
        const periodStart = p.period_grain === 'MONTHLY' ? `${p.period_code}-01` : `${p.period_code}-01-01`;
        await db.run(
          `INSERT INTO public_supply_facts (fact_id, measure_group, scope_label, region_code, period_code, period_start, period_grain, period_type, value, yoy_rate, unit, region_mapping_version, source_document_code, source_sheet, source_row_ref, import_batch_id, data_status, is_synthetic)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTUAL', ?, ?, 'vehicles', 'POST_2022_01', 'TS202609', ?, ?, ?, 'REAL_PUBLIC', 0)
           ON CONFLICT(measure_group, scope_label, region_code, period_code, period_grain, period_type, source_document_code) DO UPDATE SET value = excluded.value, yoy_rate = excluded.yoy_rate, import_batch_id = excluded.import_batch_id`,
          fid,
          p.measure_group,
          p.region_code,
          p.region_code,
          p.period_code,
          periodStart,
          p.period_grain,
          p.value,
          p.yoy_rate,
          r.sheet_name,
          `R${r.source_row}`,
          batchId
        );
        await db.run(
          `INSERT INTO data_lineage (lineage_id, entity_type, entity_id, source_document_code, source_file, source_sheet_or_page, source_row_reference, source_period, period_grain, import_batch_id, data_status, is_synthetic, created_by, created_at)
           VALUES (?, 'PUBLIC_SUPPLY_FACT', ?, 'TS202609', ?, ?, ?, ?, ?, ?, 'REAL_PUBLIC', 0, ?, ?)`,
          newId('LIN'),
          fid,
          batch.file_name,
          r.sheet_name,
          `R${r.source_row}`,
          p.period_code,
          p.period_grain,
          batchId,
          actor.userId,
          now
        );
        publishedCount++;
      }
    }

    await db.run("UPDATE import_batches SET status = 'PUBLISHED', completed_at = ? WHERE batch_id = ?", now, batchId);

    await recordAuditLog(db, {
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

export async function getImportBatchDetail(db: DbClient, batchId: string) {
  const batch = await db.get<Record<string, unknown>>('SELECT * FROM import_batches WHERE batch_id = ?', batchId);
  if (!batch) throw new AppError(404, 'NOT_FOUND', 'Import batch not found.');
  const rows = await db.all('SELECT * FROM import_rows WHERE batch_id = ? ORDER BY source_row ASC LIMIT 200', batchId);
  const issues = await db.all('SELECT * FROM data_quality_issues WHERE batch_id = ? ORDER BY created_at ASC', batchId);
  const reconciliations = await db.all('SELECT * FROM snapshot_reconciliations WHERE batch_id = ?', batchId);
  return { ...batch, rows, issues, reconciliations };
}

export async function resolveQualityIssue(
  db: DbClient,
  params: { issueId: string; status: 'RESOLVED' | 'ACCEPTED_EXCEPTION'; note: string; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, async () => {
    const issue = await db.get('SELECT * FROM data_quality_issues WHERE issue_id = ?', params.issueId);
    if (!issue) throw new AppError(404, 'NOT_FOUND', 'Quality issue not found.');
    await db.run(
      'UPDATE data_quality_issues SET resolution_status = ?, resolution_note = ? WHERE issue_id = ?',
      params.status,
      params.note,
      params.issueId
    );
    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: `QUALITY_ISSUE_${params.status}`,
      entityType: 'DATA_QUALITY_ISSUE',
      entityId: params.issueId,
      after: { status: params.status, note: params.note },
      requestId: params.requestId,
    });
    return db.get('SELECT * FROM data_quality_issues WHERE issue_id = ?', params.issueId);
  });
}

export async function decideSnapshotReconciliation(
  db: DbClient,
  params: { reconciliationId: string; selectedSnapshot: 'PRIMARY' | 'INCOMING'; decisionNote: string; actor: AuthUser; requestId: string }
) {
  if (!params.decisionNote?.trim()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Decision note is required.');
  }
  return withTransaction(db, async () => {
    const rec = await db.get('SELECT * FROM snapshot_reconciliations WHERE reconciliation_id = ?', params.reconciliationId);
    if (!rec) throw new AppError(404, 'NOT_FOUND', 'Snapshot reconciliation record not found.');
    await db.run(
      'UPDATE snapshot_reconciliations SET selected_snapshot = ?, decision_note = ? WHERE reconciliation_id = ?',
      params.selectedSnapshot,
      params.decisionNote.trim(),
      params.reconciliationId
    );
    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'SNAPSHOT_RECONCILIATION_DECIDED',
      entityType: 'SNAPSHOT_RECONCILIATION',
      entityId: params.reconciliationId,
      after: { selectedSnapshot: params.selectedSnapshot, decisionNote: params.decisionNote.trim() },
      requestId: params.requestId,
    });
    return db.get('SELECT * FROM snapshot_reconciliations WHERE reconciliation_id = ?', params.reconciliationId);
  });
}

export async function getDataLineage(db: DbClient, filters?: { entityType?: string; entityId?: string; sourceDocumentCode?: string }) {
  const where: string[] = [];
  const args: string[] = [];
  if (filters?.entityType) {
    where.push('upper(dl.entity_type) = upper(?)');
    args.push(filters.entityType);
  }
  if (filters?.entityId) {
    where.push('dl.entity_id = ?');
    args.push(filters.entityId);
  }
  if (filters?.sourceDocumentCode) {
    where.push('upper(dl.source_document_code) = upper(?)');
    args.push(filters.sourceDocumentCode);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const records = await db.all(
    `SELECT dl.*, sd.title as source_title, sd.source_type, sd.publication_period,
            ib.file_name as batch_file_name, ib.status as batch_status, u.display_name as created_by_name
     FROM data_lineage dl
     LEFT JOIN source_documents sd ON sd.document_code = dl.source_document_code
     LEFT JOIN import_batches ib ON ib.batch_id = dl.import_batch_id
     LEFT JOIN users u ON u.user_id = dl.created_by
     ${whereSql}
     ORDER BY dl.created_at DESC LIMIT 200`,
    ...args
  );

  const downstream = {
    forecastRunsCount: Number((await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM forecast_runs'))?.cnt ?? 0),
    demandPlansCount: Number((await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM demand_plans'))?.cnt ?? 0),
    productionPlansCount: Number((await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM production_plans'))?.cnt ?? 0),
  };

  return { records, downstream };
}

export async function createParameter(
  db: DbClient,
  params: {
    parameterCode: string;
    parameterName: string;
    category: string;
    valueText: string;
    numericValue?: number | null;
    unit: string;
    marketScope: string;
    validFrom: string;
    validTo?: string | null;
    sourceReference: string;
    limitationNote: string;
    dataStatus?: 'CASE_REFERENCE' | 'SYNTHETIC' | 'REAL_PUBLIC' | 'INDUSTRY_CONTEXT';
    actor: AuthUser;
    requestId: string;
  }
) {
  if (!params.parameterCode?.trim() || !params.parameterName?.trim()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Parameter code and name are required.');
  }
  return withTransaction(db, async () => {
    const existing = await db.get<{ parameter_id: string; version: number }>(
      'SELECT parameter_id, version FROM parameter_catalog WHERE upper(parameter_code) = upper(?) AND is_active = 1',
      params.parameterCode.trim()
    );
    if (existing) {
      await db.run('UPDATE parameter_catalog SET is_active = 0 WHERE parameter_id = ?', existing.parameter_id);
    }

    const id = newId('PAR');
    const now = nowIso();
    const version = existing ? Number(existing.version) + 1 : 1;
    await db.run(
      `INSERT INTO parameter_catalog (parameter_id, parameter_code, parameter_name, category, value_text, numeric_value, unit, market_scope, valid_from, valid_to, version, is_active, source_reference, limitation_note, data_status, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
      id,
      params.parameterCode.trim().toUpperCase(),
      params.parameterName.trim(),
      params.category || 'OPERATIONS',
      params.valueText,
      params.numericValue ?? null,
      params.unit || 'units',
      params.marketScope || 'GLOBAL',
      params.validFrom || now.slice(0, 10),
      params.validTo ?? null,
      version,
      params.sourceReference || 'Internal Governance Catalog',
      params.limitationNote || '',
      params.dataStatus || 'SYNTHETIC',
      params.actor.userId,
      now
    );

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'PARAMETER_CREATED',
      entityType: 'PARAMETER_CATALOG',
      entityId: id,
      after: { parameterCode: params.parameterCode.trim().toUpperCase(), version, numericValue: params.numericValue ?? null },
      requestId: params.requestId,
    });
    return db.get('SELECT * FROM parameter_catalog WHERE parameter_id = ?', id);
  });
}

export async function updateParameter(
  db: DbClient,
  params: {
    parameterId: string;
    valueText?: string;
    numericValue?: number | null;
    unit?: string;
    limitationNote?: string;
    isActive?: boolean;
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const existing = await db.get<{
      parameter_id: string;
      parameter_code: string;
      parameter_name: string;
      category: string;
      value_text: string;
      numeric_value: number | null;
      unit: string;
      market_scope: string;
      valid_from: string;
      valid_to: string | null;
      version: number;
      is_active: number;
      source_reference: string;
      limitation_note: string;
      data_status: string;
    }>('SELECT * FROM parameter_catalog WHERE parameter_id = ?', params.parameterId);
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Parameter not found.');

    if (params.isActive === false) {
      await db.run('UPDATE parameter_catalog SET is_active = 0 WHERE parameter_id = ?', existing.parameter_id);
      await recordAuditLog(db, {
        actorId: params.actor.userId,
        actorEmail: params.actor.email,
        action: 'PARAMETER_DEACTIVATED',
        entityType: 'PARAMETER_CATALOG',
        entityId: existing.parameter_id,
        requestId: params.requestId,
      });
      return db.get('SELECT * FROM parameter_catalog WHERE parameter_id = ?', existing.parameter_id);
    }

    const newIdVal = newId('PAR');
    const nextVersion = Number(existing.version) + 1;
    await db.run('UPDATE parameter_catalog SET is_active = 0 WHERE parameter_id = ?', existing.parameter_id);
    await db.run(
      `INSERT INTO parameter_catalog (parameter_id, parameter_code, parameter_name, category, value_text, numeric_value, unit, market_scope, valid_from, valid_to, version, is_active, source_reference, limitation_note, data_status, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
      newIdVal,
      existing.parameter_code,
      existing.parameter_name,
      existing.category,
      params.valueText ?? existing.value_text,
      params.numericValue !== undefined ? params.numericValue : existing.numeric_value,
      params.unit ?? existing.unit,
      existing.market_scope,
      existing.valid_from,
      existing.valid_to,
      nextVersion,
      existing.source_reference,
      params.limitationNote ?? existing.limitation_note,
      existing.data_status,
      params.actor.userId,
      nowIso()
    );

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'PARAMETER_UPDATED',
      entityType: 'PARAMETER_CATALOG',
      entityId: newIdVal,
      before: { parameterId: existing.parameter_id, version: existing.version, numericValue: existing.numeric_value },
      after: { parameterId: newIdVal, version: nextVersion, numericValue: params.numericValue ?? existing.numeric_value },
      requestId: params.requestId,
    });
    return db.get('SELECT * FROM parameter_catalog WHERE parameter_id = ?', newIdVal);
  });
}

export async function authorizedSearch(db: DbClient, user: AuthUser, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const like = `%${q}%`;
  const results: { entityType: string; id: string; code: string; title: string; route: string; status: string }[] = [];

  if (user.roleCode === 'SUPPLIER_PORTAL_USER' && user.supplierId) {
    const pos = await db.all<{ po_id: string; po_number: string; status: string }>(
      'SELECT po_id, po_number, status FROM purchase_orders WHERE supplier_id = ? AND lower(po_number) LIKE ? LIMIT 10',
      user.supplierId,
      like
    );
    for (const po of pos) {
      results.push({ entityType: 'PURCHASE_ORDER', id: po.po_id, code: po.po_number, title: `PO ${po.po_number}`, route: `/supplier/purchase-orders/${po.po_id}`, status: po.status });
    }
    const cars = await db.all<{ action_id: string; action_number: string; title: string; status: string }>(
      'SELECT action_id, action_number, title, status FROM corrective_actions WHERE supplier_id = ? AND (lower(action_number) LIKE ? OR lower(title) LIKE ?) LIMIT 6',
      user.supplierId,
      like,
      like
    );
    for (const c of cars) {
      results.push({ entityType: 'CORRECTIVE_ACTION', id: c.action_id, code: c.action_number, title: c.title, route: '/supplier/corrective-actions', status: c.status });
    }
    return results;
  }

  if (user.permissions.includes('demand.read')) {
    const dps = await db.all<{ demand_plan_id: string; plan_number: string; plan_name: string; status: string }>(
      'SELECT demand_plan_id, plan_number, plan_name, status FROM demand_plans WHERE lower(plan_number) LIKE ? OR lower(plan_name) LIKE ? LIMIT 5',
      like,
      like
    );
    for (const d of dps) {
      results.push({ entityType: 'DEMAND_PLAN', id: d.demand_plan_id, code: d.plan_number, title: d.plan_name, route: `/app/demand/plans/${d.demand_plan_id}`, status: d.status });
    }
    const dos = await db.all<{ dealer_order_id: string; order_number: string; status: string }>(
      'SELECT dealer_order_id, order_number, status FROM dealer_orders_demo WHERE lower(order_number) LIKE ? LIMIT 5',
      like
    );
    for (const o of dos) {
      results.push({ entityType: 'DEALER_ORDER', id: o.dealer_order_id, code: o.order_number, title: `Dealer Order ${o.order_number}`, route: '/app/demand/dealer-orders', status: o.status });
    }
  }
  if (user.permissions.includes('procurement.read')) {
    const sups = await db.all<{ supplier_id: string; supplier_code: string; supplier_name: string; status: string }>(
      'SELECT supplier_id, supplier_code, supplier_name, status FROM suppliers_demo WHERE lower(supplier_code) LIKE ? OR lower(supplier_name) LIKE ? LIMIT 5',
      like,
      like
    );
    for (const s of sups) {
      results.push({ entityType: 'SUPPLIER', id: s.supplier_id, code: s.supplier_code, title: s.supplier_name, route: `/app/procurement/suppliers/${s.supplier_id}`, status: s.status });
    }
    const prs = await db.all<{ pr_id: string; pr_number: string; status: string }>(
      'SELECT pr_id, pr_number, status FROM purchase_requests WHERE lower(pr_number) LIKE ? LIMIT 5',
      like
    );
    for (const pr of prs) {
      results.push({ entityType: 'PURCHASE_REQUEST', id: pr.pr_id, code: pr.pr_number, title: `Purchase Request ${pr.pr_number}`, route: '/app/procurement/purchase-requests', status: pr.status });
    }
    const pos = await db.all<{ po_id: string; po_number: string; status: string }>(
      'SELECT po_id, po_number, status FROM purchase_orders WHERE lower(po_number) LIKE ? LIMIT 5',
      like
    );
    for (const p of pos) {
      results.push({ entityType: 'PURCHASE_ORDER', id: p.po_id, code: p.po_number, title: `Purchase Order ${p.po_number}`, route: `/app/procurement/purchase-orders/${p.po_id}`, status: p.status });
    }
  }
  if (user.permissions.includes('production.read')) {
    const pps = await db.all<{ production_plan_id: string; plan_number: string; status: string }>(
      'SELECT production_plan_id, plan_number, status FROM production_plans WHERE lower(plan_number) LIKE ? LIMIT 5',
      like
    );
    for (const pp of pps) {
      results.push({ entityType: 'PRODUCTION_PLAN', id: pp.production_plan_id, code: pp.plan_number, title: `Production Plan ${pp.plan_number}`, route: `/app/production/plans/${pp.production_plan_id}`, status: pp.status });
    }
    const mfg = await db.all<{ production_order_id: string; order_number: string; status: string }>(
      'SELECT production_order_id, order_number, status FROM production_orders WHERE lower(order_number) LIKE ? LIMIT 5',
      like
    );
    for (const m of mfg) {
      results.push({ entityType: 'PRODUCTION_ORDER', id: m.production_order_id, code: m.order_number, title: `Production Order ${m.order_number}`, route: `/app/production/orders/${m.production_order_id}`, status: m.status });
    }
  }
  if (user.permissions.includes('inventory.read')) {
    const trfs = await db.all<{ transfer_id: string; transfer_number: string; status: string }>(
      'SELECT transfer_id, transfer_number, status FROM stock_transfers WHERE lower(transfer_number) LIKE ? LIMIT 5',
      like
    );
    for (const t of trfs) {
      results.push({ entityType: 'STOCK_TRANSFER', id: t.transfer_id, code: t.transfer_number, title: `Stock Transfer ${t.transfer_number}`, route: '/app/inventory/transfers', status: t.status });
    }
  }
  if (user.permissions.includes('logistics.read')) {
    const shps = await db.all<{ shipment_id: string; shipment_number: string; status: string }>(
      'SELECT shipment_id, shipment_number, status FROM shipments_demo WHERE lower(shipment_number) LIKE ? LIMIT 5',
      like
    );
    for (const s of shps) {
      results.push({ entityType: 'SHIPMENT', id: s.shipment_id, code: s.shipment_number, title: `Shipment ${s.shipment_number}`, route: `/app/logistics/shipments/${s.shipment_id}`, status: s.status });
    }
  }

  return results;
}

export async function listMasterData(db: DbClient) {
  return {
    regions: await db.all('SELECT * FROM regions ORDER BY region_code'),
    factories: await db.all('SELECT * FROM factories ORDER BY factory_code'),
    models: await db.all('SELECT * FROM vehicle_models_demo ORDER BY model_code'),
    parts: await db.all('SELECT * FROM parts_demo ORDER BY part_code'),
    warehouses: await db.all('SELECT * FROM warehouses_demo ORDER BY warehouse_code'),
    dealers: await db.all('SELECT * FROM dealers_demo ORDER BY dealer_code'),
    suppliers: await db.all('SELECT * FROM suppliers_demo ORDER BY supplier_code'),
    carriers: await db.all('SELECT * FROM carriers_demo ORDER BY carrier_code'),
  };
}

export async function createMasterEntity(
  db: DbClient,
  params: {
    entityType: 'MODEL' | 'PART' | 'WAREHOUSE' | 'DEALER' | 'CARRIER';
    payload: Record<string, unknown>;
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const p = params.payload;
    let id = '';
    try {
      if (params.entityType === 'MODEL') {
        id = newId('MOD');
        await db.run(
          `INSERT INTO vehicle_models_demo (model_id, model_code, model_name, variant_code, category_name, abc_class, status, data_status, is_synthetic)
           VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 'SYNTHETIC', 1)`,
          id,
          String(p.modelCode).trim().toUpperCase(),
          String(p.modelName).trim(),
          String(p.variantCode || 'STD').trim(),
          String(p.categoryName || 'Passenger').trim(),
          String(p.abcClass || 'A')
        );
      } else if (params.entityType === 'PART') {
        id = newId('PRT');
        await db.run(
          `INSERT INTO parts_demo (part_id, part_code, part_name, category, unit, status, data_status, is_synthetic)
           VALUES (?, ?, ?, ?, ?, 'ACTIVE', 'SYNTHETIC', 1)`,
          id,
          String(p.partCode).trim().toUpperCase(),
          String(p.partName).trim(),
          String(p.category || 'COMPONENT').trim(),
          String(p.unit || 'units').trim()
        );
      } else if (params.entityType === 'WAREHOUSE') {
        id = newId('WH');
        await db.run(
          `INSERT INTO warehouses_demo (warehouse_id, warehouse_code, warehouse_name, warehouse_type, region_id, location_label, status, data_status, is_synthetic)
           VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 'SYNTHETIC', 1)`,
          id,
          String(p.warehouseCode).trim().toUpperCase(),
          String(p.warehouseName).trim(),
          String(p.warehouseType || 'MIXED'),
          String(p.regionId || 'REG_JP'),
          String(p.locationLabel || 'Regional Hub')
        );
      } else if (params.entityType === 'DEALER') {
        id = newId('DLR');
        await db.run(
          `INSERT INTO dealers_demo (dealer_id, dealer_code, dealer_name, region_id, warehouse_id, location_label, status, data_status, is_synthetic)
           VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 'SYNTHETIC', 1)`,
          id,
          String(p.dealerCode).trim().toUpperCase(),
          String(p.dealerName).trim(),
          String(p.regionId || 'REG_JP'),
          p.warehouseId ? String(p.warehouseId) : null,
          String(p.locationLabel || 'Metro Network')
        );
      } else if (params.entityType === 'CARRIER') {
        id = newId('CAR');
        await db.run(
          `INSERT INTO carriers_demo (carrier_id, carrier_code, carrier_name, supported_modes, status, data_status, is_synthetic)
           VALUES (?, ?, ?, ?, 'ACTIVE', 'SYNTHETIC', 1)`,
          id,
          String(p.carrierCode).trim().toUpperCase(),
          String(p.carrierName).trim(),
          String(p.supportedModes || 'ROAD')
        );
      } else {
        throw new AppError(400, 'INVALID_ENTITY_TYPE', `Unsupported master entity type: ${params.entityType}`);
      }
    } catch (err) {
      if (err instanceof AppError) throw err;
      if (isUniqueConstraintError(err)) {
        throw new AppError(409, 'DUPLICATE_ENTITY_CODE', `${params.entityType} code already exists.`);
      }
      throw err;
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: `MASTER_${params.entityType}_CREATED`,
      entityType: params.entityType,
      entityId: id,
      after: p,
      requestId: params.requestId,
    });

    return { entityType: params.entityType, id, masterData: await listMasterData(db) };
  });
}

export async function updateMasterEntity(
  db: DbClient,
  params: {
    entityType: 'MODEL' | 'PART' | 'WAREHOUSE' | 'DEALER' | 'CARRIER';
    id: string;
    payload: Record<string, unknown>;
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const p = params.payload;
    if (params.entityType === 'MODEL') {
      await db.run(
        'UPDATE vehicle_models_demo SET model_name = COALESCE(?, model_name), abc_class = COALESCE(?, abc_class), status = COALESCE(?, status) WHERE model_id = ?',
        p.modelName ? String(p.modelName) : null,
        p.abcClass ? String(p.abcClass) : null,
        p.status ? String(p.status) : null,
        params.id
      );
    } else if (params.entityType === 'PART') {
      await db.run(
        'UPDATE parts_demo SET part_name = COALESCE(?, part_name), category = COALESCE(?, category), status = COALESCE(?, status) WHERE part_id = ?',
        p.partName ? String(p.partName) : null,
        p.category ? String(p.category) : null,
        p.status ? String(p.status) : null,
        params.id
      );
    } else if (params.entityType === 'WAREHOUSE') {
      await db.run(
        'UPDATE warehouses_demo SET warehouse_name = COALESCE(?, warehouse_name), location_label = COALESCE(?, location_label), status = COALESCE(?, status) WHERE warehouse_id = ?',
        p.warehouseName ? String(p.warehouseName) : null,
        p.locationLabel ? String(p.locationLabel) : null,
        p.status ? String(p.status) : null,
        params.id
      );
    } else if (params.entityType === 'DEALER') {
      await db.run(
        'UPDATE dealers_demo SET dealer_name = COALESCE(?, dealer_name), location_label = COALESCE(?, location_label), status = COALESCE(?, status) WHERE dealer_id = ?',
        p.dealerName ? String(p.dealerName) : null,
        p.locationLabel ? String(p.locationLabel) : null,
        p.status ? String(p.status) : null,
        params.id
      );
    } else if (params.entityType === 'CARRIER') {
      await db.run(
        'UPDATE carriers_demo SET carrier_name = COALESCE(?, carrier_name), supported_modes = COALESCE(?, supported_modes), status = COALESCE(?, status) WHERE carrier_id = ?',
        p.carrierName ? String(p.carrierName) : null,
        p.supportedModes ? String(p.supportedModes) : null,
        p.status ? String(p.status) : null,
        params.id
      );
    } else {
      throw new AppError(400, 'INVALID_ENTITY_TYPE', `Unsupported master entity type: ${params.entityType}`);
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: `MASTER_${params.entityType}_UPDATED`,
      entityType: params.entityType,
      entityId: params.id,
      after: p,
      requestId: params.requestId,
    });

    return { entityType: params.entityType, id: params.id, masterData: await listMasterData(db) };
  });
}

export async function listRolesWithPermissions(db: DbClient) {
  const roles = await db.all<{ role_id: string; role_code: string; role_name: string; description: string }>(
    'SELECT * FROM roles ORDER BY role_code ASC'
  );
  const allPerms = await db.all<{ permission_id: string; permission_code: string; description: string }>(
    'SELECT * FROM permissions ORDER BY permission_code ASC'
  );
  const mappings = await db.all<{ role_id: string; permission_id: string; permission_code: string }>(
    `SELECT rp.role_id, p.permission_id, p.permission_code
     FROM role_permissions rp
     JOIN permissions p ON p.permission_id = rp.permission_id`
  );

  return {
    roles: roles.map((r) => ({
      ...r,
      permissions: mappings.filter((m) => m.role_id === r.role_id).map((m) => m.permission_code),
    })),
    allPermissions: allPerms,
  };
}

export async function updateRolePermissions(
  db: DbClient,
  params: { roleId: string; permissionCodes: string[]; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, async () => {
    const role = await db.get<{ role_id: string; role_code: string }>('SELECT * FROM roles WHERE role_id = ?', params.roleId);
    if (!role) throw new AppError(404, 'NOT_FOUND', 'Role not found.');
    if (role.role_code === 'SYSTEM_ADMIN') {
      throw new AppError(409, 'PROTECTED_ROLE', 'SYSTEM_ADMIN permissions cannot be modified.');
    }

    const perms = await db.all<{ permission_id: string; permission_code: string }>('SELECT permission_id, permission_code FROM permissions');
    const permMap = new Map(perms.map((p) => [p.permission_code, p.permission_id]));

    await db.run('DELETE FROM role_permissions WHERE role_id = ?', role.role_id);
    for (const code of params.permissionCodes) {
      const pid = permMap.get(code);
      if (pid) {
        await db.run('INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?) ON CONFLICT DO NOTHING', role.role_id, pid);
      }
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'ROLE_PERMISSIONS_UPDATED',
      entityType: 'ROLE',
      entityId: role.role_id,
      after: { roleCode: role.role_code, permissionCodes: params.permissionCodes },
      requestId: params.requestId,
    });

    const listed = await listRolesWithPermissions(db);
    return listed.roles.find((r) => r.role_id === role.role_id);
  });
}

export async function updateSystemSetting(
  db: DbClient,
  params: { settingKey: string; settingValue: string; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, async () => {
    const existing = await db.get<{ setting_key: string; setting_value: string }>(
      'SELECT * FROM system_settings WHERE setting_key = ?',
      params.settingKey
    );
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'System setting not found.');
    await db.run(
      'UPDATE system_settings SET setting_value = ?, updated_by = ?, updated_at = ? WHERE setting_key = ?',
      String(params.settingValue),
      params.actor.userId,
      nowIso(),
      params.settingKey
    );
    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'SYSTEM_SETTING_UPDATED',
      entityType: 'SYSTEM_SETTING',
      entityId: params.settingKey,
      before: { value: existing.setting_value },
      after: { value: String(params.settingValue) },
      requestId: params.requestId,
    });
    return db.get('SELECT * FROM system_settings WHERE setting_key = ?', params.settingKey);
  });
}

export async function listAuditLogsPaginated(
  db: DbClient,
  filters?: { page?: number; pageSize?: number; q?: string; entityType?: string; action?: string }
) {
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (filters?.entityType) {
    where.push('upper(entity_type) = upper(?)');
    args.push(filters.entityType);
  }
  if (filters?.action) {
    where.push('upper(action) LIKE upper(?)');
    args.push(`%${filters.action}%`);
  }
  if (filters?.q) {
    const like = `%${filters.q.toLowerCase()}%`;
    where.push('(lower(actor_email) LIKE ? OR lower(entity_id) LIKE ? OR lower(action) LIKE ?)');
    args.push(like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = Number(((await db.get<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM audit_logs ${whereSql}`, ...args))?.cnt ?? 0));
  const page = Math.max(1, filters?.page ?? 1);
  const pageSize = Math.min(200, Math.max(1, filters?.pageSize ?? 50));
  const offset = (page - 1) * pageSize;

  const auditLogs = await db.all(
    `SELECT * FROM audit_logs ${whereSql} ORDER BY occurred_at DESC LIMIT ? OFFSET ?`,
    ...args,
    pageSize,
    offset
  );
  const workflowEvents = await db.all('SELECT * FROM workflow_events ORDER BY occurred_at DESC LIMIT 200');
  return { auditLogs, workflowEvents, pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) } };
}

export async function createUserAdmin(
  db: DbClient,
  params: { email: string; displayName: string; roleId: string; supplierId?: string | null; regionScope?: string; password: string; actor: AuthUser; requestId: string }
) {
  if (!params.email?.trim() || !params.displayName?.trim() || !params.password || params.password.length < 10) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Valid email, display name, and password (min 10 chars) are required.');
  }
  return withTransaction(db, async () => {
    const existing = await db.get('SELECT user_id FROM users WHERE lower(email) = ?', params.email.trim().toLowerCase());
    if (existing) throw new AppError(409, 'DUPLICATE_EMAIL', 'User with this email already exists.');
    const userId = newId('USR');
    const now = nowIso();
    const regionScope = params.regionScope?.trim().toUpperCase() || 'GLOBAL';
    await db.run(
      `INSERT INTO users (user_id, email, password_hash, display_name, role_id, supplier_id, region_scope, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`,
      userId,
      params.email.trim().toLowerCase(),
      hashPassword(params.password),
      params.displayName.trim(),
      params.roleId,
      params.supplierId ?? null,
      regionScope,
      now,
      now
    );

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'USER_CREATED',
      entityType: 'USER',
      entityId: userId,
      after: { email: params.email.trim().toLowerCase(), roleId: params.roleId, supplierId: params.supplierId ?? null, regionScope },
      requestId: params.requestId,
    });
    return db.get(
      'SELECT u.user_id, u.email, u.display_name, u.role_id, u.supplier_id, u.region_scope, u.status, r.role_code, r.role_name FROM users u JOIN roles r ON r.role_id = u.role_id WHERE u.user_id = ?',
      userId
    );
  });
}

export async function updateUserAdmin(
  db: DbClient,
  params: { userId: string; status?: 'ACTIVE' | 'INACTIVE'; roleId?: string; supplierId?: string | null; regionScope?: string; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, async () => {
    const existing = await db.get<{
      user_id: string;
      status: string;
      role_id: string;
      supplier_id: string | null;
      region_scope: string;
    }>('SELECT * FROM users WHERE user_id = ?', params.userId);
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'User not found.');
    const now = nowIso();
    const nextStatus = params.status ?? existing.status;
    const nextRole = params.roleId ?? existing.role_id;
    const nextSup = params.supplierId !== undefined ? params.supplierId : existing.supplier_id;
    const nextScope = params.regionScope !== undefined ? params.regionScope.trim().toUpperCase() || 'GLOBAL' : existing.region_scope;

    await db.run(
      'UPDATE users SET status = ?, role_id = ?, supplier_id = ?, region_scope = ?, updated_at = ? WHERE user_id = ?',
      nextStatus,
      nextRole,
      nextSup,
      nextScope,
      now,
      existing.user_id
    );
    if (nextStatus === 'INACTIVE') {
      await db.run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', now, existing.user_id);
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'USER_UPDATED',
      entityType: 'USER',
      entityId: existing.user_id,
      before: { status: existing.status, roleId: existing.role_id, regionScope: existing.region_scope },
      after: { status: nextStatus, roleId: nextRole, regionScope: nextScope },
      requestId: params.requestId,
    });
    return db.get(
      'SELECT u.user_id, u.email, u.display_name, u.role_id, u.supplier_id, u.region_scope, u.status, r.role_code, r.role_name FROM users u JOIN roles r ON r.role_id = u.role_id WHERE u.user_id = ?',
      existing.user_id
    );
  });
}
