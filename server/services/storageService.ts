import fs from 'node:fs';
import path from 'node:path';
import type { DbClient } from '../db/adapter.ts';
import { getSupabaseServiceClient, getSupabaseStatus } from '../db/supabaseClient.ts';
import type { AuthUser } from './authService.ts';
import { AppError, newId, nowIso, sha256 } from './helpers.ts';
import { recordAuditLog } from './workflowService.ts';

export function assertLocalStorageAllowed(): void {
  if (process.env.VERCEL === '1') {
    throw new AppError(503, 'STORAGE_UNAVAILABLE', 'File upload requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY on Vercel.');
  }
}

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

function detectMagicMime(buf: Buffer): string | null {
  if (buf.length < 4) return null;
  if (buf.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

async function assertEntityUploadOrReadAccess(
  db: DbClient,
  actor: AuthUser,
  entityType: string,
  entityId: string,
  mode: 'READ' | 'WRITE'
): Promise<void> {
  const normType = entityType.toUpperCase();
  if (actor.roleCode === 'SUPPLIER_PORTAL_USER') {
    if (!actor.supplierId) throw new AppError(403, 'FORBIDDEN', 'Supplier account missing supplier scope.');
    if (normType === 'CORRECTIVE_ACTION') {
      const row = await db.get<{ supplier_id: string }>('SELECT supplier_id FROM corrective_actions WHERE action_id = ?', entityId);
      if (!row) throw new AppError(404, 'NOT_FOUND', 'Corrective action not found.');
      if (row.supplier_id !== actor.supplierId) {
        throw new AppError(403, 'FORBIDDEN', 'Cannot access another supplier corrective action.');
      }
      return;
    }
    if (normType === 'SUPPLIER_ASSESSMENT' && mode === 'READ') {
      const row = await db.get<{ supplier_id: string }>('SELECT supplier_id FROM supplier_assessments WHERE assessment_id = ?', entityId);
      if (!row || row.supplier_id !== actor.supplierId) {
        throw new AppError(403, 'FORBIDDEN', 'Cannot access another supplier assessment.');
      }
      return;
    }
    if (normType === 'PURCHASE_ORDER') {
      const row = await db.get<{ supplier_id: string }>('SELECT supplier_id FROM purchase_orders WHERE po_id = ?', entityId);
      if (!row) throw new AppError(404, 'NOT_FOUND', 'Purchase order not found.');
      if (row.supplier_id !== actor.supplierId) {
        throw new AppError(403, 'FORBIDDEN', 'Cannot access another supplier purchase order.');
      }
      return;
    }
    throw new AppError(403, 'FORBIDDEN', 'Supplier portal cannot access attachments for this entity.');
  }

  if (normType === 'CORRECTIVE_ACTION' || normType === 'SUPPLIER_ASSESSMENT' || normType === 'PURCHASE_ORDER') {
    const perm = mode === 'WRITE' ? 'procurement.write' : 'procurement.read';
    if (!actor.permissions.includes(perm)) {
      throw new AppError(403, 'FORBIDDEN', `Role ${actor.roleCode} lacks ${perm}.`);
    }
    return;
  }
  if (normType === 'SHIPMENT' || normType === 'PROOF_OF_DELIVERY') {
    const perm = mode === 'WRITE' ? 'logistics.write' : 'logistics.read';
    if (!actor.permissions.includes(perm)) {
      throw new AppError(403, 'FORBIDDEN', `Role ${actor.roleCode} lacks ${perm}.`);
    }
    return;
  }
  if (normType === 'IMPORT_BATCH') {
    const perm = mode === 'WRITE' ? 'data.write' : 'data.read';
    if (!actor.permissions.includes(perm)) {
      throw new AppError(403, 'FORBIDDEN', `Role ${actor.roleCode} lacks ${perm}.`);
    }
    return;
  }
  if (!actor.permissions.includes('admin.users')) {
    throw new AppError(403, 'FORBIDDEN', `Unsupported attachment entity type: ${entityType}.`);
  }
}

export async function saveAttachment(
  db: DbClient,
  params: {
    entityType: string;
    entityId: string;
    fileName: string;
    buffer: Buffer;
    uploadDir: string;
    actor: AuthUser;
    requestId: string;
  }
) {
  const normType = params.entityType.trim().toUpperCase();
  await assertEntityUploadOrReadAccess(db, params.actor, normType, params.entityId, 'WRITE');

  if (!params.buffer || params.buffer.length === 0) {
    throw new AppError(400, 'EMPTY_FILE', 'Uploaded file cannot be empty.');
  }
  if (params.buffer.length > MAX_ATTACHMENT_BYTES) {
    throw new AppError(400, 'FILE_TOO_LARGE', 'Attachment exceeds maximum 10 MB limit.');
  }

  const ext = path.extname(params.fileName).toLowerCase();
  const expectedMime = ALLOWED_MIME_BY_EXT[ext];
  if (!expectedMime) {
    throw new AppError(400, 'INVALID_FILE_TYPE', 'Only .pdf, .png, .jpg, .jpeg, and .webp attachments are allowed.');
  }

  const detectedMime = detectMagicMime(params.buffer);
  if (!detectedMime || detectedMime !== expectedMime) {
    throw new AppError(400, 'MIME_MISMATCH', 'File contents do not match the declared attachment file extension.');
  }

  const safeBase = path.basename(params.fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
  const attachmentId = newId('ATT');
  const checksum = sha256(params.buffer);
  const keyRel = `${normType.toLowerCase()}/${attachmentId}_${safeBase}`;

  const sbClient = getSupabaseServiceClient();
  const sbStatus = getSupabaseStatus();
  let backend: 'SUPABASE_PRIVATE' | 'LOCAL_PRIVATE' = 'LOCAL_PRIVATE';

  if (sbClient) {
    const { error } = await sbClient.storage.from(sbStatus.storageBucket).upload(keyRel, params.buffer, {
      contentType: detectedMime,
      upsert: false,
    });
    // No disk fallback here: a silent local copy would leave the data outside Supabase.
    if (error) {
      throw new AppError(502, 'STORAGE_UPLOAD_FAILED', `Supabase Storage upload failed: ${error.message}`);
    }
    backend = 'SUPABASE_PRIVATE';
  }

  if (backend === 'LOCAL_PRIVATE') {
    assertLocalStorageAllowed();
    const rootDir = path.resolve(params.uploadDir, 'attachments');
    const destPath = path.resolve(rootDir, keyRel);
    if (!destPath.startsWith(rootDir + path.sep)) {
      throw new AppError(400, 'INVALID_PATH', 'Attachment storage path traversal blocked.');
    }
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, params.buffer);
  }

  const now = nowIso();
  await db.run(
    `INSERT INTO attachments (attachment_id, entity_type, entity_id, file_name, mime_type, file_size_bytes, checksum_sha256, storage_backend, storage_key, uploaded_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    attachmentId,
    normType,
    params.entityId,
    safeBase,
    detectedMime,
    params.buffer.length,
    checksum,
    backend,
    keyRel,
    params.actor.userId,
    now
  );

  await recordAuditLog(db, {
    actorId: params.actor.userId,
    actorEmail: params.actor.email,
    action: 'ATTACHMENT_UPLOADED',
    entityType: normType,
    entityId: params.entityId,
    after: { attachmentId, fileName: safeBase, mimeType: detectedMime, sizeBytes: params.buffer.length, backend },
    requestId: params.requestId,
  });

  return db.get('SELECT * FROM attachments WHERE attachment_id = ?', attachmentId);
}

export async function listAttachmentsForEntity(
  db: DbClient,
  actor: AuthUser,
  entityType: string,
  entityId: string
) {
  const normType = entityType.trim().toUpperCase();
  await assertEntityUploadOrReadAccess(db, actor, normType, entityId, 'READ');
  return db.all(
    `SELECT a.*, u.display_name as uploaded_by_name
     FROM attachments a
     LEFT JOIN users u ON u.user_id = a.uploaded_by
     WHERE a.entity_type = ? AND a.entity_id = ?
     ORDER BY a.created_at DESC`,
    normType,
    entityId
  );
}

export async function downloadAttachment(
  db: DbClient,
  attachmentId: string,
  actor: AuthUser,
  uploadDir: string
): Promise<{
  record: {
    attachment_id: string;
    entity_type: string;
    entity_id: string;
    file_name: string;
    mime_type: string;
    storage_backend: 'LOCAL_PRIVATE' | 'SUPABASE_PRIVATE';
    storage_key: string;
  };
  buffer: Buffer;
}> {
  const record = await db.get<{
    attachment_id: string;
    entity_type: string;
    entity_id: string;
    file_name: string;
    mime_type: string;
    storage_backend: 'LOCAL_PRIVATE' | 'SUPABASE_PRIVATE';
    storage_key: string;
  }>('SELECT * FROM attachments WHERE attachment_id = ?', attachmentId);
  if (!record) {
    throw new AppError(404, 'NOT_FOUND', 'Attachment not found.');
  }
  await assertEntityUploadOrReadAccess(db, actor, record.entity_type, record.entity_id, 'READ');

  if (record.storage_backend === 'SUPABASE_PRIVATE') {
    const sbClient = getSupabaseServiceClient();
    const sbStatus = getSupabaseStatus();
    if (!sbClient) {
      throw new AppError(503, 'STORAGE_UNAVAILABLE', 'Supabase service role credentials are not configured for download.');
    }
    const { data, error } = await sbClient.storage.from(sbStatus.storageBucket).download(record.storage_key);
    if (error || !data) {
      throw new AppError(404, 'STORAGE_OBJECT_MISSING', 'Attachment object not found in private bucket.');
    }
    const arrayBuf = await data.arrayBuffer();
    return { record, buffer: Buffer.from(arrayBuf) };
  }

  const rootDir = path.resolve(uploadDir, 'attachments');
  const filePath = path.resolve(rootDir, record.storage_key);
  if (!filePath.startsWith(rootDir + path.sep) || !fs.existsSync(filePath)) {
    throw new AppError(404, 'STORAGE_OBJECT_MISSING', 'Attachment file missing from private storage.');
  }
  return { record, buffer: fs.readFileSync(filePath) };
}

