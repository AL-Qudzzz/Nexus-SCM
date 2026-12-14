import type { DbClient } from '../db/adapter.ts';
import type { AuthUser } from './authService.ts';
import { AppError, newId, nextDocNumber, nowIso } from './helpers.ts';
import { createApprovalRequest, createNotification, notifyRole, recordAuditLog, recordWorkflowEvent } from './workflowService.ts';
import { calculatePoValuation } from '../domain/rules.ts';
import { withTransaction } from '../db/connection.ts';
import { assertRegionScope, assertWarehouseScope, isGlobalScope } from './scopePolicy.ts';

export async function listSuppliers(db: DbClient, actor?: AuthUser) {
  const where = actor && !isGlobalScope(actor) ? 'WHERE upper(r.region_code) = upper(?)' : '';
  const args = actor && !isGlobalScope(actor) ? [actor.regionScope!] : [];
  const suppliers = await db.all<Record<string, unknown> & { supplier_id: string }>(
    `SELECT s.*, r.region_code, r.region_name
     FROM suppliers_demo s
     JOIN regions r ON r.region_id = s.region_id
     ${where}
     ORDER BY s.supplier_code ASC`,
    ...args
  );

  const parts = await db.all<Record<string, unknown> & { supplier_id: string }>(
    `SELECT sp.supplier_id, sp.part_id, sp.lead_time_days, sp.unit_price, sp.is_eligible, p.part_code, p.part_name
     FROM supplier_parts_demo sp
     JOIN parts_demo p ON p.part_id = sp.part_id`
  );

  const aggregates = await db.all('SELECT * FROM public_supplier_aggregates ORDER BY fiscal_year DESC');

  return {
    suppliers: suppliers.map((s) => ({ ...s, parts: parts.filter((p) => p.supplier_id === s.supplier_id) })),
    publicAggregates: aggregates,
  };
}

export async function getSupplierDetail(db: DbClient, supplierId: string, actor?: AuthUser) {
  const supplier = await db.get<Record<string, unknown> & { region_id: string }>(
    `SELECT s.*, r.region_code, r.region_name
     FROM suppliers_demo s
     JOIN regions r ON r.region_id = s.region_id
     WHERE s.supplier_id = ?`,
    supplierId
  );
  if (!supplier) throw new AppError(404, 'NOT_FOUND', 'Supplier not found.');
  if (actor && actor.roleCode !== 'SUPPLIER_PORTAL_USER') {
    await assertRegionScope(db, actor, supplier.region_id, 'supplier');
  }

  const parts = await db.all(
    `SELECT sp.*, p.part_code, p.part_name, p.category
     FROM supplier_parts_demo sp
     JOIN parts_demo p ON p.part_id = sp.part_id
     WHERE sp.supplier_id = ?`,
    supplierId
  );
  const assessments = await db.all(
    'SELECT * FROM supplier_assessments WHERE supplier_id = ? ORDER BY created_at DESC',
    supplierId
  );
  const correctiveActions = await db.all(
    'SELECT * FROM corrective_actions WHERE supplier_id = ? ORDER BY created_at DESC',
    supplierId
  );
  const purchaseOrders = await db.all(
    'SELECT * FROM purchase_orders WHERE supplier_id = ? ORDER BY created_at DESC',
    supplierId
  );
  return { ...supplier, parts, assessments, correctiveActions, purchaseOrders };
}

export async function createSupplier(
  db: DbClient,
  params: {
    supplierCode: string;
    supplierName: string;
    regionId: string;
    category: string;
    contactName: string;
    contactEmail: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  await assertRegionScope(db, params.actor, params.regionId, 'supplier');
  if (!params.supplierCode?.trim() || !params.supplierName?.trim() || !params.contactEmail?.trim()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Supplier code, name, and contact email are required.');
  }
  return withTransaction(db, async () => {
    const dup = await db.get<{ supplier_id: string }>(
      'SELECT supplier_id FROM suppliers_demo WHERE upper(supplier_code) = upper(?)',
      params.supplierCode.trim()
    );
    if (dup) throw new AppError(409, 'DUPLICATE_CODE', `Supplier code ${params.supplierCode} already exists.`);
    const supplierId = newId('SUP');
    await db.run(
      `INSERT INTO suppliers_demo (supplier_id, supplier_code, supplier_name, region_id, category, contact_name, contact_email, status, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 'SYNTHETIC', 1)`,
      supplierId,
      params.supplierCode.trim().toUpperCase(),
      params.supplierName.trim(),
      params.regionId,
      params.category?.trim() || 'Components',
      params.contactName?.trim() || 'Supplier Contact',
      params.contactEmail.trim().toLowerCase()
    );

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'SUPPLIER_CREATED',
      entityType: 'SUPPLIER',
      entityId: supplierId,
      after: { supplierCode: params.supplierCode.trim().toUpperCase(), supplierName: params.supplierName.trim() },
      requestId: params.requestId,
    });
    return getSupplierDetail(db, supplierId);
  });
}

export async function updateSupplier(
  db: DbClient,
  params: {
    supplierId: string;
    supplierName?: string;
    category?: string;
    contactName?: string;
    contactEmail?: string;
    status?: 'ACTIVE' | 'INACTIVE';
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const sup = await db.get<{
      supplier_id: string;
      region_id: string;
      supplier_name: string;
      category: string;
      contact_name: string;
      contact_email: string;
      status: string;
    }>('SELECT * FROM suppliers_demo WHERE supplier_id = ?', params.supplierId);
    if (!sup) throw new AppError(404, 'NOT_FOUND', 'Supplier not found.');
    await assertRegionScope(db, params.actor, sup.region_id, 'supplier');

    const nextStatus = params.status ?? sup.status;
    await db.run(
      'UPDATE suppliers_demo SET supplier_name = ?, category = ?, contact_name = ?, contact_email = ?, status = ? WHERE supplier_id = ?',
      params.supplierName?.trim() || sup.supplier_name,
      params.category?.trim() || sup.category,
      params.contactName?.trim() || sup.contact_name,
      params.contactEmail?.trim().toLowerCase() || sup.contact_email,
      nextStatus,
      sup.supplier_id
    );

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'SUPPLIER_UPDATED',
      entityType: 'SUPPLIER',
      entityId: sup.supplier_id,
      before: { status: sup.status },
      after: { status: nextStatus },
      requestId: params.requestId,
    });
    return getSupplierDetail(db, sup.supplier_id);
  });
}

export async function upsertSupplierParts(
  db: DbClient,
  params: {
    supplierId: string;
    parts: { partId: string; leadTimeDays: number; unitPrice?: number | null; isEligible: boolean }[];
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const sup = await db.get<{ supplier_id: string; region_id: string }>(
      'SELECT supplier_id, region_id FROM suppliers_demo WHERE supplier_id = ?',
      params.supplierId
    );
    if (!sup) throw new AppError(404, 'NOT_FOUND', 'Supplier not found.');
    await assertRegionScope(db, params.actor, sup.region_id, 'supplier parts');

    for (const item of params.parts) {
      if (!Number.isFinite(item.leadTimeDays) || item.leadTimeDays < 0) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Lead time days cannot be negative.');
      }
      const price = item.unitPrice === undefined || item.unitPrice === null ? null : Number(item.unitPrice);
      if (price !== null && (!Number.isFinite(price) || price < 0)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Unit price cannot be negative.');
      }
      await db.run(
        `INSERT INTO supplier_parts_demo (supplier_id, part_id, lead_time_days, unit_price, is_eligible)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(supplier_id, part_id) DO UPDATE SET
           lead_time_days = excluded.lead_time_days,
           unit_price = COALESCE(excluded.unit_price, supplier_parts_demo.unit_price),
           is_eligible = excluded.is_eligible`,
        sup.supplier_id,
        item.partId,
        item.leadTimeDays,
        price,
        item.isEligible ? 1 : 0
      );
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'SUPPLIER_PARTS_UPDATED',
      entityType: 'SUPPLIER',
      entityId: sup.supplier_id,
      after: { updatedCount: params.parts.length },
      requestId: params.requestId,
    });
    return getSupplierDetail(db, sup.supplier_id);
  });
}

export async function listAssessments(db: DbClient) {
  const assessments = await db.all<Record<string, unknown> & { assessment_id: string }>(
    `SELECT a.*, s.supplier_code, s.supplier_name
     FROM supplier_assessments a
     JOIN suppliers_demo s ON s.supplier_id = a.supplier_id
     ORDER BY a.created_at DESC`
  );

  const items = await db.all<Record<string, unknown> & { assessment_id: string }>(
    'SELECT * FROM supplier_assessment_items'
  );
  return assessments.map((a) => ({ ...a, items: items.filter((i) => i.assessment_id === a.assessment_id) }));
}

export async function createAssessment(
  db: DbClient,
  params: {
    supplierId: string;
    assessmentPeriod: string;
    notes?: string;
    items: { rubricCategory?: string; criterion?: string; score: number; finding?: string; hasFinding?: boolean; evidenceReference?: string }[];
    submitImmediately?: boolean;
    actor: AuthUser;
    requestId: string;
  }
) {
  if (!params.items?.length) throw new AppError(400, 'VALIDATION_ERROR', 'Assessment requires at least one rubric item.');
  const normalizedItems = params.items.map((item) => {
    const rubricCategory = String(item.rubricCategory ?? item.criterion ?? '').trim();
    const score = Number(item.score);
    if (!rubricCategory) throw new AppError(400, 'VALIDATION_ERROR', 'Each assessment item requires rubricCategory.');
    if (!Number.isFinite(score) || score < 0 || score > 100) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Rubric score must be 0..100.');
    }
    return {
      rubricCategory,
      score,
      finding: item.finding ?? '',
      hasFinding: Boolean(item.hasFinding),
      evidenceReference: item.evidenceReference ?? '',
    };
  });
  return withTransaction(db, async () => {
    const sup = await db.get<{ supplier_id: string; region_id: string }>(
      'SELECT supplier_id, region_id FROM suppliers_demo WHERE supplier_id = ?',
      params.supplierId
    );
    if (!sup) throw new AppError(404, 'NOT_FOUND', 'Supplier not found.');
    await assertRegionScope(db, params.actor, sup.region_id, 'supplier assessment');

    const avgScore = Number(
      (normalizedItems.reduce((sum, item) => sum + item.score, 0) / normalizedItems.length).toFixed(1)
    );
    const assessmentId = newId('ASM');
    const assessmentNumber = await nextDocNumber(db, 'supplier_assessments', 'assessment_number', 'ASM');
    const status = params.submitImmediately ? 'SUBMITTED' : 'DRAFT';
    const now = nowIso();

    await db.run(
      `INSERT INTO supplier_assessments (assessment_id, assessment_number, supplier_id, assessment_period, rubric_version, total_score, status, assessor_id, notes, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, 'SDB25_RUBRIC_V1', ?, ?, ?, ?, ?, 'SYNTHETIC', 1)`,
      assessmentId,
      assessmentNumber,
      params.supplierId,
      params.assessmentPeriod,
      avgScore,
      status,
      params.actor.userId,
      params.notes ?? '',
      now
    );

    for (const item of normalizedItems) {
      await db.run(
        'INSERT INTO supplier_assessment_items (item_id, assessment_id, rubric_category, score, finding, has_finding, evidence_reference) VALUES (?, ?, ?, ?, ?, ?, ?)',
        newId('ASMI'),
        assessmentId,
        item.rubricCategory,
        item.score,
        item.finding,
        item.hasFinding ? 1 : 0,
        item.evidenceReference
      );
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'SUPPLIER_ASSESSMENT_CREATED',
      entityType: 'SUPPLIER_ASSESSMENT',
      entityId: assessmentId,
      after: { assessmentNumber, status, totalScore: avgScore },
      requestId: params.requestId,
    });

    const list = await listAssessments(db);
    return list.find((a) => a.assessment_id === assessmentId);
  });
}

export async function updateAssessmentDraft(
  db: DbClient,
  params: {
    assessmentId: string;
    assessmentPeriod?: string;
    notes?: string;
    items?: { rubricCategory?: string; criterion?: string; score: number; finding?: string; hasFinding?: boolean; evidenceReference?: string }[];
    submitNow?: boolean;
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const asm = await db.get<{
      assessment_id: string;
      status: string;
      assessment_period: string;
      notes: string;
      total_score: number;
    }>('SELECT * FROM supplier_assessments WHERE assessment_id = ?', params.assessmentId);
    if (!asm) throw new AppError(404, 'NOT_FOUND', 'Supplier assessment not found.');
    if (!['DRAFT', 'REVISION_REQUESTED'].includes(asm.status)) {
      throw new AppError(409, 'INVALID_STATE', `Assessment cannot be edited in status ${asm.status}.`);
    }

    let avgScore = Number(asm.total_score);
    if (params.items && params.items.length > 0) {
      const normalizedItems = params.items.map((item) => {
        const rubricCategory = String(item.rubricCategory ?? item.criterion ?? '').trim();
        const score = Number(item.score);
        if (!rubricCategory) throw new AppError(400, 'VALIDATION_ERROR', 'Each assessment item requires rubricCategory.');
        if (!Number.isFinite(score) || score < 0 || score > 100) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Rubric score must be 0..100.');
        }
        return {
          rubricCategory,
          score,
          finding: item.finding ?? '',
          hasFinding: Boolean(item.hasFinding),
          evidenceReference: item.evidenceReference ?? '',
        };
      });
      avgScore = Number((normalizedItems.reduce((sum, item) => sum + item.score, 0) / normalizedItems.length).toFixed(1));
      await db.run('DELETE FROM supplier_assessment_items WHERE assessment_id = ?', asm.assessment_id);
      for (const item of normalizedItems) {
        await db.run(
          'INSERT INTO supplier_assessment_items (item_id, assessment_id, rubric_category, score, finding, has_finding, evidence_reference) VALUES (?, ?, ?, ?, ?, ?, ?)',
          newId('ASMI'),
          asm.assessment_id,
          item.rubricCategory,
          item.score,
          item.finding,
          item.hasFinding ? 1 : 0,
          item.evidenceReference
        );
      }
    }

    const nextStatus = params.submitNow ? 'SUBMITTED' : asm.status;
    await db.run(
      'UPDATE supplier_assessments SET assessment_period = ?, notes = ?, total_score = ?, status = ? WHERE assessment_id = ?',
      params.assessmentPeriod ?? asm.assessment_period,
      params.notes ?? asm.notes,
      avgScore,
      nextStatus,
      asm.assessment_id
    );

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: params.submitNow ? 'SUPPLIER_ASSESSMENT_SUBMITTED' : 'SUPPLIER_ASSESSMENT_UPDATED',
      entityType: 'SUPPLIER_ASSESSMENT',
      entityId: asm.assessment_id,
      after: { status: nextStatus, totalScore: avgScore },
      requestId: params.requestId,
    });

    const list = await listAssessments(db);
    return list.find((a) => a.assessment_id === asm.assessment_id);
  });
}

export async function reviewAssessment(
  db: DbClient,
  params: { assessmentId: string; status: 'UNDER_REVIEW' | 'REVIEWED' | 'REVISION_REQUESTED'; notes?: string; actor: AuthUser; requestId: string }
) {
  if (!['UNDER_REVIEW', 'REVIEWED', 'REVISION_REQUESTED'].includes(params.status)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `Invalid assessment review status '${String(params.status)}'. Expected UNDER_REVIEW, REVIEWED, or REVISION_REQUESTED.`
    );
  }
  return withTransaction(db, async () => {
    const asm = await db.get<{ assessment_id: string; status: string }>(
      'SELECT * FROM supplier_assessments WHERE assessment_id = ?',
      params.assessmentId
    );
    if (!asm) throw new AppError(404, 'NOT_FOUND', 'Supplier assessment not found.');
    await db.run(
      'UPDATE supplier_assessments SET status = ?, reviewer_id = ?, reviewed_at = ?, notes = COALESCE(?, notes) WHERE assessment_id = ?',
      params.status,
      params.actor.userId,
      nowIso(),
      params.notes ?? null,
      asm.assessment_id
    );
    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: `ASSESSMENT_${params.status}`,
      entityType: 'SUPPLIER_ASSESSMENT',
      entityId: asm.assessment_id,
      before: { status: asm.status },
      after: { status: params.status },
      requestId: params.requestId,
    });
    const list = await listAssessments(db);
    return list.find((a) => a.assessment_id === asm.assessment_id);
  });
}

export async function listCorrectiveActions(db: DbClient, supplierIdScope?: string | null) {
  const where = supplierIdScope ? 'WHERE c.supplier_id = ?' : '';
  const args = supplierIdScope ? [supplierIdScope] : [];
  return db.all(
    `SELECT c.*, s.supplier_code, s.supplier_name, a.assessment_number
     FROM corrective_actions c
     JOIN suppliers_demo s ON s.supplier_id = c.supplier_id
     JOIN supplier_assessments a ON a.assessment_id = c.assessment_id
     ${where}
     ORDER BY c.created_at DESC`,
    ...args
  );
}

export async function createCorrectiveAction(
  db: DbClient,
  params: { assessmentId: string; title: string; description: string; dueDate: string; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, async () => {
    const asm = await db.get<{ assessment_id: string; supplier_id: string }>(
      'SELECT * FROM supplier_assessments WHERE assessment_id = ?',
      params.assessmentId
    );
    if (!asm) throw new AppError(404, 'NOT_FOUND', 'Assessment not found.');

    const supUser = await db.get<{ user_id: string }>(
      "SELECT user_id FROM users WHERE supplier_id = ? AND status = 'ACTIVE' LIMIT 1",
      asm.supplier_id
    );

    const actionId = newId('CAR');
    const actionNumber = await nextDocNumber(db, 'corrective_actions', 'action_number', 'CAR');
    const now = nowIso();

    await db.run(
      `INSERT INTO corrective_actions (action_id, action_number, assessment_id, supplier_id, title, description, owner_id, due_date, status, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ASSIGNED', ?, 'SYNTHETIC', 1)`,
      actionId,
      actionNumber,
      asm.assessment_id,
      asm.supplier_id,
      params.title.trim(),
      params.description.trim(),
      supUser?.user_id ?? params.actor.userId,
      params.dueDate,
      now
    );

    if (supUser) {
      await createNotification(db, {
        recipientUserId: supUser.user_id,
        title: `New Corrective Action Assigned: ${actionNumber}`,
        message: params.title.trim(),
        targetRoute: `/supplier/corrective-actions/${actionId}`,
        entityType: 'CORRECTIVE_ACTION',
        entityId: actionId,
      });
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'CORRECTIVE_ACTION_CREATED',
      entityType: 'CORRECTIVE_ACTION',
      entityId: actionId,
      after: { actionNumber, supplierId: asm.supplier_id },
      requestId: params.requestId,
    });

    return db.get('SELECT * FROM corrective_actions WHERE action_id = ?', actionId);
  });
}

export async function submitSupplierCorrectiveActionResponse(
  db: DbClient,
  params: { actionId: string; responseText: string; evidenceReference: string; actor: AuthUser; requestId: string }
) {
  if (!params.responseText?.trim()) throw new AppError(400, 'VALIDATION_ERROR', 'Supplier response text is required.');
  return withTransaction(db, async () => {
    const car = await db.get<{ action_id: string; action_number: string; supplier_id: string; status: string }>(
      'SELECT * FROM corrective_actions WHERE action_id = ?',
      params.actionId
    );
    if (!car) throw new AppError(404, 'NOT_FOUND', 'Corrective action not found.');
    if (car.supplier_id !== params.actor.supplierId) {
      throw new AppError(403, 'SUPPLIER_SCOPE_VIOLATION', 'Access denied: corrective action belongs to another supplier.');
    }
    if (!['OPEN', 'ASSIGNED', 'REJECTED'].includes(car.status)) {
      throw new AppError(409, 'INVALID_STATE', `Cannot submit response in status ${car.status}.`);
    }

    const now = nowIso();
    await db.run(
      "UPDATE corrective_actions SET status = 'SUBMITTED', supplier_response = ?, evidence_reference = ?, submitted_at = ? WHERE action_id = ?",
      params.responseText.trim(),
      params.evidenceReference?.trim() || 'PORTAL-UPLOAD',
      now,
      car.action_id
    );

    await notifyRole(db, 'PROCUREMENT_OFFICER', {
      title: `CAR Response Submitted: ${car.action_number}`,
      message: `Supplier submitted corrective action evidence for verification.`,
      targetRoute: '/app/procurement/corrective-actions',
      entityType: 'CORRECTIVE_ACTION',
      entityId: car.action_id,
    });

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'CAR_SUPPLIER_SUBMITTED',
      entityType: 'CORRECTIVE_ACTION',
      entityId: car.action_id,
      before: { status: car.status },
      after: { status: 'SUBMITTED', evidenceReference: params.evidenceReference },
      requestId: params.requestId,
    });

    return db.get('SELECT * FROM corrective_actions WHERE action_id = ?', car.action_id);
  });
}

export async function transitionCorrectiveAction(
  db: DbClient,
  params: { actionId: string; targetStatus: 'UNDER_REVIEW'; notes?: string; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, async () => {
    const car = await db.get<{ action_id: string; status: string }>(
      'SELECT * FROM corrective_actions WHERE action_id = ?',
      params.actionId
    );
    if (!car) throw new AppError(404, 'NOT_FOUND', 'Corrective action not found.');
    if (car.status !== 'SUBMITTED') {
      throw new AppError(409, 'INVALID_STATE', 'Only SUBMITTED corrective actions can move to UNDER_REVIEW.');
    }
    await db.run(
      "UPDATE corrective_actions SET status = 'UNDER_REVIEW', reviewer_id = ?, closure_notes = COALESCE(?, closure_notes) WHERE action_id = ?",
      params.actor.userId,
      params.notes ?? null,
      car.action_id
    );
    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'CAR_UNDER_REVIEW',
      entityType: 'CORRECTIVE_ACTION',
      entityId: car.action_id,
      before: { status: car.status },
      after: { status: 'UNDER_REVIEW' },
      requestId: params.requestId,
    });
    return db.get('SELECT * FROM corrective_actions WHERE action_id = ?', car.action_id);
  });
}

export async function verifyCorrectiveAction(
  db: DbClient,
  params: { actionId: string; decision: 'CLOSED' | 'REJECTED'; closureNotes: string; actor: AuthUser; requestId: string }
) {
  if (!params.closureNotes?.trim()) throw new AppError(400, 'VALIDATION_ERROR', 'Verification/closure notes are required.');
  return withTransaction(db, async () => {
    const car = await db.get<{ action_id: string; status: string }>(
      'SELECT * FROM corrective_actions WHERE action_id = ?',
      params.actionId
    );
    if (!car) throw new AppError(404, 'NOT_FOUND', 'Corrective action not found.');
    if (car.status !== 'SUBMITTED' && car.status !== 'UNDER_REVIEW') {
      throw new AppError(409, 'INVALID_STATE', 'Only SUBMITTED or UNDER_REVIEW corrective actions can be verified or rejected.');
    }
    const now = nowIso();
    await db.run(
      'UPDATE corrective_actions SET status = ?, reviewer_id = ?, closure_notes = ?, closed_at = ? WHERE action_id = ?',
      params.decision,
      params.actor.userId,
      params.closureNotes.trim(),
      params.decision === 'CLOSED' ? now : null,
      car.action_id
    );
    await recordAuditLog(db, {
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
    return db.get('SELECT * FROM corrective_actions WHERE action_id = ?', car.action_id);
  });
}

export async function listPurchaseRequests(db: DbClient) {
  const prs = await db.all<Record<string, unknown> & { pr_id: string }>(
    'SELECT * FROM purchase_requests ORDER BY requested_at DESC'
  );
  const lines = await db.all<Record<string, unknown> & { pr_id: string }>(
    `SELECT l.*, p.part_code, p.part_name, w.warehouse_code, w.warehouse_name
     FROM purchase_request_lines l
     JOIN parts_demo p ON p.part_id = l.part_id
     JOIN warehouses_demo w ON w.warehouse_id = l.warehouse_id`
  );
  return prs.map((pr) => ({ ...pr, lines: lines.filter((l) => l.pr_id === pr.pr_id) }));
}

export async function createPurchaseRequest(
  db: DbClient,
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
  for (const l of params.lines) {
    await assertWarehouseScope(db, params.actor, l.warehouseId, 'purchase request warehouse');
  }
  return withTransaction(db, async () => {
    const prId = newId('PR');
    const prNumber = await nextDocNumber(db, 'purchase_requests', 'pr_number', 'PR');
    const now = nowIso();
    const status = params.submitImmediately ? 'SUBMITTED' : 'DRAFT';

    await db.run(
      `INSERT INTO purchase_requests (pr_id, pr_number, source_type, source_mrp_run_id, status, requested_by, requested_at, notes, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'SYNTHETIC', 1)`,
      prId,
      prNumber,
      params.sourceType,
      params.sourceMrpRunId ?? null,
      status,
      params.actor.userId,
      now,
      params.notes ?? ''
    );

    for (const l of params.lines) {
      if (l.quantity <= 0) throw new AppError(400, 'VALIDATION_ERROR', 'PR quantity must be positive.');
      await db.run(
        `INSERT INTO purchase_request_lines (pr_line_id, pr_id, part_id, warehouse_id, material_requirement_id, quantity, unit, need_by_date)
         VALUES (?, ?, ?, ?, ?, ?, 'units', ?)`,
        newId('PRL'),
        prId,
        l.partId,
        l.warehouseId,
        l.materialRequirementId ?? null,
        l.quantity,
        l.needByDate
      );
      if (l.materialRequirementId) {
        await db.run('UPDATE material_requirements SET linked_pr_id = ? WHERE requirement_id = ?', prId, l.materialRequirementId);
      }
    }

    if (params.submitImmediately) {
      await createApprovalRequest(db, {
        entityType: 'PURCHASE_REQUEST',
        entityId: prId,
        entityNumber: prNumber,
        requiredRoleCode: 'PROCUREMENT_OFFICER',
        submittedBy: params.actor.userId,
        comment: params.notes || 'Purchase request submitted for approval',
      });
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'PURCHASE_REQUEST_CREATED',
      entityType: 'PURCHASE_REQUEST',
      entityId: prId,
      after: { prNumber, status, sourceType: params.sourceType },
      requestId: params.requestId,
    });

    const list = await listPurchaseRequests(db);
    return list.find((p) => p.pr_id === prId);
  });
}

export async function updatePurchaseRequestDraft(
  db: DbClient,
  params: {
    prId: string;
    notes?: string;
    lines?: { partId: string; warehouseId: string; materialRequirementId?: string | null; quantity: number; needByDate: string }[];
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const pr = await db.get<{ pr_id: string; status: string; notes: string }>(
      'SELECT * FROM purchase_requests WHERE pr_id = ?',
      params.prId
    );
    if (!pr) throw new AppError(404, 'NOT_FOUND', 'Purchase request not found.');
    if (pr.status !== 'DRAFT') {
      throw new AppError(409, 'INVALID_STATE', `Only DRAFT purchase requests can be edited (${pr.status}).`);
    }
    await db.run('UPDATE purchase_requests SET notes = ? WHERE pr_id = ?', params.notes ?? pr.notes, pr.pr_id);
    if (params.lines) {
      if (!params.lines.length) throw new AppError(400, 'VALIDATION_ERROR', 'Purchase request needs at least one line.');
      for (const l of params.lines) {
        await assertWarehouseScope(db, params.actor, l.warehouseId, 'purchase request warehouse');
      }
      await db.run('DELETE FROM purchase_request_lines WHERE pr_id = ?', pr.pr_id);
      for (const l of params.lines) {
        if (l.quantity <= 0) throw new AppError(400, 'VALIDATION_ERROR', 'PR quantity must be positive.');
        await db.run(
          `INSERT INTO purchase_request_lines (pr_line_id, pr_id, part_id, warehouse_id, material_requirement_id, quantity, unit, need_by_date)
           VALUES (?, ?, ?, ?, ?, ?, 'units', ?)`,
          newId('PRL'),
          pr.pr_id,
          l.partId,
          l.warehouseId,
          l.materialRequirementId ?? null,
          l.quantity,
          l.needByDate
        );
      }
    }
    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'PR_UPDATED',
      entityType: 'PURCHASE_REQUEST',
      entityId: pr.pr_id,
      requestId: params.requestId,
    });
    const list = await listPurchaseRequests(db);
    return list.find((p) => p.pr_id === pr.pr_id);
  });
}

export async function transitionPurchaseRequest(
  db: DbClient,
  params: { prId: string; status: 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'CANCELLED'; comment?: string; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, async () => {
    const pr = await db.get<{ pr_id: string; pr_number: string; status: string; requested_by: string }>(
      'SELECT * FROM purchase_requests WHERE pr_id = ?',
      params.prId
    );
    if (!pr) throw new AppError(404, 'NOT_FOUND', 'Purchase request not found.');
    const now = nowIso();

    if (params.status === 'SUBMITTED') {
      if (pr.status !== 'DRAFT') throw new AppError(409, 'INVALID_STATE', 'Only DRAFT PRs can be submitted.');
      await db.run("UPDATE purchase_requests SET status = 'SUBMITTED' WHERE pr_id = ?", pr.pr_id);
      await createApprovalRequest(db, {
        entityType: 'PURCHASE_REQUEST',
        entityId: pr.pr_id,
        entityNumber: pr.pr_number,
        requiredRoleCode: 'PROCUREMENT_OFFICER',
        submittedBy: params.actor.userId,
        comment: params.comment,
      });
    } else if (params.status === 'CANCELLED') {
      if (['CONVERTED_TO_PO', 'CANCELLED'].includes(pr.status)) {
        throw new AppError(409, 'INVALID_STATE', `Cannot cancel PR in status ${pr.status}.`);
      }
      await db.run("UPDATE purchase_requests SET status = 'CANCELLED' WHERE pr_id = ?", pr.pr_id);
      await db.run(
        "UPDATE approvals SET status = 'REJECTED', comment = 'PR cancelled' WHERE entity_type = 'PURCHASE_REQUEST' AND entity_id = ? AND status = 'PENDING'",
        pr.pr_id
      );
      await db.run('UPDATE material_requirements SET linked_pr_id = NULL WHERE linked_pr_id = ?', pr.pr_id);
    } else {
      if (pr.status !== 'SUBMITTED') throw new AppError(409, 'INVALID_STATE', 'Only SUBMITTED PRs can be approved or rejected.');
      if (!params.actor.permissions.includes('procurement.approve')) {
        throw new AppError(403, 'FORBIDDEN', 'Missing procurement.approve permission.');
      }
      if (pr.requested_by === params.actor.userId && params.actor.roleCode !== 'SYSTEM_ADMIN') {
        throw new AppError(403, 'SELF_APPROVAL_FORBIDDEN', 'Self-approval of Purchase Request is prohibited.');
      }
      await db.run(
        'UPDATE purchase_requests SET status = ?, approved_by = ?, approved_at = ? WHERE pr_id = ?',
        params.status,
        params.status === 'APPROVED' ? params.actor.userId : null,
        params.status === 'APPROVED' ? now : null,
        pr.pr_id
      );
      await db.run(
        "UPDATE approvals SET status = ?, decided_by = ?, decided_at = ?, comment = ? WHERE entity_type = 'PURCHASE_REQUEST' AND entity_id = ? AND status = 'PENDING'",
        params.status,
        params.actor.userId,
        now,
        params.comment ?? null,
        pr.pr_id
      );
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: `PR_${params.status}`,
      entityType: 'PURCHASE_REQUEST',
      entityId: pr.pr_id,
      before: { status: pr.status },
      after: { status: params.status },
      reason: params.comment,
      requestId: params.requestId,
    });
    const list = await listPurchaseRequests(db);
    return list.find((p) => p.pr_id === pr.pr_id);
  });
}

export async function listPurchaseOrders(db: DbClient, supplierIdScope?: string | null) {
  const where = supplierIdScope ? 'WHERE po.supplier_id = ?' : '';
  const args = supplierIdScope ? [supplierIdScope] : [];
  const orders = await db.all<Record<string, unknown> & { po_id: string }>(
    `SELECT po.*, s.supplier_code, s.supplier_name, w.warehouse_code, w.warehouse_name
     FROM purchase_orders po
     JOIN suppliers_demo s ON s.supplier_id = po.supplier_id
     JOIN warehouses_demo w ON w.warehouse_id = po.warehouse_id
     ${where}
     ORDER BY po.created_at DESC`,
    ...args
  );

  const lines = await db.all<Record<string, unknown> & { po_id: string; ordered_qty: number; unit_price: number | null }>(
    `SELECT l.*, p.part_code, p.part_name, sp.unit_price
     FROM purchase_order_lines l
     JOIN purchase_orders po ON po.po_id = l.po_id
     JOIN parts_demo p ON p.part_id = l.part_id
     LEFT JOIN supplier_parts_demo sp ON sp.supplier_id = po.supplier_id AND sp.part_id = l.part_id`
  );

  const confirmations = await db.all<Record<string, unknown> & { po_id: string }>(
    'SELECT * FROM supplier_confirmations ORDER BY submitted_at DESC'
  );

  const receipts = await db.all<Record<string, unknown> & { source_id: string }>(
    "SELECT * FROM goods_receipts WHERE source_type = 'SUPPLIER_PO' ORDER BY posted_at DESC"
  );

  return orders.map((o) => {
    const poLines = lines.filter((l) => l.po_id === o.po_id);
    const valuation = calculatePoValuation({
      lines: poLines.map((l) => ({
        orderedQty: Number(l.ordered_qty ?? 0),
        unitPrice: l.unit_price !== null && l.unit_price !== undefined ? Number(l.unit_price) : null,
      })),
    });
    return {
      ...o,
      estimated_total_value: valuation.estimatedTotalValue,
      priced_line_count: valuation.pricedLineCount,
      valuation_complete: valuation.isComplete,
      lines: poLines.map((l, idx) => ({
        ...l,
        unit_price: l.unit_price !== null && l.unit_price !== undefined ? Number(l.unit_price) : null,
        estimated_line_value: valuation.lineValues[idx],
      })),
      confirmations: confirmations.filter((c) => c.po_id === o.po_id),
      goodsReceipts: receipts.filter((r) => r.source_id === o.po_id),
    };
  });
}

export async function getPurchaseOrderById(db: DbClient, poId: string, supplierIdScope?: string | null) {
  const row = await db.get<{ supplier_id: string }>('SELECT supplier_id FROM purchase_orders WHERE po_id = ?', poId);
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Purchase order not found.');
  if (supplierIdScope && row.supplier_id !== supplierIdScope) {
    throw new AppError(403, 'SUPPLIER_SCOPE_VIOLATION', 'Access denied: purchase order belongs to another supplier.');
  }
  const orders = await listPurchaseOrders(db, supplierIdScope);
  return orders.find((o) => o.po_id === poId);
}

async function assertSupplierPartsEligible(db: DbClient, supplierId: string, partIds: string[]): Promise<void> {
  for (const partId of partIds) {
    const elig = await db.get<{ is_eligible: number }>(
      'SELECT is_eligible FROM supplier_parts_demo WHERE supplier_id = ? AND part_id = ?',
      supplierId,
      partId
    );
    if (!elig || Number(elig.is_eligible) !== 1) {
      throw new AppError(
        409,
        'INELIGIBLE_SUPPLIER_PART',
        `Supplier ${supplierId} is not qualified/eligible to supply part ${partId}. Update supplier parts catalog first.`
      );
    }
  }
}

export async function createPurchaseOrder(
  db: DbClient,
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
  await assertWarehouseScope(db, params.actor, params.warehouseId, 'purchase order destination warehouse');

  return withTransaction(db, async () => {
    const sup = await db.get<{ supplier_id: string; status: string }>(
      'SELECT supplier_id, status FROM suppliers_demo WHERE supplier_id = ?',
      params.supplierId
    );
    if (!sup) throw new AppError(404, 'NOT_FOUND', 'Supplier not found.');
    if (sup.status !== 'ACTIVE') {
      throw new AppError(409, 'SUPPLIER_INACTIVE', 'Cannot create PO for an inactive supplier.');
    }

    await assertSupplierPartsEligible(
      db,
      params.supplierId,
      params.lines.map((l) => l.partId)
    );

    let prLines: { pr_line_id: string; part_id: string; quantity: number }[] = [];
    if (params.prId) {
      const pr = await db.get<{ status: string }>('SELECT status FROM purchase_requests WHERE pr_id = ?', params.prId);
      if (!pr || (pr.status !== 'APPROVED' && pr.status !== 'CONVERTED_TO_PO')) {
        throw new AppError(409, 'INVALID_PR_STATE', 'Purchase Request must be APPROVED before converting to a PO.');
      }
      prLines = await db.all<{ pr_line_id: string; part_id: string; quantity: number }>(
        'SELECT pr_line_id, part_id, quantity FROM purchase_request_lines WHERE pr_id = ?',
        params.prId
      );
    }

    const poId = newId('PO');
    const poNumber = await nextDocNumber(db, 'purchase_orders', 'po_number', 'PO');
    const now = nowIso();

    await db.run(
      `INSERT INTO purchase_orders (po_id, po_number, pr_id, supplier_id, warehouse_id, order_date, expected_delivery_date, status, created_by, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, 'SYNTHETIC', 1)`,
      poId,
      poNumber,
      params.prId ?? null,
      params.supplierId,
      params.warehouseId,
      now.slice(0, 10),
      params.expectedDeliveryDate,
      params.actor.userId,
      now
    );

    for (const l of params.lines) {
      if (l.orderedQty <= 0) throw new AppError(400, 'VALIDATION_ERROR', 'Ordered quantity must be positive.');
      const resolvedPrLineId =
        l.prLineId ?? (params.prId ? prLines.find((pl) => pl.part_id === l.partId)?.pr_line_id ?? null : null);
      await db.run(
        "INSERT INTO purchase_order_lines (po_line_id, po_id, pr_line_id, part_id, ordered_qty, confirmed_qty, received_qty, unit) VALUES (?, ?, ?, ?, ?, 0, 0, 'units')",
        newId('POLN'),
        poId,
        resolvedPrLineId,
        l.partId,
        l.orderedQty
      );
    }

    if (params.prId && prLines.length > 0) {
      const orderedRows = await db.all<{ pr_line_id: string | null; part_id: string; total_ordered: number }>(
        `SELECT pol.pr_line_id, pol.part_id, COALESCE(SUM(pol.ordered_qty), 0) as total_ordered
         FROM purchase_order_lines pol
         JOIN purchase_orders po ON po.po_id = pol.po_id
         WHERE po.pr_id = ? AND po.status NOT IN ('CANCELLED', 'REJECTED')
         GROUP BY pol.pr_line_id, pol.part_id`,
        params.prId
      );
      const allLinesCovered = prLines.every((pl) => {
        const coveredQty = orderedRows
          .filter((row) => row.pr_line_id === pl.pr_line_id || (row.pr_line_id === null && row.part_id === pl.part_id))
          .reduce((sum, row) => sum + Number(row.total_ordered ?? 0), 0);
        return coveredQty >= Number(pl.quantity);
      });
      if (allLinesCovered) {
        await db.run("UPDATE purchase_requests SET status = 'CONVERTED_TO_PO' WHERE pr_id = ?", params.prId);
      }
    }

    await recordAuditLog(db, {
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

export async function updatePurchaseOrderDraft(
  db: DbClient,
  params: {
    poId: string;
    expectedDeliveryDate?: string;
    lines?: { prLineId?: string | null; partId: string; orderedQty: number }[];
    actor: AuthUser;
    requestId: string;
  }
) {
  return withTransaction(db, async () => {
    const po = await db.get<{ po_id: string; supplier_id: string; warehouse_id: string; status: string; expected_delivery_date: string }>(
      'SELECT * FROM purchase_orders WHERE po_id = ?',
      params.poId
    );
    if (!po) throw new AppError(404, 'NOT_FOUND', 'Purchase order not found.');
    await assertWarehouseScope(db, params.actor, po.warehouse_id, 'purchase order');
    if (po.status !== 'DRAFT') {
      throw new AppError(409, 'INVALID_STATE', `Only DRAFT POs can be edited (${po.status}).`);
    }

    if (params.expectedDeliveryDate) {
      await db.run('UPDATE purchase_orders SET expected_delivery_date = ? WHERE po_id = ?', params.expectedDeliveryDate, po.po_id);
    }

    if (params.lines) {
      if (!params.lines.length) throw new AppError(400, 'VALIDATION_ERROR', 'PO requires at least one line.');
      await assertSupplierPartsEligible(
        db,
        po.supplier_id,
        params.lines.map((l) => l.partId)
      );
      await db.run('DELETE FROM purchase_order_lines WHERE po_id = ?', po.po_id);
      for (const l of params.lines) {
        if (l.orderedQty <= 0) throw new AppError(400, 'VALIDATION_ERROR', 'Ordered quantity must be positive.');
        await db.run(
          "INSERT INTO purchase_order_lines (po_line_id, po_id, pr_line_id, part_id, ordered_qty, confirmed_qty, received_qty, unit) VALUES (?, ?, ?, ?, ?, 0, 0, 'units')",
          newId('POLN'),
          po.po_id,
          l.prLineId ?? null,
          l.partId,
          l.orderedQty
        );
      }
    }

    await recordAuditLog(db, {
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'PO_UPDATED',
      entityType: 'PURCHASE_ORDER',
      entityId: po.po_id,
      requestId: params.requestId,
    });
    return getPurchaseOrderById(db, po.po_id);
  });
}

export async function transitionPurchaseOrder(
  db: DbClient,
  params: { poId: string; action: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'SEND' | 'CANCEL'; comment?: string; actor: AuthUser; requestId: string }
) {
  return withTransaction(db, async () => {
    const po = await db.get<{
      po_id: string;
      po_number: string;
      supplier_id: string;
      warehouse_id: string;
      status: string;
      created_by: string;
    }>('SELECT * FROM purchase_orders WHERE po_id = ?', params.poId);
    if (!po) throw new AppError(404, 'NOT_FOUND', 'Purchase order not found.');
    await assertWarehouseScope(db, params.actor, po.warehouse_id, 'purchase order');

    const now = nowIso();
    let nextStatus = po.status;

    if (params.action === 'SUBMIT') {
      if (po.status !== 'DRAFT') throw new AppError(409, 'INVALID_STATE', 'Only DRAFT POs can be submitted for approval.');
      nextStatus = 'PENDING_APPROVAL';
      await db.run("UPDATE purchase_orders SET status = 'PENDING_APPROVAL' WHERE po_id = ?", po.po_id);
      await createApprovalRequest(db, {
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
      if (!params.actor.permissions.includes('procurement.approve') && !params.actor.permissions.includes('approvals.decide')) {
        throw new AppError(403, 'FORBIDDEN', 'Missing procurement.approve permission.');
      }
      if (po.created_by === params.actor.userId && params.actor.roleCode !== 'SYSTEM_ADMIN') {
        throw new AppError(403, 'SELF_APPROVAL_FORBIDDEN', 'Self-approval of Purchase Order is prohibited.');
      }
      nextStatus = 'APPROVED';
      await db.run(
        "UPDATE purchase_orders SET status = 'APPROVED', approved_by = ?, approved_at = ? WHERE po_id = ?",
        params.actor.userId,
        now,
        po.po_id
      );
      await db.run(
        "UPDATE approvals SET status = 'APPROVED', decided_by = ?, decided_at = ?, comment = ? WHERE entity_type = 'PURCHASE_ORDER' AND entity_id = ? AND status = 'PENDING'",
        params.actor.userId,
        now,
        params.comment ?? null,
        po.po_id
      );
    } else if (params.action === 'REJECT') {
      if (po.status !== 'PENDING_APPROVAL') {
        throw new AppError(409, 'INVALID_STATE', `Only PENDING_APPROVAL POs can be rejected (current: ${po.status}).`);
      }
      if (!params.actor.permissions.includes('procurement.approve') && !params.actor.permissions.includes('approvals.decide')) {
        throw new AppError(403, 'FORBIDDEN', 'Missing procurement.approve permission.');
      }
      if (!params.comment?.trim()) {
        throw new AppError(400, 'COMMENT_REQUIRED', 'A rejection comment is required when rejecting a Purchase Order.');
      }
      nextStatus = 'REJECTED';
      await db.run("UPDATE purchase_orders SET status = 'REJECTED' WHERE po_id = ?", po.po_id);
      await db.run(
        "UPDATE approvals SET status = 'REJECTED', decided_by = ?, decided_at = ?, comment = ? WHERE entity_type = 'PURCHASE_ORDER' AND entity_id = ? AND status = 'PENDING'",
        params.actor.userId,
        now,
        params.comment.trim(),
        po.po_id
      );
    } else if (params.action === 'SEND') {
      if (po.status !== 'APPROVED') throw new AppError(409, 'INVALID_STATE', 'PO must be APPROVED before sending to supplier.');
      nextStatus = 'SENT';
      await db.run("UPDATE purchase_orders SET status = 'SENT', sent_at = ? WHERE po_id = ?", now, po.po_id);
      const supUsers = await db.all<{ user_id: string }>(
        "SELECT user_id FROM users WHERE supplier_id = ? AND status = 'ACTIVE'",
        po.supplier_id
      );
      for (const u of supUsers) {
        await createNotification(db, {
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
      await db.run("UPDATE purchase_orders SET status = 'CANCELLED' WHERE po_id = ?", po.po_id);
      await db.run(
        "UPDATE approvals SET status = 'REJECTED', comment = 'PO cancelled' WHERE entity_type = 'PURCHASE_ORDER' AND entity_id = ? AND status = 'PENDING'",
        po.po_id
      );
    } else {
      throw new AppError(400, 'INVALID_ACTION', `Unsupported purchase order action: ${String(params.action)}`);
    }

    await recordWorkflowEvent(db, {
      eventType: `PurchaseOrder${params.action}`,
      aggregateType: 'PURCHASE_ORDER',
      aggregateId: po.po_id,
      previousStatus: po.status,
      newStatus: nextStatus,
      correlationId: `CORR-${po.po_id}`,
      actorId: params.actor.userId,
    });

    await recordAuditLog(db, {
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

export async function submitSupplierPoConfirmation(
  db: DbClient,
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
  return withTransaction(db, async () => {
    const po = await db.get<{ po_id: string; po_number: string; supplier_id: string; status: string }>(
      'SELECT * FROM purchase_orders WHERE po_id = ?',
      params.poId
    );
    if (!po) throw new AppError(404, 'NOT_FOUND', 'Purchase order not found.');
    if (po.supplier_id !== params.actor.supplierId) {
      throw new AppError(403, 'SUPPLIER_SCOPE_VIOLATION', 'Access denied: cannot confirm PO belonging to another supplier.');
    }
    if (!['SENT', 'ACKNOWLEDGED', 'PARTIALLY_CONFIRMED', 'PARTIALLY_RECEIVED'].includes(po.status)) {
      throw new AppError(409, 'INVALID_STATE', `PO ${po.po_number} is not open for supplier confirmation (${po.status}).`);
    }

    const line = await db.get<{ po_line_id: string; ordered_qty: number; confirmed_qty: number }>(
      'SELECT * FROM purchase_order_lines WHERE po_line_id = ? AND po_id = ?',
      params.poLineId,
      po.po_id
    );
    if (!line) throw new AppError(404, 'NOT_FOUND', 'PO line not found.');
    if (params.confirmedQty < 0 || params.confirmedQty > Number(line.ordered_qty)) {
      throw new AppError(400, 'VALIDATION_ERROR', `Confirmed qty (${params.confirmedQty}) cannot exceed ordered qty (${line.ordered_qty}).`);
    }
    if (params.confirmationType === 'EXCEPTION' && !params.exceptionNote?.trim()) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Exception note is required for EXCEPTION confirmations.');
    }

    const confId = newId('CNF');
    const now = nowIso();
    await db.run(
      `INSERT INTO supplier_confirmations (confirmation_id, po_id, po_line_id, supplier_id, confirmation_type, confirmed_qty, eta_date, exception_note, submitted_by, submitted_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNTHETIC', 1)`,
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

    await db.run('UPDATE purchase_order_lines SET confirmed_qty = ? WHERE po_line_id = ?', params.confirmedQty, line.po_line_id);

    const allLines = await db.all<{ ordered_qty: number; confirmed_qty: number }>(
      'SELECT ordered_qty, confirmed_qty FROM purchase_order_lines WHERE po_id = ?',
      po.po_id
    );
    const fullyConfirmed = allLines.every((l) => Number(l.confirmed_qty) >= Number(l.ordered_qty));
    const nextStatus = fullyConfirmed ? 'ACKNOWLEDGED' : 'PARTIALLY_CONFIRMED';
    await db.run('UPDATE purchase_orders SET status = ? WHERE po_id = ?', nextStatus, po.po_id);

    await notifyRole(db, 'PROCUREMENT_OFFICER', {
      title: `Supplier Confirmation: ${po.po_number}`,
      message: `${params.confirmationType} confirmation (${params.confirmedQty} units, ETA ${params.etaDate}) posted.`,
      targetRoute: `/app/procurement/purchase-orders/${po.po_id}`,
      entityType: 'PURCHASE_ORDER',
      entityId: po.po_id,
    });
    await notifyRole(db, 'WAREHOUSE_STAFF', {
      title: `Inbound Projected: ${po.po_number}`,
      message: `Supplier confirmed ${params.confirmedQty} units arriving ${params.etaDate}. Ready for GRN upon physical receipt.`,
      targetRoute: '/app/inventory/goods-receipts',
      entityType: 'PURCHASE_ORDER',
      entityId: po.po_id,
    });

    await recordAuditLog(db, {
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

/**
 * P1 FR-SUP-09: Procurement & Supplier Collaboration KPIs
 */
export async function getProcurementKpis(db: DbClient) {
  const totalSuppliers = Number(
    (await db.get<{ cnt: number }>("SELECT COUNT(*) as cnt FROM suppliers_demo WHERE status = 'ACTIVE'"))?.cnt ?? 0
  );
  const assessedSuppliers = Number(
    (
      await db.get<{ cnt: number }>(
        "SELECT COUNT(DISTINCT supplier_id) as cnt FROM supplier_assessments WHERE status IN ('SUBMITTED','UNDER_REVIEW','REVIEWED')"
      )
    )?.cnt ?? 0
  );
  const avgScoreRow = await db.get<{ avg_score: number | null }>(
    'SELECT AVG(total_score) as avg_score FROM supplier_assessments'
  );
  const avgAssessmentScore =
    avgScoreRow?.avg_score !== null && avgScoreRow?.avg_score !== undefined
      ? Number(Number(avgScoreRow.avg_score).toFixed(1))
      : 0;

  const totalCars = Number((await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM corrective_actions'))?.cnt ?? 0);
  const closedCars = Number(
    (await db.get<{ cnt: number }>("SELECT COUNT(*) as cnt FROM corrective_actions WHERE status IN ('CLOSED','VERIFIED')"))?.cnt ?? 0
  );
  const todayStr = nowIso().slice(0, 10);
  const overdueCars = Number(
    (
      await db.get<{ cnt: number }>(
        "SELECT COUNT(*) as cnt FROM corrective_actions WHERE status NOT IN ('CLOSED','VERIFIED') AND due_date < ?",
        todayStr
      )
    )?.cnt ?? 0
  );

  const sentOrBeyondPos = Number(
    (
      await db.get<{ cnt: number }>(
        "SELECT COUNT(*) as cnt FROM purchase_orders WHERE status IN ('SENT','ACKNOWLEDGED','PARTIALLY_CONFIRMED','PARTIALLY_RECEIVED','RECEIVED','CLOSED')"
      )
    )?.cnt ?? 0
  );
  const confirmedPos = Number(
    (
      await db.get<{ cnt: number }>(
        "SELECT COUNT(*) as cnt FROM purchase_orders WHERE status IN ('ACKNOWLEDGED','PARTIALLY_CONFIRMED','PARTIALLY_RECEIVED','RECEIVED','CLOSED')"
      )
    )?.cnt ?? 0
  );

  const receivedPos = await db.all<{ po_id: string; expected_delivery_date: string; last_grn_at: string }>(
    `SELECT po.po_id, po.expected_delivery_date, MAX(gr.posted_at) as last_grn_at
     FROM purchase_orders po
     JOIN goods_receipts gr ON gr.source_type = 'SUPPLIER_PO' AND gr.source_id = po.po_id
     WHERE po.status IN ('RECEIVED','PARTIALLY_RECEIVED','CLOSED')
     GROUP BY po.po_id, po.expected_delivery_date`
  );

  const onTimeCount = receivedPos.filter((r) => String(r.last_grn_at).slice(0, 10) <= r.expected_delivery_date).length;

  const activePoLines = await db.all<{ ordered_qty: number; unit_price: number | null }>(
    `SELECT l.ordered_qty, sp.unit_price
     FROM purchase_order_lines l
     JOIN purchase_orders po ON po.po_id = l.po_id
     LEFT JOIN supplier_parts_demo sp ON sp.supplier_id = po.supplier_id AND sp.part_id = l.part_id
     WHERE po.status NOT IN ('CANCELLED', 'REJECTED')`
  );
  const activePoValuation = calculatePoValuation({
    lines: activePoLines.map((l) => ({
      orderedQty: Number(l.ordered_qty ?? 0),
      unitPrice: l.unit_price !== null && l.unit_price !== undefined ? Number(l.unit_price) : null,
    })),
  });

  const rawPerSupplier = await db.all<{
    supplier_id: string;
    supplier_code: string;
    supplier_name: string;
    po_count: number;
    raw_avg_score: number | null;
    open_cars: number;
  }>(
    `SELECT s.supplier_id, s.supplier_code, s.supplier_name,
            COUNT(DISTINCT po.po_id) as po_count,
            AVG(sa.total_score) as raw_avg_score,
            SUM(CASE WHEN ca.status NOT IN ('CLOSED','VERIFIED') AND ca.action_id IS NOT NULL THEN 1 ELSE 0 END) as open_cars
     FROM suppliers_demo s
     LEFT JOIN purchase_orders po ON po.supplier_id = s.supplier_id
     LEFT JOIN supplier_assessments sa ON sa.supplier_id = s.supplier_id
     LEFT JOIN corrective_actions ca ON ca.supplier_id = s.supplier_id
     GROUP BY s.supplier_id, s.supplier_code, s.supplier_name
     ORDER BY s.supplier_code ASC`
  );

  const perSupplier = rawPerSupplier.map((r) => ({
    supplier_id: r.supplier_id,
    supplier_code: r.supplier_code,
    supplier_name: r.supplier_name,
    po_count: Number(r.po_count ?? 0),
    avg_score: r.raw_avg_score !== null && r.raw_avg_score !== undefined ? Number(Number(r.raw_avg_score).toFixed(1)) : 0,
    open_cars: Number(r.open_cars ?? 0),
  }));

  return {
    dataStatus: 'SYNTHETIC',
    summary: {
      activeSuppliers: totalSuppliers,
      assessmentCoveragePct: totalSuppliers > 0 ? Number(((assessedSuppliers / totalSuppliers) * 100).toFixed(1)) : 0,
      avgAssessmentScore,
      totalCorrectiveActions: totalCars,
      carClosureRatePct: totalCars > 0 ? Number(((closedCars / totalCars) * 100).toFixed(1)) : 100,
      overdueCars,
      poConfirmationRatePct: sentOrBeyondPos > 0 ? Number(((confirmedPos / sentOrBeyondPos) * 100).toFixed(1)) : 0,
      supplierOtdPct: receivedPos.length > 0 ? Number(((onTimeCount / receivedPos.length) * 100).toFixed(1)) : null,
      receivedPoSampleSize: receivedPos.length,
      totalActivePoValue: activePoValuation.estimatedTotalValue,
      pricedActivePoLines: activePoValuation.pricedLineCount,
      totalActivePoLines: activePoValuation.totalLineCount,
    },
    perSupplier,
  };
}
