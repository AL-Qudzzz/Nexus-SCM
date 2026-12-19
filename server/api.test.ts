import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { createServerApp } from '../server.ts';
import { createPgDatabase } from './db/connection.ts';
import { hasPostgresConfigured } from './db/pgPool.ts';

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || 'ScmNexusDemo!2026';

async function startTestServer() {
  const uploadDir = path.join(os.tmpdir(), `scm-nexus-test-uploads-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  const { app, db } = await createServerApp({ useSqliteMemory: true, uploadDir });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;
  return { server, db, baseUrl };
}

async function api(baseUrl: string, pathname: string, opts?: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> }) {
  const headers: Record<string, string> = { ...(opts?.headers || {}) };
  if (opts?.token) headers['Authorization'] = `Bearer ${opts.token}`;
  let payload: BodyInit | undefined;
  if (opts?.body instanceof FormData) {
    payload = opts.body;
  } else if (opts?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(opts.body);
  }
  const res = await fetch(`${baseUrl}${pathname}`, {
    method: opts?.method || 'GET',
    headers,
    body: payload,
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, json, headers: res.headers };
}

async function loginAs(baseUrl: string, email: string, password = DEMO_PASSWORD): Promise<string> {
  const res = await api(baseUrl, '/auth/login', { method: 'POST', body: { email, password } });
  assert.equal(res.status, 200, `Expected login success for ${email}, got ${res.status}`);
  return res.json.data.token;
}

test('SCM Nexus Full-Stack API, Security/RBAC, End-to-End Flow, and Ledger Reconciliation', async () => {
  const { server, db, baseUrl } = await startTestServer();
  try {
    // 1. SEC: Public health & summary work, protected routes return 401, public registration is 403
    const pubHome = await api(baseUrl, '/public/home-summary');
    assert.equal(pubHome.status, 200);
    assert.ok(pubHome.json.data.latestGlobalSales.value > 0);

    const unauth = await api(baseUrl, '/overview');
    assert.equal(unauth.status, 401);

    const reg = await api(baseUrl, '/auth/register', { method: 'POST', body: { email: 'hacker@test.local', password: 'Password123!' } });
    assert.equal(reg.status, 403);

    const demoFillOk = await api(baseUrl, '/auth/demo-autofill', { method: 'POST', body: { email: 'admin@scmnexus.demo' } });
    assert.equal(demoFillOk.status, 200);
    assert.equal(demoFillOk.json.data.email, 'admin@scmnexus.demo');
    assert.equal(demoFillOk.json.data.password, DEMO_PASSWORD);

    const demoFillBadDomain = await api(baseUrl, '/auth/demo-autofill', { method: 'POST', body: { email: 'hacker@test.local' } });
    assert.equal(demoFillBadDomain.status, 400);

    const demoFillMissing = await api(baseUrl, '/auth/demo-autofill', { method: 'POST', body: { email: 'nobody@scmnexus.demo' } });
    assert.equal(demoFillMissing.status, 404);

    // 2. SEC: Login, logout revokes token, forgot/reset single-use token invalidates old sessions
    const adminToken = await loginAs(baseUrl, 'admin@scmnexus.demo');
    const salesToken = await loginAs(baseUrl, 'sales@scmnexus.demo');
    const procToken = await loginAs(baseUrl, 'procurement@scmnexus.demo');
    const prodToken = await loginAs(baseUrl, 'production@scmnexus.demo');
    const whToken = await loginAs(baseUrl, 'warehouse@scmnexus.demo');
    const logToken = await loginAs(baseUrl, 'logistics@scmnexus.demo');
    const supAToken = await loginAs(baseUrl, 'supplier.a@scmnexus.demo');
    const supBToken = await loginAs(baseUrl, 'supplier.b@scmnexus.demo');
    const audToken = await loginAs(baseUrl, 'auditor@scmnexus.demo');

    // Logout revocation test
    const tempToken = await loginAs(baseUrl, 'sales@scmnexus.demo');
    assert.equal((await api(baseUrl, '/auth/logout', { method: 'POST', token: tempToken })).status, 200);
    assert.equal((await api(baseUrl, '/auth/me', { token: tempToken })).status, 401);

    // Management Auditor is strictly read-only
    assert.equal((await api(baseUrl, '/reports/executive', { token: audToken })).status, 200);
    assert.equal(
      (await api(baseUrl, '/demand/plans', { method: 'POST', token: audToken, body: { planName: 'Blocked', periodCode: '2026-12', regionId: 'REG_JP', lines: [{ modelId: 'MOD-001', plannedQty: 5, forecastQty: 5, dealerOrderQty: 0 }] } })).status,
      403
    );

    // Cross-role RBAC: Sales Planner cannot post Warehouse GRN
    assert.equal(
      (await api(baseUrl, '/inventory/goods-receipts', { method: 'POST', token: salesToken, body: { sourceType: 'SUPPLIER_PO', sourceId: 'PO-001', receivedQty: 1 } })).status,
      403
    );

    // Supplier Portal strict record-level isolation (SUP-001 vs SUP-002)
    assert.equal((await api(baseUrl, '/overview', { token: supAToken })).status, 403);
    const supAPos = await api(baseUrl, '/supplier-portal/purchase-orders', { token: supAToken });
    assert.equal(supAPos.status, 200);
    assert.ok(supAPos.json.data.every((p: any) => p.supplier_id === 'SUP-001'));
    // Supplier A cannot view or confirm Supplier B's PO-002
    assert.equal((await api(baseUrl, '/supplier-portal/purchase-orders/PO-002', { token: supAToken })).status, 403);
    assert.equal((await api(baseUrl, '/supplier-portal/purchase-orders/PO-002', { token: supBToken })).status, 200);

    // 3. UAT-01..04: Forecast Worker + Demand Plan APPROVED != RELEASED_TO_PRODUCTION
    const fcRes = await api(baseUrl, '/demand/forecasts/run', {
      method: 'POST',
      token: salesToken,
      body: { metricGroup: 'SALES', regionCode: 'JAPAN', horizon: 3, method: 'SEASONAL_NAIVE' },
    });
    assert.equal(fcRes.status, 201);
    assert.equal(fcRes.json.data.result.values.length, 3);

    // Try creating Production Plan from DP-002 (which is APPROVED only, NOT released) -> 409
    const blockedProdPlan = await api(baseUrl, '/production/plans', {
      method: 'POST',
      token: prodToken,
      body: {
        demandPlanId: 'DP-002',
        factoryId: 'FAC-001',
        capacityScenarioId: 'CAP-002',
        periodCode: '2026-11',
        lines: [{ modelId: 'MOD-003', monthCode: '2026-11', plannedQty: 10 }],
      },
    });
    assert.equal(blockedProdPlan.status, 409);
    assert.equal(blockedProdPlan.json.error.code, 'DEMAND_PLAN_NOT_RELEASED');

    // Release DP-002 explicitly as Sales Planner -> now Production Plan succeeds!
    const releaseDp = await api(baseUrl, '/demand/plans/DP-002/transition', {
      method: 'POST',
      token: salesToken,
      body: { action: 'RELEASE_TO_PRODUCTION' },
    });
    assert.equal(releaseDp.status, 200);
    assert.equal(releaseDp.json.data.status, 'RELEASED_TO_PRODUCTION');

    const newProdPlan = await api(baseUrl, '/production/plans', {
      method: 'POST',
      token: prodToken,
      body: {
        demandPlanId: 'DP-002',
        factoryId: 'FAC-001',
        capacityScenarioId: 'CAP-002',
        periodCode: '2026-11',
        lines: [{ modelId: 'MOD-003', monthCode: '2026-11', plannedQty: 25 }],
      },
    });
    assert.equal(newProdPlan.status, 201);

    // 4. UAT-05..06: MRP Explosion detects SHORTAGE on PRT-006 (available 12, gross 25 + safety 20 -> net 33) -> create Shortage PR -> Approve PO
    const mrpRes = await api(baseUrl, '/production/mrp-runs', {
      method: 'POST',
      token: prodToken,
      body: { productionPlanId: newProdPlan.json.data.production_plan_id, warehouseId: 'WH-001' },
    });
    assert.equal(mrpRes.status, 201);
    const mrpRun = mrpRes.json.data.result;
    const bevPackReq = mrpRun.requirements.find((r: any) => r.part_id === 'PRT-006');
    assert.equal(bevPackReq.status, 'SHORTAGE');
    assert.ok(bevPackReq.net_requirement > 0);

    // Create Shortage PR & approve by Admin (prevent self approval)
    const prRes = await api(baseUrl, '/procurement/purchase-requests', {
      method: 'POST',
      token: procToken,
      body: {
        sourceType: 'MRP_SHORTAGE',
        sourceMrpRunId: mrpRun.mrp_run_id,
        submitImmediately: true,
        notes: 'Urgent BEV pack shortage coverage',
        lines: [{ partId: 'PRT-006', warehouseId: 'WH-001', materialRequirementId: bevPackReq.requirement_id, quantity: 40, needByDate: '2026-11-01' }],
      },
    });
    assert.equal(prRes.status, 201);
    // Self-approval blocked for Procurement Officer
    assert.equal(
      (await api(baseUrl, `/procurement/purchase-requests/${prRes.json.data.pr_id}/transition`, {
        method: 'POST',
        token: procToken,
        body: { status: 'APPROVED' },
      })).status,
      403
    );
    // Admin approves PR
    assert.equal(
      (await api(baseUrl, `/procurement/purchase-requests/${prRes.json.data.pr_id}/transition`, {
        method: 'POST',
        token: adminToken,
        body: { status: 'APPROVED' },
      })).status,
      200
    );

    // 5. UAT-07..10: Supplier A confirms PO-001 (projected inbound ONLY, stock unchanged) -> Warehouse posts GRN once (idempotent!)
    const balBeforeRes = await api(baseUrl, '/inventory/balances?warehouse_id=WH-001', { token: whToken });
    const transaxleBefore = balBeforeRes.json.data.find((b: any) => b.item_id === 'PRT-003').on_hand;

    const confRes = await api(baseUrl, '/supplier-portal/purchase-orders/PO-001/confirmations', {
      method: 'POST',
      token: supAToken,
      body: { poLineId: 'POLN-001', confirmationType: 'FULL', confirmedQty: 40, etaDate: '2026-10-16' },
    });
    assert.equal(confRes.status, 201);
    assert.equal(confRes.json.meta.stockPosted, false);

    // Verify stock did NOT change upon supplier confirmation
    const balAfterConf = await api(baseUrl, '/inventory/balances?warehouse_id=WH-001', { token: whToken });
    assert.equal(balAfterConf.json.data.find((b: any) => b.item_id === 'PRT-003').on_hand, transaxleBefore);

    // Warehouse posts physical GRN with Idempotency-Key and retries safely
    const idemGrn = `grn-test-${Date.now()}`;
    const grn1 = await api(baseUrl, '/inventory/goods-receipts', {
      method: 'POST',
      token: whToken,
      headers: { 'Idempotency-Key': idemGrn },
      body: { sourceType: 'SUPPLIER_PO', sourceId: 'PO-001', poLineId: 'POLN-001', receivedQty: 40, notes: 'Bay 3 dock receipt' },
    });
    assert.equal(grn1.status, 201);
    const grn2 = await api(baseUrl, '/inventory/goods-receipts', {
      method: 'POST',
      token: whToken,
      headers: { 'Idempotency-Key': idemGrn },
      body: { sourceType: 'SUPPLIER_PO', sourceId: 'PO-001', poLineId: 'POLN-001', receivedQty: 40, notes: 'Bay 3 dock receipt' },
    });
    assert.equal(grn2.json.data.grn_id, grn1.json.data.grn_id);

    const balAfterGrn = await api(baseUrl, '/inventory/balances?warehouse_id=WH-001', { token: whToken });
    assert.equal(balAfterGrn.json.data.find((b: any) => b.item_id === 'PRT-003').on_hand, transaxleBefore + 40);

    // 6. UAT-11..12: Production Order release requires shortage override -> issue GI -> complete creates FG Ref -> Warehouse posts FG GRN
    const blockedRelease = await api(baseUrl, '/production/orders/MFG-001/action', {
      method: 'POST',
      token: prodToken,
      body: { action: 'RELEASE' },
    });
    assert.equal(blockedRelease.status, 409);
    assert.equal(blockedRelease.json.error.code, 'MRP_SHORTAGE_OVERRIDE_REQUIRED');

    const okRelease = await api(baseUrl, '/production/orders/MFG-001/action', {
      method: 'POST',
      token: prodToken,
      body: { action: 'RELEASE', overrideReason: 'Expedited inverter air shipment arriving before chassis trim' },
    });
    assert.equal(okRelease.status, 200);
    assert.equal(okRelease.json.data.status, 'RELEASED');

    assert.equal(
      (await api(baseUrl, '/production/orders/MFG-001/action', { method: 'POST', token: prodToken, body: { action: 'ISSUE_MATERIALS', warehouseId: 'WH-001' } })).status,
      200
    );

    const fgBefore = (await api(baseUrl, '/inventory/balances?warehouse_id=WH-002', { token: whToken })).json.data.find(
      (b: any) => b.item_id === 'MOD-001'
    ).on_hand;

    const compRes = await api(baseUrl, '/production/orders/MFG-001/action', {
      method: 'POST',
      token: prodToken,
      body: { action: 'COMPLETE', producedQty: 20, targetFgWarehouseId: 'WH-002' },
    });
    assert.equal(compRes.status, 200);
    const fgRefId = compRes.json.data.fgReceiptReferences[0].fg_receipt_ref_id;

    // FG on_hand MUST NOT increase until Warehouse posts FG GRN
    const fgBeforeGrn = (await api(baseUrl, '/inventory/balances?warehouse_id=WH-002', { token: whToken })).json.data.find(
      (b: any) => b.item_id === 'MOD-001'
    ).on_hand;
    assert.equal(fgBeforeGrn, fgBefore);

    const fgGrn = await api(baseUrl, '/inventory/goods-receipts', {
      method: 'POST',
      token: whToken,
      body: { sourceType: 'PRODUCTION_COMPLETION', sourceId: fgRefId, receivedQty: 20, notes: 'Tahara yard FG check-in' },
    });
    assert.equal(fgGrn.status, 201);
    const fgAfterGrn = (await api(baseUrl, '/inventory/balances?warehouse_id=WH-002', { token: whToken })).json.data.find(
      (b: any) => b.item_id === 'MOD-001'
    ).on_hand;
    assert.equal(fgAfterGrn, fgBefore + 20);

    // 7. UAT-13..14: Logistics Dispatch -> Ordered Tracking -> POD Validation & Dealer Receipt
    const dispRes = await api(baseUrl, '/logistics/shipments/SHP-001/dispatch', {
      method: 'POST',
      token: logToken,
      headers: { 'Idempotency-Key': 'disp-shp-001' },
    });
    assert.equal(dispRes.status, 200);
    assert.equal(dispRes.json.data.status, 'DISPATCHED');

    // Out-of-order tracking jump (PICKED_UP -> DELIVERED directly) is rejected (409)
    const badTrack = await api(baseUrl, '/logistics/shipments/SHP-001/tracking', {
      method: 'POST',
      token: logToken,
      body: { eventType: 'DELIVERED', locationLabel: 'Tokyo' },
    });
    assert.equal(badTrack.status, 409);

    assert.equal(
      (await api(baseUrl, '/logistics/shipments/SHP-001/tracking', {
        method: 'POST',
        token: logToken,
        body: { eventType: 'IN_TRANSIT', locationLabel: 'Tomei Expressway' },
      })).status,
      200
    );

    // Over-POD (> dispatched 10) rejected (409)
    const badPod = await api(baseUrl, '/logistics/shipments/SHP-001/pod', {
      method: 'POST',
      token: logToken,
      body: { receiverName: 'Taro', receiverRole: 'Manager', acceptedQty: 12, rejectedQty: 0 },
    });
    assert.equal(badPod.status, 409);

    // Valid partial POD (7 accepted, 1 rejected -> PARTIALLY_DELIVERED) + final POD (2 accepted -> DELIVERED)
    const pod1 = await api(baseUrl, '/logistics/shipments/SHP-001/pod', {
      method: 'POST',
      token: logToken,
      body: { receiverName: 'Taro Yamada', receiverRole: 'Dealer Manager', acceptedQty: 7, rejectedQty: 1, discrepancyNote: '1 unit minor bumper scuff' },
    });
    assert.equal(pod1.status, 201);
    assert.equal(pod1.json.data.status, 'PARTIALLY_DELIVERED');

    const pod2 = await api(baseUrl, '/logistics/shipments/SHP-001/pod', {
      method: 'POST',
      token: logToken,
      body: { receiverName: 'Taro Yamada', receiverRole: 'Dealer Manager', acceptedQty: 2, rejectedQty: 0 },
    });
    assert.equal(pod2.status, 201);
    assert.equal(pod2.json.data.status, 'DELIVERED');

    // 8. Ledger Reconciliation check across ALL warehouses & items
    const ledger = await api(baseUrl, '/inventory/ledger', { token: whToken });
    assert.equal(ledger.status, 200);
    assert.equal(ledger.json.data.reconciliation.isReconciled, true);

    // 9. Data Governance XLSX Import -> Validate -> Publish + OICA Isolation + Export CSV
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet([
      { country_or_region: 'India', vehicle_category: 'All Vehicles', period_label: '2025 FY', ytd_value: 6012000, variation_pct: 4.5 },
      { country_or_region: '', vehicle_category: 'All Vehicles', period_label: '2025 FY', ytd_value: 100 },
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'OICA_TEST');
    const xlsxBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const form = new FormData();
    form.append('sourceType', 'OICA_BENCHMARK');
    form.append('file', new Blob([xlsxBuf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'oica_patch.xlsx');

    const stageRes = await api(baseUrl, '/data/imports', { method: 'POST', token: adminToken, body: form });
    assert.equal(stageRes.status, 201);
    const batchId = stageRes.json.data.batch_id;

    const valRes = await api(baseUrl, `/data/imports/${batchId}/validate`, { method: 'POST', token: adminToken });
    assert.equal(valRes.status, 200);
    assert.equal(valRes.json.data.result.accepted_count, 1);
    assert.equal(valRes.json.data.result.rejected_count, 1);

    const pubRes = await api(baseUrl, `/data/imports/${batchId}/publish`, { method: 'POST', token: adminToken });
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.json.data.status, 'PUBLISHED');

    // OICA benchmark must NOT leak into Toyota REAL_PUBLIC sales facts
    const salesCheck = await api(baseUrl, '/demand/sales', { token: salesToken });
    assert.ok(salesCheck.json.data.rows.every((r: any) => r.data_status === 'REAL_PUBLIC'));

    // Reset token single-use verification
    const forgot = await api(baseUrl, '/auth/forgot-password', { method: 'POST', body: { email: 'logistics@scmnexus.demo' } });
    const devResetToken = forgot.json.data.devResetToken;
    assert.ok(devResetToken);
    assert.equal(
      (await api(baseUrl, '/auth/reset-password', { method: 'POST', body: { token: devResetToken, newPassword: 'NewSecurePassword!2026' } })).status,
      200
    );
    // Old logistics session is invalidated
    assert.equal((await api(baseUrl, '/auth/me', { token: logToken })).status, 401);
    // Reusing same token fails
    assert.equal(
      (await api(baseUrl, '/auth/reset-password', { method: 'POST', body: { token: devResetToken, newPassword: 'AnotherPassword!2026' } })).status,
      400
    );
  } finally {
    await db.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('SCM Nexus P1 Workflows, Scoping, Version Cloning, Swaps, Attachments & Lineage', async () => {
  const { server, db, baseUrl } = await startTestServer();
  try {
    const adminToken = await loginAs(baseUrl, 'admin@scmnexus.demo');
    const salesToken = await loginAs(baseUrl, 'sales@scmnexus.demo');
    const procToken = await loginAs(baseUrl, 'procurement@scmnexus.demo');
    const prodToken = await loginAs(baseUrl, 'production@scmnexus.demo');
    const whToken = await loginAs(baseUrl, 'warehouse@scmnexus.demo'); // JAPAN scope
    const logToken = await loginAs(baseUrl, 'logistics@scmnexus.demo');
    const supAToken = await loginAs(baseUrl, 'supplier.a@scmnexus.demo');
    const supBToken = await loginAs(baseUrl, 'supplier.b@scmnexus.demo');

    // 1. Health & Auth Sessions + Change Password
    const health = await api(baseUrl, '/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.data.status, 'healthy');

    const sessList = await api(baseUrl, '/auth/sessions', { token: salesToken });
    assert.equal(sessList.status, 200);
    assert.ok(sessList.json.data.length >= 1);

    const tempSales = await loginAs(baseUrl, 'sales@scmnexus.demo');
    const tempSess = (await api(baseUrl, '/auth/sessions', { token: tempSales })).json.data.find((s: any) => s.is_current);
    assert.ok(tempSess);
    assert.equal((await api(baseUrl, `/auth/sessions/${tempSess.session_id}`, { method: 'DELETE', token: tempSales })).status, 200);
    assert.equal((await api(baseUrl, '/auth/me', { token: tempSales })).status, 401);

    // 2. Demand Plan REVISE creates non-destructive cloned version & FR-DMD-08 TOSS recommendations
    const recRes = await api(baseUrl, '/demand/dealer-orders/recommendations', { token: salesToken });
    assert.equal(recRes.status, 200);
    assert.equal(recRes.json.data.advisoryOnly, true);
    assert.ok(Array.isArray(recRes.json.data.recommendations));

    const draftDp = await api(baseUrl, '/demand/plans', {
      method: 'POST',
      token: salesToken,
      body: {
        planName: 'Revise Test Plan',
        periodCode: '2026-12',
        regionId: 'REG_JP',
        lines: [{ modelId: 'MOD-001', forecastQty: 15, dealerOrderQty: 5, plannedQty: 20 }],
      },
    });
    assert.equal(draftDp.status, 201);
    const origDpId = draftDp.json.data.demand_plan_id;

    // Submit DP for review -> REVISE -> produces v2 DRAFT with parent_plan_id = origDpId
    assert.equal(
      (await api(baseUrl, `/demand/plans/${origDpId}/transition`, { method: 'POST', token: salesToken, body: { action: 'SUBMIT' } })).status,
      200
    );
    const revRes = await api(baseUrl, `/demand/plans/${origDpId}/transition`, {
      method: 'POST',
      token: salesToken,
      body: { action: 'REVISE', comment: 'Adjusting Q4 mix' },
    });
    assert.equal(revRes.status, 200);
    assert.equal(revRes.json.data.status, 'REVISED');
    assert.equal(revRes.json.data.nextDraftPlan.parent_plan_id, origDpId);
    assert.equal(revRes.json.data.nextDraftPlan.version, 2);
    assert.equal(revRes.json.data.nextDraftPlan.status, 'DRAFT');

    // Cancel v2 draft
    const cancelDp = await api(baseUrl, `/demand/plans/${revRes.json.data.nextDraftPlanId}/transition`, {
      method: 'POST',
      token: salesToken,
      body: { action: 'CANCEL' },
    });
    assert.equal(cancelDp.status, 200);
    assert.equal(cancelDp.json.data.status, 'CANCELLED');

    // 3. Procurement FR-SUP-09 KPIs & Ineligible Supplier-Part 409 guard
    const procKpis = await api(baseUrl, '/procurement/kpis', { token: procToken });
    assert.equal(procKpis.status, 200);
    assert.ok(procKpis.json.data.summary.activeSuppliers >= 3);

    const badPo = await api(baseUrl, '/procurement/purchase-orders', {
      method: 'POST',
      token: procToken,
      body: {
        supplierId: 'SUP-001', // SUP-001 does NOT supply PRT-002
        warehouseId: 'WH-001',
        expectedDeliveryDate: '2026-11-15',
        lines: [{ partId: 'PRT-002', orderedQty: 10 }],
      },
    });
    assert.equal(badPo.status, 409);
    assert.equal(badPo.json.error.code, 'INELIGIBLE_SUPPLIER_PART');

    // 4. Production FR-PRD-10 Attainment & Duplicate Material Issue 409 Guard
    const attainment = await api(baseUrl, '/production/attainment', { token: prodToken });
    assert.equal(attainment.status, 200);
    assert.ok(Array.isArray(attainment.json.data.syntheticSummary.breakdown));

    assert.equal(
      (await api(baseUrl, '/production/orders/MFG-001/action', {
        method: 'POST',
        token: prodToken,
        body: { action: 'RELEASE', overrideReason: 'Test duplicate GI guard' },
      })).status,
      200
    );
    assert.equal(
      (await api(baseUrl, '/production/orders/MFG-001/action', {
        method: 'POST',
        token: prodToken,
        body: { action: 'ISSUE_MATERIALS', warehouseId: 'WH-001' },
      })).status,
      200
    );
    const dupGi = await api(baseUrl, '/production/orders/MFG-001/action', {
      method: 'POST',
      token: prodToken,
      body: { action: 'ISSUE_MATERIALS', warehouseId: 'WH-001' },
    });
    assert.equal(dupGi.status, 409);
    assert.equal(dupGi.json.error.code, 'MATERIALS_ALREADY_ISSUED');

    // 5. Inventory Regional Scope, Unapproved Transfer Dispatch Block, Policy ROP, Movement Reversal, & FR-INV-09 Swaps
    // whToken is JAPAN-scoped -> accessing WH-003 (NA) transfer fails with 403
    const crossRegionTrf = await api(baseUrl, '/inventory/transfers', {
      method: 'POST',
      token: whToken,
      body: {
        originWarehouseId: 'WH-003',
        destinationWarehouseId: 'WH-001',
        itemType: 'PART',
        itemId: 'PRT-001',
        requestedQty: 5,
        reason: 'Cross-region unauthorized check',
      },
    });
    assert.equal(crossRegionTrf.status, 403);

    // Create transfer in REQUESTED state -> immediate dispatch MUST fail with 409 TRANSFER_NOT_APPROVED
    const trfRes = await api(baseUrl, '/inventory/transfers', {
      method: 'POST',
      token: whToken,
      body: {
        originWarehouseId: 'WH-002',
        destinationWarehouseId: 'WH-004',
        itemType: 'FINISHED_GOOD',
        itemId: 'MOD-001',
        requestedQty: 2,
        reason: 'Tokyo flagship stock balancing',
        submitImmediately: true,
      },
    });
    assert.equal(trfRes.status, 201);
    const trfId = trfRes.json.data.transfer_id;

    const blockedDisp = await api(baseUrl, `/inventory/transfers/${trfId}/dispatch`, { method: 'POST', token: whToken });
    assert.equal(blockedDisp.status, 409);
    assert.equal(blockedDisp.json.error.code, 'TRANSFER_NOT_APPROVED');

    // Admin approves transfer -> whToken dispatches -> whToken receives
    assert.equal(
      (await api(baseUrl, `/inventory/transfers/${trfId}/transition`, { method: 'POST', token: adminToken, body: { action: 'APPROVE' } })).status,
      200
    );
    assert.equal((await api(baseUrl, `/inventory/transfers/${trfId}/dispatch`, { method: 'POST', token: whToken })).status, 200);
    const recvTrf = await api(baseUrl, `/inventory/transfers/${trfId}/receive`, {
      method: 'POST',
      token: whToken,
      body: { receivedQty: 2 },
    });
    assert.equal(recvTrf.status, 200);
    assert.equal(recvTrf.json.data.status, 'RECEIVED');

    // Upsert stock policy -> ROP calculated dynamically
    const polRes = await api(baseUrl, '/inventory/policies', {
      method: 'POST',
      token: whToken,
      body: { warehouseId: 'WH-001', itemType: 'PART', itemId: 'PRT-001', safetyStock: 50, leadTimeDays: 10, avgDailyDemand: 5 },
    });
    assert.equal(polRes.status, 201);
    assert.equal(polRes.json.data.reorder_point, 100); // 5 * 10 + 50

    // Standalone goods issue + movement reversal keeps ledger reconciled
    const giRes = await api(baseUrl, '/inventory/goods-issues', {
      method: 'POST',
      token: whToken,
      body: { purpose: 'PRODUCTION_CONSUMPTION', sourceId: 'TEST-MANUAL-GI', warehouseId: 'WH-001', itemType: 'PART', itemId: 'PRT-001', issuedQty: 5, notes: 'Line trial issue' },
    });
    assert.equal(giRes.status, 201);
    const revMov = await api(baseUrl, `/inventory/movements/${giRes.json.data.movement_id}/reverse`, {
      method: 'POST',
      token: whToken,
      body: { reason: 'Line trial cancelled' },
    });
    assert.equal(revMov.status, 201);
    assert.equal(revMov.json.data.qty_delta, 5);

    // FR-INV-09: Dealer Stock Swap recommendations + creation & execution
    const swapRecs = await api(baseUrl, '/inventory/dealer-swaps/recommendations', { token: logToken });
    assert.equal(swapRecs.status, 200);
    assert.ok(swapRecs.json.data.length >= 1);

    const newWh = await api(baseUrl, '/admin/master-data/WAREHOUSE', {
      method: 'POST',
      token: adminToken,
      body: { warehouseCode: 'WH-DLR-03', warehouseName: 'Osaka Dealer Compound', warehouseType: 'DEALER', regionId: 'REG_JP', locationLabel: 'Osaka' },
    });
    assert.equal(newWh.status, 201);
    const osakaDlr = await api(baseUrl, '/admin/master-data/DEALER', {
      method: 'POST',
      token: adminToken,
      body: { dealerCode: 'DLR-OSA-01', dealerName: 'Osaka Mobility (Demo)', regionId: 'REG_JP', warehouseId: newWh.json.data.id, locationLabel: 'Osaka' },
    });
    assert.equal(osakaDlr.status, 201);

    const swapCreate = await api(baseUrl, '/inventory/dealer-swaps', {
      method: 'POST',
      token: logToken,
      body: { sourceDealerId: 'DLR-004', targetDealerId: 'DLR-001', modelId: 'MOD-002', requestedQty: 3, reason: 'Tokyo Camry deficit rebalance', submitImmediately: true },
    });
    assert.equal(swapCreate.status, 201);
    const swapId = swapCreate.json.data.swap_id;
    assert.equal((await api(baseUrl, `/inventory/dealer-swaps/${swapId}/transition`, { method: 'POST', token: adminToken, body: { action: 'APPROVE' } })).status, 200);
    assert.equal((await api(baseUrl, `/inventory/dealer-swaps/${swapId}/transition`, { method: 'POST', token: adminToken, body: { action: 'DISPATCH' } })).status, 200);
    const swapDone = await api(baseUrl, `/inventory/dealer-swaps/${swapId}/transition`, { method: 'POST', token: adminToken, body: { action: 'COMPLETE' } });
    assert.equal(swapDone.status, 200);
    assert.equal(swapDone.json.data.status, 'COMPLETED');

    // Ledger remains 100% reconciled after transfers, reversals, and dealer swaps
    const ledgerEnd = await api(baseUrl, '/inventory/ledger', { token: adminToken });
    assert.equal(ledgerEnd.json.data.reconciliation.isReconciled, true);

    // 6. Logistics route scenario + approval-gated allocation + cancel
    const rteRes = await api(baseUrl, '/logistics/route-scenarios', {
      method: 'POST',
      token: logToken,
      body: { scenarioCode: 'RTE-TAHARA-OSA', originWarehouseId: 'WH-002', destinationLabel: 'Osaka Port Hub', transportMode: 'ROAD', distanceKm: 190, estimatedHours: 3.5, emissionFactorKgPerTkm: 0.06 },
    });
    assert.equal(rteRes.status, 201);

    const allocReq = await api(baseUrl, '/logistics/allocations', {
      method: 'POST',
      token: logToken,
      body: { dealerOrderId: 'DO-001', warehouseId: 'WH-002', modelId: 'MOD-001', allocatedQty: 2, submitImmediately: true, requireApproval: true },
    });
    assert.equal(allocReq.status, 201);
    assert.equal(allocReq.json.data.status, 'PENDING_APPROVAL');
    const allocCancel = await api(baseUrl, `/logistics/allocations/${allocReq.json.data.allocation_id}/transition`, {
      method: 'POST',
      token: logToken,
      body: { action: 'CANCEL', comment: 'Reassigned via dealer swap' },
    });
    assert.equal(allocCancel.status, 200);
    assert.equal(allocCancel.json.data.status, 'CANCELLED');

    // 7. Attachments Upload, Listing, Magic-Byte Validation & Supplier RBAC Isolation
    const spoofForm = new FormData();
    spoofForm.append('entityType', 'CORRECTIVE_ACTION');
    spoofForm.append('entityId', 'CAR-001');
    spoofForm.append('file', new Blob(['not really a pdf'], { type: 'application/pdf' }), 'spoof.pdf');
    assert.equal((await api(baseUrl, '/attachments', { method: 'POST', token: supAToken, body: spoofForm })).status, 400);

    const attForm = new FormData();
    attForm.append('entityType', 'PURCHASE_ORDER');
    attForm.append('entityId', 'PO-001');
    attForm.append('file', new Blob(['%PDF-1.4\n%Packing list PDF bytes'], { type: 'application/pdf' }), 'packing_list.pdf');
    const attUp = await api(baseUrl, '/attachments', { method: 'POST', token: supAToken, body: attForm });
    assert.equal(attUp.status, 201);
    const attId = attUp.json.data.attachment_id;
    // Supplier B cannot download Supplier A's attachment (403)
    assert.equal((await api(baseUrl, `/attachments/${attId}/download`, { token: supBToken })).status, 403);
    assert.equal((await api(baseUrl, `/attachments/${attId}/download`, { token: procToken })).status, 200);

    // 8. Data Lineage (FR-DATA-08) & Snapshot Reconciliation (FR-DATA-09)
    const lineageRes = await api(baseUrl, '/data/lineage', { token: adminToken });
    assert.equal(lineageRes.status, 200);
    assert.ok(Array.isArray(lineageRes.json.data.records));

    // Upload overlapping Toyota monthly period (2026-09) to trigger snapshot_reconciliations
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet([
      { period_code: '2026-09', measure_group: 'SALES', region_code: 'GLOBAL', period_grain: 'MONTHLY', value: 895000, yoy_rate: 3.1 },
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'GLOBAL');
    const xlsxBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const form = new FormData();
    form.append('sourceType', 'TOYOTA_MONTHLY_RESULTS');
    form.append('sourceDocumentCode', 'TS202609');
    form.append('file', new Blob([xlsxBuf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'toyota_overlap.xlsx');

    const stRes = await api(baseUrl, '/data/imports', { method: 'POST', token: adminToken, body: form });
    assert.equal(stRes.status, 201);
    const valRes = await api(baseUrl, `/data/imports/${stRes.json.data.batch_id}/validate`, { method: 'POST', token: adminToken });
    assert.equal(valRes.status, 200);

    const govRes = await api(baseUrl, '/data/governance', { token: adminToken });
    const pendingRec = govRes.json.data.reconciliations.find((r: any) => r.batch_id === stRes.json.data.batch_id);
    assert.ok(pendingRec, 'Expected snapshot reconciliation row for overlapping 2026-09 period');
    const decRec = await api(baseUrl, `/data/reconciliations/${pendingRec.reconciliation_id}/decide`, {
      method: 'POST',
      token: adminToken,
      body: { selectedSnapshot: 'PRIMARY', decisionNote: 'Keep primary TS202609 certified figure' },
    });
    assert.equal(decRec.status, 200);
    assert.equal(decRec.json.data.selected_snapshot, 'PRIMARY');
  } finally {
    await db.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('SCM Nexus Multi-line Draft CRUD, Profile/Notifications, Production Progress, Idempotency Conflict, and Traceability', async () => {
  const { server, db, baseUrl } = await startTestServer();
  try {
    const adminToken = await loginAs(baseUrl, 'admin@scmnexus.demo');
    const salesToken = await loginAs(baseUrl, 'sales@scmnexus.demo');
    const procToken = await loginAs(baseUrl, 'procurement@scmnexus.demo');
    const prodToken = await loginAs(baseUrl, 'production@scmnexus.demo');
    const whToken = await loginAs(baseUrl, 'warehouse@scmnexus.demo');
    const logToken = await loginAs(baseUrl, 'logistics@scmnexus.demo');
    const supBToken = await loginAs(baseUrl, 'supplier.b@scmnexus.demo');

    // 1. Profile display name update & notifications mark-all-read
    const patchMe = await api(baseUrl, '/auth/me', {
      method: 'PATCH',
      token: salesToken,
      body: { displayName: 'Kenji Sato (Regional Lead)' },
    });
    assert.equal(patchMe.status, 200);
    const meAfter = await api(baseUrl, '/auth/me', { token: salesToken });
    assert.equal(meAfter.json.data.user.displayName, 'Kenji Sato (Regional Lead)');

    const markAll = await api(baseUrl, '/notifications/read-all', { method: 'POST', token: adminToken });
    assert.equal(markAll.status, 200);

    // 2. Multi-line Draft Dealer Order PATCH + Demand Plan PATCH
    const doCreate = await api(baseUrl, '/demand/dealer-orders', {
      method: 'POST',
      token: salesToken,
      body: {
        dealerId: 'DLR-001',
        regionId: 'REG_JP',
        requestedPeriod: '2026-12',
        requestedDate: '2026-12-20',
        notes: 'Initial draft order',
        lines: [{ modelId: 'MOD-001', quantity: 3 }],
      },
    });
    assert.equal(doCreate.status, 201);
    const doId = doCreate.json.data.dealer_order_id;
    const doPatch = await api(baseUrl, `/demand/dealer-orders/${doId}`, {
      method: 'PATCH',
      token: salesToken,
      body: {
        notes: 'Updated multi-line dealer order',
        lines: [
          { modelId: 'MOD-001', quantity: 4 },
          { modelId: 'MOD-002', quantity: 2 },
        ],
      },
    });
    assert.equal(doPatch.status, 200);
    assert.equal(doPatch.json.data.lines.length, 2);

    const dpCreate = await api(baseUrl, '/demand/plans', {
      method: 'POST',
      token: salesToken,
      body: {
        planName: 'Multi-line Plan',
        periodCode: '2026-12',
        regionId: 'REG_JP',
        lines: [{ modelId: 'MOD-001', forecastQty: 10, dealerOrderQty: 2, plannedQty: 12 }],
      },
    });
    assert.equal(dpCreate.status, 201);
    const dpPatch = await api(baseUrl, `/demand/plans/${dpCreate.json.data.demand_plan_id}`, {
      method: 'PATCH',
      token: salesToken,
      body: {
        planName: 'Multi-line Plan v1 Revised',
        lines: [
          { modelId: 'MOD-001', forecastQty: 12, dealerOrderQty: 4, plannedQty: 16 },
          { modelId: 'MOD-002', forecastQty: 8, dealerOrderQty: 2, plannedQty: 10 },
        ],
      },
    });
    assert.equal(dpPatch.status, 200);
    assert.equal(dpPatch.json.data.lines.length, 2);

    // 3. Supplier, Draft Assessment, Draft PR & Draft PO PATCH + Multi-line PO Confirmation
    const supPatch = await api(baseUrl, '/procurement/suppliers/SUP-001', {
      method: 'PATCH',
      token: procToken,
      body: { contactName: 'Haruka Takahashi', status: 'ACTIVE' },
    });
    assert.equal(supPatch.status, 200);

    const assessDraft = await api(baseUrl, '/procurement/assessments', {
      method: 'POST',
      token: procToken,
      body: {
        supplierId: 'SUP-001',
        assessmentPeriod: '2026-Q4',
        notes: 'Initial draft assessment',
        submitImmediately: false,
        items: [
          { rubricCategory: 'QUALITY', score: 85 },
          { rubricCategory: 'DELIVERY', score: 85 },
          { rubricCategory: 'SUSTAINABILITY', score: 80 },
        ],
      },
    });
    assert.equal(assessDraft.status, 201);
    const assessPatch = await api(baseUrl, `/procurement/assessments/${assessDraft.json.data.assessment_id}`, {
      method: 'PATCH',
      token: procToken,
      body: {
        notes: 'Finalized draft metrics',
        items: [
          { rubricCategory: 'QUALITY', score: 92 },
          { rubricCategory: 'DELIVERY', score: 90 },
          { rubricCategory: 'SUSTAINABILITY', score: 88 },
        ],
        submitNow: true,
      },
    });
    assert.equal(assessPatch.status, 200);
    assert.equal(assessPatch.json.data.status, 'SUBMITTED');

    const prDraft = await api(baseUrl, '/procurement/purchase-requests', {
      method: 'POST',
      token: procToken,
      body: {
        notes: 'Draft PR',
        submitImmediately: false,
        lines: [{ partId: 'PRT-002', warehouseId: 'WH-001', quantity: 10, needByDate: '2026-12-01' }],
      },
    });
    assert.equal(prDraft.status, 201);
    const prPatch = await api(baseUrl, `/procurement/purchase-requests/${prDraft.json.data.pr_id}`, {
      method: 'PATCH',
      token: procToken,
      body: {
        notes: 'Updated 2-line PR',
        lines: [
          { partId: 'PRT-002', warehouseId: 'WH-001', quantity: 15, needByDate: '2026-12-01' },
          { partId: 'PRT-005', warehouseId: 'WH-001', quantity: 20, needByDate: '2026-12-02' },
        ],
      },
    });
    assert.equal(prPatch.status, 200);
    assert.equal(prPatch.json.data.lines.length, 2);

    // Create multi-line PO for SUP-002 (PRT-002 & PRT-005), edit draft, approve & send, then Supplier B confirms line 2
    const poMulti = await api(baseUrl, '/procurement/purchase-orders', {
      method: 'POST',
      token: procToken,
      body: {
        supplierId: 'SUP-002',
        warehouseId: 'WH-001',
        expectedDeliveryDate: '2026-12-05',
        lines: [
          { partId: 'PRT-002', orderedQty: 10 },
          { partId: 'PRT-005', orderedQty: 12 },
        ],
      },
    });
    assert.equal(poMulti.status, 201);
    const poMultiId = poMulti.json.data.po_id;
    const poMultiPatch = await api(baseUrl, `/procurement/purchase-orders/${poMultiId}`, {
      method: 'PATCH',
      token: procToken,
      body: {
        expectedDeliveryDate: '2026-12-06',
        lines: [
          { partId: 'PRT-002', orderedQty: 12 },
          { partId: 'PRT-005', orderedQty: 15 },
        ],
      },
    });
    assert.equal(poMultiPatch.status, 200);
    assert.equal((await api(baseUrl, `/procurement/purchase-orders/${poMultiId}/transition`, { method: 'POST', token: procToken, body: { action: 'SUBMIT' } })).status, 200);
    assert.equal((await api(baseUrl, `/procurement/purchase-orders/${poMultiId}/transition`, { method: 'POST', token: adminToken, body: { action: 'APPROVE' } })).status, 200);
    assert.equal((await api(baseUrl, `/procurement/purchase-orders/${poMultiId}/transition`, { method: 'POST', token: procToken, body: { action: 'SEND' } })).status, 200);

    const poDetailSupB = await api(baseUrl, `/supplier-portal/purchase-orders/${poMultiId}`, { token: supBToken });
    assert.equal(poDetailSupB.status, 200);
    assert.equal(poDetailSupB.json.data.lines.length, 2);
    const secondLine = poDetailSupB.json.data.lines[1];
    const confLine2 = await api(baseUrl, `/supplier-portal/purchase-orders/${poMultiId}/confirmations`, {
      method: 'POST',
      token: supBToken,
      body: { poLineId: secondLine.po_line_id, confirmationType: 'FULL', confirmedQty: 15, etaDate: '2026-12-06' },
    });
    assert.equal(confLine2.status, 201);

    // 4. Production Factory, Capacity Scenario, BOM revision items & Production Plan PATCH + Order START/PROGRESS/HOLD/RESUME
    assert.equal(
      (await api(baseUrl, '/production/factories/FAC-001', { method: 'PATCH', token: prodToken, body: { processScope: 'TNGA-K & Hybrid Assembly' } })).status,
      200
    );
    assert.equal(
      (await api(baseUrl, '/production/capacity-scenarios/CAP-001', { method: 'PATCH', token: prodToken, body: { capacityUnits: 520, shiftsPerDay: 2 } })).status,
      200
    );
    assert.equal(
      (await api(baseUrl, '/production/boms/BOM-001/items', {
        method: 'PUT',
        token: prodToken,
        body: { items: [{ partId: 'PRT-001', qtyPerUnit: 1 }] },
      })).status,
      409
    );
    const bomDraft = await api(baseUrl, '/production/boms', {
      method: 'POST',
      token: prodToken,
      body: {
        modelId: 'MOD-001',
        revision: 'REV-TEST-D',
        effectiveFrom: '2026-12-01',
        activateImmediately: false,
        items: [{ partId: 'PRT-001', qtyPerUnit: 1 }],
      },
    });
    assert.equal(bomDraft.status, 201);
    const draftBomId = bomDraft.json.data.bom_id;
    assert.equal(
      (await api(baseUrl, `/production/boms/${draftBomId}/items`, {
        method: 'PUT',
        token: prodToken,
        body: {
          items: [
            { partId: 'PRT-001', qtyPerUnit: 1 },
            { partId: 'PRT-003', qtyPerUnit: 1 },
          ],
        },
      })).status,
      200
    );
    assert.equal(
      (await api(baseUrl, `/production/boms/${draftBomId}/activate`, {
        method: 'POST',
        token: prodToken,
      })).status,
      200
    );

    const prodPlanDraft = await api(baseUrl, '/production/plans', {
      method: 'POST',
      token: prodToken,
      body: {
        demandPlanId: 'DP-001',
        factoryId: 'FAC-001',
        capacityScenarioId: 'CAP-001',
        periodCode: '2026-10',
        lines: [{ modelId: 'MOD-001', monthCode: '2026-10', plannedQty: 10 }],
      },
    });
    assert.equal(prodPlanDraft.status, 201);
    const prodPlanPatch = await api(baseUrl, `/production/plans/${prodPlanDraft.json.data.production_plan_id}`, {
      method: 'PATCH',
      token: prodToken,
      body: { lines: [{ modelId: 'MOD-001', monthCode: '2026-10', plannedQty: 12 }] },
    });
    assert.equal(prodPlanPatch.status, 200);

    // Full Mfg Order state machine: RELEASE -> START -> PROGRESS -> HOLD -> RESUME -> ISSUE_MATERIALS -> COMPLETE
    assert.equal(
      (await api(baseUrl, '/production/orders/MFG-001/action', {
        method: 'POST',
        token: prodToken,
        body: { action: 'RELEASE', overrideReason: 'Verified BOM & shift capacity' },
      })).status,
      200
    );
    assert.equal((await api(baseUrl, '/production/orders/MFG-001/action', { method: 'POST', token: prodToken, body: { action: 'START' } })).status, 200);
    assert.equal(
      (await api(baseUrl, '/production/orders/MFG-001/action', {
        method: 'POST',
        token: prodToken,
        body: { action: 'PROGRESS', stageLabel: 'Body Weld', note: 'Batch 1 weld complete', progressPct: 45 },
      })).status,
      200
    );
    const holdRes = await api(baseUrl, '/production/orders/MFG-001/action', { method: 'POST', token: prodToken, body: { action: 'HOLD', reason: 'Torque tool calibration' } });
    assert.equal(holdRes.status, 200);
    assert.equal(holdRes.json.data.status, 'ON_HOLD');
    const resumeRes = await api(baseUrl, '/production/orders/MFG-001/action', { method: 'POST', token: prodToken, body: { action: 'RESUME' } });
    assert.equal(resumeRes.status, 200);
    assert.equal(resumeRes.json.data.status, 'IN_PROGRESS');
    assert.equal(
      (await api(baseUrl, '/production/orders/MFG-001/action', { method: 'POST', token: prodToken, body: { action: 'ISSUE_MATERIALS', warehouseId: 'WH-001' } })).status,
      200
    );
    const partialComplete = await api(baseUrl, '/production/orders/MFG-001/action', {
      method: 'POST',
      token: prodToken,
      body: { action: 'COMPLETE', producedQty: 12, targetFgWarehouseId: 'WH-002' },
    });
    assert.equal(partialComplete.status, 200);
    assert.equal(partialComplete.json.data.status, 'IN_PROGRESS');

    const completeRes = await api(baseUrl, '/production/orders/MFG-001/action', {
      method: 'POST',
      token: prodToken,
      body: { action: 'COMPLETE', producedQty: 8, targetFgWarehouseId: 'WH-002' },
    });
    assert.equal(completeRes.status, 200);
    assert.equal(completeRes.json.data.status, 'COMPLETED');

    // 5. Idempotency Conflict (same key, different payload -> 409) & Over-allocation guard (409)
    const idemKey = `conflict-key-${Date.now()}`;
    const gi1 = await api(baseUrl, '/inventory/goods-issues', {
      method: 'POST',
      token: whToken,
      headers: { 'Idempotency-Key': idemKey },
      body: { purpose: 'SCRAP', warehouseId: 'WH-001', itemType: 'PART', itemId: 'PRT-001', issuedQty: 1, notes: 'First' },
    });
    assert.equal(gi1.status, 201);
    const giConflict = await api(baseUrl, '/inventory/goods-issues', {
      method: 'POST',
      token: whToken,
      headers: { 'Idempotency-Key': idemKey },
      body: { purpose: 'SCRAP', warehouseId: 'WH-001', itemType: 'PART', itemId: 'PRT-001', issuedQty: 9, notes: 'Tampered' },
    });
    assert.equal(giConflict.status, 409);

    const overAlloc = await api(baseUrl, '/logistics/allocations', {
      method: 'POST',
      token: logToken,
      body: { dealerOrderId: 'DO-001', warehouseId: 'WH-002', modelId: 'MOD-001', allocatedQty: 99999 },
    });
    assert.equal(overAlloc.status, 409);

    // 6. Cross-module traceability API
    const traceRes = await api(baseUrl, '/workflow/traceability?entityType=SHIPMENT&entityId=SHP-001', { token: logToken });
    assert.equal(traceRes.status, 200);
    assert.ok(Array.isArray(traceRes.json.data.relatedLinks));
    assert.ok(Array.isArray(traceRes.json.data.events));
  } finally {
    await db.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Live Supabase PostgreSQL Non-Destructive Connectivity & Seed Integrity Check', async (t) => {
  if (!hasPostgresConfigured()) {
    t.skip('DATABASE_URL not configured in environment');
    return;
  }
  const pgDb = createPgDatabase();
  try {
    assert.equal(pgDb.engine, 'postgresql');
    const userCount = await pgDb.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM users');
    const factCount = await pgDb.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM public_supply_facts');
    const whCount = await pgDb.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM warehouses_demo');
    assert.ok((userCount?.cnt || 0) >= 9, 'Expected seeded demo users in live Supabase PostgreSQL');
    assert.ok((factCount?.cnt || 0) > 100, 'Expected Toyota public disclosure rows in live Supabase PostgreSQL');
    assert.ok((whCount?.cnt || 0) >= 4, 'Expected seeded warehouses in live Supabase PostgreSQL');
  } finally {
    await pgDb.close();
  }
});

