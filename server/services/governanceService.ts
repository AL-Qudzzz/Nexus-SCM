import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';
import type { DbClient } from '../db/adapter.ts';
import { getSupabaseServiceClient, getSupabaseStatus } from '../db/supabaseClient.ts';
import type { AuthUser } from './authService.ts';
import { AppError, isUniqueConstraintError, newId, nowIso, sanitizeCsvCell, sha256 } from './helpers.ts';
import { recordAuditLog } from './workflowService.ts';
import { enqueueBackgroundJob } from './workerService.ts';
import { assertLocalStorageAllowed } from './storageService.ts';
import { hashPassword } from '../db/seed.ts';
import { withTransaction } from '../db/connection.ts';
import { extractWorkbookNotes, extractWorkbookRows } from './toyotaWorkbookParser.ts';
import { extractOicaWorkbookRows } from './oicaWorkbookParser.ts';
import { buildSupplyProvenanceFilter } from './demandService.ts';
import { getAllowedApprovalEntityTypes, isGlobalScope } from './scopePolicy.ts';

export async function getPublicHomeSummary(db: DbClient) {
  const latestGlobalSales = await db.get(
    `SELECT period_code, value, yoy_rate, source_document_code, data_status
     FROM public_supply_facts
     WHERE data_status IN ('REAL_PUBLIC', 'SYNTHETIC') AND measure_group = 'SALES' AND region_code = 'GLOBAL' AND scope_label = region_code AND period_grain = 'MONTHLY'
     ORDER BY CASE WHEN data_status = 'REAL_PUBLIC' THEN 0 WHEN source_document_code = 'USER-INPUT' OR source_sheet = 'MANUAL_CRUD' THEN 1 ELSE 2 END, period_code DESC LIMIT 1`
  );
  const latestGlobalProd = await db.get(
    `SELECT period_code, value, yoy_rate, source_document_code, data_status
     FROM public_supply_facts
     WHERE data_status IN ('REAL_PUBLIC', 'SYNTHETIC') AND measure_group = 'PRODUCTION' AND region_code = 'GLOBAL' AND scope_label = region_code AND period_grain = 'MONTHLY'
     ORDER BY CASE WHEN data_status = 'REAL_PUBLIC' THEN 0 WHEN source_document_code = 'USER-INPUT' OR source_sheet = 'MANUAL_CRUD' THEN 1 ELSE 2 END, period_code DESC LIMIT 1`
  );
  const latestExports = await db.get(
    `SELECT period_code, value, yoy_rate, source_document_code, data_status
     FROM public_supply_facts
     WHERE data_status IN ('REAL_PUBLIC', 'SYNTHETIC') AND measure_group = 'EXPORTS' AND region_code IN ('JAPAN', 'GLOBAL') AND scope_label = region_code AND period_grain = 'MONTHLY'
     ORDER BY CASE WHEN data_status = 'REAL_PUBLIC' THEN 0 WHEN source_document_code = 'USER-INPUT' OR source_sheet = 'MANUAL_CRUD' THEN 1 ELSE 2 END, CASE WHEN region_code = 'JAPAN' THEN 0 ELSE 1 END, period_code DESC LIMIT 1`
  );

  const supplierAgg = await db.get<{ fiscal_year: string; supplier_count: number; category: string }>(
    `SELECT fiscal_year, supplier_count, category
     FROM public_supplier_aggregates
     WHERE data_status = 'REAL_PUBLIC' AND category LIKE 'Total suppliers%'
     ORDER BY fiscal_year DESC
     LIMIT 1`
  );

  const sourceDocuments = await db.all(
    'SELECT source_document_id, document_code, title, source_type, publication_period, data_status, notes FROM source_documents ORDER BY document_code ASC'
  );

  return {
    latestGlobalSales,
    latestGlobalProd,
    latestExports,
    supplierAgg: supplierAgg ?? null,
    sourceDocuments,
  };
}

export async function computeLiveOperationalSummary(db: DbClient, user?: AuthUser) {
  const scoped = Boolean(user && !isGlobalScope(user));
  const scopeArgs = scoped ? [user!.regionScope!] : [];

  const [prodAgg, fgGrnAgg, dealerAgg, podAgg, poAgg, invAgg, manualFactAgg, manualBenchAgg] = await Promise.all([
    scoped
      ? db.get<{ planned: number; completed: number }>(
          `SELECT COALESCE(SUM(po.planned_qty), 0) as planned, COALESCE(SUM(po.completed_qty), 0) as completed
           FROM production_orders po
           JOIN factories f ON f.factory_id = po.factory_id
           JOIN regions r ON r.region_id = f.region_id
           WHERE po.status != 'CANCELLED' AND upper(r.region_code) = upper(?)`,
          ...scopeArgs
        )
      : db.get<{ planned: number; completed: number }>(
          "SELECT COALESCE(SUM(planned_qty), 0) as planned, COALESCE(SUM(completed_qty), 0) as completed FROM production_orders WHERE status != 'CANCELLED'"
        ),
    scoped
      ? db.get<{ qty: number }>(
          `SELECT COALESCE(SUM(gr.received_qty), 0) as qty
           FROM goods_receipts gr
           JOIN warehouses_demo w ON w.warehouse_id = gr.warehouse_id
           JOIN regions r ON r.region_id = w.region_id
           WHERE gr.source_type = 'PRODUCTION_COMPLETION' AND upper(r.region_code) = upper(?)`,
          ...scopeArgs
        )
      : db.get<{ qty: number }>("SELECT COALESCE(SUM(received_qty), 0) as qty FROM goods_receipts WHERE source_type = 'PRODUCTION_COMPLETION'"),
    scoped
      ? db.get<{ ordered: number; fulfilled: number }>(
          `SELECT COALESCE(SUM(l.quantity), 0) as ordered, COALESCE(SUM(l.fulfilled_qty), 0) as fulfilled
           FROM dealer_order_lines l
           JOIN dealer_orders_demo o ON o.dealer_order_id = l.dealer_order_id
           JOIN regions r ON r.region_id = o.region_id
           WHERE o.status != 'CANCELLED' AND upper(r.region_code) = upper(?)`,
          ...scopeArgs
        )
      : db.get<{ ordered: number; fulfilled: number }>(
          `SELECT COALESCE(SUM(l.quantity), 0) as ordered, COALESCE(SUM(l.fulfilled_qty), 0) as fulfilled
           FROM dealer_order_lines l
           JOIN dealer_orders_demo o ON o.dealer_order_id = l.dealer_order_id
           WHERE o.status != 'CANCELLED'`
        ),
    scoped
      ? db.get<{ accepted: number }>(
          `SELECT COALESCE(SUM(p.accepted_qty), 0) as accepted
           FROM proof_of_delivery p
           JOIN shipments_demo s ON s.shipment_id = p.shipment_id
           JOIN dealers_demo d ON d.dealer_id = s.dealer_id
           JOIN regions r ON r.region_id = d.region_id
           WHERE upper(r.region_code) = upper(?)`,
          ...scopeArgs
        )
      : db.get<{ accepted: number }>('SELECT COALESCE(SUM(accepted_qty), 0) as accepted FROM proof_of_delivery'),
    scoped
      ? db.get<{ ordered: number; received: number }>(
          `SELECT COALESCE(SUM(pol.ordered_qty), 0) as ordered, COALESCE(SUM(pol.received_qty), 0) as received
           FROM purchase_order_lines pol
           JOIN purchase_orders po ON po.po_id = pol.po_id
           JOIN warehouses_demo w ON w.warehouse_id = po.warehouse_id
           JOIN regions r ON r.region_id = w.region_id
           WHERE po.status NOT IN ('CANCELLED','REJECTED') AND upper(r.region_code) = upper(?)`,
          ...scopeArgs
        )
      : db.get<{ ordered: number; received: number }>(
          `SELECT COALESCE(SUM(pol.ordered_qty), 0) as ordered, COALESCE(SUM(pol.received_qty), 0) as received
           FROM purchase_order_lines pol
           JOIN purchase_orders po ON po.po_id = pol.po_id
           WHERE po.status NOT IN ('CANCELLED','REJECTED')`
        ),
    scoped
      ? db.get<{ on_hand: number; available: number }>(
          `SELECT COALESCE(SUM(b.on_hand), 0) as on_hand,
                  COALESCE(SUM(CASE WHEN (b.on_hand - b.reserved - b.quarantined - b.blocked) > 0 THEN (b.on_hand - b.reserved - b.quarantined - b.blocked) ELSE 0 END), 0) as available
           FROM inventory_balances b
           JOIN warehouses_demo w ON w.warehouse_id = b.warehouse_id
           JOIN regions r ON r.region_id = w.region_id
           WHERE upper(r.region_code) = upper(?)`,
          ...scopeArgs
        )
      : db.get<{ on_hand: number; available: number }>(
          `SELECT COALESCE(SUM(on_hand), 0) as on_hand,
                  COALESCE(SUM(CASE WHEN (on_hand - reserved - quarantined - blocked) > 0 THEN (on_hand - reserved - quarantined - blocked) ELSE 0 END), 0) as available
           FROM inventory_balances`
        ),
    db.get<{ cnt: number }>(
      "SELECT COUNT(*) as cnt FROM public_supply_facts WHERE source_document_code = 'USER-INPUT' OR source_sheet = 'MANUAL_CRUD'"
    ),
    db.get<{ cnt: number }>(
      "SELECT COUNT(*) as cnt FROM industry_production_benchmarks WHERE source_document_code = 'USER-BENCHMARK' OR source_sheet = 'MANUAL_CRUD'"
    ),
  ]);

  const productionPlannedQty = Number(prodAgg?.planned ?? 0);
  const productionCompletedQty = Number(prodAgg?.completed ?? 0);
  const dealerOrdersTotalQty = Number(dealerAgg?.ordered ?? 0);
  const dealerOrdersFulfilledQty = Number(dealerAgg?.fulfilled ?? 0);

  return {
    productionPlannedQty,
    productionCompletedQty,
    productionAttainmentPct:
      productionPlannedQty > 0 ? Number(((productionCompletedQty / productionPlannedQty) * 100).toFixed(1)) : 0,
    fgGrnPostedQty: Number(fgGrnAgg?.qty ?? 0),
    dealerOrdersTotalQty,
    dealerOrdersFulfilledQty,
    dealerFulfillmentPct:
      dealerOrdersTotalQty > 0 ? Number(((dealerOrdersFulfilledQty / dealerOrdersTotalQty) * 100).toFixed(1)) : 0,
    podDeliveredQty: Number(podAgg?.accepted ?? 0),
    poOrderedQty: Number(poAgg?.ordered ?? 0),
    poReceivedQty: Number(poAgg?.received ?? 0),
    totalInventoryOnHand: Number(invAgg?.on_hand ?? 0),
    totalInventoryAvailable: Number(invAgg?.available ?? 0),
    manualSupplyFactsCount: Number(manualFactAgg?.cnt ?? 0),
    manualBenchmarksCount: Number(manualBenchAgg?.cnt ?? 0),
  };
}

export async function getWorkspaceOverview(db: DbClient, user: AuthUser) {
  const latestSales = await db.get(
    `SELECT period_code, value, yoy_rate, source_document_code, data_status FROM public_supply_facts
     WHERE data_status IN ('REAL_PUBLIC', 'SYNTHETIC') AND measure_group = 'SALES' AND region_code = 'GLOBAL' AND scope_label = region_code AND period_grain = 'MONTHLY'
     ORDER BY period_code DESC, CASE WHEN data_status = 'REAL_PUBLIC' THEN 0 WHEN source_document_code = 'USER-INPUT' OR source_sheet = 'MANUAL_CRUD' THEN 1 ELSE 2 END LIMIT 1`
  );
  const latestProd = await db.get(
    `SELECT period_code, value, yoy_rate, source_document_code, data_status FROM public_supply_facts
     WHERE data_status IN ('REAL_PUBLIC', 'SYNTHETIC') AND measure_group = 'PRODUCTION' AND region_code = 'GLOBAL' AND scope_label = region_code AND period_grain = 'MONTHLY'
     ORDER BY period_code DESC, CASE WHEN data_status = 'REAL_PUBLIC' THEN 0 WHEN source_document_code = 'USER-INPUT' OR source_sheet = 'MANUAL_CRUD' THEN 1 ELSE 2 END LIMIT 1`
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

  const liveOperations = await computeLiveOperationalSummary(db, user);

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
    liveOperations,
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

function enrichBenchmarkRow<T extends Record<string, unknown>>(row: T) {
  const isUserInput = row.source_document_code === 'USER-BENCHMARK' || row.source_sheet === 'MANUAL_CRUD';
  const editable = Number(row.is_synthetic) === 1 && row.data_status !== 'INDUSTRY_CONTEXT';
  return {
    ...row,
    is_user_input: isUserInput,
    editable,
  };
}

export async function listIndustryBenchmarks(
  db: DbClient,
  filters?: { sourceMode?: 'ALL' | 'OFFICIAL' | 'OPERATIONAL' }
) {
  const mode = filters?.sourceMode ?? 'ALL';
  const where =
    mode === 'OFFICIAL'
      ? "WHERE data_status = 'INDUSTRY_CONTEXT' AND is_synthetic = 0"
      : mode === 'OPERATIONAL'
        ? "WHERE data_status = 'SYNTHETIC' AND is_synthetic = 1"
        : '';
  const rows = await db.all<Record<string, unknown>>(
    `SELECT * FROM industry_production_benchmarks ${where}
     ORDER BY CASE WHEN data_status = 'INDUSTRY_CONTEXT' THEN 0 WHEN source_document_code = 'USER-BENCHMARK' OR source_sheet = 'MANUAL_CRUD' THEN 1 ELSE 2 END, period_label DESC, country_or_region ASC`
  );
  return rows.map(enrichBenchmarkRow);
}

export async function createIndustryBenchmark(
  db: DbClient,
  params: {
    countryOrRegion: string;
    vehicleCategory: string;
    periodLabel: string;
    ytdValue: number;
    variationPct?: number | null;
    unit?: string;
    notes?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  const countryOrRegion = params.countryOrRegion.trim();
  const vehicleCategory = params.vehicleCategory.trim() || 'All Vehicles';
  const periodLabel = params.periodLabel.trim();
  if (!countryOrRegion || !periodLabel) {
    throw new AppError(400, 'VALIDATION_ERROR', 'countryOrRegion and periodLabel are required.');
  }
  if (!Number.isFinite(params.ytdValue) || params.ytdValue < 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'ytdValue must be a non-negative number.');
  }
  const unit = params.unit?.trim() || 'vehicles';
  const rowRef = params.notes?.trim() ? params.notes.trim().slice(0, 160) : `CRUD:${params.actor.email}`;
  const benchmarkId = newId('BMK');
  const now = nowIso();

  return withTransaction(db, async () => {
    try {
      await db.run(
        `INSERT INTO industry_production_benchmarks (
           benchmark_id, country_or_region, vehicle_category, period_label, ytd_value, variation_pct,
           unit, source_document_code, source_sheet, source_row_ref, import_batch_id, data_status, is_synthetic
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 'USER-BENCHMARK', 'MANUAL_CRUD', ?, NULL, 'SYNTHETIC', 1)`,
        benchmarkId,
        countryOrRegion,
        vehicleCategory,
        periodLabel,
        params.ytdValue,
        params.variationPct ?? null,
        unit,
        rowRef
      );
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throw new AppError(
          409,
          'DUPLICATE_BENCHMARK',
          `An operational benchmark for ${countryOrRegion} / ${vehicleCategory} / ${periodLabel} already exists.`
        );
      }
      throw err;
    }

    await db.run(
      `INSERT INTO data_lineage (
         lineage_id, entity_type, entity_id, source_document_id, source_document_code, source_file,
         source_sheet_or_page, source_row_reference, source_period, unit, import_batch_id,
         data_status, is_synthetic, created_by, created_at
       ) VALUES (?, 'OICA_BENCHMARK', ?, 'DOC-USER-INPUT-BENCHMARK', 'USER-BENCHMARK', 'operational-crud', 'MANUAL_CRUD', ?, ?, ?, NULL, 'SYNTHETIC', 1, ?, ?)`,
      newId('LIN'),
      benchmarkId,
      rowRef,
      periodLabel,
      unit,
      params.actor.userId,
      now
    );

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'BENCHMARK_CREATED',
      entityType: 'INDUSTRY_BENCHMARK',
      entityId: benchmarkId,
      after: { countryOrRegion, vehicleCategory, periodLabel, ytdValue: params.ytdValue, variationPct: params.variationPct ?? null },
      reason: params.notes,
      requestId: params.requestId,
    });

    const created = await db.get<Record<string, unknown>>('SELECT * FROM industry_production_benchmarks WHERE benchmark_id = ?', benchmarkId);
    return created ? enrichBenchmarkRow(created) : created;
  });
}

export async function updateIndustryBenchmark(
  db: DbClient,
  params: {
    benchmarkId: string;
    countryOrRegion?: string;
    vehicleCategory?: string;
    periodLabel?: string;
    ytdValue?: number;
    variationPct?: number | null;
    unit?: string;
    notes?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const existing = await db.get<{
      benchmark_id: string;
      country_or_region: string;
      vehicle_category: string;
      period_label: string;
      ytd_value: number | null;
      variation_pct: number | null;
      unit: string;
      source_row_ref: string;
      data_status: string;
      is_synthetic: number;
    }>('SELECT * FROM industry_production_benchmarks WHERE benchmark_id = ?', params.benchmarkId);
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Industry benchmark record not found.');
    if (existing.data_status === 'INDUSTRY_CONTEXT' || Number(existing.is_synthetic) === 0) {
      throw new AppError(
        403,
        'OFFICIAL_RECORD_PROTECTED',
        'Official imported OICA benchmark records cannot be modified directly. Create an operational benchmark instead.'
      );
    }

    const nextCountry = params.countryOrRegion?.trim() || existing.country_or_region;
    const nextCategory = params.vehicleCategory?.trim() || existing.vehicle_category;
    const nextPeriod = params.periodLabel?.trim() || existing.period_label;
    const nextVal = params.ytdValue !== undefined ? Number(params.ytdValue) : Number(existing.ytd_value ?? 0);
    if (!Number.isFinite(nextVal) || nextVal < 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'ytdValue must be a non-negative number.');
    }
    const nextRowRef = params.notes !== undefined ? params.notes.trim().slice(0, 160) || `CRUD:${params.actor.email}` : existing.source_row_ref;

    try {
      await db.run(
        `UPDATE industry_production_benchmarks
         SET country_or_region = ?, vehicle_category = ?, period_label = ?, ytd_value = ?, variation_pct = ?,
             unit = ?, source_sheet = 'MANUAL_CRUD', source_row_ref = ?
         WHERE benchmark_id = ?`,
        nextCountry,
        nextCategory,
        nextPeriod,
        nextVal,
        params.variationPct !== undefined ? params.variationPct : existing.variation_pct,
        params.unit?.trim() || existing.unit,
        nextRowRef,
        existing.benchmark_id
      );
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throw new AppError(409, 'DUPLICATE_BENCHMARK', 'Another benchmark with the same country, category, and period already exists.');
      }
      throw err;
    }

    await db.run(
      `INSERT INTO data_lineage (
         lineage_id, entity_type, entity_id, source_document_id, source_document_code, source_file,
         source_sheet_or_page, source_row_reference, source_period, data_status, is_synthetic, created_by, created_at
       ) VALUES (?, 'INDUSTRY_BENCHMARK', ?, 'DOC-USER-INPUT-BENCHMARK', 'USER-BENCHMARK', 'operational-crud', 'MANUAL_CRUD', ?, ?, 'SYNTHETIC', 1, ?, ?)`,
      newId('LIN'),
      existing.benchmark_id,
      nextRowRef,
      nextPeriod,
      params.actor.userId,
      nowIso()
    );

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'BENCHMARK_UPDATED',
      entityType: 'INDUSTRY_BENCHMARK',
      entityId: existing.benchmark_id,
      before: { countryOrRegion: existing.country_or_region, periodLabel: existing.period_label, ytdValue: existing.ytd_value },
      after: { countryOrRegion: nextCountry, periodLabel: nextPeriod, ytdValue: nextVal },
      reason: params.notes,
      requestId: params.requestId,
    });

    const updated = await db.get<Record<string, unknown>>('SELECT * FROM industry_production_benchmarks WHERE benchmark_id = ?', existing.benchmark_id);
    return updated ? enrichBenchmarkRow(updated) : updated;
  });
}

export async function deleteIndustryBenchmark(
  db: DbClient,
  params: { benchmarkId: string; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, async () => {
    const existing = await db.get<{
      benchmark_id: string;
      country_or_region: string;
      period_label: string;
      data_status: string;
      is_synthetic: number;
    }>('SELECT benchmark_id, country_or_region, period_label, data_status, is_synthetic FROM industry_production_benchmarks WHERE benchmark_id = ?', params.benchmarkId);
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Industry benchmark record not found.');
    if (existing.data_status === 'INDUSTRY_CONTEXT' || Number(existing.is_synthetic) === 0) {
      throw new AppError(403, 'OFFICIAL_RECORD_PROTECTED', 'Official imported OICA benchmark records cannot be deleted.');
    }

    await db.run('DELETE FROM industry_production_benchmarks WHERE benchmark_id = ?', existing.benchmark_id);
    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'BENCHMARK_DELETED',
      entityType: 'INDUSTRY_BENCHMARK',
      entityId: existing.benchmark_id,
      before: existing,
      requestId: params.requestId,
    });
    return { deleted: true, benchmark_id: existing.benchmark_id };
  });
}

export async function getExecutiveReportData(db: DbClient) {
  const toyotaMonthly = await db.all(
    `SELECT period_code, measure_group, region_code, value, yoy_rate, source_document_code, data_status
     FROM public_supply_facts
     WHERE data_status = 'REAL_PUBLIC' AND is_synthetic = 0 AND period_grain = 'MONTHLY' AND region_code = 'GLOBAL' AND scope_label = region_code
     ORDER BY period_code ASC`
  );

  const toyotaAnnual = await db.all(
    `SELECT period_code, measure_group, region_code, value, yoy_rate, region_mapping_version, source_document_code, data_status
     FROM public_supply_facts
     WHERE data_status = 'REAL_PUBLIC' AND is_synthetic = 0 AND period_grain = 'ANNUAL' AND region_code = 'GLOBAL' AND scope_label = region_code
     ORDER BY period_code ASC`
  );

  const operationalMonthly = await db.all(
    `SELECT p.fact_id, p.period_code, p.measure_group, p.region_code, p.value, p.yoy_rate, p.source_document_code, p.data_status
     FROM public_supply_facts p
     WHERE p.data_status = 'SYNTHETIC' AND p.is_synthetic = 1 AND p.period_grain = 'MONTHLY' AND p.region_code = 'GLOBAL' AND p.scope_label = p.region_code
       AND ((p.source_document_code = 'USER-INPUT' OR p.source_sheet = 'MANUAL_CRUD')
         OR NOT EXISTS (
           SELECT 1 FROM public_supply_facts u
           WHERE u.measure_group = p.measure_group AND u.scope_label = p.scope_label AND u.region_code = p.region_code
             AND u.period_code = p.period_code AND u.period_grain = p.period_grain AND u.period_type = p.period_type
             AND (u.source_document_code = 'USER-INPUT' OR u.source_sheet = 'MANUAL_CRUD')
         ))
     ORDER BY p.period_code ASC`
  );

  const operationalAnnual = await db.all(
    `SELECT p.fact_id, p.period_code, p.measure_group, p.region_code, p.value, p.yoy_rate, p.region_mapping_version, p.source_document_code, p.data_status
     FROM public_supply_facts p
     WHERE p.data_status = 'SYNTHETIC' AND p.is_synthetic = 1 AND p.period_grain = 'ANNUAL' AND p.region_code = 'GLOBAL' AND p.scope_label = p.region_code
       AND ((p.source_document_code = 'USER-INPUT' OR p.source_sheet = 'MANUAL_CRUD')
         OR NOT EXISTS (
           SELECT 1 FROM public_supply_facts u
           WHERE u.measure_group = p.measure_group AND u.scope_label = p.scope_label AND u.region_code = p.region_code
             AND u.period_code = p.period_code AND u.period_grain = p.period_grain AND u.period_type = p.period_type
             AND (u.source_document_code = 'USER-INPUT' OR u.source_sheet = 'MANUAL_CRUD')
         ))
     ORDER BY p.period_code ASC`
  );

  // Merged series per period (REAL_PUBLIC > user input > baseline). OICA stays out of it.
  const combinedSeries = (grain: 'MONTHLY' | 'ANNUAL') =>
    db.all(
      `SELECT p.period_code, p.measure_group, p.region_code, p.value, p.yoy_rate, p.source_document_code, p.data_status
       FROM public_supply_facts p
       WHERE p.period_grain = ? AND p.region_code = 'GLOBAL' AND p.scope_label = p.region_code
         AND ${buildSupplyProvenanceFilter('p', 'COMBINED')}
       ORDER BY p.period_code ASC`,
      grain
    );
  const [combinedMonthly, combinedAnnual] = await Promise.all([combinedSeries('MONTHLY'), combinedSeries('ANNUAL')]);

  const oicaBenchmarks = await db.all(
    `SELECT * FROM industry_production_benchmarks WHERE data_status = 'INDUSTRY_CONTEXT' AND is_synthetic = 0 ORDER BY period_label DESC, country_or_region ASC`
  );

  const [allBenchmarks, supplierAggregates, liveOperationalSummary] = await Promise.all([
    listIndustryBenchmarks(db, { sourceMode: 'ALL' }),
    db.all('SELECT * FROM public_supplier_aggregates ORDER BY fiscal_year DESC'),
    computeLiveOperationalSummary(db),
  ]);

  return {
    combinedMonthly,
    combinedAnnual,
    toyotaMonthly,
    toyotaAnnual,
    operationalMonthly,
    operationalAnnual,
    oicaBenchmarks,
    allBenchmarks,
    supplierAggregates,
    liveOperationalSummary,
    isolationNotice:
      'OICA world vehicle production benchmarks (INDUSTRY_CONTEXT) are strictly isolated from Toyota public actuals (REAL_PUBLIC) and operational baseline/user entries (SYNTHETIC).',
  };
}

export async function buildDatasetExport(
  db: DbClient,
  params: { dataset: string; format: 'csv' | 'json'; actor: AuthUser; requestId: string }
) {
  let rows: Record<string, unknown>[] = [];
  let provenance = 'SYNTHETIC';
  let sourceRef = 'SCM Nexus Operational Store';

  const deriveSourceRef = (list: Record<string, unknown>[], fallback: string) => {
    const codes = [...new Set(list.map((r) => String(r.source_document_code ?? '')).filter(Boolean))];
    return codes.length ? codes.join(', ') : fallback;
  };

  if (params.dataset === 'public_sales') {
    rows = await db.all<Record<string, unknown>>(
      "SELECT * FROM public_supply_facts WHERE data_status = 'REAL_PUBLIC' AND is_synthetic = 0 ORDER BY period_grain, period_code"
    );
    provenance = 'REAL_PUBLIC';
    sourceRef = deriveSourceRef(rows, 'No verified public snapshot imported');
  } else if (params.dataset === 'operational_sales') {
    rows = await db.all<Record<string, unknown>>(
      "SELECT * FROM public_supply_facts WHERE data_status = 'SYNTHETIC' AND is_synthetic = 1 ORDER BY period_grain, period_code"
    );
    provenance = 'SYNTHETIC';
    sourceRef = deriveSourceRef(rows, 'USER-INPUT / DEMO-TOYOTA');
  } else if (params.dataset === 'oica_benchmark') {
    rows = await db.all<Record<string, unknown>>(
      "SELECT * FROM industry_production_benchmarks WHERE data_status = 'INDUSTRY_CONTEXT' AND is_synthetic = 0"
    );
    provenance = 'INDUSTRY_CONTEXT';
    sourceRef = deriveSourceRef(rows, 'No verified OICA benchmark imported');
  } else if (params.dataset === 'all_benchmarks') {
    rows = await db.all<Record<string, unknown>>(
      'SELECT * FROM industry_production_benchmarks ORDER BY data_status ASC, period_label DESC, country_or_region ASC'
    );
    provenance = 'MIXED_ISOLATED';
    sourceRef = deriveSourceRef(rows, 'USER-BENCHMARK / DEMO-OICA');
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
            disclaimer: 'Public actuals (REAL_PUBLIC), OICA benchmarks (INDUSTRY_CONTEXT), and operational workflows (SYNTHETIC) remain separated.',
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
    sourceType: 'TOYOTA_MONTHLY_RESULTS' | 'OICA_BENCHMARK';
    sourceDocumentCode?: string;
    uploadDir: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  if (!params.sourceDocumentCode) {
    throw new AppError(400, 'SOURCE_DOCUMENT_REQUIRED', 'Select the source document before staging this import.');
  }
  const sourceDocument = await db.get<{
    source_document_id: string;
    source_type: string;
    data_status: string;
  }>(
    'SELECT source_document_id, source_type, data_status FROM source_documents WHERE document_code = ?',
    params.sourceDocumentCode
  );
  if (!sourceDocument) throw new AppError(404, 'SOURCE_DOCUMENT_NOT_FOUND', 'Selected source document was not found.');
  if (sourceDocument.source_type !== params.sourceType) {
    throw new AppError(400, 'SOURCE_TYPE_MISMATCH', 'Selected source document does not match the dataset type.');
  }
  const expectedDataStatus = params.sourceType === 'TOYOTA_MONTHLY_RESULTS' ? 'REAL_PUBLIC' : 'INDUSTRY_CONTEXT';
  if (sourceDocument.data_status !== expectedDataStatus) {
    throw new AppError(400, 'SOURCE_STATUS_MISMATCH', 'Selected source document has an incompatible data classification.');
  }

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
    if (error) {
      throw new AppError(502, 'STORAGE_UPLOAD_FAILED', `Supabase Storage upload failed: ${error.message}`);
    }
    storedRemotely = true;
    storageKey = relStorageKey;
  }

  if (!storedRemotely) {
    assertLocalStorageAllowed();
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
  const parsedRows = params.sourceType === 'OICA_BENCHMARK'
    ? extractOicaWorkbookRows(workbook)
    : extractWorkbookRows(workbook, params.sourceType);
  const sourceNotes = extractWorkbookNotes(workbook);
  const notesMetadata = [
    `Uploaded ${sheets.length} sheet(s), parsed ${parsedRows.length} row(s)`,
    ...sourceNotes.map((note) => `${note.sheetName}!R${note.sourceRow}: ${note.text}`),
  ].join('\n');

  return withTransaction(db, async () => {
    await db.run(
      `INSERT INTO import_batches (batch_id, source_document_id, source_type, file_name, storage_key, checksum, status, uploaded_by, started_at, row_count, sheets_json, notes_metadata)
       VALUES (?, ?, ?, ?, ?, ?, 'STAGED', ?, ?, ?, ?, ?)`,
      batchId,
      sourceDocument.source_document_id,
      params.sourceType,
      safeBase,
      storageKey,
      checksum,
      params.actor.userId,
      now,
      parsedRows.length,
      JSON.stringify(sheets),
      notesMetadata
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
            const category = String(payload.vehicle_category ?? 'All Vehicles').trim();
            const valRaw = payload.ytd_value ?? payload.value;
            const val = valRaw === null || valRaw === undefined || valRaw === '' ? null : Number(valRaw);
            const variationRaw = payload.variation_pct;
            const variation = variationRaw === null || variationRaw === undefined || variationRaw === ''
              ? null
              : Number(variationRaw);

            if (!country || !category || !period || val === null || !Number.isFinite(val) || (variation !== null && !Number.isFinite(variation))) {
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
            const key = `${country}|${category}|${period}`;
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
                vehicle_category: category,
                period_label: period,
                ytd_value: val,
                variation_pct: variation,
                source_column_reference: payload.source_column_reference ? String(payload.source_column_reference) : null,
              }),
              'ACCEPTED',
              r.import_row_id
            );
          } else {
            if (payload._parserMode === 'TOYOTA_DETAIL_UNMAPPED') {
              rejected++;
              await db.run('UPDATE import_rows SET normalized_payload_json = ?, validation_status = ? WHERE import_row_id = ?', null, 'REJECTED', r.import_row_id);
              await db.run(
                `INSERT INTO data_quality_issues (issue_id, batch_id, row_reference, field_name, issue_code, severity, message, resolution_status, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)`,
                newId('DQI'),
                batchId,
                rowRef,
                'detail_label',
                'UNMAPPED_TOYOTA_DETAIL_SCOPE',
                'ERROR',
                `Toyota detail row scope is not mapped: ${String(payload.detail_label ?? 'unknown label')}.`,
                now
              );
              continue;
            }

            const measure = String(payload.measure_group ?? payload.measure ?? 'SALES').toUpperCase();
            const region = String(payload.region_code ?? payload.region ?? 'GLOBAL').toUpperCase();
            const scopeLabel = String(payload.scope_label ?? region).trim();
            const countryName = typeof payload.country_name === 'string' ? payload.country_name.trim() || null : null;
            const period = String(payload.period_code ?? payload.period ?? '').trim();
            const grain = /^\d{4}-\d{2}$/.test(period) ? 'MONTHLY' : /^\d{4}$/.test(period) ? 'ANNUAL' : null;
            const valRaw = payload.value;
            const val = valRaw === null || valRaw === undefined || valRaw === '' ? null : Number(valRaw);

            if (!scopeLabel || !grain || val === null || !Number.isFinite(val) || val < 0) {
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
            const key = `${measure}|${scopeLabel}|${region}|${period}|${grain}`;
            if (seenKeys.has(key)) {
              dup++;
              await db.run('UPDATE import_rows SET normalized_payload_json = ?, validation_status = ? WHERE import_row_id = ?', null, 'DUPLICATE_SKIPPED', r.import_row_id);
              continue;
            }
            seenKeys.add(key);
            accepted++;

            const existingFact = await db.get<{ value: number | null; source_document_code: string }>(
              `SELECT value, source_document_code FROM public_supply_facts
               WHERE measure_group = ? AND scope_label = ? AND region_code = ? AND period_code = ? AND period_grain = ? AND data_status = 'REAL_PUBLIC'
               LIMIT 1`,
              measure,
              scopeLabel,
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
                scope_label: scopeLabel,
                country_name: countryName,
                period_code: period,
                period_grain: grain,
                value: val,
                yoy_rate: payload.yoy_rate !== undefined && payload.yoy_rate !== null ? Number(payload.yoy_rate) : null,
                source_column_reference: payload.source_column_reference ?? (payload.source_column === undefined ? null : String(payload.source_column)),
                region_mapping_version: Number(period.slice(0, 4)) <= 2021 ? 'PRE_2022_01' : 'POST_2022_01',
              }),
              'ACCEPTED',
              r.import_row_id
            );
          }
        }

        const nextStatus = accepted > 0 ? 'VALIDATED' : 'VALIDATION_FAILED';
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
    const batch = await db.get<{
      batch_id: string;
      source_document_id: string | null;
      source_type: string;
      file_name: string;
      status: string;
      source_document_code: string | null;
    }>(
      `SELECT ib.*, sd.document_code AS source_document_code
       FROM import_batches ib LEFT JOIN source_documents sd ON sd.source_document_id = ib.source_document_id
       WHERE ib.batch_id = ?`,
      batchId
    );
    if (!batch) throw new AppError(404, 'NOT_FOUND', 'Import batch not found.');
    if (batch.status !== 'VALIDATED') {
      throw new AppError(409, 'INVALID_STATE', 'Only VALIDATED import batches can be published.');
    }
    if (!batch.source_document_code) {
      throw new AppError(409, 'SOURCE_DOCUMENT_REQUIRED', 'Import batch must be linked to a source document before publishing.');
    }

    const acceptedRows = await db.all<{
      import_row_id: string;
      sheet_name: string;
      source_row: number;
      normalized_payload_json: string;
    }>("SELECT * FROM import_rows WHERE batch_id = ? AND validation_status = 'ACCEPTED'", batchId);

    const reconciliations = await db.all<{ natural_key: string; selected_snapshot: string }>(
      'SELECT natural_key, selected_snapshot FROM snapshot_reconciliations WHERE batch_id = ?',
      batchId
    );
    const reconciliationByKey = new Map(reconciliations.map((rec) => [rec.natural_key, rec.selected_snapshot]));

    const now = nowIso();
    let publishedCount = 0;
    let skippedByReconciliationCount = 0;

    if (batch.source_type === 'OICA_BENCHMARK') {
      for (const r of acceptedRows) {
        const p = JSON.parse(r.normalized_payload_json);
        const bid = newId('OICA');
        await db.run(
          `INSERT INTO industry_production_benchmarks (benchmark_id, country_or_region, vehicle_category, period_label, ytd_value, variation_pct, unit, source_document_code, source_sheet, source_row_ref, import_batch_id, data_status, is_synthetic)
           VALUES (?, ?, ?, ?, ?, ?, 'vehicles', ?, ?, ?, ?, 'INDUSTRY_CONTEXT', 0)
           ON CONFLICT(country_or_region, vehicle_category, period_label, source_document_code) DO UPDATE SET ytd_value = excluded.ytd_value, variation_pct = excluded.variation_pct, source_sheet = excluded.source_sheet, source_row_ref = excluded.source_row_ref, import_batch_id = excluded.import_batch_id`,
          bid,
          p.country_or_region,
          p.vehicle_category,
          p.period_label,
          p.ytd_value,
          p.variation_pct,
          batch.source_document_code,
          r.sheet_name,
          `R${r.source_row}`,
          batchId
        );
        const storedBenchmark = await db.get<{ benchmark_id: string }>(
          `SELECT benchmark_id FROM industry_production_benchmarks
           WHERE country_or_region = ? AND vehicle_category = ? AND period_label = ? AND source_document_code = ?`,
          p.country_or_region,
          p.vehicle_category,
          p.period_label,
          batch.source_document_code
        );
        await db.run(
          `INSERT INTO data_lineage (lineage_id, entity_type, entity_id, source_document_id, source_document_code, source_file, source_sheet_or_page, source_row_reference, source_column_reference, source_period, import_batch_id, data_status, is_synthetic, created_by, created_at)
           VALUES (?, 'OICA_BENCHMARK', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'INDUSTRY_CONTEXT', 0, ?, ?)`,
          newId('LIN'),
          storedBenchmark?.benchmark_id ?? bid,
          batch.source_document_id,
          batch.source_document_code,
          batch.file_name,
          r.sheet_name,
          `R${r.source_row}`,
          p.source_column_reference ?? null,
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
        const naturalKey = `${p.measure_group}|${p.scope_label}|${p.region_code}|${p.period_code}|${p.period_grain}`;
        if (reconciliationByKey.get(naturalKey) === 'PRIMARY') {
          skippedByReconciliationCount++;
          continue;
        }
        const fid = newId('FACT');
        const periodStart = p.period_grain === 'MONTHLY' ? `${p.period_code}-01` : `${p.period_code}-01-01`;
        await db.run(
          `INSERT INTO public_supply_facts (fact_id, measure_group, scope_label, region_code, country_name, period_code, period_start, period_grain, period_type, value, yoy_rate, unit, region_mapping_version, source_document_code, source_sheet, source_row_ref, import_batch_id, data_status, is_synthetic)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTUAL', ?, ?, 'vehicles', ?, ?, ?, ?, ?, 'REAL_PUBLIC', 0)
           ON CONFLICT(measure_group, scope_label, region_code, period_code, period_grain, period_type, source_document_code) DO UPDATE SET country_name = excluded.country_name, value = excluded.value, yoy_rate = excluded.yoy_rate, region_mapping_version = excluded.region_mapping_version, source_sheet = excluded.source_sheet, source_row_ref = excluded.source_row_ref, import_batch_id = excluded.import_batch_id`,
          fid,
          p.measure_group,
          p.scope_label,
          p.region_code,
          p.country_name,
          p.period_code,
          periodStart,
          p.period_grain,
          p.value,
          p.yoy_rate,
          p.region_mapping_version,
          batch.source_document_code,
          r.sheet_name,
          `R${r.source_row}`,
          batchId
        );
        const storedFact = await db.get<{ fact_id: string }>(
          `SELECT fact_id FROM public_supply_facts
           WHERE measure_group = ? AND scope_label = ? AND region_code = ? AND period_code = ? AND period_grain = ? AND period_type = 'ACTUAL' AND source_document_code = ?`,
          p.measure_group,
          p.scope_label,
          p.region_code,
          p.period_code,
          p.period_grain,
          batch.source_document_code
        );
        await db.run(
          `INSERT INTO data_lineage (lineage_id, entity_type, entity_id, source_document_id, source_document_code, source_file, source_sheet_or_page, source_row_reference, source_column_reference, source_period, period_grain, region_mapping_version, import_batch_id, data_status, is_synthetic, created_by, created_at)
           VALUES (?, 'PUBLIC_SUPPLY_FACT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'REAL_PUBLIC', 0, ?, ?)`,
          newId('LIN'),
          storedFact?.fact_id ?? fid,
          batch.source_document_id,
          batch.source_document_code,
          batch.file_name,
          r.sheet_name,
          `R${r.source_row}`,
          p.source_column_reference ?? null,
          p.period_code,
          p.period_grain,
          p.region_mapping_version,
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
      after: { publishedCount, skippedByReconciliationCount },
      requestId,
    });

    const detail = await getImportBatchDetail(db, batchId);
    return { ...detail, publishedCount, skippedByReconciliationCount };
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

const VALID_WAREHOUSE_TYPES = ['RAW_MATERIAL', 'FINISHED_GOODS', 'DEALER', 'MIXED'] as const;
const VALID_ACTIVE_STATUSES = ['ACTIVE', 'INACTIVE'] as const;

export type MasterEntityType = 'MODEL' | 'PART' | 'WAREHOUSE' | 'DEALER' | 'CARRIER' | 'FACTORY' | 'SUPPLIER';

export async function createMasterEntity(
  db: DbClient,
  params: {
    entityType: MasterEntityType;
    payload: Record<string, unknown>;
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const p = params.payload;
    let id = '';
    const requireNonEmpty = (val: unknown, field: string) => {
      const s = typeof val === 'string' ? val.trim() : '';
      if (!s) throw new AppError(400, 'VALIDATION_ERROR', `${field} is required.`);
      return s;
    };
    try {
      if (params.entityType === 'MODEL') {
        const modelCode = requireNonEmpty(p.modelCode, 'modelCode').toUpperCase();
        const modelName = requireNonEmpty(p.modelName, 'modelName');
        id = newId('MOD');
        await db.run(
          `INSERT INTO vehicle_models_demo (model_id, model_code, model_name, variant_code, category_name, abc_class, status, data_status, is_synthetic)
           VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 'SYNTHETIC', 1)`,
          id,
          modelCode,
          modelName,
          String(p.variantCode || 'STD').trim(),
          String(p.categoryName || 'Passenger').trim(),
          String(p.abcClass || 'A').trim().toUpperCase()
        );
      } else if (params.entityType === 'PART') {
        const partCode = requireNonEmpty(p.partCode, 'partCode').toUpperCase();
        const partName = requireNonEmpty(p.partName, 'partName');
        id = newId('PRT');
        await db.run(
          `INSERT INTO parts_demo (part_id, part_code, part_name, category, unit, status, data_status, is_synthetic)
           VALUES (?, ?, ?, ?, ?, 'ACTIVE', 'SYNTHETIC', 1)`,
          id,
          partCode,
          partName,
          String(p.category || 'COMPONENT').trim(),
          String(p.unit || 'units').trim()
        );
      } else if (params.entityType === 'WAREHOUSE') {
        const warehouseCode = requireNonEmpty(p.warehouseCode, 'warehouseCode').toUpperCase();
        const warehouseName = requireNonEmpty(p.warehouseName, 'warehouseName');
        const warehouseType = String(p.warehouseType || 'MIXED').trim().toUpperCase();
        if (!VALID_WAREHOUSE_TYPES.includes(warehouseType as (typeof VALID_WAREHOUSE_TYPES)[number])) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            `Invalid warehouseType '${warehouseType}'. Must be one of: ${VALID_WAREHOUSE_TYPES.join(', ')}.`
          );
        }
        id = newId('WH');
        await db.run(
          `INSERT INTO warehouses_demo (warehouse_id, warehouse_code, warehouse_name, warehouse_type, region_id, location_label, status, data_status, is_synthetic)
           VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 'SYNTHETIC', 1)`,
          id,
          warehouseCode,
          warehouseName,
          warehouseType,
          String(p.regionId || 'REG_JP'),
          String(p.locationLabel || 'Regional Hub').trim()
        );
      } else if (params.entityType === 'DEALER') {
        const dealerCode = requireNonEmpty(p.dealerCode, 'dealerCode').toUpperCase();
        const dealerName = requireNonEmpty(p.dealerName, 'dealerName');
        id = newId('DLR');
        await db.run(
          `INSERT INTO dealers_demo (dealer_id, dealer_code, dealer_name, region_id, warehouse_id, location_label, status, data_status, is_synthetic)
           VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 'SYNTHETIC', 1)`,
          id,
          dealerCode,
          dealerName,
          String(p.regionId || 'REG_JP'),
          p.warehouseId ? String(p.warehouseId) : null,
          String(p.locationLabel || 'Metro Network').trim()
        );
      } else if (params.entityType === 'CARRIER') {
        const carrierCode = requireNonEmpty(p.carrierCode, 'carrierCode').toUpperCase();
        const carrierName = requireNonEmpty(p.carrierName, 'carrierName');
        id = newId('CAR');
        await db.run(
          `INSERT INTO carriers_demo (carrier_id, carrier_code, carrier_name, supported_modes, status, data_status, is_synthetic)
           VALUES (?, ?, ?, ?, 'ACTIVE', 'SYNTHETIC', 1)`,
          id,
          carrierCode,
          carrierName,
          String(p.supportedModes || 'ROAD').trim()
        );
      } else if (params.entityType === 'FACTORY') {
        const factoryCode = requireNonEmpty(p.factoryCode, 'factoryCode').toUpperCase();
        const factoryName = requireNonEmpty(p.factoryName, 'factoryName');
        id = newId('FAC');
        await db.run(
          `INSERT INTO factories (factory_id, factory_code, factory_name, region_id, location_label, process_scope, status, data_status, is_synthetic)
           VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 'SYNTHETIC', 1)`,
          id,
          factoryCode,
          factoryName,
          String(p.regionId || 'REG_JP'),
          String(p.locationLabel || 'Regional Plant').trim(),
          String(p.processScope || 'Final Assembly').trim()
        );
      } else if (params.entityType === 'SUPPLIER') {
        const supplierCode = requireNonEmpty(p.supplierCode, 'supplierCode').toUpperCase();
        const supplierName = requireNonEmpty(p.supplierName, 'supplierName');
        const contactEmail = requireNonEmpty(p.contactEmail, 'contactEmail').toLowerCase();
        id = newId('SUP');
        await db.run(
          `INSERT INTO suppliers_demo (supplier_id, supplier_code, supplier_name, region_id, category, contact_name, contact_email, status, data_status, is_synthetic)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 'SYNTHETIC', 1)`,
          id,
          supplierCode,
          supplierName,
          String(p.regionId || 'REG_JP'),
          String(p.category || 'Components').trim(),
          String(p.contactName || 'Supplier Contact').trim(),
          contactEmail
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
    entityType: MasterEntityType;
    id: string;
    payload: Record<string, unknown>;
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const p = params.payload;
    if (p.status !== undefined && p.status !== null) {
      const s = String(p.status).toUpperCase();
      if (!VALID_ACTIVE_STATUSES.includes(s as (typeof VALID_ACTIVE_STATUSES)[number])) {
        throw new AppError(400, 'VALIDATION_ERROR', `Invalid status '${s}'. Must be ACTIVE or INACTIVE.`);
      }
    }
    let updChanges = 0;
    if (params.entityType === 'MODEL') {
      const upd = await db.run(
        `UPDATE vehicle_models_demo
         SET model_name = COALESCE(?, model_name),
             variant_code = COALESCE(?, variant_code),
             category_name = COALESCE(?, category_name),
             abc_class = COALESCE(?, abc_class),
             status = COALESCE(?, status)
         WHERE model_id = ?`,
        p.modelName ? String(p.modelName).trim() : null,
        p.variantCode ? String(p.variantCode).trim() : null,
        p.categoryName ? String(p.categoryName).trim() : null,
        p.abcClass ? String(p.abcClass).trim().toUpperCase() : null,
        p.status ? String(p.status).toUpperCase() : null,
        params.id
      );
      updChanges = upd.changes;
    } else if (params.entityType === 'PART') {
      const upd = await db.run(
        `UPDATE parts_demo
         SET part_name = COALESCE(?, part_name),
             category = COALESCE(?, category),
             unit = COALESCE(?, unit),
             status = COALESCE(?, status)
         WHERE part_id = ?`,
        p.partName ? String(p.partName).trim() : null,
        p.category ? String(p.category).trim() : null,
        p.unit ? String(p.unit).trim() : null,
        p.status ? String(p.status).toUpperCase() : null,
        params.id
      );
      updChanges = upd.changes;
    } else if (params.entityType === 'WAREHOUSE') {
      let nextType: string | null = null;
      if (p.warehouseType !== undefined && p.warehouseType !== null) {
        nextType = String(p.warehouseType).trim().toUpperCase();
        if (!VALID_WAREHOUSE_TYPES.includes(nextType as (typeof VALID_WAREHOUSE_TYPES)[number])) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            `Invalid warehouseType '${nextType}'. Must be one of: ${VALID_WAREHOUSE_TYPES.join(', ')}.`
          );
        }
      }
      const upd = await db.run(
        `UPDATE warehouses_demo
         SET warehouse_name = COALESCE(?, warehouse_name),
             warehouse_type = COALESCE(?, warehouse_type),
             region_id = COALESCE(?, region_id),
             location_label = COALESCE(?, location_label),
             status = COALESCE(?, status)
         WHERE warehouse_id = ?`,
        p.warehouseName ? String(p.warehouseName).trim() : null,
        nextType,
        p.regionId ? String(p.regionId) : null,
        p.locationLabel ? String(p.locationLabel).trim() : null,
        p.status ? String(p.status).toUpperCase() : null,
        params.id
      );
      updChanges = upd.changes;
    } else if (params.entityType === 'DEALER') {
      const existingDealer = await db.get<{ warehouse_id: string | null }>(
        'SELECT warehouse_id FROM dealers_demo WHERE dealer_id = ?',
        params.id
      );
      if (!existingDealer) throw new AppError(404, 'NOT_FOUND', `DEALER ${params.id} not found.`);
      const nextWh = p.warehouseId !== undefined ? (p.warehouseId ? String(p.warehouseId) : null) : existingDealer.warehouse_id;
      const upd = await db.run(
        `UPDATE dealers_demo
         SET dealer_name = COALESCE(?, dealer_name),
             region_id = COALESCE(?, region_id),
             warehouse_id = ?,
             location_label = COALESCE(?, location_label),
             status = COALESCE(?, status)
         WHERE dealer_id = ?`,
        p.dealerName ? String(p.dealerName).trim() : null,
        p.regionId ? String(p.regionId) : null,
        nextWh,
        p.locationLabel ? String(p.locationLabel).trim() : null,
        p.status ? String(p.status).toUpperCase() : null,
        params.id
      );
      updChanges = upd.changes;
    } else if (params.entityType === 'CARRIER') {
      const upd = await db.run(
        `UPDATE carriers_demo
         SET carrier_name = COALESCE(?, carrier_name),
             supported_modes = COALESCE(?, supported_modes),
             status = COALESCE(?, status)
         WHERE carrier_id = ?`,
        p.carrierName ? String(p.carrierName).trim() : null,
        p.supportedModes ? String(p.supportedModes).trim() : null,
        p.status ? String(p.status).toUpperCase() : null,
        params.id
      );
      updChanges = upd.changes;
    } else if (params.entityType === 'FACTORY') {
      const upd = await db.run(
        `UPDATE factories
         SET factory_name = COALESCE(?, factory_name),
             region_id = COALESCE(?, region_id),
             location_label = COALESCE(?, location_label),
             process_scope = COALESCE(?, process_scope),
             status = COALESCE(?, status)
         WHERE factory_id = ?`,
        p.factoryName ? String(p.factoryName).trim() : null,
        p.regionId ? String(p.regionId) : null,
        p.locationLabel ? String(p.locationLabel).trim() : null,
        p.processScope ? String(p.processScope).trim() : null,
        p.status ? String(p.status).toUpperCase() : null,
        params.id
      );
      updChanges = upd.changes;
    } else if (params.entityType === 'SUPPLIER') {
      const upd = await db.run(
        `UPDATE suppliers_demo
         SET supplier_name = COALESCE(?, supplier_name),
             region_id = COALESCE(?, region_id),
             category = COALESCE(?, category),
             contact_name = COALESCE(?, contact_name),
             contact_email = COALESCE(?, contact_email),
             status = COALESCE(?, status)
         WHERE supplier_id = ?`,
        p.supplierName ? String(p.supplierName).trim() : null,
        p.regionId ? String(p.regionId) : null,
        p.category ? String(p.category).trim() : null,
        p.contactName ? String(p.contactName).trim() : null,
        p.contactEmail ? String(p.contactEmail).trim().toLowerCase() : null,
        p.status ? String(p.status).toUpperCase() : null,
        params.id
      );
      updChanges = upd.changes;
    } else {
      throw new AppError(400, 'INVALID_ENTITY_TYPE', `Unsupported master entity type: ${params.entityType}`);
    }

    if (updChanges === 0) {
      throw new AppError(404, 'NOT_FOUND', `${params.entityType} ${params.id} not found.`);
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
