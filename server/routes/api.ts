import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import { AppError, newId, nowIso } from '../services/helpers.ts';
import {
  buildAuthMiddleware,
  clearSessionCookie,
  completePasswordReset,
  createPasswordResetRequest,
  extractSessionToken,
  loadUserFromSession,
  loginUser,
  logoutSession,
  setSessionCookie,
  type AuthUser,
} from '../services/authService.ts';
import { decideApproval, recordAuditLog } from '../services/workflowService.ts';
import { getBackgroundJob } from '../services/workerService.ts';
import * as demandSvc from '../services/demandService.ts';
import * as procSvc from '../services/procurementService.ts';
import * as prodSvc from '../services/productionService.ts';
import * as invSvc from '../services/inventoryService.ts';
import * as logSvc from '../services/logisticsService.ts';
import * as govSvc from '../services/governanceService.ts';
import { withTransaction } from '../db/connection.ts';
import { getDemoSeedPassword } from '../db/seed.ts';

type AuthedRequest = Request & { authUser?: AuthUser; requestId?: string };

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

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

export function createApiRouter(db: DatabaseSync, uploadDir: string) {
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
  router.get('/health', (_req, res) => {
    const check = db.prepare('SELECT 1 as ok').get();
    ok(res, { status: 'healthy', database: check });
  });

  router.get('/public/home-summary', (_req, res) => {
    ok(res, govSvc.getPublicHomeSummary(db), { provenance: 'REAL_PUBLIC' });
  });

  // -------------------------------------------------------------------------
  // Authentication (Internal accounts only - no public self-registration)
  // -------------------------------------------------------------------------
  router.post('/auth/register', (_req, _res, next) => {
    next(new AppError(403, 'REGISTRATION_DISABLED', 'Public self-registration is disabled. Contact System Administrator.'));
  });

  router.post('/auth/login', (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const { email, password } = req.body ?? {};
      const ipOrKey = req.ip || 'local';
      const { token, user } = loginUser(db, {
        email: String(email ?? ''),
        password: String(password ?? ''),
        ipOrKey,
        requestId: getReqId(req),
      });
      setSessionCookie(res, token);
      ok(res, { token, user });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = getActor(req);
    logoutSession(db, actor.sessionId, actor.userId, actor.email, getReqId(req));
    clearSessionCookie(res);
    ok(res, { signedOut: true });
  });

  router.get('/auth/session', (req: AuthedRequest, res: Response) => {
    const { token } = extractSessionToken(req);
    const user = token ? loadUserFromSession(db, token) : null;
    ok(res, { authenticated: Boolean(user), user });
  });

  router.get('/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    ok(res, { user: getActor(req) });
  });

  router.post('/auth/forgot-password', (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const { email } = req.body ?? {};
      if (!email) throw new AppError(400, 'VALIDATION_ERROR', 'Email is required.');
      const result = createPasswordResetRequest(db, String(email), getReqId(req));
      ok(res, result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/reset-password', (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const { token, newPassword } = req.body ?? {};
      completePasswordReset(db, { token: String(token ?? ''), newPassword: String(newPassword ?? ''), requestId: getReqId(req) });
      ok(res, { resetCompleted: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/demo-autofill', (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const allowDemoAutofill = process.env.NODE_ENV !== 'production' || process.env.ENABLE_DEMO_AUTOFILL === 'true';
      if (!allowDemoAutofill) {
        throw new AppError(403, 'DEMO_AUTOFILL_DISABLED', 'Automatic demo credential fill is disabled in production.');
      }
      const emailNorm = String(req.body?.email ?? '').trim().toLowerCase();
      if (!emailNorm || !emailNorm.endsWith('@scmnexus.demo')) {
        throw new AppError(400, 'INVALID_DEMO_ACCOUNT', 'A valid demo role email is required.');
      }
      const row = db
        .prepare("SELECT email FROM users WHERE lower(email) = ? AND status = 'ACTIVE'")
        .get(emailNorm) as { email: string } | undefined;
      if (!row) {
        throw new AppError(404, 'NOT_FOUND', 'Seeded demo account not found.');
      }
      ok(res, { email: row.email, password: getDemoSeedPassword() });
    } catch (err) {
      next(err);
    }
  });

  // -------------------------------------------------------------------------
  // Shared Workspace Shell: Overview, Notifications, Search, Jobs, Master Data
  // -------------------------------------------------------------------------
  router.get('/overview', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const user = getActor(req);
      if (user.roleCode === 'SUPPLIER_PORTAL_USER') {
        throw new AppError(403, 'FORBIDDEN', 'Supplier portal users must use /api/v1/supplier-portal endpoints.');
      }
      ok(res, govSvc.getWorkspaceOverview(db, user));
    } catch (err) {
      next(err);
    }
  });

  router.get('/master-data', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = getActor(req);
    const data = govSvc.listMasterData(db);
    if (user.roleCode === 'SUPPLIER_PORTAL_USER') {
      ok(res, {
        regions: data.regions,
        parts: data.parts,
        suppliers: data.suppliers.filter((s) => (s as { supplier_id: string }).supplier_id === user.supplierId),
      });
      return;
    }
    ok(res, data);
  });

  router.get('/search', requireAuth, (req: AuthedRequest, res: Response) => {
    const q = String(req.query.q ?? '');
    ok(res, govSvc.authorizedSearch(db, getActor(req), q));
  });

  router.get('/notifications', requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = getActor(req);
    const rows = db
      .prepare('SELECT * FROM notifications WHERE recipient_user_id = ? ORDER BY created_at DESC LIMIT 40')
      .all(actor.userId);
    ok(res, rows);
  });

  router.patch('/notifications/:id/read', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const actor = getActor(req);
      const upd = db
        .prepare('UPDATE notifications SET is_read = 1 WHERE notification_id = ? AND recipient_user_id = ?')
        .run(req.params.id, actor.userId);
      if (upd.changes === 0) throw new AppError(404, 'NOT_FOUND', 'Notification not found.');
      ok(res, { id: req.params.id, is_read: 1 });
    } catch (err) {
      next(err);
    }
  });

  router.get('/jobs/:jobId', requireAuth, (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const job = getBackgroundJob(db, req.params.jobId);
      if (!job) throw new AppError(404, 'NOT_FOUND', 'Background job not found.');
      ok(res, job);
    } catch (err) {
      next(err);
    }
  });

  // -------------------------------------------------------------------------
  // Module 1: Demand & Sales Planning
  // -------------------------------------------------------------------------
  router.get('/demand/sales', requireAuth, requirePermission('demand.read'), (req: AuthedRequest, res: Response) => {
    ok(
      res,
      demandSvc.listSalesFacts(db, {
        measureGroup: req.query.measure_group as string | undefined,
        regionCode: req.query.region_code as string | undefined,
        periodGrain: req.query.period_grain as string | undefined,
        from: req.query.from as string | undefined,
        to: req.query.to as string | undefined,
        snapshotCode: req.query.snapshot_code as string | undefined,
      }),
      { dataStatus: 'REAL_PUBLIC' }
    );
  });

  router.get('/demand/regional-analysis', requireAuth, requirePermission('demand.read'), (req: AuthedRequest, res: Response) => {
    ok(
      res,
      demandSvc.getRegionalAnalysis(db, {
        measureGroup: req.query.measure_group as string | undefined,
        periodGrain: req.query.period_grain as string | undefined,
      }),
      { dataStatus: 'REAL_PUBLIC' }
    );
  });

  router.get('/demand/forecasts', requireAuth, requirePermission('demand.read'), (_req, res) => {
    ok(res, demandSvc.listForecasts(db));
  });

  router.get('/demand/forecasts/:id', requireAuth, requirePermission('demand.read'), (req, res, next) => {
    try {
      ok(res, demandSvc.getForecastById(db, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/demand/forecasts/run', requireAuth, requirePermission('demand.write'), (req: AuthedRequest, res, next) => {
    try {
      const { metricGroup, regionCode, horizon, method, windowSize, runSync } = req.body ?? {};
      const job = demandSvc.runForecastJob(db, {
        metricGroup: String(metricGroup || 'SALES'),
        regionCode: String(regionCode || 'GLOBAL'),
        horizon: Number(horizon || 6),
        method: method === 'MOVING_AVERAGE' ? 'MOVING_AVERAGE' : 'SEASONAL_NAIVE',
        windowSize: windowSize !== undefined ? Number(windowSize) : undefined,
        actor: getActor(req),
        requestId: getReqId(req),
        runSync: runSync !== false,
      });
      ok(res, job, { decisionSupportOnly: true }, 201);
    } catch (err) {
      next(err);
    }
  });

  router.post('/demand/forecasts/:id/review', requireAuth, requirePermission('demand.approve', 'demand.write'), (req: AuthedRequest, res, next) => {
    try {
      const { status, comment } = req.body ?? {};
      ok(res, demandSvc.reviewForecast(db, { forecastRunId: req.params.id, status, comment, actor: getActor(req), requestId: getReqId(req) }));
    } catch (err) {
      next(err);
    }
  });

  router.get('/demand/dealer-orders', requireAuth, requirePermission('demand.read'), (_req, res) => {
    ok(res, demandSvc.listDealerOrders(db));
  });

  router.post('/demand/dealer-orders', requireAuth, requirePermission('demand.write'), (req: AuthedRequest, res, next) => {
    try {
      const { dealerId, regionId, requestedPeriod, requestedDate, notes, lines, submitImmediately } = req.body ?? {};
      const order = demandSvc.createDealerOrder(db, {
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
    } catch (err) {
      next(err);
    }
  });

  router.post('/demand/dealer-orders/:id/transition', requireAuth, requirePermission('demand.write', 'demand.approve'), (req: AuthedRequest, res, next) => {
    try {
      const { targetStatus, comment } = req.body ?? {};
      ok(res, demandSvc.transitionDealerOrder(db, { dealerOrderId: req.params.id, targetStatus, comment, actor: getActor(req), requestId: getReqId(req) }));
    } catch (err) {
      next(err);
    }
  });

  router.get('/demand/plans', requireAuth, requirePermission('demand.read'), (_req, res) => {
    ok(res, demandSvc.listDemandPlans(db));
  });

  router.get('/demand/plans/:id', requireAuth, requirePermission('demand.read'), (req, res, next) => {
    try {
      ok(res, demandSvc.getDemandPlanById(db, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/demand/plans', requireAuth, requirePermission('demand.write'), (req: AuthedRequest, res, next) => {
    try {
      const { planName, periodCode, regionId, forecastRunId, lines } = req.body ?? {};
      const plan = demandSvc.createDemandPlan(db, {
        planName,
        periodCode,
        regionId,
        forecastRunId,
        lines,
        actor: getActor(req),
        requestId: getReqId(req),
      });
      ok(res, plan, undefined, 201);
    } catch (err) {
      next(err);
    }
  });

  router.post('/demand/plans/:id/transition', requireAuth, requirePermission('demand.write', 'demand.approve', 'demand.release'), (req: AuthedRequest, res, next) => {
    try {
      const { action, comment } = req.body ?? {};
      ok(
        res,
        demandSvc.transitionDemandPlan(db, {
          demandPlanId: req.params.id,
          action,
          comment,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    } catch (err) {
      next(err);
    }
  });

  // -------------------------------------------------------------------------
  // Module 2: Supplier Collaboration & Procurement
  // -------------------------------------------------------------------------
  router.get('/procurement/suppliers', requireAuth, requirePermission('procurement.read'), (_req, res) => {
    ok(res, procSvc.listSuppliers(db));
  });

  router.get('/procurement/suppliers/:id', requireAuth, requirePermission('procurement.read'), (req, res, next) => {
    try {
      ok(res, procSvc.getSupplierDetail(db, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.get('/procurement/assessments', requireAuth, requirePermission('procurement.read'), (_req, res) => {
    ok(res, procSvc.listAssessments(db));
  });

  router.post('/procurement/assessments', requireAuth, requirePermission('procurement.write'), (req: AuthedRequest, res, next) => {
    try {
      const { supplierId, assessmentPeriod, notes, items, submitImmediately } = req.body ?? {};
      ok(
        res,
        procSvc.createAssessment(db, { supplierId, assessmentPeriod, notes, items, submitImmediately, actor: getActor(req), requestId: getReqId(req) }),
        undefined,
        201
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/procurement/assessments/:id/review', requireAuth, requirePermission('procurement.approve'), (req: AuthedRequest, res, next) => {
    try {
      const { status, notes } = req.body ?? {};
      ok(res, procSvc.reviewAssessment(db, { assessmentId: req.params.id, status, notes, actor: getActor(req), requestId: getReqId(req) }));
    } catch (err) {
      next(err);
    }
  });

  router.get('/procurement/corrective-actions', requireAuth, requirePermission('procurement.read'), (_req, res) => {
    ok(res, procSvc.listCorrectiveActions(db, null));
  });

  router.post('/procurement/corrective-actions', requireAuth, requirePermission('procurement.write'), (req: AuthedRequest, res, next) => {
    try {
      const { assessmentId, title, description, dueDate } = req.body ?? {};
      ok(res, procSvc.createCorrectiveAction(db, { assessmentId, title, description, dueDate, actor: getActor(req), requestId: getReqId(req) }), undefined, 201);
    } catch (err) {
      next(err);
    }
  });

  router.post('/procurement/corrective-actions/:id/verify', requireAuth, requirePermission('procurement.approve'), (req: AuthedRequest, res, next) => {
    try {
      const { decision, closureNotes } = req.body ?? {};
      ok(res, procSvc.verifyCorrectiveAction(db, { actionId: req.params.id, decision, closureNotes, actor: getActor(req), requestId: getReqId(req) }));
    } catch (err) {
      next(err);
    }
  });

  router.get('/procurement/purchase-requests', requireAuth, requirePermission('procurement.read'), (_req, res) => {
    ok(res, procSvc.listPurchaseRequests(db));
  });

  router.post('/procurement/purchase-requests', requireAuth, requirePermission('procurement.write'), (req: AuthedRequest, res, next) => {
    try {
      const { sourceType, sourceMrpRunId, notes, submitImmediately, lines } = req.body ?? {};
      ok(
        res,
        procSvc.createPurchaseRequest(db, {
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
    } catch (err) {
      next(err);
    }
  });

  router.post('/procurement/purchase-requests/:id/transition', requireAuth, requirePermission('procurement.write', 'procurement.approve'), (req: AuthedRequest, res, next) => {
    try {
      const { status, comment } = req.body ?? {};
      ok(res, procSvc.transitionPurchaseRequest(db, { prId: req.params.id, status, comment, actor: getActor(req), requestId: getReqId(req) }));
    } catch (err) {
      next(err);
    }
  });

  router.get('/procurement/purchase-orders', requireAuth, requirePermission('procurement.read'), (_req, res) => {
    ok(res, procSvc.listPurchaseOrders(db, null));
  });

  router.get('/procurement/purchase-orders/:id', requireAuth, requirePermission('procurement.read'), (req, res, next) => {
    try {
      ok(res, procSvc.getPurchaseOrderById(db, req.params.id, null));
    } catch (err) {
      next(err);
    }
  });

  router.post('/procurement/purchase-orders', requireAuth, requirePermission('procurement.write'), (req: AuthedRequest, res, next) => {
    try {
      const { prId, supplierId, warehouseId, expectedDeliveryDate, lines } = req.body ?? {};
      ok(
        res,
        procSvc.createPurchaseOrder(db, {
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
    } catch (err) {
      next(err);
    }
  });

  router.post('/procurement/purchase-orders/:id/transition', requireAuth, requirePermission('procurement.write', 'procurement.approve'), (req: AuthedRequest, res, next) => {
    try {
      const { action, comment } = req.body ?? {};
      ok(res, procSvc.transitionPurchaseOrder(db, { poId: req.params.id, action, comment, actor: getActor(req), requestId: getReqId(req) }));
    } catch (err) {
      next(err);
    }
  });

  // -------------------------------------------------------------------------
  // Supplier Portal (Strict Record-Level Isolation via actor.supplierId)
  // -------------------------------------------------------------------------
  router.get('/supplier-portal/dashboard', requireAuth, requireSupplierPortal, (req: AuthedRequest, res) => {
    const actor = getActor(req);
    const orders = procSvc.listPurchaseOrders(db, actor.supplierId);
    const cars = procSvc.listCorrectiveActions(db, actor.supplierId);
    const profile = procSvc.getSupplierDetail(db, actor.supplierId!);
    ok(res, { supplier: profile, purchaseOrders: orders, correctiveActions: cars });
  });

  router.get('/supplier-portal/purchase-orders', requireAuth, requireSupplierPortal, (req: AuthedRequest, res) => {
    ok(res, procSvc.listPurchaseOrders(db, getActor(req).supplierId));
  });

  router.get('/supplier-portal/purchase-orders/:id', requireAuth, requireSupplierPortal, (req: AuthedRequest, res, next) => {
    try {
      ok(res, procSvc.getPurchaseOrderById(db, req.params.id, getActor(req).supplierId));
    } catch (err) {
      next(err);
    }
  });

  router.post('/supplier-portal/purchase-orders/:id/confirmations', requireAuth, requireSupplierPortal, (req: AuthedRequest, res, next) => {
    try {
      const { poLineId, confirmationType, confirmedQty, etaDate, exceptionNote } = req.body ?? {};
      ok(
        res,
        procSvc.submitSupplierPoConfirmation(db, {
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
    } catch (err) {
      next(err);
    }
  });

  router.get('/supplier-portal/corrective-actions', requireAuth, requireSupplierPortal, (req: AuthedRequest, res) => {
    ok(res, procSvc.listCorrectiveActions(db, getActor(req).supplierId));
  });

  router.post('/supplier-portal/corrective-actions/:id/submit', requireAuth, requireSupplierPortal, (req: AuthedRequest, res, next) => {
    try {
      const { responseText, evidenceReference } = req.body ?? {};
      ok(
        res,
        procSvc.submitSupplierCorrectiveActionResponse(db, {
          actionId: req.params.id,
          responseText,
          evidenceReference,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    } catch (err) {
      next(err);
    }
  });

  // -------------------------------------------------------------------------
  // Module 3: Production & Material Planning
  // -------------------------------------------------------------------------
  router.get('/production/workspace', requireAuth, requirePermission('production.read'), (_req, res) => {
    ok(res, prodSvc.listProductionWorkspace(db));
  });

  router.post('/production/plans', requireAuth, requirePermission('production.write'), (req: AuthedRequest, res, next) => {
    try {
      const { demandPlanId, factoryId, capacityScenarioId, periodCode, horizonMonths, lines } = req.body ?? {};
      ok(
        res,
        prodSvc.createProductionPlan(db, {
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
    } catch (err) {
      next(err);
    }
  });

  router.post('/production/plans/:id/transition', requireAuth, requirePermission('production.write', 'production.approve'), (req: AuthedRequest, res, next) => {
    try {
      const { action } = req.body ?? {};
      ok(res, prodSvc.transitionProductionPlan(db, { productionPlanId: req.params.id, action, actor: getActor(req), requestId: getReqId(req) }));
    } catch (err) {
      next(err);
    }
  });

  router.post('/production/mrp-runs', requireAuth, requirePermission('production.write'), (req: AuthedRequest, res, next) => {
    try {
      const { productionPlanId, warehouseId, runSync } = req.body ?? {};
      ok(
        res,
        prodSvc.runMrpJob(db, {
          productionPlanId,
          warehouseId,
          actor: getActor(req),
          requestId: getReqId(req),
          runSync: runSync !== false,
        }),
        undefined,
        201
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/production/mrp-runs/:id', requireAuth, requirePermission('production.read'), (req, res, next) => {
    try {
      ok(res, prodSvc.getMrpRunDetail(db, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/production/orders', requireAuth, requirePermission('production.write'), (req: AuthedRequest, res, next) => {
    try {
      const { productionPlanId, modelId, mrpRunId, plannedQty } = req.body ?? {};
      ok(
        res,
        prodSvc.createProductionOrder(db, {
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
    } catch (err) {
      next(err);
    }
  });

  router.get('/production/orders/:id', requireAuth, requirePermission('production.read'), (req, res, next) => {
    try {
      ok(res, prodSvc.getProductionOrderDetail(db, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/production/orders/:id/action', requireAuth, requirePermission('production.write'), (req: AuthedRequest, res, next) => {
    try {
      const { action, overrideReason, warehouseId, targetFgWarehouseId, producedQty, stage, note } = req.body ?? {};
      ok(
        res,
        prodSvc.executeProductionOrderAction(db, {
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
    } catch (err) {
      next(err);
    }
  });

  // -------------------------------------------------------------------------
  // Module 4: Inventory & Warehouse Control
  // -------------------------------------------------------------------------
  router.get('/inventory/warehouses', requireAuth, requirePermission('inventory.read'), (_req, res) => {
    ok(res, invSvc.listWarehouses(db));
  });

  router.get('/inventory/balances', requireAuth, requirePermission('inventory.read'), (req, res) => {
    ok(
      res,
      invSvc.listInventoryBalances(db, {
        warehouseId: req.query.warehouse_id as string | undefined,
        itemType: req.query.item_type as string | undefined,
      })
    );
  });

  router.get('/inventory/ledger', requireAuth, requirePermission('inventory.read'), (req, res) => {
    ok(
      res,
      {
        movements: invSvc.listMovements(db, {
          warehouseId: req.query.warehouse_id as string | undefined,
          itemId: req.query.item_id as string | undefined,
        }),
        reconciliation: invSvc.reconcileStockLedger(db),
      }
    );
  });

  router.get('/inventory/goods-receipts', requireAuth, requirePermission('inventory.read'), (_req, res) => {
    ok(res, invSvc.listGoodsReceipts(db));
  });

  router.post('/inventory/goods-receipts', requireAuth, requirePermission('inventory.write'), (req: AuthedRequest, res, next) => {
    try {
      const { sourceType, sourceId, poLineId, warehouseId, receivedQty, notes } = req.body ?? {};
      const idempotencyKey = (req.headers['idempotency-key'] as string | undefined) || req.body?.idempotencyKey;
      ok(
        res,
        invSvc.postGoodsReceipt(db, {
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
    } catch (err) {
      next(err);
    }
  });

  router.get('/inventory/goods-issues', requireAuth, requirePermission('inventory.read'), (_req, res) => {
    ok(res, invSvc.listGoodsIssues(db));
  });

  router.get('/inventory/transfers', requireAuth, requirePermission('inventory.read'), (_req, res) => {
    ok(res, invSvc.listTransfers(db));
  });

  router.post('/inventory/transfers', requireAuth, requirePermission('inventory.write'), (req: AuthedRequest, res, next) => {
    try {
      const { originWarehouseId, destinationWarehouseId, itemType, itemId, requestedQty, reason } = req.body ?? {};
      ok(
        res,
        invSvc.createStockTransfer(db, {
          originWarehouseId,
          destinationWarehouseId,
          itemType,
          itemId,
          requestedQty: Number(requestedQty),
          reason,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/inventory/transfers/:id/dispatch', requireAuth, requirePermission('inventory.write'), (req: AuthedRequest, res, next) => {
    try {
      ok(res, invSvc.dispatchStockTransfer(db, req.params.id, getActor(req), getReqId(req)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/inventory/transfers/:id/receive', requireAuth, requirePermission('inventory.write'), (req: AuthedRequest, res, next) => {
    try {
      const { receivedQty, discrepancyNote } = req.body ?? {};
      ok(
        res,
        invSvc.receiveStockTransfer(db, {
          transferId: req.params.id,
          receivedQty: receivedQty !== undefined ? Number(receivedQty) : undefined,
          discrepancyNote,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/inventory/policies-alerts', requireAuth, requirePermission('inventory.read'), (_req, res) => {
    ok(res, invSvc.listPoliciesAndAlerts(db));
  });

  router.post('/inventory/adjustments', requireAuth, requirePermission('inventory.write'), (req: AuthedRequest, res, next) => {
    try {
      const { warehouseId, itemType, itemId, qtyDelta, reason } = req.body ?? {};
      ok(
        res,
        invSvc.requestStockAdjustment(db, {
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
    } catch (err) {
      next(err);
    }
  });

  router.post('/inventory/alerts/:id/acknowledge', requireAuth, requirePermission('inventory.write'), (req: AuthedRequest, res, next) => {
    try {
      ok(res, invSvc.acknowledgeAlert(db, req.params.id, getActor(req), getReqId(req)));
    } catch (err) {
      next(err);
    }
  });

  // -------------------------------------------------------------------------
  // Module 5: Logistics & Fulfillment
  // -------------------------------------------------------------------------
  router.get('/logistics/route-scenarios', requireAuth, requirePermission('logistics.read'), (_req, res) => {
    ok(res, logSvc.listRouteScenarios(db));
  });

  router.get('/logistics/allocations', requireAuth, requirePermission('logistics.read'), (_req, res) => {
    ok(res, logSvc.listAllocations(db));
  });

  router.post('/logistics/allocations', requireAuth, requirePermission('logistics.write'), (req: AuthedRequest, res, next) => {
    try {
      const { dealerOrderId, warehouseId, modelId, allocatedQty } = req.body ?? {};
      ok(
        res,
        logSvc.createAllocation(db, {
          dealerOrderId,
          warehouseId,
          modelId,
          allocatedQty: Number(allocatedQty),
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/logistics/shipments', requireAuth, requirePermission('logistics.read'), (_req, res) => {
    ok(res, logSvc.listShipments(db));
  });

  router.get('/logistics/shipments/:id', requireAuth, requirePermission('logistics.read'), (req, res, next) => {
    try {
      ok(res, logSvc.getShipmentDetail(db, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/logistics/shipments', requireAuth, requirePermission('logistics.write'), (req: AuthedRequest, res, next) => {
    try {
      const { allocationId, carrierId, routeScenarioId, plannedDispatchAt, promisedDeliveryAt } = req.body ?? {};
      ok(
        res,
        logSvc.createShipment(db, {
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
    } catch (err) {
      next(err);
    }
  });

  router.post('/logistics/shipments/:id/dispatch', requireAuth, requirePermission('logistics.write'), (req: AuthedRequest, res, next) => {
    try {
      const idempotencyKey = (req.headers['idempotency-key'] as string | undefined) || req.body?.idempotencyKey;
      ok(res, logSvc.dispatchShipment(db, { shipmentId: req.params.id, idempotencyKey, actor: getActor(req), requestId: getReqId(req) }));
    } catch (err) {
      next(err);
    }
  });

  router.post('/logistics/shipments/:id/tracking', requireAuth, requirePermission('logistics.write'), (req: AuthedRequest, res, next) => {
    try {
      const { eventType, eventTimestamp, locationLabel, note } = req.body ?? {};
      ok(
        res,
        logSvc.addTrackingEvent(db, {
          shipmentId: req.params.id,
          eventType,
          eventTimestamp: eventTimestamp || nowIso(),
          locationLabel,
          note,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/logistics/shipments/:id/pod', requireAuth, requirePermission('logistics.write'), (req: AuthedRequest, res, next) => {
    try {
      const { receiverName, receiverRole, deliveredAt, acceptedQty, rejectedQty, discrepancyNote, postDealerReceipt } = req.body ?? {};
      const idempotencyKey = (req.headers['idempotency-key'] as string | undefined) || req.body?.idempotencyKey;
      ok(
        res,
        logSvc.recordProofOfDelivery(db, {
          shipmentId: req.params.id,
          receiverName,
          receiverRole,
          deliveredAt: deliveredAt || nowIso(),
          acceptedQty: Number(acceptedQty),
          rejectedQty: Number(rejectedQty || 0),
          discrepancyNote,
          postDealerReceipt,
          idempotencyKey,
          actor: getActor(req),
          requestId: getReqId(req),
        }),
        undefined,
        201
      );
    } catch (err) {
      next(err);
    }
  });

  // -------------------------------------------------------------------------
  // Approvals, Reports, Data Governance, and Admin
  // -------------------------------------------------------------------------
  router.get('/approvals', requireAuth, requirePermission('approvals.read'), (_req, res) => {
    const rows = db
      .prepare(
        `SELECT a.*, su.display_name as submitted_by_name, du.display_name as decided_by_name
         FROM approvals a
         LEFT JOIN users su ON su.user_id = a.submitted_by
         LEFT JOIN users du ON du.user_id = a.decided_by
         ORDER BY CASE a.status WHEN 'PENDING' THEN 0 ELSE 1 END, a.submitted_at DESC`
      )
      .all();
    ok(res, rows);
  });

  router.post('/approvals/:id/decide', requireAuth, requirePermission('approvals.decide', 'demand.approve', 'procurement.approve', 'production.approve', 'inventory.approve', 'logistics.approve'), (req: AuthedRequest, res, next) => {
    try {
      const { decision, comment } = req.body ?? {};
      ok(
        res,
        decideApproval(db, {
          approvalId: req.params.id,
          decision,
          comment,
          actor: getActor(req),
          requestId: getReqId(req),
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/reports/executive', requireAuth, requirePermission('reports.read'), (_req, res) => {
    ok(res, govSvc.getExecutiveReportData(db));
  });

  router.get('/reports/export', requireAuth, requirePermission('reports.export'), (req: AuthedRequest, res, next) => {
    try {
      const dataset = String(req.query.dataset || 'public_sales');
      const format = req.query.format === 'json' ? 'json' : 'csv';
      const file = govSvc.buildDatasetExport(db, { dataset, format, actor: getActor(req), requestId: getReqId(req) });
      res.setHeader('Content-Type', file.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
      res.send(file.body);
    } catch (err) {
      next(err);
    }
  });

  router.get('/data/governance', requireAuth, requirePermission('data.read'), (_req, res) => {
    ok(res, govSvc.listDataGovernance(db));
  });

  router.post('/data/imports', requireAuth, requirePermission('data.write'), upload.single('file'), (req: AuthedRequest, res, next) => {
    try {
      if (!req.file) throw new AppError(400, 'FILE_REQUIRED', 'Spreadsheet file (.xlsx, .xls, or .csv) is required.');
      const sourceType = (req.body?.sourceType || 'TOYOTA_MONTHLY_RESULTS') as
        | 'TOYOTA_MONTHLY_RESULTS'
        | 'OICA_BENCHMARK'
        | 'PARAMETER_UPDATE';
      const batch = govSvc.stageAndParseWorkbook(db, {
        fileName: req.file.originalname,
        fileBuffer: req.file.buffer,
        sourceType,
        sourceDocumentCode: req.body?.sourceDocumentCode,
        uploadDir,
        actor: getActor(req),
        requestId: getReqId(req),
      });
      ok(res, batch, undefined, 201);
    } catch (err) {
      next(err);
    }
  });

  router.get('/data/imports/:id', requireAuth, requirePermission('data.read'), (req, res, next) => {
    try {
      ok(res, govSvc.getImportBatchDetail(db, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/data/imports/:id/validate', requireAuth, requirePermission('data.write'), (req: AuthedRequest, res, next) => {
    try {
      ok(res, govSvc.validateImportBatch(db, req.params.id, getActor(req), getReqId(req)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/data/imports/:id/publish', requireAuth, requirePermission('data.write'), (req: AuthedRequest, res, next) => {
    try {
      ok(res, govSvc.publishImportBatch(db, req.params.id, getActor(req), getReqId(req)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/data/quality-issues/:id/resolve', requireAuth, requirePermission('data.write'), (req: AuthedRequest, res, next) => {
    try {
      const { status, note } = req.body ?? {};
      ok(res, govSvc.resolveQualityIssue(db, { issueId: req.params.id, status, note, actor: getActor(req), requestId: getReqId(req) }));
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/users', requireAuth, requirePermission('admin.users'), (_req, res) => {
    const users = db
      .prepare(
        `SELECT u.user_id, u.email, u.display_name, u.role_id, u.supplier_id, u.region_scope, u.status, u.created_at,
                r.role_code, r.role_name
         FROM users u
         JOIN roles r ON r.role_id = u.role_id
         ORDER BY u.created_at ASC`
      )
      .all();
    const roles = db.prepare('SELECT * FROM roles ORDER BY role_code ASC').all();
    ok(res, { users, roles });
  });

  router.post('/admin/users', requireAuth, requirePermission('admin.users'), (req: AuthedRequest, res, next) => {
    try {
      const { email, displayName, roleId, supplierId, password } = req.body ?? {};
      ok(
        res,
        govSvc.createUserAdmin(db, { email, displayName, roleId, supplierId, password, actor: getActor(req), requestId: getReqId(req) }),
        undefined,
        201
      );
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/users/:id', requireAuth, requirePermission('admin.users'), (req: AuthedRequest, res, next) => {
    try {
      const { status, roleId, supplierId } = req.body ?? {};
      ok(res, govSvc.updateUserAdmin(db, { userId: req.params.id, status, roleId, supplierId, actor: getActor(req), requestId: getReqId(req) }));
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/settings', requireAuth, requirePermission('admin.users'), (_req, res) => {
    const workflowSettings = db.prepare('SELECT * FROM workflow_settings ORDER BY entity_type ASC').all();
    const systemSettings = db.prepare('SELECT * FROM system_settings ORDER BY setting_key ASC').all();
    ok(res, { workflowSettings, systemSettings });
  });

  router.patch('/admin/workflow-settings/:id', requireAuth, requirePermission('admin.users'), (req: AuthedRequest, res, next) => {
    try {
      const actor = getActor(req);
      const { preventSelfApproval } = req.body ?? {};
      const val = preventSelfApproval ? 1 : 0;
      withTransaction(db, () => {
        const upd = db.prepare('UPDATE workflow_settings SET prevent_self_approval = ?, updated_by = ?, updated_at = ? WHERE setting_id = ?').run(
          val,
          actor.userId,
          nowIso(),
          req.params.id
        );
        if (upd.changes === 0) throw new AppError(404, 'NOT_FOUND', 'Workflow setting not found.');
        recordAuditLog(db, {
          actorId: actor.userId,
          actorEmail: actor.email,
          action: 'WORKFLOW_SETTING_UPDATED',
          entityType: 'WORKFLOW_SETTING',
          entityId: req.params.id,
          after: { preventSelfApproval: Boolean(val) },
          requestId: getReqId(req),
        });
      });
      ok(res, db.prepare('SELECT * FROM workflow_settings WHERE setting_id = ?').get(req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/audit-logs', requireAuth, requirePermission('audit.read', 'admin.users'), (_req, res) => {
    const logs = db.prepare('SELECT * FROM audit_logs ORDER BY occurred_at DESC LIMIT 200').all();
    const events = db.prepare('SELECT * FROM workflow_events ORDER BY occurred_at DESC LIMIT 200').all();
    ok(res, { auditLogs: logs, workflowEvents: events });
  });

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
