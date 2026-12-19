import crypto from 'node:crypto';
import type { DbClient } from '../db/adapter.ts';
export { isUniqueConstraintError } from '../db/adapter.ts';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8).toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function sha256(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export async function nextDocNumber(db: DbClient, table: string, _col: string, prefix: string): Promise<string> {
  const row = await db.get<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM ${table}`);
  const seq = String(Number(row?.cnt ?? 0) + 1).padStart(4, '0');
  return `${prefix}-2026-${seq}`;
}

export async function withIdempotency<T>(
  db: DbClient,
  key: string | undefined,
  endpoint: string,
  actorId: string,
  payload: unknown,
  fn: () => Promise<{ statusCode: number; body: T }>
): Promise<{ statusCode: number; body: T; replayed: boolean }> {
  if (!key) {
    const out = await fn();
    return { ...out, replayed: false };
  }
  const payloadHash = sha256(JSON.stringify(payload ?? {}));
  const existing = await db.get<{
    endpoint: string;
    actor_id: string;
    payload_hash: string;
    status_code: number;
    response_json: string;
  }>('SELECT endpoint, actor_id, payload_hash, status_code, response_json FROM idempotency_keys WHERE idempotency_key = ?', key);

  if (existing) {
    if (existing.endpoint !== endpoint || existing.actor_id !== actorId || existing.payload_hash !== payloadHash) {
      throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key reused with a different endpoint, actor, or payload.');
    }
    return {
      statusCode: existing.status_code,
      body: JSON.parse(existing.response_json) as T,
      replayed: true,
    };
  }

  const result = await fn();
  await db.run(
    'INSERT INTO idempotency_keys (idempotency_key, endpoint, actor_id, payload_hash, status_code, response_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    key,
    endpoint,
    actorId,
    payloadHash,
    result.statusCode,
    JSON.stringify(result.body),
    nowIso()
  );

  return { ...result, replayed: false };
}

export function sanitizeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

