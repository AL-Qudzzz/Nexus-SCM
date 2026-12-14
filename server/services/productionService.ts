import type { DbClient } from '../db/adapter.ts';
import type { AuthUser } from './authService.ts';
import { AppError, newId, nextDocNumber, nowIso } from './helpers.ts';
import { createApprovalRequest, notifyRole, recordAuditLog, recordWorkflowEvent } from './workflowService.ts';
import { enqueueBackgroundJob } from './workerService.ts';
import {
  calculateMrpOrderGuidance,
  evaluateMrpRequirement,
  isDemandPlanEligibleForProduction,
  type DemandPlanStatus,
} from '../domain/rules.ts';
import { postGoodsIssue } from './inventoryService.ts';
import { withTransaction } from '../db/connection.ts';
import { assertFactoryScope, assertRegionScope, assertWarehouseScope, isGlobalScope } from './scopePolicy.ts';

export async function listProductionWorkspace(db: DbClient, actor?: AuthUser) {
  const regWhere = actor && !isGlobalScope(actor) ? 'WHERE upper(r.region_code) = upper(?)' : '';
  const regArgs = actor && !isGlobalScope(actor) ? [actor.regionScope!] : [];

  const factories = await db.all(
    `SELECT f.*, r.region_code, r.region_name
     FROM factories f
     JOIN regions r ON r.region_id = f.region_id
     ${regWhere}
     ORDER BY f.factory_code ASC`,
    ...regArgs
  );

  const capacityScenarios = await db.all(
    `SELECT c.*, f.factory_code, f.factory_name, m.model_code, m.model_name
     FROM factory_capacity_scenarios c
     JOIN factories f ON f.factory_id = c.factory_id
     JOIN regions r ON r.region_id = f.region_id
     JOIN vehicle_models_demo m ON m.model_id = c.model_id
     ${regWhere}
     ORDER BY c.period_code DESC, c.scenario_code ASC`,
    ...regArgs
  );

  const boms = await db.all<Record<string, unknown> & { bom_id: string }>(
    `SELECT b.*, m.model_code, m.model_name
     FROM bom_headers b
     JOIN vehicle_models_demo m ON m.model_id = b.model_id
     ORDER BY m.model_code ASC, b.revision DESC`
  );

  const bomItems = await db.all<Record<string, unknown> & { bom_id: string }>(
    `SELECT bi.*, p.part_code, p.part_name, p.category
     FROM bom_items bi
     JOIN parts_demo p ON p.part_id = bi.part_id`
  );

  const plans = await db.all<Record<string, unknown> & { production_plan_id: string; factory_id: string }>(
    `SELECT pp.*, dp.plan_number as demand_plan_number, dp.status as demand_plan_status,
            f.factory_code, f.factory_name, cs.scenario_code, cs.capacity_units
     FROM production_plans pp
     JOIN demand_plans dp ON dp.demand_plan_id = pp.demand_plan_id
     JOIN factories f ON f.factory_id = pp.factory_id
     JOIN regions r ON r.region_id = f.region_id
     JOIN factory_capacity_scenarios cs ON cs.scenario_id = pp.capacity_scenario_id
     ${regWhere}
     ORDER BY pp.created_at DESC`,
    ...regArgs
  );

  const planLines = await db.all<Record<string, unknown> & { production_plan_id: string }>(
    `SELECT l.*, m.model_code, m.model_name
     FROM production_plan_lines l
     JOIN vehicle_models_demo m ON m.model_id = l.model_id`
  );

  const mrpRuns = await db.all(
    `SELECT mr.*, pp.plan_number as production_plan_number, u.display_name as run_by_name
     FROM mrp_runs mr
     JOIN production_plans pp ON pp.production_plan_id = mr.production_plan_id
     JOIN factories f ON f.factory_id = pp.factory_id
     JOIN regions r ON r.region_id = f.region_id
     LEFT JOIN users u ON u.user_id = mr.run_by
     ${regWhere}
     ORDER BY mr.run_at DESC`,
    ...regArgs
  );

  const orders = await db.all(
    `SELECT po.*, pp.plan_number as production_plan_number, m.model_code, m.model_name, f.factory_code, f.factory_name
     FROM production_orders po
     JOIN production_plans pp ON pp.production_plan_id = po.production_plan_id
     JOIN vehicle_models_demo m ON m.model_id = po.model_id
     JOIN factories f ON f.factory_id = po.factory_id
     JOIN regions r ON r.region_id = f.region_id
     ${regWhere}
     ORDER BY po.created_at DESC`,
    ...regArgs
  );

  const fgRefs = await db.all(
    `SELECT fg.*, po.order_number as production_order_number, m.model_code, m.model_name, w.warehouse_code
     FROM fg_receipt_references fg
     JOIN production_orders po ON po.production_order_id = fg.production_order_id
     JOIN factories f ON f.factory_id = po.factory_id
     JOIN regions r ON r.region_id = f.region_id
     JOIN vehicle_models_demo m ON m.model_id = fg.model_id
     JOIN warehouses_demo w ON w.warehouse_id = fg.target_warehouse_id
     ${regWhere}
     ORDER BY fg.created_at DESC`,
    ...regArgs
  );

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

export async function createFactory(
  db: DbClient,
  params: {
    factoryCode: string;
    factoryName: string;
    regionId: string;
    locationLabel: string;
    processScope: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  await assertRegionScope(db, params.actor, params.regionId, 'factory');
  if (!params.factoryCode?.trim() || !params.factoryName?.trim()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Factory code and name are required.');
  }
  return withTransaction(db, async () => {
    const dup = await db.get('SELECT factory_id FROM factories WHERE upper(factory_code) = upper(?)', params.factoryCode.trim());
    if (dup) throw new AppError(409, 'DUPLICATE_CODE', `Factory ${params.factoryCode} already exists.`);
    const factoryId = newId('FAC');
    await db.run(
      `INSERT INTO factories (factory_id, factory_code, factory_name, region_id, location_label, process_scope, status, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 'SYNTHETIC', 1)`,
      factoryId,
      params.factoryCode.trim().toUpperCase(),
      params.factoryName.trim(),
      params.regionId,
      params.locationLabel?.trim() || 'Japan',
      params.processScope?.trim() || 'Final Assembly'
    );

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'FACTORY_CREATED',
      entityType: 'FACTORY',
      entityId: factoryId,
      after: { factoryCode: params.factoryCode.trim().toUpperCase() },
      requestId: params.requestId,
    });
    return db.get('SELECT * FROM factories WHERE factory_id = ?', factoryId);
  });
}

export async function updateFactory(
  db: DbClient,
  params: { factoryId: string; factoryName?: string; locationLabel?: string; processScope?: string; status?: 'ACTIVE' | 'INACTIVE'; actor: AuthUser; requestId: string }
) {
  await assertFactoryScope(db, params.actor, params.factoryId);
  return withTransaction(db, async () => {
    const f = await db.get<{
      factory_id: string;
      factory_name: string;
      location_label: string;
      process_scope: string;
      status: string;
    }>('SELECT * FROM factories WHERE factory_id = ?', params.factoryId);
    if (!f) throw new AppError(404, 'NOT_FOUND', 'Factory not found.');
    await db.run(
      'UPDATE factories SET factory_name = ?, location_label = ?, process_scope = ?, status = ? WHERE factory_id = ?',
      params.factoryName?.trim() || f.factory_name,
      params.locationLabel?.trim() || f.location_label,
      params.processScope?.trim() || f.process_scope,
      params.status ?? f.status,
      f.factory_id
    );
    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'FACTORY_UPDATED',
      entityType: 'FACTORY',
      entityId: f.factory_id,
      requestId: params.requestId,
    });
    return db.get('SELECT * FROM factories WHERE factory_id = ?', f.factory_id);
  });
}

export async function createCapacityScenario(
  db: DbClient,
  params: {
    scenarioCode: string;
    factoryId: string;
    modelId: string;
    periodCode: string;
    capacityUnits: number;
    shiftsPerDay?: number;
    plannedDowntimeHours?: number;
    notes?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  await assertFactoryScope(db, params.actor, params.factoryId);
  if (!params.scenarioCode?.trim() || params.capacityUnits < 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Valid scenario code and non-negative capacity units are required.');
  }
  return withTransaction(db, async () => {
    const dup = await db.get(
      'SELECT scenario_id FROM factory_capacity_scenarios WHERE upper(scenario_code) = upper(?)',
      params.scenarioCode.trim()
    );
    if (dup) throw new AppError(409, 'DUPLICATE_CODE', `Scenario code ${params.scenarioCode} already exists.`);
    const scenarioId = newId('CAP');
    await db.run(
      `INSERT INTO factory_capacity_scenarios (scenario_id, scenario_code, factory_id, model_id, period_code, capacity_units, shifts_per_day, planned_downtime_hours, version, is_active, notes, data_status, is_synthetic, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, 'SYNTHETIC', 1, ?, ?)`,
      scenarioId,
      params.scenarioCode.trim().toUpperCase(),
      params.factoryId,
      params.modelId,
      params.periodCode,
      params.capacityUnits,
      params.shiftsPerDay ?? 2,
      params.plannedDowntimeHours ?? 0,
      params.notes ?? '',
      params.actor.userId,
      nowIso()
    );
    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'CAPACITY_SCENARIO_CREATED',
      entityType: 'CAPACITY_SCENARIO',
      entityId: scenarioId,
      after: { scenarioCode: params.scenarioCode, capacityUnits: params.capacityUnits },
      requestId: params.requestId,
    });
    return db.get('SELECT * FROM factory_capacity_scenarios WHERE scenario_id = ?', scenarioId);
  });
}

export async function updateCapacityScenario(
  db: DbClient,
  params: { scenarioId: string; capacityUnits?: number; shiftsPerDay?: number; plannedDowntimeHours?: number; isActive?: boolean; notes?: string; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, async () => {
    const cs = await db.get<{
      scenario_id: string;
      factory_id: string;
      capacity_units: number;
      shifts_per_day: number;
      planned_downtime_hours: number;
      is_active: number;
      notes: string;
    }>('SELECT * FROM factory_capacity_scenarios WHERE scenario_id = ?', params.scenarioId);
    if (!cs) throw new AppError(404, 'NOT_FOUND', 'Capacity scenario not found.');
    await assertFactoryScope(db, params.actor, cs.factory_id);
    if (params.capacityUnits !== undefined && params.capacityUnits < 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Capacity units cannot be negative.');
    }
    await db.run(
      'UPDATE factory_capacity_scenarios SET capacity_units = ?, shifts_per_day = ?, planned_downtime_hours = ?, is_active = ?, version = version + 1, notes = ? WHERE scenario_id = ?',
      params.capacityUnits ?? cs.capacity_units,
      params.shiftsPerDay ?? cs.shifts_per_day,
      params.plannedDowntimeHours ?? cs.planned_downtime_hours,
      params.isActive !== undefined ? (params.isActive ? 1 : 0) : cs.is_active,
      params.notes ?? cs.notes,
      cs.scenario_id
    );
    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'CAPACITY_SCENARIO_UPDATED',
      entityType: 'CAPACITY_SCENARIO',
      entityId: cs.scenario_id,
      requestId: params.requestId,
    });
    return db.get('SELECT * FROM factory_capacity_scenarios WHERE scenario_id = ?', cs.scenario_id);
  });
}

export async function createBomRevision(
  db: DbClient,
  params: {
    modelId: string;
    revision: string;
    effectiveFrom: string;
    items: { partId: string; qtyPerUnit: number; scrapFactor?: number }[];
    activateImmediately?: boolean;
    actor: AuthUser;
    requestId: string;
  }
) {
  if (!params.revision?.trim() || !params.items?.length) {
    throw new AppError(400, 'VALIDATION_ERROR', 'BOM revision label and at least one component line are required.');
  }
  return withTransaction(db, async () => {
    const dup = await db.get(
      'SELECT bom_id FROM bom_headers WHERE model_id = ? AND upper(revision) = upper(?)',
      params.modelId,
      params.revision.trim()
    );
    if (dup) throw new AppError(409, 'DUPLICATE_REVISION', `BOM revision ${params.revision} already exists for this model.`);

    const bomId = newId('BOM');
    const status = params.activateImmediately ? 'ACTIVE' : 'DRAFT';
    if (status === 'ACTIVE') {
      await db.run(
        "UPDATE bom_headers SET status = 'INACTIVE', effective_to = ? WHERE model_id = ? AND status = 'ACTIVE'",
        params.effectiveFrom,
        params.modelId
      );
    }

    await db.run(
      `INSERT INTO bom_headers (bom_id, model_id, revision, effective_from, status, created_by, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'SYNTHETIC', 1)`,
      bomId,
      params.modelId,
      params.revision.trim().toUpperCase(),
      params.effectiveFrom,
      status,
      params.actor.userId,
      nowIso()
    );

    for (const item of params.items) {
      if (item.qtyPerUnit <= 0 || (item.scrapFactor ?? 0) < 0) {
        throw new AppError(400, 'VALIDATION_ERROR', 'BOM qty per unit must be positive and scrap factor non-negative.');
      }
      await db.run(
        "INSERT INTO bom_items (bom_item_id, bom_id, part_id, qty_per_unit, scrap_factor, unit) VALUES (?, ?, ?, ?, ?, 'units')",
        newId('BOMI'),
        bomId,
        item.partId,
        item.qtyPerUnit,
        item.scrapFactor ?? 0
      );
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'BOM_REVISION_CREATED',
      entityType: 'BOM',
      entityId: bomId,
      after: { modelId: params.modelId, revision: params.revision, status },
      requestId: params.requestId,
    });
    const ws = await listProductionWorkspace(db);
    return ws.boms.find((b) => b.bom_id === bomId);
  });
}

export async function updateBomItems(
  db: DbClient,
  params: { bomId: string; items: { partId: string; qtyPerUnit: number; scrapFactor?: number }[]; actor: AuthUser; requestId: string }
) {
  if (!params.items?.length) throw new AppError(400, 'VALIDATION_ERROR', 'BOM must contain at least one component.');
  return withTransaction(db, async () => {
    const bom = await db.get<{ bom_id: string; status: string }>('SELECT * FROM bom_headers WHERE bom_id = ?', params.bomId);
    if (!bom) throw new AppError(404, 'NOT_FOUND', 'BOM not found.');
    if (bom.status !== 'DRAFT') {
      throw new AppError(409, 'INVALID_STATE', 'Only DRAFT BOM revisions can be modified in place. Create a new revision instead.');
    }
    await db.run('DELETE FROM bom_items WHERE bom_id = ?', bom.bom_id);
    for (const item of params.items) {
      if (item.qtyPerUnit <= 0) throw new AppError(400, 'VALIDATION_ERROR', 'BOM qty per unit must be positive.');
      await db.run(
        "INSERT INTO bom_items (bom_item_id, bom_id, part_id, qty_per_unit, scrap_factor, unit) VALUES (?, ?, ?, ?, ?, 'units')",
        newId('BOMI'),
        bom.bom_id,
        item.partId,
        item.qtyPerUnit,
        item.scrapFactor ?? 0
      );
    }
    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'BOM_ITEMS_UPDATED',
      entityType: 'BOM',
      entityId: bom.bom_id,
      requestId: params.requestId,
    });
    const ws = await listProductionWorkspace(db);
    return ws.boms.find((b) => b.bom_id === bom.bom_id);
  });
}

export async function activateBomRevision(db: DbClient, bomId: string, actor: AuthUser, requestId: string) {
  return withTransaction(db, async () => {
    const bom = await db.get<{ bom_id: string; model_id: string; effective_from: string; status: string }>(
      'SELECT * FROM bom_headers WHERE bom_id = ?',
      bomId
    );
    if (!bom) throw new AppError(404, 'NOT_FOUND', 'BOM not found.');
    await db.run(
      "UPDATE bom_headers SET status = 'INACTIVE', effective_to = ? WHERE model_id = ? AND status = 'ACTIVE' AND bom_id != ?",
      bom.effective_from,
      bom.model_id,
      bom.bom_id
    );
    await db.run("UPDATE bom_headers SET status = 'ACTIVE', effective_to = NULL WHERE bom_id = ?", bom.bom_id);
    await recordAuditLog(db, {
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'BOM_ACTIVATED',
      entityType: 'BOM',
      entityId: bom.bom_id,
      requestId,
    });
    const ws = await listProductionWorkspace(db);
    return ws.boms.find((b) => b.bom_id === bom.bom_id);
  });
}

export async function getProductionPlanById(db: DbClient, productionPlanId: string, actor?: AuthUser) {
  const ws = await listProductionWorkspace(db);
  const plan = ws.plans.find((p) => p.production_plan_id === productionPlanId);
  if (!plan) throw new AppError(404, 'NOT_FOUND', 'Production plan not found.');
  if (actor) await assertFactoryScope(db, actor, plan.factory_id);
  const mrpRuns = await db.all('SELECT * FROM mrp_runs WHERE production_plan_id = ? ORDER BY run_at DESC', productionPlanId);
  const orders = await db.all('SELECT * FROM production_orders WHERE production_plan_id = ? ORDER BY created_at DESC', productionPlanId);
  return { ...plan, mrpRuns, orders };
}

export async function createProductionPlan(
  db: DbClient,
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
  await assertFactoryScope(db, params.actor, params.factoryId);

  return withTransaction(db, async () => {
    const dp = await db.get<{ demand_plan_id: string; plan_number: string; status: DemandPlanStatus }>(
      'SELECT * FROM demand_plans WHERE demand_plan_id = ?',
      params.demandPlanId
    );
    if (!dp) throw new AppError(404, 'NOT_FOUND', 'Demand plan not found.');

    if (!isDemandPlanEligibleForProduction(dp.status)) {
      throw new AppError(
        409,
        'DEMAND_PLAN_NOT_RELEASED',
        `Demand Plan ${dp.plan_number} is in status ${dp.status}. Only RELEASED_TO_PRODUCTION plans can drive a Production Plan.`
      );
    }

    const cap = await db.get<{ scenario_id: string; capacity_units: number }>(
      'SELECT * FROM factory_capacity_scenarios WHERE scenario_id = ?',
      params.capacityScenarioId
    );
    if (!cap) throw new AppError(404, 'NOT_FOUND', 'Capacity scenario not found.');

    const totalPlanned = params.lines.reduce((s, l) => s + l.plannedQty, 0);
    if (totalPlanned > Number(cap.capacity_units)) {
      throw new AppError(
        409,
        'CAPACITY_EXCEEDED',
        `Planned volume (${totalPlanned}) exceeds capacity scenario limit (${cap.capacity_units}). Adjust volume or choose a higher capacity scenario.`
      );
    }

    const planId = newId('PP');
    const planNumber = await nextDocNumber(db, 'production_plans', 'plan_number', 'PP');
    const now = nowIso();

    await db.run(
      `INSERT INTO production_plans (production_plan_id, plan_number, demand_plan_id, factory_id, capacity_scenario_id, period_code, horizon_months, version, is_frozen, status, created_by, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, 'DRAFT', ?, ?, 'SYNTHETIC', 1)`,
      planId,
      planNumber,
      dp.demand_plan_id,
      params.factoryId,
      params.capacityScenarioId,
      params.periodCode,
      params.horizonMonths ?? 3,
      params.actor.userId,
      now
    );

    for (const l of params.lines) {
      if (l.plannedQty <= 0) throw new AppError(400, 'VALIDATION_ERROR', 'Planned line qty must be positive.');
      await db.run(
        "INSERT INTO production_plan_lines (line_id, production_plan_id, model_id, month_code, planned_qty, unit) VALUES (?, ?, ?, ?, ?, 'vehicles')",
        newId('PPL'),
        planId,
        l.modelId,
        l.monthCode,
        l.plannedQty
      );
    }

    await recordWorkflowEvent(db, {
      eventType: 'ProductionPlanCreated',
      aggregateType: 'PRODUCTION_PLAN',
      aggregateId: planId,
      previousStatus: null,
      newStatus: 'DRAFT',
      correlationId: `CORR-${dp.demand_plan_id}`,
      actorId: params.actor.userId,
      payload: { planNumber, demandPlanNumber: dp.plan_number },
    });

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'PRODUCTION_PLAN_CREATED',
      entityType: 'PRODUCTION_PLAN',
      entityId: planId,
      after: { planNumber, demandPlanId: dp.demand_plan_id, totalPlanned },
      requestId: params.requestId,
      correlationId: `CORR-${dp.demand_plan_id}`,
    });

    return getProductionPlanById(db, planId);
  });
}

export async function updateProductionPlan(
  db: DbClient,
  params: {
    productionPlanId: string;
    periodCode?: string;
    capacityScenarioId?: string;
    lines?: { modelId: string; monthCode: string; plannedQty: number }[];
    unfreezeReason?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const pp = await db.get<{
      production_plan_id: string;
      factory_id: string;
      capacity_scenario_id: string;
      period_code: string;
      is_frozen: number;
      status: string;
    }>('SELECT * FROM production_plans WHERE production_plan_id = ?', params.productionPlanId);
    if (!pp) throw new AppError(404, 'NOT_FOUND', 'Production plan not found.');
    await assertFactoryScope(db, params.actor, pp.factory_id);

    if (Number(pp.is_frozen) === 1 || pp.status === 'FROZEN') {
      if (!params.unfreezeReason?.trim() || !params.actor.permissions.includes('production.approve')) {
        throw new AppError(409, 'PLAN_FROZEN', 'Production plan is FROZEN. Modifying quantities requires production.approve permission and an unfreeze reason.');
      }
    }

    const capId = params.capacityScenarioId ?? pp.capacity_scenario_id;
    const cap = await db.get<{ capacity_units: number }>(
      'SELECT capacity_units FROM factory_capacity_scenarios WHERE scenario_id = ?',
      capId
    );
    if (!cap) throw new AppError(404, 'NOT_FOUND', 'Capacity scenario not found.');

    if (params.lines) {
      if (!params.lines.length) throw new AppError(400, 'VALIDATION_ERROR', 'Production plan requires at least one line.');
      const totalPlanned = params.lines.reduce((s, l) => s + l.plannedQty, 0);
      if (totalPlanned > Number(cap.capacity_units)) {
        throw new AppError(409, 'CAPACITY_EXCEEDED', `Planned volume (${totalPlanned}) exceeds capacity scenario limit (${cap.capacity_units}).`);
      }
      await db.run('DELETE FROM production_plan_lines WHERE production_plan_id = ?', pp.production_plan_id);
      for (const l of params.lines) {
        if (l.plannedQty <= 0) throw new AppError(400, 'VALIDATION_ERROR', 'Planned quantity must be positive.');
        await db.run(
          "INSERT INTO production_plan_lines (line_id, production_plan_id, model_id, month_code, planned_qty, unit) VALUES (?, ?, ?, ?, ?, 'vehicles')",
          newId('PPL'),
          pp.production_plan_id,
          l.modelId,
          l.monthCode,
          l.plannedQty
        );
      }
    }

    await db.run(
      'UPDATE production_plans SET period_code = ?, capacity_scenario_id = ?, version = version + 1 WHERE production_plan_id = ?',
      params.periodCode ?? pp.period_code,
      capId,
      pp.production_plan_id
    );

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'PRODUCTION_PLAN_UPDATED',
      entityType: 'PRODUCTION_PLAN',
      entityId: pp.production_plan_id,
      reason: params.unfreezeReason,
      requestId: params.requestId,
    });
    return getProductionPlanById(db, pp.production_plan_id);
  });
}

export async function transitionProductionPlan(
  db: DbClient,
  params: { productionPlanId: string; action: 'SUBMIT' | 'APPROVE' | 'RELEASE' | 'FREEZE' | 'CANCEL'; reason?: string; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, async () => {
    const pp = await db.get<{
      production_plan_id: string;
      plan_number: string;
      factory_id: string;
      status: string;
      created_by: string;
    }>('SELECT * FROM production_plans WHERE production_plan_id = ?', params.productionPlanId);
    if (!pp) throw new AppError(404, 'NOT_FOUND', 'Production plan not found.');
    await assertFactoryScope(db, params.actor, pp.factory_id);

    const now = nowIso();
    let nextStatus = pp.status;

    if (params.action === 'SUBMIT') {
      if (pp.status !== 'DRAFT') throw new AppError(409, 'INVALID_STATE', 'Only DRAFT production plans can be submitted.');
      nextStatus = 'UNDER_REVIEW';
      await db.run("UPDATE production_plans SET status = 'UNDER_REVIEW' WHERE production_plan_id = ?", pp.production_plan_id);
      await createApprovalRequest(db, {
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
      await db.run(
        "UPDATE production_plans SET status = 'APPROVED', approved_by = ?, approved_at = ? WHERE production_plan_id = ?",
        params.actor.userId,
        now,
        pp.production_plan_id
      );
      await db.run(
        "UPDATE approvals SET status = 'APPROVED', decided_by = ?, decided_at = ? WHERE entity_type = 'PRODUCTION_PLAN' AND entity_id = ? AND status = 'PENDING'",
        params.actor.userId,
        now,
        pp.production_plan_id
      );
    } else if (params.action === 'RELEASE') {
      if (!['APPROVED', 'DRAFT'].includes(pp.status)) throw new AppError(409, 'INVALID_STATE', 'Approve plan before releasing.');
      nextStatus = 'RELEASED';
      await db.run("UPDATE production_plans SET status = 'RELEASED', released_at = ? WHERE production_plan_id = ?", now, pp.production_plan_id);
    } else if (params.action === 'FREEZE') {
      nextStatus = 'FROZEN';
      await db.run("UPDATE production_plans SET status = 'FROZEN', is_frozen = 1 WHERE production_plan_id = ?", pp.production_plan_id);
    } else if (params.action === 'CANCEL') {
      if (['COMPLETED', 'CANCELLED'].includes(pp.status)) {
        throw new AppError(409, 'INVALID_STATE', `Cannot cancel plan in status ${pp.status}.`);
      }
      nextStatus = 'CANCELLED';
      await db.run("UPDATE production_plans SET status = 'CANCELLED' WHERE production_plan_id = ?", pp.production_plan_id);
      await db.run(
        "UPDATE approvals SET status = 'REJECTED', comment = 'Production plan cancelled' WHERE entity_type = 'PRODUCTION_PLAN' AND entity_id = ? AND status = 'PENDING'",
        pp.production_plan_id
      );
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: `PRODUCTION_PLAN_${params.action}`,
      entityType: 'PRODUCTION_PLAN',
      entityId: pp.production_plan_id,
      before: { status: pp.status },
      after: { status: nextStatus },
      reason: params.reason,
      requestId: params.requestId,
    });
    return getProductionPlanById(db, pp.production_plan_id);
  });
}

export async function runMrpJob(
  db: DbClient,
  params: { productionPlanId: string; warehouseId?: string; actor: AuthUser; requestId: string; runSync?: boolean }
) {
  const plan = await db.get<{ production_plan_id: string; plan_number: string; factory_id: string }>(
    'SELECT * FROM production_plans WHERE production_plan_id = ?',
    params.productionPlanId
  );
  if (!plan) throw new AppError(404, 'NOT_FOUND', 'Production plan not found.');
  await assertFactoryScope(db, params.actor, plan.factory_id);

  const targetWarehouseId = params.warehouseId || 'WH-001';
  await assertWarehouseScope(db, params.actor, targetWarehouseId, 'MRP stock warehouse');

  const lines = await db.all<{ model_id: string; month_code: string; planned_qty: number }>(
    'SELECT * FROM production_plan_lines WHERE production_plan_id = ?',
    plan.production_plan_id
  );
  if (!lines.length) throw new AppError(400, 'VALIDATION_ERROR', 'Production plan has no lines to explode.');

  return enqueueBackgroundJob(db, {
    jobType: 'MRP_EXPLOSION',
    actorId: params.actor.userId,
    requestRef: plan.plan_number,
    payload: { productionPlanId: plan.production_plan_id, warehouseId: targetWarehouseId },
    runSync: params.runSync ?? true,
    handler: async ({ updateProgress }) => {
      await updateProgress(35, 'Exploding active BOM structures');
      return withTransaction(db, async () => {
        const mrpRunId = newId('MRP');
        const runNumber = await nextDocNumber(db, 'mrp_runs', 'run_number', 'MRP');
        const now = nowIso();

        const partDemandMap = new Map<string, { bomId: string; grossQty: number; needByDate: string }>();
        const bomSnapshots: Record<string, string> = {};

        for (const l of lines) {
          const bom = await db.get<{ bom_id: string; revision: string }>(
            "SELECT bom_id, revision FROM bom_headers WHERE model_id = ? AND status = 'ACTIVE' ORDER BY effective_from DESC LIMIT 1",
            l.model_id
          );
          if (!bom) {
            throw new AppError(400, 'BOM_MISSING', `No ACTIVE BOM found for vehicle model ${l.model_id}.`);
          }
          bomSnapshots[l.model_id] = `${bom.bom_id}:${bom.revision}`;
          const items = await db.all<{ part_id: string; qty_per_unit: number; scrap_factor: number }>(
            'SELECT part_id, qty_per_unit, scrap_factor FROM bom_items WHERE bom_id = ?',
            bom.bom_id
          );
          for (const item of items) {
            const qty = Number(l.planned_qty) * Number(item.qty_per_unit) * (1 + Number(item.scrap_factor));
            const prev = partDemandMap.get(item.part_id);
            const lineNeedBy = `${l.month_code}-10`;
            const earliestNeedBy = prev && prev.needByDate < lineNeedBy ? prev.needByDate : lineNeedBy;
            partDemandMap.set(item.part_id, {
              bomId: prev ? prev.bomId : bom.bom_id,
              grossQty: (prev?.grossQty ?? 0) + qty,
              needByDate: earliestNeedBy,
            });
          }
        }

        await db.run(
          `INSERT INTO mrp_runs (mrp_run_id, run_number, production_plan_id, bom_snapshot_json, stock_snapshot_json, policy_snapshot_json, status, run_by, run_at, data_status, is_synthetic)
           VALUES (?, ?, ?, ?, ?, ?, 'SUCCEEDED', ?, ?, 'SYNTHETIC', 1)`,
          mrpRunId,
          runNumber,
          plan.production_plan_id,
          JSON.stringify(bomSnapshots),
          JSON.stringify({ warehouseId: targetWarehouseId, capturedAt: now }),
          JSON.stringify({ policySource: 'stock_policies' }),
          params.actor.userId,
          now
        );

        for (const [partId, info] of partDemandMap.entries()) {
          const bal = await db.get<{ on_hand: number; reserved: number; quarantined: number; blocked: number }>(
            "SELECT on_hand, reserved, quarantined, blocked FROM inventory_balances WHERE warehouse_id = ? AND item_type = 'PART' AND item_id = ?",
            targetWarehouseId,
            partId
          );
          const pol = await db.get<{ safety_stock: number }>(
            "SELECT safety_stock FROM stock_policies WHERE warehouse_id = ? AND item_type = 'PART' AND item_id = ? AND is_active = 1",
            targetWarehouseId,
            partId
          );

          const inboundRow = await db.get<{ confirmed_inbound: number }>(
            `SELECT COALESCE(SUM(CASE WHEN pol.confirmed_qty > 0 THEN pol.confirmed_qty - pol.received_qty ELSE 0 END), 0) as confirmed_inbound
             FROM purchase_order_lines pol
             JOIN purchase_orders po ON po.po_id = pol.po_id
             WHERE pol.part_id = ? AND po.warehouse_id = ? AND po.status IN ('ACKNOWLEDGED','PARTIALLY_CONFIRMED','PARTIALLY_RECEIVED')`,
            partId,
            targetWarehouseId
          );

          const confirmedInbound = Number(inboundRow?.confirmed_inbound ?? 0);
          const safetyStock = Number(pol?.safety_stock ?? 0);

          const mrpCalc = evaluateMrpRequirement({
            plannedProductionQty: 1,
            bomQtyPerUnit: info.grossQty,
            scrapFactor: 0,
            safetyStock,
            onHand: Number(bal?.on_hand ?? 0),
            reserved: Number(bal?.reserved ?? 0),
            quarantined: Number(bal?.quarantined ?? 0),
            blocked: Number(bal?.blocked ?? 0),
            confirmedInbound,
          });

          await db.run(
            `INSERT INTO material_requirements (requirement_id, mrp_run_id, part_id, bom_id, gross_requirement, available_stock, reserved_stock, confirmed_inbound, safety_stock, net_requirement, status, unit, need_by_date, linked_pr_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'units', ?, NULL)`,
            newId('MR'),
            mrpRunId,
            partId,
            info.bomId,
            mrpCalc.grossRequirement,
            mrpCalc.availableStock,
            Number(bal?.reserved ?? 0),
            confirmedInbound,
            safetyStock,
            mrpCalc.netRequirement,
            mrpCalc.status,
            info.needByDate
          );
        }

        await recordAuditLog(db, {
          actorId: params.actor.userId,
          actorEmail: params.actor.email,
          action: 'MRP_RUN_COMPLETED',
          entityType: 'MRP_RUN',
          entityId: mrpRunId,
          after: { runNumber, productionPlanId: plan.production_plan_id, partCount: partDemandMap.size },
          requestId: params.requestId,
        });

        await updateProgress(95, 'MRP material netting complete');
        return getMrpRunDetail(db, mrpRunId);
      });
    },
  });
}

export async function getMrpRunDetail(db: DbClient, mrpRunId: string) {
  const run = await db.get<Record<string, unknown>>(
    `SELECT mr.*, pp.plan_number as production_plan_number, pp.factory_id
     FROM mrp_runs mr
     JOIN production_plans pp ON pp.production_plan_id = mr.production_plan_id
     WHERE mr.mrp_run_id = ?`,
    mrpRunId
  );
  if (!run) throw new AppError(404, 'NOT_FOUND', 'MRP run not found.');
  const rawRequirements = await db.all<
    Record<string, unknown> & {
      part_id: string;
      need_by_date: string;
      net_requirement: number;
    }
  >(
    `SELECT mr.*, p.part_code, p.part_name, p.category, pr.pr_number as linked_pr_number
     FROM material_requirements mr
     JOIN parts_demo p ON p.part_id = mr.part_id
     LEFT JOIN purchase_requests pr ON pr.pr_id = mr.linked_pr_id
     WHERE mr.mrp_run_id = ?
     ORDER BY CASE mr.status WHEN 'SHORTAGE' THEN 0 WHEN 'ON_ORDER' THEN 1 ELSE 2 END, p.part_code ASC`,
    mrpRunId
  );
  const catalogTerms = await db.all<{ part_id: string; lead_time_days: number; unit_price: number | null }>(
    `SELECT part_id, lead_time_days, unit_price
     FROM supplier_parts_demo
     WHERE is_eligible = 1
     ORDER BY lead_time_days ASC, CASE WHEN unit_price IS NULL THEN 1 ELSE 0 END ASC, unit_price ASC`
  );
  const bestByPart = new Map<string, { lead_time_days: number; unit_price: number | null }>();
  for (const row of catalogTerms) {
    if (!bestByPart.has(row.part_id)) {
      bestByPart.set(row.part_id, {
        lead_time_days: Number(row.lead_time_days),
        unit_price: row.unit_price !== null && row.unit_price !== undefined ? Number(row.unit_price) : null,
      });
    }
  }
  const requirements = rawRequirements.map((reqRow) => {
    const terms = bestByPart.get(reqRow.part_id);
    const leadTimeDays = terms ? terms.lead_time_days : null;
    const unitPrice = terms ? terms.unit_price : null;
    const guidance = calculateMrpOrderGuidance({
      needByDate: String(reqRow.need_by_date ?? ''),
      leadTimeDays,
      netRequirement: Number(reqRow.net_requirement ?? 0),
      unitPrice,
    });
    return {
      ...reqRow,
      lead_time_days: leadTimeDays,
      unit_price: unitPrice,
      recommended_order_release_date: guidance.recommendedOrderReleaseDate,
      eoq_suggested_qty: guidance.eoqSuggestedQty,
    };
  });
  return { ...run, requirements };
}

export async function createProductionOrder(
  db: DbClient,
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
  return withTransaction(db, async () => {
    const pp = await db.get<{ production_plan_id: string; factory_id: string; status: string }>(
      'SELECT * FROM production_plans WHERE production_plan_id = ?',
      params.productionPlanId
    );
    if (!pp) throw new AppError(404, 'NOT_FOUND', 'Production plan not found.');
    await assertFactoryScope(db, params.actor, pp.factory_id);

    const bom = await db.get<{ bom_id: string }>(
      "SELECT bom_id FROM bom_headers WHERE model_id = ? AND status = 'ACTIVE' LIMIT 1",
      params.modelId
    );
    if (!bom) throw new AppError(400, 'BOM_MISSING', 'Active BOM required to create production order.');

    const orderId = newId('MFG');
    const orderNumber = await nextDocNumber(db, 'production_orders', 'order_number', 'MFG');
    const now = nowIso();

    await db.run(
      `INSERT INTO production_orders (production_order_id, order_number, production_plan_id, model_id, factory_id, bom_id, mrp_run_id, planned_qty, completed_qty, status, created_by, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'PLANNED', ?, ?, 'SYNTHETIC', 1)`,
      orderId,
      orderNumber,
      pp.production_plan_id,
      params.modelId,
      pp.factory_id,
      bom.bom_id,
      params.mrpRunId,
      params.plannedQty,
      params.actor.userId,
      now
    );

    await recordAuditLog(db, {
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

export async function getProductionOrderDetail(db: DbClient, orderId: string, actor?: AuthUser) {
  const order = await db.get<Record<string, unknown> & { factory_id: string }>(
    `SELECT po.*, pp.plan_number as production_plan_number, m.model_code, m.model_name, f.factory_code, f.factory_name
     FROM production_orders po
     JOIN production_plans pp ON pp.production_plan_id = po.production_plan_id
     JOIN vehicle_models_demo m ON m.model_id = po.model_id
     JOIN factories f ON f.factory_id = po.factory_id
     WHERE po.production_order_id = ?`,
    orderId
  );
  if (!order) throw new AppError(404, 'NOT_FOUND', 'Production order not found.');
  if (actor) await assertFactoryScope(db, actor, order.factory_id);

  const progressEvents = await db.all(
    'SELECT * FROM production_progress_events WHERE production_order_id = ? ORDER BY occurred_at ASC',
    orderId
  );
  const fgRefs = await db.all(
    `SELECT fg.*, w.warehouse_code, w.warehouse_name
     FROM fg_receipt_references fg
     JOIN warehouses_demo w ON w.warehouse_id = fg.target_warehouse_id
     WHERE fg.production_order_id = ?`,
    orderId
  );
  const bomItems = await db.all(
    `SELECT bi.*, p.part_code, p.part_name
     FROM bom_items bi
     JOIN parts_demo p ON p.part_id = bi.part_id
     WHERE bi.bom_id = (SELECT bom_id FROM production_orders WHERE production_order_id = ?)`,
    orderId
  );
  const materialIssueRecord = await db.get(
    'SELECT * FROM production_order_material_issues WHERE production_order_id = ?',
    orderId
  );

  return { ...order, progressEvents, fgReceiptReferences: fgRefs, bomItems, materialIssueRecord };
}

export async function executeProductionOrderAction(
  db: DbClient,
  params: {
    orderId: string;
    action: 'RELEASE' | 'ISSUE_MATERIALS' | 'START' | 'PROGRESS' | 'COMPLETE' | 'HOLD' | 'RESUME' | 'CANCEL';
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
  return withTransaction(db, async () => {
    const order = await db.get<{
      production_order_id: string;
      order_number: string;
      model_id: string;
      factory_id: string;
      bom_id: string;
      mrp_run_id: string;
      planned_qty: number;
      completed_qty: number;
      status: string;
      materials_issued_at: string | null;
    }>('SELECT * FROM production_orders WHERE production_order_id = ?', params.orderId);
    if (!order) throw new AppError(404, 'NOT_FOUND', 'Production order not found.');
    await assertFactoryScope(db, params.actor, order.factory_id);
    const now = nowIso();

    if (params.action === 'RELEASE') {
      if (order.status !== 'PLANNED' && order.status !== 'ON_HOLD') {
        throw new AppError(409, 'INVALID_STATE', `Cannot release order in status ${order.status}.`);
      }
      const shortages = await db.all<{ part_id: string }>(
        "SELECT part_id FROM material_requirements WHERE mrp_run_id = ? AND status = 'SHORTAGE'",
        order.mrp_run_id
      );
      if (shortages.length > 0 && !params.overrideReason?.trim()) {
        throw new AppError(
          409,
          'MRP_SHORTAGE_OVERRIDE_REQUIRED',
          `MRP run has ${shortages.length} unresolved shortage(s). Provide an authorized override reason to release.`
        );
      }
      await db.run(
        "UPDATE production_orders SET status = 'RELEASED', override_reason = ?, override_approved_by = ?, released_at = ? WHERE production_order_id = ?",
        params.overrideReason ?? null,
        params.overrideReason ? params.actor.userId : null,
        now,
        order.production_order_id
      );
      await db.run(
        "INSERT INTO production_progress_events (event_id, production_order_id, stage, produced_qty, note, actor_id, occurred_at) VALUES (?, ?, 'RELEASED_TO_SHOPFLOOR', 0, ?, ?, ?)",
        newId('PEVT'),
        order.production_order_id,
        params.overrideReason || 'Released to factory floor',
        params.actor.userId,
        now
      );
    } else if (params.action === 'ISSUE_MATERIALS') {
      if (!['RELEASED', 'IN_PROGRESS'].includes(order.status)) {
        throw new AppError(409, 'INVALID_STATE', 'Order must be RELEASED before issuing materials.');
      }
      const existingIssue = await db.get(
        'SELECT issue_record_id FROM production_order_material_issues WHERE production_order_id = ?',
        order.production_order_id
      );
      if (existingIssue || order.materials_issued_at) {
        throw new AppError(
          409,
          'MATERIALS_ALREADY_ISSUED',
          `BOM components have already been issued for production order ${order.order_number}. Duplicate material deduction is blocked.`
        );
      }
      const sourceWh = params.warehouseId || 'WH-001';
      await assertWarehouseScope(db, params.actor, sourceWh, 'component issue warehouse');

      const items = await db.all<{ part_id: string; qty_per_unit: number; scrap_factor: number }>(
        'SELECT part_id, qty_per_unit, scrap_factor FROM bom_items WHERE bom_id = ?',
        order.bom_id
      );
      const movementIds: string[] = [];
      for (const item of items) {
        const scrapMultiplier = 1 + Number(item.scrap_factor ?? 0);
        const issueQty = Number((Number(order.planned_qty) * Number(item.qty_per_unit) * scrapMultiplier).toFixed(4));
        const gi = (await postGoodsIssue(db, {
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
        })) as { movement_id?: string };
        if (gi?.movement_id) movementIds.push(gi.movement_id);
      }

      await db.run(
        `INSERT INTO production_order_material_issues (issue_record_id, production_order_id, warehouse_id, issued_by, issued_at, movement_ids_json)
         VALUES (?, ?, ?, ?, ?, ?)`,
        newId('POMI'),
        order.production_order_id,
        sourceWh,
        params.actor.userId,
        now,
        JSON.stringify(movementIds)
      );

      await db.run(
        "UPDATE production_orders SET status = 'IN_PROGRESS', materials_issued_at = ?, materials_issued_warehouse_id = ? WHERE production_order_id = ?",
        now,
        sourceWh,
        order.production_order_id
      );
      await db.run(
        "INSERT INTO production_progress_events (event_id, production_order_id, stage, produced_qty, note, actor_id, occurred_at) VALUES (?, ?, 'MATERIALS_ISSUED', 0, ?, ?, ?)",
        newId('PEVT'),
        order.production_order_id,
        `Issued BOM components from ${sourceWh}`,
        params.actor.userId,
        now
      );
    } else if (params.action === 'START') {
      if (!['RELEASED', 'IN_PROGRESS'].includes(order.status)) {
        throw new AppError(409, 'INVALID_STATE', `Order must be RELEASED before starting (${order.status}).`);
      }
      await db.run("UPDATE production_orders SET status = 'IN_PROGRESS' WHERE production_order_id = ?", order.production_order_id);
      await db.run(
        'INSERT INTO production_progress_events (event_id, production_order_id, stage, produced_qty, note, actor_id, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        newId('PEVT'),
        order.production_order_id,
        params.stage || 'LINE_STARTED',
        params.producedQty ?? 0,
        params.note || 'Assembly execution started on shop floor',
        params.actor.userId,
        now
      );
    } else if (params.action === 'PROGRESS') {
      if (!['RELEASED', 'IN_PROGRESS'].includes(order.status)) {
        throw new AppError(409, 'INVALID_STATE', 'Order must be RELEASED or IN_PROGRESS to record progress.');
      }
      const qty = Number(params.producedQty ?? 0);
      if (!Number.isFinite(qty) || qty < 0) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Progress produced quantity must be non-negative.');
      }
      const nextCompleted = Number(order.completed_qty) + qty;
      if (nextCompleted > Number(order.planned_qty)) {
        throw new AppError(409, 'OVER_COMPLETION', 'Progress quantity would exceed planned production order quantity.');
      }
      await db.run(
        "UPDATE production_orders SET status = 'IN_PROGRESS', completed_qty = ? WHERE production_order_id = ?",
        nextCompleted,
        order.production_order_id
      );
      await db.run(
        'INSERT INTO production_progress_events (event_id, production_order_id, stage, produced_qty, note, actor_id, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        newId('PEVT'),
        order.production_order_id,
        params.stage || 'FINAL_ASSEMBLY',
        qty,
        params.note || 'Assembly progress logged',
        params.actor.userId,
        now
      );
    } else if (params.action === 'COMPLETE') {
      if (!['RELEASED', 'IN_PROGRESS'].includes(order.status)) {
        throw new AppError(409, 'INVALID_STATE', 'Order must be RELEASED or IN_PROGRESS to complete.');
      }
      const stagedRow = await db.get<{ total_staged: number }>(
        'SELECT COALESCE(SUM(completed_qty), 0) as total_staged FROM fg_receipt_references WHERE production_order_id = ?',
        order.production_order_id
      );
      const existingStagedQty = Number(stagedRow?.total_staged ?? 0);
      const plannedQty = Number(order.planned_qty);
      const currentCompleted = Number(order.completed_qty);

      let nextCompleted: number;
      let stageQty: number;
      if (params.producedQty === undefined) {
        nextCompleted = plannedQty;
        stageQty = plannedQty - existingStagedQty;
      } else {
        const qtyInput = Number(params.producedQty);
        if (!Number.isFinite(qtyInput) || qtyInput <= 0) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Completion quantity must be positive.');
        }
        nextCompleted = currentCompleted + qtyInput;
        if (nextCompleted > plannedQty) {
          throw new AppError(409, 'OVER_COMPLETION', 'Completed quantity cannot exceed planned quantity.');
        }
        // When finishing the final batch of the order, stage any earlier PROGRESS units not yet staged for FG GRN.
        stageQty = nextCompleted >= plannedQty ? plannedQty - existingStagedQty : qtyInput;
      }

      if (stageQty <= 0 || existingStagedQty + stageQty > plannedQty) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Completion quantity must be positive and within remaining unstaged planned quantity.');
      }
      const targetFgWh = params.targetFgWarehouseId || 'WH-002';
      await assertWarehouseScope(db, params.actor, targetFgWh, 'target FG warehouse');
      const nextStatus = nextCompleted >= plannedQty ? 'COMPLETED' : 'IN_PROGRESS';

      await db.run(
        'UPDATE production_orders SET completed_qty = ?, status = ?, completed_at = ? WHERE production_order_id = ?',
        nextCompleted,
        nextStatus,
        nextStatus === 'COMPLETED' ? now : null,
        order.production_order_id
      );

      await db.run(
        "INSERT INTO production_progress_events (event_id, production_order_id, stage, produced_qty, note, actor_id, occurred_at) VALUES (?, ?, 'PRODUCTION_COMPLETED', ?, ?, ?, ?)",
        newId('PEVT'),
        order.production_order_id,
        stageQty,
        params.note || 'Completed units staged for Warehouse FG GRN',
        params.actor.userId,
        now
      );

      const refId = newId('FGREF');
      const refNum = await nextDocNumber(db, 'fg_receipt_references', 'reference_number', 'FGR');
      await db.run(
        `INSERT INTO fg_receipt_references (fg_receipt_ref_id, reference_number, production_order_id, model_id, target_warehouse_id, completed_qty, received_qty, status, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, 'PENDING_GRN', ?, ?)`,
        refId,
        refNum,
        order.production_order_id,
        order.model_id,
        targetFgWh,
        stageQty,
        params.actor.userId,
        now
      );

      await notifyRole(db, 'WAREHOUSE_STAFF', {
        title: `Finished Goods Ready for GRN: ${refNum}`,
        message: `${stageQty} finished vehicles from ${order.order_number} await Warehouse FG GRN posting.`,
        targetRoute: '/app/inventory/goods-receipts',
        entityType: 'FG_RECEIPT_REFERENCE',
        entityId: refId,
      });
    } else if (params.action === 'HOLD') {
      if (['COMPLETED', 'CANCELLED'].includes(order.status)) {
        throw new AppError(409, 'INVALID_STATE', `Cannot place order on hold in status ${order.status}.`);
      }
      await db.run("UPDATE production_orders SET status = 'ON_HOLD' WHERE production_order_id = ?", order.production_order_id);
      await db.run(
        "INSERT INTO production_progress_events (event_id, production_order_id, stage, produced_qty, note, actor_id, occurred_at) VALUES (?, ?, 'ON_HOLD', 0, ?, ?, ?)",
        newId('PEVT'),
        order.production_order_id,
        params.note || 'Order placed on hold',
        params.actor.userId,
        now
      );
    } else if (params.action === 'RESUME') {
      if (order.status !== 'ON_HOLD') {
        throw new AppError(409, 'INVALID_STATE', `Only ON_HOLD orders can be resumed (${order.status}).`);
      }
      const priorExec = await db.get<{ cnt: number }>(
        "SELECT COUNT(*) AS cnt FROM production_progress_events WHERE production_order_id = ? AND stage NOT IN ('RELEASED_TO_SHOPFLOOR', 'ON_HOLD', 'RESUMED', 'CANCELLED')",
        order.production_order_id
      );
      const resumedStatus =
        order.materials_issued_at || Number(order.completed_qty) > 0 || Number(priorExec?.cnt ?? 0) > 0
          ? 'IN_PROGRESS'
          : 'RELEASED';
      await db.run('UPDATE production_orders SET status = ? WHERE production_order_id = ?', resumedStatus, order.production_order_id);
      await db.run(
        "INSERT INTO production_progress_events (event_id, production_order_id, stage, produced_qty, note, actor_id, occurred_at) VALUES (?, ?, 'RESUMED', 0, ?, ?, ?)",
        newId('PEVT'),
        order.production_order_id,
        params.note || `Order resumed from hold to ${resumedStatus}`,
        params.actor.userId,
        now
      );
    } else if (params.action === 'CANCEL') {
      if (order.materials_issued_at || ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'].includes(order.status)) {
        throw new AppError(409, 'INVALID_STATE', 'Cannot cancel production order after materials have been issued or completion has started.');
      }
      await db.run("UPDATE production_orders SET status = 'CANCELLED' WHERE production_order_id = ?", order.production_order_id);
      await db.run(
        "INSERT INTO production_progress_events (event_id, production_order_id, stage, produced_qty, note, actor_id, occurred_at) VALUES (?, ?, 'CANCELLED', 0, ?, ?, ?)",
        newId('PEVT'),
        order.production_order_id,
        params.note || 'Order cancelled prior to material issue',
        params.actor.userId,
        now
      );
    } else {
      throw new AppError(400, 'INVALID_ACTION', `Unsupported production order action: ${params.action}`);
    }

    await recordAuditLog(db, {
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

/**
 * P1 FR-PRD-10: Production Plan Attainment Analytics & Execution Comparison
 * Keeps synthetic factory execution strictly separated from Toyota REAL_PUBLIC monthly production actuals.
 */
export async function getProductionAttainment(db: DbClient, actor?: AuthUser) {
  const scopeFilter = actor && !isGlobalScope(actor) ? 'AND upper(r.region_code) = upper(?)' : '';
  const scopeArgs = actor && !isGlobalScope(actor) ? [actor.regionScope!] : [];
  const byFactoryAndModel = await db.all<{
    factory_code: string;
    factory_name: string;
    model_code: string;
    model_name: string;
    order_count: number;
    total_planned_qty: number;
    total_completed_qty: number;
    completed_orders: number;
    override_releases: number;
  }>(
    `SELECT f.factory_code, f.factory_name, m.model_code, m.model_name,
            COUNT(po.production_order_id) as order_count,
            COALESCE(SUM(po.planned_qty), 0) as total_planned_qty,
            COALESCE(SUM(po.completed_qty), 0) as total_completed_qty,
            SUM(CASE WHEN po.status = 'COMPLETED' THEN 1 ELSE 0 END) as completed_orders,
            SUM(CASE WHEN po.override_reason IS NOT NULL THEN 1 ELSE 0 END) as override_releases
     FROM production_orders po
     JOIN factories f ON f.factory_id = po.factory_id
     JOIN regions r ON r.region_id = f.region_id
     JOIN vehicle_models_demo m ON m.model_id = po.model_id
     WHERE po.status != 'CANCELLED' ${scopeFilter}
     GROUP BY f.factory_id, f.factory_code, f.factory_name, m.model_id, m.model_code, m.model_name
     ORDER BY f.factory_code ASC, m.model_code ASC`,
    ...scopeArgs
  );

  const totalPlanned = byFactoryAndModel.reduce((s, r) => s + Number(r.total_planned_qty), 0);
  const totalCompleted = byFactoryAndModel.reduce((s, r) => s + Number(r.total_completed_qty), 0);

  const publicProductionActuals = await db.all(
    `SELECT period_code, region_code, value, yoy_rate, source_document_code, data_status
     FROM public_supply_facts
     WHERE data_status = 'REAL_PUBLIC' AND measure_group = 'PRODUCTION' AND period_grain = 'MONTHLY' AND region_code = 'GLOBAL' AND scope_label = region_code
     ORDER BY period_code DESC
     LIMIT 12`
  );

  const operationalProductionSeries = await db.all(
    `SELECT p.period_code, p.region_code, p.value, p.yoy_rate, p.source_document_code, p.data_status
     FROM public_supply_facts p
     WHERE p.data_status = 'SYNTHETIC' AND p.measure_group = 'PRODUCTION' AND p.period_grain = 'MONTHLY' AND p.region_code = 'GLOBAL' AND p.scope_label = p.region_code
       AND (p.source_document_code = 'USER-INPUT' OR NOT EXISTS (
         SELECT 1 FROM public_supply_facts u
         WHERE u.measure_group = p.measure_group AND u.scope_label = p.scope_label AND u.region_code = p.region_code
           AND u.period_code = p.period_code AND u.period_grain = p.period_grain AND u.period_type = p.period_type
           AND u.source_document_code = 'USER-INPUT'
       ))
     ORDER BY p.period_code DESC
     LIMIT 12`
  );

  return {
    syntheticSummary: {
      dataStatus: 'SYNTHETIC',
      totalPlannedQty: totalPlanned,
      totalCompletedQty: totalCompleted,
      attainmentPct: totalPlanned > 0 ? Number(((totalCompleted / totalPlanned) * 100).toFixed(1)) : 0,
      breakdown: byFactoryAndModel.map((r) => ({
        ...r,
        order_count: Number(r.order_count ?? 0),
        total_planned_qty: Number(r.total_planned_qty ?? 0),
        total_completed_qty: Number(r.total_completed_qty ?? 0),
        completed_orders: Number(r.completed_orders ?? 0),
        override_releases: Number(r.override_releases ?? 0),
        attainmentPct:
          Number(r.total_planned_qty) > 0
            ? Number(((Number(r.total_completed_qty) / Number(r.total_planned_qty)) * 100).toFixed(1))
            : 0,
      })),
    },
    publicReferenceContext: {
      dataStatus: 'REAL_PUBLIC',
      note: 'Toyota Motor Corporation monthly global production actuals (separate statistical domain; never summed with synthetic MES orders).',
      series: [...publicProductionActuals].reverse(),
    },
    operationalProductionContext: {
      dataStatus: 'SYNTHETIC',
      note: 'Operational/demo monthly global production series (manual CRUD entries override generated baseline).',
      series: [...operationalProductionSeries].reverse(),
    },
  };
}
