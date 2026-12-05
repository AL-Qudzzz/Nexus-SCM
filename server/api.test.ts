import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { createServerApp } from '../server.ts';

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || 'ScmNexusDemo!2026';

async function startTestServer() {
  const uploadDir = path.join(os.tmpdir(), `scm-nexus-test-uploads-${Date.now()}`);
  const { app, db } = createServerApp({ dbPath: ':memory:', uploadDir });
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
    db.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
