import type { DatabaseSync } from 'node:sqlite';
import type { AuthUser } from './authService.ts';
import { AppError, newId, nextDocNumber, nowIso, withIdempotency } from './helpers.ts';
import { notifyRole, recordAuditLog, recordWorkflowEvent } from './workflowService.ts';
import {
  assertValidTrackingTransition,
  calculateAvailableStock,
  calculateTransportCo2e,
  validatePodQuantities,
  type TrackingEventType,
} from '../domain/rules.ts';
import { postGoodsIssue, syncAlertsForBalance } from './inventoryService.ts';
import { withTransaction } from '../db/connection.ts';

export function listRouteScenarios(db: DatabaseSync) {
  return db
    .prepare(
      `SELECT rs.*, w.warehouse_code, w.warehouse_name
       FROM route_scenarios rs
       JOIN warehouses_demo w ON w.warehouse_id = rs.origin_warehouse_id
       ORDER BY rs.scenario_code ASC`
    )
    .all();
}

export function listAllocations(db: DatabaseSync) {
  return db
    .prepare(
      `SELECT a.*, o.order_number as dealer_order_number, d.dealer_name,
              w.warehouse_code, w.warehouse_name, m.model_code, m.model_name
       FROM allocation_plans a
       JOIN dealer_orders_demo o ON o.dealer_order_id = a.dealer_order_id
       JOIN dealers_demo d ON d.dealer_id = o.dealer_id
       JOIN warehouses_demo w ON w.warehouse_id = a.warehouse_id
       JOIN vehicle_models_demo m ON m.model_id = a.model_id
       ORDER BY a.created_at DESC`
    )
    .all();
}

export function createAllocation(
  db: DatabaseSync,
  params: {
    dealerOrderId: string;
    warehouseId: string;
    modelId: string;
    allocatedQty: number;
    actor: AuthUser;
    requestId: string;
  }
) {
  if (params.allocatedQty <= 0) throw new AppError(400, 'VALIDATION_ERROR', 'Allocated quantity must be positive.');
  return withTransaction(db, () => {
    const order = db.prepare('SELECT * FROM dealer_orders_demo WHERE dealer_order_id = ?').get(params.dealerOrderId) as
      | { dealer_order_id: string; order_number: string; status: string }
      | undefined;
    if (!order) throw new AppError(404, 'NOT_FOUND', 'Dealer order not found.');
    if (!['APPROVED', 'PLANNED'].includes(order.status)) {
      throw new AppError(409, 'INVALID_STATE', `Dealer order ${order.order_number} must be APPROVED before allocation (${order.status}).`);
    }

    const line = db
      .prepare('SELECT quantity, fulfilled_qty FROM dealer_order_lines WHERE dealer_order_id = ? AND model_id = ?')
      .get(order.dealer_order_id, params.modelId) as { quantity: number; fulfilled_qty: number } | undefined;
    const requestedQty = line ? line.quantity - line.fulfilled_qty : params.allocatedQty;

    const bal = db
      .prepare("SELECT * FROM inventory_balances WHERE warehouse_id = ? AND item_type = 'FINISHED_GOOD' AND item_id = ?")
      .get(params.warehouseId, params.modelId) as
      | { balance_id: string; on_hand: number; reserved: number; quarantined: number; blocked: number; version: number }
      | undefined;

    const available = bal
      ? calculateAvailableStock({ onHand: bal.on_hand, reserved: bal.reserved, quarantined: bal.quarantined, blocked: bal.blocked })
      : 0;

    if (available < params.allocatedQty) {
      throw new AppError(409, 'INSUFFICIENT_FG_STOCK', `Available finished goods (${available}) is less than requested allocation (${params.allocatedQty}).`);
    }

    const now = nowIso();
    const allocId = newId('ALLOC');
    const allocNumber = nextDocNumber(db, 'allocation_plans', 'allocation_number', 'ALC');
    const resId = newId('RES');

    const upd = db
      .prepare('UPDATE inventory_balances SET reserved = reserved + ?, version = version + 1, updated_at = ? WHERE balance_id = ? AND version = ?')
      .run(params.allocatedQty, now, bal!.balance_id, bal!.version);
    if (upd.changes === 0) throw new AppError(409, 'CONCURRENCY_CONFLICT', 'Inventory changed concurrently; retry allocation.');

    db.prepare(
      `INSERT INTO inventory_reservations (reservation_id, source_type, source_id, warehouse_id, item_type, item_id, reserved_qty, released_qty, status, created_by, created_at)
       VALUES (?, 'ALLOCATION', ?, ?, 'FINISHED_GOOD', ?, ?, 0, 'ACTIVE', ?, ?)`
    ).run(resId, allocId, params.warehouseId, params.modelId, params.allocatedQty, params.actor.userId, now);

    db.prepare(
      `INSERT INTO allocation_plans (allocation_id, allocation_number, dealer_order_id, warehouse_id, model_id, requested_qty, allocated_qty, is_partial, status, reservation_id, created_by, approved_by, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'RESERVED', ?, ?, ?, ?, 'SYNTHETIC', 1)`
    ).run(
      allocId,
      allocNumber,
      order.dealer_order_id,
      params.warehouseId,
      params.modelId,
      requestedQty,
      params.allocatedQty,
      params.allocatedQty < requestedQty ? 1 : 0,
      resId,
      params.actor.userId,
      params.actor.userId,
      now
    );

    db.prepare("UPDATE dealer_orders_demo SET status = 'PLANNED' WHERE dealer_order_id = ? AND status = 'APPROVED'").run(order.dealer_order_id);
    syncAlertsForBalance(db, params.warehouseId, 'FINISHED_GOOD', params.modelId);

    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'ALLOCATION_RESERVED',
      entityType: 'ALLOCATION_PLAN',
      entityId: allocId,
      after: { allocNumber, allocatedQty: params.allocatedQty, reservationId: resId },
      requestId: params.requestId,
    });

    return listAllocations(db).find((a) => (a as { allocation_id: string }).allocation_id === allocId);
  });
}

export function listShipments(db: DatabaseSync) {
  const rows = db
    .prepare(
      `SELECT s.*, a.allocation_number, a.dealer_order_id, w.warehouse_code, w.warehouse_name,
              d.dealer_code, d.dealer_name, d.warehouse_id as dealer_warehouse_id,
              c.carrier_code, c.carrier_name, rs.scenario_code, rs.distance_km, rs.estimated_hours, rs.emission_factor_kg_per_tkm,
              m.model_code, m.model_name
       FROM shipments_demo s
       JOIN allocation_plans a ON a.allocation_id = s.allocation_id
       JOIN warehouses_demo w ON w.warehouse_id = s.origin_warehouse_id
       JOIN dealers_demo d ON d.dealer_id = s.dealer_id
       JOIN carriers_demo c ON c.carrier_id = s.carrier_id
       JOIN route_scenarios rs ON rs.route_scenario_id = s.route_scenario_id
       JOIN vehicle_models_demo m ON m.model_id = s.model_id
       ORDER BY s.created_at DESC`
    )
    .all() as (Record<string, unknown> & {
    shipment_id: string;
    planned_qty: number;
    distance_km: number | null;
    emission_factor_kg_per_tkm: number | null;
  })[];

  return rows.map((r) => {
    const co2 = calculateTransportCo2e({
      distanceKm: r.distance_km,
      loadTons: r.planned_qty * 1.85,
      emissionFactorKgPerTkm: r.emission_factor_kg_per_tkm,
    });
    return {
      ...r,
      co2e_kg: co2.co2eKg,
      co2e_label: co2.label,
    };
  });
}

export function getShipmentDetail(db: DatabaseSync, shipmentId: string) {
  const shipment = listShipments(db).find((s) => (s as { shipment_id: string }).shipment_id === shipmentId);
  if (!shipment) throw new AppError(404, 'NOT_FOUND', 'Shipment not found.');
  const trackingEvents = db
    .prepare(
      `SELECT te.*, u.display_name as actor_name
       FROM tracking_events te
       LEFT JOIN users u ON u.user_id = te.actor_id
       WHERE te.shipment_id = ?
       ORDER BY te.event_timestamp ASC, te.rowid ASC`
    )
    .all(shipmentId);
  const pods = db
    .prepare(
      `SELECT p.*, u.display_name as recorded_by_name
       FROM proof_of_delivery p
       LEFT JOIN users u ON u.user_id = p.recorded_by
       WHERE p.shipment_id = ?
       ORDER BY p.created_at DESC`
    )
    .all(shipmentId);

  return { ...shipment, trackingEvents, pods };
}

export function createShipment(
  db: DatabaseSync,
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
  return withTransaction(db, () => {
    const alloc = db
      .prepare(
        `SELECT a.*, o.dealer_id FROM allocation_plans a JOIN dealer_orders_demo o ON o.dealer_order_id = a.dealer_order_id WHERE a.allocation_id = ?`
      )
      .get(params.allocationId) as
      | {
          allocation_id: string;
          warehouse_id: string;
          dealer_id: string;
          model_id: string;
          allocated_qty: number;
          status: string;
        }
      | undefined;
    if (!alloc) throw new AppError(404, 'NOT_FOUND', 'Allocation plan not found.');
    if (alloc.status !== 'RESERVED') {
      throw new AppError(409, 'INVALID_STATE', `Allocation must be in RESERVED status before creating shipment (${alloc.status}).`);
    }
    const route = db.prepare('SELECT transport_mode FROM route_scenarios WHERE route_scenario_id = ?').get(params.routeScenarioId) as
      | { transport_mode: string }
      | undefined;
    if (!route) throw new AppError(404, 'NOT_FOUND', 'Route scenario not found.');

    const shipmentId = newId('SHP');
    const shipmentNumber = nextDocNumber(db, 'shipments_demo', 'shipment_number', 'SHP');
    const now = nowIso();

    db.prepare(
      `INSERT INTO shipments_demo (shipment_id, shipment_number, allocation_id, origin_warehouse_id, dealer_id, carrier_id, route_scenario_id, transport_mode, model_id, planned_qty, planned_dispatch_at, promised_delivery_at, status, created_by, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'READY', ?, ?, 'SYNTHETIC', 1)`
    ).run(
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

    recordAuditLog(db, {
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

export function dispatchShipment(
  db: DatabaseSync,
  params: { shipmentId: string; idempotencyKey?: string; actor: AuthUser; requestId: string }
) {
  return withIdempotency(db, params.idempotencyKey, `/api/v1/logistics/shipments/${params.shipmentId}/dispatch`, params.actor.userId, { shipmentId: params.shipmentId }, () => {
    return withTransaction(db, () => {
      const shp = db.prepare('SELECT * FROM shipments_demo WHERE shipment_id = ?').get(params.shipmentId) as
        | {
            shipment_id: string;
            shipment_number: string;
            allocation_id: string;
            origin_warehouse_id: string;
            model_id: string;
            planned_qty: number;
            status: string;
          }
        | undefined;
      if (!shp) throw new AppError(404, 'NOT_FOUND', 'Shipment not found.');
      if (!['PLANNED', 'READY'].includes(shp.status)) {
        throw new AppError(409, 'INVALID_STATE', `Shipment ${shp.shipment_number} already dispatched or closed (${shp.status}).`);
      }

      const alloc = db.prepare('SELECT reservation_id FROM allocation_plans WHERE allocation_id = ?').get(shp.allocation_id) as
        | { reservation_id: string | null }
        | undefined;

      postGoodsIssue(db, {
        purpose: 'DISPATCH',
        sourceId: shp.shipment_id,
        sourceDocumentNumber: shp.shipment_number,
        warehouseId: shp.origin_warehouse_id,
        itemType: 'FINISHED_GOOD',
        itemId: shp.model_id,
        issuedQty: shp.planned_qty,
        consumeReservationId: alloc?.reservation_id ?? null,
        notes: `Dispatched shipment ${shp.shipment_number}`,
        idempotencyKey: params.idempotencyKey ? `GI:${params.idempotencyKey}` : undefined,
        actor: params.actor,
        requestId: params.requestId,
      });

      const now = nowIso();
      db.prepare("UPDATE shipments_demo SET status = 'DISPATCHED', dispatched_qty = ?, dispatched_at = ? WHERE shipment_id = ?").run(
        shp.planned_qty,
        now,
        shp.shipment_id
      );
      db.prepare("UPDATE allocation_plans SET status = 'SHIPPED' WHERE allocation_id = ?").run(shp.allocation_id);

      // Initial tracking event
      db.prepare(
        `INSERT INTO tracking_events (tracking_event_id, shipment_id, event_type, event_timestamp, location_label, note, actor_id, created_at, idempotency_key)
         VALUES (?, ?, 'PICKED_UP', ?, 'Origin Marshaling Yard', 'Carrier picked up allocated vehicles and departed dispatch gate', ?, ?, ?)`
      ).run(newId('TRK'), shp.shipment_id, now, params.actor.userId, now, params.idempotencyKey ? `TRK:${params.idempotencyKey}` : null);

      recordWorkflowEvent(db, {
        eventType: 'ShipmentDispatched',
        aggregateType: 'SHIPMENT',
        aggregateId: shp.shipment_id,
        previousStatus: shp.status,
        newStatus: 'DISPATCHED',
        correlationId: `CORR-${shp.shipment_id}`,
        actorId: params.actor.userId,
        payload: { shipmentNumber: shp.shipment_number, dispatchedQty: shp.planned_qty },
      });

      recordAuditLog(db, {
        actorId: params.actor.userId,
        actorEmail: params.actor.email,
        action: 'SHIPMENT_DISPATCHED',
        entityType: 'SHIPMENT',
        entityId: shp.shipment_id,
        after: { status: 'DISPATCHED', dispatchedQty: shp.planned_qty },
        requestId: params.requestId,
        correlationId: `CORR-${shp.shipment_id}`,
      });

      return { statusCode: 200, body: getShipmentDetail(db, shp.shipment_id) };
    });
  }).body;
}

export function addTrackingEvent(
  db: DatabaseSync,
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
  return withTransaction(db, () => {
    const shp = db.prepare('SELECT * FROM shipments_demo WHERE shipment_id = ?').get(params.shipmentId) as
      | { shipment_id: string; shipment_number: string; status: string }
      | undefined;
    if (!shp) throw new AppError(404, 'NOT_FOUND', 'Shipment not found.');
    if (['PLANNED', 'READY', 'CANCELLED'].includes(shp.status)) {
      throw new AppError(409, 'INVALID_STATE', 'Shipment must be dispatched before logging transit tracking events.');
    }

    const lastEvt = db
      .prepare('SELECT event_type, event_timestamp FROM tracking_events WHERE shipment_id = ? ORDER BY event_timestamp DESC, rowid DESC LIMIT 1')
      .get(shp.shipment_id) as { event_type: TrackingEventType; event_timestamp: string } | undefined;

    if (lastEvt && params.eventTimestamp < lastEvt.event_timestamp) {
      throw new AppError(409, 'OUT_OF_ORDER_TIMESTAMP', 'Tracking event timestamp cannot be earlier than the previous event.');
    }

    try {
      assertValidTrackingTransition(lastEvt?.event_type ?? null, params.eventType);
    } catch (err) {
      throw new AppError(409, 'INVALID_TRACKING_TRANSITION', err instanceof Error ? err.message : 'Invalid tracking event order.');
    }

    const now = nowIso();
    db.prepare(
      `INSERT INTO tracking_events (tracking_event_id, shipment_id, event_type, event_timestamp, location_label, note, actor_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(newId('TRK'), shp.shipment_id, params.eventType, params.eventTimestamp, params.locationLabel, params.note ?? '', params.actor.userId, now);

    const nextShipmentStatus =
      params.eventType === 'EXCEPTION'
        ? 'EXCEPTION'
        : params.eventType === 'DELIVERED'
          ? shp.status
          : 'IN_TRANSIT';

    if (nextShipmentStatus !== shp.status) {
      db.prepare('UPDATE shipments_demo SET status = ? WHERE shipment_id = ?').run(nextShipmentStatus, shp.shipment_id);
    }

    recordAuditLog(db, {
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

export function recordProofOfDelivery(
  db: DatabaseSync,
  params: {
    shipmentId: string;
    receiverName: string;
    receiverRole: string;
    deliveredAt: string;
    acceptedQty: number;
    rejectedQty: number;
    discrepancyNote?: string;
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
  return withIdempotency(db, params.idempotencyKey, `/api/v1/logistics/shipments/${params.shipmentId}/pod`, params.actor.userId, idemPayload, () => {
    return withTransaction(db, () => {
      const shp = db.prepare('SELECT * FROM shipments_demo WHERE shipment_id = ?').get(params.shipmentId) as
        | {
            shipment_id: string;
            shipment_number: string;
            allocation_id: string;
            dealer_id: string;
            model_id: string;
            dispatched_qty: number;
            delivered_qty: number;
            rejected_qty: number;
            status: string;
          }
        | undefined;
      if (!shp) throw new AppError(404, 'NOT_FOUND', 'Shipment not found.');
      if (!['DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_DELIVERED', 'EXCEPTION'].includes(shp.status)) {
        throw new AppError(409, 'INVALID_STATE', `POD cannot be recorded in status ${shp.status}.`);
      }

      let podCalc;
      try {
        podCalc = validatePodQuantities({
          dispatchedQty: shp.dispatched_qty,
          alreadyDeliveredQty: shp.delivered_qty,
          alreadyRejectedQty: shp.rejected_qty,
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
      const podNum = nextDocNumber(db, 'proof_of_delivery', 'pod_number', 'POD');

      db.prepare(
        `INSERT INTO proof_of_delivery (pod_id, pod_number, shipment_id, receiver_name, receiver_role, delivered_at, accepted_qty, rejected_qty, discrepancy_note, recorded_by, created_at, idempotency_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        podId,
        podNum,
        shp.shipment_id,
        params.receiverName.trim(),
        params.receiverRole || 'Dealer Receiving Manager',
        params.deliveredAt,
        params.acceptedQty,
        params.rejectedQty,
        params.discrepancyNote?.trim() ?? '',
        params.actor.userId,
        now,
        params.idempotencyKey ?? null
      );

      db.prepare('UPDATE shipments_demo SET delivered_qty = ?, rejected_qty = ?, delivered_at = ?, status = ? WHERE shipment_id = ?').run(
        podCalc.newDeliveredQty,
        podCalc.newRejectedQty,
        params.deliveredAt,
        podCalc.nextShipmentStatus,
        shp.shipment_id
      );

      // Append DELIVERED tracking event if not already terminal
      const lastEvt = db
        .prepare('SELECT event_type FROM tracking_events WHERE shipment_id = ? ORDER BY event_timestamp DESC, rowid DESC LIMIT 1')
        .get(shp.shipment_id) as { event_type: string } | undefined;
      if (lastEvt?.event_type !== 'DELIVERED') {
        db.prepare(
          `INSERT INTO tracking_events (tracking_event_id, shipment_id, event_type, event_timestamp, location_label, note, actor_id, created_at)
           VALUES (?, ?, 'DELIVERED', ?, 'Dealer Receiving Bay', ?, ?, ?)`
        ).run(newId('TRK'), shp.shipment_id, params.deliveredAt, `POD ${podNum}: accepted ${params.acceptedQty}, rejected ${params.rejectedQty}`, params.actor.userId, now);
      }

      // Reconcile dealer order fulfillment
      const alloc = db.prepare('SELECT dealer_order_id FROM allocation_plans WHERE allocation_id = ?').get(shp.allocation_id) as
        | { dealer_order_id: string }
        | undefined;
      if (alloc && params.acceptedQty > 0) {
        db.prepare('UPDATE dealer_order_lines SET fulfilled_qty = fulfilled_qty + ? WHERE dealer_order_id = ? AND model_id = ?').run(
          params.acceptedQty,
          alloc.dealer_order_id,
          shp.model_id
        );
        const lines = db.prepare('SELECT quantity, fulfilled_qty FROM dealer_order_lines WHERE dealer_order_id = ?').all(alloc.dealer_order_id) as {
          quantity: number;
          fulfilled_qty: number;
        }[];
        if (lines.every((l) => l.fulfilled_qty >= l.quantity)) {
          db.prepare("UPDATE dealer_orders_demo SET status = 'FULFILLED' WHERE dealer_order_id = ?").run(alloc.dealer_order_id);
        }
      }

      // Optional single dealer warehouse receipt (Conflict Resolution #5)
      if (params.postDealerReceipt !== false && params.acceptedQty > 0) {
        const dealer = db.prepare('SELECT warehouse_id FROM dealers_demo WHERE dealer_id = ?').get(shp.dealer_id) as
          | { warehouse_id: string | null }
          | undefined;
        if (dealer?.warehouse_id) {
          const existingBal = db
            .prepare("SELECT balance_id, on_hand, version FROM inventory_balances WHERE warehouse_id = ? AND item_type = 'FINISHED_GOOD' AND item_id = ?")
            .get(dealer.warehouse_id, shp.model_id) as { balance_id: string; on_hand: number; version: number } | undefined;

          let nextBal = params.acceptedQty;
          if (existingBal) {
            nextBal = existingBal.on_hand + params.acceptedQty;
            db.prepare('UPDATE inventory_balances SET on_hand = ?, version = version + 1, updated_at = ? WHERE balance_id = ?').run(
              nextBal,
              now,
              existingBal.balance_id
            );
          } else {
            const mod = db.prepare('SELECT model_code, model_name FROM vehicle_models_demo WHERE model_id = ?').get(shp.model_id) as {
              model_code: string;
              model_name: string;
            };
            db.prepare(
              `INSERT INTO inventory_balances (balance_id, warehouse_id, item_type, item_id, item_code, item_name, unit, on_hand, reserved, quarantined, blocked, in_transit, version, updated_at)
               VALUES (?, ?, 'FINISHED_GOOD', ?, ?, ?, 'units', ?, 0, 0, 0, 0, 1, ?)`
            ).run(newId('BAL'), dealer.warehouse_id, shp.model_id, mod.model_code, mod.model_name, nextBal, now);
          }

          db.prepare(
            `INSERT INTO inventory_movements (movement_id, movement_number, warehouse_id, item_type, item_id, movement_type, qty_delta, balance_after, source_entity_type, source_entity_id, source_document_number, reversal_of_movement_id, reason, actor_id, occurred_at, idempotency_key)
             VALUES (?, ?, ?, 'FINISHED_GOOD', ?, 'DEALER_RECEIPT', ?, ?, 'POD', ?, ?, NULL, 'Dealer compound receipt posted upon POD confirmation', ?, ?, ?)`
          ).run(
            newId('MOV'),
            nextDocNumber(db, 'inventory_movements', 'movement_number', 'MOV'),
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

      recordWorkflowEvent(db, {
        eventType: 'PodRecorded',
        aggregateType: 'SHIPMENT',
        aggregateId: shp.shipment_id,
        previousStatus: shp.status,
        newStatus: podCalc.nextShipmentStatus,
        correlationId: `CORR-${shp.shipment_id}`,
        actorId: params.actor.userId,
        payload: { podNumber: podNum, acceptedQty: params.acceptedQty, rejectedQty: params.rejectedQty },
      });

      recordAuditLog(db, {
        actorId: params.actor.userId,
        actorEmail: params.actor.email,
        action: 'POD_RECORDED',
        entityType: 'SHIPMENT',
        entityId: shp.shipment_id,
        after: { podNumber: podNum, status: podCalc.nextShipmentStatus, acceptedQty: params.acceptedQty, rejectedQty: params.rejectedQty },
        requestId: params.requestId,
        correlationId: `CORR-${shp.shipment_id}`,
      });

      return { statusCode: 201, body: getShipmentDetail(db, shp.shipment_id) };
    });
  }).body;
}
