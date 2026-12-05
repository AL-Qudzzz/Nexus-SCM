import type { DatabaseSync } from 'node:sqlite';
import type { AuthUser } from './authService.ts';
import { AppError, newId, nextDocNumber, nowIso } from './helpers.ts';
import { createApprovalRequest, notifyRole, recordAuditLog, recordWorkflowEvent } from './workflowService.ts';
import { enqueueBackgroundJob } from './workerService.ts';
import { evaluateMrpRequirement, isDemandPlanEligibleForProduction, type DemandPlanStatus } from '../domain/rules.ts';
import { postGoodsIssue } from './inventoryService.ts';
import { withTransaction } from '../db/connection.ts';

export function listProductionWorkspace(db: DatabaseSync) {
  const factories = db
    .prepare(
      `SELECT f.*, r.region_code, r.region_name
       FROM factories f
       JOIN regions r ON r.region_id = f.region_id
       ORDER BY f.factory_code ASC`
    )
    .all();

  const capacityScenarios = db
    .prepare(
      `SELECT c.*, f.factory_code, f.factory_name, m.model_code, m.model_name
       FROM factory_capacity_scenarios c
       JOIN factories f ON f.factory_id = c.factory_id
       JOIN vehicle_models_demo m ON m.model_id = c.model_id
       ORDER BY c.period_code DESC`
    )
    .all();

  const boms = db
    .prepare(
      `SELECT b.*, m.model_code, m.model_name
       FROM bom_headers b
       JOIN vehicle_models_demo m ON m.model_id = b.model_id
       ORDER BY m.model_code ASC, b.revision DESC`
    )
    .all() as (Record<string, unknown> & { bom_id: string })[];

  const bomItems = db
    .prepare(
      `SELECT bi.*, p.part_code, p.part_name, p.category
       FROM bom_items bi
       JOIN parts_demo p ON p.part_id = bi.part_id`
    )
    .all() as (Record<string, unknown> & { bom_id: string })[];

  const plans = db
    .prepare(
      `SELECT pp.*, dp.plan_number as demand_plan_number, dp.status as demand_plan_status,
              f.factory_code, f.factory_name, cs.scenario_code, cs.capacity_units
       FROM production_plans pp
       JOIN demand_plans dp ON dp.demand_plan_id = pp.demand_plan_id
       JOIN factories f ON f.factory_id = pp.factory_id
       JOIN factory_capacity_scenarios cs ON cs.scenario_id = pp.capacity_scenario_id
       ORDER BY pp.created_at DESC`
    )
    .all() as (Record<string, unknown> & { production_plan_id: string })[];

  const planLines = db
    .prepare(
      `SELECT l.*, m.model_code, m.model_name
       FROM production_plan_lines l
       JOIN vehicle_models_demo m ON m.model_id = l.model_id`
    )
    .all() as (Record<string, unknown> & { production_plan_id: string })[];

  const mrpRuns = db
    .prepare(
      `SELECT mr.*, pp.plan_number as production_plan_number, u.display_name as run_by_name
       FROM mrp_runs mr
       JOIN production_plans pp ON pp.production_plan_id = mr.production_plan_id
       LEFT JOIN users u ON u.user_id = mr.run_by
       ORDER BY mr.run_at DESC`
    )
    .all();

  const orders = db
    .prepare(
      `SELECT po.*, pp.plan_number as production_plan_number, m.model_code, m.model_name, f.factory_code, f.factory_name
       FROM production_orders po
       JOIN production_plans pp ON pp.production_plan_id = po.production_plan_id
       JOIN vehicle_models_demo m ON m.model_id = po.model_id
       JOIN factories f ON f.factory_id = po.factory_id
       ORDER BY po.created_at DESC`
    )
    .all();

  const fgRefs = db
    .prepare(
      `SELECT fg.*, po.order_number as production_order_number, m.model_code, m.model_name, w.warehouse_code
       FROM fg_receipt_references fg
       JOIN production_orders po ON po.production_order_id = fg.production_order_id
       JOIN vehicle_models_demo m ON m.model_id = fg.model_id
       JOIN warehouses_demo w ON w.warehouse_id = fg.target_warehouse_id
       ORDER BY fg.created_at DESC`
    )
    .all();

  return {
    factories,
    capacityScenarios,
    boms: boms.map((b) => ({ ...b, items: bomItems.filter((i) => i.bom_id === b.bom_id) })),
    plans: plans.map((p) => ({ ...p, lines: planLines.filter((l) => l.production_plan_id === p.production_plan_id) })),
    mrpRuns,
    orders,
    fgReceiptReferences: fgRefs,
  };
}

export function createProductionPlan(
  db: DatabaseSync,
  params: {
    demandPlanId: string;
    factoryId: string;
    capacityScenarioId: string;
    periodCode: string;
    horizonMonths?: number;
    lines: { modelId: string; monthCode: string; plannedQty: number }[];
    actor: AuthUser;
    requestId: string;
  }
) {
  if (!params.lines?.length) throw new AppError(400, 'VALIDATION_ERROR', 'Production plan needs at least one line.');

  return withTransaction(db, () => {
    const dp = db.prepare('SELECT * FROM demand_plans WHERE demand_plan_id = ?').get(params.demandPlanId) as
      | { demand_plan_id: string; plan_number: string; status: DemandPlanStatus }
      | undefined;
    if (!dp) throw new AppError(404, 'NOT_FOUND', 'Demand plan not found.');

    // Conflict Resolution #1: APPROVED is NOT enough; must be RELEASED_TO_PRODUCTION
    if (!isDemandPlanEligibleForProduction(dp.status)) {
      throw new AppError(
        409,
        'DEMAND_PLAN_NOT_RELEASED',
        `Demand Plan ${dp.plan_number} is in status ${dp.status}. Only RELEASED_TO_PRODUCTION plans can drive a Production Plan.`
      );
    }

    const cap = db.prepare('SELECT * FROM factory_capacity_scenarios WHERE scenario_id = ?').get(params.capacityScenarioId) as
      | { scenario_id: string; capacity_units: number }
      | undefined;
    if (!cap) throw new AppError(404, 'NOT_FOUND', 'Capacity scenario not found.');

    const totalPlanned = params.lines.reduce((s, l) => s + l.plannedQty, 0);
    if (totalPlanned > cap.capacity_units) {
      throw new AppError(
        409,
        'CAPACITY_EXCEEDED',
        `Planned volume (${totalPlanned}) exceeds capacity scenario limit (${cap.capacity_units}). Adjust volume or choose a higher capacity scenario.`
      );
    }

    const planId = newId('PP');
    const planNumber = nextDocNumber(db, 'production_plans', 'plan_number', 'PP');
    const now = nowIso();

    db.prepare(
      `INSERT INTO production_plans (production_plan_id, plan_number, demand_plan_id, factory_id, capacity_scenario_id, period_code, horizon_months, version, is_frozen, status, created_by, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, 'DRAFT', ?, ?, 'SYNTHETIC', 1)`
    ).run(planId, planNumber, dp.demand_plan_id, params.factoryId, params.capacityScenarioId, params.periodCode, params.horizonMonths ?? 3, params.actor.userId, now);

    const insLine = db.prepare(
      "INSERT INTO production_plan_lines (line_id, production_plan_id, model_id, month_code, planned_qty, unit) VALUES (?, ?, ?, ?, ?, 'vehicles')"
    );
    for (const l of params.lines) {
      if (l.plannedQty <= 0) throw new AppError(400, 'VALIDATION_ERROR', 'Planned line qty must be positive.');
      insLine.run(newId('PPL'), planId, l.modelId, l.monthCode, l.plannedQty);
    }

    recordWorkflowEvent(db, {
      eventType: 'ProductionPlanCreated',
      aggregateType: 'PRODUCTION_PLAN',
      aggregateId: planId,
      previousStatus: null,
      newStatus: 'DRAFT',
      correlationId: `CORR-${dp.demand_plan_id}`,
      actorId: params.actor.userId,
      payload: { planNumber, demandPlanNumber: dp.plan_number },
    });

    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'PRODUCTION_PLAN_CREATED',
      entityType: 'PRODUCTION_PLAN',
      entityId: planId,
      after: { planNumber, demandPlanId: dp.demand_plan_id, totalPlanned },
      requestId: params.requestId,
      correlationId: `CORR-${dp.demand_plan_id}`,
    });

    return listProductionWorkspace(db).plans.find((p) => p.production_plan_id === planId);
  });
}

export function transitionProductionPlan(
  db: DatabaseSync,
  params: { productionPlanId: string; action: 'SUBMIT' | 'APPROVE' | 'RELEASE' | 'FREEZE'; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, () => {
    const pp = db.prepare('SELECT * FROM production_plans WHERE production_plan_id = ?').get(params.productionPlanId) as
      | { production_plan_id: string; plan_number: string; status: string; created_by: string }
      | undefined;
    if (!pp) throw new AppError(404, 'NOT_FOUND', 'Production plan not found.');
    const now = nowIso();
    let nextStatus = pp.status;

    if (params.action === 'SUBMIT') {
      if (pp.status !== 'DRAFT') throw new AppError(409, 'INVALID_STATE', 'Only DRAFT production plans can be submitted.');
      nextStatus = 'UNDER_REVIEW';
      db.prepare("UPDATE production_plans SET status = 'UNDER_REVIEW' WHERE production_plan_id = ?").run(pp.production_plan_id);
      createApprovalRequest(db, {
        entityType: 'PRODUCTION_PLAN',
        entityId: pp.production_plan_id,
        entityNumber: pp.plan_number,
        requiredRoleCode: 'PRODUCTION_PLANNER',
        submittedBy: params.actor.userId,
      });
    } else if (params.action === 'APPROVE') {
      if (!['DRAFT', 'UNDER_REVIEW'].includes(pp.status)) throw new AppError(409, 'INVALID_STATE', 'Plan not awaiting approval.');
      if (!params.actor.permissions.includes('production.approve')) throw new AppError(403, 'FORBIDDEN', 'Missing production.approve.');
      if (pp.created_by === params.actor.userId && params.actor.roleCode !== 'SYSTEM_ADMIN') {
        throw new AppError(403, 'SELF_APPROVAL_FORBIDDEN', 'Cannot self-approve your own production plan.');
      }
      nextStatus = 'APPROVED';
      db.prepare("UPDATE production_plans SET status = 'APPROVED', approved_by = ?, approved_at = ? WHERE production_plan_id = ?").run(
        params.actor.userId,
        now,
        pp.production_plan_id
      );
      db.prepare("UPDATE approvals SET status = 'APPROVED', decided_by = ?, decided_at = ? WHERE entity_type = 'PRODUCTION_PLAN' AND entity_id = ? AND status = 'PENDING'").run(
        params.actor.userId,
        now,
        pp.production_plan_id
      );
    } else if (params.action === 'RELEASE') {
      if (!['APPROVED', 'DRAFT'].includes(pp.status)) throw new AppError(409, 'INVALID_STATE', 'Approve plan before releasing.');
      nextStatus = 'RELEASED';
      db.prepare("UPDATE production_plans SET status = 'RELEASED', released_at = ? WHERE production_plan_id = ?").run(now, pp.production_plan_id);
    } else if (params.action === 'FREEZE') {
      nextStatus = 'FROZEN';
      db.prepare("UPDATE production_plans SET status = 'FROZEN', is_frozen = 1 WHERE production_plan_id = ?").run(pp.production_plan_id);
    }

    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: `PRODUCTION_PLAN_${params.action}`,
      entityType: 'PRODUCTION_PLAN',
      entityId: pp.production_plan_id,
      before: { status: pp.status },
      after: { status: nextStatus },
      requestId: params.requestId,
    });
    return listProductionWorkspace(db).plans.find((p) => p.production_plan_id === pp.production_plan_id);
  });
}

export function runMrpJob(
  db: DatabaseSync,
  params: { productionPlanId: string; warehouseId?: string; actor: AuthUser; requestId: string; runSync?: boolean }
) {
  const plan = db.prepare('SELECT * FROM production_plans WHERE production_plan_id = ?').get(params.productionPlanId) as
    | { production_plan_id: string; plan_number: string }
    | undefined;
  if (!plan) throw new AppError(404, 'NOT_FOUND', 'Production plan not found.');

  const lines = db.prepare('SELECT * FROM production_plan_lines WHERE production_plan_id = ?').all(plan.production_plan_id) as {
    model_id: string;
    month_code: string;
    planned_qty: number;
  }[];
  if (!lines.length) throw new AppError(400, 'VALIDATION_ERROR', 'Production plan has no lines to explode.');

  const targetWarehouseId = params.warehouseId || 'WH-001';

  return enqueueBackgroundJob(db, {
    jobType: 'MRP_EXPLOSION',
    actorId: params.actor.userId,
    requestRef: plan.plan_number,
    runSync: params.runSync ?? true,
    handler: () => {
      return withTransaction(db, () => {
        const mrpRunId = newId('MRP');
        const runNumber = nextDocNumber(db, 'mrp_runs', 'run_number', 'MRP');
        const now = nowIso();

        // Aggregate gross requirements by part across plan lines using ACTIVE BOMs
        const partDemandMap = new Map<
          string,
          { bomId: string; grossQty: number; needByDate: string }
        >();
        const bomSnapshots: Record<string, string> = {};

        for (const l of lines) {
          const bom = db
            .prepare("SELECT bom_id, revision FROM bom_headers WHERE model_id = ? AND status = 'ACTIVE' ORDER BY effective_from DESC LIMIT 1")
            .get(l.model_id) as { bom_id: string; revision: string } | undefined;
          if (!bom) {
            throw new AppError(400, 'BOM_MISSING', `No ACTIVE BOM found for vehicle model ${l.model_id}.`);
          }
          bomSnapshots[l.model_id] = `${bom.bom_id}:${bom.revision}`;
          const items = db.prepare('SELECT part_id, qty_per_unit, scrap_factor FROM bom_items WHERE bom_id = ?').all(bom.bom_id) as {
            part_id: string;
            qty_per_unit: number;
            scrap_factor: number;
          }[];
          for (const item of items) {
            const qty = l.planned_qty * item.qty_per_unit * (1 + item.scrap_factor);
            const prev = partDemandMap.get(item.part_id);
            partDemandMap.set(item.part_id, {
              bomId: bom.bom_id,
              grossQty: (prev?.grossQty ?? 0) + qty,
              needByDate: `${l.month_code}-10`,
            });
          }
        }

        db.prepare(
          `INSERT INTO mrp_runs (mrp_run_id, run_number, production_plan_id, bom_snapshot_json, stock_snapshot_json, policy_snapshot_json, status, run_by, run_at, data_status, is_synthetic)
           VALUES (?, ?, ?, ?, ?, ?, 'SUCCEEDED', ?, ?, 'SYNTHETIC', 1)`
        ).run(
          mrpRunId,
          runNumber,
          plan.production_plan_id,
          JSON.stringify(bomSnapshots),
          JSON.stringify({ warehouseId: targetWarehouseId, capturedAt: now }),
          JSON.stringify({ policySource: 'stock_policies' }),
          params.actor.userId,
          now
        );

        const insReq = db.prepare(
          `INSERT INTO material_requirements (requirement_id, mrp_run_id, part_id, bom_id, gross_requirement, available_stock, reserved_stock, confirmed_inbound, safety_stock, net_requirement, status, unit, need_by_date, linked_pr_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'units', ?, NULL)`
        );

        for (const [partId, info] of partDemandMap.entries()) {
          const bal = db
            .prepare('SELECT on_hand, reserved, quarantined, blocked FROM inventory_balances WHERE warehouse_id = ? AND item_type = \'PART\' AND item_id = ?')
            .get(targetWarehouseId, partId) as
            | { on_hand: number; reserved: number; quarantined: number; blocked: number }
            | undefined;
          const pol = db
            .prepare('SELECT safety_stock FROM stock_policies WHERE warehouse_id = ? AND item_type = \'PART\' AND item_id = ? AND is_active = 1')
            .get(targetWarehouseId, partId) as { safety_stock: number } | undefined;

          const inboundRow = db
            .prepare(
              `SELECT COALESCE(SUM(CASE WHEN pol.confirmed_qty > 0 THEN pol.confirmed_qty - pol.received_qty ELSE 0 END), 0) as confirmed_inbound
               FROM purchase_order_lines pol
               JOIN purchase_orders po ON po.po_id = pol.po_id
               WHERE pol.part_id = ? AND po.warehouse_id = ? AND po.status IN ('ACKNOWLEDGED','PARTIALLY_CONFIRMED','PARTIALLY_RECEIVED')`
            )
            .get(partId, targetWarehouseId) as { confirmed_inbound: number };

          const mrpCalc = evaluateMrpRequirement({
            plannedProductionQty: 1,
            bomQtyPerUnit: info.grossQty,
            scrapFactor: 0,
            safetyStock: pol?.safety_stock ?? 0,
            onHand: bal?.on_hand ?? 0,
            reserved: bal?.reserved ?? 0,
            quarantined: bal?.quarantined ?? 0,
            blocked: bal?.blocked ?? 0,
            confirmedInbound: inboundRow.confirmed_inbound ?? 0,
          });

          insReq.run(
            newId('MR'),
            mrpRunId,
            partId,
            info.bomId,
            mrpCalc.grossRequirement,
            mrpCalc.availableStock,
            bal?.reserved ?? 0,
            inboundRow.confirmed_inbound ?? 0,
            pol?.safety_stock ?? 0,
            mrpCalc.netRequirement,
            mrpCalc.status,
            info.needByDate
          );
        }

        recordAuditLog(db, {
          actorId: params.actor.userId,
          actorEmail: params.actor.email,
          action: 'MRP_RUN_COMPLETED',
          entityType: 'MRP_RUN',
          entityId: mrpRunId,
          after: { runNumber, productionPlanId: plan.production_plan_id, partCount: partDemandMap.size },
          requestId: params.requestId,
        });

        return getMrpRunDetail(db, mrpRunId);
      });
    },
  });
}

export function getMrpRunDetail(db: DatabaseSync, mrpRunId: string) {
  const run = db
    .prepare(
      `SELECT mr.*, pp.plan_number as production_plan_number, pp.factory_id
       FROM mrp_runs mr
       JOIN production_plans pp ON pp.production_plan_id = mr.production_plan_id
       WHERE mr.mrp_run_id = ?`
    )
    .get(mrpRunId);
  if (!run) throw new AppError(404, 'NOT_FOUND', 'MRP run not found.');
  const requirements = db
    .prepare(
      `SELECT mr.*, p.part_code, p.part_name, p.category, pr.pr_number as linked_pr_number
       FROM material_requirements mr
       JOIN parts_demo p ON p.part_id = mr.part_id
       LEFT JOIN purchase_requests pr ON pr.pr_id = mr.linked_pr_id
       WHERE mr.mrp_run_id = ?
       ORDER BY CASE mr.status WHEN 'SHORTAGE' THEN 0 WHEN 'ON_ORDER' THEN 1 ELSE 2 END, p.part_code ASC`
    )
    .all(mrpRunId);
  return { ...run, requirements };
}

export function createProductionOrder(
  db: DatabaseSync,
  params: {
    productionPlanId: string;
    modelId: string;
    mrpRunId: string;
    plannedQty: number;
    actor: AuthUser;
    requestId: string;
  }
) {
  if (params.plannedQty <= 0) throw new AppError(400, 'VALIDATION_ERROR', 'Planned production order quantity must be positive.');
  return withTransaction(db, () => {
    const pp = db.prepare('SELECT * FROM production_plans WHERE production_plan_id = ?').get(params.productionPlanId) as
      | { production_plan_id: string; factory_id: string; status: string }
      | undefined;
    if (!pp) throw new AppError(404, 'NOT_FOUND', 'Production plan not found.');
    const bom = db
      .prepare("SELECT bom_id FROM bom_headers WHERE model_id = ? AND status = 'ACTIVE' LIMIT 1")
      .get(params.modelId) as { bom_id: string } | undefined;
    if (!bom) throw new AppError(400, 'BOM_MISSING', 'Active BOM required to create production order.');

    const orderId = newId('MFG');
    const orderNumber = nextDocNumber(db, 'production_orders', 'order_number', 'MFG');
    const now = nowIso();

    db.prepare(
      `INSERT INTO production_orders (production_order_id, order_number, production_plan_id, model_id, factory_id, bom_id, mrp_run_id, planned_qty, completed_qty, status, created_by, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'PLANNED', ?, ?, 'SYNTHETIC', 1)`
    ).run(orderId, orderNumber, pp.production_plan_id, params.modelId, pp.factory_id, bom.bom_id, params.mrpRunId, params.plannedQty, params.actor.userId, now);

    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'PRODUCTION_ORDER_CREATED',
      entityType: 'PRODUCTION_ORDER',
      entityId: orderId,
      after: { orderNumber, plannedQty: params.plannedQty },
      requestId: params.requestId,
    });

    return getProductionOrderDetail(db, orderId);
  });
}

export function getProductionOrderDetail(db: DatabaseSync, orderId: string) {
  const order = db
    .prepare(
      `SELECT po.*, pp.plan_number as production_plan_number, m.model_code, m.model_name, f.factory_code, f.factory_name
       FROM production_orders po
       JOIN production_plans pp ON pp.production_plan_id = po.production_plan_id
       JOIN vehicle_models_demo m ON m.model_id = po.model_id
       JOIN factories f ON f.factory_id = po.factory_id
       WHERE po.production_order_id = ?`
    )
    .get(orderId);
  if (!order) throw new AppError(404, 'NOT_FOUND', 'Production order not found.');
  const progressEvents = db
    .prepare('SELECT * FROM production_progress_events WHERE production_order_id = ? ORDER BY occurred_at ASC')
    .all(orderId);
  const fgRefs = db
    .prepare(
      `SELECT fg.*, w.warehouse_code, w.warehouse_name
       FROM fg_receipt_references fg
       JOIN warehouses_demo w ON w.warehouse_id = fg.target_warehouse_id
       WHERE fg.production_order_id = ?`
    )
    .all(orderId);
  const bomItems = db
    .prepare(
      `SELECT bi.*, p.part_code, p.part_name
       FROM bom_items bi
       JOIN parts_demo p ON p.part_id = bi.part_id
       WHERE bi.bom_id = (SELECT bom_id FROM production_orders WHERE production_order_id = ?)`
    )
    .all(orderId);
  return { ...order, progressEvents, fgReceiptReferences: fgRefs, bomItems };
}

export function executeProductionOrderAction(
  db: DatabaseSync,
  params: {
    orderId: string;
    action: 'RELEASE' | 'ISSUE_MATERIALS' | 'PROGRESS' | 'COMPLETE' | 'HOLD';
    overrideReason?: string;
    warehouseId?: string;
    targetFgWarehouseId?: string;
    producedQty?: number;
    stage?: string;
    note?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, () => {
    const order = db.prepare('SELECT * FROM production_orders WHERE production_order_id = ?').get(params.orderId) as
      | {
          production_order_id: string;
          order_number: string;
          model_id: string;
          bom_id: string;
          mrp_run_id: string;
          planned_qty: number;
          completed_qty: number;
          status: string;
        }
      | undefined;
    if (!order) throw new AppError(404, 'NOT_FOUND', 'Production order not found.');
    const now = nowIso();

    if (params.action === 'RELEASE') {
      if (order.status !== 'PLANNED' && order.status !== 'ON_HOLD') {
        throw new AppError(409, 'INVALID_STATE', `Cannot release order in status ${order.status}.`);
      }
      const shortages = db
        .prepare("SELECT part_id FROM material_requirements WHERE mrp_run_id = ? AND status = 'SHORTAGE'")
        .all(order.mrp_run_id) as { part_id: string }[];
      if (shortages.length > 0 && !params.overrideReason?.trim()) {
        throw new AppError(
          409,
          'MRP_SHORTAGE_OVERRIDE_REQUIRED',
          `MRP run has ${shortages.length} unresolved shortage(s). Provide an authorized override reason to release.`
        );
      }
      db.prepare(
        "UPDATE production_orders SET status = 'RELEASED', override_reason = ?, override_approved_by = ?, released_at = ? WHERE production_order_id = ?"
      ).run(params.overrideReason ?? null, params.overrideReason ? params.actor.userId : null, now, order.production_order_id);
      db.prepare(
        'INSERT INTO production_progress_events (event_id, production_order_id, stage, produced_qty, note, actor_id, occurred_at) VALUES (?, ?, \'RELEASED_TO_SHOPFLOOR\', 0, ?, ?, ?)'
      ).run(newId('PEVT'), order.production_order_id, params.overrideReason || 'Released to factory floor', params.actor.userId, now);
    } else if (params.action === 'ISSUE_MATERIALS') {
      if (!['RELEASED', 'IN_PROGRESS'].includes(order.status)) {
        throw new AppError(409, 'INVALID_STATE', 'Order must be RELEASED before issuing materials.');
      }
      const sourceWh = params.warehouseId || 'WH-001';
      const items = db.prepare('SELECT part_id, qty_per_unit FROM bom_items WHERE bom_id = ?').all(order.bom_id) as {
        part_id: string;
        qty_per_unit: number;
      }[];
      for (const item of items) {
        const issueQty = Number((order.planned_qty * item.qty_per_unit).toFixed(4));
        postGoodsIssue(db, {
          purpose: 'PRODUCTION_CONSUMPTION',
          sourceId: order.production_order_id,
          sourceDocumentNumber: order.order_number,
          warehouseId: sourceWh,
          itemType: 'PART',
          itemId: item.part_id,
          issuedQty: issueQty,
          notes: `Issued for Production Order ${order.order_number}`,
          actor: params.actor,
          requestId: params.requestId,
        });
      }
      db.prepare("UPDATE production_orders SET status = 'IN_PROGRESS' WHERE production_order_id = ?").run(order.production_order_id);
      db.prepare(
        'INSERT INTO production_progress_events (event_id, production_order_id, stage, produced_qty, note, actor_id, occurred_at) VALUES (?, ?, \'MATERIALS_ISSUED\', 0, ?, ?, ?)'
      ).run(newId('PEVT'), order.production_order_id, `Issued BOM components from ${sourceWh}`, params.actor.userId, now);
    } else if (params.action === 'PROGRESS') {
      if (!['RELEASED', 'IN_PROGRESS'].includes(order.status)) {
        throw new AppError(409, 'INVALID_STATE', 'Order must be RELEASED or IN_PROGRESS to record progress.');
      }
      const qty = params.producedQty ?? 0;
      db.prepare("UPDATE production_orders SET status = 'IN_PROGRESS' WHERE production_order_id = ?").run(order.production_order_id);
      db.prepare(
        'INSERT INTO production_progress_events (event_id, production_order_id, stage, produced_qty, note, actor_id, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(newId('PEVT'), order.production_order_id, params.stage || 'FINAL_ASSEMBLY', qty, params.note || 'Assembly progress logged', params.actor.userId, now);
    } else if (params.action === 'COMPLETE') {
      if (!['RELEASED', 'IN_PROGRESS'].includes(order.status)) {
        throw new AppError(409, 'INVALID_STATE', 'Order must be RELEASED or IN_PROGRESS to complete.');
      }
      const qtyToComplete = params.producedQty ?? order.planned_qty - order.completed_qty;
      if (qtyToComplete <= 0) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Completion quantity must be positive.');
      }
      const nextCompleted = order.completed_qty + qtyToComplete;
      if (nextCompleted > order.planned_qty) {
        throw new AppError(409, 'OVER_COMPLETION', 'Completed quantity cannot exceed planned quantity.');
      }
      const targetFgWh = params.targetFgWarehouseId || 'WH-002';
      const nextStatus = nextCompleted >= order.planned_qty ? 'COMPLETED' : 'IN_PROGRESS';

      db.prepare('UPDATE production_orders SET completed_qty = ?, status = ?, completed_at = ? WHERE production_order_id = ?').run(
        nextCompleted,
        nextStatus,
        nextStatus === 'COMPLETED' ? now : null,
        order.production_order_id
      );

      db.prepare(
        'INSERT INTO production_progress_events (event_id, production_order_id, stage, produced_qty, note, actor_id, occurred_at) VALUES (?, ?, \'PRODUCTION_COMPLETED\', ?, ?, ?, ?)'
      ).run(newId('PEVT'), order.production_order_id, qtyToComplete, params.note || 'Completed units staged for Warehouse FG GRN', params.actor.userId, now);

      // Conflict Resolution #3: Create FG Receipt Reference (PENDING_GRN) — NEVER directly increment FG inventory_balances!
      const refId = newId('FGREF');
      const refNum = nextDocNumber(db, 'fg_receipt_references', 'reference_number', 'FGR');
      db.prepare(
        `INSERT INTO fg_receipt_references (fg_receipt_ref_id, reference_number, production_order_id, model_id, target_warehouse_id, completed_qty, received_qty, status, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, 'PENDING_GRN', ?, ?)`
      ).run(refId, refNum, order.production_order_id, order.model_id, targetFgWh, qtyToComplete, params.actor.userId, now);

      notifyRole(db, 'WAREHOUSE_STAFF', {
        title: `Finished Goods Ready for GRN: ${refNum}`,
        message: `${qtyToComplete} finished vehicles from ${order.order_number} await Warehouse FG GRN posting.`,
        targetRoute: '/app/inventory/goods-receipts',
        entityType: 'FG_RECEIPT_REFERENCE',
        entityId: refId,
      });
    } else if (params.action === 'HOLD') {
      db.prepare("UPDATE production_orders SET status = 'ON_HOLD' WHERE production_order_id = ?").run(order.production_order_id);
    }

    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: `PRODUCTION_ORDER_${params.action}`,
      entityType: 'PRODUCTION_ORDER',
      entityId: order.production_order_id,
      before: { status: order.status, completedQty: order.completed_qty },
      after: { action: params.action, producedQty: params.producedQty ?? null },
      reason: params.overrideReason ?? params.note,
      requestId: params.requestId,
    });

    return getProductionOrderDetail(db, order.production_order_id);
  });
}
