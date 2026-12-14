import type { DbClient } from '../db/adapter.ts';
import { AppError, newId, nextDocNumber, nowIso } from './helpers.ts';
import type { AuthUser } from './authService.ts';
import { withTransaction } from '../db/connection.ts';
import { getAllowedApprovalEntityTypes } from './scopePolicy.ts';

export async function recordAuditLog(
  db: DbClient,
  params: {
    actorId: string;
    actorEmail: string;
    action: string;
    entityType: string;
    entityId: string;
    before?: unknown;
    after?: unknown;
    reason?: string;
    requestId: string;
    correlationId?: string;
  }
): Promise<string> {
  const auditId = newId('AUD');
  await db.run(
    `INSERT INTO audit_logs (audit_id, actor_id, actor_email, action, entity_type, entity_id, before_json, after_json, reason, request_id, correlation_id, occurred_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    auditId,
    params.actorId,
    params.actorEmail,
    params.action,
    params.entityType,
    params.entityId,
    params.before !== undefined ? JSON.stringify(params.before) : null,
    params.after !== undefined ? JSON.stringify(params.after) : null,
    params.reason ?? null,
    params.requestId,
    params.correlationId ?? null,
    nowIso()
  );
  return auditId;
}

export async function recordWorkflowEvent(
  db: DbClient,
  params: {
    eventType: string;
    aggregateType: string;
    aggregateId: string;
    previousStatus?: string | null;
    newStatus: string;
    correlationId: string;
    actorId: string;
    payload?: unknown;
  }
): Promise<string> {
  const eventId = newId('WEVT');
  await db.run(
    `INSERT INTO workflow_events (event_id, event_type, aggregate_type, aggregate_id, previous_status, new_status, correlation_id, actor_id, occurred_at, schema_version, payload_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    eventId,
    params.eventType,
    params.aggregateType,
    params.aggregateId,
    params.previousStatus ?? null,
    params.newStatus,
    params.correlationId,
    params.actorId,
    nowIso(),
    JSON.stringify(params.payload ?? {})
  );
  return eventId;
}

export async function createNotification(
  db: DbClient,
  params: {
    recipientUserId: string;
    title: string;
    message: string;
    targetRoute: string;
    entityType: string;
    entityId: string;
  }
): Promise<void> {
  await db.run(
    `INSERT INTO notifications (notification_id, recipient_user_id, title, message, target_route, entity_type, entity_id, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    newId('NOTIF'),
    params.recipientUserId,
    params.title,
    params.message,
    params.targetRoute,
    params.entityType,
    params.entityId,
    nowIso()
  );
}

export async function notifyRole(
  db: DbClient,
  roleCode: string,
  params: { title: string; message: string; targetRoute: string; entityType: string; entityId: string }
): Promise<void> {
  const users = await db.all<{ user_id: string }>(
    `SELECT u.user_id FROM users u JOIN roles r ON r.role_id = u.role_id WHERE r.role_code = ? AND u.status = 'ACTIVE'`,
    roleCode
  );
  for (const u of users) {
    await createNotification(db, { recipientUserId: u.user_id, ...params });
  }
}

export async function createApprovalRequest(
  db: DbClient,
  params: {
    entityType: string;
    entityId: string;
    entityNumber: string;
    requiredRoleCode: string;
    submittedBy: string;
    comment?: string;
  }
): Promise<string> {
  const existing = await db.get<{ approval_id: string }>(
    "SELECT approval_id FROM approvals WHERE entity_type = ? AND entity_id = ? AND status = 'PENDING'",
    params.entityType,
    params.entityId
  );
  if (existing) return existing.approval_id;

  const approvalId = newId('APR');
  await db.run(
    `INSERT INTO approvals (approval_id, entity_type, entity_id, entity_number, required_role_code, status, submitted_by, submitted_at, comment)
     VALUES (?, ?, ?, ?, ?, 'PENDING', ?, ?, ?)`,
    approvalId,
    params.entityType,
    params.entityId,
    params.entityNumber,
    params.requiredRoleCode,
    params.submittedBy,
    nowIso(),
    params.comment ?? null
  );

  await notifyRole(db, 'SYSTEM_ADMIN', {
    title: `Approval Required: ${params.entityNumber}`,
    message: `${params.entityType} ${params.entityNumber} submitted for review.`,
    targetRoute: '/app/approvals',
    entityType: params.entityType,
    entityId: params.entityId,
  });

  return approvalId;
}

export async function decideApproval(
  db: DbClient,
  params: {
    approvalId: string;
    decision: 'APPROVED' | 'REJECTED' | 'REVISION_REQUESTED';
    comment?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const apr = await db.get<{
      approval_id: string;
      entity_type: string;
      entity_id: string;
      entity_number: string;
      required_role_code: string;
      status: string;
      submitted_by: string;
    }>('SELECT * FROM approvals WHERE approval_id = ?', params.approvalId);

    if (!apr) {
      throw new AppError(404, 'NOT_FOUND', 'Approval record not found.');
    }
    if (apr.status !== 'PENDING') {
      throw new AppError(409, 'INVALID_STATE', `Approval ${apr.approval_id} has already been decided (${apr.status}).`);
    }

    const wfSetting = await db.get<{ prevent_self_approval: number }>(
      'SELECT prevent_self_approval FROM workflow_settings WHERE entity_type = ?',
      apr.entity_type
    );
    const preventSelf = wfSetting ? Number(wfSetting.prevent_self_approval) === 1 : true;

    if (preventSelf && apr.submitted_by === params.actor.userId) {
      throw new AppError(403, 'SELF_APPROVAL_FORBIDDEN', 'Self-approval is prohibited for this workflow.');
    }

    const canDecide =
      params.actor.permissions.includes('approvals.decide') ||
      (apr.entity_type === 'DEMAND_PLAN' && params.actor.permissions.includes('demand.approve')) ||
      (apr.entity_type === 'DEALER_ORDER' && params.actor.permissions.includes('demand.approve')) ||
      ((apr.entity_type === 'PURCHASE_REQUEST' || apr.entity_type === 'PURCHASE_ORDER') &&
        params.actor.permissions.includes('procurement.approve')) ||
      (apr.entity_type === 'PRODUCTION_PLAN' && params.actor.permissions.includes('production.approve')) ||
      ((apr.entity_type === 'STOCK_ADJUSTMENT' || apr.entity_type === 'STOCK_TRANSFER') &&
        params.actor.permissions.includes('inventory.approve')) ||
      (apr.entity_type === 'DEALER_STOCK_SWAP' &&
        (params.actor.permissions.includes('inventory.approve') || params.actor.permissions.includes('logistics.approve'))) ||
      (apr.entity_type === 'ALLOCATION_PLAN' && params.actor.permissions.includes('logistics.approve'));

    if (!canDecide) {
      throw new AppError(403, 'FORBIDDEN', `Role ${params.actor.roleCode} cannot decide ${apr.entity_type} approvals.`);
    }

    if ((params.decision === 'REJECTED' || params.decision === 'REVISION_REQUESTED') && !params.comment?.trim()) {
      throw new AppError(400, 'COMMENT_REQUIRED', 'A decision comment is required when rejecting or requesting revision.');
    }

    const now = nowIso();
    await db.run(
      'UPDATE approvals SET status = ?, decided_by = ?, decided_at = ?, comment = ? WHERE approval_id = ?',
      params.decision,
      params.actor.userId,
      now,
      params.comment ?? null,
      apr.approval_id
    );

    const corrId = `CORR-${apr.entity_id}`;

    if (apr.entity_type === 'DEMAND_PLAN') {
      const nextStatus = params.decision === 'APPROVED' ? 'APPROVED' : params.decision === 'REJECTED' ? 'REJECTED' : 'REVISED';
      await db.run(
        'UPDATE demand_plans SET status = ?, approved_by = ?, approved_at = ?, revision_reason = ? WHERE demand_plan_id = ?',
        nextStatus,
        params.decision === 'APPROVED' ? params.actor.userId : null,
        params.decision === 'APPROVED' ? now : null,
        params.decision !== 'APPROVED' ? params.comment ?? null : null,
        apr.entity_id
      );
      await recordWorkflowEvent(db, {
        eventType: `DemandPlan${params.decision}`,
        aggregateType: 'DEMAND_PLAN',
        aggregateId: apr.entity_id,
        previousStatus: 'UNDER_REVIEW',
        newStatus: nextStatus,
        correlationId: corrId,
        actorId: params.actor.userId,
        payload: { approvalId: apr.approval_id, comment: params.comment ?? '' },
      });
    } else if (apr.entity_type === 'DEALER_ORDER') {
      const nextStatus = params.decision === 'APPROVED' ? 'APPROVED' : 'REJECTED';
      await db.run(
        'UPDATE dealer_orders_demo SET status = ?, approved_by = ?, approved_at = ? WHERE dealer_order_id = ?',
        nextStatus,
        params.decision === 'APPROVED' ? params.actor.userId : null,
        params.decision === 'APPROVED' ? now : null,
        apr.entity_id
      );
      await recordWorkflowEvent(db, {
        eventType: `DealerOrder${params.decision}`,
        aggregateType: 'DEALER_ORDER',
        aggregateId: apr.entity_id,
        previousStatus: 'SUBMITTED',
        newStatus: nextStatus,
        correlationId: corrId,
        actorId: params.actor.userId,
        payload: { approvalId: apr.approval_id },
      });
    } else if (apr.entity_type === 'PURCHASE_REQUEST') {
      const nextStatus = params.decision === 'APPROVED' ? 'APPROVED' : 'REJECTED';
      await db.run(
        'UPDATE purchase_requests SET status = ?, approved_by = ?, approved_at = ? WHERE pr_id = ?',
        nextStatus,
        params.decision === 'APPROVED' ? params.actor.userId : null,
        params.decision === 'APPROVED' ? now : null,
        apr.entity_id
      );
      await recordWorkflowEvent(db, {
        eventType: `PurchaseRequest${params.decision}`,
        aggregateType: 'PURCHASE_REQUEST',
        aggregateId: apr.entity_id,
        previousStatus: 'SUBMITTED',
        newStatus: nextStatus,
        correlationId: corrId,
        actorId: params.actor.userId,
      });
    } else if (apr.entity_type === 'PURCHASE_ORDER') {
      const nextStatus = params.decision === 'APPROVED' ? 'APPROVED' : params.decision === 'REJECTED' ? 'REJECTED' : 'DRAFT';
      await db.run(
        'UPDATE purchase_orders SET status = ?, approved_by = ?, approved_at = ? WHERE po_id = ?',
        nextStatus,
        params.decision === 'APPROVED' ? params.actor.userId : null,
        params.decision === 'APPROVED' ? now : null,
        apr.entity_id
      );
      await recordWorkflowEvent(db, {
        eventType: `PurchaseOrder${params.decision}`,
        aggregateType: 'PURCHASE_ORDER',
        aggregateId: apr.entity_id,
        previousStatus: 'PENDING_APPROVAL',
        newStatus: nextStatus,
        correlationId: corrId,
        actorId: params.actor.userId,
      });
    } else if (apr.entity_type === 'PRODUCTION_PLAN') {
      const nextStatus = params.decision === 'APPROVED' ? 'APPROVED' : 'DRAFT';
      await db.run(
        'UPDATE production_plans SET status = ?, approved_by = ?, approved_at = ? WHERE production_plan_id = ?',
        nextStatus,
        params.decision === 'APPROVED' ? params.actor.userId : null,
        params.decision === 'APPROVED' ? now : null,
        apr.entity_id
      );
      await recordWorkflowEvent(db, {
        eventType: `ProductionPlan${params.decision}`,
        aggregateType: 'PRODUCTION_PLAN',
        aggregateId: apr.entity_id,
        previousStatus: 'UNDER_REVIEW',
        newStatus: nextStatus,
        correlationId: corrId,
        actorId: params.actor.userId,
      });
    } else if (apr.entity_type === 'STOCK_ADJUSTMENT') {
      const adj = await db.get<{
        adjustment_id: string;
        adjustment_number: string;
        warehouse_id: string;
        item_type: 'PART' | 'FINISHED_GOOD';
        item_id: string;
        qty_delta: number;
        reason: string;
      }>('SELECT * FROM stock_adjustments WHERE adjustment_id = ?', apr.entity_id);
      if (!adj) throw new AppError(404, 'NOT_FOUND', 'Stock adjustment record missing.');

      if (params.decision === 'APPROVED') {
        const bal = await db.get<{ balance_id: string; on_hand: number; version: number }>(
          'SELECT * FROM inventory_balances WHERE warehouse_id = ? AND item_type = ? AND item_id = ?',
          adj.warehouse_id,
          adj.item_type,
          adj.item_id
        );
        if (!bal) throw new AppError(404, 'NOT_FOUND', 'Inventory balance not found.');
        const newOnHand = Number(bal.on_hand) + Number(adj.qty_delta);
        if (newOnHand < 0) {
          throw new AppError(409, 'NEGATIVE_STOCK', 'Stock adjustment would result in negative on-hand balance.');
        }
        const movId = newId('MOV');
        const movNum = await nextDocNumber(db, 'inventory_movements', 'movement_number', 'MOV');
        const upd = await db.run(
          'UPDATE inventory_balances SET on_hand = ?, version = version + 1, updated_at = ? WHERE balance_id = ? AND version = ?',
          newOnHand,
          now,
          bal.balance_id,
          bal.version
        );
        if (upd.changes === 0) {
          throw new AppError(409, 'CONCURRENCY_CONFLICT', 'Inventory balance changed concurrently; retry stock adjustment approval.');
        }
        await db.run(
          `INSERT INTO inventory_movements (movement_id, movement_number, warehouse_id, item_type, item_id, movement_type, qty_delta, balance_after, source_entity_type, source_entity_id, source_document_number, reversal_of_movement_id, reason, actor_id, occurred_at, idempotency_key)
           VALUES (?, ?, ?, ?, ?, 'ADJUSTMENT', ?, ?, 'STOCK_ADJUSTMENT', ?, ?, NULL, ?, ?, ?, NULL)`,
          movId,
          movNum,
          adj.warehouse_id,
          adj.item_type,
          adj.item_id,
          adj.qty_delta,
          newOnHand,
          adj.adjustment_id,
          adj.adjustment_number,
          adj.reason,
          params.actor.userId,
          now
        );

        await db.run(
          "UPDATE stock_adjustments SET status = 'APPROVED', approved_by = ?, movement_id = ?, decided_at = ? WHERE adjustment_id = ?",
          params.actor.userId,
          movId,
          now,
          adj.adjustment_id
        );
      } else {
        await db.run(
          "UPDATE stock_adjustments SET status = 'REJECTED', approved_by = ?, decided_at = ? WHERE adjustment_id = ?",
          params.actor.userId,
          now,
          adj.adjustment_id
        );
      }
    } else if (apr.entity_type === 'STOCK_TRANSFER') {
      const nextStatus = params.decision === 'APPROVED' ? 'APPROVED' : 'REJECTED';
      await db.run(
        'UPDATE stock_transfers SET status = ?, approved_by = ?, approved_at = ? WHERE transfer_id = ?',
        nextStatus,
        params.actor.userId,
        now,
        apr.entity_id
      );
      await recordWorkflowEvent(db, {
        eventType: `StockTransfer${params.decision}`,
        aggregateType: 'STOCK_TRANSFER',
        aggregateId: apr.entity_id,
        previousStatus: 'REQUESTED',
        newStatus: nextStatus,
        correlationId: corrId,
        actorId: params.actor.userId,
      });
    } else if (apr.entity_type === 'DEALER_STOCK_SWAP') {
      const nextStatus = params.decision === 'APPROVED' ? 'APPROVED' : params.decision === 'REJECTED' ? 'REJECTED' : 'DRAFT';
      await db.run(
        'UPDATE dealer_stock_swaps SET status = ?, approved_by = ?, approved_at = ? WHERE swap_id = ?',
        nextStatus,
        params.decision === 'APPROVED' ? params.actor.userId : null,
        params.decision === 'APPROVED' ? now : null,
        apr.entity_id
      );
      await recordWorkflowEvent(db, {
        eventType: `DealerStockSwap${params.decision}`,
        aggregateType: 'DEALER_STOCK_SWAP',
        aggregateId: apr.entity_id,
        previousStatus: 'PROPOSED',
        newStatus: nextStatus,
        correlationId: corrId,
        actorId: params.actor.userId,
      });
    } else if (apr.entity_type === 'ALLOCATION_PLAN') {
      const alloc = await db.get<{ allocation_id: string; reservation_id: string | null; status: string }>(
        'SELECT * FROM allocation_plans WHERE allocation_id = ?',
        apr.entity_id
      );
      if (!alloc) throw new AppError(404, 'NOT_FOUND', 'Allocation plan not found.');
      if (params.decision === 'APPROVED') {
        const nextStatus = alloc.reservation_id ? 'RESERVED' : 'APPROVED';
        await db.run(
          'UPDATE allocation_plans SET status = ?, approved_by = ?, approved_at = ? WHERE allocation_id = ?',
          nextStatus,
          params.actor.userId,
          now,
          apr.entity_id
        );
      } else {
        if (alloc.reservation_id) {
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
            await db.run(
              "UPDATE inventory_reservations SET released_qty = reserved_qty, status = 'RELEASED' WHERE reservation_id = ?",
              resRow.reservation_id
            );
          }
        }
        await db.run(
          "UPDATE allocation_plans SET status = 'REJECTED', approved_by = ?, approved_at = ? WHERE allocation_id = ?",
          params.actor.userId,
          now,
          apr.entity_id
        );
      }
      await recordWorkflowEvent(db, {
        eventType: `AllocationPlan${params.decision}`,
        aggregateType: 'ALLOCATION_PLAN',
        aggregateId: apr.entity_id,
        previousStatus: alloc.status,
        newStatus: params.decision === 'APPROVED' ? 'RESERVED' : 'REJECTED',
        correlationId: corrId,
        actorId: params.actor.userId,
      });
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: `APPROVAL_${params.decision}`,
      entityType: apr.entity_type,
      entityId: apr.entity_id,
      before: { status: 'PENDING' },
      after: { status: params.decision, comment: params.comment ?? null },
      reason: params.comment,
      requestId: params.requestId,
      correlationId: corrId,
    });

    await createNotification(db, {
      recipientUserId: apr.submitted_by,
      title: `${apr.entity_number} ${params.decision}`,
      message: `${apr.entity_type} ${apr.entity_number} was ${params.decision.toLowerCase()} by ${params.actor.displayName}.`,
      targetRoute: '/app/approvals',
      entityType: apr.entity_type,
      entityId: apr.entity_id,
    });

    return db.get('SELECT * FROM approvals WHERE approval_id = ?', apr.approval_id);
  });
}

export async function listApprovalsScoped(db: DbClient, actor: AuthUser, scope?: string) {
  const allowedTypes = getAllowedApprovalEntityTypes(actor);
  const showAll = scope === 'all' && (actor.permissions.includes('approvals.decide') || actor.permissions.includes('audit.read'));
  const rows = await db.all<{ entity_type: string; submitted_by: string }>(
    `SELECT a.*, su.display_name as submitted_by_name, du.display_name as decided_by_name
     FROM approvals a
     LEFT JOIN users su ON su.user_id = a.submitted_by
     LEFT JOIN users du ON du.user_id = a.decided_by
     ORDER BY CASE a.status WHEN 'PENDING' THEN 0 ELSE 1 END, a.submitted_at DESC`
  );

  if (showAll) return rows;
  return rows.filter((r) => allowedTypes.includes(r.entity_type) || r.submitted_by === actor.userId);
}

export async function getWorkflowTraceability(db: DbClient, entityType: string, entityId: string) {
  const normType = entityType.trim().toUpperCase();
  const events = await db.all(
    `SELECT w.*, u.display_name as actor_name
     FROM workflow_events w
     LEFT JOIN users u ON u.user_id = w.actor_id
     WHERE w.aggregate_type = ? AND w.aggregate_id = ?
     ORDER BY w.occurred_at ASC`,
    normType,
    entityId
  );
  const approvals = await db.all(
    `SELECT a.*, su.display_name as submitted_by_name, du.display_name as decided_by_name
     FROM approvals a
     LEFT JOIN users su ON su.user_id = a.submitted_by
     LEFT JOIN users du ON du.user_id = a.decided_by
     WHERE a.entity_type = ? AND a.entity_id = ?
     ORDER BY a.submitted_at ASC`,
    normType,
    entityId
  );
  const auditLogs = await db.all(
    `SELECT audit_id, actor_id, actor_email, action, entity_type, entity_id, reason, request_id, occurred_at
     FROM audit_logs
     WHERE entity_type = ? AND entity_id = ?
     ORDER BY occurred_at ASC`,
    normType,
    entityId
  );

  const relatedLinks: { entityType: string; entityId: string; reference: string; status: string; route: string }[] = [];
  if (normType === 'DEMAND_PLAN') {
    const pps = await db.all<{ production_plan_id: string; plan_number: string; status: string }>(
      'SELECT production_plan_id, plan_number, status FROM production_plans WHERE demand_plan_id = ?',
      entityId
    );
    for (const p of pps) {
      relatedLinks.push({
        entityType: 'PRODUCTION_PLAN',
        entityId: p.production_plan_id,
        reference: p.plan_number,
        status: p.status,
        route: `/app/production/plans/${p.production_plan_id}`,
      });
    }
  } else if (normType === 'PRODUCTION_PLAN') {
    const pp = await db.get<{ demand_plan_id: string }>(
      'SELECT demand_plan_id FROM production_plans WHERE production_plan_id = ?',
      entityId
    );
    if (pp) {
      const dp = await db.get<{ demand_plan_id: string; plan_number: string; status: string }>(
        'SELECT demand_plan_id, plan_number, status FROM demand_plans WHERE demand_plan_id = ?',
        pp.demand_plan_id
      );
      if (dp) {
        relatedLinks.push({
          entityType: 'DEMAND_PLAN',
          entityId: dp.demand_plan_id,
          reference: dp.plan_number,
          status: dp.status,
          route: `/app/demand/plans/${dp.demand_plan_id}`,
        });
      }
    }
    const mrps = await db.all<{ mrp_run_id: string; run_number: string; status: string }>(
      'SELECT mrp_run_id, run_number, status FROM mrp_runs WHERE production_plan_id = ?',
      entityId
    );
    for (const m of mrps) {
      relatedLinks.push({
        entityType: 'MRP_RUN',
        entityId: m.mrp_run_id,
        reference: m.run_number,
        status: m.status,
        route: `/app/production/mrp-runs/${m.mrp_run_id}`,
      });
    }
  } else if (normType === 'PRODUCTION_ORDER') {
    const po = await db.get<{ production_plan_id: string; mrp_run_id: string }>(
      'SELECT production_plan_id, mrp_run_id FROM production_orders WHERE production_order_id = ?',
      entityId
    );
    if (po) {
      relatedLinks.push({
        entityType: 'PRODUCTION_PLAN',
        entityId: po.production_plan_id,
        reference: po.production_plan_id,
        status: 'LINKED',
        route: `/app/production/plans/${po.production_plan_id}`,
      });
    }
    const refs = await db.all<{ fg_receipt_ref_id: string; reference_number: string; status: string }>(
      'SELECT fg_receipt_ref_id, reference_number, status FROM fg_receipt_references WHERE production_order_id = ?',
      entityId
    );
    for (const r of refs) {
      relatedLinks.push({
        entityType: 'FG_RECEIPT_REF',
        entityId: r.fg_receipt_ref_id,
        reference: r.reference_number,
        status: r.status,
        route: '/app/inventory/receipts',
      });
    }
  } else if (normType === 'PURCHASE_ORDER') {
    const grns = await db.all<{ grn_id: string; grn_number: string }>(
      "SELECT grn_id, grn_number FROM goods_receipts WHERE source_type = 'SUPPLIER_PO' AND source_id = ?",
      entityId
    );
    for (const g of grns) {
      relatedLinks.push({
        entityType: 'GOODS_RECEIPT',
        entityId: g.grn_id,
        reference: g.grn_number,
        status: 'POSTED',
        route: '/app/inventory/receipts',
      });
    }
  } else if (normType === 'SHIPMENT') {
    const shp = await db.get<{ allocation_id: string }>(
      'SELECT allocation_id FROM shipments_demo WHERE shipment_id = ?',
      entityId
    );
    if (shp) {
      relatedLinks.push({
        entityType: 'ALLOCATION_PLAN',
        entityId: shp.allocation_id,
        reference: shp.allocation_id,
        status: 'LINKED',
        route: '/app/logistics/allocations',
      });
    }
  }

  return { entityType: normType, entityId, events, approvals, auditLogs, relatedLinks };
}

