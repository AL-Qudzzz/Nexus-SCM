import type { DatabaseSync } from 'node:sqlite';
import type { AuthUser } from './authService.ts';
import { AppError, newId, nextDocNumber, nowIso } from './helpers.ts';
import { createApprovalRequest, recordAuditLog, recordWorkflowEvent } from './workflowService.ts';
import { enqueueBackgroundJob } from './workerService.ts';
import { assertDemandPlanTransition, runBaselineForecast, type DemandPlanStatus } from '../domain/rules.ts';
import { withTransaction } from '../db/connection.ts';

export function listSalesFacts(
  db: DatabaseSync,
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
  const rows = db
    .prepare(
      `SELECT * FROM public_supply_facts WHERE ${where.join(' AND ')} ORDER BY period_grain ASC, period_code ASC, region_code ASC`
    )
    .all(...params);

  const regionMappings = db.prepare('SELECT * FROM region_mapping_versions ORDER BY effective_from ASC').all();
  return { rows, regionMappings };
}

export function getRegionalAnalysis(db: DatabaseSync, params: { measureGroup?: string; periodGrain?: string }) {
  const measure = params.measureGroup || 'SALES';
  const grain = params.periodGrain || 'MONTHLY';
  const rows = db
    .prepare(
      `SELECT region_code, period_code, value, yoy_rate, region_mapping_version, source_document_code
       FROM public_supply_facts
       WHERE data_status = 'REAL_PUBLIC' AND measure_group = ? AND period_grain = ?
       ORDER BY period_code ASC`
    )
    .all(measure, grain) as {
    region_code: string;
    period_code: string;
    value: number;
    yoy_rate: number | null;
    region_mapping_version: string;
    source_document_code: string;
  }[];

  // Aggregate latest period share across key regions
  const periods = [...new Set(rows.map((r) => r.period_code))].sort();
  const latestPeriod = periods[periods.length - 1] || null;
  const latestRows = latestPeriod ? rows.filter((r) => r.period_code === latestPeriod) : [];
  const globalVal = latestRows.find((r) => r.region_code === 'GLOBAL')?.value ?? 0;

  const regionalSummary = latestRows
    .filter((r) => r.region_code !== 'GLOBAL')
    .map((r) => ({
      regionCode: r.region_code,
      periodCode: r.period_code,
      value: r.value,
      yoyRate: r.yoy_rate,
      sharePct: globalVal > 0 ? Number(((r.value / globalVal) * 100).toFixed(1)) : null,
      mappingVersion: r.region_mapping_version,
      dataStatus: 'REAL_PUBLIC',
    }));

  const mappingNote =
    grain === 'ANNUAL'
      ? 'Annual series 2017-2021 uses PRE_2022_01 region mapping; 2022+ uses POST_2022_01 reclassification.'
      : 'Monthly series 2024-01+ uses consistent POST_2022_01 statistical region mapping.';

  return { measureGroup: measure, periodGrain: grain, latestPeriod, globalTotal: globalVal, regionalSummary, series: rows, mappingNote };
}

export function listForecasts(db: DatabaseSync) {
  const runs = db
    .prepare(
      `SELECT f.*, u.display_name as generated_by_name
       FROM forecast_runs f
       LEFT JOIN users u ON u.user_id = f.generated_by
       ORDER BY f.generated_at DESC`
    )
    .all();
  return runs;
}

export function getForecastById(db: DatabaseSync, forecastRunId: string) {
  const run = db
    .prepare(
      `SELECT f.*, u.display_name as generated_by_name
       FROM forecast_runs f
       LEFT JOIN users u ON u.user_id = f.generated_by
       WHERE f.forecast_run_id = ?`
    )
    .get(forecastRunId);
  if (!run) throw new AppError(404, 'NOT_FOUND', 'Forecast run not found.');
  const values = db
    .prepare('SELECT * FROM forecast_values WHERE forecast_run_id = ? ORDER BY period_code ASC')
    .all(forecastRunId);
  return { ...run, values };
}

export function runForecastJob(
  db: DatabaseSync,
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
  const observations = db
    .prepare(
      `SELECT period_code as periodCode, period_grain as periodGrain, value
       FROM public_supply_facts
       WHERE data_status = 'REAL_PUBLIC' AND measure_group = ? AND region_code = ? AND period_grain = 'MONTHLY'
       ORDER BY period_code ASC`
    )
    .all(params.metricGroup, params.regionCode) as { periodCode: string; periodGrain: 'ANNUAL' | 'MONTHLY'; value: number | null }[];

  if (observations.length === 0) {
    throw new AppError(400, 'NO_SERIES_DATA', `No monthly actual observations found for ${params.metricGroup} / ${params.regionCode}.`);
  }

  // Validate math synchronously before queueing so invalid parameters fail fast with 400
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

  const jobResult = enqueueBackgroundJob(db, {
    jobType: 'BASELINE_FORECAST',
    actorId: params.actor.userId,
    requestRef: `${params.metricGroup}:${params.regionCode}:${params.method}`,
    runSync: params.runSync ?? true,
    handler: () => {
      return withTransaction(db, () => {
        const forecastRunId = newId('FC');
        const runNumber = nextDocNumber(db, 'forecast_runs', 'run_number', 'FC');
        const now = nowIso();
        const inputStart = observations[0].periodCode;
        const inputEnd = observations[observations.length - 1].periodCode;

        db.prepare(
          `INSERT INTO forecast_runs (forecast_run_id, run_number, metric_group, region_code, input_start, input_end, horizon, frequency, method, window_size, wape, bias, evaluation_note, source_data_version, status, generated_by, generated_at, data_status, is_synthetic)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'MONTHLY', ?, ?, ?, ?, ?, 'TS202609', 'GENERATED', ?, ?, 'SYNTHETIC', 1)`
        ).run(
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

        const insVal = db.prepare(
          'INSERT INTO forecast_values (forecast_value_id, forecast_run_id, period_code, forecast_qty, actual_qty, unit) VALUES (?, ?, ?, ?, ?, \'vehicles\')'
        );
        for (const v of previewOutput.values) {
          insVal.run(newId('FCV'), forecastRunId, v.periodCode, v.forecastQty, v.actualQty);
        }

        recordAuditLog(db, {
          actorId: params.actor.userId,
          actorEmail: params.actor.email,
          action: 'FORECAST_RUN_CREATED',
          entityType: 'FORECAST_RUN',
          entityId: forecastRunId,
          after: { runNumber, method: params.method, horizon: params.horizon, wape: previewOutput.wape },
          reason: 'Baseline monthly forecast executed (decision support only)',
          requestId: params.requestId,
        });

        return getForecastById(db, forecastRunId);
      });
    },
  });

  return jobResult;
}

export function reviewForecast(
  db: DatabaseSync,
  params: { forecastRunId: string; status: 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED'; comment?: string; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, () => {
    const fc = db.prepare('SELECT * FROM forecast_runs WHERE forecast_run_id = ?').get(params.forecastRunId) as
      | { forecast_run_id: string; status: string; generated_by: string; run_number: string }
      | undefined;
    if (!fc) throw new AppError(404, 'NOT_FOUND', 'Forecast run not found.');
    if (params.status === 'APPROVED' && fc.generated_by === params.actor.userId && params.actor.roleCode !== 'SYSTEM_ADMIN') {
      throw new AppError(403, 'SELF_APPROVAL_FORBIDDEN', 'Self-approval of own forecast run is prohibited.');
    }
    db.prepare(
      'UPDATE forecast_runs SET status = ?, reviewed_by = ?, reviewed_at = ?, review_comment = ? WHERE forecast_run_id = ?'
    ).run(params.status, params.actor.userId, nowIso(), params.comment ?? null, fc.forecast_run_id);

    recordAuditLog(db, {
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

export function listDealerOrders(db: DatabaseSync) {
  const orders = db
    .prepare(
      `SELECT o.*, d.dealer_code, d.dealer_name, r.region_code, r.region_name
       FROM dealer_orders_demo o
       JOIN dealers_demo d ON d.dealer_id = o.dealer_id
       JOIN regions r ON r.region_id = o.region_id
       ORDER BY o.created_at DESC`
    )
    .all() as (Record<string, unknown> & { dealer_order_id: string })[];

  const lines = db
    .prepare(
      `SELECT l.*, m.model_code, m.model_name
       FROM dealer_order_lines l
       JOIN vehicle_models_demo m ON m.model_id = l.model_id`
    )
    .all() as (Record<string, unknown> & { dealer_order_id: string })[];

  return orders.map((o) => ({
    ...o,
    lines: lines.filter((l) => l.dealer_order_id === o.dealer_order_id),
  }));
}

export function createDealerOrder(
  db: DatabaseSync,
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
  if (!params.lines || params.lines.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Dealer order requires at least one model line.');
  }
  return withTransaction(db, () => {
    const dealer = db.prepare('SELECT dealer_id FROM dealers_demo WHERE dealer_id = ?').get(params.dealerId);
    if (!dealer) throw new AppError(404, 'NOT_FOUND', 'Dealer not found.');

    const orderId = newId('DO');
    const orderNumber = nextDocNumber(db, 'dealer_orders_demo', 'order_number', 'DO');
    const now = nowIso();
    const initialStatus = params.submitImmediately ? 'SUBMITTED' : 'DRAFT';

    db.prepare(
      `INSERT INTO dealer_orders_demo (dealer_order_id, order_number, dealer_id, region_id, requested_period, requested_date, status, notes, created_by, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNTHETIC', 1)`
    ).run(orderId, orderNumber, params.dealerId, params.regionId, params.requestedPeriod, params.requestedDate, initialStatus, params.notes ?? '', params.actor.userId, now);

    const insLine = db.prepare(
      'INSERT INTO dealer_order_lines (line_id, dealer_order_id, model_id, quantity, fulfilled_qty, unit) VALUES (?, ?, ?, ?, 0, \'vehicles\')'
    );
    for (const line of params.lines) {
      if (line.quantity <= 0) throw new AppError(400, 'VALIDATION_ERROR', 'Order line quantity must be positive.');
      insLine.run(newId('DOL'), orderId, line.modelId, line.quantity);
    }

    if (params.submitImmediately) {
      createApprovalRequest(db, {
        entityType: 'DEALER_ORDER',
        entityId: orderId,
        entityNumber: orderNumber,
        requiredRoleCode: 'SALES_PLANNER',
        submittedBy: params.actor.userId,
        comment: params.notes || 'Dealer order submitted for approval',
      });
    }

    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'DEALER_ORDER_CREATED',
      entityType: 'DEALER_ORDER',
      entityId: orderId,
      after: { orderNumber, status: initialStatus },
      requestId: params.requestId,
    });

    return listDealerOrders(db).find((o) => (o as { dealer_order_id: string }).dealer_order_id === orderId);
  });
}

export function transitionDealerOrder(
  db: DatabaseSync,
  params: { dealerOrderId: string; targetStatus: 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'CANCELLED'; comment?: string; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, () => {
    const order = db.prepare('SELECT * FROM dealer_orders_demo WHERE dealer_order_id = ?').get(params.dealerOrderId) as
      | { dealer_order_id: string; order_number: string; status: string; created_by: string }
      | undefined;
    if (!order) throw new AppError(404, 'NOT_FOUND', 'Dealer order not found.');

    if (params.targetStatus === 'SUBMITTED') {
      if (order.status !== 'DRAFT') throw new AppError(409, 'INVALID_STATE', 'Only DRAFT orders can be submitted.');
      db.prepare("UPDATE dealer_orders_demo SET status = 'SUBMITTED' WHERE dealer_order_id = ?").run(order.dealer_order_id);
      createApprovalRequest(db, {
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
      db.prepare('UPDATE dealer_orders_demo SET status = ?, approved_by = ?, approved_at = ? WHERE dealer_order_id = ?').run(
        params.targetStatus,
        params.targetStatus === 'APPROVED' ? params.actor.userId : null,
        params.targetStatus === 'APPROVED' ? now : null,
        order.dealer_order_id
      );
      db.prepare("UPDATE approvals SET status = ?, decided_by = ?, decided_at = ?, comment = ? WHERE entity_type = 'DEALER_ORDER' AND entity_id = ? AND status = 'PENDING'").run(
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
      db.prepare("UPDATE dealer_orders_demo SET status = 'CANCELLED' WHERE dealer_order_id = ?").run(order.dealer_order_id);
    }

    recordAuditLog(db, {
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
    return listDealerOrders(db).find((o) => (o as { dealer_order_id: string }).dealer_order_id === order.dealer_order_id);
  });
}

export function listDemandPlans(db: DatabaseSync) {
  const plans = db
    .prepare(
      `SELECT dp.*, r.region_code, r.region_name, u.display_name as created_by_name,
              au.display_name as approved_by_name, ru.display_name as released_by_name
       FROM demand_plans dp
       JOIN regions r ON r.region_id = dp.region_id
       LEFT JOIN users u ON u.user_id = dp.created_by
       LEFT JOIN users au ON au.user_id = dp.approved_by
       LEFT JOIN users ru ON ru.user_id = dp.released_by
       ORDER BY dp.created_at DESC`
    )
    .all() as (Record<string, unknown> & { demand_plan_id: string })[];

  const lines = db
    .prepare(
      `SELECT l.*, m.model_code, m.model_name
       FROM demand_plan_lines l
       JOIN vehicle_models_demo m ON m.model_id = l.model_id`
    )
    .all() as (Record<string, unknown> & { demand_plan_id: string })[];

  return plans.map((p) => ({
    ...p,
    lines: lines.filter((l) => l.demand_plan_id === p.demand_plan_id),
  }));
}

export function getDemandPlanById(db: DatabaseSync, demandPlanId: string) {
  const plan = listDemandPlans(db).find((p) => (p as { demand_plan_id: string }).demand_plan_id === demandPlanId);
  if (!plan) throw new AppError(404, 'NOT_FOUND', 'Demand plan not found.');
  const events = db
    .prepare("SELECT * FROM workflow_events WHERE aggregate_type = 'DEMAND_PLAN' AND aggregate_id = ? ORDER BY occurred_at ASC")
    .all(demandPlanId);
  const prodPlans = db
    .prepare('SELECT production_plan_id, plan_number, status, period_code FROM production_plans WHERE demand_plan_id = ?')
    .all(demandPlanId);
  return { ...plan, events, productionPlans: prodPlans };
}

export function createDemandPlan(
  db: DatabaseSync,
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
  return withTransaction(db, () => {
    const planId = newId('DP');
    const planNumber = nextDocNumber(db, 'demand_plans', 'plan_number', 'DP');
    const now = nowIso();

    db.prepare(
      `INSERT INTO demand_plans (demand_plan_id, plan_number, plan_name, period_code, region_id, forecast_run_id, version, status, created_by, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, 1, 'DRAFT', ?, ?, 'SYNTHETIC', 1)`
    ).run(planId, planNumber, params.planName.trim(), params.periodCode, params.regionId, params.forecastRunId ?? null, params.actor.userId, now);

    const insLine = db.prepare(
      `INSERT INTO demand_plan_lines (line_id, demand_plan_id, model_id, dealer_order_id, forecast_qty, dealer_order_qty, planned_qty, unit)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'vehicles')`
    );
    for (const line of params.lines) {
      if (line.plannedQty <= 0) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Planned quantity must be greater than zero.');
      }
      insLine.run(newId('DPL'), planId, line.modelId, line.dealerOrderId ?? null, line.forecastQty ?? 0, line.dealerOrderQty ?? 0, line.plannedQty);
    }

    recordWorkflowEvent(db, {
      eventType: 'DemandPlanCreated',
      aggregateType: 'DEMAND_PLAN',
      aggregateId: planId,
      previousStatus: null,
      newStatus: 'DRAFT',
      correlationId: `CORR-${planId}`,
      actorId: params.actor.userId,
      payload: { planNumber },
    });

    recordAuditLog(db, {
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

export function transitionDemandPlan(
  db: DatabaseSync,
  params: {
    demandPlanId: string;
    action: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'RELEASE_TO_PRODUCTION' | 'REVISE';
    comment?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, () => {
    const dp = db.prepare('SELECT * FROM demand_plans WHERE demand_plan_id = ?').get(params.demandPlanId) as
      | { demand_plan_id: string; plan_number: string; status: DemandPlanStatus; created_by: string; version: number }
      | undefined;
    if (!dp) throw new AppError(404, 'NOT_FOUND', 'Demand plan not found.');

    const actionToStatus: Record<typeof params.action, DemandPlanStatus> = {
      SUBMIT: 'UNDER_REVIEW',
      APPROVE: 'APPROVED',
      REJECT: 'REJECTED',
      RELEASE_TO_PRODUCTION: 'RELEASED_TO_PRODUCTION',
      REVISE: 'REVISED',
    };
    const nextStatus = actionToStatus[params.action];

    try {
      assertDemandPlanTransition(dp.status, nextStatus);
    } catch (err) {
      throw new AppError(409, 'INVALID_STATE_TRANSITION', err instanceof Error ? err.message : 'Invalid transition.');
    }

    const now = nowIso();
    const corrId = `CORR-${dp.demand_plan_id}`;

    if (params.action === 'SUBMIT') {
      db.prepare("UPDATE demand_plans SET status = 'UNDER_REVIEW' WHERE demand_plan_id = ?").run(dp.demand_plan_id);
      createApprovalRequest(db, {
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
        const wf = db.prepare("SELECT prevent_self_approval FROM workflow_settings WHERE entity_type = 'DEMAND_PLAN'").get() as
          | { prevent_self_approval: number }
          | undefined;
        if (!wf || wf.prevent_self_approval === 1) {
          throw new AppError(403, 'SELF_APPROVAL_FORBIDDEN', 'Self-approval of Demand Plan is prohibited.');
        }
      }
      if (params.action === 'REJECT' && !params.comment?.trim()) {
        throw new AppError(400, 'COMMENT_REQUIRED', 'Rejection comment is required.');
      }
      db.prepare('UPDATE demand_plans SET status = ?, approved_by = ?, approved_at = ?, revision_reason = ? WHERE demand_plan_id = ?').run(
        nextStatus,
        params.action === 'APPROVE' ? params.actor.userId : null,
        params.action === 'APPROVE' ? now : null,
        params.action === 'REJECT' ? params.comment ?? null : null,
        dp.demand_plan_id
      );
      db.prepare("UPDATE approvals SET status = ?, decided_by = ?, decided_at = ?, comment = ? WHERE entity_type = 'DEMAND_PLAN' AND entity_id = ? AND status = 'PENDING'").run(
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
      db.prepare("UPDATE demand_plans SET status = 'RELEASED_TO_PRODUCTION', released_by = ?, released_at = ? WHERE demand_plan_id = ?").run(
        params.actor.userId,
        now,
        dp.demand_plan_id
      );
    } else if (params.action === 'REVISE') {
      if (!params.comment?.trim()) {
        throw new AppError(400, 'COMMENT_REQUIRED', 'Revision reason is required.');
      }
      db.prepare("UPDATE demand_plans SET status = 'REVISED', revision_reason = ?, version = version + 1 WHERE demand_plan_id = ?").run(
        params.comment.trim(),
        dp.demand_plan_id
      );
    }

    recordWorkflowEvent(db, {
      eventType: `DemandPlan${params.action}`,
      aggregateType: 'DEMAND_PLAN',
      aggregateId: dp.demand_plan_id,
      previousStatus: dp.status,
      newStatus: nextStatus,
      correlationId: corrId,
      actorId: params.actor.userId,
      payload: { comment: params.comment ?? '' },
    });

    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: `DEMAND_PLAN_${params.action}`,
      entityType: 'DEMAND_PLAN',
      entityId: dp.demand_plan_id,
      before: { status: dp.status },
      after: { status: nextStatus },
      reason: params.comment,
      requestId: params.requestId,
      correlationId: corrId,
    });

    return getDemandPlanById(db, dp.demand_plan_id);
  });
}
