import type { DatabaseSync } from 'node:sqlite';
import { AppError, newId, nextDocNumber, nowIso } from './helpers.ts';
import type { AuthUser } from './authService.ts';
import { withTransaction } from '../db/connection.ts';

export function recordAuditLog(
  db: DatabaseSync,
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
): string {
  const auditId = newId('AUD');
  db.prepare(
    `INSERT INTO audit_logs (audit_id, actor_id, actor_email, action, entity_type, entity_id, before_json, after_json, reason, request_id, correlation_id, occurred_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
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

export function recordWorkflowEvent(
  db: DatabaseSync,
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
): string {
  const eventId = newId('WEVT');
  db.prepare(
    `INSERT INTO workflow_events (event_id, event_type, aggregate_type, aggregate_id, previous_status, new_status, correlation_id, actor_id, occurred_at, schema_version, payload_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
  ).run(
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

export function createNotification(
  db: DatabaseSync,
  params: {
    recipientUserId: string;
    title: string;
    message: string;
    targetRoute: string;
    entityType: string;
    entityId: string;
  }
): void {
  db.prepare(
    `INSERT INTO notifications (notification_id, recipient_user_id, title, message, target_route, entity_type, entity_id, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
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

export function notifyRole(
  db: DatabaseSync,
  roleCode: string,
  params: { title: string; message: string; targetRoute: string; entityType: string; entityId: string }
): void {
  const users = db
    .prepare(
      `SELECT u.user_id FROM users u JOIN roles r ON r.role_id = u.role_id WHERE r.role_code = ? AND u.status = 'ACTIVE'`
    )
    .all(roleCode) as { user_id: string }[];
  for (const u of users) {
    createNotification(db, { recipientUserId: u.user_id, ...params });
  }
}

export function createApprovalRequest(
  db: DatabaseSync,
  params: {
    entityType: string;
    entityId: string;
    entityNumber: string;
    requiredRoleCode: string;
    submittedBy: string;
    comment?: string;
  }
): string {
  const existing = db
    .prepare("SELECT approval_id FROM approvals WHERE entity_type = ? AND entity_id = ? AND status = 'PENDING'")
    .get(params.entityType, params.entityId) as { approval_id: string } | undefined;
  if (existing) return existing.approval_id;

  const approvalId = newId('APR');
  db.prepare(
    `INSERT INTO approvals (approval_id, entity_type, entity_id, entity_number, required_role_code, status, submitted_by, submitted_at, comment)
     VALUES (?, ?, ?, ?, ?, 'PENDING', ?, ?, ?)`
  ).run(
    approvalId,
    params.entityType,
    params.entityId,
    params.entityNumber,
    params.requiredRoleCode,
    params.submittedBy,
    nowIso(),
    params.comment ?? null
  );

  notifyRole(db, 'SYSTEM_ADMIN', {
    title: `Approval Required: ${params.entityNumber}`,
    message: `${params.entityType} ${params.entityNumber} submitted for review.`,
    targetRoute: '/app/approvals',
    entityType: params.entityType,
    entityId: params.entityId,
  });

  return approvalId;
}

export function decideApproval(
  db: DatabaseSync,
  params: {
    approvalId: string;
    decision: 'APPROVED' | 'REJECTED' | 'REVISION_REQUESTED';
    comment?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, () => {
    const apr = db
      .prepare('SELECT * FROM approvals WHERE approval_id = ?')
      .get(params.approvalId) as
      | {
          approval_id: string;
          entity_type: string;
          entity_id: string;
          entity_number: string;
          required_role_code: string;
          status: string;
          submitted_by: string;
        }
      | undefined;

    if (!apr) {
      throw new AppError(404, 'NOT_FOUND', 'Approval record not found.');
    }
    if (apr.status !== 'PENDING') {
      throw new AppError(409, 'INVALID_STATE', `Approval ${apr.approval_id} has already been decided (${apr.status}).`);
    }

    const wfSetting = db
      .prepare('SELECT prevent_self_approval FROM workflow_settings WHERE entity_type = ?')
      .get(apr.entity_type) as { prevent_self_approval: number } | undefined;
    const preventSelf = wfSetting ? wfSetting.prevent_self_approval === 1 : true;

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
      (apr.entity_type === 'STOCK_ADJUSTMENT' && params.actor.permissions.includes('inventory.approve')) ||
      (apr.entity_type === 'ALLOCATION_PLAN' && params.actor.permissions.includes('logistics.approve'));

    if (!canDecide) {
      throw new AppError(403, 'FORBIDDEN', `Role ${params.actor.roleCode} cannot decide ${apr.entity_type} approvals.`);
    }

    if ((params.decision === 'REJECTED' || params.decision === 'REVISION_REQUESTED') && !params.comment?.trim()) {
      throw new AppError(400, 'COMMENT_REQUIRED', 'A decision comment is required when rejecting or requesting revision.');
    }

    const now = nowIso();
    db.prepare(
      'UPDATE approvals SET status = ?, decided_by = ?, decided_at = ?, comment = ? WHERE approval_id = ?'
    ).run(params.decision, params.actor.userId, now, params.comment ?? null, apr.approval_id);

    const corrId = `CORR-${apr.entity_id}`;

    // Propagate status to target entity
    if (apr.entity_type === 'DEMAND_PLAN') {
      const nextStatus = params.decision === 'APPROVED' ? 'APPROVED' : params.decision === 'REJECTED' ? 'REJECTED' : 'REVISED';
      db.prepare('UPDATE demand_plans SET status = ?, approved_by = ?, approved_at = ?, revision_reason = ? WHERE demand_plan_id = ?').run(
        nextStatus,
        params.decision === 'APPROVED' ? params.actor.userId : null,
        params.decision === 'APPROVED' ? now : null,
        params.decision !== 'APPROVED' ? params.comment ?? null : null,
        apr.entity_id
      );
      recordWorkflowEvent(db, {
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
      db.prepare('UPDATE dealer_orders_demo SET status = ?, approved_by = ?, approved_at = ? WHERE dealer_order_id = ?').run(
        nextStatus,
        params.decision === 'APPROVED' ? params.actor.userId : null,
        params.decision === 'APPROVED' ? now : null,
        apr.entity_id
      );
      recordWorkflowEvent(db, {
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
      db.prepare('UPDATE purchase_requests SET status = ?, approved_by = ?, approved_at = ? WHERE pr_id = ?').run(
        nextStatus,
        params.decision === 'APPROVED' ? params.actor.userId : null,
        params.decision === 'APPROVED' ? now : null,
        apr.entity_id
      );
      recordWorkflowEvent(db, {
        eventType: `PurchaseRequest${params.decision}`,
        aggregateType: 'PURCHASE_REQUEST',
        aggregateId: apr.entity_id,
        previousStatus: 'SUBMITTED',
        newStatus: nextStatus,
        correlationId: corrId,
        actorId: params.actor.userId,
      });
    } else if (apr.entity_type === 'PURCHASE_ORDER') {
      const nextStatus = params.decision === 'APPROVED' ? 'APPROVED' : 'DRAFT';
      db.prepare('UPDATE purchase_orders SET status = ?, approved_by = ?, approved_at = ? WHERE po_id = ?').run(
        nextStatus,
        params.decision === 'APPROVED' ? params.actor.userId : null,
        params.decision === 'APPROVED' ? now : null,
        apr.entity_id
      );
      recordWorkflowEvent(db, {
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
      db.prepare('UPDATE production_plans SET status = ?, approved_by = ?, approved_at = ? WHERE production_plan_id = ?').run(
        nextStatus,
        params.decision === 'APPROVED' ? params.actor.userId : null,
        params.decision === 'APPROVED' ? now : null,
        apr.entity_id
      );
      recordWorkflowEvent(db, {
        eventType: `ProductionPlan${params.decision}`,
        aggregateType: 'PRODUCTION_PLAN',
        aggregateId: apr.entity_id,
        previousStatus: 'UNDER_REVIEW',
        newStatus: nextStatus,
        correlationId: corrId,
        actorId: params.actor.userId,
      });
    } else if (apr.entity_type === 'STOCK_ADJUSTMENT') {
      const adj = db.prepare('SELECT * FROM stock_adjustments WHERE adjustment_id = ?').get(apr.entity_id) as
        | {
            adjustment_id: string;
            adjustment_number: string;
            warehouse_id: string;
            item_type: 'PART' | 'FINISHED_GOOD';
            item_id: string;
            qty_delta: number;
            reason: string;
          }
        | undefined;
      if (!adj) throw new AppError(404, 'NOT_FOUND', 'Stock adjustment record missing.');

      if (params.decision === 'APPROVED') {
        const bal = db
          .prepare('SELECT * FROM inventory_balances WHERE warehouse_id = ? AND item_type = ? AND item_id = ?')
          .get(adj.warehouse_id, adj.item_type, adj.item_id) as
          | { balance_id: string; on_hand: number; version: number }
          | undefined;
        if (!bal) throw new AppError(404, 'NOT_FOUND', 'Inventory balance not found.');
        const newOnHand = bal.on_hand + adj.qty_delta;
        if (newOnHand < 0) {
          throw new AppError(409, 'NEGATIVE_STOCK', 'Stock adjustment would result in negative on-hand balance.');
        }
        const movId = newId('MOV');
        const movNum = nextDocNumber(db, 'inventory_movements', 'movement_number', 'MOV');
        db.prepare('UPDATE inventory_balances SET on_hand = ?, version = version + 1, updated_at = ? WHERE balance_id = ? AND version = ?').run(
          newOnHand,
          now,
          bal.balance_id,
          bal.version
        );
        db.prepare(
          `INSERT INTO inventory_movements (movement_id, movement_number, warehouse_id, item_type, item_id, movement_type, qty_delta, balance_after, source_entity_type, source_entity_id, source_document_number, reversal_of_movement_id, reason, actor_id, occurred_at, idempotency_key)
           VALUES (?, ?, ?, ?, ?, 'ADJUSTMENT', ?, ?, 'STOCK_ADJUSTMENT', ?, ?, NULL, ?, ?, ?, NULL)`
        ).run(movId, movNum, adj.warehouse_id, adj.item_type, adj.item_id, adj.qty_delta, newOnHand, adj.adjustment_id, adj.adjustment_number, adj.reason, params.actor.userId, now);

        db.prepare("UPDATE stock_adjustments SET status = 'APPROVED', approved_by = ?, movement_id = ?, decided_at = ? WHERE adjustment_id = ?").run(
          params.actor.userId,
          movId,
          now,
          adj.adjustment_id
        );
      } else {
        db.prepare("UPDATE stock_adjustments SET status = 'REJECTED', approved_by = ?, decided_at = ? WHERE adjustment_id = ?").run(
          params.actor.userId,
          now,
          adj.adjustment_id
        );
      }
    }

    recordAuditLog(db, {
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

    createNotification(db, {
      recipientUserId: apr.submitted_by,
      title: `${apr.entity_number} ${params.decision}`,
      message: `${apr.entity_type} ${apr.entity_number} was ${params.decision.toLowerCase()} by ${params.actor.displayName}.`,
      targetRoute: '/app/approvals',
      entityType: apr.entity_type,
      entityId: apr.entity_id,
    });

    return db.prepare('SELECT * FROM approvals WHERE approval_id = ?').get(apr.approval_id);
  });
}
