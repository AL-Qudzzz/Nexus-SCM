import crypto from 'node:crypto';
import type { DbClient } from '../db/adapter.ts';
import express, { type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import multer from 'multer';
import { AppError, nowIso } from '../services/helpers.ts';
import {
  buildAuthMiddleware,
  changeUserPassword,
  clearSessionCookie,
  completePasswordReset,
  createPasswordResetRequest,
  extractSessionToken,
  listUserSessions,
  loadUserFromSession,
  loginUser,
  logoutSession,
  revokeUserSession,
  setSessionCookie,
  updateUserProfile,
  type AuthUser,
} from '../services/authService.ts';
import {
  decideApproval,
  getWorkflowTraceability,
  listApprovalsScoped,
  recordAuditLog,
} from '../services/workflowService.ts';
import { getBackgroundJob, listBackgroundJobs, markJobRetried } from '../services/workerService.ts';
import { downloadAttachment, listAttachmentsForEntity, saveAttachment } from '../services/storageService.ts';
import * as demandSvc from '../services/demandService.ts';
import * as procSvc from '../services/procurementService.ts';
import * as prodSvc from '../services/productionService.ts';
import * as invSvc from '../services/inventoryService.ts';
import * as logSvc from '../services/logisticsService.ts';
import * as govSvc from '../services/governanceService.ts';
import { withTransaction } from '../db/connection.ts';
import { getDemoSeedPassword } from '../db/seed.ts';
import { getSupabaseStatus } from '../db/supabaseClient.ts';
import { hasPostgresConfigured, probePostgresHealth } from '../db/pgPool.ts';
import {
  changePasswordSchema,
  dealerSwapCreateSchema,
  forecastRunSchema,
  loginSchema,
  parseOrThrow,
  updateProfileSchema,
} from '../validation/schemas.ts';

type AuthedRequest = Request & { authUser?: AuthUser; requestId?: string };

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

function asyncHandler(
  fn: (req: AuthedRequest, res: Response, next: NextFunction) => Promise<void> | void
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req as AuthedRequest, res, next)).catch(next);
  };
}

function ok(res: Response, data: unknown, meta?: Record<string, unknown>, status = 200) {
  res.status(status).json({ data, meta: meta ?? {} });
}

function getActor(req: AuthedRequest): AuthUser {
  if (!req.authUser) throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  return req.authUser;
}

function getReqId(req: AuthedRequest): string {
  return req.requestId || 'REQ-UNKNOWN';
}

export function createApiRouter(db: DbClient, uploadDir: string) {
  const router = express.Router();
  const { requireAuth, requirePermission, requireSupplierPortal } = buildAuthMiddleware(db);

  router.use((req: AuthedRequest, res: Response, next: NextFunction) => {
    const rid = (req.headers['x-request-id'] as string) || `REQ-${crypto.randomUUID().slice(0, 8)}`;
    req.requestId = rid;
    res.setHeader('X-Request-Id', rid);
    next();
  });

  // -------------------------------------------------------------------------
  // Public endpoints (strictly public summary/health only)
  // -------------------------------------------------------------------------
  router.get(
    '/health',
    asyncHandler(async (_req, res) => {
      const check = await db.get<{ ok: number }>('SELECT 1 as ok');
      const postgres = await probePostgresHealth();
      ok(res, {
        status: 'healthy',
        dbEngine: db.engine,
        database: check ?? { ok: 1 },
        postgresConfigured: hasPostgresConfigured(),
        postgres,
        supabase: getSupabaseStatus(),
      });
    })
  );

  router.get(
    '/public/home-summary',
    asyncHandler(async (_req, res) => {
      ok(res, await govSvc.getPublicHomeSummary(db), { provenance: 'REAL_PUBLIC' });
    })
  );

  // -------------------------------------------------------------------------
  // Authentication (Internal accounts only - no public self-registration)
  // -------------------------------------------------------------------------
  router.post('/auth/register', (_req, _res, next) => {
    next(new AppError(403, 'REGISTRATION_DISABLED', 'Public self-registration is disabled. Contact System Administrator.'));
  });

  router.post(
    '/auth/login',
    asyncHandler(async (req, res) => {
      const { email, password } = parseOrThrow(loginSchema, req.body ?? {});
      const ipOrKey = req.ip || 'local';
      const { token, user } = await loginUser(db, {
        email,
        password,
        ipOrKey,
        requestId: getReqId(req),
      });
      setSessionCookie(res, token);
      ok(res, { token, user });
    })
  );

  router.post(
    '/auth/logout',
    requireAuth,
    asyncHandler(async (req, res) => {
      const actor = getActor(req);
      await logoutSession(db, actor.sessionId, actor.userId, actor.email, getReqId(req));
      clearSessionCookie(res);
      ok(res, { signedOut: true });
    })
  );

  router.get(
    '/auth/session',
    asyncHandler(async (req, res) => {
      const { token } = extractSessionToken(req);
      const user = token ? await loadUserFromSession(db, token) : null;
      ok(res, { authenticated: Boolean(user), user });
    })
  );

  router.get(
    '/auth/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      ok(res, { user: getActor(req) });
    })
  );

  router.patch(
    '/auth/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      const actor = getActor(req);
      const { displayName } = parseOrThrow(updateProfileSchema, req.body ?? {});
      ok(
        res,
        await updateUserProfile(db, {
          userId: actor.userId,
          actorEmail: actor.email,
          displayName,
          requestId: getReqId(req),
        })
      );
    })
  );

  router.get(
    '/auth/sessions',
    requireAuth,
    asyncHandler(async (req, res) => {
      const actor = getActor(req);
      ok(res, await listUserSessions(db, actor.userId, actor.sessionId));
    })
  );

  router.delete(
    '/auth/sessions/:sessionId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const actor = getActor(req);
      const revoked = await revokeUserSession(db, {
        userId: actor.userId,
        actorEmail: actor.email,
        targetSessionId: req.params.sessionId,
        requestId: getReqId(req),
      });
      if (req.params.sessionId === actor.sessionId) {
        clearSessionCookie(res);
      }
      ok(res, revoked);
    })
  );

  router.patch(
    '/auth/profile',
    requireAuth,
    asyncHandler(async (req, res) => {
      const actor = getActor(req);
      const { displayName } = parseOrThrow(updateProfileSchema, req.body ?? {});
      ok(
        res,
        await updateUserProfile(db, {
          userId: actor.userId,
          actorEmail: actor.email,
          displayName,
          requestId: getReqId(req),
        })
      );
    })
  );

  router.post(
    '/auth/change-password',
    requireAuth,
    asyncHandler(async (req, res) => {
      const actor = getActor(req);
      const { currentPassword, newPassword } = parseOrThrow(changePasswordSchema, req.body ?? {});
      ok(
        res,
        await changeUserPassword(db, {
          userId: actor.userId,
          actorEmail: actor.email,
          currentSessionId: actor.sessionId,
          currentPassword,
          newPassword,
          requestId: getReqId(req),
        })
      );
    })
  );

  router.post(
    '/auth/forgot-password',
    asyncHandler(async (req, res) => {
      const { email } = req.body ?? {};
      if (!email) throw new AppError(400, 'VALIDATION_ERROR', 'Email is required.');
      const result = await createPasswordResetRequest(db, String(email), getReqId(req));
      ok(res, result);
    })
  );

  router.post(
    '/auth/reset-password',
    asyncHandler(async (req, res) => {
      const { token, newPassword } = req.body ?? {};
      await completePasswordReset(db, {
        token: String(token ?? ''),
        newPassword: String(newPassword ?? ''),
        requestId: getReqId(req),
      });
      ok(res, { resetCompleted: true });
    })
  );

  router.post(
    '/auth/demo-autofill',
    asyncHandler(async (req, res) => {
      const allowDemoAutofill = process.env.NODE_ENV !== 'production' || process.env.ENABLE_DEMO_AUTOFILL === 'true';
      if (!allowDemoAutofill) {
        throw new AppError(403, 'DEMO_AUTOFILL_DISABLED', 'Automatic demo credential fill is disabled in production.');
      }
      const emailNorm = String(req.body?.email ?? '').trim().toLowerCase();
      if (!emailNorm || !emailNorm.endsWith('@scmnexus.demo')) {
        throw new AppError(400, 'INVALID_DEMO_ACCOUNT', 'A valid demo role email is required.');
      }
      const row = await db.get<{ email: string }>(
        "SELECT email FROM users WHERE lower(email) = ? AND status = 'ACTIVE'",
        emailNorm
      );
      if (!row) {
        throw new AppError(404, 'NOT_FOUND', 'Seeded demo account not found.');
      }
      ok(res, { email: row.email, password: getDemoSeedPassword() });
    })
  );

  // -------------------------------------------------------------------------
  // Shared Workspace Shell: Overview, Notifications, Search, Jobs, Attachments, Master Data
  // -------------------------------------------------------------------------
  router.get(
    '/overview',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = getActor(req);
      if (user.roleCode === 'SUPPLIER_PORTAL_USER') {
        throw new AppError(403, 'FORBIDDEN', 'Supplier portal users must use /api/v1/supplier-portal endpoints.');
      }
      ok(res, await govSvc.getWorkspaceOverview(db, user));
    })
  );

  router.get(
    '/master-data',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = getActor(req);
      const data = await govSvc.listMasterData(db);
      if (user.roleCode === 'SUPPLIER_PORTAL_USER') {
        ok(res, {
          regions: data.regions,
          parts: data.parts,
          suppliers: data.suppliers.filter((s) => (s as { supplier_id: string }).supplier_id === user.supplierId),
        });
        return;
      }
      ok(res, data);
    })
  );

  router.get(
    '/search',
    requireAuth,
    asyncHandler(async (req, res) => {
      const q = String(req.query.q ?? '');
      ok(res, await govSvc.authorizedSearch(db, getActor(req), q));
    })
  );

  router.get(
    '/workflow/traceability',
    requireAuth,
    asyncHandler(async (req, res) => {
      const entityType = String(req.query.entityType || '');
      const entityId = String(req.query.entityId || '');
      if (!entityType || !entityId) {
        throw new AppError(400, 'VALIDATION_ERROR', 'entityType and entityId query parameters are required.');
      }
      ok(res, await getWorkflowTraceability(db, entityType, entityId));
    })
  );

  router.get(
    '/workflows/trace/:entityType/:entityId',
    requireAuth,
    asyncHandler(async (req, res) => {
      ok(res, await getWorkflowTraceability(db, req.params.entityType, req.params.entityId));
    })
  );

  router.get(
    '/notifications',
    requireAuth,
    asyncHandler(async (req, res) => {
      const actor = getActor(req);
      const rows = await db.all(
        'SELECT * FROM notifications WHERE recipient_user_id = ? ORDER BY created_at DESC LIMIT 40',
        actor.userId
      );
      ok(res, rows);
    })
  );

  router.patch(
    '/notifications/:id/read',
    requireAuth,
    asyncHandler(async (req, res) => {
      const actor = getActor(req);
      const upd = await db.run(
        'UPDATE notifications SET is_read = 1 WHERE notification_id = ? AND recipient_user_id = ?',
        req.params.id,
        actor.userId
      );
      if (upd.changes === 0) throw new AppError(404, 'NOT_FOUND', 'Notification not found.');
      ok(res, { id: req.params.id, is_read: 1 });
    })
  );

  router.post(
    '/notifications/read-all',
    requireAuth,
    asyncHandler(async (req, res) => {
      const actor = getActor(req);
      const upd = await db.run(
        'UPDATE notifications SET is_read = 1 WHERE recipient_user_id = ? AND is_read = 0',
        actor.userId
      );
      ok(res, { updatedCount: upd.changes });
    })
  );

  router.get(
    '/jobs',
    requireAuth,
    asyncHandler(async (req, res) => {
      const actor = getActor(req);
      const mineOnly = req.query.mine === 'true' || !actor.permissions.includes('admin.users');
      ok(res, await listBackgroundJobs(db, mineOnly ? actor.userId : undefined));
    })
  );

  router.get(
    '/jobs/:jobId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const job = await getBackgroundJob(db, req.params.jobId);
      if (!job) throw new AppError(404, 'NOT_FOUND', 'Background job not found.');
      ok(res, job);
    })
  );

  router.post(
    '/jobs/:jobId/retry',
    requireAuth,
    requirePermission('admin.users', 'data.write'),
    asyncHandler(async (req, res) => {
      ok(res, await markJobRetried(db, req.params.jobId));
    })
  );

  router.get(
    '/attachments',
    requireAuth,
    asyncHandler(async (req, res) => {
      const entityType = String(req.query.entityType || '');
      const entityId = String(req.query.entityId || '');
      if (!entityType || !entityId) {
        throw new AppError(400, 'VALIDATION_ERROR', 'entityType and entityId query parameters are required.');
      }
      ok(res, await listAttachmentsForEntity(db, getActor(req), entityType, entityId));
    })
  );

  router.post(
    '/attachments',
    requireAuth,
    upload.single('file'),
    asyncHandler(async (req, res) => {
      if (!req.file) throw new AppError(400, 'FILE_REQUIRED', 'Attachment file is required.');
      const entityType = String(req.body?.entityType || '');
      const entityId = String(req.body?.entityId || '');
      if (!entityType || !entityId) {
        throw new AppError(400, 'VALIDATION_ERROR', 'entityType and entityId are required.');
      }
      const saved = await saveAttachment(db, {
        entityType,
        entityId,
        fileName: req.file.originalname,
        buffer: req.file.buffer,
        uploadDir,
        actor: getActor(req),
        requestId: getReqId(req),
      });
      ok(res, saved, undefined, 201);
    })
  );

  router.get(
    '/attachments/:id/download',
    requireAuth,
    asyncHandler(async (req, res) => {
      const result = await downloadAttachment(db, req.params.id, getActor(req), uploadDir);
      res.setHeader('Content-Type', result.record.mime_type);
      res.setHeader('Content-Disposition', `attachment; filename="${result.record.file_name}"`);
      res.send(result.buffer);
    })
  );

  // -------------------------------------------------------------------------
  // Module 1: Demand & Sales Planning
  // -------------------------------------------------------------------------
  router.get(
    '/demand/sales',
    requireAuth,
    requirePermission('demand.read'),
    asyncHandler(async (req, res) => {
      ok(
        res,
        await demandSvc.listSalesFacts(db, {
          measureGroup: req.query.measure_group as string | undefined,
          regionCode: req.query.region_code as string | undefined,
          periodGrain: req.query.period_grain as string | undefined,
          from: req.query.from as string | undefined,
          to: req.query.to as string | undefined,
          snapshotCode: req.query.snapshot_code as string | undefined,
        }),
        { dataStatus: 'REAL_PUBLIC' }
      );
    })
  );

  router.get(
    '/demand/regional-analysis',
    requireAuth,
    requirePermission('demand.read'),
    asyncHandler(async (req, res) => {
      ok(
        res,
        await demandSvc.getRegionalAnalysis(db, {
          measureGroup: req.query.measure_group as string | undefined,
          periodGrain: req.query.period_grain as string | undefined,
        }),
        { dataStatus: 'REAL_PUBLIC' }
      );
    })
  );

  router.get(
    '/demand/forecasts',
    requireAuth,
    requirePermission('demand.read'),
    asyncHandler(async (_req, res) => {
      ok(res, await demandSvc.listForecasts(db));
    })
  );

  router.get(
    '/demand/forecasts/:id',
    requireAuth,
    requirePermission('demand.read'),
    asyncHandler(async (req, res) => {
      ok(res, await demandSvc.getForecastById(db, req.params.id));
    })
  );

  router.post(
    '/demand/forecasts/run',
    requireAuth,
    requirePermission('demand.write'),
    asyncHandler(async (req, res) => {
      const parsed = parseOrThrow(forecastRunSchema, req.body ?? {});
      const job = await demandSvc.runForecastJob(db, {
        metricGroup: parsed.metricGroup,
        regionCode: parsed.regionCode,
        horizon: parsed.horizon,
        method: parsed.method,
        windowSize: parsed.windowSize,
        actor: getActor(req),
        requestId: getReqId(req),
        runSync: parsed.runSync !== false,
      });
      ok(res, job, { decisionSupportOnly: true }, 201);
    })
  );

  router.post(
    '/demand/forecasts/:id/review',
    requireAuth,
    requirePermission('demand.approve', 'demand.write'),
    asyncHandler(async (req, res) => {
      const { status, comment } = req.body ?? {};
      ok(
        res,
        await demandSvc.reviewForecast(db, {
          forecastRunId: req.params.id,
          status,
          comment,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.get(
    '/demand/dealer-orders',
    requireAuth,
    requirePermission('demand.read'),
    asyncHandler(async (req, res) => {
      const page = req.query.page !== undefined ? Number(req.query.page) : undefined;
      const pageSize = req.query.pageSize !== undefined ? Number(req.query.pageSize) : undefined;
      ok(
        res,
        await demandSvc.listDealerOrders(db, {
          actor: getActor(req),
          q: req.query.q as string | undefined,
          status: req.query.status as string | undefined,
          mine: req.query.mine === 'true',
          page,
          pageSize,
        })
      );
    })
  );

  router.get(
    '/demand/dealer-orders/recommendations',
    requireAuth,
    requirePermission('demand.read'),
    asyncHandler(async (req, res) => {
      ok(
        res,
        await demandSvc.recommendDealerOrders(db, getActor(req), {
          regionId: req.query.regionId as string | undefined,
          dealerId: req.query.dealerId as string | undefined,
        })
      );
    })
  );

  router.get(
    '/demand/dealer-orders/:id',
    requireAuth,
    requirePermission('demand.read'),
    asyncHandler(async (req, res) => {
      ok(res, await demandSvc.getDealerOrderById(db, req.params.id, getActor(req)));
    })
  );

  router.post(
    '/demand/dealer-orders',
    requireAuth,
    requirePermission('demand.write'),
    asyncHandler(async (req, res) => {
      const { dealerId, regionId, requestedPeriod, requestedDate, notes, lines, submitImmediately } = req.body ?? {};
      const order = await demandSvc.createDealerOrder(db, {
        dealerId,
        regionId,
        requestedPeriod,
        requestedDate,
        notes,
        lines,
        submitImmediately,
        actor: getActor(req),
        requestId: getReqId(req),
      });
      ok(res, order, undefined, 201);
    })
  );

  router.patch(
    '/demand/dealer-orders/:id',
    requireAuth,
    requirePermission('demand.write'),
    asyncHandler(async (req, res) => {
      const { requestedPeriod, requestedDate, notes, lines } = req.body ?? {};
      ok(
        res,
        await demandSvc.patchDealerOrder(db, {
          dealerOrderId: req.params.id,
          requestedPeriod,
          requestedDate,
          notes,
          lines,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.post(
    '/demand/dealer-orders/:id/transition',
    requireAuth,
    requirePermission('demand.write', 'demand.approve'),
    asyncHandler(async (req, res) => {
      const { targetStatus, comment } = req.body ?? {};
      ok(
        res,
        await demandSvc.transitionDealerOrder(db, {
          dealerOrderId: req.params.id,
          targetStatus,
          comment,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.get(
    '/demand/plans',
    requireAuth,
    requirePermission('demand.read'),
    asyncHandler(async (req, res) => {
      const page = req.query.page !== undefined ? Number(req.query.page) : undefined;
      const pageSize = req.query.pageSize !== undefined ? Number(req.query.pageSize) : undefined;
      ok(
        res,
        await demandSvc.listDemandPlans(db, {
          actor: getActor(req),
          q: req.query.q as string | undefined,
          status: req.query.status as string | undefined,
          mine: req.query.mine === 'true',
          page,
          pageSize,
        })
      );
    })
  );

  router.get(
    '/demand/plans/:id',
    requireAuth,
    requirePermission('demand.read'),
    asyncHandler(async (req, res) => {
      ok(res, await demandSvc.getDemandPlanById(db, req.params.id, getActor(req)));
    })
  );

  router.post(
    '/demand/plans',
    requireAuth,
    requirePermission('demand.write'),
    asyncHandler(async (req, res) => {
      const { planName, periodCode, regionId, forecastRunId, lines } = req.body ?? {};
      const plan = await demandSvc.createDemandPlan(db, {
        planName,
        periodCode,
        regionId,
        forecastRunId,
        lines,
        actor: getActor(req),
        requestId: getReqId(req),
      });
      ok(res, plan, undefined, 201);
    })
  );

  router.patch(
    '/demand/plans/:id',
    requireAuth,
    requirePermission('demand.write'),
    asyncHandler(async (req, res) => {
      const { planName, periodCode, forecastRunId, lines } = req.body ?? {};
      ok(
        res,
        await demandSvc.patchDemandPlan(db, {
          demandPlanId: req.params.id,
          planName,
          periodCode,
          forecastRunId,
          lines,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.post(
    '/demand/plans/:id/transition',
    requireAuth,
    requirePermission('demand.write', 'demand.approve', 'demand.release'),
    asyncHandler(async (req, res) => {
      const { action, comment } = req.body ?? {};
      ok(
        res,
        await demandSvc.transitionDemandPlan(db, {
          demandPlanId: req.params.id,
          action,
          comment,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  // -------------------------------------------------------------------------
  // Module 2: Supplier Collaboration & Procurement
  // -------------------------------------------------------------------------
  router.get(
    '/procurement/kpis',
    requireAuth,
    requirePermission('procurement.read'),
    asyncHandler(async (_req, res) => {
      ok(res, await procSvc.getProcurementKpis(db));
    })
  );

  router.get(
    '/procurement/suppliers',
    requireAuth,
    requirePermission('procurement.read'),
    asyncHandler(async (req, res) => {
      ok(res, await procSvc.listSuppliers(db, getActor(req)));
    })
  );

  router.post(
    '/procurement/suppliers',
    requireAuth,
    requirePermission('procurement.write'),
    asyncHandler(async (req, res) => {
      const { supplierCode, supplierName, regionId, category, contactName, contactEmail } = req.body ?? {};
      ok(
        res,
        await procSvc.createSupplier(db, {
          supplierCode,
          supplierName,
          regionId,
          category,
          contactName,
          contactEmail,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.get(
    '/procurement/suppliers/:id',
    requireAuth,
    requirePermission('procurement.read'),
    asyncHandler(async (req, res) => {
      ok(res, await procSvc.getSupplierDetail(db, req.params.id));
    })
  );

  router.patch(
    '/procurement/suppliers/:id',
    requireAuth,
    requirePermission('procurement.write'),
    asyncHandler(async (req, res) => {
      const { supplierName, category, contactName, contactEmail, status } = req.body ?? {};
      ok(
        res,
        await procSvc.updateSupplier(db, {
          supplierId: req.params.id,
          supplierName,
          category,
          contactName,
          contactEmail,
          status,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.put(
    '/procurement/suppliers/:id/parts',
    requireAuth,
    requirePermission('procurement.write'),
    asyncHandler(async (req, res) => {
      const { parts } = req.body ?? {};
      ok(
        res,
        await procSvc.upsertSupplierParts(db, {
          supplierId: req.params.id,
          parts: parts || [],
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.get(
    '/procurement/assessments',
    requireAuth,
    requirePermission('procurement.read'),
    asyncHandler(async (_req, res) => {
      ok(res, await procSvc.listAssessments(db));
    })
  );

  router.post(
    '/procurement/assessments',
    requireAuth,
    requirePermission('procurement.write'),
    asyncHandler(async (req, res) => {
      const { supplierId, assessmentPeriod, notes, items, submitImmediately } = req.body ?? {};
      ok(
        res,
        await procSvc.createAssessment(db, {
          supplierId,
          assessmentPeriod,
          notes,
          items,
          submitImmediately,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.patch(
    '/procurement/assessments/:id',
    requireAuth,
    requirePermission('procurement.write'),
    asyncHandler(async (req, res) => {
      const { assessmentPeriod, notes, items, submitNow } = req.body ?? {};
      ok(
        res,
        await procSvc.updateAssessmentDraft(db, {
          assessmentId: req.params.id,
          assessmentPeriod,
          notes,
          items,
          submitNow,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.post(
    '/procurement/assessments/:id/review',
    requireAuth,
    requirePermission('procurement.approve'),
    asyncHandler(async (req, res) => {
      const { status, notes } = req.body ?? {};
      ok(
        res,
        await procSvc.reviewAssessment(db, {
          assessmentId: req.params.id,
          status,
          notes,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.get(
    '/procurement/corrective-actions',
    requireAuth,
    requirePermission('procurement.read'),
    asyncHandler(async (_req, res) => {
      ok(res, await procSvc.listCorrectiveActions(db, null));
    })
  );

  router.post(
    '/procurement/corrective-actions',
    requireAuth,
    requirePermission('procurement.write'),
    asyncHandler(async (req, res) => {
      const { assessmentId, title, description, dueDate } = req.body ?? {};
      ok(
        res,
        await procSvc.createCorrectiveAction(db, {
          assessmentId,
          title,
          description,
          dueDate,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.post(
    '/procurement/corrective-actions/:id/transition',
    requireAuth,
    requirePermission('procurement.write', 'procurement.approve'),
    asyncHandler(async (req, res) => {
      const { targetStatus, notes } = req.body ?? {};
      ok(
        res,
        await procSvc.transitionCorrectiveAction(db, {
          actionId: req.params.id,
          targetStatus: targetStatus || 'UNDER_REVIEW',
          notes,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.post(
    '/procurement/corrective-actions/:id/verify',
    requireAuth,
    requirePermission('procurement.approve'),
    asyncHandler(async (req, res) => {
      const { decision, closureNotes } = req.body ?? {};
      ok(
        res,
        await procSvc.verifyCorrectiveAction(db, {
          actionId: req.params.id,
          decision,
          closureNotes,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.get(
    '/procurement/purchase-requests',
    requireAuth,
    requirePermission('procurement.read'),
    asyncHandler(async (_req, res) => {
      ok(res, await procSvc.listPurchaseRequests(db));
    })
  );

  router.post(
    '/procurement/purchase-requests',
    requireAuth,
    requirePermission('procurement.write'),
    asyncHandler(async (req, res) => {
      const { sourceType, sourceMrpRunId, notes, submitImmediately, lines } = req.body ?? {};
      ok(
        res,
        await procSvc.createPurchaseRequest(db, {
          sourceType: sourceType || 'MANUAL',
          sourceMrpRunId,
          notes,
          submitImmediately,
          lines,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.patch(
    '/procurement/purchase-requests/:id',
    requireAuth,
    requirePermission('procurement.write'),
    asyncHandler(async (req, res) => {
      const { notes, lines } = req.body ?? {};
      ok(
        res,
        await procSvc.updatePurchaseRequestDraft(db, {
          prId: req.params.id,
          notes,
          lines,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.post(
    '/procurement/purchase-requests/:id/transition',
    requireAuth,
    requirePermission('procurement.write', 'procurement.approve'),
    asyncHandler(async (req, res) => {
      const { status, comment } = req.body ?? {};
      ok(
        res,
        await procSvc.transitionPurchaseRequest(db, {
          prId: req.params.id,
          status,
          comment,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.get(
    '/procurement/purchase-orders',
    requireAuth,
    requirePermission('procurement.read'),
    asyncHandler(async (_req, res) => {
      ok(res, await procSvc.listPurchaseOrders(db, null));
    })
  );

  router.get(
    '/procurement/purchase-orders/:id',
    requireAuth,
    requirePermission('procurement.read'),
    asyncHandler(async (req, res) => {
      ok(res, await procSvc.getPurchaseOrderById(db, req.params.id, null));
    })
  );

  router.post(
    '/procurement/purchase-orders',
    requireAuth,
    requirePermission('procurement.write'),
    asyncHandler(async (req, res) => {
      const { prId, supplierId, warehouseId, expectedDeliveryDate, lines } = req.body ?? {};
      ok(
        res,
        await procSvc.createPurchaseOrder(db, {
          prId,
          supplierId,
          warehouseId,
          expectedDeliveryDate,
          lines,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.patch(
    '/procurement/purchase-orders/:id',
    requireAuth,
    requirePermission('procurement.write'),
    asyncHandler(async (req, res) => {
      const { expectedDeliveryDate, lines } = req.body ?? {};
      ok(
        res,
        await procSvc.updatePurchaseOrderDraft(db, {
          poId: req.params.id,
          expectedDeliveryDate,
          lines,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.post(
    '/procurement/purchase-orders/:id/transition',
    requireAuth,
    requirePermission('procurement.write', 'procurement.approve'),
    asyncHandler(async (req, res) => {
      const { action, comment } = req.body ?? {};
      ok(
        res,
        await procSvc.transitionPurchaseOrder(db, {
          poId: req.params.id,
          action,
          comment,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  // -------------------------------------------------------------------------
  // Supplier Portal (Strict Record-Level Isolation via actor.supplierId)
  // -------------------------------------------------------------------------
  router.get(
    '/supplier-portal/dashboard',
    requireAuth,
    requireSupplierPortal,
    asyncHandler(async (req, res) => {
      const actor = getActor(req);
      const [orders, cars, profile] = await Promise.all([
        procSvc.listPurchaseOrders(db, actor.supplierId),
        procSvc.listCorrectiveActions(db, actor.supplierId),
        procSvc.getSupplierDetail(db, actor.supplierId!),
      ]);
      ok(res, { supplier: profile, purchaseOrders: orders, correctiveActions: cars });
    })
  );

  router.get(
    '/supplier-portal/purchase-orders',
    requireAuth,
    requireSupplierPortal,
    asyncHandler(async (req, res) => {
      ok(res, await procSvc.listPurchaseOrders(db, getActor(req).supplierId));
    })
  );

  router.get(
    '/supplier-portal/purchase-orders/:id',
    requireAuth,
    requireSupplierPortal,
    asyncHandler(async (req, res) => {
      ok(res, await procSvc.getPurchaseOrderById(db, req.params.id, getActor(req).supplierId));
    })
  );

  router.post(
    '/supplier-portal/purchase-orders/:id/confirmations',
    requireAuth,
    requireSupplierPortal,
    asyncHandler(async (req, res) => {
      const { poLineId, confirmationType, confirmedQty, etaDate, exceptionNote } = req.body ?? {};
      ok(
        res,
        await procSvc.submitSupplierPoConfirmation(db, {
          poId: req.params.id,
          poLineId,
          confirmationType,
          confirmedQty: Number(confirmedQty),
          etaDate,
          exceptionNote,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        { stockPosted: false },
        201
      );
    })
  );

  router.get(
    '/supplier-portal/corrective-actions',
    requireAuth,
    requireSupplierPortal,
    asyncHandler(async (req, res) => {
      ok(res, await procSvc.listCorrectiveActions(db, getActor(req).supplierId));
    })
  );

  router.post(
    '/supplier-portal/corrective-actions/:id/submit',
    requireAuth,
    requireSupplierPortal,
    asyncHandler(async (req, res) => {
      const { responseText, evidenceReference } = req.body ?? {};
      ok(
        res,
        await procSvc.submitSupplierCorrectiveActionResponse(db, {
          actionId: req.params.id,
          responseText,
          evidenceReference,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  // -------------------------------------------------------------------------
  // Module 3: Production & Material Planning
  // -------------------------------------------------------------------------
  router.get(
    '/production/workspace',
    requireAuth,
    requirePermission('production.read'),
    asyncHandler(async (req, res) => {
      ok(res, await prodSvc.listProductionWorkspace(db, getActor(req)));
    })
  );

  router.get(
    '/production/attainment',
    requireAuth,
    requirePermission('production.read'),
    asyncHandler(async (_req, res) => {
      ok(res, await prodSvc.getProductionAttainment(db));
    })
  );

  router.post(
    '/production/factories',
    requireAuth,
    requirePermission('production.write'),
    asyncHandler(async (req, res) => {
      const { factoryCode, factoryName, regionId, locationLabel, processScope } = req.body ?? {};
      ok(
        res,
        await prodSvc.createFactory(db, {
          factoryCode,
          factoryName,
          regionId,
          locationLabel,
          processScope,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.patch(
    '/production/factories/:id',
    requireAuth,
    requirePermission('production.write'),
    asyncHandler(async (req, res) => {
      const { factoryName, locationLabel, processScope, status } = req.body ?? {};
      ok(
        res,
        await prodSvc.updateFactory(db, {
          factoryId: req.params.id,
          factoryName,
          locationLabel,
          processScope,
          status,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.post(
    '/production/capacity-scenarios',
    requireAuth,
    requirePermission('production.write'),
    asyncHandler(async (req, res) => {
      const { scenarioCode, factoryId, modelId, periodCode, capacityUnits, shiftsPerDay, plannedDowntimeHours, notes } = req.body ?? {};
      ok(
        res,
        await prodSvc.createCapacityScenario(db, {
          scenarioCode,
          factoryId,
          modelId,
          periodCode,
          capacityUnits: Number(capacityUnits),
          shiftsPerDay: shiftsPerDay !== undefined ? Number(shiftsPerDay) : undefined,
          plannedDowntimeHours: plannedDowntimeHours !== undefined ? Number(plannedDowntimeHours) : undefined,
          notes,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.patch(
    '/production/capacity-scenarios/:id',
    requireAuth,
    requirePermission('production.write'),
    asyncHandler(async (req, res) => {
      const { capacityUnits, shiftsPerDay, plannedDowntimeHours, isActive, notes } = req.body ?? {};
      ok(
        res,
        await prodSvc.updateCapacityScenario(db, {
          scenarioId: req.params.id,
          capacityUnits: capacityUnits !== undefined ? Number(capacityUnits) : undefined,
          shiftsPerDay: shiftsPerDay !== undefined ? Number(shiftsPerDay) : undefined,
          plannedDowntimeHours: plannedDowntimeHours !== undefined ? Number(plannedDowntimeHours) : undefined,
          isActive,
          notes,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.post(
    '/production/boms',
    requireAuth,
    requirePermission('production.write'),
    asyncHandler(async (req, res) => {
      const { modelId, revision, effectiveFrom, items, activateImmediately } = req.body ?? {};
      ok(
        res,
        await prodSvc.createBomRevision(db, {
          modelId,
          revision,
          effectiveFrom,
          items,
          activateImmediately,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.put(
    '/production/boms/:id/items',
    requireAuth,
    requirePermission('production.write'),
    asyncHandler(async (req, res) => {
      const { items } = req.body ?? {};
      ok(
        res,
        await prodSvc.updateBomItems(db, {
          bomId: req.params.id,
          items: items || [],
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.post(
    '/production/boms/:id/activate',
    requireAuth,
    requirePermission('production.approve', 'production.write'),
    asyncHandler(async (req, res) => {
      ok(res, await prodSvc.activateBomRevision(db, req.params.id, getActor(req), getReqId(req)));
    })
  );

  router.get(
    '/production/plans/:id',
    requireAuth,
    requirePermission('production.read'),
    asyncHandler(async (req, res) => {
      ok(res, await prodSvc.getProductionPlanById(db, req.params.id, getActor(req)));
    })
  );

  router.post(
    '/production/plans',
    requireAuth,
    requirePermission('production.write'),
    asyncHandler(async (req, res) => {
      const { demandPlanId, factoryId, capacityScenarioId, periodCode, horizonMonths, lines } = req.body ?? {};
      ok(
        res,
        await prodSvc.createProductionPlan(db, {
          demandPlanId,
          factoryId,
          capacityScenarioId,
          periodCode,
          horizonMonths,
          lines,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.patch(
    '/production/plans/:id',
    requireAuth,
    requirePermission('production.write', 'production.approve'),
    asyncHandler(async (req, res) => {
      const { periodCode, capacityScenarioId, lines, unfreezeReason } = req.body ?? {};
      ok(
        res,
        await prodSvc.updateProductionPlan(db, {
          productionPlanId: req.params.id,
          periodCode,
          capacityScenarioId,
          lines,
          unfreezeReason,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.post(
    '/production/plans/:id/transition',
    requireAuth,
    requirePermission('production.write', 'production.approve'),
    asyncHandler(async (req, res) => {
      const { action } = req.body ?? {};
      ok(
        res,
        await prodSvc.transitionProductionPlan(db, {
          productionPlanId: req.params.id,
          action,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.post(
    '/production/mrp-runs',
    requireAuth,
    requirePermission('production.write'),
    asyncHandler(async (req, res) => {
      const { productionPlanId, warehouseId, runSync } = req.body ?? {};
      ok(
        res,
        await prodSvc.runMrpJob(db, {
          productionPlanId,
          warehouseId,
          actor: getActor(req),
          requestId: getReqId(req),
          runSync: runSync !== false,
        }),
        undefined,
        201
      );
    })
  );

  router.get(
    '/production/mrp-runs/:id',
    requireAuth,
    requirePermission('production.read'),
    asyncHandler(async (req, res) => {
      ok(res, await prodSvc.getMrpRunDetail(db, req.params.id));
    })
  );

  router.post(
    '/production/orders',
    requireAuth,
    requirePermission('production.write'),
    asyncHandler(async (req, res) => {
      const { productionPlanId, modelId, mrpRunId, plannedQty } = req.body ?? {};
      ok(
        res,
        await prodSvc.createProductionOrder(db, {
          productionPlanId,
          modelId,
          mrpRunId,
          plannedQty: Number(plannedQty),
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.get(
    '/production/orders/:id',
    requireAuth,
    requirePermission('production.read'),
    asyncHandler(async (req, res) => {
      ok(res, await prodSvc.getProductionOrderDetail(db, req.params.id, getActor(req)));
    })
  );

  router.post(
    '/production/orders/:id/action',
    requireAuth,
    requirePermission('production.write'),
    asyncHandler(async (req, res) => {
      const { action, overrideReason, warehouseId, targetFgWarehouseId, producedQty, stage, note } = req.body ?? {};
      ok(
        res,
        await prodSvc.executeProductionOrderAction(db, {
          orderId: req.params.id,
          action,
          overrideReason,
          warehouseId,
          targetFgWarehouseId,
          producedQty: producedQty !== undefined ? Number(producedQty) : undefined,
          stage,
          note,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  // -------------------------------------------------------------------------
  // Module 4: Inventory & Warehouse Control
  // -------------------------------------------------------------------------
  router.get(
    '/inventory/warehouses',
    requireAuth,
    requirePermission('inventory.read'),
    asyncHandler(async (req, res) => {
      ok(res, await invSvc.listWarehouses(db, getActor(req)));
    })
  );

  router.get(
    '/inventory/balances',
    requireAuth,
    requirePermission('inventory.read'),
    asyncHandler(async (req, res) => {
      ok(
        res,
        await invSvc.listInventoryBalances(db, {
          warehouseId: req.query.warehouse_id as string | undefined,
          itemType: req.query.item_type as string | undefined,
          actor: getActor(req),
        })
      );
    })
  );

  router.get(
    '/inventory/ledger',
    requireAuth,
    requirePermission('inventory.read'),
    asyncHandler(async (req, res) => {
      const [movements, reconciliation] = await Promise.all([
        invSvc.listMovements(db, {
          warehouseId: req.query.warehouse_id as string | undefined,
          itemId: req.query.item_id as string | undefined,
        }),
        invSvc.reconcileStockLedger(db),
      ]);
      ok(res, { movements, reconciliation });
    })
  );

  router.post(
    '/inventory/movements/:id/reverse',
    requireAuth,
    requirePermission('inventory.write'),
    asyncHandler(async (req, res) => {
      const { reason } = req.body ?? {};
      ok(
        res,
        await invSvc.reverseInventoryMovement(db, {
          movementId: req.params.id,
          reason,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.get(
    '/inventory/goods-receipts',
    requireAuth,
    requirePermission('inventory.read'),
    asyncHandler(async (_req, res) => {
      ok(res, await invSvc.listGoodsReceipts(db));
    })
  );

  router.post(
    '/inventory/goods-receipts',
    requireAuth,
    requirePermission('inventory.write'),
    asyncHandler(async (req, res) => {
      const { sourceType, sourceId, poLineId, warehouseId, receivedQty, notes } = req.body ?? {};
      const idempotencyKey = (req.headers['idempotency-key'] as string | undefined) || req.body?.idempotencyKey;
      ok(
        res,
        await invSvc.postGoodsReceipt(db, {
          sourceType,
          sourceId,
          poLineId,
          warehouseId,
          receivedQty: Number(receivedQty),
          notes,
          idempotencyKey,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.get(
    '/inventory/goods-issues',
    requireAuth,
    requirePermission('inventory.read'),
    asyncHandler(async (_req, res) => {
      ok(res, await invSvc.listGoodsIssues(db));
    })
  );

  router.post(
    '/inventory/goods-issues',
    requireAuth,
    requirePermission('inventory.write'),
    asyncHandler(async (req, res) => {
      const { purpose, sourceId, warehouseId, itemType, itemId, issuedQty, notes } = req.body ?? {};
      const idempotencyKey = (req.headers['idempotency-key'] as string | undefined) || req.body?.idempotencyKey;
      ok(
        res,
        await invSvc.postStandaloneGoodsIssue(db, {
          purpose,
          sourceId,
          warehouseId,
          itemType,
          itemId,
          issuedQty: Number(issuedQty),
          notes,
          idempotencyKey,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.get(
    '/inventory/transfers',
    requireAuth,
    requirePermission('inventory.read'),
    asyncHandler(async (req, res) => {
      ok(res, await invSvc.listTransfers(db, getActor(req)));
    })
  );

  router.post(
    '/inventory/transfers',
    requireAuth,
    requirePermission('inventory.write'),
    asyncHandler(async (req, res) => {
      const { originWarehouseId, destinationWarehouseId, itemType, itemId, requestedQty, reason, submitImmediately } = req.body ?? {};
      ok(
        res,
        await invSvc.createStockTransfer(db, {
          originWarehouseId,
          destinationWarehouseId,
          itemType,
          itemId,
          requestedQty: Number(requestedQty),
          reason,
          submitImmediately,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.post(
    '/inventory/transfers/:id/transition',
    requireAuth,
    requirePermission('inventory.write', 'inventory.approve'),
    asyncHandler(async (req, res) => {
      const { action, comment } = req.body ?? {};
      ok(
        res,
        await invSvc.transitionStockTransfer(db, {
          transferId: req.params.id,
          action,
          comment,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.post(
    '/inventory/transfers/:id/dispatch',
    requireAuth,
    requirePermission('inventory.write'),
    asyncHandler(async (req, res) => {
      ok(res, await invSvc.dispatchStockTransfer(db, req.params.id, getActor(req), getReqId(req)));
    })
  );

  router.post(
    '/inventory/transfers/:id/receive',
    requireAuth,
    requirePermission('inventory.write'),
    asyncHandler(async (req, res) => {
      const { receivedQty, discrepancyNote } = req.body ?? {};
      ok(
        res,
        await invSvc.receiveStockTransfer(db, {
          transferId: req.params.id,
          receivedQty: receivedQty !== undefined ? Number(receivedQty) : undefined,
          discrepancyNote,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.get(
    '/inventory/policies-alerts',
    requireAuth,
    requirePermission('inventory.read'),
    asyncHandler(async (req, res) => {
      ok(res, await invSvc.listPoliciesAndAlerts(db, getActor(req)));
    })
  );

  router.post(
    '/inventory/policies',
    requireAuth,
    requirePermission('inventory.write'),
    asyncHandler(async (req, res) => {
      const { warehouseId, itemType, itemId, safetyStock, leadTimeDays, avgDailyDemand, reorderPoint, demandSourceNote } = req.body ?? {};
      ok(
        res,
        await invSvc.upsertStockPolicy(db, {
          warehouseId,
          itemType,
          itemId,
          safetyStock: Number(safetyStock),
          leadTimeDays: Number(leadTimeDays),
          avgDailyDemand: Number(avgDailyDemand),
          reorderPoint: reorderPoint !== undefined ? Number(reorderPoint) : undefined,
          demandSourceNote,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.post(
    '/inventory/alerts/recalculate',
    requireAuth,
    requirePermission('inventory.write'),
    asyncHandler(async (req, res) => {
      ok(res, await invSvc.recalculateAllStockAlerts(db, getActor(req), getReqId(req)));
    })
  );

  router.post(
    '/inventory/adjustments',
    requireAuth,
    requirePermission('inventory.write'),
    asyncHandler(async (req, res) => {
      const { warehouseId, itemType, itemId, qtyDelta, reason } = req.body ?? {};
      ok(
        res,
        await invSvc.requestStockAdjustment(db, {
          warehouseId,
          itemType,
          itemId,
          qtyDelta: Number(qtyDelta),
          reason,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.post(
    '/inventory/alerts/:id/acknowledge',
    requireAuth,
    requirePermission('inventory.write'),
    asyncHandler(async (req, res) => {
      ok(res, await invSvc.acknowledgeAlert(db, req.params.id, getActor(req), getReqId(req)));
    })
  );

  router.get(
    '/inventory/dealer-swaps/recommendations',
    requireAuth,
    requirePermission('inventory.read', 'logistics.read'),
    asyncHandler(async (req, res) => {
      ok(res, await invSvc.listDealerSwapRecommendations(db, getActor(req)));
    })
  );

  router.get(
    '/inventory/dealer-swaps',
    requireAuth,
    requirePermission('inventory.read', 'logistics.read'),
    asyncHandler(async (req, res) => {
      ok(res, await invSvc.listDealerSwaps(db, getActor(req)));
    })
  );

  router.post(
    '/inventory/dealer-swaps',
    requireAuth,
    requirePermission('inventory.write', 'logistics.write'),
    asyncHandler(async (req, res) => {
      const parsed = parseOrThrow(dealerSwapCreateSchema, req.body ?? {});
      ok(
        res,
        await invSvc.createDealerSwap(db, {
          sourceDealerId: parsed.sourceDealerId,
          targetDealerId: parsed.targetDealerId,
          modelId: parsed.modelId,
          requestedQty: parsed.requestedQty,
          reason: parsed.reason,
          submitImmediately: parsed.submitImmediately,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.post(
    '/inventory/dealer-swaps/:id/transition',
    requireAuth,
    requirePermission('inventory.write', 'inventory.approve', 'logistics.write', 'logistics.approve'),
    asyncHandler(async (req, res) => {
      const { action, comment } = req.body ?? {};
      ok(
        res,
        await invSvc.transitionDealerSwap(db, {
          swapId: req.params.id,
          action,
          comment,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  // -------------------------------------------------------------------------
  // Module 5: Logistics & Fulfillment
  // -------------------------------------------------------------------------
  router.get(
    '/logistics/route-scenarios',
    requireAuth,
    requirePermission('logistics.read'),
    asyncHandler(async (req, res) => {
      ok(res, await logSvc.listRouteScenarios(db, getActor(req)));
    })
  );

  router.post(
    '/logistics/route-scenarios',
    requireAuth,
    requirePermission('logistics.write'),
    asyncHandler(async (req, res) => {
      const { scenarioCode, originWarehouseId, destinationLabel, transportMode, distanceKm, estimatedHours, emissionFactorKgPerTkm, emissionFactorSource, notes } = req.body ?? {};
      ok(
        res,
        await logSvc.createRouteScenario(db, {
          scenarioCode,
          originWarehouseId,
          destinationLabel,
          transportMode,
          distanceKm: Number(distanceKm),
          estimatedHours: Number(estimatedHours),
          emissionFactorKgPerTkm: emissionFactorKgPerTkm !== undefined && emissionFactorKgPerTkm !== null ? Number(emissionFactorKgPerTkm) : null,
          emissionFactorSource,
          notes,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.patch(
    '/logistics/route-scenarios/:id',
    requireAuth,
    requirePermission('logistics.write'),
    asyncHandler(async (req, res) => {
      const { destinationLabel, transportMode, distanceKm, estimatedHours, emissionFactorKgPerTkm, isActive, notes } = req.body ?? {};
      ok(
        res,
        await logSvc.updateRouteScenario(db, {
          routeScenarioId: req.params.id,
          destinationLabel,
          transportMode,
          distanceKm: distanceKm !== undefined ? Number(distanceKm) : undefined,
          estimatedHours: estimatedHours !== undefined ? Number(estimatedHours) : undefined,
          emissionFactorKgPerTkm: emissionFactorKgPerTkm !== undefined ? (emissionFactorKgPerTkm === null ? null : Number(emissionFactorKgPerTkm)) : undefined,
          isActive,
          notes,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.get(
    '/logistics/allocations',
    requireAuth,
    requirePermission('logistics.read'),
    asyncHandler(async (req, res) => {
      ok(res, await logSvc.listAllocations(db, getActor(req)));
    })
  );

  router.post(
    '/logistics/allocations',
    requireAuth,
    requirePermission('logistics.write'),
    asyncHandler(async (req, res) => {
      const { dealerOrderId, warehouseId, modelId, allocatedQty, submitImmediately, requireApproval } = req.body ?? {};
      ok(
        res,
        await logSvc.createAllocation(db, {
          dealerOrderId,
          warehouseId,
          modelId,
          allocatedQty: Number(allocatedQty),
          submitImmediately,
          requireApproval,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.post(
    '/logistics/allocations/:id/transition',
    requireAuth,
    requirePermission('logistics.write', 'logistics.approve'),
    asyncHandler(async (req, res) => {
      const { action, comment } = req.body ?? {};
      ok(
        res,
        await logSvc.transitionAllocation(db, {
          allocationId: req.params.id,
          action,
          comment,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.get(
    '/logistics/shipments',
    requireAuth,
    requirePermission('logistics.read'),
    asyncHandler(async (req, res) => {
      ok(res, await logSvc.listShipments(db, getActor(req)));
    })
  );

  router.get(
    '/logistics/shipments/:id',
    requireAuth,
    requirePermission('logistics.read'),
    asyncHandler(async (req, res) => {
      ok(res, await logSvc.getShipmentDetail(db, req.params.id, getActor(req)));
    })
  );

  router.post(
    '/logistics/shipments',
    requireAuth,
    requirePermission('logistics.write'),
    asyncHandler(async (req, res) => {
      const { allocationId, carrierId, routeScenarioId, plannedDispatchAt, promisedDeliveryAt } = req.body ?? {};
      ok(
        res,
        await logSvc.createShipment(db, {
          allocationId,
          carrierId,
          routeScenarioId,
          plannedDispatchAt,
          promisedDeliveryAt,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.post(
    '/logistics/shipments/:id/dispatch',
    requireAuth,
    requirePermission('logistics.write'),
    asyncHandler(async (req, res) => {
      const idempotencyKey = (req.headers['idempotency-key'] as string | undefined) || req.body?.idempotencyKey;
      ok(
        res,
        await logSvc.dispatchShipment(db, {
          shipmentId: req.params.id,
          idempotencyKey,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.post(
    '/logistics/shipments/:id/cancel',
    requireAuth,
    requirePermission('logistics.write'),
    asyncHandler(async (req, res) => {
      const { reason } = req.body ?? {};
      ok(
        res,
        await logSvc.cancelShipment(db, {
          shipmentId: req.params.id,
          reason,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.post(
    '/logistics/shipments/:id/resolve-exception',
    requireAuth,
    requirePermission('logistics.write'),
    asyncHandler(async (req, res) => {
      const { resolutionNote, locationLabel } = req.body ?? {};
      ok(
        res,
        await logSvc.resolveShipmentException(db, {
          shipmentId: req.params.id,
          resolutionNote,
          locationLabel,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.post(
    '/logistics/shipments/:id/tracking',
    requireAuth,
    requirePermission('logistics.write'),
    asyncHandler(async (req, res) => {
      const { eventType, eventTimestamp, locationLabel, note } = req.body ?? {};
      ok(
        res,
        await logSvc.addTrackingEvent(db, {
          shipmentId: req.params.id,
          eventType,
          eventTimestamp: eventTimestamp || nowIso(),
          locationLabel,
          note,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.post(
    '/logistics/shipments/:id/pod',
    requireAuth,
    requirePermission('logistics.write'),
    asyncHandler(async (req, res) => {
      const { receiverName, receiverRole, deliveredAt, acceptedQty, rejectedQty, discrepancyNote, attachmentKey, postDealerReceipt } = req.body ?? {};
      const idempotencyKey = (req.headers['idempotency-key'] as string | undefined) || req.body?.idempotencyKey;
      ok(
        res,
        await logSvc.recordProofOfDelivery(db, {
          shipmentId: req.params.id,
          receiverName,
          receiverRole,
          deliveredAt: deliveredAt || nowIso(),
          acceptedQty: Number(acceptedQty),
          rejectedQty: Number(rejectedQty || 0),
          discrepancyNote,
          attachmentKey,
          postDealerReceipt,
          idempotencyKey,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  // -------------------------------------------------------------------------
  // Approvals, Reports, Data Governance, and Admin
  // -------------------------------------------------------------------------
  router.get(
    '/approvals',
    requireAuth,
    requirePermission('approvals.read'),
    asyncHandler(async (req, res) => {
      ok(res, await listApprovalsScoped(db, getActor(req), req.query.scope as string | undefined));
    })
  );

  router.post(
    '/approvals/:id/decide',
    requireAuth,
    requirePermission('approvals.decide', 'demand.approve', 'procurement.approve', 'production.approve', 'inventory.approve', 'logistics.approve'),
    asyncHandler(async (req, res) => {
      const { decision, comment } = req.body ?? {};
      ok(
        res,
        await decideApproval(db, {
          approvalId: req.params.id,
          decision,
          comment,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.get(
    '/reports/executive',
    requireAuth,
    requirePermission('reports.read'),
    asyncHandler(async (_req, res) => {
      ok(res, await govSvc.getExecutiveReportData(db));
    })
  );

  router.get(
    '/reports/export',
    requireAuth,
    requirePermission('reports.export'),
    asyncHandler(async (req, res) => {
      const dataset = String(req.query.dataset || 'public_sales');
      const format = req.query.format === 'json' ? 'json' : 'csv';
      const file = await govSvc.buildDatasetExport(db, {
        dataset,
        format,
        actor: getActor(req),
        requestId: getReqId(req),
      });
      res.setHeader('Content-Type', file.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
      res.send(file.body);
    })
  );

  router.get(
    '/data/governance',
    requireAuth,
    requirePermission('data.read'),
    asyncHandler(async (_req, res) => {
      ok(res, await govSvc.listDataGovernance(db));
    })
  );

  router.get(
    '/data/lineage',
    requireAuth,
    requirePermission('data.read'),
    asyncHandler(async (req, res) => {
      ok(
        res,
        await govSvc.getDataLineage(db, {
          entityType: req.query.entity_type as string | undefined,
          entityId: req.query.entity_id as string | undefined,
          sourceDocumentCode: req.query.source_document_code as string | undefined,
        })
      );
    })
  );

  router.get(
    '/data/lineage/:entityType/:entityId',
    requireAuth,
    requirePermission('data.read'),
    asyncHandler(async (req, res) => {
      ok(
        res,
        await govSvc.getDataLineage(db, {
          entityType: req.params.entityType,
          entityId: req.params.entityId,
        })
      );
    })
  );

  router.post(
    '/data/imports',
    requireAuth,
    requirePermission('data.write'),
    upload.single('file'),
    asyncHandler(async (req, res) => {
      if (!req.file) throw new AppError(400, 'FILE_REQUIRED', 'Spreadsheet file (.xlsx, .xls, or .csv) is required.');
      const sourceType = (req.body?.sourceType || 'TOYOTA_MONTHLY_RESULTS') as
        | 'TOYOTA_MONTHLY_RESULTS'
        | 'OICA_BENCHMARK'
        | 'PARAMETER_UPDATE';
      const batch = await govSvc.stageAndParseWorkbook(db, {
        fileName: req.file.originalname,
        fileBuffer: req.file.buffer,
        sourceType,
        sourceDocumentCode: req.body?.sourceDocumentCode,
        uploadDir,
        actor: getActor(req),
        requestId: getReqId(req),
      });
      ok(res, batch, undefined, 201);
    })
  );

  router.get(
    '/data/imports/:id',
    requireAuth,
    requirePermission('data.read'),
    asyncHandler(async (req, res) => {
      ok(res, await govSvc.getImportBatchDetail(db, req.params.id));
    })
  );

  router.post(
    '/data/imports/:id/validate',
    requireAuth,
    requirePermission('data.write'),
    asyncHandler(async (req, res) => {
      ok(res, await govSvc.validateImportBatch(db, req.params.id, getActor(req), getReqId(req)));
    })
  );

  router.post(
    '/data/imports/:id/publish',
    requireAuth,
    requirePermission('data.write'),
    asyncHandler(async (req, res) => {
      ok(res, await govSvc.publishImportBatch(db, req.params.id, getActor(req), getReqId(req)));
    })
  );

  router.post(
    '/data/quality-issues/:id/resolve',
    requireAuth,
    requirePermission('data.write'),
    asyncHandler(async (req, res) => {
      const { status, note } = req.body ?? {};
      ok(
        res,
        await govSvc.resolveQualityIssue(db, {
          issueId: req.params.id,
          status,
          note,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.post(
    '/data/reconciliations/:id/decide',
    requireAuth,
    requirePermission('data.write'),
    asyncHandler(async (req, res) => {
      const { selectedSnapshot, decisionNote } = req.body ?? {};
      ok(
        res,
        await govSvc.decideSnapshotReconciliation(db, {
          reconciliationId: req.params.id,
          selectedSnapshot,
          decisionNote,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.post(
    '/data/parameters',
    requireAuth,
    requirePermission('data.write'),
    asyncHandler(async (req, res) => {
      const { parameterCode, parameterName, category, valueText, numericValue, unit, marketScope, validFrom, validTo, sourceReference, limitationNote, dataStatus } = req.body ?? {};
      ok(
        res,
        await govSvc.createParameter(db, {
          parameterCode,
          parameterName,
          category,
          valueText,
          numericValue: numericValue !== undefined && numericValue !== null ? Number(numericValue) : null,
          unit,
          marketScope,
          validFrom,
          validTo,
          sourceReference,
          limitationNote,
          dataStatus,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.patch(
    '/data/parameters/:id',
    requireAuth,
    requirePermission('data.write'),
    asyncHandler(async (req, res) => {
      const { valueText, numericValue, unit, limitationNote, isActive } = req.body ?? {};
      ok(
        res,
        await govSvc.updateParameter(db, {
          parameterId: req.params.id,
          valueText,
          numericValue: numericValue !== undefined ? (numericValue === null ? null : Number(numericValue)) : undefined,
          unit,
          limitationNote,
          isActive,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.post(
    '/admin/master-data/:entityType',
    requireAuth,
    requirePermission('admin.users', 'data.write'),
    asyncHandler(async (req, res) => {
      ok(
        res,
        await govSvc.createMasterEntity(db, {
          entityType: req.params.entityType.toUpperCase() as 'MODEL' | 'PART' | 'WAREHOUSE' | 'DEALER' | 'CARRIER',
          payload: req.body ?? {},
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.patch(
    '/admin/master-data/:entityType/:id',
    requireAuth,
    requirePermission('admin.users', 'data.write'),
    asyncHandler(async (req, res) => {
      ok(
        res,
        await govSvc.updateMasterEntity(db, {
          entityType: req.params.entityType.toUpperCase() as 'MODEL' | 'PART' | 'WAREHOUSE' | 'DEALER' | 'CARRIER',
          id: req.params.id,
          payload: req.body ?? {},
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.get(
    '/admin/users',
    requireAuth,
    requirePermission('admin.users'),
    asyncHandler(async (_req, res) => {
      const users = await db.all(
        `SELECT u.user_id, u.email, u.display_name, u.role_id, u.supplier_id, u.region_scope, u.status, u.created_at,
                r.role_code, r.role_name
         FROM users u
         JOIN roles r ON r.role_id = u.role_id
         ORDER BY u.created_at ASC`
      );
      const roles = await db.all('SELECT * FROM roles ORDER BY role_code ASC');
      ok(res, { users, roles });
    })
  );

  router.post(
    '/admin/users',
    requireAuth,
    requirePermission('admin.users'),
    asyncHandler(async (req, res) => {
      const { email, displayName, roleId, supplierId, regionScope, password } = req.body ?? {};
      ok(
        res,
        await govSvc.createUserAdmin(db, {
          email,
          displayName,
          roleId,
          supplierId,
          regionScope,
          password,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    })
  );

  router.patch(
    '/admin/users/:id',
    requireAuth,
    requirePermission('admin.users'),
    asyncHandler(async (req, res) => {
      const { status, roleId, supplierId, regionScope } = req.body ?? {};
      ok(
        res,
        await govSvc.updateUserAdmin(db, {
          userId: req.params.id,
          status,
          roleId,
          supplierId,
          regionScope,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.get(
    '/admin/roles',
    requireAuth,
    requirePermission('admin.users'),
    asyncHandler(async (_req, res) => {
      ok(res, await govSvc.listRolesWithPermissions(db));
    })
  );

  router.put(
    '/admin/roles/:id/permissions',
    requireAuth,
    requirePermission('admin.users'),
    asyncHandler(async (req, res) => {
      const { permissionCodes } = req.body ?? {};
      ok(
        res,
        await govSvc.updateRolePermissions(db, {
          roleId: req.params.id,
          permissionCodes: Array.isArray(permissionCodes) ? permissionCodes : [],
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.get(
    '/admin/settings',
    requireAuth,
    requirePermission('admin.users'),
    asyncHandler(async (_req, res) => {
      const [workflowSettings, systemSettings] = await Promise.all([
        db.all('SELECT * FROM workflow_settings ORDER BY entity_type ASC'),
        db.all('SELECT * FROM system_settings ORDER BY setting_key ASC'),
      ]);
      ok(res, { workflowSettings, systemSettings });
    })
  );

  router.patch(
    '/admin/workflow-settings/:id',
    requireAuth,
    requirePermission('admin.users'),
    asyncHandler(async (req, res) => {
      const actor = getActor(req);
      const { preventSelfApproval } = req.body ?? {};
      const val = preventSelfApproval ? 1 : 0;
      await withTransaction(db, async () => {
        const upd = await db.run(
          'UPDATE workflow_settings SET prevent_self_approval = ?, updated_by = ?, updated_at = ? WHERE setting_id = ?',
          val,
          actor.userId,
          nowIso(),
          req.params.id
        );
        if (upd.changes === 0) throw new AppError(404, 'NOT_FOUND', 'Workflow setting not found.');
        await recordAuditLog(db, {
          actorId: actor.userId,
          actorEmail: actor.email,
          action: 'WORKFLOW_SETTING_UPDATED',
          entityType: 'WORKFLOW_SETTING',
          entityId: req.params.id,
          after: { preventSelfApproval: Boolean(val) },
          requestId: getReqId(req),
        });
      });
      ok(res, await db.get('SELECT * FROM workflow_settings WHERE setting_id = ?', req.params.id));
    })
  );

  router.patch(
    '/admin/system-settings/:key',
    requireAuth,
    requirePermission('admin.users'),
    asyncHandler(async (req, res) => {
      const { settingValue } = req.body ?? {};
      ok(
        res,
        await govSvc.updateSystemSetting(db, {
          settingKey: req.params.key,
          settingValue: String(settingValue ?? ''),
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    })
  );

  router.get(
    '/admin/audit-logs',
    requireAuth,
    requirePermission('audit.read', 'admin.users'),
    asyncHandler(async (req, res) => {
      ok(
        res,
        await govSvc.listAuditLogsPaginated(db, {
          page: req.query.page ? Number(req.query.page) : undefined,
          pageSize: req.query.page_size ? Number(req.query.page_size) : undefined,
          q: req.query.q as string | undefined,
          entityType: req.query.entity_type as string | undefined,
          action: req.query.action as string | undefined,
        })
      );
    })
  );

  // Unknown API routes return JSON 404 (never HTML)
  router.use((_req, _res, next) => {
    next(new AppError(404, 'API_NOT_FOUND', 'API endpoint not found.'));
  });

  // Global JSON error handler
  router.use((err: unknown, req: AuthedRequest, res: Response, _next: NextFunction) => {
    const requestId = getReqId(req);
    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: err.message,
          details: err.details ?? null,
          request_id: requestId,
        },
      });
      return;
    }
    const msg = err instanceof Error ? err.message : 'Internal server error';
    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: process.env.NODE_ENV === 'production' ? 'Unexpected server error.' : msg,
        request_id: requestId,
      },
    });
  });

  return router;
}
