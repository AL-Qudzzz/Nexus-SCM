import type { DbClient } from '../db/adapter.ts';
import type { AuthUser } from './authService.ts';
import { AppError, newId, nextDocNumber, nowIso } from './helpers.ts';
import { createApprovalRequest, recordAuditLog, recordWorkflowEvent } from './workflowService.ts';
import { enqueueBackgroundJob } from './workerService.ts';
import { assertDemandPlanTransition, runBaselineForecast, type DemandPlanStatus } from '../domain/rules.ts';
import { withTransaction } from '../db/connection.ts';
import { assertDealerScope, assertRegionScope, isGlobalScope } from './scopePolicy.ts';

export async function listSalesFacts(
  db: DbClient,
  filters: {
    measureGroup?: string;
    regionCode?: string;
    periodGrain?: string;
    from?: string;
    to?: string;
    snapshotCode?: string;
  }
) {
  const where: string[] = ["data_status = 'REAL_PUBLIC'", 'is_synthetic = 0'];
  const params: (string | number)[] = [];
  if (filters.measureGroup) {
    where.push('measure_group = ?');
    params.push(filters.measureGroup);
  }
  if (filters.regionCode) {
    where.push('region_code = ?');
    params.push(filters.regionCode);
  }
  if (filters.periodGrain) {
    where.push('period_grain = ?');
    params.push(filters.periodGrain);
  }
  if (filters.snapshotCode) {
    where.push('source_document_code = ?');
    params.push(filters.snapshotCode);
  }
  if (filters.from) {
    where.push('period_code >= ?');
    params.push(filters.from);
  }
  if (filters.to) {
    where.push('period_code <= ?');
    params.push(filters.to);
  }
  const rows = await db.all(
    `SELECT * FROM public_supply_facts WHERE ${where.join(' AND ')} ORDER BY period_grain ASC, period_code ASC, region_code ASC`,
    ...params
  );

  const regionMappings = await db.all('SELECT * FROM region_mapping_versions ORDER BY effective_from ASC');
  return { rows, regionMappings };
}

export async function getRegionalAnalysis(db: DbClient, params: { measureGroup?: string; periodGrain?: string }) {
  const measure = params.measureGroup || 'SALES';
  const grain = params.periodGrain || 'MONTHLY';
  const rows = await db.all<{
    region_code: string;
    period_code: string;
    value: number;
    yoy_rate: number | null;
    region_mapping_version: string;
    source_document_code: string;
  }>(
    `SELECT region_code, period_code, value, yoy_rate, region_mapping_version, source_document_code
     FROM public_supply_facts
     WHERE data_status = 'REAL_PUBLIC' AND measure_group = ? AND period_grain = ?
     ORDER BY period_code ASC`,
    measure,
    grain
  );

  const periods = [...new Set(rows.map((r) => r.period_code))].sort();
  const latestPeriod = periods[periods.length - 1] || null;
  const latestRows = latestPeriod ? rows.filter((r) => r.period_code === latestPeriod) : [];
  const globalVal = Number(latestRows.find((r) => r.region_code === 'GLOBAL')?.value ?? 0);

  const regionalSummary = latestRows
    .filter((r) => r.region_code !== 'GLOBAL')
    .map((r) => ({
      regionCode: r.region_code,
      periodCode: r.period_code,
      value: Number(r.value),
      yoyRate: r.yoy_rate !== null ? Number(r.yoy_rate) : null,
      sharePct: globalVal > 0 ? Number(((Number(r.value) / globalVal) * 100).toFixed(1)) : null,
      mappingVersion: r.region_mapping_version,
      dataStatus: 'REAL_PUBLIC',
    }));

  const mappingNote =
    grain === 'ANNUAL'
      ? 'Annual series 2017-2021 uses PRE_2022_01 region mapping; 2022+ uses POST_2022_01 reclassification.'
      : 'Monthly series 2024-01+ uses consistent POST_2022_01 statistical region mapping.';

  return { measureGroup: measure, periodGrain: grain, latestPeriod, globalTotal: globalVal, regionalSummary, series: rows, mappingNote };
}

export async function listForecasts(db: DbClient) {
  return db.all(
    `SELECT f.*, u.display_name as generated_by_name
     FROM forecast_runs f
     LEFT JOIN users u ON u.user_id = f.generated_by
     ORDER BY f.generated_at DESC`
  );
}

export async function getForecastById(db: DbClient, forecastRunId: string) {
  const run = await db.get<Record<string, unknown>>(
    `SELECT f.*, u.display_name as generated_by_name
     FROM forecast_runs f
     LEFT JOIN users u ON u.user_id = f.generated_by
     WHERE f.forecast_run_id = ?`,
    forecastRunId
  );
  if (!run) throw new AppError(404, 'NOT_FOUND', 'Forecast run not found.');
  const values = await db.all('SELECT * FROM forecast_values WHERE forecast_run_id = ? ORDER BY period_code ASC', forecastRunId);
  return { ...run, values };
}

export async function runForecastJob(
  db: DbClient,
  params: {
    metricGroup: string;
    regionCode: string;
    horizon: number;
    method: 'SEASONAL_NAIVE' | 'MOVING_AVERAGE';
    windowSize?: number;
    actor: AuthUser;
    requestId: string;
    runSync?: boolean;
  }
) {
  const observations = await db.all<{ periodCode: string; periodGrain: 'ANNUAL' | 'MONTHLY'; value: number | null }>(
    `SELECT period_code as "periodCode", period_grain as "periodGrain", value
     FROM public_supply_facts
     WHERE data_status = 'REAL_PUBLIC' AND measure_group = ? AND region_code = ? AND period_grain = 'MONTHLY'
     ORDER BY period_code ASC`,
    params.metricGroup,
    params.regionCode
  );

  if (observations.length === 0) {
    throw new AppError(400, 'NO_SERIES_DATA', `No monthly actual observations found for ${params.metricGroup} / ${params.regionCode}.`);
  }

  let previewOutput;
  try {
    previewOutput = runBaselineForecast({
      observations,
      method: params.method,
      horizon: params.horizon,
      windowSize: params.windowSize,
    });
  } catch (err) {
    throw new AppError(400, 'FORECAST_VALIDATION_ERROR', err instanceof Error ? err.message : 'Invalid forecast configuration.');
  }

  return enqueueBackgroundJob(db, {
    jobType: 'BASELINE_FORECAST',
    actorId: params.actor.userId,
    requestRef: `${params.metricGroup}:${params.regionCode}:${params.method}`,
    payload: { metricGroup: params.metricGroup, regionCode: params.regionCode, horizon: params.horizon, method: params.method },
    runSync: params.runSync ?? true,
    handler: async ({ updateProgress }) => {
      await updateProgress(40, 'Generating baseline forecast horizon');
      return withTransaction(db, async () => {
        const forecastRunId = newId('FC');
        const runNumber = await nextDocNumber(db, 'forecast_runs', 'run_number', 'FC');
        const now = nowIso();
        const inputStart = observations[0].periodCode;
        const inputEnd = observations[observations.length - 1].periodCode;

        await db.run(
          `INSERT INTO forecast_runs (forecast_run_id, run_number, metric_group, region_code, input_start, input_end, horizon, frequency, method, window_size, wape, bias, evaluation_note, source_data_version, status, generated_by, generated_at, data_status, is_synthetic)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'MONTHLY', ?, ?, ?, ?, ?, 'TS202609', 'GENERATED', ?, ?, 'SYNTHETIC', 1)`,
          forecastRunId,
          runNumber,
          params.metricGroup,
          params.regionCode,
          inputStart,
          inputEnd,
          params.horizon,
          params.method,
          params.windowSize ?? null,
          previewOutput.wape,
          previewOutput.bias,
          previewOutput.evaluationNote,
          params.actor.userId,
          now
        );

        for (const v of previewOutput.values) {
          await db.run(
            "INSERT INTO forecast_values (forecast_value_id, forecast_run_id, period_code, forecast_qty, actual_qty, unit) VALUES (?, ?, ?, ?, ?, 'vehicles')",
            newId('FCV'),
            forecastRunId,
            v.periodCode,
            v.forecastQty,
            v.actualQty
          );
        }

        await recordAuditLog(db, {
          actorId: params.actor.userId,
          actorEmail: params.actor.email,
          action: 'FORECAST_RUN_CREATED',
          entityType: 'FORECAST_RUN',
          entityId: forecastRunId,
          after: { runNumber, method: params.method, horizon: params.horizon, wape: previewOutput.wape },
          reason: 'Baseline monthly forecast executed (decision support only)',
          requestId: params.requestId,
        });

        await updateProgress(95, 'Forecast persisted');
        return getForecastById(db, forecastRunId);
      });
    },
  });
}

export async function reviewForecast(
  db: DbClient,
  params: { forecastRunId: string; status: 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'SUPERSEDED'; comment?: string; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, async () => {
    const fc = await db.get<{ forecast_run_id: string; status: string; generated_by: string; run_number: string }>(
      'SELECT * FROM forecast_runs WHERE forecast_run_id = ?',
      params.forecastRunId
    );
    if (!fc) throw new AppError(404, 'NOT_FOUND', 'Forecast run not found.');
    if (params.status === 'APPROVED' && fc.generated_by === params.actor.userId && params.actor.roleCode !== 'SYSTEM_ADMIN') {
      throw new AppError(403, 'SELF_APPROVAL_FORBIDDEN', 'Self-approval of own forecast run is prohibited.');
    }
    await db.run(
      'UPDATE forecast_runs SET status = ?, reviewed_by = ?, reviewed_at = ?, review_comment = ? WHERE forecast_run_id = ?',
      params.status,
      params.actor.userId,
      nowIso(),
      params.comment ?? null,
      fc.forecast_run_id
    );

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: `FORECAST_${params.status}`,
      entityType: 'FORECAST_RUN',
      entityId: fc.forecast_run_id,
      before: { status: fc.status },
      after: { status: params.status },
      reason: params.comment,
      requestId: params.requestId,
    });
    return getForecastById(db, fc.forecast_run_id);
  });
}

export async function listDealerOrders(
  db: DbClient,
  options?: { actor?: AuthUser; q?: string; status?: string; mine?: boolean; page?: number; pageSize?: number }
) {
  const where: string[] = [];
  const args: string[] = [];

  if (options?.actor && !isGlobalScope(options.actor)) {
    where.push('upper(r.region_code) = upper(?)');
    args.push(options.actor.regionScope!);
  }
  if (options?.status) {
    where.push('o.status = ?');
    args.push(options.status);
  }
  if (options?.mine && options.actor) {
    where.push('o.created_by = ?');
    args.push(options.actor.userId);
  }
  if (options?.q?.trim()) {
    const like = `%${options.q.trim().toLowerCase()}%`;
    where.push('(lower(o.order_number) LIKE ? OR lower(d.dealer_name) LIKE ? OR lower(o.requested_period) LIKE ?)');
    args.push(like, like, like);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const orders = await db.all<Record<string, unknown> & { dealer_order_id: string }>(
    `SELECT o.*, d.dealer_code, d.dealer_name, r.region_code, r.region_name
     FROM dealer_orders_demo o
     JOIN dealers_demo d ON d.dealer_id = o.dealer_id
     JOIN regions r ON r.region_id = o.region_id
     ${whereSql}
     ORDER BY o.created_at DESC`,
    ...args
  );

  const lines = await db.all<Record<string, unknown> & { dealer_order_id: string }>(
    `SELECT l.*, m.model_code, m.model_name
     FROM dealer_order_lines l
     JOIN vehicle_models_demo m ON m.model_id = l.model_id`
  );

  const enriched = orders.map((o) => ({
    ...o,
    lines: lines.filter((l) => l.dealer_order_id === o.dealer_order_id),
  }));

  if (options?.page !== undefined) {
    const page = Math.max(1, options.page);
    const pageSize = Math.max(1, Math.min(200, options.pageSize ?? 25));
    const start = (page - 1) * pageSize;
    return {
      rows: enriched.slice(start, start + pageSize),
      total: enriched.length,
      page,
      pageSize,
    };
  }

  return enriched;
}

export async function getDealerOrderById(db: DbClient, dealerOrderId: string, actor?: AuthUser) {
  const order = await db.get<Record<string, unknown> & { dealer_order_id: string; region_id: string }>(
    `SELECT o.*, d.dealer_code, d.dealer_name, r.region_code, r.region_name
     FROM dealer_orders_demo o
     JOIN dealers_demo d ON d.dealer_id = o.dealer_id
     JOIN regions r ON r.region_id = o.region_id
     WHERE o.dealer_order_id = ?`,
    dealerOrderId
  );
  if (!order) throw new AppError(404, 'NOT_FOUND', 'Dealer order not found.');
  if (actor) await assertRegionScope(db, actor, order.region_id, 'dealer order');

  const lines = await db.all(
    `SELECT l.*, m.model_code, m.model_name
     FROM dealer_order_lines l
     JOIN vehicle_models_demo m ON m.model_id = l.model_id
     WHERE l.dealer_order_id = ?`,
    dealerOrderId
  );
  const allocations = await db.all('SELECT * FROM allocation_plans WHERE dealer_order_id = ? ORDER BY created_at DESC', dealerOrderId);
  return { ...order, lines, allocations };
}

export async function createDealerOrder(
  db: DbClient,
  params: {
    dealerId: string;
    regionId: string;
    requestedPeriod: string;
    requestedDate: string;
    notes?: string;
    lines: { modelId: string; quantity: number }[];
    submitImmediately?: boolean;
    actor: AuthUser;
    requestId: string;
  }
) {
  if (!params.dealerId || !params.regionId || !params.requestedPeriod || !params.requestedDate) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Dealer, region, period, and requested date are required.');
  }
  if (!params.lines || params.lines.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Dealer order requires at least one model line.');
  }
  await assertRegionScope(db, params.actor, params.regionId, 'dealer order');
  await assertDealerScope(db, params.actor, params.dealerId);

  return withTransaction(db, async () => {
    const dealer = await db.get('SELECT dealer_id FROM dealers_demo WHERE dealer_id = ?', params.dealerId);
    if (!dealer) throw new AppError(404, 'NOT_FOUND', 'Dealer not found.');

    const orderId = newId('DO');
    const orderNumber = await nextDocNumber(db, 'dealer_orders_demo', 'order_number', 'DO');
    const now = nowIso();
    const initialStatus = params.submitImmediately ? 'SUBMITTED' : 'DRAFT';

    await db.run(
      `INSERT INTO dealer_orders_demo (dealer_order_id, order_number, dealer_id, region_id, requested_period, requested_date, status, notes, created_by, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNTHETIC', 1)`,
      orderId,
      orderNumber,
      params.dealerId,
      params.regionId,
      params.requestedPeriod,
      params.requestedDate,
      initialStatus,
      params.notes ?? '',
      params.actor.userId,
      now
    );

    for (const line of params.lines) {
      if (line.quantity <= 0) throw new AppError(400, 'VALIDATION_ERROR', 'Order line quantity must be positive.');
      await db.run(
        "INSERT INTO dealer_order_lines (line_id, dealer_order_id, model_id, quantity, fulfilled_qty, unit) VALUES (?, ?, ?, ?, 0, 'vehicles')",
        newId('DOL'),
        orderId,
        line.modelId,
        line.quantity
      );
    }

    if (params.submitImmediately) {
      await createApprovalRequest(db, {
        entityType: 'DEALER_ORDER',
        entityId: orderId,
        entityNumber: orderNumber,
        requiredRoleCode: 'SALES_PLANNER',
        submittedBy: params.actor.userId,
        comment: params.notes || 'Dealer order submitted for approval',
      });
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'DEALER_ORDER_CREATED',
      entityType: 'DEALER_ORDER',
      entityId: orderId,
      after: { orderNumber, status: initialStatus },
      requestId: params.requestId,
    });

    return getDealerOrderById(db, orderId);
  });
}

export async function patchDealerOrder(
  db: DbClient,
  params: {
    dealerOrderId: string;
    requestedPeriod?: string;
    requestedDate?: string;
    notes?: string;
    lines?: { modelId: string; quantity: number }[];
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const order = await db.get<{
      dealer_order_id: string;
      region_id: string;
      status: string;
      requested_period: string;
      requested_date: string;
      notes: string;
    }>('SELECT * FROM dealer_orders_demo WHERE dealer_order_id = ?', params.dealerOrderId);
    if (!order) throw new AppError(404, 'NOT_FOUND', 'Dealer order not found.');
    await assertRegionScope(db, params.actor, order.region_id, 'dealer order');
    if (order.status !== 'DRAFT') {
      throw new AppError(409, 'INVALID_STATE', `Only DRAFT dealer orders can be edited (current: ${order.status}).`);
    }

    await db.run(
      'UPDATE dealer_orders_demo SET requested_period = ?, requested_date = ?, notes = ? WHERE dealer_order_id = ?',
      params.requestedPeriod ?? order.requested_period,
      params.requestedDate ?? order.requested_date,
      params.notes ?? order.notes,
      order.dealer_order_id
    );

    if (params.lines) {
      if (!params.lines.length) throw new AppError(400, 'VALIDATION_ERROR', 'Dealer order requires at least one line.');
      await db.run('DELETE FROM dealer_order_lines WHERE dealer_order_id = ?', order.dealer_order_id);
      for (const l of params.lines) {
        if (l.quantity <= 0) throw new AppError(400, 'VALIDATION_ERROR', 'Order quantity must be positive.');
        await db.run(
          "INSERT INTO dealer_order_lines (line_id, dealer_order_id, model_id, quantity, fulfilled_qty, unit) VALUES (?, ?, ?, ?, 0, 'vehicles')",
          newId('DOL'),
          order.dealer_order_id,
          l.modelId,
          l.quantity
        );
      }
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'DEALER_ORDER_UPDATED',
      entityType: 'DEALER_ORDER',
      entityId: order.dealer_order_id,
      after: { requestedPeriod: params.requestedPeriod ?? order.requested_period },
      requestId: params.requestId,
    });

    return getDealerOrderById(db, order.dealer_order_id);
  });
}

export async function transitionDealerOrder(
  db: DbClient,
  params: {
    dealerOrderId: string;
    targetStatus: 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
    comment?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const order = await db.get<{
      dealer_order_id: string;
      order_number: string;
      region_id: string;
      status: string;
      created_by: string;
    }>('SELECT * FROM dealer_orders_demo WHERE dealer_order_id = ?', params.dealerOrderId);
    if (!order) throw new AppError(404, 'NOT_FOUND', 'Dealer order not found.');
    await assertRegionScope(db, params.actor, order.region_id, 'dealer order');

    if (params.targetStatus === 'SUBMITTED') {
      if (order.status !== 'DRAFT') throw new AppError(409, 'INVALID_STATE', 'Only DRAFT orders can be submitted.');
      await db.run("UPDATE dealer_orders_demo SET status = 'SUBMITTED' WHERE dealer_order_id = ?", order.dealer_order_id);
      await createApprovalRequest(db, {
        entityType: 'DEALER_ORDER',
        entityId: order.dealer_order_id,
        entityNumber: order.order_number,
        requiredRoleCode: 'SALES_PLANNER',
        submittedBy: params.actor.userId,
        comment: params.comment,
      });
    } else if (params.targetStatus === 'APPROVED' || params.targetStatus === 'REJECTED') {
      if (order.status !== 'SUBMITTED') throw new AppError(409, 'INVALID_STATE', 'Only SUBMITTED orders can be approved or rejected.');
      if (!params.actor.permissions.includes('demand.approve')) {
        throw new AppError(403, 'FORBIDDEN', 'Missing demand.approve permission.');
      }
      if (order.created_by === params.actor.userId && params.actor.roleCode !== 'SYSTEM_ADMIN') {
        throw new AppError(403, 'SELF_APPROVAL_FORBIDDEN', 'Cannot self-approve your own dealer order.');
      }
      const now = nowIso();
      await db.run(
        'UPDATE dealer_orders_demo SET status = ?, approved_by = ?, approved_at = ? WHERE dealer_order_id = ?',
        params.targetStatus,
        params.targetStatus === 'APPROVED' ? params.actor.userId : null,
        params.targetStatus === 'APPROVED' ? now : null,
        order.dealer_order_id
      );
      await db.run(
        "UPDATE approvals SET status = ?, decided_by = ?, decided_at = ?, comment = ? WHERE entity_type = 'DEALER_ORDER' AND entity_id = ? AND status = 'PENDING'",
        params.targetStatus,
        params.actor.userId,
        now,
        params.comment ?? null,
        order.dealer_order_id
      );
    } else if (params.targetStatus === 'CANCELLED') {
      if (['FULFILLED', 'CANCELLED'].includes(order.status)) {
        throw new AppError(409, 'INVALID_STATE', 'Cannot cancel a fulfilled or already cancelled order.');
      }
      await db.run("UPDATE dealer_orders_demo SET status = 'CANCELLED' WHERE dealer_order_id = ?", order.dealer_order_id);
      await db.run(
        "UPDATE approvals SET status = 'REJECTED', comment = 'Order cancelled' WHERE entity_type = 'DEALER_ORDER' AND entity_id = ? AND status = 'PENDING'",
        order.dealer_order_id
      );
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: `DEALER_ORDER_${params.targetStatus}`,
      entityType: 'DEALER_ORDER',
      entityId: order.dealer_order_id,
      before: { status: order.status },
      after: { status: params.targetStatus },
      reason: params.comment,
      requestId: params.requestId,
    });
    return getDealerOrderById(db, order.dealer_order_id);
  });
}

export async function recommendDealerOrders(
  db: DbClient,
  actor: AuthUser,
  filters?: { dealerId?: string; regionId?: string }
) {
  if (filters?.regionId) await assertRegionScope(db, actor, filters.regionId, 'dealer recommendation');
  if (filters?.dealerId) await assertDealerScope(db, actor, filters.dealerId);

  const dealerWhere: string[] = ["d.status = 'ACTIVE'"];
  const dealerArgs: string[] = [];
  if (!isGlobalScope(actor)) {
    dealerWhere.push('upper(r.region_code) = upper(?)');
    dealerArgs.push(actor.regionScope!);
  }
  if (filters?.dealerId) {
    dealerWhere.push('d.dealer_id = ?');
    dealerArgs.push(filters.dealerId);
  }
  if (filters?.regionId) {
    dealerWhere.push('d.region_id = ?');
    dealerArgs.push(filters.regionId);
  }

  const dealers = await db.all<{
    dealer_id: string;
    dealer_code: string;
    dealer_name: string;
    region_id: string;
    warehouse_id: string | null;
    region_code: string;
  }>(
    `SELECT d.dealer_id, d.dealer_code, d.dealer_name, d.region_id, d.warehouse_id, r.region_code
     FROM dealers_demo d
     JOIN regions r ON r.region_id = d.region_id
     WHERE ${dealerWhere.join(' AND ')}
     ORDER BY d.dealer_code ASC`,
    ...dealerArgs
  );

  const models = await db.all<{
    model_id: string;
    model_code: string;
    model_name: string;
    category_name: string;
    abc_class: string;
  }>("SELECT model_id, model_code, model_name, category_name, abc_class FROM vehicle_models_demo WHERE status = 'ACTIVE' ORDER BY abc_class ASC, model_code ASC");

  const latestForecast = await db.get<{ forecast_qty: number; run_number: string }>(
    `SELECT fv.forecast_qty, fr.run_number
     FROM forecast_runs fr
     JOIN forecast_values fv ON fv.forecast_run_id = fr.forecast_run_id
     WHERE fr.status IN ('APPROVED','GENERATED')
     ORDER BY fr.generated_at DESC, fv.period_code ASC
     LIMIT 1`
  );

  const recommendations: {
    dealerId: string;
    dealerCode: string;
    dealerName: string;
    regionId: string;
    regionCode: string;
    modelId: string;
    modelCode: string;
    modelName: string;
    abcClass: string;
    dealerOnHandFg: number;
    regionalAvailableFg: number;
    openDealerOrderQty: number;
    historicalAvgQty: number;
    recommendedQty: number;
    rationale: string;
    advisoryOnly: true;
    dataStatus: 'SYNTHETIC';
  }[] = [];

  for (const d of dealers) {
    for (const m of models) {
      const dealerBal = d.warehouse_id
        ? await db.get<{ avail: number }>(
            `SELECT CASE WHEN (on_hand - reserved - quarantined - blocked) > 0 THEN (on_hand - reserved - quarantined - blocked) ELSE 0 END as avail
             FROM inventory_balances
             WHERE warehouse_id = ? AND item_type = 'FINISHED_GOOD' AND item_id = ?`,
            d.warehouse_id,
            m.model_id
          )
        : undefined;

      const regFg = await db.get<{ avail: number }>(
        `SELECT COALESCE(SUM(CASE WHEN (b.on_hand - b.reserved - b.quarantined - b.blocked) > 0 THEN (b.on_hand - b.reserved - b.quarantined - b.blocked) ELSE 0 END), 0) as avail
         FROM inventory_balances b
         JOIN warehouses_demo w ON w.warehouse_id = b.warehouse_id
         WHERE w.region_id = ? AND w.warehouse_type = 'FINISHED_GOODS' AND b.item_type = 'FINISHED_GOOD' AND b.item_id = ?`,
        d.region_id,
        m.model_id
      );

      const openOrderRow = await db.get<{ open_qty: number }>(
        `SELECT COALESCE(SUM(CASE WHEN (l.quantity - l.fulfilled_qty) > 0 THEN (l.quantity - l.fulfilled_qty) ELSE 0 END), 0) as open_qty
         FROM dealer_order_lines l
         JOIN dealer_orders_demo o ON o.dealer_order_id = l.dealer_order_id
         WHERE o.dealer_id = ? AND l.model_id = ? AND o.status IN ('DRAFT','SUBMITTED','APPROVED','PLANNED')`,
        d.dealer_id,
        m.model_id
      );

      const histRow = await db.get<{ avg_qty: number }>(
        `SELECT COALESCE(AVG(l.quantity), 0) as avg_qty
         FROM dealer_order_lines l
         JOIN dealer_orders_demo o ON o.dealer_order_id = l.dealer_order_id
         WHERE o.dealer_id = ? AND l.model_id = ? AND o.status != 'CANCELLED'`,
        d.dealer_id,
        m.model_id
      );

      const abcWeight = m.abc_class === 'A' ? 1.25 : m.abc_class === 'B' ? 1.1 : 1.0;
      const histAvg = Number(histRow?.avg_qty ?? 0);
      const baseVelocity = histAvg > 0 ? histAvg : m.abc_class === 'A' ? 10 : m.abc_class === 'B' ? 6 : 4;
      const targetStock = Math.ceil(baseVelocity * abcWeight);
      const dealerAvail = Number(dealerBal?.avail ?? 0);
      const openQty = Number(openOrderRow?.open_qty ?? 0);
      const gap = Math.max(0, targetStock - dealerAvail - openQty);

      if (gap > 0) {
        recommendations.push({
          dealerId: d.dealer_id,
          dealerCode: d.dealer_code,
          dealerName: d.dealer_name,
          regionId: d.region_id,
          regionCode: d.region_code,
          modelId: m.model_id,
          modelCode: m.model_code,
          modelName: m.model_name,
          abcClass: m.abc_class,
          dealerOnHandFg: dealerAvail,
          regionalAvailableFg: Number(regFg?.avail ?? 0),
          openDealerOrderQty: openQty,
          historicalAvgQty: Number(baseVelocity.toFixed(1)),
          recommendedQty: gap,
          rationale: `ABC-${m.abc_class} buffer target ${targetStock} units minus compound stock (${dealerAvail}) & open orders (${openQty})${latestForecast ? `; aligned with ${latestForecast.run_number}` : ''}.`,
          advisoryOnly: true,
          dataStatus: 'SYNTHETIC',
        });
      }
    }
  }

  return {
    advisoryOnly: true,
    note: 'TOSS-inspired dealer replenishment advisory (SYNTHETIC). Planners review and manually submit dealer orders.',
    recommendations,
  };
}

export async function listDemandPlans(
  db: DbClient,
  options?: { actor?: AuthUser; q?: string; status?: string; mine?: boolean; page?: number; pageSize?: number }
) {
  const where: string[] = [];
  const args: string[] = [];

  if (options?.actor && !isGlobalScope(options.actor)) {
    where.push('upper(r.region_code) = upper(?)');
    args.push(options.actor.regionScope!);
  }
  if (options?.status) {
    where.push('dp.status = ?');
    args.push(options.status);
  }
  if (options?.mine && options.actor) {
    where.push('dp.created_by = ?');
    args.push(options.actor.userId);
  }
  if (options?.q?.trim()) {
    const like = `%${options.q.trim().toLowerCase()}%`;
    where.push('(lower(dp.plan_number) LIKE ? OR lower(dp.plan_name) LIKE ? OR lower(dp.period_code) LIKE ?)');
    args.push(like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const plans = await db.all<Record<string, unknown> & { demand_plan_id: string }>(
    `SELECT dp.*, r.region_code, r.region_name, u.display_name as created_by_name,
            au.display_name as approved_by_name, ru.display_name as released_by_name
     FROM demand_plans dp
     JOIN regions r ON r.region_id = dp.region_id
     LEFT JOIN users u ON u.user_id = dp.created_by
     LEFT JOIN users au ON au.user_id = dp.approved_by
     LEFT JOIN users ru ON ru.user_id = dp.released_by
     ${whereSql}
     ORDER BY dp.created_at DESC`,
    ...args
  );

  const lines = await db.all<Record<string, unknown> & { demand_plan_id: string }>(
    `SELECT l.*, m.model_code, m.model_name
     FROM demand_plan_lines l
     JOIN vehicle_models_demo m ON m.model_id = l.model_id`
  );

  const enriched = plans.map((p) => ({
    ...p,
    lines: lines.filter((l) => l.demand_plan_id === p.demand_plan_id),
  }));

  if (options?.page !== undefined) {
    const page = Math.max(1, options.page);
    const pageSize = Math.max(1, Math.min(200, options.pageSize ?? 25));
    const start = (page - 1) * pageSize;
    return {
      rows: enriched.slice(start, start + pageSize),
      total: enriched.length,
      page,
      pageSize,
    };
  }

  return enriched;
}

export async function getDemandPlanById(db: DbClient, demandPlanId: string, actor?: AuthUser) {
  const result = await listDemandPlans(db);
  const plans = (Array.isArray(result) ? result : result.rows) as unknown as (Record<string, unknown> & {
    demand_plan_id: string;
    region_id: string;
  })[];
  const plan = plans.find((p) => p.demand_plan_id === demandPlanId);
  if (!plan) throw new AppError(404, 'NOT_FOUND', 'Demand plan not found.');
  if (actor) await assertRegionScope(db, actor, plan.region_id, 'demand plan');

  const events = await db.all(
    "SELECT * FROM workflow_events WHERE aggregate_type = 'DEMAND_PLAN' AND aggregate_id = ? ORDER BY occurred_at ASC",
    demandPlanId
  );
  const prodPlans = await db.all(
    'SELECT production_plan_id, plan_number, status, period_code FROM production_plans WHERE demand_plan_id = ?',
    demandPlanId
  );
  const revisions = await db.all(
    'SELECT demand_plan_id, plan_number, version, status, created_at FROM demand_plans WHERE parent_plan_id = ? OR demand_plan_id = (SELECT parent_plan_id FROM demand_plans WHERE demand_plan_id = ?) ORDER BY version ASC',
    demandPlanId,
    demandPlanId
  );
  return { ...plan, events, productionPlans: prodPlans, revisions };
}

export async function createDemandPlan(
  db: DbClient,
  params: {
    planName: string;
    periodCode: string;
    regionId: string;
    forecastRunId?: string | null;
    lines: { modelId: string; dealerOrderId?: string | null; forecastQty: number; dealerOrderQty: number; plannedQty: number }[];
    actor: AuthUser;
    requestId: string;
  }
) {
  if (!params.planName?.trim() || !params.periodCode || !params.lines?.length) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Plan name, period code, and at least one plan line are required.');
  }
  await assertRegionScope(db, params.actor, params.regionId, 'demand plan');

  return withTransaction(db, async () => {
    const planId = newId('DP');
    const planNumber = await nextDocNumber(db, 'demand_plans', 'plan_number', 'DP');
    const now = nowIso();

    await db.run(
      `INSERT INTO demand_plans (demand_plan_id, plan_number, plan_name, period_code, region_id, forecast_run_id, version, status, created_by, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, 1, 'DRAFT', ?, ?, 'SYNTHETIC', 1)`,
      planId,
      planNumber,
      params.planName.trim(),
      params.periodCode,
      params.regionId,
      params.forecastRunId ?? null,
      params.actor.userId,
      now
    );

    for (const line of params.lines) {
      if (line.plannedQty <= 0) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Planned quantity must be greater than zero.');
      }
      await db.run(
        `INSERT INTO demand_plan_lines (line_id, demand_plan_id, model_id, dealer_order_id, forecast_qty, dealer_order_qty, planned_qty, unit)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'vehicles')`,
        newId('DPL'),
        planId,
        line.modelId,
        line.dealerOrderId ?? null,
        line.forecastQty ?? 0,
        line.dealerOrderQty ?? 0,
        line.plannedQty
      );
    }

    await recordWorkflowEvent(db, {
      eventType: 'DemandPlanCreated',
      aggregateType: 'DEMAND_PLAN',
      aggregateId: planId,
      previousStatus: null,
      newStatus: 'DRAFT',
      correlationId: `CORR-${planId}`,
      actorId: params.actor.userId,
      payload: { planNumber },
    });

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'DEMAND_PLAN_CREATED',
      entityType: 'DEMAND_PLAN',
      entityId: planId,
      after: { planNumber, status: 'DRAFT' },
      requestId: params.requestId,
      correlationId: `CORR-${planId}`,
    });

    return getDemandPlanById(db, planId);
  });
}

export async function patchDemandPlan(
  db: DbClient,
  params: {
    demandPlanId: string;
    planName?: string;
    periodCode?: string;
    forecastRunId?: string | null;
    lines?: { modelId: string; dealerOrderId?: string | null; forecastQty: number; dealerOrderQty: number; plannedQty: number }[];
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const dp = await db.get<{
      demand_plan_id: string;
      region_id: string;
      status: DemandPlanStatus;
      plan_name: string;
      period_code: string;
      forecast_run_id: string | null;
    }>('SELECT * FROM demand_plans WHERE demand_plan_id = ?', params.demandPlanId);
    if (!dp) throw new AppError(404, 'NOT_FOUND', 'Demand plan not found.');
    await assertRegionScope(db, params.actor, dp.region_id, 'demand plan');
    if (dp.status !== 'DRAFT') {
      throw new AppError(409, 'INVALID_STATE', `Only DRAFT demand plans can be edited (current: ${dp.status}).`);
    }

    await db.run(
      'UPDATE demand_plans SET plan_name = ?, period_code = ?, forecast_run_id = ? WHERE demand_plan_id = ?',
      params.planName?.trim() || dp.plan_name,
      params.periodCode || dp.period_code,
      params.forecastRunId !== undefined ? params.forecastRunId : dp.forecast_run_id,
      dp.demand_plan_id
    );

    if (params.lines) {
      if (!params.lines.length) throw new AppError(400, 'VALIDATION_ERROR', 'Demand plan must contain at least one line.');
      await db.run('DELETE FROM demand_plan_lines WHERE demand_plan_id = ?', dp.demand_plan_id);
      for (const line of params.lines) {
        if (line.plannedQty <= 0) throw new AppError(400, 'VALIDATION_ERROR', 'Planned quantity must be positive.');
        await db.run(
          `INSERT INTO demand_plan_lines (line_id, demand_plan_id, model_id, dealer_order_id, forecast_qty, dealer_order_qty, planned_qty, unit)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'vehicles')`,
          newId('DPL'),
          dp.demand_plan_id,
          line.modelId,
          line.dealerOrderId ?? null,
          line.forecastQty ?? 0,
          line.dealerOrderQty ?? 0,
          line.plannedQty
        );
      }
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'DEMAND_PLAN_UPDATED',
      entityType: 'DEMAND_PLAN',
      entityId: dp.demand_plan_id,
      after: { planName: params.planName ?? dp.plan_name },
      requestId: params.requestId,
    });

    return getDemandPlanById(db, dp.demand_plan_id);
  });
}

export async function transitionDemandPlan(
  db: DbClient,
  params: {
    demandPlanId: string;
    action: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'RELEASE_TO_PRODUCTION' | 'REVISE' | 'CANCEL';
    comment?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const dp = await db.get<{
      demand_plan_id: string;
      plan_number: string;
      plan_name: string;
      period_code: string;
      region_id: string;
      forecast_run_id: string | null;
      status: DemandPlanStatus;
      created_by: string;
      version: number;
    }>('SELECT * FROM demand_plans WHERE demand_plan_id = ?', params.demandPlanId);
    if (!dp) throw new AppError(404, 'NOT_FOUND', 'Demand plan not found.');
    await assertRegionScope(db, params.actor, dp.region_id, 'demand plan');

    const actionToStatus: Record<typeof params.action, DemandPlanStatus> = {
      SUBMIT: 'UNDER_REVIEW',
      APPROVE: 'APPROVED',
      REJECT: 'REJECTED',
      RELEASE_TO_PRODUCTION: 'RELEASED_TO_PRODUCTION',
      REVISE: 'REVISED',
      CANCEL: 'CANCELLED',
    };
    const nextStatus = actionToStatus[params.action];

    try {
      assertDemandPlanTransition(dp.status, nextStatus);
    } catch (err) {
      throw new AppError(409, 'INVALID_STATE_TRANSITION', err instanceof Error ? err.message : 'Invalid transition.');
    }

    const now = nowIso();
    const corrId = `CORR-${dp.demand_plan_id}`;
    let nextDraftPlanId: string | null = null;

    if (params.action === 'SUBMIT') {
      await db.run("UPDATE demand_plans SET status = 'UNDER_REVIEW' WHERE demand_plan_id = ?", dp.demand_plan_id);
      await createApprovalRequest(db, {
        entityType: 'DEMAND_PLAN',
        entityId: dp.demand_plan_id,
        entityNumber: dp.plan_number,
        requiredRoleCode: 'SALES_PLANNER',
        submittedBy: params.actor.userId,
        comment: params.comment ?? 'Demand plan submitted for approval',
      });
    } else if (params.action === 'APPROVE' || params.action === 'REJECT') {
      if (!params.actor.permissions.includes('demand.approve') && !params.actor.permissions.includes('approvals.decide')) {
        throw new AppError(403, 'FORBIDDEN', 'Role lacks approval authority for Demand Plan.');
      }
      if (dp.created_by === params.actor.userId) {
        const wf = await db.get<{ prevent_self_approval: number }>(
          "SELECT prevent_self_approval FROM workflow_settings WHERE entity_type = 'DEMAND_PLAN'"
        );
        if (!wf || Number(wf.prevent_self_approval) === 1) {
          throw new AppError(403, 'SELF_APPROVAL_FORBIDDEN', 'Self-approval of Demand Plan is prohibited.');
        }
      }
      if (params.action === 'REJECT' && !params.comment?.trim()) {
        throw new AppError(400, 'COMMENT_REQUIRED', 'Rejection comment is required.');
      }
      await db.run(
        'UPDATE demand_plans SET status = ?, approved_by = ?, approved_at = ?, revision_reason = ? WHERE demand_plan_id = ?',
        nextStatus,
        params.action === 'APPROVE' ? params.actor.userId : null,
        params.action === 'APPROVE' ? now : null,
        params.action === 'REJECT' ? params.comment ?? null : null,
        dp.demand_plan_id
      );
      await db.run(
        "UPDATE approvals SET status = ?, decided_by = ?, decided_at = ?, comment = ? WHERE entity_type = 'DEMAND_PLAN' AND entity_id = ? AND status = 'PENDING'",
        params.action === 'APPROVE' ? 'APPROVED' : 'REJECTED',
        params.actor.userId,
        now,
        params.comment ?? null,
        dp.demand_plan_id
      );
    } else if (params.action === 'RELEASE_TO_PRODUCTION') {
      if (!params.actor.permissions.includes('demand.release')) {
        throw new AppError(403, 'FORBIDDEN', 'Role lacks demand.release permission.');
      }
      await db.run(
        "UPDATE demand_plans SET status = 'RELEASED_TO_PRODUCTION', released_by = ?, released_at = ? WHERE demand_plan_id = ?",
        params.actor.userId,
        now,
        dp.demand_plan_id
      );
    } else if (params.action === 'REVISE') {
      if (!params.comment?.trim()) {
        throw new AppError(400, 'COMMENT_REQUIRED', 'Revision reason is required.');
      }
      await db.run(
        "UPDATE demand_plans SET status = 'REVISED', revision_reason = ? WHERE demand_plan_id = ?",
        params.comment.trim(),
        dp.demand_plan_id
      );
      await db.run(
        "UPDATE approvals SET status = 'REVISION_REQUESTED', comment = ? WHERE entity_type = 'DEMAND_PLAN' AND entity_id = ? AND status = 'PENDING'",
        params.comment.trim(),
        dp.demand_plan_id
      );

      const newVer = Number(dp.version) + 1;
      const baseNum = dp.plan_number.replace(/-V\d+$/i, '');
      let nextPlanNumber = `${baseNum}-V${newVer}`;
      while (await db.get('SELECT 1 FROM demand_plans WHERE plan_number = ?', nextPlanNumber)) {
        nextPlanNumber = `${baseNum}-V${newVer}-${cryptoRandomSuffix()}`;
      }
      nextDraftPlanId = newId('DP');

      await db.run(
        `INSERT INTO demand_plans (demand_plan_id, plan_number, plan_name, period_code, region_id, forecast_run_id, version, status, revision_reason, parent_plan_id, created_by, created_at, data_status, is_synthetic)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, 'SYNTHETIC', 1)`,
        nextDraftPlanId,
        nextPlanNumber,
        dp.plan_name,
        dp.period_code,
        dp.region_id,
        dp.forecast_run_id,
        newVer,
        params.comment.trim(),
        dp.demand_plan_id,
        params.actor.userId,
        now
      );

      const prevLines = await db.all<{
        model_id: string;
        dealer_order_id: string | null;
        forecast_qty: number;
        dealer_order_qty: number;
        planned_qty: number;
        unit: string;
      }>('SELECT * FROM demand_plan_lines WHERE demand_plan_id = ?', dp.demand_plan_id);
      for (const l of prevLines) {
        await db.run(
          `INSERT INTO demand_plan_lines (line_id, demand_plan_id, model_id, dealer_order_id, forecast_qty, dealer_order_qty, planned_qty, unit)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          newId('DPL'),
          nextDraftPlanId,
          l.model_id,
          l.dealer_order_id,
          l.forecast_qty,
          l.dealer_order_qty,
          l.planned_qty,
          l.unit
        );
      }

      await recordWorkflowEvent(db, {
        eventType: 'DemandPlanDraftCloned',
        aggregateType: 'DEMAND_PLAN',
        aggregateId: nextDraftPlanId,
        previousStatus: 'REVISED',
        newStatus: 'DRAFT',
        correlationId: corrId,
        actorId: params.actor.userId,
        payload: { parentPlanId: dp.demand_plan_id, version: newVer, planNumber: nextPlanNumber },
      });
    } else if (params.action === 'CANCEL') {
      await db.run(
        "UPDATE demand_plans SET status = 'CANCELLED', revision_reason = ? WHERE demand_plan_id = ?",
        params.comment?.trim() || 'Cancelled by planner',
        dp.demand_plan_id
      );
      await db.run(
        "UPDATE approvals SET status = 'REJECTED', comment = 'Demand plan cancelled' WHERE entity_type = 'DEMAND_PLAN' AND entity_id = ? AND status = 'PENDING'",
        dp.demand_plan_id
      );
    }

    await recordWorkflowEvent(db, {
      eventType: `DemandPlan${params.action}`,
      aggregateType: 'DEMAND_PLAN',
      aggregateId: dp.demand_plan_id,
      previousStatus: dp.status,
      newStatus: nextStatus,
      correlationId: corrId,
      actorId: params.actor.userId,
      payload: { comment: params.comment ?? '', nextDraftPlanId },
    });

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: `DEMAND_PLAN_${params.action}`,
      entityType: 'DEMAND_PLAN',
      entityId: dp.demand_plan_id,
      before: { status: dp.status },
      after: { status: nextStatus, nextDraftPlanId },
      reason: params.comment,
      requestId: params.requestId,
      correlationId: corrId,
    });

    const updated = await getDemandPlanById(db, dp.demand_plan_id);
    if (nextDraftPlanId) {
      return {
        ...updated,
        nextDraftPlanId,
        nextDraftPlan: await getDemandPlanById(db, nextDraftPlanId),
      };
    }
    return updated;
  });
}

function cryptoRandomSuffix(): string {
  return Math.random().toString(36).slice(2, 6).toUpperCase();
}
