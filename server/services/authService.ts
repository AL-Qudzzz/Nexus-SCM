import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Request, Response, NextFunction } from 'express';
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

export function loadUserFromSession(db: DatabaseSync, rawToken: string): AuthUser | null {
  const tokenHash = sha256(rawToken);
  const row = db
    .prepare(
      `SELECT s.session_id, s.expires_at, s.revoked_at,
              u.user_id, u.email, u.display_name, u.role_id, u.supplier_id, u.region_scope, u.status,
              r.role_code, r.role_name, r.is_active as role_active
       FROM sessions s
       JOIN users u ON u.user_id = s.user_id
       JOIN roles r ON r.role_id = u.role_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | {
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
      }
    | undefined;

  if (!row) return null;
  if (row.revoked_at !== null) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) return null;
  if (row.status !== 'ACTIVE' || row.role_active !== 1) return null;

  const perms = db
    .prepare(
      `SELECT p.permission_code
       FROM role_permissions rp
       JOIN permissions p ON p.permission_id = rp.permission_id
       WHERE rp.role_id = ?`
    )
    .all(row.role_id) as { permission_code: string }[];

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

export function loginUser(
  db: DatabaseSync,
  params: { email: string; password: string; ipOrKey: string; requestId: string }
): { token: string; user: AuthUser } {
  const emailNorm = params.email.trim().toLowerCase();
  if (!emailNorm || !params.password) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Email and password are required.');
  }

  const limitKey = `${emailNorm}|${params.ipOrKey}`;
  const rl = db
    .prepare('SELECT attempts, window_start, locked_until FROM login_rate_limits WHERE key = ?')
    .get(limitKey) as { attempts: number; window_start: string; locked_until: string | null } | undefined;

  if (rl?.locked_until && new Date(rl.locked_until).getTime() > Date.now()) {
    throw new AppError(429, 'RATE_LIMITED', 'Too many failed login attempts. Please wait a few minutes and try again.');
  }

  const userRow = db
    .prepare(
      `SELECT u.user_id, u.email, u.password_hash, u.display_name, u.role_id, u.supplier_id, u.region_scope, u.status,
              r.role_code, r.role_name, r.is_active as role_active
       FROM users u
       JOIN roles r ON r.role_id = u.role_id
       WHERE lower(u.email) = ?`
    )
    .get(emailNorm) as
    | {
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
      }
    | undefined;

  const passwordValid = userRow ? verifyPassword(params.password, userRow.password_hash) : false;

  if (!userRow || !passwordValid || userRow.status !== 'ACTIVE' || userRow.role_active !== 1) {
    const nextAttempts = (rl?.attempts ?? 0) + 1;
    const lockedUntil =
      nextAttempts >= MAX_LOGIN_ATTEMPTS ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : null;
    db.prepare(
      `INSERT INTO login_rate_limits (key, attempts, window_start, locked_until)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET attempts = ?, locked_until = ?`
    ).run(limitKey, nextAttempts, nowIso(), lockedUntil, nextAttempts, lockedUntil);

    db.prepare(
      `INSERT INTO audit_logs (audit_id, actor_id, actor_email, action, entity_type, entity_id, before_json, after_json, reason, request_id, correlation_id, occurred_at)
       VALUES (?, ?, ?, 'LOGIN_FAILED', 'AUTH', ?, NULL, NULL, 'Invalid credentials or inactive account', ?, NULL, ?)`
    ).run(newId('AUD'), userRow?.user_id ?? 'ANONYMOUS', emailNorm, userRow?.user_id ?? emailNorm, params.requestId, nowIso());

    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256(rawToken);
  const sessionId = newId('SES');
  const issuedAt = nowIso();
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600_000).toISOString();

  withTransaction(db, () => {
    db.prepare('DELETE FROM login_rate_limits WHERE key = ?').run(limitKey);
    db.prepare(
      'INSERT INTO sessions (session_id, user_id, token_hash, issued_at, expires_at, revoked_at) VALUES (?, ?, ?, ?, ?, NULL)'
    ).run(sessionId, userRow.user_id, tokenHash, issuedAt, expiresAt);

    db.prepare(
      `INSERT INTO audit_logs (audit_id, actor_id, actor_email, action, entity_type, entity_id, before_json, after_json, reason, request_id, correlation_id, occurred_at)
       VALUES (?, ?, ?, 'LOGIN_SUCCEEDED', 'SESSION', ?, NULL, ?, 'User signed in', ?, NULL, ?)`
    ).run(newId('AUD'), userRow.user_id, userRow.email, sessionId, JSON.stringify({ roleCode: userRow.role_code }), params.requestId, issuedAt);
  });

  const authUser = loadUserFromSession(db, rawToken)!;
  return { token: rawToken, user: authUser };
}

export function logoutSession(db: DatabaseSync, sessionId: string, actorId: string, actorEmail: string, requestId: string): void {
  const now = nowIso();
  withTransaction(db, () => {
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE session_id = ?').run(now, sessionId);
    db.prepare(
      `INSERT INTO audit_logs (audit_id, actor_id, actor_email, action, entity_type, entity_id, before_json, after_json, reason, request_id, correlation_id, occurred_at)
       VALUES (?, ?, ?, 'LOGOUT', 'SESSION', ?, NULL, NULL, 'User signed out', ?, NULL, ?)`
    ).run(newId('AUD'), actorId, actorEmail, sessionId, requestId, now);
  });
}

export function createPasswordResetRequest(
  db: DatabaseSync,
  email: string,
  requestId: string
): { accepted: true; devResetToken?: string } {
  const emailNorm = email.trim().toLowerCase();
  const user = db
    .prepare('SELECT user_id, email, status FROM users WHERE lower(email) = ?')
    .get(emailNorm) as { user_id: string; email: string; status: string } | undefined;

  if (!user || user.status !== 'ACTIVE') {
    return { accepted: true };
  }

  const rawToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = sha256(rawToken);
  const now = nowIso();
  const expiresAt = new Date(Date.now() + 20 * 60_000).toISOString();

  withTransaction(db, () => {
    db.prepare(
      'INSERT INTO password_reset_tokens (token_id, user_id, token_hash, expires_at, used_at, created_at) VALUES (?, ?, ?, ?, NULL, ?)'
    ).run(newId('RST'), user.user_id, tokenHash, expiresAt, now);

    db.prepare(
      `INSERT INTO audit_logs (audit_id, actor_id, actor_email, action, entity_type, entity_id, before_json, after_json, reason, request_id, correlation_id, occurred_at)
       VALUES (?, ?, ?, 'PASSWORD_RESET_REQUESTED', 'USER', ?, NULL, NULL, 'Password reset token generated', ?, NULL, ?)`
    ).run(newId('AUD'), user.user_id, user.email, user.user_id, requestId, now);
  });

  // Return reset token only in non-production / test environments so local E2E testing works without external SMTP
  const exposeDevToken = process.env.NODE_ENV !== 'production';
  return exposeDevToken ? { accepted: true, devResetToken: rawToken } : { accepted: true };
}

export function completePasswordReset(
  db: DatabaseSync,
  params: { token: string; newPassword: string; requestId: string }
): void {
  if (!params.token || !params.newPassword || params.newPassword.length < 10) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Reset token and a new password of at least 10 characters are required.');
  }
  const tokenHash = sha256(params.token.trim());
  const row = db
    .prepare(
      `SELECT t.token_id, t.user_id, t.expires_at, t.used_at, u.email
       FROM password_reset_tokens t
       JOIN users u ON u.user_id = t.user_id
       WHERE t.token_hash = ?`
    )
    .get(tokenHash) as
    | { token_id: string; user_id: string; expires_at: string; used_at: string | null; email: string }
    | undefined;

  if (!row || row.used_at !== null || new Date(row.expires_at).getTime() <= Date.now()) {
    throw new AppError(400, 'INVALID_RESET_TOKEN', 'Reset token is invalid, expired, or has already been used.');
  }

  const now = nowIso();
  const newHash = hashPassword(params.newPassword);

  withTransaction(db, () => {
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE user_id = ?').run(newHash, now, row.user_id);
    db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE token_id = ?').run(now, row.token_id);
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now, row.user_id);

    db.prepare(
      `INSERT INTO audit_logs (audit_id, actor_id, actor_email, action, entity_type, entity_id, before_json, after_json, reason, request_id, correlation_id, occurred_at)
       VALUES (?, ?, ?, 'PASSWORD_RESET_COMPLETED', 'USER', ?, NULL, NULL, 'Password updated and prior sessions invalidated', ?, NULL, ?)`
    ).run(newId('AUD'), row.user_id, row.email, row.user_id, params.requestId, now);
  });
}

export function buildAuthMiddleware(db: DatabaseSync) {
  function requireAuth(req: Request, _res: Response, next: NextFunction): void {
    const { token, viaCookie } = extractSessionToken(req);
    if (!token) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
    }

    // Basic Origin check for mutating requests authenticated solely via cookie
    if (viaCookie && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.headers.origin;
      const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
      if (origin && host) {
        try {
          const originHost = new URL(origin).host;
          if (originHost !== host) {
            return next(new AppError(403, 'ORIGIN_MISMATCH', 'Cross-origin cookie mutation blocked.'));
          }
        } catch {
          return next(new AppError(403, 'ORIGIN_MISMATCH', 'Invalid request origin.'));
        }
      }
    }

    const user = loadUserFromSession(db, token);
    if (!user) {
      return next(new AppError(401, 'SESSION_INVALID', 'Session is expired or revoked.'));
    }
    (req as Request & { authUser?: AuthUser }).authUser = user;
    next();
  }

  function requirePermission(...anyOfPermissions: string[]) {
    return (req: Request, _res: Response, next: NextFunction): void => {
      const user = (req as Request & { authUser?: AuthUser }).authUser;
      if (!user) {
        return next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
      }
      // Fail-closed: Supplier Portal users must only access supplier portal routes
      const hasMatch = anyOfPermissions.some((p) => user.permissions.includes(p));
      if (!hasMatch) {
        return next(new AppError(403, 'FORBIDDEN', `Role ${user.roleCode} is not authorized for this action.`));
      }
      next();
    };
  }

  function requireSupplierPortal(req: Request, _res: Response, next: NextFunction): void {
    const user = (req as Request & { authUser?: AuthUser }).authUser;
    if (!user) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
    }
    if (user.roleCode !== 'SUPPLIER_PORTAL_USER' || !user.supplierId) {
      return next(new AppError(403, 'FORBIDDEN', 'Supplier portal access requires a scoped supplier account.'));
    }
    next();
  }

  return { requireAuth, requirePermission, requireSupplierPortal };
}
