import type { DatabaseSync } from 'node:sqlite';
import type { AuthUser } from './authService.ts';
import { AppError, newId, nextDocNumber, nowIso } from './helpers.ts';
import { createApprovalRequest, createNotification, notifyRole, recordAuditLog, recordWorkflowEvent } from './workflowService.ts';
import { withTransaction } from '../db/connection.ts';

export function listSuppliers(db: DatabaseSync) {
  const suppliers = db
    .prepare(
      `SELECT s.*, r.region_code, r.region_name
       FROM suppliers_demo s
       JOIN regions r ON r.region_id = s.region_id
       ORDER BY s.supplier_code ASC`
    )
    .all() as (Record<string, unknown> & { supplier_id: string })[];

  const parts = db
    .prepare(
      `SELECT sp.supplier_id, sp.part_id, sp.lead_time_days, sp.is_eligible, p.part_code, p.part_name
       FROM supplier_parts_demo sp
       JOIN parts_demo p ON p.part_id = sp.part_id`
    )
    .all() as (Record<string, unknown> & { supplier_id: string })[];

  const aggregates = db
    .prepare('SELECT * FROM public_supplier_aggregates ORDER BY fiscal_year DESC')
    .all();

  return {
    suppliers: suppliers.map((s) => ({ ...s, parts: parts.filter((p) => p.supplier_id === s.supplier_id) })),
    publicAggregates: aggregates,
  };
}

export function getSupplierDetail(db: DatabaseSync, supplierId: string) {
  const supplier = db
    .prepare(
      `SELECT s.*, r.region_code, r.region_name
       FROM suppliers_demo s
       JOIN regions r ON r.region_id = s.region_id
       WHERE s.supplier_id = ?`
    )
    .get(supplierId);
  if (!supplier) throw new AppError(404, 'NOT_FOUND', 'Supplier not found.');
  const parts = db
    .prepare(
      `SELECT sp.*, p.part_code, p.part_name, p.category
       FROM supplier_parts_demo sp
       JOIN parts_demo p ON p.part_id = sp.part_id
       WHERE sp.supplier_id = ?`
    )
    .all(supplierId);
  const assessments = db
    .prepare('SELECT * FROM supplier_assessments WHERE supplier_id = ? ORDER BY created_at DESC')
    .all(supplierId);
  const correctiveActions = db
    .prepare('SELECT * FROM corrective_actions WHERE supplier_id = ? ORDER BY created_at DESC')
    .all(supplierId);
  const purchaseOrders = db
    .prepare('SELECT * FROM purchase_orders WHERE supplier_id = ? ORDER BY created_at DESC')
    .all(supplierId);
  return { ...supplier, parts, assessments, correctiveActions, purchaseOrders };
}

export function listAssessments(db: DatabaseSync) {
  const assessments = db
    .prepare(
      `SELECT a.*, s.supplier_code, s.supplier_name
       FROM supplier_assessments a
       JOIN suppliers_demo s ON s.supplier_id = a.supplier_id
       ORDER BY a.created_at DESC`
    )
    .all() as (Record<string, unknown> & { assessment_id: string })[];

  const items = db.prepare('SELECT * FROM supplier_assessment_items').all() as (Record<string, unknown> & { assessment_id: string })[];
  return assessments.map((a) => ({ ...a, items: items.filter((i) => i.assessment_id === a.assessment_id) }));
}

export function createAssessment(
  db: DatabaseSync,
  params: {
    supplierId: string;
    assessmentPeriod: string;
    notes?: string;
    items: { rubricCategory: string; score: number; finding?: string; hasFinding?: boolean; evidenceReference?: string }[];
    submitImmediately?: boolean;
    actor: AuthUser;
    requestId: string;
  }
) {
  if (!params.items?.length) throw new AppError(400, 'VALIDATION_ERROR', 'Assessment requires at least one rubric item.');
  return withTransaction(db, () => {
    const sup = db.prepare('SELECT supplier_id FROM suppliers_demo WHERE supplier_id = ?').get(params.supplierId);
    if (!sup) throw new AppError(404, 'NOT_FOUND', 'Supplier not found.');
    const avgScore = Number(
      (params.items.reduce((sum, item) => sum + Number(item.score), 0) / params.items.length).toFixed(1)
    );
    const assessmentId = newId('ASM');
    const assessmentNumber = nextDocNumber(db, 'supplier_assessments', 'assessment_number', 'ASM');
    const status = params.submitImmediately ? 'SUBMITTED' : 'DRAFT';
    const now = nowIso();

    db.prepare(
      `INSERT INTO supplier_assessments (assessment_id, assessment_number, supplier_id, assessment_period, rubric_version, total_score, status, assessor_id, notes, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, 'SDB25_RUBRIC_V1', ?, ?, ?, ?, ?, 'SYNTHETIC', 1)`
    ).run(assessmentId, assessmentNumber, params.supplierId, params.assessmentPeriod, avgScore, status, params.actor.userId, params.notes ?? '', now);

    const insItem = db.prepare(
      'INSERT INTO supplier_assessment_items (item_id, assessment_id, rubric_category, score, finding, has_finding, evidence_reference) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const item of params.items) {
      if (item.score < 0 || item.score > 100) throw new AppError(400, 'VALIDATION_ERROR', 'Rubric score must be 0..100.');
      insItem.run(
        newId('ASMI'),
        assessmentId,
        item.rubricCategory,
        item.score,
        item.finding ?? '',
        item.hasFinding ? 1 : 0,
        item.evidenceReference ?? ''
      );
    }

    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'SUPPLIER_ASSESSMENT_CREATED',
      entityType: 'SUPPLIER_ASSESSMENT',
      entityId: assessmentId,
      after: { assessmentNumber, status, totalScore: avgScore },
      requestId: params.requestId,
    });

    return listAssessments(db).find((a) => a.assessment_id === assessmentId);
  });
}

export function reviewAssessment(
  db: DatabaseSync,
  params: { assessmentId: string; status: 'REVIEWED' | 'REVISION_REQUESTED'; notes?: string; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, () => {
    const asm = db.prepare('SELECT * FROM supplier_assessments WHERE assessment_id = ?').get(params.assessmentId) as
      | { assessment_id: string; status: string }
      | undefined;
    if (!asm) throw new AppError(404, 'NOT_FOUND', 'Supplier assessment not found.');
    db.prepare('UPDATE supplier_assessments SET status = ?, reviewer_id = ?, reviewed_at = ?, notes = COALESCE(?, notes) WHERE assessment_id = ?').run(
      params.status,
      params.actor.userId,
      nowIso(),
      params.notes ?? null,
      asm.assessment_id
    );
    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: `ASSESSMENT_${params.status}`,
      entityType: 'SUPPLIER_ASSESSMENT',
      entityId: asm.assessment_id,
      before: { status: asm.status },
      after: { status: params.status },
      requestId: params.requestId,
    });
    return listAssessments(db).find((a) => a.assessment_id === asm.assessment_id);
  });
}

export function listCorrectiveActions(db: DatabaseSync, supplierIdScope?: string | null) {
  const where = supplierIdScope ? 'WHERE c.supplier_id = ?' : '';
  const args = supplierIdScope ? [supplierIdScope] : [];
  return db
    .prepare(
      `SELECT c.*, s.supplier_code, s.supplier_name, a.assessment_number
       FROM corrective_actions c
       JOIN suppliers_demo s ON s.supplier_id = c.supplier_id
       JOIN supplier_assessments a ON a.assessment_id = c.assessment_id
       ${where}
       ORDER BY c.created_at DESC`
    )
    .all(...args);
}

export function createCorrectiveAction(
  db: DatabaseSync,
  params: { assessmentId: string; title: string; description: string; dueDate: string; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, () => {
    const asm = db.prepare('SELECT * FROM supplier_assessments WHERE assessment_id = ?').get(params.assessmentId) as
      | { assessment_id: string; supplier_id: string }
      | undefined;
    if (!asm) throw new AppError(404, 'NOT_FOUND', 'Assessment not found.');

    const supUser = db
      .prepare("SELECT user_id FROM users WHERE supplier_id = ? AND status = 'ACTIVE' LIMIT 1")
      .get(asm.supplier_id) as { user_id: string } | undefined;

    const actionId = newId('CAR');
    const actionNumber = nextDocNumber(db, 'corrective_actions', 'action_number', 'CAR');
    const now = nowIso();

    db.prepare(
      `INSERT INTO corrective_actions (action_id, action_number, assessment_id, supplier_id, title, description, owner_id, due_date, status, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ASSIGNED', ?, 'SYNTHETIC', 1)`
    ).run(actionId, actionNumber, asm.assessment_id, asm.supplier_id, params.title.trim(), params.description.trim(), supUser?.user_id ?? params.actor.userId, params.dueDate, now);

    if (supUser) {
      createNotification(db, {
        recipientUserId: supUser.user_id,
        title: `New Corrective Action Assigned: ${actionNumber}`,
        message: params.title.trim(),
        targetRoute: `/supplier/corrective-actions/${actionId}`,
        entityType: 'CORRECTIVE_ACTION',
        entityId: actionId,
      });
    }

    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'CORRECTIVE_ACTION_CREATED',
      entityType: 'CORRECTIVE_ACTION',
      entityId: actionId,
      after: { actionNumber, supplierId: asm.supplier_id },
      requestId: params.requestId,
    });

    return db.prepare('SELECT * FROM corrective_actions WHERE action_id = ?').get(actionId);
  });
}

export function submitSupplierCorrectiveActionResponse(
  db: DatabaseSync,
  params: { actionId: string; responseText: string; evidenceReference: string; actor: AuthUser; requestId: string }
) {
  if (!params.responseText?.trim()) throw new AppError(400, 'VALIDATION_ERROR', 'Supplier response text is required.');
  return withTransaction(db, () => {
    const car = db.prepare('SELECT * FROM corrective_actions WHERE action_id = ?').get(params.actionId) as
      | { action_id: string; action_number: string; supplier_id: string; status: string }
      | undefined;
    if (!car) throw new AppError(404, 'NOT_FOUND', 'Corrective action not found.');
    if (car.supplier_id !== params.actor.supplierId) {
      throw new AppError(403, 'SUPPLIER_SCOPE_VIOLATION', 'Access denied: corrective action belongs to another supplier.');
    }
    if (!['OPEN', 'ASSIGNED', 'REJECTED'].includes(car.status)) {
      throw new AppError(409, 'INVALID_STATE', `Cannot submit response in status ${car.status}.`);
    }

    const now = nowIso();
    db.prepare(
      "UPDATE corrective_actions SET status = 'SUBMITTED', supplier_response = ?, evidence_reference = ?, submitted_at = ? WHERE action_id = ?"
    ).run(params.responseText.trim(), params.evidenceReference?.trim() || 'PORTAL-UPLOAD', now, car.action_id);

    notifyRole(db, 'PROCUREMENT_OFFICER', {
      title: `CAR Response Submitted: ${car.action_number}`,
      message: `Supplier submitted corrective action evidence for verification.`,
      targetRoute: '/app/procurement/corrective-actions',
      entityType: 'CORRECTIVE_ACTION',
      entityId: car.action_id,
    });

    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'CAR_SUPPLIER_SUBMITTED',
      entityType: 'CORRECTIVE_ACTION',
      entityId: car.action_id,
      before: { status: car.status },
      after: { status: 'SUBMITTED', evidenceReference: params.evidenceReference },
      requestId: params.requestId,
    });

    return db.prepare('SELECT * FROM corrective_actions WHERE action_id = ?').get(car.action_id);
  });
}

export function verifyCorrectiveAction(
  db: DatabaseSync,
  params: { actionId: string; decision: 'CLOSED' | 'REJECTED'; closureNotes: string; actor: AuthUser; requestId: string }
) {
  if (!params.closureNotes?.trim()) throw new AppError(400, 'VALIDATION_ERROR', 'Verification/closure notes are required.');
  return withTransaction(db, () => {
    const car = db.prepare('SELECT * FROM corrective_actions WHERE action_id = ?').get(params.actionId) as
      | { action_id: string; status: string }
      | undefined;
    if (!car) throw new AppError(404, 'NOT_FOUND', 'Corrective action not found.');
    if (car.status !== 'SUBMITTED' && car.status !== 'UNDER_REVIEW') {
      throw new AppError(409, 'INVALID_STATE', 'Only SUBMITTED corrective actions can be verified or rejected.');
    }
    const now = nowIso();
    db.prepare('UPDATE corrective_actions SET status = ?, reviewer_id = ?, closure_notes = ?, closed_at = ? WHERE action_id = ?').run(
      params.decision,
      params.actor.userId,
      params.closureNotes.trim(),
      params.decision === 'CLOSED' ? now : null,
      car.action_id
    );
    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: `CAR_${params.decision}`,
      entityType: 'CORRECTIVE_ACTION',
      entityId: car.action_id,
      before: { status: car.status },
      after: { status: params.decision },
      reason: params.closureNotes,
      requestId: params.requestId,
    });
    return db.prepare('SELECT * FROM corrective_actions WHERE action_id = ?').get(car.action_id);
  });
}

export function listPurchaseRequests(db: DatabaseSync) {
  const prs = db.prepare('SELECT * FROM purchase_requests ORDER BY requested_at DESC').all() as (Record<string, unknown> & {
    pr_id: string;
  })[];
  const lines = db
    .prepare(
      `SELECT l.*, p.part_code, p.part_name, w.warehouse_code, w.warehouse_name
       FROM purchase_request_lines l
       JOIN parts_demo p ON p.part_id = l.part_id
       JOIN warehouses_demo w ON w.warehouse_id = l.warehouse_id`
    )
    .all() as (Record<string, unknown> & { pr_id: string })[];
  return prs.map((pr) => ({ ...pr, lines: lines.filter((l) => l.pr_id === pr.pr_id) }));
}

export function createPurchaseRequest(
  db: DatabaseSync,
  params: {
    sourceType: 'MRP_SHORTAGE' | 'MANUAL';
    sourceMrpRunId?: string | null;
    notes?: string;
    submitImmediately?: boolean;
    lines: { partId: string; warehouseId: string; materialRequirementId?: string | null; quantity: number; needByDate: string }[];
    actor: AuthUser;
    requestId: string;
  }
) {
  if (!params.lines?.length) throw new AppError(400, 'VALIDATION_ERROR', 'Purchase request needs at least one line.');
  return withTransaction(db, () => {
    const prId = newId('PR');
    const prNumber = nextDocNumber(db, 'purchase_requests', 'pr_number', 'PR');
    const now = nowIso();
    const status = params.submitImmediately ? 'SUBMITTED' : 'DRAFT';

    db.prepare(
      `INSERT INTO purchase_requests (pr_id, pr_number, source_type, source_mrp_run_id, status, requested_by, requested_at, notes, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'SYNTHETIC', 1)`
    ).run(prId, prNumber, params.sourceType, params.sourceMrpRunId ?? null, status, params.actor.userId, now, params.notes ?? '');

    const insLine = db.prepare(
      `INSERT INTO purchase_request_lines (pr_line_id, pr_id, part_id, warehouse_id, material_requirement_id, quantity, unit, need_by_date)
       VALUES (?, ?, ?, ?, ?, ?, 'units', ?)`
    );
    for (const l of params.lines) {
      if (l.quantity <= 0) throw new AppError(400, 'VALIDATION_ERROR', 'PR quantity must be positive.');
      insLine.run(newId('PRL'), prId, l.partId, l.warehouseId, l.materialRequirementId ?? null, l.quantity, l.needByDate);
      if (l.materialRequirementId) {
        db.prepare('UPDATE material_requirements SET linked_pr_id = ? WHERE requirement_id = ?').run(prId, l.materialRequirementId);
      }
    }

    if (params.submitImmediately) {
      createApprovalRequest(db, {
        entityType: 'PURCHASE_REQUEST',
        entityId: prId,
        entityNumber: prNumber,
        requiredRoleCode: 'PROCUREMENT_OFFICER',
        submittedBy: params.actor.userId,
        comment: params.notes || 'Purchase request submitted for approval',
      });
    }

    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'PURCHASE_REQUEST_CREATED',
      entityType: 'PURCHASE_REQUEST',
      entityId: prId,
      after: { prNumber, status, sourceType: params.sourceType },
      requestId: params.requestId,
    });

    return listPurchaseRequests(db).find((p) => p.pr_id === prId);
  });
}

export function transitionPurchaseRequest(
  db: DatabaseSync,
  params: { prId: string; status: 'SUBMITTED' | 'APPROVED' | 'REJECTED'; comment?: string; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, () => {
    const pr = db.prepare('SELECT * FROM purchase_requests WHERE pr_id = ?').get(params.prId) as
      | { pr_id: string; pr_number: string; status: string; requested_by: string }
      | undefined;
    if (!pr) throw new AppError(404, 'NOT_FOUND', 'Purchase request not found.');
    const now = nowIso();

    if (params.status === 'SUBMITTED') {
      if (pr.status !== 'DRAFT') throw new AppError(409, 'INVALID_STATE', 'Only DRAFT PRs can be submitted.');
      db.prepare("UPDATE purchase_requests SET status = 'SUBMITTED' WHERE pr_id = ?").run(pr.pr_id);
      createApprovalRequest(db, {
        entityType: 'PURCHASE_REQUEST',
        entityId: pr.pr_id,
        entityNumber: pr.pr_number,
        requiredRoleCode: 'PROCUREMENT_OFFICER',
        submittedBy: params.actor.userId,
        comment: params.comment,
      });
    } else {
      if (pr.status !== 'SUBMITTED') throw new AppError(409, 'INVALID_STATE', 'Only SUBMITTED PRs can be approved or rejected.');
      if (!params.actor.permissions.includes('procurement.approve')) {
        throw new AppError(403, 'FORBIDDEN', 'Missing procurement.approve permission.');
      }
      if (pr.requested_by === params.actor.userId && params.actor.roleCode !== 'SYSTEM_ADMIN') {
        throw new AppError(403, 'SELF_APPROVAL_FORBIDDEN', 'Self-approval of Purchase Request is prohibited.');
      }
      db.prepare('UPDATE purchase_requests SET status = ?, approved_by = ?, approved_at = ? WHERE pr_id = ?').run(
        params.status,
        params.status === 'APPROVED' ? params.actor.userId : null,
        params.status === 'APPROVED' ? now : null,
        pr.pr_id
      );
      db.prepare("UPDATE approvals SET status = ?, decided_by = ?, decided_at = ?, comment = ? WHERE entity_type = 'PURCHASE_REQUEST' AND entity_id = ? AND status = 'PENDING'").run(
        params.status,
        params.actor.userId,
        now,
        params.comment ?? null,
        pr.pr_id
      );
    }

    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: `PR_${params.status}`,
      entityType: 'PURCHASE_REQUEST',
      entityId: pr.pr_id,
      before: { status: pr.status },
      after: { status: params.status },
      requestId: params.requestId,
    });
    return listPurchaseRequests(db).find((p) => p.pr_id === pr.pr_id);
  });
}

export function listPurchaseOrders(db: DatabaseSync, supplierIdScope?: string | null) {
  const where = supplierIdScope ? 'WHERE po.supplier_id = ?' : '';
  const args = supplierIdScope ? [supplierIdScope] : [];
  const orders = db
    .prepare(
      `SELECT po.*, s.supplier_code, s.supplier_name, w.warehouse_code, w.warehouse_name
       FROM purchase_orders po
       JOIN suppliers_demo s ON s.supplier_id = po.supplier_id
       JOIN warehouses_demo w ON w.warehouse_id = po.warehouse_id
       ${where}
       ORDER BY po.created_at DESC`
    )
    .all(...args) as (Record<string, unknown> & { po_id: string })[];

  const lines = db
    .prepare(
      `SELECT l.*, p.part_code, p.part_name
       FROM purchase_order_lines l
       JOIN parts_demo p ON p.part_id = l.part_id`
    )
    .all() as (Record<string, unknown> & { po_id: string })[];

  const confirmations = db
    .prepare('SELECT * FROM supplier_confirmations ORDER BY submitted_at DESC')
    .all() as (Record<string, unknown> & { po_id: string })[];

  const receipts = db
    .prepare("SELECT * FROM goods_receipts WHERE source_type = 'SUPPLIER_PO' ORDER BY posted_at DESC")
    .all() as (Record<string, unknown> & { source_id: string })[];

  return orders.map((o) => ({
    ...o,
    lines: lines.filter((l) => l.po_id === o.po_id),
    confirmations: confirmations.filter((c) => c.po_id === o.po_id),
    goodsReceipts: receipts.filter((r) => r.source_id === o.po_id),
  }));
}

export function getPurchaseOrderById(db: DatabaseSync, poId: string, supplierIdScope?: string | null) {
  const row = db.prepare('SELECT supplier_id FROM purchase_orders WHERE po_id = ?').get(poId) as
    | { supplier_id: string }
    | undefined;
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Purchase order not found.');
  if (supplierIdScope && row.supplier_id !== supplierIdScope) {
    throw new AppError(403, 'SUPPLIER_SCOPE_VIOLATION', 'Access denied: purchase order belongs to another supplier.');
  }
  return listPurchaseOrders(db, supplierIdScope).find((o) => o.po_id === poId);
}

export function createPurchaseOrder(
  db: DatabaseSync,
  params: {
    prId?: string | null;
    supplierId: string;
    warehouseId: string;
    expectedDeliveryDate: string;
    lines: { prLineId?: string | null; partId: string; orderedQty: number }[];
    actor: AuthUser;
    requestId: string;
  }
) {
  if (!params.lines?.length) throw new AppError(400, 'VALIDATION_ERROR', 'PO requires at least one part line.');
  return withTransaction(db, () => {
    const sup = db.prepare('SELECT supplier_id FROM suppliers_demo WHERE supplier_id = ?').get(params.supplierId);
    if (!sup) throw new AppError(404, 'NOT_FOUND', 'Supplier not found.');

    if (params.prId) {
      const pr = db.prepare('SELECT status FROM purchase_requests WHERE pr_id = ?').get(params.prId) as { status: string } | undefined;
      if (!pr || (pr.status !== 'APPROVED' && pr.status !== 'CONVERTED_TO_PO')) {
        throw new AppError(409, 'INVALID_PR_STATE', 'Purchase Request must be APPROVED before converting to a PO.');
      }
    }

    const poId = newId('PO');
    const poNumber = nextDocNumber(db, 'purchase_orders', 'po_number', 'PO');
    const now = nowIso();

    db.prepare(
      `INSERT INTO purchase_orders (po_id, po_number, pr_id, supplier_id, warehouse_id, order_date, expected_delivery_date, status, created_by, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, 'SYNTHETIC', 1)`
    ).run(poId, poNumber, params.prId ?? null, params.supplierId, params.warehouseId, now.slice(0, 10), params.expectedDeliveryDate, params.actor.userId, now);

    const insLine = db.prepare(
      "INSERT INTO purchase_order_lines (po_line_id, po_id, pr_line_id, part_id, ordered_qty, confirmed_qty, received_qty, unit) VALUES (?, ?, ?, ?, ?, 0, 0, 'units')"
    );
    for (const l of params.lines) {
      if (l.orderedQty <= 0) throw new AppError(400, 'VALIDATION_ERROR', 'Ordered quantity must be positive.');
      insLine.run(newId('POLN'), poId, l.prLineId ?? null, l.partId, l.orderedQty);
    }

    if (params.prId) {
      db.prepare("UPDATE purchase_requests SET status = 'CONVERTED_TO_PO' WHERE pr_id = ?").run(params.prId);
    }

    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'PO_CREATED',
      entityType: 'PURCHASE_ORDER',
      entityId: poId,
      after: { poNumber, supplierId: params.supplierId, status: 'DRAFT' },
      requestId: params.requestId,
    });

    return getPurchaseOrderById(db, poId);
  });
}

export function transitionPurchaseOrder(
  db: DatabaseSync,
  params: { poId: string; action: 'SUBMIT' | 'APPROVE' | 'SEND' | 'CANCEL'; comment?: string; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, () => {
    const po = db.prepare('SELECT * FROM purchase_orders WHERE po_id = ?').get(params.poId) as
      | { po_id: string; po_number: string; supplier_id: string; status: string; created_by: string }
      | undefined;
    if (!po) throw new AppError(404, 'NOT_FOUND', 'Purchase order not found.');
    const now = nowIso();
    let nextStatus = po.status;

    if (params.action === 'SUBMIT') {
      if (po.status !== 'DRAFT') throw new AppError(409, 'INVALID_STATE', 'Only DRAFT POs can be submitted for approval.');
      nextStatus = 'PENDING_APPROVAL';
      db.prepare("UPDATE purchase_orders SET status = 'PENDING_APPROVAL' WHERE po_id = ?").run(po.po_id);
      createApprovalRequest(db, {
        entityType: 'PURCHASE_ORDER',
        entityId: po.po_id,
        entityNumber: po.po_number,
        requiredRoleCode: 'PROCUREMENT_OFFICER',
        submittedBy: params.actor.userId,
        comment: params.comment,
      });
    } else if (params.action === 'APPROVE') {
      if (!['DRAFT', 'PENDING_APPROVAL'].includes(po.status)) {
        throw new AppError(409, 'INVALID_STATE', `Cannot approve PO in status ${po.status}.`);
      }
      if (!params.actor.permissions.includes('procurement.approve')) {
        throw new AppError(403, 'FORBIDDEN', 'Missing procurement.approve permission.');
      }
      if (po.created_by === params.actor.userId && params.actor.roleCode !== 'SYSTEM_ADMIN') {
        throw new AppError(403, 'SELF_APPROVAL_FORBIDDEN', 'Self-approval of Purchase Order is prohibited.');
      }
      nextStatus = 'APPROVED';
      db.prepare("UPDATE purchase_orders SET status = 'APPROVED', approved_by = ?, approved_at = ? WHERE po_id = ?").run(
        params.actor.userId,
        now,
        po.po_id
      );
      db.prepare("UPDATE approvals SET status = 'APPROVED', decided_by = ?, decided_at = ?, comment = ? WHERE entity_type = 'PURCHASE_ORDER' AND entity_id = ? AND status = 'PENDING'").run(
        params.actor.userId,
        now,
        params.comment ?? null,
        po.po_id
      );
    } else if (params.action === 'SEND') {
      if (po.status !== 'APPROVED') throw new AppError(409, 'INVALID_STATE', 'PO must be APPROVED before sending to supplier.');
      nextStatus = 'SENT';
      db.prepare("UPDATE purchase_orders SET status = 'SENT', sent_at = ? WHERE po_id = ?").run(now, po.po_id);
      const supUsers = db.prepare("SELECT user_id FROM users WHERE supplier_id = ? AND status = 'ACTIVE'").all(po.supplier_id) as {
        user_id: string;
      }[];
      for (const u of supUsers) {
        createNotification(db, {
          recipientUserId: u.user_id,
          title: `Purchase Order Sent: ${po.po_number}`,
          message: `Review PO ${po.po_number} and confirm ETA/quantity in the Supplier Portal.`,
          targetRoute: `/supplier/purchase-orders/${po.po_id}`,
          entityType: 'PURCHASE_ORDER',
          entityId: po.po_id,
        });
      }
    } else if (params.action === 'CANCEL') {
      if (['RECEIVED', 'CLOSED', 'CANCELLED'].includes(po.status)) {
        throw new AppError(409, 'INVALID_STATE', 'Cannot cancel a received or closed PO.');
      }
      nextStatus = 'CANCELLED';
      db.prepare("UPDATE purchase_orders SET status = 'CANCELLED' WHERE po_id = ?").run(po.po_id);
    }

    recordWorkflowEvent(db, {
      eventType: `PurchaseOrder${params.action}`,
      aggregateType: 'PURCHASE_ORDER',
      aggregateId: po.po_id,
      previousStatus: po.status,
      newStatus: nextStatus,
      correlationId: `CORR-${po.po_id}`,
      actorId: params.actor.userId,
    });

    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: `PO_${params.action}`,
      entityType: 'PURCHASE_ORDER',
      entityId: po.po_id,
      before: { status: po.status },
      after: { status: nextStatus },
      reason: params.comment,
      requestId: params.requestId,
    });

    return getPurchaseOrderById(db, po.po_id);
  });
}

/**
 * Explicit Conflict Resolution #2:
 * Supplier Confirmation updates projected inbound ONLY (confirmed_qty + PO status).
 * It NEVER posts inventory_movements or mutates inventory_balances!
 */
export function submitSupplierPoConfirmation(
  db: DatabaseSync,
  params: {
    poId: string;
    poLineId: string;
    confirmationType: 'FULL' | 'PARTIAL' | 'EXCEPTION';
    confirmedQty: number;
    etaDate: string;
    exceptionNote?: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, () => {
    const po = db.prepare('SELECT * FROM purchase_orders WHERE po_id = ?').get(params.poId) as
      | { po_id: string; po_number: string; supplier_id: string; status: string }
      | undefined;
    if (!po) throw new AppError(404, 'NOT_FOUND', 'Purchase order not found.');
    if (po.supplier_id !== params.actor.supplierId) {
      throw new AppError(403, 'SUPPLIER_SCOPE_VIOLATION', 'Access denied: cannot confirm PO belonging to another supplier.');
    }
    if (!['SENT', 'ACKNOWLEDGED', 'PARTIALLY_CONFIRMED', 'PARTIALLY_RECEIVED'].includes(po.status)) {
      throw new AppError(409, 'INVALID_STATE', `PO ${po.po_number} is not open for supplier confirmation (${po.status}).`);
    }

    const line = db
      .prepare('SELECT * FROM purchase_order_lines WHERE po_line_id = ? AND po_id = ?')
      .get(params.poLineId, po.po_id) as { po_line_id: string; ordered_qty: number; confirmed_qty: number } | undefined;
    if (!line) throw new AppError(404, 'NOT_FOUND', 'PO line not found.');
    if (params.confirmedQty < 0 || params.confirmedQty > line.ordered_qty) {
      throw new AppError(400, 'VALIDATION_ERROR', `Confirmed qty (${params.confirmedQty}) cannot exceed ordered qty (${line.ordered_qty}).`);
    }
    if (params.confirmationType === 'EXCEPTION' && !params.exceptionNote?.trim()) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Exception note is required for EXCEPTION confirmations.');
    }

    const confId = newId('CNF');
    const now = nowIso();
    db.prepare(
      `INSERT INTO supplier_confirmations (confirmation_id, po_id, po_line_id, supplier_id, confirmation_type, confirmed_qty, eta_date, exception_note, submitted_by, submitted_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNTHETIC', 1)`
    ).run(
      confId,
      po.po_id,
      line.po_line_id,
      po.supplier_id,
      params.confirmationType,
      params.confirmedQty,
      params.etaDate,
      params.exceptionNote?.trim() ?? '',
      params.actor.userId,
      now
    );

    db.prepare('UPDATE purchase_order_lines SET confirmed_qty = ? WHERE po_line_id = ?').run(params.confirmedQty, line.po_line_id);

    const allLines = db.prepare('SELECT ordered_qty, confirmed_qty FROM purchase_order_lines WHERE po_id = ?').all(po.po_id) as {
      ordered_qty: number;
      confirmed_qty: number;
    }[];
    const fullyConfirmed = allLines.every((l) => l.confirmed_qty >= l.ordered_qty);
    const nextStatus = fullyConfirmed ? 'ACKNOWLEDGED' : 'PARTIALLY_CONFIRMED';
    db.prepare('UPDATE purchase_orders SET status = ? WHERE po_id = ?').run(nextStatus, po.po_id);

    notifyRole(db, 'PROCUREMENT_OFFICER', {
      title: `Supplier Confirmation: ${po.po_number}`,
      message: `${params.confirmationType} confirmation (${params.confirmedQty} units, ETA ${params.etaDate}) posted.`,
      targetRoute: `/app/procurement/purchase-orders/${po.po_id}`,
      entityType: 'PURCHASE_ORDER',
      entityId: po.po_id,
    });
    notifyRole(db, 'WAREHOUSE_STAFF', {
      title: `Inbound Projected: ${po.po_number}`,
      message: `Supplier confirmed ${params.confirmedQty} units arriving ${params.etaDate}. Ready for GRN upon physical receipt.`,
      targetRoute: '/app/inventory/goods-receipts',
      entityType: 'PURCHASE_ORDER',
      entityId: po.po_id,
    });

    recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'SUPPLIER_PO_CONFIRMED',
      entityType: 'PURCHASE_ORDER',
      entityId: po.po_id,
      after: { confirmationType: params.confirmationType, confirmedQty: params.confirmedQty, etaDate: params.etaDate },
      reason: 'Projected inbound confirmed; awaiting physical Warehouse GRN for stock posting',
      requestId: params.requestId,
    });

    return getPurchaseOrderById(db, po.po_id, po.supplier_id);
  });
}
