import type { DbClient } from '../db/adapter.ts';
import type { AuthUser } from './authService.ts';
import { AppError, newId, nextDocNumber, nowIso, withIdempotency } from './helpers.ts';
import { createApprovalRequest, recordAuditLog, recordWorkflowEvent } from './workflowService.ts';
import {
  assertValidTrackingTransition,
  calculateAvailableStock,
  calculateTransportCo2e,
  validatePodQuantities,
  type TrackingEventType,
} from '../domain/rules.ts';
import { postGoodsIssue, syncAlertsForBalance } from './inventoryService.ts';
import { withTransaction } from '../db/connection.ts';
import { assertDealerScope, assertWarehouseScope, isGlobalScope } from './scopePolicy.ts';

export async function listRouteScenarios(db: DbClient, actor?: AuthUser) {
  const where = actor && !isGlobalScope(actor) ? 'WHERE upper(r.region_code) = upper(?)' : '';
  const args = actor && !isGlobalScope(actor) ? [actor.regionScope!] : [];
  return db.all(
    `SELECT rs.*, w.warehouse_code, w.warehouse_name, r.region_code
     FROM route_scenarios rs
     JOIN warehouses_demo w ON w.warehouse_id = rs.origin_warehouse_id
     JOIN regions r ON r.region_id = w.region_id
     ${where}
     ORDER BY rs.scenario_code ASC`,
    ...args
  );
}

export async function createRouteScenario(
  db: DbClient,
  params: {
    scenarioCode: string;
    originWarehouseId: string;
    destinationLabel: string;
    transportMode: 'ROAD' | 'RAIL' | 'SEA' | 'MULTIMODAL';
    distanceKm: number;
    estimatedHours: number;
    emissionFactorKgPerTkm?: number | null;
    emissionFactorSource?: string;
    notes?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  if (!params.scenarioCode?.trim() || !params.destinationLabel?.trim()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Scenario code and destination label are required.');
  }
  if (params.distanceKm <= 0 || params.estimatedHours <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Distance and estimated hours must be positive.');
  }
  await assertWarehouseScope(db, params.actor, params.originWarehouseId, 'origin warehouse');

  return withTransaction(db, async () => {
    const dup = await db.get(
      'SELECT route_scenario_id FROM route_scenarios WHERE upper(scenario_code) = upper(?)',
      params.scenarioCode.trim()
    );
    if (dup) throw new AppError(409, 'DUPLICATE_SCENARIO_CODE', `Route scenario ${params.scenarioCode} already exists.`);

    const id = newId('RTE');
    await db.run(
      `INSERT INTO route_scenarios (route_scenario_id, scenario_code, origin_warehouse_id, destination_label, transport_mode, distance_km, estimated_hours, emission_factor_kg_per_tkm, emission_factor_source, version, is_active, notes, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, 'SYNTHETIC', 1)`,
      id,
      params.scenarioCode.trim().toUpperCase(),
      params.originWarehouseId,
      params.destinationLabel.trim(),
      params.transportMode,
      params.distanceKm,
      params.estimatedHours,
      params.emissionFactorKgPerTkm ?? null,
      params.emissionFactorSource ?? null,
      params.notes ?? ''
    );

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'ROUTE_SCENARIO_CREATED',
      entityType: 'ROUTE_SCENARIO',
      entityId: id,
      after: { scenarioCode: params.scenarioCode.trim().toUpperCase(), transportMode: params.transportMode, distanceKm: params.distanceKm },
      requestId: params.requestId,
    });

    const list = await listRouteScenarios(db);
    return list.find((r) => (r as { route_scenario_id: string }).route_scenario_id === id);
  });
}

export async function updateRouteScenario(
  db: DbClient,
  params: {
    routeScenarioId: string;
    destinationLabel?: string;
    transportMode?: 'ROAD' | 'RAIL' | 'SEA' | 'MULTIMODAL';
    distanceKm?: number;
    estimatedHours?: number;
    emissionFactorKgPerTkm?: number | null;
    isActive?: boolean;
    notes?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const existing = await db.get<{
      route_scenario_id: string;
      origin_warehouse_id: string;
      destination_label: string;
      transport_mode: string;
      distance_km: number;
      estimated_hours: number;
      emission_factor_kg_per_tkm: number | null;
      is_active: number;
      notes: string;
      version: number;
    }>('SELECT * FROM route_scenarios WHERE route_scenario_id = ?', params.routeScenarioId);
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Route scenario not found.');
    await assertWarehouseScope(db, params.actor, existing.origin_warehouse_id, 'origin warehouse');

    const dist = params.distanceKm ?? Number(existing.distance_km);
    const hrs = params.estimatedHours ?? Number(existing.estimated_hours);
    if (dist <= 0 || hrs <= 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Distance and estimated hours must be positive.');
    }

    await db.run(
      `UPDATE route_scenarios
       SET destination_label = ?, transport_mode = ?, distance_km = ?, estimated_hours = ?, emission_factor_kg_per_tkm = ?, is_active = ?, notes = ?, version = version + 1
       WHERE route_scenario_id = ?`,
      params.destinationLabel?.trim() || existing.destination_label,
      params.transportMode ?? existing.transport_mode,
      dist,
      hrs,
      params.emissionFactorKgPerTkm !== undefined ? params.emissionFactorKgPerTkm : existing.emission_factor_kg_per_tkm,
      params.isActive !== undefined ? (params.isActive ? 1 : 0) : existing.is_active,
      params.notes !== undefined ? params.notes : existing.notes,
      existing.route_scenario_id
    );

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'ROUTE_SCENARIO_UPDATED',
      entityType: 'ROUTE_SCENARIO',
      entityId: existing.route_scenario_id,
      after: { distanceKm: dist, estimatedHours: hrs },
      requestId: params.requestId,
    });

    const list = await listRouteScenarios(db);
    return list.find((r) => (r as { route_scenario_id: string }).route_scenario_id === existing.route_scenario_id);
  });
}

export async function listAllocations(db: DbClient, actor?: AuthUser) {
  const where =
    actor && !isGlobalScope(actor)
      ? 'WHERE upper(wr.region_code) = upper(?) OR upper(dr.region_code) = upper(?)'
      : '';
  const args = actor && !isGlobalScope(actor) ? [actor.regionScope!, actor.regionScope!] : [];
  return db.all(
    `SELECT a.*, o.order_number as dealer_order_number, d.dealer_name,
            w.warehouse_code, w.warehouse_name, m.model_code, m.model_name,
            wr.region_code as warehouse_region_code, dr.region_code as dealer_region_code
     FROM allocation_plans a
     JOIN dealer_orders_demo o ON o.dealer_order_id = a.dealer_order_id
     JOIN dealers_demo d ON d.dealer_id = o.dealer_id
     JOIN regions dr ON dr.region_id = d.region_id
     JOIN warehouses_demo w ON w.warehouse_id = a.warehouse_id
     JOIN regions wr ON wr.region_id = w.region_id
     JOIN vehicle_models_demo m ON m.model_id = a.model_id
     ${where}
     ORDER BY a.created_at DESC`,
    ...args
  );
}

export async function createAllocation(
  db: DbClient,
  params: {
    dealerOrderId: string;
    warehouseId: string;
    modelId: string;
    allocatedQty: number;
    submitImmediately?: boolean;
    requireApproval?: boolean;
    actor: AuthUser;
    requestId: string;
  }
) {
  if (params.allocatedQty <= 0) throw new AppError(400, 'VALIDATION_ERROR', 'Allocated quantity must be positive.');
  await assertWarehouseScope(db, params.actor, params.warehouseId, 'allocation warehouse');

  return withTransaction(db, async () => {
    const order = await db.get<{ dealer_order_id: string; order_number: string; dealer_id: string; status: string }>(
      'SELECT * FROM dealer_orders_demo WHERE dealer_order_id = ?',
      params.dealerOrderId
    );
    if (!order) throw new AppError(404, 'NOT_FOUND', 'Dealer order not found.');
    await assertDealerScope(db, params.actor, order.dealer_id);

    if (!['APPROVED', 'PLANNED'].includes(order.status)) {
      throw new AppError(409, 'INVALID_STATE', `Dealer order ${order.order_number} must be APPROVED before allocation (${order.status}).`);
    }

    const line = await db.get<{ quantity: number; fulfilled_qty: number }>(
      'SELECT quantity, fulfilled_qty FROM dealer_order_lines WHERE dealer_order_id = ? AND model_id = ?',
      order.dealer_order_id,
      params.modelId
    );
    const requestedQty = line ? Math.max(1, Number(line.quantity) - Number(line.fulfilled_qty)) : params.allocatedQty;

    const bal = await db.get<{
      balance_id: string;
      on_hand: number;
      reserved: number;
      quarantined: number;
      blocked: number;
      version: number;
    }>(
      "SELECT * FROM inventory_balances WHERE warehouse_id = ? AND item_type = 'FINISHED_GOOD' AND item_id = ?",
      params.warehouseId,
      params.modelId
    );

    const available = bal
      ? calculateAvailableStock({
          onHand: Number(bal.on_hand),
          reserved: Number(bal.reserved),
          quarantined: Number(bal.quarantined),
          blocked: Number(bal.blocked),
        })
      : 0;

    if (available < params.allocatedQty) {
      throw new AppError(409, 'INSUFFICIENT_FG_STOCK', `Available finished goods (${available}) is less than requested allocation (${params.allocatedQty}).`);
    }

    const now = nowIso();
    const allocId = newId('ALLOC');
    const allocNumber = await nextDocNumber(db, 'allocation_plans', 'allocation_number', 'ALC');
    const submit = params.submitImmediately !== false;
    const requireApproval = params.requireApproval === true;

    if (!submit) {
      await db.run(
        `INSERT INTO allocation_plans (allocation_id, allocation_number, dealer_order_id, warehouse_id, model_id, requested_qty, allocated_qty, is_partial, status, reservation_id, created_by, created_at, data_status, is_synthetic)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', NULL, ?, ?, 'SYNTHETIC', 1)`,
        allocId,
        allocNumber,
        order.dealer_order_id,
        params.warehouseId,
        params.modelId,
        requestedQty,
        params.allocatedQty,
        params.allocatedQty < requestedQty ? 1 : 0,
        params.actor.userId,
        now
      );

      await recordAuditLog(db, {
        actorId: params.actor.userId,
        actorEmail: params.actor.email,
        action: 'ALLOCATION_DRAFT_CREATED',
        entityType: 'ALLOCATION_PLAN',
        entityId: allocId,
        after: { allocNumber, allocatedQty: params.allocatedQty, status: 'DRAFT' },
        requestId: params.requestId,
      });

      const list = await listAllocations(db);
      return list.find((a) => (a as { allocation_id: string }).allocation_id === allocId);
    }

    const resId = newId('RES');
    const upd = await db.run(
      'UPDATE inventory_balances SET reserved = reserved + ?, version = version + 1, updated_at = ? WHERE balance_id = ? AND version = ?',
      params.allocatedQty,
      now,
      bal!.balance_id,
      bal!.version
    );
    if (upd.changes === 0) throw new AppError(409, 'CONCURRENCY_CONFLICT', 'Inventory changed concurrently; retry allocation.');

    await db.run(
      `INSERT INTO inventory_reservations (reservation_id, source_type, source_id, warehouse_id, item_type, item_id, reserved_qty, released_qty, status, created_by, created_at)
       VALUES (?, 'ALLOCATION', ?, ?, 'FINISHED_GOOD', ?, ?, 0, 'ACTIVE', ?, ?)`,
      resId,
      allocId,
      params.warehouseId,
      params.modelId,
      params.allocatedQty,
      params.actor.userId,
      now
    );

    const status = requireApproval ? 'PENDING_APPROVAL' : 'RESERVED';
    await db.run(
      `INSERT INTO allocation_plans (allocation_id, allocation_number, dealer_order_id, warehouse_id, model_id, requested_qty, allocated_qty, is_partial, status, reservation_id, created_by, approved_by, approved_at, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNTHETIC', 1)`,
      allocId,
      allocNumber,
      order.dealer_order_id,
      params.warehouseId,
      params.modelId,
      requestedQty,
      params.allocatedQty,
      params.allocatedQty < requestedQty ? 1 : 0,
      status,
      resId,
      params.actor.userId,
      requireApproval ? null : params.actor.userId,
      requireApproval ? null : now,
      now
    );

    if (requireApproval) {
      await createApprovalRequest(db, {
        entityType: 'ALLOCATION_PLAN',
        entityId: allocId,
        entityNumber: allocNumber,
        requiredRoleCode: 'LOGISTICS_COORDINATOR',
        submittedBy: params.actor.userId,
        comment: `Allocation ${allocNumber} for ${params.allocatedQty} vehicles`,
      });
    } else {
      await db.run(
        "UPDATE dealer_orders_demo SET status = 'PLANNED' WHERE dealer_order_id = ? AND status = 'APPROVED'",
        order.dealer_order_id
      );
    }

    await syncAlertsForBalance(db, params.warehouseId, 'FINISHED_GOOD', params.modelId);

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: requireApproval ? 'ALLOCATION_SUBMITTED' : 'ALLOCATION_RESERVED',
      entityType: 'ALLOCATION_PLAN',
      entityId: allocId,
      after: { allocNumber, allocatedQty: params.allocatedQty, reservationId: resId, status },
      requestId: params.requestId,
    });

    const list = await listAllocations(db);
    return list.find((a) => (a as { allocation_id: string }).allocation_id === allocId);
  });
}

export async function transitionAllocation(
  db: DbClient,
  params: {
    allocationId: string;
    action: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'CANCEL';
    comment?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const alloc = await db.get<{
      allocation_id: string;
      allocation_number: string;
      dealer_order_id: string;
      warehouse_id: string;
      model_id: string;
      allocated_qty: number;
      status: string;
      reservation_id: string | null;
      created_by: string;
    }>('SELECT * FROM allocation_plans WHERE allocation_id = ?', params.allocationId);
    if (!alloc) throw new AppError(404, 'NOT_FOUND', 'Allocation plan not found.');
    await assertWarehouseScope(db, params.actor, alloc.warehouse_id, 'allocation warehouse');

    const now = nowIso();
    let nextStatus = alloc.status;

    const releaseActiveReservation = async () => {
      if (!alloc.reservation_id) return;
      const resRow = await db.get<{
        reservation_id: string;
        warehouse_id: string;
        item_type: string;
        item_id: string;
        reserved_qty: number;
        released_qty: number;
        status: string;
      }>('SELECT * FROM inventory_reservations WHERE reservation_id = ?', alloc.reservation_id);
      if (resRow && resRow.status === 'ACTIVE') {
        const rem = Math.max(0, Number(resRow.reserved_qty) - Number(resRow.released_qty));
        await db.run(
          `UPDATE inventory_balances
           SET reserved = CASE WHEN reserved - ? > 0 THEN reserved - ? ELSE 0 END, updated_at = ?
           WHERE warehouse_id = ? AND item_type = ? AND item_id = ?`,
          rem,
          rem,
          now,
          resRow.warehouse_id,
          resRow.item_type,
          resRow.item_id
        );
        await db.run("UPDATE inventory_reservations SET released_qty = reserved_qty, status = 'RELEASED' WHERE reservation_id = ?", resRow.reservation_id);
        await syncAlertsForBalance(db, resRow.warehouse_id, resRow.item_type, resRow.item_id);
      }
    };

    if (params.action === 'SUBMIT') {
      if (alloc.status !== 'DRAFT') {
        throw new AppError(409, 'INVALID_STATE', `Allocation ${alloc.allocation_number} cannot be submitted from ${alloc.status}.`);
      }
      const bal = await db.get<{
        balance_id: string;
        on_hand: number;
        reserved: number;
        quarantined: number;
        blocked: number;
        version: number;
      }>(
        "SELECT * FROM inventory_balances WHERE warehouse_id = ? AND item_type = 'FINISHED_GOOD' AND item_id = ?",
        alloc.warehouse_id,
        alloc.model_id
      );
      const available = bal
        ? calculateAvailableStock({
            onHand: Number(bal.on_hand),
            reserved: Number(bal.reserved),
            quarantined: Number(bal.quarantined),
            blocked: Number(bal.blocked),
          })
        : 0;
      if (available < Number(alloc.allocated_qty)) {
        throw new AppError(409, 'INSUFFICIENT_FG_STOCK', `Available finished goods (${available}) is below allocation (${alloc.allocated_qty}).`);
      }
      const resId = newId('RES');
      await db.run(
        'UPDATE inventory_balances SET reserved = reserved + ?, version = version + 1, updated_at = ? WHERE balance_id = ? AND version = ?',
        alloc.allocated_qty,
        now,
        bal!.balance_id,
        bal!.version
      );
      await db.run(
        `INSERT INTO inventory_reservations (reservation_id, source_type, source_id, warehouse_id, item_type, item_id, reserved_qty, released_qty, status, created_by, created_at)
         VALUES (?, 'ALLOCATION', ?, ?, 'FINISHED_GOOD', ?, ?, 0, 'ACTIVE', ?, ?)`,
        resId,
        alloc.allocation_id,
        alloc.warehouse_id,
        alloc.model_id,
        alloc.allocated_qty,
        params.actor.userId,
        now
      );

      nextStatus = 'PENDING_APPROVAL';
      await db.run("UPDATE allocation_plans SET status = 'PENDING_APPROVAL', reservation_id = ? WHERE allocation_id = ?", resId, alloc.allocation_id);
      await createApprovalRequest(db, {
        entityType: 'ALLOCATION_PLAN',
        entityId: alloc.allocation_id,
        entityNumber: alloc.allocation_number,
        requiredRoleCode: 'LOGISTICS_COORDINATOR',
        submittedBy: params.actor.userId,
        comment: params.comment,
      });
    } else if (params.action === 'APPROVE' || params.action === 'REJECT') {
      if (!params.actor.permissions.includes('logistics.approve') && !params.actor.permissions.includes('approvals.decide')) {
        throw new AppError(403, 'FORBIDDEN', 'Role lacks logistics.approve permission.');
      }
      if (alloc.status !== 'PENDING_APPROVAL') {
        throw new AppError(409, 'INVALID_STATE', `Allocation ${alloc.allocation_number} must be PENDING_APPROVAL before ${params.action}.`);
      }
      const wfSetting = await db.get<{ prevent_self_approval: number }>(
        "SELECT prevent_self_approval FROM workflow_settings WHERE entity_type = 'ALLOCATION_PLAN'"
      );
      const preventSelf = wfSetting ? Number(wfSetting.prevent_self_approval) === 1 : true;
      if (params.action === 'APPROVE' && preventSelf && alloc.created_by === params.actor.userId) {
        throw new AppError(403, 'SELF_APPROVAL_FORBIDDEN', 'Self-approval is prohibited for allocation plans.');
      }
      if (params.action === 'REJECT' && !params.comment?.trim()) {
        throw new AppError(400, 'COMMENT_REQUIRED', 'Rejection comment is required.');
      }
      if (params.action === 'APPROVE') {
        nextStatus = alloc.reservation_id ? 'RESERVED' : 'APPROVED';
        await db.run(
          'UPDATE allocation_plans SET status = ?, approved_by = ?, approved_at = ? WHERE allocation_id = ?',
          nextStatus,
          params.actor.userId,
          now,
          alloc.allocation_id
        );
        await db.run(
          "UPDATE dealer_orders_demo SET status = 'PLANNED' WHERE dealer_order_id = ? AND status = 'APPROVED'",
          alloc.dealer_order_id
        );
      } else {
        await releaseActiveReservation();
        nextStatus = 'REJECTED';
        await db.run(
          "UPDATE allocation_plans SET status = 'REJECTED', approved_by = ?, approved_at = ? WHERE allocation_id = ?",
          params.actor.userId,
          now,
          alloc.allocation_id
        );
      }
      await db.run(
        "UPDATE approvals SET status = ?, decided_by = ?, decided_at = ?, comment = COALESCE(?, comment) WHERE entity_type = 'ALLOCATION_PLAN' AND entity_id = ? AND status = 'PENDING'",
        params.action === 'APPROVE' ? 'APPROVED' : 'REJECTED',
        params.actor.userId,
        now,
        params.comment ?? null,
        alloc.allocation_id
      );
    } else if (params.action === 'CANCEL') {
      if (!['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'RESERVED'].includes(alloc.status)) {
        throw new AppError(409, 'INVALID_STATE', `Allocation ${alloc.allocation_number} cannot be cancelled in status ${alloc.status}.`);
      }
      const activeShp = await db.get(
        "SELECT shipment_id FROM shipments_demo WHERE allocation_id = ? AND status != 'CANCELLED'",
        alloc.allocation_id
      );
      if (activeShp) {
        throw new AppError(409, 'ACTIVE_SHIPMENT_EXISTS', 'Cancel linked shipments before cancelling this allocation.');
      }
      await releaseActiveReservation();
      nextStatus = 'CANCELLED';
      await db.run("UPDATE allocation_plans SET status = 'CANCELLED' WHERE allocation_id = ?", alloc.allocation_id);
      await db.run(
        "UPDATE approvals SET status = 'REJECTED', decided_by = ?, decided_at = ?, comment = ? WHERE entity_type = 'ALLOCATION_PLAN' AND entity_id = ? AND status = 'PENDING'",
        params.actor.userId,
        now,
        params.comment || 'Allocation cancelled',
        alloc.allocation_id
      );
    } else {
      throw new AppError(400, 'INVALID_ACTION', `Unsupported allocation action: ${params.action}`);
    }

    await recordWorkflowEvent(db, {
      eventType: `AllocationPlan${params.action}`,
      aggregateType: 'ALLOCATION_PLAN',
      aggregateId: alloc.allocation_id,
      previousStatus: alloc.status,
      newStatus: nextStatus,
      correlationId: `CORR-${alloc.allocation_id}`,
      actorId: params.actor.userId,
    });

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: `ALLOCATION_${params.action}`,
      entityType: 'ALLOCATION_PLAN',
      entityId: alloc.allocation_id,
      before: { status: alloc.status },
      after: { status: nextStatus },
      reason: params.comment,
      requestId: params.requestId,
    });

    const list = await listAllocations(db);
    return list.find((a) => (a as { allocation_id: string }).allocation_id === alloc.allocation_id);
  });
}

export async function listShipments(db: DbClient, actor?: AuthUser) {
  const where =
    actor && !isGlobalScope(actor)
      ? 'WHERE upper(wr.region_code) = upper(?) OR upper(dr.region_code) = upper(?)'
      : '';
  const args = actor && !isGlobalScope(actor) ? [actor.regionScope!, actor.regionScope!] : [];
  const rows = await db.all<
    Record<string, unknown> & {
      shipment_id: string;
      planned_qty: number;
      distance_km: number | null;
      emission_factor_kg_per_tkm: number | null;
    }
  >(
    `SELECT s.*, a.allocation_number, a.dealer_order_id, w.warehouse_code, w.warehouse_name,
            d.dealer_code, d.dealer_name, d.warehouse_id as dealer_warehouse_id,
            wr.region_code as origin_region_code, dr.region_code as dealer_region_code,
            c.carrier_code, c.carrier_name, rs.scenario_code, rs.distance_km, rs.estimated_hours, rs.emission_factor_kg_per_tkm,
            m.model_code, m.model_name
     FROM shipments_demo s
     JOIN allocation_plans a ON a.allocation_id = s.allocation_id
     JOIN warehouses_demo w ON w.warehouse_id = s.origin_warehouse_id
     JOIN regions wr ON wr.region_id = w.region_id
     JOIN dealers_demo d ON d.dealer_id = s.dealer_id
     JOIN regions dr ON dr.region_id = d.region_id
     JOIN carriers_demo c ON c.carrier_id = s.carrier_id
     JOIN route_scenarios rs ON rs.route_scenario_id = s.route_scenario_id
     JOIN vehicle_models_demo m ON m.model_id = s.model_id
     ${where}
     ORDER BY s.created_at DESC`,
    ...args
  );

  const massParam = await db.get<{ numeric_value: number | null }>(
    "SELECT numeric_value FROM parameter_catalog WHERE parameter_code = 'TOM16_VEHICLE_MASS' AND is_active = 1 ORDER BY version DESC LIMIT 1"
  );
  const vehicleMassTons =
    massParam?.numeric_value !== null && massParam?.numeric_value !== undefined && Number(massParam.numeric_value) > 0
      ? Number(massParam.numeric_value)
      : 1.85;

  return rows.map((r) => {
    const co2 = calculateTransportCo2e({
      distanceKm: r.distance_km !== null ? Number(r.distance_km) : null,
      loadTons: Number(r.planned_qty) * vehicleMassTons,
      emissionFactorKgPerTkm: r.emission_factor_kg_per_tkm !== null ? Number(r.emission_factor_kg_per_tkm) : null,
    });
    return {
      ...r,
      vehicle_mass_tons: vehicleMassTons,
      co2e_kg: co2.co2eKg,
      co2e_label: co2.label,
    };
  });
}

export async function getShipmentDetail(db: DbClient, shipmentId: string, actor?: AuthUser) {
  const list = await listShipments(db, actor);
  const shipment = list.find((s) => (s as { shipment_id: string }).shipment_id === shipmentId);
  if (!shipment) throw new AppError(404, 'NOT_FOUND', 'Shipment not found.');
  const trackingEvents = await db.all(
    `SELECT te.*, u.display_name as actor_name
     FROM tracking_events te
     LEFT JOIN users u ON u.user_id = te.actor_id
     WHERE te.shipment_id = ?
     ORDER BY te.event_timestamp ASC, te.created_at ASC, te.tracking_event_id ASC`,
    shipmentId
  );
  const pods = await db.all(
    `SELECT p.*, u.display_name as recorded_by_name
     FROM proof_of_delivery p
     LEFT JOIN users u ON u.user_id = p.recorded_by
     WHERE p.shipment_id = ?
     ORDER BY p.created_at DESC`,
    shipmentId
  );

  return { ...shipment, trackingEvents, pods };
}

export async function createShipment(
  db: DbClient,
  params: {
    allocationId: string;
    carrierId: string;
    routeScenarioId: string;
    plannedDispatchAt: string;
    promisedDeliveryAt: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const alloc = await db.get<{
      allocation_id: string;
      warehouse_id: string;
      dealer_id: string;
      model_id: string;
      allocated_qty: number;
      status: string;
    }>(
      `SELECT a.*, o.dealer_id FROM allocation_plans a JOIN dealer_orders_demo o ON o.dealer_order_id = a.dealer_order_id WHERE a.allocation_id = ?`,
      params.allocationId
    );
    if (!alloc) throw new AppError(404, 'NOT_FOUND', 'Allocation plan not found.');
    await assertWarehouseScope(db, params.actor, alloc.warehouse_id, 'origin warehouse');
    await assertDealerScope(db, params.actor, alloc.dealer_id);

    if (!['RESERVED', 'APPROVED'].includes(alloc.status)) {
      throw new AppError(409, 'INVALID_STATE', `Allocation must be in RESERVED or APPROVED status before creating shipment (${alloc.status}).`);
    }
    const route = await db.get<{ transport_mode: string }>(
      'SELECT transport_mode FROM route_scenarios WHERE route_scenario_id = ?',
      params.routeScenarioId
    );
    if (!route) throw new AppError(404, 'NOT_FOUND', 'Route scenario not found.');

    const shipmentId = newId('SHP');
    const shipmentNumber = await nextDocNumber(db, 'shipments_demo', 'shipment_number', 'SHP');
    const now = nowIso();

    await db.run(
      `INSERT INTO shipments_demo (shipment_id, shipment_number, allocation_id, origin_warehouse_id, dealer_id, carrier_id, route_scenario_id, transport_mode, model_id, planned_qty, planned_dispatch_at, promised_delivery_at, status, created_by, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'READY', ?, ?, 'SYNTHETIC', 1)`,
      shipmentId,
      shipmentNumber,
      alloc.allocation_id,
      alloc.warehouse_id,
      alloc.dealer_id,
      params.carrierId,
      params.routeScenarioId,
      route.transport_mode,
      alloc.model_id,
      alloc.allocated_qty,
      params.plannedDispatchAt,
      params.promisedDeliveryAt,
      params.actor.userId,
      now
    );

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'SHIPMENT_CREATED',
      entityType: 'SHIPMENT',
      entityId: shipmentId,
      after: { shipmentNumber, allocationId: alloc.allocation_id },
      requestId: params.requestId,
    });

    return getShipmentDetail(db, shipmentId);
  });
}

export async function dispatchShipment(
  db: DbClient,
  params: { shipmentId: string; idempotencyKey?: string; actor: AuthUser; requestId: string }
) {
  const res = await withIdempotency(
    db,
    params.idempotencyKey,
    `/api/v1/logistics/shipments/${params.shipmentId}/dispatch`,
    params.actor.userId,
    { shipmentId: params.shipmentId },
    () =>
      withTransaction(db, async () => {
        const shp = await db.get<{
          shipment_id: string;
          shipment_number: string;
          allocation_id: string;
          origin_warehouse_id: string;
          model_id: string;
          planned_qty: number;
          status: string;
        }>('SELECT * FROM shipments_demo WHERE shipment_id = ?', params.shipmentId);
        if (!shp) throw new AppError(404, 'NOT_FOUND', 'Shipment not found.');
        await assertWarehouseScope(db, params.actor, shp.origin_warehouse_id, 'origin warehouse');
        if (!['PLANNED', 'READY'].includes(shp.status)) {
          throw new AppError(409, 'INVALID_STATE', `Shipment ${shp.shipment_number} already dispatched or closed (${shp.status}).`);
        }

        const alloc = await db.get<{ reservation_id: string | null }>(
          'SELECT reservation_id FROM allocation_plans WHERE allocation_id = ?',
          shp.allocation_id
        );

        await postGoodsIssue(db, {
          purpose: 'DISPATCH',
          sourceId: shp.shipment_id,
          sourceDocumentNumber: shp.shipment_number,
          warehouseId: shp.origin_warehouse_id,
          itemType: 'FINISHED_GOOD',
          itemId: shp.model_id,
          issuedQty: Number(shp.planned_qty),
          consumeReservationId: alloc?.reservation_id ?? null,
          notes: `Dispatched shipment ${shp.shipment_number}`,
          idempotencyKey: params.idempotencyKey ? `GI:${params.idempotencyKey}` : undefined,
          actor: params.actor,
          requestId: params.requestId,
        });

        const now = nowIso();
        await db.run(
          "UPDATE shipments_demo SET status = 'DISPATCHED', dispatched_qty = ?, dispatched_at = ? WHERE shipment_id = ?",
          shp.planned_qty,
          now,
          shp.shipment_id
        );
        await db.run("UPDATE allocation_plans SET status = 'SHIPPED' WHERE allocation_id = ?", shp.allocation_id);

        await db.run(
          `INSERT INTO tracking_events (tracking_event_id, shipment_id, event_type, event_timestamp, location_label, note, actor_id, created_at, idempotency_key)
           VALUES (?, ?, 'PICKED_UP', ?, 'Origin Marshaling Yard', 'Carrier picked up allocated vehicles and departed dispatch gate', ?, ?, ?)`,
          newId('TRK'),
          shp.shipment_id,
          now,
          params.actor.userId,
          now,
          params.idempotencyKey ? `TRK:${params.idempotencyKey}` : null
        );

        await recordWorkflowEvent(db, {
          eventType: 'ShipmentDispatched',
          aggregateType: 'SHIPMENT',
          aggregateId: shp.shipment_id,
          previousStatus: shp.status,
          newStatus: 'DISPATCHED',
          correlationId: `CORR-${shp.shipment_id}`,
          actorId: params.actor.userId,
          payload: { shipmentNumber: shp.shipment_number, dispatchedQty: shp.planned_qty },
        });

        await recordAuditLog(db, {
          actorId: params.actor.userId,
          actorEmail: params.actor.email,
          action: 'SHIPMENT_DISPATCHED',
          entityType: 'SHIPMENT',
          entityId: shp.shipment_id,
          after: { status: 'DISPATCHED', dispatchedQty: shp.planned_qty },
          requestId: params.requestId,
          correlationId: `CORR-${shp.shipment_id}`,
        });

        return { statusCode: 200, body: await getShipmentDetail(db, shp.shipment_id) };
      })
  );
  return res.body;
}

export async function cancelShipment(
  db: DbClient,
  params: { shipmentId: string; reason?: string; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, async () => {
    const shp = await db.get<{
      shipment_id: string;
      shipment_number: string;
      origin_warehouse_id: string;
      status: string;
    }>('SELECT * FROM shipments_demo WHERE shipment_id = ?', params.shipmentId);
    if (!shp) throw new AppError(404, 'NOT_FOUND', 'Shipment not found.');
    await assertWarehouseScope(db, params.actor, shp.origin_warehouse_id, 'origin warehouse');
    if (!['PLANNED', 'READY'].includes(shp.status)) {
      throw new AppError(409, 'INVALID_STATE', `Shipment ${shp.shipment_number} cannot be cancelled after dispatch (${shp.status}).`);
    }

    await db.run("UPDATE shipments_demo SET status = 'CANCELLED' WHERE shipment_id = ?", shp.shipment_id);
    await recordWorkflowEvent(db, {
      eventType: 'ShipmentCancelled',
      aggregateType: 'SHIPMENT',
      aggregateId: shp.shipment_id,
      previousStatus: shp.status,
      newStatus: 'CANCELLED',
      correlationId: `CORR-${shp.shipment_id}`,
      actorId: params.actor.userId,
      payload: { reason: params.reason ?? '' },
    });
    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'SHIPMENT_CANCELLED',
      entityType: 'SHIPMENT',
      entityId: shp.shipment_id,
      before: { status: shp.status },
      after: { status: 'CANCELLED' },
      reason: params.reason,
      requestId: params.requestId,
    });
    return getShipmentDetail(db, shp.shipment_id);
  });
}

export async function resolveShipmentException(
  db: DbClient,
  params: { shipmentId: string; resolutionNote: string; locationLabel?: string; actor: AuthUser; requestId: string }
) {
  if (!params.resolutionNote?.trim()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Resolution note is required.');
  }
  return withTransaction(db, async () => {
    const shp = await db.get<{
      shipment_id: string;
      shipment_number: string;
      origin_warehouse_id: string;
      status: string;
    }>('SELECT * FROM shipments_demo WHERE shipment_id = ?', params.shipmentId);
    if (!shp) throw new AppError(404, 'NOT_FOUND', 'Shipment not found.');
    await assertWarehouseScope(db, params.actor, shp.origin_warehouse_id, 'origin warehouse');
    if (shp.status !== 'EXCEPTION') {
      throw new AppError(409, 'INVALID_STATE', `Shipment ${shp.shipment_number} is not in EXCEPTION status (${shp.status}).`);
    }

    const now = nowIso();
    await db.run("UPDATE shipments_demo SET status = 'IN_TRANSIT' WHERE shipment_id = ?", shp.shipment_id);
    await db.run(
      `INSERT INTO tracking_events (tracking_event_id, shipment_id, event_type, event_timestamp, location_label, note, actor_id, created_at)
       VALUES (?, ?, 'IN_TRANSIT', ?, ?, ?, ?, ?)`,
      newId('TRK'),
      shp.shipment_id,
      now,
      params.locationLabel?.trim() || 'Exception Resolution Desk',
      `Exception resolved: ${params.resolutionNote.trim()}`,
      params.actor.userId,
      now
    );

    await recordWorkflowEvent(db, {
      eventType: 'ShipmentExceptionResolved',
      aggregateType: 'SHIPMENT',
      aggregateId: shp.shipment_id,
      previousStatus: 'EXCEPTION',
      newStatus: 'IN_TRANSIT',
      correlationId: `CORR-${shp.shipment_id}`,
      actorId: params.actor.userId,
      payload: { resolutionNote: params.resolutionNote.trim() },
    });
    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'SHIPMENT_EXCEPTION_RESOLVED',
      entityType: 'SHIPMENT',
      entityId: shp.shipment_id,
      before: { status: 'EXCEPTION' },
      after: { status: 'IN_TRANSIT', resolutionNote: params.resolutionNote.trim() },
      requestId: params.requestId,
    });
    return getShipmentDetail(db, shp.shipment_id);
  });
}

export async function addTrackingEvent(
  db: DbClient,
  params: {
    shipmentId: string;
    eventType: TrackingEventType;
    eventTimestamp: string;
    locationLabel: string;
    note?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const shp = await db.get<{
      shipment_id: string;
      shipment_number: string;
      origin_warehouse_id: string;
      status: string;
    }>('SELECT * FROM shipments_demo WHERE shipment_id = ?', params.shipmentId);
    if (!shp) throw new AppError(404, 'NOT_FOUND', 'Shipment not found.');
    await assertWarehouseScope(db, params.actor, shp.origin_warehouse_id, 'origin warehouse');
    if (['PLANNED', 'READY', 'CANCELLED'].includes(shp.status)) {
      throw new AppError(409, 'INVALID_STATE', 'Shipment must be dispatched before logging transit tracking events.');
    }

    const lastEvt = await db.get<{ event_type: TrackingEventType; event_timestamp: string }>(
      'SELECT event_type, event_timestamp FROM tracking_events WHERE shipment_id = ? ORDER BY event_timestamp DESC, created_at DESC, tracking_event_id DESC LIMIT 1',
      shp.shipment_id
    );

    if (lastEvt && params.eventTimestamp < lastEvt.event_timestamp) {
      throw new AppError(409, 'OUT_OF_ORDER_TIMESTAMP', 'Tracking event timestamp cannot be earlier than the previous event.');
    }

    try {
      assertValidTrackingTransition(lastEvt?.event_type ?? null, params.eventType);
    } catch (err) {
      throw new AppError(409, 'INVALID_TRACKING_TRANSITION', err instanceof Error ? err.message : 'Invalid tracking event order.');
    }

    const now = nowIso();
    await db.run(
      `INSERT INTO tracking_events (tracking_event_id, shipment_id, event_type, event_timestamp, location_label, note, actor_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      newId('TRK'),
      shp.shipment_id,
      params.eventType,
      params.eventTimestamp,
      params.locationLabel,
      params.note ?? '',
      params.actor.userId,
      now
    );

    const nextShipmentStatus =
      params.eventType === 'EXCEPTION'
        ? 'EXCEPTION'
        : params.eventType === 'DELIVERED'
          ? shp.status
          : 'IN_TRANSIT';

    if (nextShipmentStatus !== shp.status) {
      await db.run('UPDATE shipments_demo SET status = ? WHERE shipment_id = ?', nextShipmentStatus, shp.shipment_id);
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'SHIPMENT_TRACKING_LOGGED',
      entityType: 'SHIPMENT',
      entityId: shp.shipment_id,
      after: { eventType: params.eventType, locationLabel: params.locationLabel },
      requestId: params.requestId,
    });

    return getShipmentDetail(db, shp.shipment_id);
  });
}

export async function recordProofOfDelivery(
  db: DbClient,
  params: {
    shipmentId: string;
    receiverName: string;
    receiverRole: string;
    deliveredAt: string;
    acceptedQty: number;
    rejectedQty: number;
    discrepancyNote?: string;
    attachmentKey?: string;
    postDealerReceipt?: boolean;
    idempotencyKey?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  if (!params.receiverName?.trim()) throw new AppError(400, 'VALIDATION_ERROR', 'Receiver name is required for POD.');
  const idemPayload = {
    shipmentId: params.shipmentId,
    receiverName: params.receiverName,
    receiverRole: params.receiverRole,
    deliveredAt: params.deliveredAt,
    acceptedQty: params.acceptedQty,
    rejectedQty: params.rejectedQty,
    discrepancyNote: params.discrepancyNote ?? '',
    postDealerReceipt: params.postDealerReceipt ?? true,
  };
  const res = await withIdempotency(
    db,
    params.idempotencyKey,
    `/api/v1/logistics/shipments/${params.shipmentId}/pod`,
    params.actor.userId,
    idemPayload,
    () =>
      withTransaction(db, async () => {
        const shp = await db.get<{
          shipment_id: string;
          shipment_number: string;
          allocation_id: string;
          origin_warehouse_id: string;
          dealer_id: string;
          model_id: string;
          dispatched_qty: number;
          delivered_qty: number;
          rejected_qty: number;
          status: string;
        }>('SELECT * FROM shipments_demo WHERE shipment_id = ?', params.shipmentId);
        if (!shp) throw new AppError(404, 'NOT_FOUND', 'Shipment not found.');
        await assertWarehouseScope(db, params.actor, shp.origin_warehouse_id, 'shipment origin warehouse');
        await assertDealerScope(db, params.actor, shp.dealer_id);
        if (!['DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_DELIVERED', 'EXCEPTION'].includes(shp.status)) {
          throw new AppError(409, 'INVALID_STATE', `POD cannot be recorded in status ${shp.status}.`);
        }

        let podCalc;
        try {
          podCalc = validatePodQuantities({
            dispatchedQty: Number(shp.dispatched_qty),
            alreadyDeliveredQty: Number(shp.delivered_qty),
            alreadyRejectedQty: Number(shp.rejected_qty),
            acceptedQty: params.acceptedQty,
            rejectedQty: params.rejectedQty,
          });
        } catch (err) {
          throw new AppError(409, 'POD_QUANTITY_CONFLICT', err instanceof Error ? err.message : 'Invalid POD quantities.');
        }

        if (params.rejectedQty > 0 && !params.discrepancyNote?.trim()) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Discrepancy note is required when rejected quantity > 0.');
        }

        const now = nowIso();
        const podId = newId('POD');
        const podNum = await nextDocNumber(db, 'proof_of_delivery', 'pod_number', 'POD');

        await db.run(
          `INSERT INTO proof_of_delivery (pod_id, pod_number, shipment_id, receiver_name, receiver_role, delivered_at, accepted_qty, rejected_qty, discrepancy_note, attachment_key, recorded_by, created_at, idempotency_key)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          podId,
          podNum,
          shp.shipment_id,
          params.receiverName.trim(),
          params.receiverRole || 'Dealer Receiving Manager',
          params.deliveredAt,
          params.acceptedQty,
          params.rejectedQty,
          params.discrepancyNote?.trim() ?? '',
          params.attachmentKey ?? null,
          params.actor.userId,
          now,
          params.idempotencyKey ?? null
        );

        await db.run(
          'UPDATE shipments_demo SET delivered_qty = ?, rejected_qty = ?, delivered_at = ?, status = ? WHERE shipment_id = ?',
          podCalc.newDeliveredQty,
          podCalc.newRejectedQty,
          params.deliveredAt,
          podCalc.nextShipmentStatus,
          shp.shipment_id
        );

        const lastEvt = await db.get<{ event_type: string }>(
          'SELECT event_type FROM tracking_events WHERE shipment_id = ? ORDER BY event_timestamp DESC, created_at DESC, tracking_event_id DESC LIMIT 1',
          shp.shipment_id
        );
        if (lastEvt?.event_type !== 'DELIVERED') {
          await db.run(
            `INSERT INTO tracking_events (tracking_event_id, shipment_id, event_type, event_timestamp, location_label, note, actor_id, created_at)
             VALUES (?, ?, 'DELIVERED', ?, 'Dealer Receiving Bay', ?, ?, ?)`,
            newId('TRK'),
            shp.shipment_id,
            params.deliveredAt,
            `POD ${podNum}: accepted ${params.acceptedQty}, rejected ${params.rejectedQty}`,
            params.actor.userId,
            now
          );
        }

        const alloc = await db.get<{ dealer_order_id: string }>(
          'SELECT dealer_order_id FROM allocation_plans WHERE allocation_id = ?',
          shp.allocation_id
        );
        if (alloc && params.acceptedQty > 0) {
          await db.run(
            'UPDATE dealer_order_lines SET fulfilled_qty = fulfilled_qty + ? WHERE dealer_order_id = ? AND model_id = ?',
            params.acceptedQty,
            alloc.dealer_order_id,
            shp.model_id
          );
          const lines = await db.all<{ quantity: number; fulfilled_qty: number }>(
            'SELECT quantity, fulfilled_qty FROM dealer_order_lines WHERE dealer_order_id = ?',
            alloc.dealer_order_id
          );
          if (lines.every((l) => Number(l.fulfilled_qty) >= Number(l.quantity))) {
            await db.run("UPDATE dealer_orders_demo SET status = 'FULFILLED' WHERE dealer_order_id = ?", alloc.dealer_order_id);
          }
        }

        if (params.postDealerReceipt !== false && params.acceptedQty > 0) {
          const dealer = await db.get<{ warehouse_id: string | null }>(
            'SELECT warehouse_id FROM dealers_demo WHERE dealer_id = ?',
            shp.dealer_id
          );
          if (dealer?.warehouse_id) {
            const existingBal = await db.get<{ balance_id: string; on_hand: number; version: number }>(
              "SELECT balance_id, on_hand, version FROM inventory_balances WHERE warehouse_id = ? AND item_type = 'FINISHED_GOOD' AND item_id = ?",
              dealer.warehouse_id,
              shp.model_id
            );

            let nextBal = params.acceptedQty;
            if (existingBal) {
              nextBal = Number(existingBal.on_hand) + params.acceptedQty;
              const upd = await db.run(
                'UPDATE inventory_balances SET on_hand = ?, version = version + 1, updated_at = ? WHERE balance_id = ? AND version = ?',
                nextBal,
                now,
                existingBal.balance_id,
                existingBal.version
              );
              if (upd.changes === 0) {
                throw new AppError(409, 'CONCURRENCY_CONFLICT', 'Dealer inventory balance changed concurrently; retry POD.');
              }
            } else {
              const mod = (await db.get<{ model_code: string; model_name: string }>(
                'SELECT model_code, model_name FROM vehicle_models_demo WHERE model_id = ?',
                shp.model_id
              ))!;
              await db.run(
                `INSERT INTO inventory_balances (balance_id, warehouse_id, item_type, item_id, item_code, item_name, unit, on_hand, reserved, quarantined, blocked, in_transit, version, updated_at)
                 VALUES (?, ?, 'FINISHED_GOOD', ?, ?, ?, 'units', ?, 0, 0, 0, 0, 1, ?)`,
                newId('BAL'),
                dealer.warehouse_id,
                shp.model_id,
                mod.model_code,
                mod.model_name,
                nextBal,
                now
              );
            }

            await db.run(
              `INSERT INTO inventory_movements (movement_id, movement_number, warehouse_id, item_type, item_id, movement_type, qty_delta, balance_after, source_entity_type, source_entity_id, source_document_number, reversal_of_movement_id, reason, actor_id, occurred_at, idempotency_key)
               VALUES (?, ?, ?, 'FINISHED_GOOD', ?, 'DEALER_RECEIPT', ?, ?, 'POD', ?, ?, NULL, 'Dealer compound receipt posted upon POD confirmation', ?, ?, ?)`,
              newId('MOV'),
              await nextDocNumber(db, 'inventory_movements', 'movement_number', 'MOV'),
              dealer.warehouse_id,
              shp.model_id,
              params.acceptedQty,
              nextBal,
              podId,
              podNum,
              params.actor.userId,
              now,
              params.idempotencyKey ? `DLRMOV:${params.idempotencyKey}` : null
            );
          }
        }

        await recordWorkflowEvent(db, {
          eventType: 'PodRecorded',
          aggregateType: 'SHIPMENT',
          aggregateId: shp.shipment_id,
          previousStatus: shp.status,
          newStatus: podCalc.nextShipmentStatus,
          correlationId: `CORR-${shp.shipment_id}`,
          actorId: params.actor.userId,
          payload: { podNumber: podNum, acceptedQty: params.acceptedQty, rejectedQty: params.rejectedQty },
        });

        await recordAuditLog(db, {
          actorId: params.actor.userId,
          actorEmail: params.actor.email,
          action: 'POD_RECORDED',
          entityType: 'SHIPMENT',
          entityId: shp.shipment_id,
          after: { podNumber: podNum, status: podCalc.nextShipmentStatus, acceptedQty: params.acceptedQty, rejectedQty: params.rejectedQty },
          requestId: params.requestId,
          correlationId: `CORR-${shp.shipment_id}`,
        });

        return { statusCode: 201, body: await getShipmentDetail(db, shp.shipment_id) };
      })
  );
  return res.body;
}
