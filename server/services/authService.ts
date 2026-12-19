import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { DbClient } from '../db/adapter.ts';
import { AppError, newId, nowIso, sha256 } from './helpers.ts';
import { hashPassword, verifyPassword } from '../db/seed.ts';
import { withTransaction } from '../db/connection.ts';

export interface AuthUser {
  userId: string;
  email: string;
  displayName: string;
  roleId: string;
  roleCode: string;
  roleName: string;
  supplierId: string | null;
  regionScope: string | null;
  permissions: string[];
  sessionId: string;
}

export const SESSION_COOKIE_NAME = 'scm_nexus_session';
const SESSION_TTL_HOURS = 12;
const MAX_LOGIN_ATTEMPTS = 5;
const LOCK_MINUTES = 5;

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    result[key] = decodeURIComponent(val);
  }
  return result;
}

export function extractSessionToken(req: Request): { token: string | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, viaCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return { token: cookies[SESSION_COOKIE_NAME], viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

export function setSessionCookie(res: Response, token: string): void {
  const isProd = process.env.NODE_ENV === 'production';
  const isSecureReq = Boolean(res.req?.secure || res.req?.headers['x-forwarded-proto'] === 'https');
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${SESSION_TTL_HOURS * 3600}`,
  ];
  if (isProd || isSecureReq || process.env.FORCE_SECURE_COOKIES === 'true') {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: Response): void {
  const isProd = process.env.NODE_ENV === 'production';
  const isSecureReq = Boolean(res.req?.secure || res.req?.headers['x-forwarded-proto'] === 'https');
  const parts = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isProd || isSecureReq || process.env.FORCE_SECURE_COOKIES === 'true') {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export async function loadUserFromSession(db: DbClient, rawToken: string): Promise<AuthUser | null> {
  const tokenHash = sha256(rawToken);
  const row = await db.get<{
    session_id: string;
    expires_at: string;
    revoked_at: string | null;
    user_id: string;
    email: string;
    display_name: string;
    role_id: string;
    supplier_id: string | null;
    region_scope: string | null;
    status: string;
    role_code: string;
    role_name: string;
    role_active: number;
  }>(
    `SELECT s.session_id, s.expires_at, s.revoked_at,
            u.user_id, u.email, u.display_name, u.role_id, u.supplier_id, u.region_scope, u.status,
            r.role_code, r.role_name, r.is_active as role_active
     FROM sessions s
     JOIN users u ON u.user_id = s.user_id
     JOIN roles r ON r.role_id = u.role_id
     WHERE s.token_hash = ?`,
    tokenHash
  );

  if (!row) return null;
  if (row.revoked_at !== null) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) return null;
  if (row.status !== 'ACTIVE' || Number(row.role_active) !== 1) return null;

  const perms = await db.all<{ permission_code: string }>(
    `SELECT p.permission_code
     FROM role_permissions rp
     JOIN permissions p ON p.permission_id = rp.permission_id
     WHERE rp.role_id = ?`,
    row.role_id
  );

  return {
    userId: row.user_id,
    email: row.email,
    displayName: row.display_name,
    roleId: row.role_id,
    roleCode: row.role_code,
    roleName: row.role_name,
    supplierId: row.supplier_id,
    regionScope: row.region_scope,
    permissions: perms.map((p) => p.permission_code),
    sessionId: row.session_id,
  };
}

export async function loginUser(
  db: DbClient,
  params: { email: string; password: string; ipOrKey: string; requestId: string }
): Promise<{ token: string; user: AuthUser }> {
  const emailNorm = params.email.trim().toLowerCase();
  if (!emailNorm || !params.password) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Email and password are required.');
  }

  const limitKey = `${emailNorm}|${params.ipOrKey}`;
  const rl = await db.get<{ attempts: number; window_start: string; locked_until: string | null }>(
    'SELECT attempts, window_start, locked_until FROM login_rate_limits WHERE key = ?',
    limitKey
  );

  if (rl?.locked_until && new Date(rl.locked_until).getTime() > Date.now()) {
    throw new AppError(429, 'RATE_LIMITED', 'Too many failed login attempts. Please wait a few minutes and try again.');
  }

  const userRow = await db.get<{
    user_id: string;
    email: string;
    password_hash: string;
    display_name: string;
    role_id: string;
    supplier_id: string | null;
    region_scope: string | null;
    status: string;
    role_code: string;
    role_name: string;
    role_active: number;
  }>(
    `SELECT u.user_id, u.email, u.password_hash, u.display_name, u.role_id, u.supplier_id, u.region_scope, u.status,
            r.role_code, r.role_name, r.is_active as role_active
     FROM users u
     JOIN roles r ON r.role_id = u.role_id
     WHERE lower(u.email) = ?`,
    emailNorm
  );

  const passwordValid = userRow ? verifyPassword(params.password, userRow.password_hash) : false;

  if (!userRow || !passwordValid || userRow.status !== 'ACTIVE' || Number(userRow.role_active) !== 1) {
    const nextAttempts = Number(rl?.attempts ?? 0) + 1;
    const lockedUntil =
      nextAttempts >= MAX_LOGIN_ATTEMPTS ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : null;
    await db.run(
      `INSERT INTO login_rate_limits (key, attempts, window_start, locked_until)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET attempts = ?, locked_until = ?`,
      limitKey,
      nextAttempts,
      nowIso(),
      lockedUntil,
      nextAttempts,
      lockedUntil
    );

    await db.run(
      `INSERT INTO audit_logs (audit_id, actor_id, actor_email, action, entity_type, entity_id, before_json, after_json, reason, request_id, correlation_id, occurred_at)
       VALUES (?, ?, ?, 'LOGIN_FAILED', 'AUTH', ?, NULL, NULL, 'Invalid credentials or inactive account', ?, NULL, ?)`,
      newId('AUD'),
      userRow?.user_id ?? 'ANONYMOUS',
      emailNorm,
      userRow?.user_id ?? emailNorm,
      params.requestId,
      nowIso()
    );

    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256(rawToken);
  const sessionId = newId('SES');
  const issuedAt = nowIso();
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600_000).toISOString();

  await withTransaction(db, async () => {
    await db.run('DELETE FROM login_rate_limits WHERE key = ?', limitKey);
    await db.run(
      'INSERT INTO sessions (session_id, user_id, token_hash, issued_at, expires_at, revoked_at) VALUES (?, ?, ?, ?, ?, NULL)',
      sessionId,
      userRow.user_id,
      tokenHash,
      issuedAt,
      expiresAt
    );

    await db.run(
      `INSERT INTO audit_logs (audit_id, actor_id, actor_email, action, entity_type, entity_id, before_json, after_json, reason, request_id, correlation_id, occurred_at)
       VALUES (?, ?, ?, 'LOGIN_SUCCEEDED', 'SESSION', ?, NULL, ?, 'User signed in', ?, NULL, ?)`,
      newId('AUD'),
      userRow.user_id,
      userRow.email,
      sessionId,
      JSON.stringify({ roleCode: userRow.role_code }),
      params.requestId,
      issuedAt
    );
  });

  const authUser = (await loadUserFromSession(db, rawToken))!;
  return { token: rawToken, user: authUser };
}

export async function logoutSession(
  db: DbClient,
  sessionId: string,
  actorId: string,
  actorEmail: string,
  requestId: string
): Promise<void> {
  const now = nowIso();
  await withTransaction(db, async () => {
    await db.run('UPDATE sessions SET revoked_at = ? WHERE session_id = ?', now, sessionId);
    await db.run(
      `INSERT INTO audit_logs (audit_id, actor_id, actor_email, action, entity_type, entity_id, before_json, after_json, reason, request_id, correlation_id, occurred_at)
       VALUES (?, ?, ?, 'LOGOUT', 'SESSION', ?, NULL, NULL, 'User signed out', ?, NULL, ?)`,
      newId('AUD'),
      actorId,
      actorEmail,
      sessionId,
      requestId,
      now
    );
  });
}

export async function createPasswordResetRequest(
  db: DbClient,
  email: string,
  requestId: string
): Promise<{ accepted: true; devResetToken?: string }> {
  const emailNorm = email.trim().toLowerCase();
  const user = await db.get<{ user_id: string; email: string; status: string }>(
    'SELECT user_id, email, status FROM users WHERE lower(email) = ?',
    emailNorm
  );

  if (!user || user.status !== 'ACTIVE') {
    return { accepted: true };
  }

  const rawToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = sha256(rawToken);
  const now = nowIso();
  const expiresAt = new Date(Date.now() + 20 * 60_000).toISOString();

  await withTransaction(db, async () => {
    await db.run(
      'INSERT INTO password_reset_tokens (token_id, user_id, token_hash, expires_at, used_at, created_at) VALUES (?, ?, ?, ?, NULL, ?)',
      newId('RST'),
      user.user_id,
      tokenHash,
      expiresAt,
      now
    );

    await db.run(
      `INSERT INTO audit_logs (audit_id, actor_id, actor_email, action, entity_type, entity_id, before_json, after_json, reason, request_id, correlation_id, occurred_at)
       VALUES (?, ?, ?, 'PASSWORD_RESET_REQUESTED', 'USER', ?, NULL, NULL, 'Password reset token generated', ?, NULL, ?)`,
      newId('AUD'),
      user.user_id,
      user.email,
      user.user_id,
      requestId,
      now
    );
  });

  const exposeDevToken = process.env.NODE_ENV !== 'production';
  return exposeDevToken ? { accepted: true, devResetToken: rawToken } : { accepted: true };
}

export async function dispatchPasswordResetWithEmail(
  db: DbClient,
  email: string,
  requestId: string
): Promise<{ accepted: true; devResetToken?: string; emailTransport: 'SMTP' | 'DEV_FALLBACK' }> {
  const res = await createPasswordResetRequest(db, email, requestId);
  if (res.devResetToken) {
    const { sendPasswordResetEmail } = await import('./emailService.ts');
    const mailResult = await sendPasswordResetEmail({ to: email.trim().toLowerCase(), resetToken: res.devResetToken });
    return { ...res, emailTransport: mailResult.transport };
  }
  return { accepted: true, emailTransport: 'DEV_FALLBACK' };
}

export async function completePasswordReset(
  db: DbClient,
  params: { token: string; newPassword: string; requestId: string }
): Promise<void> {
  if (!params.token || !params.newPassword || params.newPassword.length < 10) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Reset token and a new password of at least 10 characters are required.');
  }
  const tokenHash = sha256(params.token.trim());
  const row = await db.get<{ token_id: string; user_id: string; expires_at: string; used_at: string | null; email: string }>(
    `SELECT t.token_id, t.user_id, t.expires_at, t.used_at, u.email
     FROM password_reset_tokens t
     JOIN users u ON u.user_id = t.user_id
     WHERE t.token_hash = ?`,
    tokenHash
  );

  if (!row || row.used_at !== null || new Date(row.expires_at).getTime() <= Date.now()) {
    throw new AppError(400, 'INVALID_RESET_TOKEN', 'Reset token is invalid, expired, or has already been used.');
  }

  const now = nowIso();
  const newHash = hashPassword(params.newPassword);

  await withTransaction(db, async () => {
    await db.run('UPDATE users SET password_hash = ?, updated_at = ? WHERE user_id = ?', newHash, now, row.user_id);
    await db.run('UPDATE password_reset_tokens SET used_at = ? WHERE token_id = ?', now, row.token_id);
    await db.run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', now, row.user_id);

    await db.run(
      `INSERT INTO audit_logs (audit_id, actor_id, actor_email, action, entity_type, entity_id, before_json, after_json, reason, request_id, correlation_id, occurred_at)
       VALUES (?, ?, ?, 'PASSWORD_RESET_COMPLETED', 'USER', ?, NULL, NULL, 'Password updated and prior sessions invalidated', ?, NULL, ?)`,
      newId('AUD'),
      row.user_id,
      row.email,
      row.user_id,
      params.requestId,
      now
    );
  });
}

export async function listUserSessions(db: DbClient, userId: string, currentSessionId: string) {
  const rows = await db.all<{ session_id: string; issued_at: string; expires_at: string; revoked_at: string | null }>(
    `SELECT session_id, issued_at, expires_at, revoked_at
     FROM sessions
     WHERE user_id = ?
     ORDER BY issued_at DESC
     LIMIT 25`,
    userId
  );

  return rows.map((r) => ({
    ...r,
    is_current: r.session_id === currentSessionId,
    is_active: r.revoked_at === null && new Date(r.expires_at).getTime() > Date.now(),
  }));
}

export async function revokeUserSession(
  db: DbClient,
  params: { userId: string; actorEmail: string; targetSessionId: string; requestId: string }
) {
  const target = await db.get<{ session_id: string; user_id: string; revoked_at: string | null }>(
    'SELECT session_id, user_id, revoked_at FROM sessions WHERE session_id = ?',
    params.targetSessionId
  );
  if (!target || target.user_id !== params.userId) {
    throw new AppError(404, 'NOT_FOUND', 'Session not found.');
  }
  const now = nowIso();
  if (!target.revoked_at) {
    await withTransaction(db, async () => {
      await db.run('UPDATE sessions SET revoked_at = ? WHERE session_id = ?', now, target.session_id);
      await db.run(
        `INSERT INTO audit_logs (audit_id, actor_id, actor_email, action, entity_type, entity_id, before_json, after_json, reason, request_id, correlation_id, occurred_at)
         VALUES (?, ?, ?, 'SESSION_REVOKED', 'SESSION', ?, NULL, NULL, 'User revoked active session', ?, NULL, ?)`,
        newId('AUD'),
        params.userId,
        params.actorEmail,
        target.session_id,
        params.requestId,
        now
      );
    });
  }
  return { session_id: target.session_id, revoked_at: target.revoked_at || now };
}

export async function updateUserProfile(
  db: DbClient,
  params: { userId: string; actorEmail: string; displayName: string; requestId: string }
) {
  const clean = params.displayName.trim();
  if (clean.length < 2) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Display name must be at least 2 characters.');
  }
  const now = nowIso();
  await withTransaction(db, async () => {
    const existing = await db.get<{ display_name: string }>('SELECT display_name FROM users WHERE user_id = ?', params.userId);
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'User not found.');
    await db.run('UPDATE users SET display_name = ?, updated_at = ? WHERE user_id = ?', clean, now, params.userId);
    await db.run(
      `INSERT INTO audit_logs (audit_id, actor_id, actor_email, action, entity_type, entity_id, before_json, after_json, reason, request_id, correlation_id, occurred_at)
       VALUES (?, ?, ?, 'PROFILE_UPDATED', 'USER', ?, ?, ?, 'User updated profile display name', ?, NULL, ?)`,
      newId('AUD'),
      params.userId,
      params.actorEmail,
      params.userId,
      JSON.stringify({ displayName: existing.display_name }),
      JSON.stringify({ displayName: clean }),
      params.requestId,
      now
    );
  });
  return { userId: params.userId, displayName: clean };
}

export async function changeUserPassword(
  db: DbClient,
  params: {
    userId: string;
    actorEmail: string;
    currentSessionId: string;
    currentPassword: string;
    newPassword: string;
    requestId: string;
  }
) {
  if (!params.newPassword || params.newPassword.length < 10) {
    throw new AppError(400, 'VALIDATION_ERROR', 'New password must be at least 10 characters.');
  }
  const row = await db.get<{ password_hash: string }>('SELECT password_hash FROM users WHERE user_id = ?', params.userId);
  if (!row || !verifyPassword(params.currentPassword, row.password_hash)) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Current password is incorrect.');
  }
  const now = nowIso();
  const nextHash = hashPassword(params.newPassword);
  await withTransaction(db, async () => {
    await db.run('UPDATE users SET password_hash = ?, updated_at = ? WHERE user_id = ?', nextHash, now, params.userId);
    await db.run(
      'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND session_id != ? AND revoked_at IS NULL',
      now,
      params.userId,
      params.currentSessionId
    );
    await db.run(
      `INSERT INTO audit_logs (audit_id, actor_id, actor_email, action, entity_type, entity_id, before_json, after_json, reason, request_id, correlation_id, occurred_at)
       VALUES (?, ?, ?, 'PASSWORD_CHANGED', 'USER', ?, NULL, NULL, 'Password changed from account settings; other sessions revoked', ?, NULL, ?)`,
      newId('AUD'),
      params.userId,
      params.actorEmail,
      params.userId,
      params.requestId,
      now
    );
  });
  return { passwordChanged: true };
}

export function buildAuthMiddleware(db: DbClient) {
  function requireAuth(req: Request, _res: Response, next: NextFunction): void {
    const { token, viaCookie } = extractSessionToken(req);
    if (!token) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
      return;
    }

    if (viaCookie && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.headers.origin;
      const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
      if (origin && host) {
        try {
          const originHost = new URL(origin).host;
          if (originHost !== host) {
            next(new AppError(403, 'ORIGIN_MISMATCH', 'Cross-origin cookie mutation blocked.'));
            return;
          }
        } catch {
          next(new AppError(403, 'ORIGIN_MISMATCH', 'Invalid request origin.'));
          return;
        }
      }
    }

    loadUserFromSession(db, token)
      .then((user) => {
        if (!user) {
          next(new AppError(401, 'SESSION_INVALID', 'Session is expired or revoked.'));
          return;
        }
        (req as Request & { authUser?: AuthUser }).authUser = user;
        next();
      })
      .catch(next);
  }

  function requirePermission(...anyOfPermissions: string[]) {
    return (req: Request, _res: Response, next: NextFunction): void => {
      const user = (req as Request & { authUser?: AuthUser }).authUser;
      if (!user) {
        next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
        return;
      }
      const hasMatch = anyOfPermissions.some((p) => user.permissions.includes(p));
      if (!hasMatch) {
        next(new AppError(403, 'FORBIDDEN', `Role ${user.roleCode} is not authorized for this action.`));
        return;
      }
      next();
    };
  }

  function requireSupplierPortal(req: Request, _res: Response, next: NextFunction): void {
    const user = (req as Request & { authUser?: AuthUser }).authUser;
    if (!user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
      return;
    }
    if (user.roleCode !== 'SUPPLIER_PORTAL_USER' || !user.supplierId) {
      next(new AppError(403, 'FORBIDDEN', 'Supplier portal access requires a scoped supplier account.'));
      return;
    }
    next();
  }

  return { requireAuth, requirePermission, requireSupplierPortal };
}

