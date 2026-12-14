import type { DbClient } from '../db/adapter.ts';
import type { AuthUser } from './authService.ts';
import { AppError, newId, nextDocNumber, nowIso, withIdempotency } from './helpers.ts';
import { createApprovalRequest, recordAuditLog, recordWorkflowEvent } from './workflowService.ts';
import { calculateAvailableStock, calculateDaysOfSupply, calculateReorderPoint } from '../domain/rules.ts';
import { withTransaction } from '../db/connection.ts';
import { assertDealerScope, assertWarehouseScope, isGlobalScope } from './scopePolicy.ts';

export async function listWarehouses(db: DbClient, actor?: AuthUser) {
  const where = actor && !isGlobalScope(actor) ? 'WHERE upper(r.region_code) = upper(?)' : '';
  const args = actor && !isGlobalScope(actor) ? [actor.regionScope!] : [];
  return db.all(
    `SELECT w.*, r.region_code, r.region_name
     FROM warehouses_demo w
     JOIN regions r ON r.region_id = w.region_id
     ${where}
     ORDER BY w.warehouse_code ASC`,
    ...args
  );
}

export async function listInventoryBalances(db: DbClient, filters?: { warehouseId?: string; itemType?: string; actor?: AuthUser }) {
  const where: string[] = [];
  const args: string[] = [];
  if (filters?.warehouseId) {
    where.push('b.warehouse_id = ?');
    args.push(filters.warehouseId);
  }
  if (filters?.itemType) {
    where.push('b.item_type = ?');
    args.push(filters.itemType);
  }
  if (filters?.actor && !isGlobalScope(filters.actor)) {
    where.push('upper(r.region_code) = upper(?)');
    args.push(filters.actor.regionScope!);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await db.all<
    Record<string, unknown> & {
      on_hand: number;
      reserved: number;
      quarantined: number;
      blocked: number;
      avg_daily_demand: number | null;
      safety_stock: number | null;
      reorder_point: number | null;
    }
  >(
    `SELECT b.*, w.warehouse_code, w.warehouse_name, w.warehouse_type, r.region_code,
            sp.policy_id, sp.safety_stock, sp.reorder_point, sp.avg_daily_demand, sp.lead_time_days
     FROM inventory_balances b
     JOIN warehouses_demo w ON w.warehouse_id = b.warehouse_id
     JOIN regions r ON r.region_id = w.region_id
     LEFT JOIN stock_policies sp ON sp.warehouse_id = b.warehouse_id AND sp.item_type = b.item_type AND sp.item_id = b.item_id AND sp.is_active = 1
     ${whereSql}
     ORDER BY w.warehouse_code ASC, b.item_code ASC`,
    ...args
  );

  return rows.map((r) => {
    const onHand = Number(r.on_hand);
    const reserved = Number(r.reserved);
    const quarantined = Number(r.quarantined);
    const blocked = Number(r.blocked);
    const available = calculateAvailableStock({
      onHand,
      reserved,
      quarantined,
      blocked,
    });
    const avgDailyDemand = r.avg_daily_demand !== null ? Number(r.avg_daily_demand) : null;
    const safetyStock = r.safety_stock !== null ? Number(r.safety_stock) : null;
    const reorderPoint = r.reorder_point !== null ? Number(r.reorder_point) : null;
    const dosResult = calculateDaysOfSupply(available, avgDailyDemand);
    let healthStatus = 'HEALTHY';
    if (safetyStock !== null && available < safetyStock) healthStatus = 'CRITICAL';
    else if (reorderPoint !== null && available < reorderPoint) healthStatus = 'BELOW_ROP';

    return {
      ...r,
      on_hand: onHand,
      reserved,
      quarantined,
      blocked,
      available,
      days_of_supply: dosResult.dos,
      dos_note: dosResult.note,
      health_status: healthStatus,
    };
  });
}

export async function syncAlertsForBalance(db: DbClient, warehouseId: string, itemType: string, itemId: string): Promise<void> {
  const bal = await db.get<{
    item_code: string;
    on_hand: number;
    reserved: number;
    quarantined: number;
    blocked: number;
  }>('SELECT * FROM inventory_balances WHERE warehouse_id = ? AND item_type = ? AND item_id = ?', warehouseId, itemType, itemId);
  const pol = await db.get<{ policy_id: string; safety_stock: number; reorder_point: number }>(
    'SELECT * FROM stock_policies WHERE warehouse_id = ? AND item_type = ? AND item_id = ? AND is_active = 1',
    warehouseId,
    itemType,
    itemId
  );

  if (!bal || !pol) return;
  const available = calculateAvailableStock({
    onHand: Number(bal.on_hand),
    reserved: Number(bal.reserved),
    quarantined: Number(bal.quarantined),
    blocked: Number(bal.blocked),
  });

  if (available >= Number(pol.reorder_point)) {
    await db.run(
      "UPDATE stock_alerts SET status = 'RESOLVED' WHERE warehouse_id = ? AND item_type = ? AND item_id = ? AND status IN ('OPEN','ACKNOWLEDGED')",
      warehouseId,
      itemType,
      itemId
    );
    return;
  }

  const severity = available < Number(pol.safety_stock) ? 'CRITICAL' : 'WARNING';
  const threshold = severity === 'CRITICAL' ? Number(pol.safety_stock) : Number(pol.reorder_point);
  const existing = await db.get<{ alert_id: string }>(
    "SELECT alert_id FROM stock_alerts WHERE warehouse_id = ? AND item_type = ? AND item_id = ? AND status IN ('OPEN','ACKNOWLEDGED')",
    warehouseId,
    itemType,
    itemId
  );

  if (existing) {
    await db.run(
      'UPDATE stock_alerts SET severity = ?, available_qty = ?, threshold_qty = ? WHERE alert_id = ?',
      severity,
      available,
      threshold,
      existing.alert_id
    );
  } else {
    await db.run(
      `INSERT INTO stock_alerts (alert_id, warehouse_id, item_type, item_id, item_code, policy_id, severity, available_qty, threshold_qty, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)`,
      newId('ALT'),
      warehouseId,
      itemType,
      itemId,
      bal.item_code,
      pol.policy_id,
      severity,
      available,
      threshold,
      nowIso()
    );
  }
}

export async function listMovements(db: DbClient, filters?: { warehouseId?: string; itemId?: string }) {
  const where: string[] = [];
  const args: string[] = [];
  if (filters?.warehouseId) {
    where.push('m.warehouse_id = ?');
    args.push(filters.warehouseId);
  }
  if (filters?.itemId) {
    where.push('m.item_id = ?');
    args.push(filters.itemId);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  return db.all(
    `SELECT m.*, w.warehouse_code, w.warehouse_name, u.display_name as actor_name,
            EXISTS(SELECT 1 FROM inventory_movements r WHERE r.reversal_of_movement_id = m.movement_id) as is_reversed
     FROM inventory_movements m
     JOIN warehouses_demo w ON w.warehouse_id = m.warehouse_id
     LEFT JOIN users u ON u.user_id = m.actor_id
     ${whereSql}
     ORDER BY m.occurred_at DESC, m.movement_id DESC`,
    ...args
  );
}

export async function reconcileStockLedger(db: DbClient) {
  const balances = await db.all<{
    warehouse_id: string;
    item_type: string;
    item_id: string;
    item_code: string;
    on_hand: number;
    in_transit: number;
  }>('SELECT warehouse_id, item_type, item_id, item_code, on_hand, in_transit FROM inventory_balances');

  const discrepancies: { warehouseId: string; itemType: string; itemId: string; itemCode: string; balanceOnHand: number; ledgerSum: number }[] = [];
  const inTransitDiscrepancies: { warehouseId: string; itemType: string; itemId: string; itemCode: string; balanceInTransit: number; expectedInTransit: number }[] = [];

  for (const b of balances) {
    const sumRow = await db.get<{ total: number }>(
      'SELECT COALESCE(SUM(qty_delta), 0) as total FROM inventory_movements WHERE warehouse_id = ? AND item_type = ? AND item_id = ?',
      b.warehouse_id,
      b.item_type,
      b.item_id
    );
    const onHand = Number(b.on_hand);
    const ledgerTotal = Number(sumRow?.total ?? 0);
    if (Math.abs(onHand - ledgerTotal) > 0.001) {
      discrepancies.push({
        warehouseId: b.warehouse_id,
        itemType: b.item_type,
        itemId: b.item_id,
        itemCode: b.item_code,
        balanceOnHand: onHand,
        ledgerSum: ledgerTotal,
      });
    }

    const transitRow = await db.get<{ total: number }>(
      "SELECT COALESCE(SUM(dispatched_qty), 0) as total FROM stock_transfers WHERE destination_warehouse_id = ? AND item_type = ? AND item_id = ? AND status = 'IN_TRANSIT'",
      b.warehouse_id,
      b.item_type,
      b.item_id
    );
    const inTransit = Number(b.in_transit);
    const expectedTransit = Number(transitRow?.total ?? 0);
    if (Math.abs(inTransit - expectedTransit) > 0.001) {
      inTransitDiscrepancies.push({
        warehouseId: b.warehouse_id,
        itemType: b.item_type,
        itemId: b.item_id,
        itemCode: b.item_code,
        balanceInTransit: inTransit,
        expectedInTransit: expectedTransit,
      });
    }
  }
  return {
    checkedCount: balances.length,
    isReconciled: discrepancies.length === 0 && inTransitDiscrepancies.length === 0,
    discrepancies,
    inTransitDiscrepancies,
  };
}

async function upsertBalanceDelta(
  db: DbClient,
  params: {
    warehouseId: string;
    itemType: 'PART' | 'FINISHED_GOOD';
    itemId: string;
    qtyDelta: number;
    reservedDelta?: number;
    inTransitDelta?: number;
  }
): Promise<{ balanceAfter: number }> {
  const now = nowIso();
  const bal = await db.get<{
    balance_id: string;
    on_hand: number;
    reserved: number;
    quarantined: number;
    blocked: number;
    in_transit: number;
    version: number;
  }>(
    'SELECT * FROM inventory_balances WHERE warehouse_id = ? AND item_type = ? AND item_id = ?',
    params.warehouseId,
    params.itemType,
    params.itemId
  );

  if (!bal) {
    if (params.qtyDelta < 0) {
      throw new AppError(409, 'INSUFFICIENT_STOCK', 'Cannot deduct stock from a non-existent inventory balance.');
    }
    let itemCode = params.itemId;
    let itemName = params.itemId;
    if (params.itemType === 'PART') {
      const p = await db.get<{ part_code: string; part_name: string }>(
        'SELECT part_code, part_name FROM parts_demo WHERE part_id = ?',
        params.itemId
      );
      if (p) {
        itemCode = p.part_code;
        itemName = p.part_name;
      }
    } else {
      const m = await db.get<{ model_code: string; model_name: string }>(
        'SELECT model_code, model_name FROM vehicle_models_demo WHERE model_id = ?',
        params.itemId
      );
      if (m) {
        itemCode = m.model_code;
        itemName = m.model_name;
      }
    }
    const balId = newId('BAL');
    await db.run(
      `INSERT INTO inventory_balances (balance_id, warehouse_id, item_type, item_id, item_code, item_name, unit, on_hand, reserved, quarantined, blocked, in_transit, version, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'units', ?, 0, 0, 0, ?, 1, ?)`,
      balId,
      params.warehouseId,
      params.itemType,
      params.itemId,
      itemCode,
      itemName,
      params.qtyDelta,
      Math.max(0, params.inTransitDelta ?? 0),
      now
    );
    return { balanceAfter: params.qtyDelta };
  }

  const nextOnHand = Number((Number(bal.on_hand) + params.qtyDelta).toFixed(4));
  const nextReserved = Number((Number(bal.reserved) + (params.reservedDelta ?? 0)).toFixed(4));
  const nextInTransit = Number((Number(bal.in_transit) + (params.inTransitDelta ?? 0)).toFixed(4));
  if (nextOnHand < 0 || nextReserved < 0 || nextInTransit < 0) {
    throw new AppError(409, 'INSUFFICIENT_STOCK', 'Stock operation would cause negative on-hand, reserved, or in-transit balance.');
  }

  const upd = await db.run(
    'UPDATE inventory_balances SET on_hand = ?, reserved = ?, in_transit = ?, version = version + 1, updated_at = ? WHERE balance_id = ? AND version = ?',
    nextOnHand,
    nextReserved,
    nextInTransit,
    now,
    bal.balance_id,
    bal.version
  );
  if (upd.changes === 0) {
    throw new AppError(409, 'CONCURRENCY_CONFLICT', 'Inventory balance changed concurrently. Please retry.');
  }
  return { balanceAfter: nextOnHand };
}

export async function listGoodsReceipts(db: DbClient) {
  const receipts = await db.all(
    `SELECT gr.*, w.warehouse_code, w.warehouse_name, u.display_name as posted_by_name
     FROM goods_receipts gr
     JOIN warehouses_demo w ON w.warehouse_id = gr.warehouse_id
     LEFT JOIN users u ON u.user_id = gr.posted_by
     ORDER BY gr.posted_at DESC`
  );
  const pendingPoReceives = await db.all(
    `SELECT po.po_id, po.po_number, po.warehouse_id, po.status, s.supplier_name,
            pol.po_line_id, pol.part_id, p.part_code, p.part_name, pol.ordered_qty, pol.confirmed_qty, pol.received_qty
     FROM purchase_orders po
     JOIN suppliers_demo s ON s.supplier_id = po.supplier_id
     JOIN purchase_order_lines pol ON pol.po_id = po.po_id
     JOIN parts_demo p ON p.part_id = pol.part_id
     WHERE po.status IN ('SENT','ACKNOWLEDGED','PARTIALLY_CONFIRMED','PARTIALLY_RECEIVED')
       AND pol.received_qty < pol.ordered_qty`
  );
  const pendingFgReceipts = await db.all(
    `SELECT fg.*, po.order_number as production_order_number, m.model_code, m.model_name, w.warehouse_code
     FROM fg_receipt_references fg
     JOIN production_orders po ON po.production_order_id = fg.production_order_id
     JOIN vehicle_models_demo m ON m.model_id = fg.model_id
     JOIN warehouses_demo w ON w.warehouse_id = fg.target_warehouse_id
     WHERE fg.status IN ('PENDING_GRN','PARTIAL_GRN')`
  );

  return { receipts, pendingPoReceives, pendingFgReceipts };
}

/**
 * Single authoritative physical Goods Receipt posting (Conflict Resolution #2 & #3).
 */
export async function postGoodsReceipt(
  db: DbClient,
  params: {
    sourceType: 'SUPPLIER_PO' | 'PRODUCTION_COMPLETION';
    sourceId: string;
    poLineId?: string;
    warehouseId?: string;
    receivedQty: number;
    notes?: string;
    idempotencyKey?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  if (!Number.isFinite(params.receivedQty) || params.receivedQty <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Received quantity must be greater than zero.');
  }

  const idemPayload = {
    sourceType: params.sourceType,
    sourceId: params.sourceId,
    poLineId: params.poLineId ?? null,
    warehouseId: params.warehouseId ?? null,
    receivedQty: params.receivedQty,
    notes: params.notes ?? '',
  };

  const result = await withIdempotency(
    db,
    params.idempotencyKey,
    '/api/v1/inventory/goods-receipts',
    params.actor.userId,
    idemPayload,
    () =>
      withTransaction(db, async () => {
        const now = nowIso();
        const grnId = newId('GRN');
        const grnNumber = await nextDocNumber(db, 'goods_receipts', 'grn_number', 'GRN');
        const movId = newId('MOV');
        const movNumber = await nextDocNumber(db, 'inventory_movements', 'movement_number', 'MOV');

        let warehouseId = params.warehouseId || '';
        let itemType: 'PART' | 'FINISHED_GOOD';
        let itemId: string;
        let movementType: 'GRN_SUPPLIER' | 'GRN_PRODUCTION';
        let sourceDocNum: string;

        if (params.sourceType === 'SUPPLIER_PO') {
          const po = await db.get<{ po_id: string; po_number: string; warehouse_id: string; status: string }>(
            'SELECT * FROM purchase_orders WHERE po_id = ?',
            params.sourceId
          );
          if (!po) throw new AppError(404, 'NOT_FOUND', 'Purchase order not found.');
          if (!['SENT', 'ACKNOWLEDGED', 'PARTIALLY_CONFIRMED', 'PARTIALLY_RECEIVED'].includes(po.status)) {
            throw new AppError(409, 'INVALID_STATE', `PO ${po.po_number} is not open for goods receipt (${po.status}).`);
          }

          const line = params.poLineId
            ? await db.get<{ po_line_id: string; part_id: string; ordered_qty: number; received_qty: number }>(
                'SELECT * FROM purchase_order_lines WHERE po_line_id = ? AND po_id = ?',
                params.poLineId,
                po.po_id
              )
            : await db.get<{ po_line_id: string; part_id: string; ordered_qty: number; received_qty: number }>(
                'SELECT * FROM purchase_order_lines WHERE po_id = ? LIMIT 1',
                po.po_id
              );
          if (!line) throw new AppError(404, 'NOT_FOUND', 'Purchase order line not found.');

          const remaining = Number(line.ordered_qty) - Number(line.received_qty);
          if (params.receivedQty > remaining) {
            throw new AppError(409, 'OVER_RECEIPT', `Cannot receive ${params.receivedQty}; remaining open PO line quantity is ${remaining}.`);
          }

          warehouseId = params.warehouseId || po.warehouse_id;
          await assertWarehouseScope(db, params.actor, warehouseId, 'GRN warehouse');
          itemType = 'PART';
          itemId = line.part_id;
          movementType = 'GRN_SUPPLIER';
          sourceDocNum = po.po_number;

          await db.run('UPDATE purchase_order_lines SET received_qty = received_qty + ? WHERE po_line_id = ?', params.receivedQty, line.po_line_id);
          const allLines = await db.all<{ ordered_qty: number; received_qty: number }>(
            'SELECT ordered_qty, received_qty FROM purchase_order_lines WHERE po_id = ?',
            po.po_id
          );
          const allReceived = allLines.every((l) => Number(l.received_qty) >= Number(l.ordered_qty));
          await db.run('UPDATE purchase_orders SET status = ? WHERE po_id = ?', allReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED', po.po_id);
        } else {
          const fgRef = await db.get<{
            fg_receipt_ref_id: string;
            reference_number: string;
            model_id: string;
            target_warehouse_id: string;
            completed_qty: number;
            received_qty: number;
            status: string;
          }>('SELECT * FROM fg_receipt_references WHERE fg_receipt_ref_id = ?', params.sourceId);
          if (!fgRef) throw new AppError(404, 'NOT_FOUND', 'Finished-goods receipt reference not found.');
          const remaining = Number(fgRef.completed_qty) - Number(fgRef.received_qty);
          if (remaining <= 0 || params.receivedQty > remaining) {
            throw new AppError(409, 'OVER_RECEIPT', `Cannot post FG GRN of ${params.receivedQty}; remaining pending qty is ${remaining}.`);
          }
          warehouseId = params.warehouseId || fgRef.target_warehouse_id;
          await assertWarehouseScope(db, params.actor, warehouseId, 'FG GRN warehouse');
          itemType = 'FINISHED_GOOD';
          itemId = fgRef.model_id;
          movementType = 'GRN_PRODUCTION';
          sourceDocNum = fgRef.reference_number;

          const nextReceived = Number(fgRef.received_qty) + params.receivedQty;
          const nextStatus = nextReceived >= Number(fgRef.completed_qty) ? 'POSTED' : 'PARTIAL_GRN';
          await db.run('UPDATE fg_receipt_references SET received_qty = ?, status = ? WHERE fg_receipt_ref_id = ?', nextReceived, nextStatus, fgRef.fg_receipt_ref_id);
        }

        const { balanceAfter } = await upsertBalanceDelta(db, {
          warehouseId,
          itemType,
          itemId,
          qtyDelta: params.receivedQty,
        });

        await db.run(
          `INSERT INTO inventory_movements (movement_id, movement_number, warehouse_id, item_type, item_id, movement_type, qty_delta, balance_after, source_entity_type, source_entity_id, source_document_number, reversal_of_movement_id, reason, actor_id, occurred_at, idempotency_key)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`,
          movId,
          movNumber,
          warehouseId,
          itemType,
          itemId,
          movementType,
          params.receivedQty,
          balanceAfter,
          params.sourceType,
          params.sourceId,
          sourceDocNum,
          params.notes ?? `${movementType} posting`,
          params.actor.userId,
          now,
          params.idempotencyKey ? `MOV:${params.idempotencyKey}` : null
        );

        await db.run(
          `INSERT INTO goods_receipts (grn_id, grn_number, source_type, source_id, warehouse_id, item_type, item_id, received_qty, notes, posted_by, posted_at, movement_id, idempotency_key)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          grnId,
          grnNumber,
          params.sourceType,
          params.sourceId,
          warehouseId,
          itemType,
          itemId,
          params.receivedQty,
          params.notes ?? '',
          params.actor.userId,
          now,
          movId,
          params.idempotencyKey ?? null
        );

        await syncAlertsForBalance(db, warehouseId, itemType, itemId);

        await recordWorkflowEvent(db, {
          eventType: 'GoodsReceiptPosted',
          aggregateType: 'GOODS_RECEIPT',
          aggregateId: grnId,
          previousStatus: null,
          newStatus: 'POSTED',
          correlationId: `CORR-${params.sourceId}`,
          actorId: params.actor.userId,
          payload: { grnNumber, sourceType: params.sourceType, receivedQty: params.receivedQty, balanceAfter },
        });

        await recordAuditLog(db, {
          actorId: params.actor.userId,
          actorEmail: params.actor.email,
          action: 'GOODS_RECEIPT_POSTED',
          entityType: 'GOODS_RECEIPT',
          entityId: grnId,
          after: { grnNumber, sourceType: params.sourceType, sourceId: params.sourceId, receivedQty: params.receivedQty, balanceAfter },
          requestId: params.requestId,
          correlationId: `CORR-${params.sourceId}`,
        });

        return {
          statusCode: 201,
          body: await db.get('SELECT * FROM goods_receipts WHERE grn_id = ?', grnId),
        };
      })
  );
  return result.body;
}

export async function listGoodsIssues(db: DbClient) {
  return db.all(
    `SELECT gi.*, w.warehouse_code, w.warehouse_name, u.display_name as posted_by_name
     FROM goods_issues gi
     JOIN warehouses_demo w ON w.warehouse_id = gi.warehouse_id
     LEFT JOIN users u ON u.user_id = gi.posted_by
     ORDER BY gi.posted_at DESC`
  );
}

export async function postGoodsIssue(
  db: DbClient,
  params: {
    purpose: 'PRODUCTION_CONSUMPTION' | 'DISPATCH';
    sourceId: string;
    sourceDocumentNumber: string;
    warehouseId: string;
    itemType: 'PART' | 'FINISHED_GOOD';
    itemId: string;
    issuedQty: number;
    consumeReservationId?: string | null;
    notes?: string;
    idempotencyKey?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  if (!Number.isFinite(params.issuedQty) || params.issuedQty <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Issued quantity must be positive.');
  }
  await assertWarehouseScope(db, params.actor, params.warehouseId, 'goods issue warehouse');
  const bal = await db.get<{ on_hand: number; reserved: number; quarantined: number; blocked: number }>(
    'SELECT * FROM inventory_balances WHERE warehouse_id = ? AND item_type = ? AND item_id = ?',
    params.warehouseId,
    params.itemType,
    params.itemId
  );
  if (!bal) {
    throw new AppError(409, 'INSUFFICIENT_STOCK', 'No stock balance exists in selected warehouse.');
  }
  const available = calculateAvailableStock({
    onHand: Number(bal.on_hand),
    reserved: Number(bal.reserved),
    quarantined: Number(bal.quarantined),
    blocked: Number(bal.blocked),
  });

  if (params.consumeReservationId) {
    if (Number(bal.on_hand) < params.issuedQty || Number(bal.reserved) < params.issuedQty) {
      throw new AppError(409, 'INSUFFICIENT_RESERVED_STOCK', 'Insufficient on-hand or reserved stock for dispatch.');
    }
  } else if (available < params.issuedQty) {
    throw new AppError(409, 'INSUFFICIENT_STOCK', `Requested issue (${params.issuedQty}) exceeds available stock (${available}).`);
  }

  const now = nowIso();
  const issueId = newId('GI');
  const issueNumber = await nextDocNumber(db, 'goods_issues', 'issue_number', 'GI');
  const movId = newId('MOV');
  const movNumber = await nextDocNumber(db, 'inventory_movements', 'movement_number', 'MOV');

  const { balanceAfter } = await upsertBalanceDelta(db, {
    warehouseId: params.warehouseId,
    itemType: params.itemType,
    itemId: params.itemId,
    qtyDelta: -params.issuedQty,
    reservedDelta: params.consumeReservationId ? -params.issuedQty : 0,
  });

  if (params.consumeReservationId) {
    await db.run(
      "UPDATE inventory_reservations SET released_qty = reserved_qty, status = 'CONSUMED' WHERE reservation_id = ?",
      params.consumeReservationId
    );
  }

  const movType = params.purpose === 'DISPATCH' ? 'GI_DISPATCH' : 'GI_PRODUCTION';
  await db.run(
    `INSERT INTO inventory_movements (movement_id, movement_number, warehouse_id, item_type, item_id, movement_type, qty_delta, balance_after, source_entity_type, source_entity_id, source_document_number, reversal_of_movement_id, reason, actor_id, occurred_at, idempotency_key)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`,
    movId,
    movNumber,
    params.warehouseId,
    params.itemType,
    params.itemId,
    movType,
    -params.issuedQty,
    balanceAfter,
    params.purpose,
    params.sourceId,
    params.sourceDocumentNumber,
    params.notes ?? `${movType} issue`,
    params.actor.userId,
    now,
    params.idempotencyKey ? `MOV:${params.idempotencyKey}` : null
  );

  await db.run(
    `INSERT INTO goods_issues (issue_id, issue_number, purpose, source_id, warehouse_id, item_type, item_id, issued_qty, notes, posted_by, posted_at, movement_id, idempotency_key)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    issueId,
    issueNumber,
    params.purpose,
    params.sourceId,
    params.warehouseId,
    params.itemType,
    params.itemId,
    params.issuedQty,
    params.notes ?? '',
    params.actor.userId,
    now,
    movId,
    params.idempotencyKey ?? null
  );

  await syncAlertsForBalance(db, params.warehouseId, params.itemType, params.itemId);

  await recordAuditLog(db, {
    actorId: params.actor.userId,
    actorEmail: params.actor.email,
    action: 'GOODS_ISSUE_POSTED',
    entityType: 'GOODS_ISSUE',
    entityId: issueId,
    after: { issueNumber, purpose: params.purpose, issuedQty: params.issuedQty, balanceAfter },
    requestId: params.requestId,
  });

  return db.get('SELECT * FROM goods_issues WHERE issue_id = ?', issueId);
}

export async function postStandaloneGoodsIssue(
  db: DbClient,
  params: {
    purpose: 'PRODUCTION_CONSUMPTION' | 'DISPATCH' | 'SCRAP' | 'SAMPLE' | 'MAINTENANCE' | 'OTHER' | string;
    sourceId?: string;
    warehouseId: string;
    itemType: 'PART' | 'FINISHED_GOOD';
    itemId: string;
    issuedQty: number;
    notes?: string;
    idempotencyKey?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  const allowedOperational = new Set(['PRODUCTION_CONSUMPTION', 'DISPATCH', 'SCRAP', 'SAMPLE', 'MAINTENANCE', 'OTHER']);
  const rawPurpose = String(params.purpose || 'PRODUCTION_CONSUMPTION').toUpperCase();
  if (!allowedOperational.has(rawPurpose)) {
    throw new AppError(400, 'VALIDATION_ERROR', `Unsupported goods issue purpose: ${params.purpose}`);
  }
  const dbPurpose: 'PRODUCTION_CONSUMPTION' | 'DISPATCH' =
    rawPurpose === 'DISPATCH' ? 'DISPATCH' : 'PRODUCTION_CONSUMPTION';
  const resolvedSourceId = params.sourceId?.trim() || `MANUAL-${rawPurpose}`;
  const resolvedNotes =
    rawPurpose !== dbPurpose
      ? `[${rawPurpose}] ${params.notes?.trim() || 'Standalone operational goods issue'}`
      : params.notes;

  const payload = {
    purpose: rawPurpose,
    sourceId: resolvedSourceId,
    warehouseId: params.warehouseId,
    itemType: params.itemType,
    itemId: params.itemId,
    issuedQty: params.issuedQty,
  };
  const result = await withIdempotency(
    db,
    params.idempotencyKey,
    '/api/v1/inventory/goods-issues',
    params.actor.userId,
    payload,
    () =>
      withTransaction(db, async () => ({
        statusCode: 201,
        body: await postGoodsIssue(db, {
          ...params,
          purpose: dbPurpose,
          sourceId: resolvedSourceId,
          notes: resolvedNotes,
          sourceDocumentNumber: resolvedSourceId,
        }),
      }))
  );
  return result.body;
}

export async function reverseInventoryMovement(
  db: DbClient,
  params: { movementId: string; reason: string; actor: AuthUser; requestId: string }
) {
  if (!params.reason?.trim()) throw new AppError(400, 'VALIDATION_ERROR', 'Reversal reason is required.');
  return withTransaction(db, async () => {
    const mov = await db.get<{
      movement_id: string;
      movement_number: string;
      warehouse_id: string;
      item_type: 'PART' | 'FINISHED_GOOD';
      item_id: string;
      movement_type: string;
      qty_delta: number;
    }>('SELECT * FROM inventory_movements WHERE movement_id = ?', params.movementId);
    if (!mov) throw new AppError(404, 'NOT_FOUND', 'Inventory movement not found.');
    await assertWarehouseScope(db, params.actor, mov.warehouse_id, 'movement warehouse');

    if (mov.movement_type === 'REVERSAL' || mov.movement_type === 'OPENING') {
      throw new AppError(409, 'CANNOT_REVERSE', `Movement type ${mov.movement_type} cannot be reversed directly.`);
    }
    const alreadyReversed = await db.get(
      'SELECT movement_id FROM inventory_movements WHERE reversal_of_movement_id = ?',
      mov.movement_id
    );
    if (alreadyReversed) {
      throw new AppError(409, 'ALREADY_REVERSED', `Movement ${mov.movement_number} has already been reversed.`);
    }

    const revDelta = Number((-Number(mov.qty_delta)).toFixed(4));
    const { balanceAfter } = await upsertBalanceDelta(db, {
      warehouseId: mov.warehouse_id,
      itemType: mov.item_type,
      itemId: mov.item_id,
      qtyDelta: revDelta,
    });

    const revId = newId('MOV');
    const revNum = await nextDocNumber(db, 'inventory_movements', 'movement_number', 'MOV');
    const now = nowIso();

    await db.run(
      `INSERT INTO inventory_movements (movement_id, movement_number, warehouse_id, item_type, item_id, movement_type, qty_delta, balance_after, source_entity_type, source_entity_id, source_document_number, reversal_of_movement_id, reason, actor_id, occurred_at, idempotency_key)
       VALUES (?, ?, ?, ?, ?, 'REVERSAL', ?, ?, 'MOVEMENT_REVERSAL', ?, ?, ?, ?, ?, ?, NULL)`,
      revId,
      revNum,
      mov.warehouse_id,
      mov.item_type,
      mov.item_id,
      revDelta,
      balanceAfter,
      mov.movement_id,
      mov.movement_number,
      mov.movement_id,
      params.reason.trim(),
      params.actor.userId,
      now
    );

    await syncAlertsForBalance(db, mov.warehouse_id, mov.item_type, mov.item_id);

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'INVENTORY_MOVEMENT_REVERSED',
      entityType: 'INVENTORY_MOVEMENT',
      entityId: mov.movement_id,
      after: { reversalMovementId: revId, reversalNumber: revNum, qtyDelta: revDelta, balanceAfter },
      reason: params.reason.trim(),
      requestId: params.requestId,
    });

    return db.get('SELECT * FROM inventory_movements WHERE movement_id = ?', revId);
  });
}

export async function listTransfers(db: DbClient, actor?: AuthUser) {
  const where =
    actor && !isGlobalScope(actor)
      ? 'WHERE upper(orig_r.region_code) = upper(?) OR upper(dest_r.region_code) = upper(?)'
      : '';
  const args = actor && !isGlobalScope(actor) ? [actor.regionScope!, actor.regionScope!] : [];
  return db.all(
    `SELECT t.*, ow.warehouse_code as origin_code, ow.warehouse_name as origin_name,
            dw.warehouse_code as destination_code, dw.warehouse_name as destination_name,
            orig_r.region_code as origin_region_code, dest_r.region_code as destination_region_code
     FROM stock_transfers t
     JOIN warehouses_demo ow ON ow.warehouse_id = t.origin_warehouse_id
     JOIN regions orig_r ON orig_r.region_id = ow.region_id
     JOIN warehouses_demo dw ON dw.warehouse_id = t.destination_warehouse_id
     JOIN regions dest_r ON dest_r.region_id = dw.region_id
     ${where}
     ORDER BY t.created_at DESC`,
    ...args
  );
}

export async function createStockTransfer(
  db: DbClient,
  params: {
    originWarehouseId: string;
    destinationWarehouseId: string;
    itemType: 'PART' | 'FINISHED_GOOD';
    itemId: string;
    requestedQty: number;
    reason: string;
    submitImmediately?: boolean;
    actor: AuthUser;
    requestId: string;
  }
) {
  if (params.originWarehouseId === params.destinationWarehouseId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Origin and destination warehouses must differ.');
  }
  if (params.requestedQty <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Transfer quantity must be positive.');
  }
  await assertWarehouseScope(db, params.actor, params.originWarehouseId, 'origin warehouse');
  await assertWarehouseScope(db, params.actor, params.destinationWarehouseId, 'destination warehouse');

  return withTransaction(db, async () => {
    const id = newId('TRF');
    const num = await nextDocNumber(db, 'stock_transfers', 'transfer_number', 'TRF');
    const now = nowIso();
    const submit = params.submitImmediately !== false;
    const status = submit ? 'REQUESTED' : 'DRAFT';

    await db.run(
      `INSERT INTO stock_transfers (transfer_id, transfer_number, origin_warehouse_id, destination_warehouse_id, item_type, item_id, requested_qty, status, reason, requested_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      num,
      params.originWarehouseId,
      params.destinationWarehouseId,
      params.itemType,
      params.itemId,
      params.requestedQty,
      status,
      params.reason ?? '',
      params.actor.userId,
      now
    );

    if (submit) {
      await createApprovalRequest(db, {
        entityType: 'STOCK_TRANSFER',
        entityId: id,
        entityNumber: num,
        requiredRoleCode: 'WAREHOUSE_STAFF',
        submittedBy: params.actor.userId,
        comment: params.reason || `Stock transfer ${num}`,
      });
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'STOCK_TRANSFER_CREATED',
      entityType: 'STOCK_TRANSFER',
      entityId: id,
      after: { transferNumber: num, requestedQty: params.requestedQty, status },
      requestId: params.requestId,
    });
    const list = await listTransfers(db);
    return list.find((t) => (t as { transfer_id: string }).transfer_id === id);
  });
}

export async function transitionStockTransfer(
  db: DbClient,
  params: {
    transferId: string;
    action: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'CANCEL';
    comment?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const trf = await db.get<{
      transfer_id: string;
      transfer_number: string;
      origin_warehouse_id: string;
      destination_warehouse_id: string;
      status: string;
      requested_by: string;
    }>('SELECT * FROM stock_transfers WHERE transfer_id = ?', params.transferId);
    if (!trf) throw new AppError(404, 'NOT_FOUND', 'Transfer not found.');
    await assertWarehouseScope(db, params.actor, trf.origin_warehouse_id, 'origin warehouse');

    const now = nowIso();
    let nextStatus = trf.status;

    if (params.action === 'SUBMIT') {
      if (trf.status !== 'DRAFT') {
        throw new AppError(409, 'INVALID_STATE', `Transfer ${trf.transfer_number} cannot be submitted in status ${trf.status}.`);
      }
      nextStatus = 'REQUESTED';
      await db.run("UPDATE stock_transfers SET status = 'REQUESTED' WHERE transfer_id = ?", trf.transfer_id);
      await createApprovalRequest(db, {
        entityType: 'STOCK_TRANSFER',
        entityId: trf.transfer_id,
        entityNumber: trf.transfer_number,
        requiredRoleCode: 'WAREHOUSE_STAFF',
        submittedBy: params.actor.userId,
        comment: params.comment,
      });
    } else if (params.action === 'APPROVE' || params.action === 'REJECT') {
      if (!params.actor.permissions.includes('inventory.approve') && !params.actor.permissions.includes('approvals.decide')) {
        throw new AppError(403, 'FORBIDDEN', 'Role lacks inventory.approve permission.');
      }
      if (trf.status !== 'REQUESTED') {
        throw new AppError(409, 'INVALID_STATE', `Transfer ${trf.transfer_number} must be REQUESTED before ${params.action}.`);
      }
      const wfSetting = await db.get<{ prevent_self_approval: number }>(
        "SELECT prevent_self_approval FROM workflow_settings WHERE entity_type = 'STOCK_TRANSFER'"
      );
      const preventSelf = wfSetting ? Number(wfSetting.prevent_self_approval) === 1 : true;
      if (params.action === 'APPROVE' && preventSelf && trf.requested_by === params.actor.userId) {
        throw new AppError(403, 'SELF_APPROVAL_FORBIDDEN', 'Self-approval is prohibited for stock transfers.');
      }
      if (params.action === 'REJECT' && !params.comment?.trim()) {
        throw new AppError(400, 'COMMENT_REQUIRED', 'A rejection reason is required.');
      }
      nextStatus = params.action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
      await db.run(
        'UPDATE stock_transfers SET status = ?, approved_by = ?, approved_at = ? WHERE transfer_id = ?',
        nextStatus,
        params.actor.userId,
        now,
        trf.transfer_id
      );
      await db.run(
        "UPDATE approvals SET status = ?, decided_by = ?, decided_at = ?, comment = COALESCE(?, comment) WHERE entity_type = 'STOCK_TRANSFER' AND entity_id = ? AND status = 'PENDING'",
        nextStatus,
        params.actor.userId,
        now,
        params.comment ?? null,
        trf.transfer_id
      );
    } else if (params.action === 'CANCEL') {
      if (!['DRAFT', 'REQUESTED', 'APPROVED'].includes(trf.status)) {
        throw new AppError(409, 'INVALID_STATE', `Transfer ${trf.transfer_number} cannot be cancelled in status ${trf.status}.`);
      }
      nextStatus = 'CANCELLED';
      await db.run("UPDATE stock_transfers SET status = 'CANCELLED' WHERE transfer_id = ?", trf.transfer_id);
      await db.run(
        "UPDATE approvals SET status = 'REJECTED', decided_by = ?, decided_at = ?, comment = ? WHERE entity_type = 'STOCK_TRANSFER' AND entity_id = ? AND status = 'PENDING'",
        params.actor.userId,
        now,
        params.comment || 'Cancelled by requester',
        trf.transfer_id
      );
    } else {
      throw new AppError(400, 'INVALID_ACTION', `Unsupported transfer transition action: ${params.action}`);
    }

    await recordWorkflowEvent(db, {
      eventType: `StockTransfer${params.action}`,
      aggregateType: 'STOCK_TRANSFER',
      aggregateId: trf.transfer_id,
      previousStatus: trf.status,
      newStatus: nextStatus,
      correlationId: `CORR-${trf.transfer_id}`,
      actorId: params.actor.userId,
      payload: { comment: params.comment ?? '' },
    });

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: `STOCK_TRANSFER_${params.action}`,
      entityType: 'STOCK_TRANSFER',
      entityId: trf.transfer_id,
      before: { status: trf.status },
      after: { status: nextStatus },
      reason: params.comment,
      requestId: params.requestId,
    });

    const list = await listTransfers(db);
    return list.find((t) => (t as { transfer_id: string }).transfer_id === trf.transfer_id);
  });
}

export async function dispatchStockTransfer(db: DbClient, transferId: string, actor: AuthUser, requestId: string) {
  return withTransaction(db, async () => {
    const trf = await db.get<{
      transfer_id: string;
      transfer_number: string;
      origin_warehouse_id: string;
      destination_warehouse_id: string;
      item_type: 'PART' | 'FINISHED_GOOD';
      item_id: string;
      requested_qty: number;
      status: string;
    }>('SELECT * FROM stock_transfers WHERE transfer_id = ?', transferId);
    if (!trf) throw new AppError(404, 'NOT_FOUND', 'Transfer not found.');
    await assertWarehouseScope(db, actor, trf.origin_warehouse_id, 'origin warehouse');

    if (trf.status !== 'APPROVED') {
      throw new AppError(
        409,
        'TRANSFER_NOT_APPROVED',
        `Transfer ${trf.transfer_number} must be APPROVED before dispatch (current status: ${trf.status}).`
      );
    }

    const bal = await db.get<{ on_hand: number; reserved: number; quarantined: number; blocked: number }>(
      'SELECT on_hand, reserved, quarantined, blocked FROM inventory_balances WHERE warehouse_id = ? AND item_type = ? AND item_id = ?',
      trf.origin_warehouse_id,
      trf.item_type,
      trf.item_id
    );
    const available = bal
      ? calculateAvailableStock({
          onHand: Number(bal.on_hand),
          reserved: Number(bal.reserved),
          quarantined: Number(bal.quarantined),
          blocked: Number(bal.blocked),
        })
      : 0;
    if (available < Number(trf.requested_qty)) {
      throw new AppError(409, 'INSUFFICIENT_STOCK', `Origin available stock (${available}) is below transfer quantity (${trf.requested_qty}).`);
    }

    const now = nowIso();
    const { balanceAfter } = await upsertBalanceDelta(db, {
      warehouseId: trf.origin_warehouse_id,
      itemType: trf.item_type,
      itemId: trf.item_id,
      qtyDelta: -Number(trf.requested_qty),
    });
    await upsertBalanceDelta(db, {
      warehouseId: trf.destination_warehouse_id,
      itemType: trf.item_type,
      itemId: trf.item_id,
      qtyDelta: 0,
      inTransitDelta: Number(trf.requested_qty),
    });

    await db.run(
      `INSERT INTO inventory_movements (movement_id, movement_number, warehouse_id, item_type, item_id, movement_type, qty_delta, balance_after, source_entity_type, source_entity_id, source_document_number, reversal_of_movement_id, reason, actor_id, occurred_at, idempotency_key)
       VALUES (?, ?, ?, ?, ?, 'TRANSFER_DISPATCH', ?, ?, 'STOCK_TRANSFER', ?, ?, NULL, 'Dispatched to destination (in transit)', ?, ?, NULL)`,
      newId('MOV'),
      await nextDocNumber(db, 'inventory_movements', 'movement_number', 'MOV'),
      trf.origin_warehouse_id,
      trf.item_type,
      trf.item_id,
      -Number(trf.requested_qty),
      balanceAfter,
      trf.transfer_id,
      trf.transfer_number,
      actor.userId,
      now
    );

    await db.run(
      "UPDATE stock_transfers SET status = 'IN_TRANSIT', dispatched_qty = ?, dispatched_at = ? WHERE transfer_id = ?",
      trf.requested_qty,
      now,
      trf.transfer_id
    );

    await syncAlertsForBalance(db, trf.origin_warehouse_id, trf.item_type, trf.item_id);
    await recordAuditLog(db, {
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'STOCK_TRANSFER_DISPATCHED',
      entityType: 'STOCK_TRANSFER',
      entityId: trf.transfer_id,
      after: { status: 'IN_TRANSIT', dispatchedQty: trf.requested_qty },
      requestId,
    });
    const list = await listTransfers(db);
    return list.find((t) => (t as { transfer_id: string }).transfer_id === trf.transfer_id);
  });
}

export async function receiveStockTransfer(
  db: DbClient,
  params: { transferId: string; receivedQty?: number; discrepancyNote?: string; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, async () => {
    const trf = await db.get<{
      transfer_id: string;
      transfer_number: string;
      destination_warehouse_id: string;
      item_type: 'PART' | 'FINISHED_GOOD';
      item_id: string;
      dispatched_qty: number;
      status: string;
    }>('SELECT * FROM stock_transfers WHERE transfer_id = ?', params.transferId);
    if (!trf) throw new AppError(404, 'NOT_FOUND', 'Transfer not found.');
    await assertWarehouseScope(db, params.actor, trf.destination_warehouse_id, 'destination warehouse');

    if (trf.status !== 'IN_TRANSIT') {
      throw new AppError(409, 'INVALID_STATE', 'Only IN_TRANSIT transfers can be received.');
    }
    const dispatchedQty = Number(trf.dispatched_qty);
    const qty = params.receivedQty ?? dispatchedQty;
    if (!Number.isFinite(qty) || qty <= 0 || qty > dispatchedQty) {
      throw new AppError(400, 'VALIDATION_ERROR', `Received quantity (${qty}) must be between 1 and ${dispatchedQty}.`);
    }
    const shrinkageQty = Number((dispatchedQty - qty).toFixed(4));
    const resolvedDiscrepancyNote =
      shrinkageQty > 0
        ? params.discrepancyNote?.trim() ||
          `Transit shrinkage recorded (${shrinkageQty} unit(s): dispatched ${dispatchedQty}, received ${qty})`
        : params.discrepancyNote?.trim() || null;

    const now = nowIso();
    const { balanceAfter } = await upsertBalanceDelta(db, {
      warehouseId: trf.destination_warehouse_id,
      itemType: trf.item_type,
      itemId: trf.item_id,
      qtyDelta: qty,
      inTransitDelta: -dispatchedQty,
    });

    if (shrinkageQty > 0) {
      const onHandBefore = Number((balanceAfter - qty).toFixed(4));
      const fullReceiptBalance = Number((onHandBefore + dispatchedQty).toFixed(4));
      await db.run(
        `INSERT INTO inventory_movements (movement_id, movement_number, warehouse_id, item_type, item_id, movement_type, qty_delta, balance_after, source_entity_type, source_entity_id, source_document_number, reversal_of_movement_id, reason, actor_id, occurred_at, idempotency_key)
         VALUES (?, ?, ?, ?, ?, 'TRANSFER_RECEIPT', ?, ?, 'STOCK_TRANSFER', ?, ?, NULL, ?, ?, ?, NULL)`,
        newId('MOV'),
        await nextDocNumber(db, 'inventory_movements', 'movement_number', 'MOV'),
        trf.destination_warehouse_id,
        trf.item_type,
        trf.item_id,
        dispatchedQty,
        fullReceiptBalance,
        trf.transfer_id,
        trf.transfer_number,
        `Transfer received from transit (${dispatchedQty} dispatched, ${qty} accepted)`,
        params.actor.userId,
        now
      );
      await db.run(
        `INSERT INTO inventory_movements (movement_id, movement_number, warehouse_id, item_type, item_id, movement_type, qty_delta, balance_after, source_entity_type, source_entity_id, source_document_number, reversal_of_movement_id, reason, actor_id, occurred_at, idempotency_key)
         VALUES (?, ?, ?, ?, ?, 'TRANSFER_SHRINKAGE', ?, ?, 'STOCK_TRANSFER', ?, ?, NULL, ?, ?, ?, NULL)`,
        newId('MOV'),
        await nextDocNumber(db, 'inventory_movements', 'movement_number', 'MOV'),
        trf.destination_warehouse_id,
        trf.item_type,
        trf.item_id,
        -shrinkageQty,
        balanceAfter,
        trf.transfer_id,
        trf.transfer_number,
        resolvedDiscrepancyNote!,
        params.actor.userId,
        now
      );
    } else {
      await db.run(
        `INSERT INTO inventory_movements (movement_id, movement_number, warehouse_id, item_type, item_id, movement_type, qty_delta, balance_after, source_entity_type, source_entity_id, source_document_number, reversal_of_movement_id, reason, actor_id, occurred_at, idempotency_key)
         VALUES (?, ?, ?, ?, ?, 'TRANSFER_RECEIPT', ?, ?, 'STOCK_TRANSFER', ?, ?, NULL, ?, ?, ?, NULL)`,
        newId('MOV'),
        await nextDocNumber(db, 'inventory_movements', 'movement_number', 'MOV'),
        trf.destination_warehouse_id,
        trf.item_type,
        trf.item_id,
        qty,
        balanceAfter,
        trf.transfer_id,
        trf.transfer_number,
        resolvedDiscrepancyNote || 'Transfer received at destination',
        params.actor.userId,
        now
      );
    }

    await db.run(
      "UPDATE stock_transfers SET status = 'RECEIVED', received_qty = ?, discrepancy_note = ?, received_at = ? WHERE transfer_id = ?",
      qty,
      resolvedDiscrepancyNote,
      now,
      trf.transfer_id
    );

    await syncAlertsForBalance(db, trf.destination_warehouse_id, trf.item_type, trf.item_id);
    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'STOCK_TRANSFER_RECEIVED',
      entityType: 'STOCK_TRANSFER',
      entityId: trf.transfer_id,
      after: { status: 'RECEIVED', receivedQty: qty, shrinkageQty, balanceAfter },
      reason: resolvedDiscrepancyNote ?? undefined,
      requestId: params.requestId,
    });
    const list = await listTransfers(db);
    const updated = list.find((t) => (t as { transfer_id: string }).transfer_id === trf.transfer_id);
    return updated ? { ...updated, shrinkage_qty: shrinkageQty } : updated;
  });
}

export async function listPoliciesAndAlerts(db: DbClient, actor?: AuthUser) {
  const scopeFilter = actor && !isGlobalScope(actor) ? 'AND upper(r.region_code) = upper(?)' : '';
  const whereScope = actor && !isGlobalScope(actor) ? 'WHERE upper(r.region_code) = upper(?)' : '';
  const args = actor && !isGlobalScope(actor) ? [actor.regionScope!] : [];

  const policies = await db.all(
    `SELECT sp.*, w.warehouse_code, w.warehouse_name, r.region_code, b.item_code, b.item_name
     FROM stock_policies sp
     JOIN warehouses_demo w ON w.warehouse_id = sp.warehouse_id
     JOIN regions r ON r.region_id = w.region_id
     LEFT JOIN inventory_balances b ON b.warehouse_id = sp.warehouse_id AND b.item_type = sp.item_type AND b.item_id = sp.item_id
     WHERE sp.is_active = 1 ${scopeFilter}
     ORDER BY w.warehouse_code ASC`,
    ...args
  );

  const alerts = await db.all(
    `SELECT a.*, w.warehouse_code, w.warehouse_name, r.region_code
     FROM stock_alerts a
     JOIN warehouses_demo w ON w.warehouse_id = a.warehouse_id
     JOIN regions r ON r.region_id = w.region_id
     ${whereScope}
     ORDER BY CASE a.status WHEN 'OPEN' THEN 0 WHEN 'ACKNOWLEDGED' THEN 1 ELSE 2 END, a.created_at DESC`,
    ...args
  );

  const adjustments = await db.all(
    `SELECT adj.*, w.warehouse_code, w.warehouse_name, r.region_code
     FROM stock_adjustments adj
     JOIN warehouses_demo w ON w.warehouse_id = adj.warehouse_id
     JOIN regions r ON r.region_id = w.region_id
     ${whereScope}
     ORDER BY adj.created_at DESC`,
    ...args
  );

  return { policies, alerts, adjustments };
}

export async function upsertStockPolicy(
  db: DbClient,
  params: {
    warehouseId: string;
    itemType: 'PART' | 'FINISHED_GOOD';
    itemId: string;
    safetyStock: number;
    leadTimeDays: number;
    avgDailyDemand: number;
    reorderPoint?: number;
    demandSourceNote?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  await assertWarehouseScope(db, params.actor, params.warehouseId, 'policy warehouse');
  if (params.safetyStock < 0 || params.leadTimeDays < 0 || params.avgDailyDemand < 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Safety stock, lead time, and daily demand must be non-negative.');
  }
  return withTransaction(db, async () => {
    const existing = await db.get<{ policy_id: string; version: number }>(
      'SELECT policy_id, version FROM stock_policies WHERE warehouse_id = ? AND item_type = ? AND item_id = ? AND is_active = 1',
      params.warehouseId,
      params.itemType,
      params.itemId
    );

    const rop =
      params.reorderPoint !== undefined && params.reorderPoint >= 0
        ? params.reorderPoint
        : calculateReorderPoint(params.avgDailyDemand, params.leadTimeDays, params.safetyStock);

    const now = nowIso();
    const policyId = newId('POL');
    const nextVersion = existing ? Number(existing.version) + 1 : 1;

    if (existing) {
      await db.run('UPDATE stock_policies SET is_active = 0 WHERE policy_id = ?', existing.policy_id);
    }

    await db.run(
      `INSERT INTO stock_policies (policy_id, item_type, item_id, warehouse_id, safety_stock, reorder_point, lead_time_days, avg_daily_demand, demand_source_note, version, is_active, data_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'SYNTHETIC', ?)`,
      policyId,
      params.itemType,
      params.itemId,
      params.warehouseId,
      params.safetyStock,
      rop,
      params.leadTimeDays,
      params.avgDailyDemand,
      params.demandSourceNote?.trim() || 'Operational warehouse inventory policy',
      nextVersion,
      now
    );

    await syncAlertsForBalance(db, params.warehouseId, params.itemType, params.itemId);

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'STOCK_POLICY_UPSERTED',
      entityType: 'STOCK_POLICY',
      entityId: policyId,
      after: { warehouseId: params.warehouseId, itemType: params.itemType, itemId: params.itemId, safetyStock: params.safetyStock, reorderPoint: rop, version: nextVersion },
      requestId: params.requestId,
    });

    return db.get('SELECT * FROM stock_policies WHERE policy_id = ?', policyId);
  });
}

export async function recalculateAllStockAlerts(db: DbClient, actor: AuthUser, requestId: string) {
  return withTransaction(db, async () => {
    const policies = await db.all<{ warehouse_id: string; item_type: string; item_id: string }>(
      `SELECT sp.warehouse_id, sp.item_type, sp.item_id
       FROM stock_policies sp
       JOIN warehouses_demo w ON w.warehouse_id = sp.warehouse_id
       JOIN regions r ON r.region_id = w.region_id
       WHERE sp.is_active = 1`
    );

    let evaluated = 0;
    for (const p of policies) {
      if (!isGlobalScope(actor)) {
        const wh = await db.get<{ region_code: string }>(
          'SELECT r.region_code FROM warehouses_demo w JOIN regions r ON r.region_id = w.region_id WHERE w.warehouse_id = ?',
          p.warehouse_id
        );
        if (wh && wh.region_code.toUpperCase() !== actor.regionScope!.toUpperCase()) continue;
      }
      await syncAlertsForBalance(db, p.warehouse_id, p.item_type, p.item_id);
      evaluated++;
    }

    await recordAuditLog(db, {
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'STOCK_ALERTS_RECALCULATED',
      entityType: 'STOCK_ALERT',
      entityId: 'BATCH',
      after: { evaluated },
      requestId,
    });

    const summary = await listPoliciesAndAlerts(db, actor);
    return { evaluated, ...summary };
  });
}

export async function requestStockAdjustment(
  db: DbClient,
  params: { warehouseId: string; itemType: 'PART' | 'FINISHED_GOOD'; itemId: string; qtyDelta: number; reason: string; actor: AuthUser; requestId: string }
) {
  if (!params.reason?.trim() || params.qtyDelta === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Non-zero quantity delta and reason are required for stock adjustment.');
  }
  await assertWarehouseScope(db, params.actor, params.warehouseId, 'adjustment warehouse');

  return withTransaction(db, async () => {
    const bal = await db.get<{ on_hand: number }>(
      'SELECT on_hand FROM inventory_balances WHERE warehouse_id = ? AND item_type = ? AND item_id = ?',
      params.warehouseId,
      params.itemType,
      params.itemId
    );
    if (!bal) throw new AppError(404, 'NOT_FOUND', 'Target inventory balance not found.');
    const beforeQty = Number(bal.on_hand);
    const afterQty = beforeQty + params.qtyDelta;
    if (afterQty < 0) throw new AppError(409, 'NEGATIVE_STOCK', 'Adjustment would produce negative inventory.');

    const adjId = newId('ADJ');
    const adjNum = await nextDocNumber(db, 'stock_adjustments', 'adjustment_number', 'ADJ');
    const now = nowIso();

    await db.run(
      `INSERT INTO stock_adjustments (adjustment_id, adjustment_number, warehouse_id, item_type, item_id, before_qty, qty_delta, after_qty, reason, status, requested_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_APPROVAL', ?, ?)`,
      adjId,
      adjNum,
      params.warehouseId,
      params.itemType,
      params.itemId,
      beforeQty,
      params.qtyDelta,
      afterQty,
      params.reason.trim(),
      params.actor.userId,
      now
    );

    await createApprovalRequest(db, {
      entityType: 'STOCK_ADJUSTMENT',
      entityId: adjId,
      entityNumber: adjNum,
      requiredRoleCode: 'WAREHOUSE_STAFF',
      submittedBy: params.actor.userId,
      comment: params.reason.trim(),
    });

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'STOCK_ADJUSTMENT_REQUESTED',
      entityType: 'STOCK_ADJUSTMENT',
      entityId: adjId,
      after: { adjNum, qtyDelta: params.qtyDelta, reason: params.reason },
      requestId: params.requestId,
    });
    return db.get('SELECT * FROM stock_adjustments WHERE adjustment_id = ?', adjId);
  });
}

export async function acknowledgeAlert(db: DbClient, alertId: string, actor: AuthUser, requestId: string) {
  return withTransaction(db, async () => {
    const alt = await db.get<{ alert_id: string; warehouse_id: string }>('SELECT * FROM stock_alerts WHERE alert_id = ?', alertId);
    if (!alt) throw new AppError(404, 'NOT_FOUND', 'Alert not found.');
    await assertWarehouseScope(db, actor, alt.warehouse_id, 'alert warehouse');

    await db.run(
      "UPDATE stock_alerts SET status = 'ACKNOWLEDGED', acknowledged_by = ?, acknowledged_at = ? WHERE alert_id = ?",
      actor.userId,
      nowIso(),
      alertId
    );
    await recordAuditLog(db, {
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'STOCK_ALERT_ACKNOWLEDGED',
      entityType: 'STOCK_ALERT',
      entityId: alertId,
      requestId,
    });
    return db.get('SELECT * FROM stock_alerts WHERE alert_id = ?', alertId);
  });
}

// =========================================================================
// FR-INV-09: Dealer Network Stock Swap Discovery & Execution
// =========================================================================
export async function listDealerSwapRecommendations(db: DbClient, actor?: AuthUser) {
  const scopeWhere = actor && !isGlobalScope(actor) ? 'AND upper(r.region_code) = upper(?)' : '';
  const args = actor && !isGlobalScope(actor) ? [actor.regionScope!] : [];

  const dealerBalances = await db.all<{
    dealer_id: string;
    dealer_code: string;
    dealer_name: string;
    warehouse_id: string;
    region_code: string;
    model_id: string;
    model_code: string;
    model_name: string;
    on_hand: number;
    reserved: number;
    quarantined: number;
    blocked: number;
    safety_stock: number;
  }>(
    `SELECT d.dealer_id, d.dealer_code, d.dealer_name, d.warehouse_id, r.region_code,
            b.item_id as model_id, m.model_code, m.model_name,
            b.on_hand, b.reserved, b.quarantined, b.blocked,
            COALESCE(sp.safety_stock, 3) as safety_stock
     FROM dealers_demo d
     JOIN regions r ON r.region_id = d.region_id
     JOIN inventory_balances b ON b.warehouse_id = d.warehouse_id AND b.item_type = 'FINISHED_GOOD'
     JOIN vehicle_models_demo m ON m.model_id = b.item_id
     LEFT JOIN stock_policies sp ON sp.warehouse_id = d.warehouse_id AND sp.item_type = 'FINISHED_GOOD' AND sp.item_id = b.item_id AND sp.is_active = 1
     WHERE d.status = 'ACTIVE' AND d.warehouse_id IS NOT NULL ${scopeWhere}`,
    ...args
  );

  const recommendations: {
    modelId: string;
    modelCode: string;
    modelName: string;
    sourceDealerId: string;
    sourceDealerCode: string;
    sourceDealerName: string;
    sourceWarehouseId: string;
    sourceAvailable: number;
    targetDealerId: string;
    targetDealerCode: string;
    targetDealerName: string;
    targetWarehouseId: string;
    targetDeficit: number;
    suggestedSwapQty: number;
    regionCode: string;
  }[] = [];

  const byModel = new Map<string, typeof dealerBalances>();
  for (const row of dealerBalances) {
    const list = byModel.get(row.model_id) || [];
    list.push(row);
    byModel.set(row.model_id, list);
  }

  for (const [modelId, rows] of byModel.entries()) {
    const enriched = rows.map((r) => {
      const available = calculateAvailableStock({
        onHand: Number(r.on_hand),
        reserved: Number(r.reserved),
        quarantined: Number(r.quarantined),
        blocked: Number(r.blocked),
      });
      const safetyStock = Number(r.safety_stock);
      const surplus = Math.max(0, available - safetyStock);
      const deficit = Math.max(0, safetyStock - available);
      return { ...r, available, surplus, deficit };
    });

    const donors = enriched.filter((e) => e.surplus >= 1).sort((a, b) => b.surplus - a.surplus);
    const receivers = enriched.filter((e) => e.deficit >= 1).sort((a, b) => b.deficit - a.deficit);

    for (const recv of receivers) {
      const donor = donors.find((d) => d.dealer_id !== recv.dealer_id && d.surplus >= 1);
      if (!donor) continue;
      const qty = Math.min(Math.floor(donor.surplus), Math.ceil(recv.deficit));
      if (qty <= 0) continue;
      recommendations.push({
        modelId,
        modelCode: recv.model_code,
        modelName: recv.model_name,
        sourceDealerId: donor.dealer_id,
        sourceDealerCode: donor.dealer_code,
        sourceDealerName: donor.dealer_name,
        sourceWarehouseId: donor.warehouse_id,
        sourceAvailable: donor.available,
        targetDealerId: recv.dealer_id,
        targetDealerCode: recv.dealer_code,
        targetDealerName: recv.dealer_name,
        targetWarehouseId: recv.warehouse_id,
        targetDeficit: recv.deficit,
        suggestedSwapQty: qty,
        regionCode: recv.region_code,
      });
    }
  }

  return recommendations;
}

export async function listDealerSwaps(db: DbClient, actor?: AuthUser) {
  const where =
    actor && !isGlobalScope(actor)
      ? 'WHERE upper(sr.region_code) = upper(?) OR upper(tr.region_code) = upper(?)'
      : '';
  const args = actor && !isGlobalScope(actor) ? [actor.regionScope!, actor.regionScope!] : [];
  return db.all(
    `SELECT ds.*,
            sd.dealer_code as source_dealer_code, sd.dealer_name as source_dealer_name,
            td.dealer_code as target_dealer_code, td.dealer_name as target_dealer_name,
            m.model_code, m.model_name,
            u.display_name as proposed_by_name
     FROM dealer_stock_swaps ds
     JOIN dealers_demo sd ON sd.dealer_id = ds.source_dealer_id
     JOIN regions sr ON sr.region_id = sd.region_id
     JOIN dealers_demo td ON td.dealer_id = ds.target_dealer_id
     JOIN regions tr ON tr.region_id = td.region_id
     JOIN vehicle_models_demo m ON m.model_id = ds.model_id
     LEFT JOIN users u ON u.user_id = ds.proposed_by
     ${where}
     ORDER BY ds.created_at DESC`,
    ...args
  );
}

export async function createDealerSwap(
  db: DbClient,
  params: {
    sourceDealerId: string;
    targetDealerId: string;
    modelId: string;
    requestedQty: number;
    reason: string;
    submitImmediately?: boolean;
    actor: AuthUser;
    requestId: string;
  }
) {
  if (params.sourceDealerId === params.targetDealerId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Source and target dealers must be different.');
  }
  if (params.requestedQty <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Requested swap quantity must be positive.');
  }
  await assertDealerScope(db, params.actor, params.sourceDealerId);
  await assertDealerScope(db, params.actor, params.targetDealerId);

  return withTransaction(db, async () => {
    const src = await db.get<{ dealer_id: string; warehouse_id: string | null }>(
      'SELECT dealer_id, warehouse_id FROM dealers_demo WHERE dealer_id = ?',
      params.sourceDealerId
    );
    const dst = await db.get<{ dealer_id: string; warehouse_id: string | null }>(
      'SELECT dealer_id, warehouse_id FROM dealers_demo WHERE dealer_id = ?',
      params.targetDealerId
    );
    if (!src?.warehouse_id || !dst?.warehouse_id) {
      throw new AppError(409, 'MISSING_DEALER_WAREHOUSE', 'Both dealers must have assigned compound warehouses for stock swaps.');
    }

    const bal = await db.get<{ on_hand: number; reserved: number; quarantined: number; blocked: number }>(
      "SELECT on_hand, reserved, quarantined, blocked FROM inventory_balances WHERE warehouse_id = ? AND item_type = 'FINISHED_GOOD' AND item_id = ?",
      src.warehouse_id,
      params.modelId
    );
    const avail = bal
      ? calculateAvailableStock({
          onHand: Number(bal.on_hand),
          reserved: Number(bal.reserved),
          quarantined: Number(bal.quarantined),
          blocked: Number(bal.blocked),
        })
      : 0;
    if (avail < params.requestedQty) {
      throw new AppError(409, 'INSUFFICIENT_STOCK', `Source dealer available stock (${avail}) is less than swap quantity (${params.requestedQty}).`);
    }

    const swapId = newId('SWP');
    const swapNum = await nextDocNumber(db, 'dealer_stock_swaps', 'swap_number', 'SWP');
    const now = nowIso();
    const status = params.submitImmediately !== false ? 'PROPOSED' : 'DRAFT';

    await db.run(
      `INSERT INTO dealer_stock_swaps (swap_id, swap_number, source_dealer_id, target_dealer_id, source_warehouse_id, target_warehouse_id, model_id, requested_qty, status, reason, proposed_by, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNTHETIC', 1)`,
      swapId,
      swapNum,
      src.dealer_id,
      dst.dealer_id,
      src.warehouse_id,
      dst.warehouse_id,
      params.modelId,
      params.requestedQty,
      status,
      params.reason.trim(),
      params.actor.userId,
      now
    );

    if (status === 'PROPOSED') {
      await createApprovalRequest(db, {
        entityType: 'DEALER_STOCK_SWAP',
        entityId: swapId,
        entityNumber: swapNum,
        requiredRoleCode: 'WAREHOUSE_STAFF',
        submittedBy: params.actor.userId,
        comment: params.reason.trim(),
      });
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'DEALER_SWAP_CREATED',
      entityType: 'DEALER_STOCK_SWAP',
      entityId: swapId,
      after: { swapNumber: swapNum, requestedQty: params.requestedQty, status },
      requestId: params.requestId,
    });

    const list = await listDealerSwaps(db);
    return list.find((s) => (s as { swap_id: string }).swap_id === swapId);
  });
}

export async function transitionDealerSwap(
  db: DbClient,
  params: {
    swapId: string;
    action: 'PROPOSE' | 'APPROVE' | 'DISPATCH' | 'COMPLETE' | 'REJECT' | 'CANCEL';
    comment?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const swap = await db.get<{
      swap_id: string;
      swap_number: string;
      source_dealer_id: string;
      target_dealer_id: string;
      source_warehouse_id: string;
      target_warehouse_id: string;
      model_id: string;
      requested_qty: number;
      status: string;
      transfer_id: string | null;
      proposed_by: string;
      approved_by: string | null;
    }>('SELECT * FROM dealer_stock_swaps WHERE swap_id = ?', params.swapId);
    if (!swap) throw new AppError(404, 'NOT_FOUND', 'Dealer stock swap not found.');
    await assertDealerScope(db, params.actor, swap.source_dealer_id);
    await assertDealerScope(db, params.actor, swap.target_dealer_id);

    const now = nowIso();
    let nextStatus = swap.status;

    if (params.action === 'PROPOSE') {
      if (swap.status !== 'DRAFT') throw new AppError(409, 'INVALID_STATE', `Swap ${swap.swap_number} must be DRAFT to propose.`);
      nextStatus = 'PROPOSED';
      await db.run("UPDATE dealer_stock_swaps SET status = 'PROPOSED' WHERE swap_id = ?", swap.swap_id);
      await createApprovalRequest(db, {
        entityType: 'DEALER_STOCK_SWAP',
        entityId: swap.swap_id,
        entityNumber: swap.swap_number,
        requiredRoleCode: 'WAREHOUSE_STAFF',
        submittedBy: params.actor.userId,
        comment: params.comment,
      });
    } else if (params.action === 'APPROVE') {
      if (!['DRAFT', 'PROPOSED'].includes(swap.status)) {
        throw new AppError(409, 'INVALID_STATE', `Swap ${swap.swap_number} cannot be approved from ${swap.status}.`);
      }
      if (
        !params.actor.permissions.includes('inventory.approve') &&
        !params.actor.permissions.includes('logistics.approve') &&
        !params.actor.permissions.includes('approvals.decide')
      ) {
        throw new AppError(403, 'FORBIDDEN', 'Role lacks inventory.approve or logistics.approve permission.');
      }
      const wfSetting = await db.get<{ prevent_self_approval: number }>(
        "SELECT prevent_self_approval FROM workflow_settings WHERE entity_type = 'DEALER_STOCK_SWAP'"
      );
      const preventSelf = wfSetting ? Number(wfSetting.prevent_self_approval) === 1 : true;
      if (preventSelf && swap.proposed_by === params.actor.userId) {
        throw new AppError(403, 'SELF_APPROVAL_FORBIDDEN', 'Self-approval is prohibited for dealer stock swaps.');
      }
      nextStatus = 'APPROVED';
      await db.run(
        "UPDATE dealer_stock_swaps SET status = 'APPROVED', approved_by = ?, approved_at = ? WHERE swap_id = ?",
        params.actor.userId,
        now,
        swap.swap_id
      );
      await db.run(
        "UPDATE approvals SET status = 'APPROVED', decided_by = ?, decided_at = ?, comment = COALESCE(?, comment) WHERE entity_type = 'DEALER_STOCK_SWAP' AND entity_id = ? AND status = 'PENDING'",
        params.actor.userId,
        now,
        params.comment ?? null,
        swap.swap_id
      );
    } else if (params.action === 'DISPATCH') {
      if (swap.status !== 'APPROVED') {
        throw new AppError(409, 'INVALID_STATE', `Swap ${swap.swap_number} must be APPROVED before dispatch.`);
      }
      const trfId = newId('TRF');
      const trfNum = await nextDocNumber(db, 'stock_transfers', 'transfer_number', 'TRF');
      await db.run(
        `INSERT INTO stock_transfers (transfer_id, transfer_number, origin_warehouse_id, destination_warehouse_id, item_type, item_id, requested_qty, status, reason, requested_by, approved_by, approved_at, created_at)
         VALUES (?, ?, ?, ?, 'FINISHED_GOOD', ?, ?, 'APPROVED', ?, ?, ?, ?, ?)`,
        trfId,
        trfNum,
        swap.source_warehouse_id,
        swap.target_warehouse_id,
        swap.model_id,
        swap.requested_qty,
        `Dealer swap ${swap.swap_number}`,
        swap.proposed_by,
        swap.approved_by ?? params.actor.userId,
        now,
        now
      );
      await dispatchStockTransfer(db, trfId, params.actor, params.requestId);
      nextStatus = 'IN_TRANSIT';
      await db.run("UPDATE dealer_stock_swaps SET status = 'IN_TRANSIT', transfer_id = ? WHERE swap_id = ?", trfId, swap.swap_id);
    } else if (params.action === 'COMPLETE') {
      if (swap.status !== 'IN_TRANSIT' || !swap.transfer_id) {
        throw new AppError(409, 'INVALID_STATE', `Swap ${swap.swap_number} must be IN_TRANSIT before completion.`);
      }
      await receiveStockTransfer(db, {
        transferId: swap.transfer_id,
        receivedQty: Number(swap.requested_qty),
        discrepancyNote: params.comment || `Dealer swap ${swap.swap_number} completed`,
        actor: params.actor,
        requestId: params.requestId,
      });
      nextStatus = 'COMPLETED';
      await db.run("UPDATE dealer_stock_swaps SET status = 'COMPLETED', completed_at = ? WHERE swap_id = ?", now, swap.swap_id);
    } else if (params.action === 'REJECT') {
      if (!['DRAFT', 'PROPOSED'].includes(swap.status)) {
        throw new AppError(409, 'INVALID_STATE', `Swap ${swap.swap_number} cannot be rejected from ${swap.status}.`);
      }
      if (
        !params.actor.permissions.includes('inventory.approve') &&
        !params.actor.permissions.includes('logistics.approve') &&
        !params.actor.permissions.includes('approvals.decide')
      ) {
        throw new AppError(403, 'FORBIDDEN', 'Role lacks approval permission to reject dealer stock swaps.');
      }
      nextStatus = 'REJECTED';
      await db.run("UPDATE dealer_stock_swaps SET status = 'REJECTED' WHERE swap_id = ?", swap.swap_id);
      await db.run(
        "UPDATE approvals SET status = 'REJECTED', decided_by = ?, decided_at = ?, comment = ? WHERE entity_type = 'DEALER_STOCK_SWAP' AND entity_id = ? AND status = 'PENDING'",
        params.actor.userId,
        now,
        params.comment?.trim() || 'Dealer stock swap rejected',
        swap.swap_id
      );
    } else if (params.action === 'CANCEL') {
      if (!['DRAFT', 'PROPOSED', 'APPROVED'].includes(swap.status)) {
        throw new AppError(409, 'INVALID_STATE', `Swap ${swap.swap_number} cannot be cancelled from ${swap.status}.`);
      }
      nextStatus = 'CANCELLED';
      await db.run("UPDATE dealer_stock_swaps SET status = 'CANCELLED' WHERE swap_id = ?", swap.swap_id);
      await db.run(
        "UPDATE approvals SET status = 'REJECTED', decided_by = ?, decided_at = ?, comment = ? WHERE entity_type = 'DEALER_STOCK_SWAP' AND entity_id = ? AND status = 'PENDING'",
        params.actor.userId,
        now,
        params.comment?.trim() || 'Dealer stock swap cancelled',
        swap.swap_id
      );
    } else {
      throw new AppError(400, 'INVALID_ACTION', `Unsupported dealer swap action: ${params.action}`);
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: `DEALER_SWAP_${params.action}`,
      entityType: 'DEALER_STOCK_SWAP',
      entityId: swap.swap_id,
      before: { status: swap.status },
      after: { status: nextStatus },
      reason: params.comment,
      requestId: params.requestId,
    });

    const list = await listDealerSwaps(db);
    return list.find((s) => (s as { swap_id: string }).swap_id === swap.swap_id);
  });
}
