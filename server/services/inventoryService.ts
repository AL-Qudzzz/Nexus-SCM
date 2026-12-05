import type { DatabaseSync } from 'node:sqlite';
import type { AuthUser } from './authService.ts';
import { AppError, newId, nextDocNumber, nowIso, withIdempotency } from './helpers.ts';
import { createApprovalRequest, recordAuditLog, recordWorkflowEvent } from './workflowService.ts';
import { calculateAvailableStock, calculateDaysOfSupply } from '../domain/rules.ts';
import { withTransaction } from '../db/connection.ts';

export function listWarehouses(db: DatabaseSync) {
  return db
    .prepare(
      `SELECT w.*, r.region_code, r.region_name
       FROM warehouses_demo w
       JOIN regions r ON r.region_id = w.region_id
       ORDER BY w.warehouse_code ASC`
    )
    .all();
}

export function listInventoryBalances(db: DatabaseSync, filters?: { warehouseId?: string; itemType?: string }) {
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
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT b.*, w.warehouse_code, w.warehouse_name, w.warehouse_type,
              sp.policy_id, sp.safety_stock, sp.reorder_point, sp.avg_daily_demand, sp.lead_time_days
       FROM inventory_balances b
       JOIN warehouses_demo w ON w.warehouse_id = b.warehouse_id
       LEFT JOIN stock_policies sp ON sp.warehouse_id = b.warehouse_id AND sp.item_type = b.item_type AND sp.item_id = b.item_id AND sp.is_active = 1
       ${whereSql}
       ORDER BY w.warehouse_code ASC, b.item_code ASC`
    )
    .all(...args) as (Record<string, unknown> & {
    on_hand: number;
    reserved: number;
    quarantined: number;
    blocked: number;
    avg_daily_demand: number | null;
    safety_stock: number | null;
    reorder_point: number | null;
  })[];

  return rows.map((r) => {
    const available = calculateAvailableStock({
      onHand: r.on_hand,
      reserved: r.reserved,
      quarantined: r.quarantined,
      blocked: r.blocked,
    });
    const dosResult = calculateDaysOfSupply(available, r.avg_daily_demand ?? null);
    let healthStatus = 'HEALTHY';
    if (r.safety_stock !== null && available < r.safety_stock) healthStatus = 'CRITICAL';
    else if (r.reorder_point !== null && available < r.reorder_point) healthStatus = 'BELOW_ROP';

    return {
      ...r,
      available,
      days_of_supply: dosResult.dos,
      dos_note: dosResult.note,
      health_status: healthStatus,
    };
  });
}

export function syncAlertsForBalance(db: DatabaseSync, warehouseId: string, itemType: string, itemId: string) {
  const bal = db
    .prepare('SELECT * FROM inventory_balances WHERE warehouse_id = ? AND item_type = ? AND item_id = ?')
    .get(warehouseId, itemType, itemId) as
    | { item_code: string; on_hand: number; reserved: number; quarantined: number; blocked: number }
    | undefined;
  const pol = db
    .prepare('SELECT * FROM stock_policies WHERE warehouse_id = ? AND item_type = ? AND item_id = ? AND is_active = 1')
    .get(warehouseId, itemType, itemId) as { policy_id: string; safety_stock: number; reorder_point: number } | undefined;

  if (!bal || !pol) return;
  const available = calculateAvailableStock({
    onHand: bal.on_hand,
    reserved: bal.reserved,
    quarantined: bal.quarantined,
    blocked: bal.blocked,
  });

  if (available >= pol.reorder_point) {
    db.prepare(
      "UPDATE stock_alerts SET status = 'RESOLVED' WHERE warehouse_id = ? AND item_type = ? AND item_id = ? AND status IN ('OPEN','ACKNOWLEDGED')"
    ).run(warehouseId, itemType, itemId);
    return;
  }

  const severity = available < pol.safety_stock ? 'CRITICAL' : 'WARNING';
  const threshold = severity === 'CRITICAL' ? pol.safety_stock : pol.reorder_point;
  const existing = db
    .prepare("SELECT alert_id FROM stock_alerts WHERE warehouse_id = ? AND item_type = ? AND item_id = ? AND status IN ('OPEN','ACKNOWLEDGED')")
    .get(warehouseId, itemType, itemId) as { alert_id: string } | undefined;

  if (existing) {
    db.prepare('UPDATE stock_alerts SET severity = ?, available_qty = ?, threshold_qty = ? WHERE alert_id = ?').run(
      severity,
      available,
      threshold,
      existing.alert_id
    );
  } else {
    db.prepare(
      `INSERT INTO stock_alerts (alert_id, warehouse_id, item_type, item_id, item_code, policy_id, severity, available_qty, threshold_qty, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)`
    ).run(newId('ALT'), warehouseId, itemType, itemId, bal.item_code, pol.policy_id, severity, available, threshold, nowIso());
  }
}

export function listMovements(db: DatabaseSync, filters?: { warehouseId?: string; itemId?: string }) {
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
  return db
    .prepare(
      `SELECT m.*, w.warehouse_code, w.warehouse_name, u.display_name as actor_name
       FROM inventory_movements m
       JOIN warehouses_demo w ON w.warehouse_id = m.warehouse_id
       LEFT JOIN users u ON u.user_id = m.actor_id
       ${whereSql}
       ORDER BY m.occurred_at DESC, m.rowid DESC`
    )
    .all(...args);
}

export function reconcileStockLedger(db: DatabaseSync) {
  const balances = db.prepare('SELECT warehouse_id, item_type, item_id, item_code, on_hand FROM inventory_balances').all() as {
    warehouse_id: string;
    item_type: string;
    item_id: string;
    item_code: string;
    on_hand: number;
  }[];

  const discrepancies: { warehouseId: string; itemType: string; itemId: string; itemCode: string; balanceOnHand: number; ledgerSum: number }[] = [];
  for (const b of balances) {
    const sumRow = db
      .prepare('SELECT COALESCE(SUM(qty_delta), 0) as total FROM inventory_movements WHERE warehouse_id = ? AND item_type = ? AND item_id = ?')
      .get(b.warehouse_id, b.item_type, b.item_id) as { total: number };
    if (Math.abs(b.on_hand - sumRow.total) > 0.001) {
      discrepancies.push({
        warehouseId: b.warehouse_id,
        itemType: b.item_type,
        itemId: b.item_id,
        itemCode: b.item_code,
        balanceOnHand: b.on_hand,
        ledgerSum: sumRow.total,
      });
    }
  }
  return {
    checkedCount: balances.length,
    isReconciled: discrepancies.length === 0,
    discrepancies,
  };
}

function upsertBalanceDelta(
  db: DatabaseSync,
  params: {
    warehouseId: string;
    itemType: 'PART' | 'FINISHED_GOOD';
    itemId: string;
    qtyDelta: number;
    reservedDelta?: number;
    inTransitDelta?: number;
  }
): { balanceAfter: number } {
  const now = nowIso();
  let bal = db
    .prepare('SELECT * FROM inventory_balances WHERE warehouse_id = ? AND item_type = ? AND item_id = ?')
    .get(params.warehouseId, params.itemType, params.itemId) as
    | { balance_id: string; on_hand: number; reserved: number; quarantined: number; blocked: number; in_transit: number; version: number }
    | undefined;

  if (!bal) {
    if (params.qtyDelta < 0) {
      throw new AppError(409, 'INSUFFICIENT_STOCK', 'Cannot deduct stock from a non-existent inventory balance.');
    }
    let itemCode = params.itemId;
    let itemName = params.itemId;
    if (params.itemType === 'PART') {
      const p = db.prepare('SELECT part_code, part_name FROM parts_demo WHERE part_id = ?').get(params.itemId) as
        | { part_code: string; part_name: string }
        | undefined;
      if (p) {
        itemCode = p.part_code;
        itemName = p.part_name;
      }
    } else {
      const m = db.prepare('SELECT model_code, model_name FROM vehicle_models_demo WHERE model_id = ?').get(params.itemId) as
        | { model_code: string; model_name: string }
        | undefined;
      if (m) {
        itemCode = m.model_code;
        itemName = m.model_name;
      }
    }
    const balId = newId('BAL');
    db.prepare(
      `INSERT INTO inventory_balances (balance_id, warehouse_id, item_type, item_id, item_code, item_name, unit, on_hand, reserved, quarantined, blocked, in_transit, version, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'units', ?, 0, 0, 0, ?, 1, ?)`
    ).run(balId, params.warehouseId, params.itemType, params.itemId, itemCode, itemName, params.qtyDelta, Math.max(0, params.inTransitDelta ?? 0), now);
    return { balanceAfter: params.qtyDelta };
  }

  const nextOnHand = Number((bal.on_hand + params.qtyDelta).toFixed(4));
  const nextReserved = Number((bal.reserved + (params.reservedDelta ?? 0)).toFixed(4));
  const nextInTransit = Number((bal.in_transit + (params.inTransitDelta ?? 0)).toFixed(4));
  if (nextOnHand < 0 || nextReserved < 0 || nextInTransit < 0) {
    throw new AppError(409, 'INSUFFICIENT_STOCK', 'Stock operation would cause negative on-hand, reserved, or in-transit balance.');
  }

  const upd = db
    .prepare(
      'UPDATE inventory_balances SET on_hand = ?, reserved = ?, in_transit = ?, version = version + 1, updated_at = ? WHERE balance_id = ? AND version = ?'
    )
    .run(nextOnHand, nextReserved, nextInTransit, now, bal.balance_id, bal.version);
  if (upd.changes === 0) {
    throw new AppError(409, 'CONCURRENCY_CONFLICT', 'Inventory balance changed concurrently. Please retry.');
  }
  return { balanceAfter: nextOnHand };
}

export function listGoodsReceipts(db: DatabaseSync) {
  const receipts = db
    .prepare(
      `SELECT gr.*, w.warehouse_code, w.warehouse_name, u.display_name as posted_by_name
       FROM goods_receipts gr
       JOIN warehouses_demo w ON w.warehouse_id = gr.warehouse_id
       LEFT JOIN users u ON u.user_id = gr.posted_by
       ORDER BY gr.posted_at DESC`
    )
    .all();
  const pendingPoReceives = db
    .prepare(
      `SELECT po.po_id, po.po_number, po.warehouse_id, po.status, s.supplier_name,
              pol.po_line_id, pol.part_id, p.part_code, p.part_name, pol.ordered_qty, pol.confirmed_qty, pol.received_qty
       FROM purchase_orders po
       JOIN suppliers_demo s ON s.supplier_id = po.supplier_id
       JOIN purchase_order_lines pol ON pol.po_id = po.po_id
       JOIN parts_demo p ON p.part_id = pol.part_id
       WHERE po.status IN ('SENT','ACKNOWLEDGED','PARTIALLY_CONFIRMED','PARTIALLY_RECEIVED')
         AND pol.received_qty < pol.ordered_qty`
    )
    .all();
  const pendingFgReceipts = db
    .prepare(
      `SELECT fg.*, po.order_number as production_order_number, m.model_code, m.model_name, w.warehouse_code
       FROM fg_receipt_references fg
       JOIN production_orders po ON po.production_order_id = fg.production_order_id
       JOIN vehicle_models_demo m ON m.model_id = fg.model_id
       JOIN warehouses_demo w ON w.warehouse_id = fg.target_warehouse_id
       WHERE fg.status IN ('PENDING_GRN','PARTIAL_GRN')`
    )
    .all();

  return { receipts, pendingPoReceives, pendingFgReceipts };
}

/**
 * Single authoritative physical Goods Receipt posting (Conflict Resolution #2 & #3).
 */
export function postGoodsReceipt(
  db: DatabaseSync,
  params: {
    sourceType: 'SUPPLIER_PO' | 'PRODUCTION_COMPLETION';
    sourceId: string; // po_id or fg_receipt_ref_id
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

  return withIdempotency(db, params.idempotencyKey, '/api/v1/inventory/goods-receipts', params.actor.userId, idemPayload, () => {
    return withTransaction(db, () => {
      const now = nowIso();
      const grnId = newId('GRN');
      const grnNumber = nextDocNumber(db, 'goods_receipts', 'grn_number', 'GRN');
      const movId = newId('MOV');
      const movNumber = nextDocNumber(db, 'inventory_movements', 'movement_number', 'MOV');

      let warehouseId = params.warehouseId || '';
      let itemType: 'PART' | 'FINISHED_GOOD';
      let itemId: string;
      let movementType: 'GRN_SUPPLIER' | 'GRN_PRODUCTION';
      let sourceDocNum: string;

      if (params.sourceType === 'SUPPLIER_PO') {
        const po = db.prepare('SELECT * FROM purchase_orders WHERE po_id = ?').get(params.sourceId) as
          | { po_id: string; po_number: string; warehouse_id: string; status: string }
          | undefined;
        if (!po) throw new AppError(404, 'NOT_FOUND', 'Purchase order not found.');
        if (!['SENT', 'ACKNOWLEDGED', 'PARTIALLY_CONFIRMED', 'PARTIALLY_RECEIVED'].includes(po.status)) {
          throw new AppError(409, 'INVALID_STATE', `PO ${po.po_number} is not open for goods receipt (${po.status}).`);
        }

        const line = params.poLineId
          ? (db.prepare('SELECT * FROM purchase_order_lines WHERE po_line_id = ? AND po_id = ?').get(params.poLineId, po.po_id) as
              | { po_line_id: string; part_id: string; ordered_qty: number; received_qty: number }
              | undefined)
          : (db.prepare('SELECT * FROM purchase_order_lines WHERE po_id = ? LIMIT 1').get(po.po_id) as
              | { po_line_id: string; part_id: string; ordered_qty: number; received_qty: number }
              | undefined);
        if (!line) throw new AppError(404, 'NOT_FOUND', 'Purchase order line not found.');

        const remaining = line.ordered_qty - line.received_qty;
        if (params.receivedQty > remaining) {
          throw new AppError(409, 'OVER_RECEIPT', `Cannot receive ${params.receivedQty}; remaining open PO line quantity is ${remaining}.`);
        }

        warehouseId = params.warehouseId || po.warehouse_id;
        itemType = 'PART';
        itemId = line.part_id;
        movementType = 'GRN_SUPPLIER';
        sourceDocNum = po.po_number;

        db.prepare('UPDATE purchase_order_lines SET received_qty = received_qty + ? WHERE po_line_id = ?').run(
          params.receivedQty,
          line.po_line_id
        );
        const allLines = db.prepare('SELECT ordered_qty, received_qty FROM purchase_order_lines WHERE po_id = ?').all(po.po_id) as {
          ordered_qty: number;
          received_qty: number;
        }[];
        const allReceived = allLines.every((l) => l.received_qty >= l.ordered_qty);
        db.prepare('UPDATE purchase_orders SET status = ? WHERE po_id = ?').run(
          allReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED',
          po.po_id
        );
      } else {
        const fgRef = db.prepare('SELECT * FROM fg_receipt_references WHERE fg_receipt_ref_id = ?').get(params.sourceId) as
          | {
              fg_receipt_ref_id: string;
              reference_number: string;
              model_id: string;
              target_warehouse_id: string;
              completed_qty: number;
              received_qty: number;
              status: string;
            }
          | undefined;
        if (!fgRef) throw new AppError(404, 'NOT_FOUND', 'Finished-goods receipt reference not found.');
        const remaining = fgRef.completed_qty - fgRef.received_qty;
        if (remaining <= 0 || params.receivedQty > remaining) {
          throw new AppError(409, 'OVER_RECEIPT', `Cannot post FG GRN of ${params.receivedQty}; remaining pending qty is ${remaining}.`);
        }
        warehouseId = params.warehouseId || fgRef.target_warehouse_id;
        itemType = 'FINISHED_GOOD';
        itemId = fgRef.model_id;
        movementType = 'GRN_PRODUCTION';
        sourceDocNum = fgRef.reference_number;

        const nextReceived = fgRef.received_qty + params.receivedQty;
        const nextStatus = nextReceived >= fgRef.completed_qty ? 'POSTED' : 'PARTIAL_GRN';
        db.prepare('UPDATE fg_receipt_references SET received_qty = ?, status = ? WHERE fg_receipt_ref_id = ?').run(
          nextReceived,
          nextStatus,
          fgRef.fg_receipt_ref_id
        );
      }

      const { balanceAfter } = upsertBalanceDelta(db, {
        warehouseId,
        itemType,
        itemId,
        qtyDelta: params.receivedQty,
      });

      db.prepare(
        `INSERT INTO inventory_movements (movement_id, movement_number, warehouse_id, item_type, item_id, movement_type, qty_delta, balance_after, source_entity_type, source_entity_id, source_document_number, reversal_of_movement_id, reason, actor_id, occurred_at, idempotency_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`
      ).run(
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

      db.prepare(
        `INSERT INTO goods_receipts (grn_id, grn_number, source_type, source_id, warehouse_id, item_type, item_id, received_qty, notes, posted_by, posted_at, movement_id, idempotency_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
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

      syncAlertsForBalance(db, warehouseId, itemType, itemId);

      recordWorkflowEvent(db, {
        eventType: 'GoodsReceiptPosted',
        aggregateType: 'GOODS_RECEIPT',
        aggregateId: grnId,
        previousStatus: null,
        newStatus: 'POSTED',
        correlationId: `CORR-${params.sourceId}`,
        actorId: params.actor.userId,
        payload: { grnNumber, sourceType: params.sourceType, receivedQty: params.receivedQty, balanceAfter },
      });

      recordAuditLog(db, {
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
        body: db.prepare('SELECT * FROM goods_receipts WHERE grn_id = ?').get(grnId),
      };
    });
  }).body;
}

export function listGoodsIssues(db: DatabaseSync) {
  return db
    .prepare(
      `SELECT gi.*, w.warehouse_code, w.warehouse_name, u.display_name as posted_by_name
       FROM goods_issues gi
       JOIN warehouses_demo w ON w.warehouse_id = gi.warehouse_id
       LEFT JOIN users u ON u.user_id = gi.posted_by
       ORDER BY gi.posted_at DESC`
    )
    .all();
}

export function postGoodsIssue(
  db: DatabaseSync,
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
  const bal = db
    .prepare('SELECT * FROM inventory_balances WHERE warehouse_id = ? AND item_type = ? AND item_id = ?')
    .get(params.warehouseId, params.itemType, params.itemId) as
    | { on_hand: number; reserved: number; quarantined: number; blocked: number }
    | undefined;
  if (!bal) {
    throw new AppError(409, 'INSUFFICIENT_STOCK', 'No stock balance exists in selected warehouse.');
  }
  const available = calculateAvailableStock({
    onHand: bal.on_hand,
    reserved: bal.reserved,
    quarantined: bal.quarantined,
    blocked: bal.blocked,
  });

  if (params.consumeReservationId) {
    if (bal.on_hand < params.issuedQty || bal.reserved < params.issuedQty) {
      throw new AppError(409, 'INSUFFICIENT_RESERVED_STOCK', 'Insufficient on-hand or reserved stock for dispatch.');
    }
  } else if (available < params.issuedQty) {
    throw new AppError(409, 'INSUFFICIENT_STOCK', `Requested issue (${params.issuedQty}) exceeds available stock (${available}).`);
  }

  const now = nowIso();
  const issueId = newId('GI');
  const issueNumber = nextDocNumber(db, 'goods_issues', 'issue_number', 'GI');
  const movId = newId('MOV');
  const movNumber = nextDocNumber(db, 'inventory_movements', 'movement_number', 'MOV');

  const { balanceAfter } = upsertBalanceDelta(db, {
    warehouseId: params.warehouseId,
    itemType: params.itemType,
    itemId: params.itemId,
    qtyDelta: -params.issuedQty,
    reservedDelta: params.consumeReservationId ? -params.issuedQty : 0,
  });

  if (params.consumeReservationId) {
    db.prepare("UPDATE inventory_reservations SET released_qty = reserved_qty, status = 'CONSUMED' WHERE reservation_id = ?").run(
      params.consumeReservationId
    );
  }

  const movType = params.purpose === 'DISPATCH' ? 'GI_DISPATCH' : 'GI_PRODUCTION';
  db.prepare(
    `INSERT INTO inventory_movements (movement_id, movement_number, warehouse_id, item_type, item_id, movement_type, qty_delta, balance_after, source_entity_type, source_entity_id, source_document_number, reversal_of_movement_id, reason, actor_id, occurred_at, idempotency_key)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`
  ).run(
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

  db.prepare(
    `INSERT INTO goods_issues (issue_id, issue_number, purpose, source_id, warehouse_id, item_type, item_id, issued_qty, notes, posted_by, posted_at, movement_id, idempotency_key)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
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

  syncAlertsForBalance(db, params.warehouseId, params.itemType, params.itemId);

  recordAuditLog(db, {
    actorId: params.actor.userId,
    actorEmail: params.actor.email,
    action: 'GOODS_ISSUE_POSTED',
    entityType: 'GOODS_ISSUE',
    entityId: issueId,
    after: { issueNumber, purpose: params.purpose, issuedQty: params.issuedQty, balanceAfter },
    requestId: params.requestId,
  });

  return db.prepare('SELECT * FROM goods_issues WHERE issue_id = ?').get(issueId);
}

export function listTransfers(db: DatabaseSync) {
  return db
    .prepare(
      `SELECT t.*, ow.warehouse_code as origin_code, ow.warehouse_name as origin_name,
              dw.warehouse_code as destination_code, dw.warehouse_name as destination_name
       FROM stock_transfers t
       JOIN warehouses_demo ow ON ow.warehouse_id = t.origin_warehouse_id
       JOIN warehouses_demo dw ON dw.warehouse_id = t.destination_warehouse_id
       ORDER BY t.created_at DESC`
    )
    .all();
}

export function createStockTransfer(
  db: DatabaseSync,
  params: {
    originWarehouseId: string;
    destinationWarehouseId: string;
    itemType: 'PART' | 'FINISHED_GOOD';
    itemId: string;
    requestedQty: number;
    reason: string;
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
  return withTransaction(db, () => {
    const id = newId('TRF');
    const num = nextDocNumber(db, 'stock_transfers', 'transfer_number', 'TRF');
    const now = nowIso();
    db.prepare(
      `INSERT INTO stock_transfers (transfer_id, transfer_number, origin_warehouse_id, destination_warehouse_id, item_type, item_id, requested_qty, status, reason, requested_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'APPROVED', ?, ?, ?)`
    ).run(id, num, params.originWarehouseId, params.destinationWarehouseId, params.itemType, params.itemId, params.requestedQty, params.reason ?? '', params.actor.userId, now);

    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'STOCK_TRANSFER_CREATED',
      entityType: 'STOCK_TRANSFER',
      entityId: id,
      after: { transferNumber: num, requestedQty: params.requestedQty },
      requestId: params.requestId,
    });
    return listTransfers(db).find((t) => (t as { transfer_id: string }).transfer_id === id);
  });
}

export function dispatchStockTransfer(db: DatabaseSync, transferId: string, actor: AuthUser, requestId: string) {
  return withTransaction(db, () => {
    const trf = db.prepare('SELECT * FROM stock_transfers WHERE transfer_id = ?').get(transferId) as
      | {
          transfer_id: string;
          transfer_number: string;
          origin_warehouse_id: string;
          destination_warehouse_id: string;
          item_type: 'PART' | 'FINISHED_GOOD';
          item_id: string;
          requested_qty: number;
          status: string;
        }
      | undefined;
    if (!trf) throw new AppError(404, 'NOT_FOUND', 'Transfer not found.');
    if (!['APPROVED', 'REQUESTED', 'DRAFT'].includes(trf.status)) {
      throw new AppError(409, 'INVALID_STATE', `Transfer ${trf.transfer_number} cannot be dispatched in status ${trf.status}.`);
    }

    const bal = db
      .prepare('SELECT on_hand, reserved, quarantined, blocked FROM inventory_balances WHERE warehouse_id = ? AND item_type = ? AND item_id = ?')
      .get(trf.origin_warehouse_id, trf.item_type, trf.item_id) as
      | { on_hand: number; reserved: number; quarantined: number; blocked: number }
      | undefined;
    const available = bal ? calculateAvailableStock({ onHand: bal.on_hand, reserved: bal.reserved, quarantined: bal.quarantined, blocked: bal.blocked }) : 0;
    if (available < trf.requested_qty) {
      throw new AppError(409, 'INSUFFICIENT_STOCK', `Origin available stock (${available}) is below transfer quantity (${trf.requested_qty}).`);
    }

    const now = nowIso();
    const { balanceAfter } = upsertBalanceDelta(db, {
      warehouseId: trf.origin_warehouse_id,
      itemType: trf.item_type,
      itemId: trf.item_id,
      qtyDelta: -trf.requested_qty,
    });
    // Track in_transit on destination balance (on_hand does NOT increase until received!)
    upsertBalanceDelta(db, {
      warehouseId: trf.destination_warehouse_id,
      itemType: trf.item_type,
      itemId: trf.item_id,
      qtyDelta: 0,
      inTransitDelta: trf.requested_qty,
    });

    db.prepare(
      `INSERT INTO inventory_movements (movement_id, movement_number, warehouse_id, item_type, item_id, movement_type, qty_delta, balance_after, source_entity_type, source_entity_id, source_document_number, reversal_of_movement_id, reason, actor_id, occurred_at, idempotency_key)
       VALUES (?, ?, ?, ?, ?, 'TRANSFER_DISPATCH', ?, ?, 'STOCK_TRANSFER', ?, ?, NULL, 'Dispatched to destination (in transit)', ?, ?, NULL)`
    ).run(newId('MOV'), nextDocNumber(db, 'inventory_movements', 'movement_number', 'MOV'), trf.origin_warehouse_id, trf.item_type, trf.item_id, -trf.requested_qty, balanceAfter, trf.transfer_id, trf.transfer_number, actor.userId, now);

    db.prepare("UPDATE stock_transfers SET status = 'IN_TRANSIT', dispatched_qty = ?, dispatched_at = ? WHERE transfer_id = ?").run(
      trf.requested_qty,
      now,
      trf.transfer_id
    );

    syncAlertsForBalance(db, trf.origin_warehouse_id, trf.item_type, trf.item_id);
    recordAuditLog(db, {
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'STOCK_TRANSFER_DISPATCHED',
      entityType: 'STOCK_TRANSFER',
      entityId: trf.transfer_id,
      after: { status: 'IN_TRANSIT', dispatchedQty: trf.requested_qty },
      requestId,
    });
    return listTransfers(db).find((t) => (t as { transfer_id: string }).transfer_id === trf.transfer_id);
  });
}

export function receiveStockTransfer(
  db: DatabaseSync,
  params: { transferId: string; receivedQty?: number; discrepancyNote?: string; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, () => {
    const trf = db.prepare('SELECT * FROM stock_transfers WHERE transfer_id = ?').get(params.transferId) as
      | {
          transfer_id: string;
          transfer_number: string;
          destination_warehouse_id: string;
          item_type: 'PART' | 'FINISHED_GOOD';
          item_id: string;
          dispatched_qty: number;
          status: string;
        }
      | undefined;
    if (!trf) throw new AppError(404, 'NOT_FOUND', 'Transfer not found.');
    if (trf.status !== 'IN_TRANSIT') {
      throw new AppError(409, 'INVALID_STATE', 'Only IN_TRANSIT transfers can be received.');
    }
    const qty = params.receivedQty ?? trf.dispatched_qty;
    if (qty <= 0 || qty > trf.dispatched_qty) {
      throw new AppError(400, 'VALIDATION_ERROR', `Received quantity (${qty}) must be between 1 and ${trf.dispatched_qty}.`);
    }

    const now = nowIso();
    const { balanceAfter } = upsertBalanceDelta(db, {
      warehouseId: trf.destination_warehouse_id,
      itemType: trf.item_type,
      itemId: trf.item_id,
      qtyDelta: qty,
      inTransitDelta: -trf.dispatched_qty,
    });

    db.prepare(
      `INSERT INTO inventory_movements (movement_id, movement_number, warehouse_id, item_type, item_id, movement_type, qty_delta, balance_after, source_entity_type, source_entity_id, source_document_number, reversal_of_movement_id, reason, actor_id, occurred_at, idempotency_key)
       VALUES (?, ?, ?, ?, ?, 'TRANSFER_RECEIPT', ?, ?, 'STOCK_TRANSFER', ?, ?, NULL, ?, ?, ?, NULL)`
    ).run(newId('MOV'), nextDocNumber(db, 'inventory_movements', 'movement_number', 'MOV'), trf.destination_warehouse_id, trf.item_type, trf.item_id, qty, balanceAfter, trf.transfer_id, trf.transfer_number, params.discrepancyNote || 'Transfer received at destination', params.actor.userId, now);

    db.prepare("UPDATE stock_transfers SET status = 'RECEIVED', received_qty = ?, discrepancy_note = ?, received_at = ? WHERE transfer_id = ?").run(
      qty,
      params.discrepancyNote ?? null,
      now,
      trf.transfer_id
    );

    syncAlertsForBalance(db, trf.destination_warehouse_id, trf.item_type, trf.item_id);
    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'STOCK_TRANSFER_RECEIVED',
      entityType: 'STOCK_TRANSFER',
      entityId: trf.transfer_id,
      after: { status: 'RECEIVED', receivedQty: qty, balanceAfter },
      requestId: params.requestId,
    });
    return listTransfers(db).find((t) => (t as { transfer_id: string }).transfer_id === trf.transfer_id);
  });
}

export function listPoliciesAndAlerts(db: DatabaseSync) {
  const policies = db
    .prepare(
      `SELECT sp.*, w.warehouse_code, w.warehouse_name, b.item_code, b.item_name
       FROM stock_policies sp
       JOIN warehouses_demo w ON w.warehouse_id = sp.warehouse_id
       LEFT JOIN inventory_balances b ON b.warehouse_id = sp.warehouse_id AND b.item_type = sp.item_type AND b.item_id = sp.item_id
       WHERE sp.is_active = 1
       ORDER BY w.warehouse_code ASC`
    )
    .all();

  const alerts = db
    .prepare(
      `SELECT a.*, w.warehouse_code, w.warehouse_name
       FROM stock_alerts a
       JOIN warehouses_demo w ON w.warehouse_id = a.warehouse_id
       ORDER BY CASE a.status WHEN 'OPEN' THEN 0 WHEN 'ACKNOWLEDGED' THEN 1 ELSE 2 END, a.created_at DESC`
    )
    .all();

  const adjustments = db
    .prepare(
      `SELECT adj.*, w.warehouse_code, w.warehouse_name
       FROM stock_adjustments adj
       JOIN warehouses_demo w ON w.warehouse_id = adj.warehouse_id
       ORDER BY adj.created_at DESC`
    )
    .all();

  return { policies, alerts, adjustments };
}

export function requestStockAdjustment(
  db: DatabaseSync,
  params: { warehouseId: string; itemType: 'PART' | 'FINISHED_GOOD'; itemId: string; qtyDelta: number; reason: string; actor: AuthUser; requestId: string }
) {
  if (!params.reason?.trim() || params.qtyDelta === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Non-zero quantity delta and reason are required for stock adjustment.');
  }
  return withTransaction(db, () => {
    const bal = db
      .prepare('SELECT on_hand FROM inventory_balances WHERE warehouse_id = ? AND item_type = ? AND item_id = ?')
      .get(params.warehouseId, params.itemType, params.itemId) as { on_hand: number } | undefined;
    if (!bal) throw new AppError(404, 'NOT_FOUND', 'Target inventory balance not found.');
    const afterQty = bal.on_hand + params.qtyDelta;
    if (afterQty < 0) throw new AppError(409, 'NEGATIVE_STOCK', 'Adjustment would produce negative inventory.');

    const adjId = newId('ADJ');
    const adjNum = nextDocNumber(db, 'stock_adjustments', 'adjustment_number', 'ADJ');
    const now = nowIso();

    db.prepare(
      `INSERT INTO stock_adjustments (adjustment_id, adjustment_number, warehouse_id, item_type, item_id, before_qty, qty_delta, after_qty, reason, status, requested_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_APPROVAL', ?, ?)`
    ).run(adjId, adjNum, params.warehouseId, params.itemType, params.itemId, bal.on_hand, params.qtyDelta, afterQty, params.reason.trim(), params.actor.userId, now);

    createApprovalRequest(db, {
      entityType: 'STOCK_ADJUSTMENT',
      entityId: adjId,
      entityNumber: adjNum,
      requiredRoleCode: 'WAREHOUSE_STAFF',
      submittedBy: params.actor.userId,
      comment: params.reason.trim(),
    });

    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'STOCK_ADJUSTMENT_REQUESTED',
      entityType: 'STOCK_ADJUSTMENT',
      entityId: adjId,
      after: { adjNum, qtyDelta: params.qtyDelta, reason: params.reason },
      requestId: params.requestId,
    });
    return db.prepare('SELECT * FROM stock_adjustments WHERE adjustment_id = ?').get(adjId);
  });
}

export function acknowledgeAlert(db: DatabaseSync, alertId: string, actor: AuthUser, requestId: string) {
  return withTransaction(db, () => {
    const alt = db.prepare('SELECT * FROM stock_alerts WHERE alert_id = ?').get(alertId) as { alert_id: string } | undefined;
    if (!alt) throw new AppError(404, 'NOT_FOUND', 'Alert not found.');
    db.prepare("UPDATE stock_alerts SET status = 'ACKNOWLEDGED', acknowledged_by = ?, acknowledged_at = ? WHERE alert_id = ?").run(
      actor.userId,
      nowIso(),
      alertId
    );
    recordAuditLog(db, {
      actorId: actor.userId,
      actorEmail: actor.email,
      action: 'STOCK_ALERT_ACKNOWLEDGED',
      entityType: 'STOCK_ALERT',
      entityId: alertId,
      requestId,
    });
    return db.prepare('SELECT * FROM stock_alerts WHERE alert_id = ?').get(alertId);
  });
}
