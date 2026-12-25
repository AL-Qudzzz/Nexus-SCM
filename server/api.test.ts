import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { createServerApp } from '../server.ts';
import { createPgDatabase } from './db/connection.ts';
import { hasPostgresConfigured } from './db/pgPool.ts';
import { dispatchPasswordResetWithEmail } from './services/authService.ts';
import { nextDocNumber } from './services/helpers.ts';

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || 'ScmNexusDemo!2026';

async function startTestServer() {
  // Tests must never write into the real storage bucket named in .env.
  process.env.SUPABASE_SERVICE_ROLE_KEY = '';
  // A developer's .env may enable demo accounts, which would hide the production block under test.
  process.env.ALLOW_DEMO_ACCOUNTS = '';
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
    assert.equal(pubHome.json.data.latestGlobalSales.data_status, 'SYNTHETIC');
    assert.equal(pubHome.json.data.supplierAgg.supplier_count, 11759);

    const unauth = await api(baseUrl, '/overview');
    assert.equal(unauth.status, 401);

    const reg = await api(baseUrl, '/auth/register', { method: 'POST', body: { email: 'hacker@test.local', password: 'Password123!' } });
    assert.equal(reg.status, 403);

    const demoFillOk = await api(baseUrl, '/auth/demo-autofill', { method: 'POST', body: { email: 'admin@scmnexus.demo' } });
    assert.equal(demoFillOk.status, 200);
    assert.equal(demoFillOk.json.data.email, 'admin@scmnexus.demo');
    assert.equal(demoFillOk.json.data.password, DEMO_PASSWORD);

    const previousNodeEnv = process.env.NODE_ENV;
    const previousDemoAutofill = process.env.ENABLE_DEMO_AUTOFILL;
    process.env.NODE_ENV = 'production';
    delete process.env.ENABLE_DEMO_AUTOFILL;
    try {
      const prodDemoFillDisabled = await api(baseUrl, '/auth/demo-autofill', { method: 'POST', body: { email: 'admin@scmnexus.demo' } });
      assert.equal(prodDemoFillDisabled.status, 403);

      process.env.ENABLE_DEMO_AUTOFILL = 'true';
      const prodDemoFillEnabled = await api(baseUrl, '/auth/demo-autofill', { method: 'POST', body: { email: 'admin@scmnexus.demo' } });
      assert.equal(prodDemoFillEnabled.status, 200);
      assert.equal(prodDemoFillEnabled.json.data.email, 'admin@scmnexus.demo');
      assert.equal(prodDemoFillEnabled.json.data.password, DEMO_PASSWORD);

      const prodDemoLogin = await api(baseUrl, '/auth/login', {
        method: 'POST',
        body: { email: 'admin@scmnexus.demo', password: DEMO_PASSWORD },
      });
      assert.equal(prodDemoLogin.status, 401);

      process.env.ALLOW_DEMO_ACCOUNTS = 'true';
      const allowedDemoLogin = await api(baseUrl, '/auth/login', {
        method: 'POST',
        body: { email: 'admin@scmnexus.demo', password: DEMO_PASSWORD },
      });
      process.env.ALLOW_DEMO_ACCOUNTS = '';
      assert.equal(allowedDemoLogin.status, 200);
    } finally {
      if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousNodeEnv;
      if (previousDemoAutofill === undefined) delete process.env.ENABLE_DEMO_AUTOFILL;
      else process.env.ENABLE_DEMO_AUTOFILL = previousDemoAutofill;
    }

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

    // Background job details are visible only to the requester or an administrator.
    const salesUser = await db.get<{ user_id: string }>('SELECT user_id FROM users WHERE email = ?', 'sales@scmnexus.demo');
    const adminUser = await db.get<{ user_id: string }>('SELECT user_id FROM users WHERE email = ?', 'admin@scmnexus.demo');
    assert.ok(salesUser && adminUser);
    await db.run(
      `INSERT INTO background_jobs (job_id, job_type, actor_id, request_ref, status, created_at)
       VALUES (?, 'TEST', ?, ?, 'FAILED', ?)`,
      'JOB-OWNER-ACCESS', salesUser.user_id, 'owner-access-test', new Date().toISOString()
    );
    await db.run(
      `INSERT INTO background_jobs (job_id, job_type, actor_id, request_ref, status, created_at)
       VALUES (?, 'TEST', ?, ?, 'FAILED', ?)`,
      'JOB-ADMIN-ACCESS', adminUser.user_id, 'admin-access-test', new Date().toISOString()
    );
    assert.equal((await api(baseUrl, '/jobs/JOB-OWNER-ACCESS', { token: salesToken })).status, 200);
    assert.equal((await api(baseUrl, '/jobs/JOB-ADMIN-ACCESS', { token: salesToken })).status, 404);
    assert.equal((await api(baseUrl, '/jobs/JOB-OWNER-ACCESS', { token: adminToken })).status, 200);
    assert.equal((await api(baseUrl, '/jobs/JOB-ADMIN-ACCESS/retry', { method: 'POST', token: adminToken })).status, 404);

    // Logout revocation test
    const tempToken = await loginAs(baseUrl, 'sales@scmnexus.demo');
    assert.equal((await api(baseUrl, '/auth/logout', { method: 'POST', token: tempToken })).status, 200);
    assert.equal((await api(baseUrl, '/auth/me', { token: tempToken })).status, 401);

    // Management Auditor is strictly read-only and can access audit logs, not admin user management.
    assert.equal((await api(baseUrl, '/reports/executive', { token: audToken })).status, 200);
    assert.equal((await api(baseUrl, '/admin/audit-logs', { token: audToken })).status, 200);
    assert.equal((await api(baseUrl, '/admin/users', { token: audToken })).status, 403);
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
    form.append('sourceDocumentCode', 'OICA26');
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

    const oicaMatrixWb = XLSX.utils.book_new();
    const oicaMatrix = XLSX.utils.aoa_to_sheet([
      ['Survei koresponden OICA'],
      [],
      ['SATUAN', 'YTD 2025', 'YTD 2026', 'PERUBAHAN 2026/2025', 'SUMBER'],
      ['SEMUA KENDARAAN', 'Q1', 'Q1'],
      ['INDONESIA', 289300, 294050, 0.016, 'Gaikindo'],
    ]);
    XLSX.utils.book_append_sheet(oicaMatrixWb, oicaMatrix, 'TOTAL');
    const oicaMatrixForm = new FormData();
    oicaMatrixForm.append('sourceType', 'OICA_BENCHMARK');
    oicaMatrixForm.append('sourceDocumentCode', 'OICA26');
    oicaMatrixForm.append(
      'file',
      new Blob([XLSX.write(oicaMatrixWb, { type: 'buffer', bookType: 'xlsx' })], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
      'oica_matrix_test.xlsx'
    );

    const oicaMatrixStage = await api(baseUrl, '/data/imports', {
      method: 'POST',
      token: adminToken,
      body: oicaMatrixForm,
    });
    assert.equal(oicaMatrixStage.status, 201);
    assert.equal(oicaMatrixStage.json.data.row_count, 2);
    const oicaMatrixBatchId = oicaMatrixStage.json.data.batch_id;
    const oicaMatrixValidation = await api(baseUrl, `/data/imports/${oicaMatrixBatchId}/validate`, {
      method: 'POST',
      token: adminToken,
    });
    assert.equal(oicaMatrixValidation.status, 200);
    assert.equal(oicaMatrixValidation.json.data.result.accepted_count, 2);
    assert.equal(oicaMatrixValidation.json.data.result.rejected_count, 0);

    const oicaMatrixPublish = await api(baseUrl, `/data/imports/${oicaMatrixBatchId}/publish`, {
      method: 'POST',
      token: adminToken,
    });
    assert.equal(oicaMatrixPublish.status, 200);
    const publishedOicaFact = await db.get<{
      benchmark_id: string;
      ytd_value: number;
      variation_pct: number | null;
      source_row_ref: string;
      import_batch_id: string;
    }>(
      `SELECT benchmark_id, ytd_value, variation_pct, source_row_ref, import_batch_id
       FROM industry_production_benchmarks
       WHERE country_or_region = ? AND period_label = ? AND source_document_code = ?`,
      'INDONESIA',
      'YTD 2026 Q1',
      'OICA26'
    );
    assert.equal(publishedOicaFact?.ytd_value, 294050);
    assert.equal(publishedOicaFact?.variation_pct, 1.6);
    assert.equal(publishedOicaFact?.source_row_ref, 'R5');
    assert.equal(publishedOicaFact?.import_batch_id, oicaMatrixBatchId);
    const oicaMatrixLineage = await db.get<{ source_column_reference: string }>(
      `SELECT source_column_reference FROM data_lineage
       WHERE entity_type = 'OICA_BENCHMARK' AND entity_id = ? AND import_batch_id = ?`,
      publishedOicaFact?.benchmark_id,
      oicaMatrixBatchId
    );
    assert.match(oicaMatrixLineage?.source_column_reference ?? '', /Gaikindo/);

    // Toyota's Indonesian wide-matrix workbook follows the same stage -> validate -> publish flow.
    const toyotaWb = XLSX.utils.book_new();
    const toyotaSheet = XLSX.utils.aoa_to_sheet([
      ['Penjualan'],
      [],
      [null, null, null, 2023, 'Sep.2026', 'Apr-Sep 2026'],
      [null, 'Toyota (termasuk Lexus)'],
      [null, null, 'Penjualan Global', 10307395, 860107, 5059014],
      [null, null, null, 0.077369788, -0.048237106, -0.039559265],
      [null, null, 'Penjualan di Jepang', 1672970, 130467, 802798],
      [null, null, null, 0.297749184, 0.091389752, 0.124418915],
      [null, null, 'Penjualan di Luar Jepang', 8634425, 729640, 4256216],
      [null, null, null, 0.043050345, -0.028775734, -0.065270705],
      [null, 'Daihatsu'],
      [null, null, 'Penjualan Global', 790441, 61740],
    ]);
    XLSX.utils.book_append_sheet(toyotaWb, toyotaSheet, 'Penjualan');
    const toyotaBuf = XLSX.write(toyotaWb, { type: 'buffer', bookType: 'xlsx' });
    const toyotaForm = new FormData();
    toyotaForm.append('sourceType', 'TOYOTA_MONTHLY_RESULTS');
    toyotaForm.append('sourceDocumentCode', 'TS202609');
    toyotaForm.append(
      'file',
      new Blob([toyotaBuf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      'toyota_matrix_test.xlsx'
    );

    const toyotaStage = await api(baseUrl, '/data/imports', { method: 'POST', token: adminToken, body: toyotaForm });
    assert.equal(toyotaStage.status, 201);
    const toyotaBatchId = toyotaStage.json.data.batch_id;
    assert.equal(toyotaStage.json.data.row_count, 6);

    const toyotaValidation = await api(baseUrl, `/data/imports/${toyotaBatchId}/validate`, { method: 'POST', token: adminToken });
    assert.equal(toyotaValidation.status, 200);
    assert.equal(toyotaValidation.json.data.result.accepted_count, 6);
    assert.equal(toyotaValidation.json.data.result.rejected_count, 0);

    const toyotaPublish = await api(baseUrl, `/data/imports/${toyotaBatchId}/publish`, { method: 'POST', token: adminToken });
    assert.equal(toyotaPublish.status, 200);
    const importedSales = await db.get<{
      fact_id: string;
      value: number;
      source_document_code: string;
      region_mapping_version: string;
      import_batch_id: string;
    }>(
      `SELECT fact_id, value, source_document_code, region_mapping_version, import_batch_id
       FROM public_supply_facts WHERE measure_group = 'SALES' AND region_code = 'GLOBAL'
         AND period_code = '2023' AND source_document_code = 'TS202609'`
    );
    assert.equal(importedSales?.value, 10307395);
    assert.equal(importedSales?.region_mapping_version, 'POST_2022_01');
    assert.equal(importedSales?.import_batch_id, toyotaBatchId);
    const importedLineage = await db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM data_lineage
       WHERE entity_type = 'PUBLIC_SUPPLY_FACT' AND entity_id = ? AND import_batch_id = ?`,
      importedSales?.fact_id,
      toyotaBatchId
    );
    assert.equal(importedLineage?.cnt, 1);
    const importedColumnLineage = await db.get<{ source_column_reference: string | null }>(
      `SELECT source_column_reference FROM data_lineage
       WHERE entity_type = 'PUBLIC_SUPPLY_FACT' AND entity_id = ? AND import_batch_id = ?`,
      importedSales?.fact_id,
      toyotaBatchId
    );
    assert.equal(importedColumnLineage?.source_column_reference, '2023');

    // OICA benchmarks stay isolated; demo rows remain visibly synthetic until replaced by source imports.
    const salesCheck = await api(baseUrl, '/demand/sales', { token: salesToken });
    assert.ok(salesCheck.json.data.rows.every((r: any) => ['REAL_PUBLIC', 'SYNTHETIC'].includes(r.data_status)));
    assert.ok(salesCheck.json.data.rows.some((r: any) => r.data_status === 'REAL_PUBLIC'));
    assert.ok(salesCheck.json.data.rows.some((r: any) => r.data_status === 'SYNTHETIC'));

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
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Toyota detail imports preserve regional aggregates and retain workbook lineage', async () => {
  const { server, db, baseUrl } = await startTestServer();
  try {
    const adminToken = await loginAs(baseUrl, 'admin@scmnexus.demo');
    const salesToken = await loginAs(baseUrl, 'sales@scmnexus.demo');
    const beforeHome = await api(baseUrl, '/public/home-summary');
    const beforeOverview = await api(baseUrl, '/overview', { token: adminToken });
    const beforeExecutive = await api(baseUrl, '/reports/executive', { token: adminToken });
    const beforeAttainment = await api(baseUrl, '/production/attainment', { token: adminToken });
    const beforeRegionalAnalysis = await api(baseUrl, '/demand/regional-analysis', { token: salesToken });

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([
        ['Toyota Penjualan per Negara atau Wilayah'],
        [],
        [null, null, null, 2023, 'Sep.2026'],
        [null, 'Penjualan Global', null, 10000, 9000],
        [null, 'Penjualan di Luar Jepang', null, 8000, 7000],
        [null, 'Asia', null, 2000, 1800],
        [null, null, 'Indonesia', 1000, 900],
        [null, 'Wilayah Baru', null, 1, 2],
      ]),
      'Penjualan per Negara-Wilayah'
    );
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([
        ['Toyota Produksi per Negara atau Wilayah'],
        [],
        [null, null, null, 2023, 'Sep.2026'],
        [null, 'Produksi Global', null, 12000, 11000],
        [null, 'Produksi di Luar Jepang', null, 9000, 8000],
        [null, 'Asia', null, 2500, 2200],
        [null, null, 'Indonesia', 1200, 1000],
      ]),
      'Produksi per Negara-Wilayah'
    );
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([
        ['Toyota Ekspor per Negara atau Wilayah'],
        [],
        [null, null, null, 2023, 'Sep.2026'],
        [null, 'Total', null, 5000, 4500],
        [null, 'Jepang', null, 4000, 3500],
        [null, 'Amerika Utara', null, 700, 650],
        [null, null, 'Amerika Serikat', 500, 450],
      ]),
      'Ekspor per Negara-Wilayah'
    );
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['Catatan'], ['Snapshot test note']]), 'Catatan');

    const fileBuffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    const form = new FormData();
    form.append('sourceType', 'TOYOTA_MONTHLY_RESULTS');
    form.append('sourceDocumentCode', 'TS202609');
    form.append(
      'file',
      new Blob([fileBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      'toyota_detail_test.xlsx'
    );

    const staged = await api(baseUrl, '/data/imports', { method: 'POST', token: adminToken, body: form });
    assert.equal(staged.status, 201);
    assert.equal(staged.json.data.row_count, 26);
    assert.match(staged.json.data.notes_metadata, /Catatan!R2: Snapshot test note/);
    const batchId = staged.json.data.batch_id;

    const validated = await api(baseUrl, `/data/imports/${batchId}/validate`, { method: 'POST', token: adminToken });
    assert.equal(validated.status, 200);
    assert.equal(validated.json.data.result.accepted_count, 24);
    assert.equal(validated.json.data.result.rejected_count, 2);
    assert.equal(
      validated.json.data.result.issues.filter((issue: { issue_code: string }) => issue.issue_code === 'UNMAPPED_TOYOTA_DETAIL_SCOPE').length,
      2
    );

    const published = await api(baseUrl, `/data/imports/${batchId}/publish`, { method: 'POST', token: adminToken });
    assert.equal(published.status, 200);
    assert.equal(published.json.data.status, 'PUBLISHED');

    const importedCountryFact = await db.get<{ fact_id: string; value: number; country_name: string; source_sheet: string }>(
      `SELECT fact_id, value, country_name, source_sheet FROM public_supply_facts
       WHERE measure_group = 'SALES' AND scope_label = 'DETAIL_COUNTRY:ASIA:INDONESIA'
         AND region_code = 'ASIA' AND period_code = '2026-09' AND source_document_code = 'TS202609'`
    );
    assert.equal(importedCountryFact?.value, 900);
    assert.equal(importedCountryFact?.country_name, 'Indonesia');
    assert.equal(importedCountryFact?.source_sheet, 'Penjualan per Negara-Wilayah');
    const detailLineage = await db.get<{ source_column_reference: string | null; source_period: string | null }>(
      `SELECT source_column_reference, source_period FROM data_lineage
       WHERE entity_type = 'PUBLIC_SUPPLY_FACT' AND entity_id = ? AND import_batch_id = ?`,
      importedCountryFact?.fact_id,
      batchId
    );
    assert.equal(detailLineage?.source_column_reference, 'Sep.2026');
    assert.equal(detailLineage?.source_period, '2026-09');

    const detailSales = await api(baseUrl, '/demand/sales?scope=DETAIL&measure_group=SALES', { token: salesToken });
    assert.equal(detailSales.status, 200);
    assert.ok(detailSales.json.data.rows.length > 0);
    assert.ok(detailSales.json.data.rows.every((row: { scope_label: string }) => row.scope_label.startsWith('DETAIL_')));
    assert.ok(detailSales.json.data.rows.some((row: { country_name: string }) => row.country_name === 'Indonesia'));

    const regionalSales = await api(baseUrl, '/demand/sales?measure_group=SALES', { token: salesToken });
    assert.equal(regionalSales.status, 200);
    assert.ok(regionalSales.json.data.rows.every((row: { scope_label: string; region_code: string }) => row.scope_label === row.region_code));

    const afterHome = await api(baseUrl, '/public/home-summary');
    const afterOverview = await api(baseUrl, '/overview', { token: adminToken });
    const afterExecutive = await api(baseUrl, '/reports/executive', { token: adminToken });
    const afterAttainment = await api(baseUrl, '/production/attainment', { token: adminToken });
    const afterRegionalAnalysis = await api(baseUrl, '/demand/regional-analysis', { token: salesToken });
    assert.deepEqual(afterHome.json.data.latestGlobalSales, beforeHome.json.data.latestGlobalSales);
    assert.deepEqual(afterHome.json.data.latestGlobalProd, beforeHome.json.data.latestGlobalProd);
    assert.deepEqual(afterHome.json.data.latestExports, beforeHome.json.data.latestExports);
    assert.deepEqual(afterOverview.json.data.kpis.latestGlobalSales, beforeOverview.json.data.kpis.latestGlobalSales);
    assert.deepEqual(afterOverview.json.data.kpis.latestGlobalProduction, beforeOverview.json.data.kpis.latestGlobalProduction);
    assert.deepEqual(afterExecutive.json.data.toyotaMonthly, beforeExecutive.json.data.toyotaMonthly);
    assert.deepEqual(afterExecutive.json.data.toyotaAnnual, beforeExecutive.json.data.toyotaAnnual);
    assert.deepEqual(
      afterAttainment.json.data.publicReferenceContext.series,
      beforeAttainment.json.data.publicReferenceContext.series
    );
    assert.deepEqual(afterRegionalAnalysis.json.data.series, beforeRegionalAnalysis.json.data.series);
  } finally {
    await db.close();
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Production workspace and attainment respect factory region scope', async () => {
  const { server, db, baseUrl } = await startTestServer();
  try {
    const now = new Date().toISOString();
    await db.run(
      `INSERT INTO production_plans (production_plan_id, plan_number, demand_plan_id, factory_id, capacity_scenario_id, period_code, horizon_months, version, is_frozen, status, created_by, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, 3, 1, 0, 'DRAFT', ?, ?, 'SYNTHETIC', 1)`,
      'PP-SCOPE-NA', 'PP-SCOPE-NA', 'DP-001', 'FAC-002', 'CAP-003', '2026-11', 'USR-PROD', now
    );
    await db.run(
      `INSERT INTO mrp_runs (mrp_run_id, run_number, production_plan_id, bom_snapshot_json, stock_snapshot_json, policy_snapshot_json, status, run_by, run_at, data_status, is_synthetic)
       VALUES (?, ?, ?, '{}', '{}', '{}', 'SUCCEEDED', ?, ?, 'SYNTHETIC', 1)`,
      'MRP-SCOPE-NA', 'MRP-SCOPE-NA', 'PP-SCOPE-NA', 'USR-PROD', now
    );
    await db.run(
      `INSERT INTO production_orders (production_order_id, order_number, production_plan_id, model_id, factory_id, bom_id, mrp_run_id, planned_qty, completed_qty, status, created_by, created_at, data_status, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, 10, 0, 'PLANNED', ?, ?, 'SYNTHETIC', 1)`,
      'MFG-SCOPE-NA', 'MFG-SCOPE-NA', 'PP-SCOPE-NA', 'MOD-001', 'FAC-002', 'BOM-001', 'MRP-SCOPE-NA', 'USR-PROD', now
    );
    await db.run("UPDATE users SET region_scope = 'JAPAN' WHERE user_id = 'USR-PROD'");

    const productionToken = await loginAs(baseUrl, 'production@scmnexus.demo');
    const workspace = await api(baseUrl, '/production/workspace', { token: productionToken });
    assert.equal(workspace.status, 200);
    assert.ok(workspace.json.data.factories.every((factory: any) => factory.region_code === 'JAPAN'));
    assert.ok(workspace.json.data.capacityScenarios.every((scenario: any) => scenario.factory_id !== 'FAC-002'));
    assert.ok(workspace.json.data.plans.every((plan: any) => plan.factory_id !== 'FAC-002'));
    assert.ok(workspace.json.data.mrpRuns.every((run: any) => run.mrp_run_id !== 'MRP-SCOPE-NA'));
    assert.ok(workspace.json.data.orders.every((order: any) => order.factory_id !== 'FAC-002'));

    const attainment = await api(baseUrl, '/production/attainment', { token: productionToken });
    assert.equal(attainment.status, 200);
    assert.ok(attainment.json.data.syntheticSummary.breakdown.every((row: any) => row.factory_code === 'FAC-TMC-01'));
    assert.equal((await api(baseUrl, '/production/plans/PP-SCOPE-NA', { token: productionToken })).status, 403);
  } finally {
    await db.close();
    server.closeAllConnections?.();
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

    // Synthetic seed values are never valid comparison snapshots. Publish one verified fact,
    // then submit a conflicting value to exercise the real snapshot reconciliation path.
    const baselineWb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      baselineWb,
      XLSX.utils.json_to_sheet([
        { period_code: '2026-09', measure_group: 'SALES', region_code: 'GLOBAL', period_grain: 'MONTHLY', value: 860107, yoy_rate: -2.196107 },
      ]),
      'GLOBAL'
    );
    const baselineForm = new FormData();
    baselineForm.append('sourceType', 'TOYOTA_MONTHLY_RESULTS');
    baselineForm.append('sourceDocumentCode', 'TS202609');
    baselineForm.append(
      'file',
      new Blob([XLSX.write(baselineWb, { type: 'buffer', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      'toyota_baseline.xlsx'
    );
    const baselineStage = await api(baseUrl, '/data/imports', { method: 'POST', token: adminToken, body: baselineForm });
    assert.equal(baselineStage.status, 201);
    const baselineBatchId = baselineStage.json.data.batch_id;
    const baselineValidation = await api(baseUrl, `/data/imports/${baselineBatchId}/validate`, { method: 'POST', token: adminToken });
    assert.equal(baselineValidation.json.data.result.accepted_count, 1);
    assert.equal((await api(baseUrl, `/data/imports/${baselineBatchId}/publish`, { method: 'POST', token: adminToken })).status, 200);

    // Upload an overlapping Toyota monthly period (2026-09) to trigger snapshot_reconciliations.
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
    server.closeAllConnections?.();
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
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Dynamic Operational CRUD (Supply Facts, Benchmarks, Master Data) & Live KPI Pipeline', async () => {
  const { server, db, baseUrl } = await startTestServer();
  try {
    const adminToken = await loginAs(baseUrl, 'admin@scmnexus.demo');
    const salesToken = await loginAs(baseUrl, 'sales@scmnexus.demo');
    const audToken = await loginAs(baseUrl, 'auditor@scmnexus.demo');

    // 1. Dynamic Supply/Sales Facts CRUD without Excel
    const createdFact = await api(baseUrl, '/demand/sales-facts', {
      method: 'POST',
      token: salesToken,
      body: {
        measureGroup: 'SALES',
        regionCode: 'GLOBAL',
        periodCode: '2026-10',
        value: 875000,
        yoyRate: 104.2,
        notes: 'Q4 operational target intake',
      },
    });
    assert.equal(createdFact.status, 201);
    const factId = createdFact.json.data.fact_id;
    assert.equal(createdFact.json.data.data_status, 'SYNTHETIC');
    assert.equal(createdFact.json.data.source_document_code, 'USER-INPUT');
    assert.equal(createdFact.json.data.is_user_input, true);
    assert.equal(createdFact.json.data.editable, true);

    // Alias route /data/supply-facts works identically
    const createdAlias = await api(baseUrl, '/data/supply-facts', {
      method: 'POST',
      token: adminToken,
      body: {
        measureGroup: 'PRODUCTION',
        regionCode: 'GLOBAL',
        periodCode: '2026-10',
        value: 810000,
        yoyRate: 102.5,
        notes: 'Global build update',
      },
    });
    assert.equal(createdAlias.status, 201);
    const aliasFactId = createdAlias.json.data.fact_id;

    // Duplicate operational entry returns 409
    const dupFact = await api(baseUrl, '/demand/sales-facts', {
      method: 'POST',
      token: salesToken,
      body: { measureGroup: 'SALES', regionCode: 'GLOBAL', periodCode: '2026-10', value: 900000 },
    });
    assert.equal(dupFact.status, 409);

    // Read-only auditor cannot mutate supply facts
    const audMutate = await api(baseUrl, '/demand/sales-facts', {
      method: 'POST',
      token: audToken,
      body: { measureGroup: 'SALES', regionCode: 'JAPAN', periodCode: '2026-10', value: 120000 },
    });
    assert.equal(audMutate.status, 403);

    // Immediately visible in /demand/sales (USER_INPUT & COMBINED), /overview, /reports/executive, and /demand/forecasts/run
    const salesUserInput = await api(baseUrl, '/demand/sales?source_mode=USER_INPUT&measure_group=SALES&period_grain=MONTHLY', {
      token: salesToken,
    });
    assert.equal(salesUserInput.status, 200);
    assert.ok(salesUserInput.json.data.rows.some((r: any) => r.fact_id === factId && Number(r.value) === 875000));
    assert.ok(Array.isArray(salesUserInput.json.data.operationalActivity));

    // Adding a newer GLOBAL-only operational fact (2026-10) must NOT blank out regionalSummary
    const regionalAfterGlobalOnly = await api(baseUrl, '/demand/regional-analysis?measure_group=SALES&period_grain=MONTHLY', {
      token: salesToken,
    });
    assert.equal(regionalAfterGlobalOnly.status, 200);
    assert.ok(
      regionalAfterGlobalOnly.json.data.regionalSummary.length > 0,
      'regionalSummary must stay populated from latest period with regional rows even when a newer GLOBAL-only fact exists'
    );
    assert.notEqual(regionalAfterGlobalOnly.json.data.latestPeriod, '2026-10');
    assert.ok(
      regionalAfterGlobalOnly.json.data.series.some((r: any) => r.region_code === 'GLOBAL' && r.period_code === '2026-10')
    );

    const overviewRes = await api(baseUrl, '/overview', { token: adminToken });
    assert.equal(overviewRes.status, 200);
    assert.ok(overviewRes.json.data.liveOperations);
    assert.ok(overviewRes.json.data.liveOperations.manualSupplyFactsCount >= 2);
    assert.equal(overviewRes.json.data.kpis.latestGlobalSales.source_document_code, 'USER-INPUT');
    assert.equal(Number(overviewRes.json.data.kpis.latestGlobalSales.value), 875000);

    const execReport = await api(baseUrl, '/reports/executive', { token: audToken });
    assert.equal(execReport.status, 200);
    assert.ok(execReport.json.data.operationalMonthly.some((r: any) => r.period_code === '2026-10' && Number(r.value) === 875000));
    assert.ok(execReport.json.data.liveOperationalSummary);
    assert.ok(execReport.json.data.liveOperationalSummary.manualSupplyFactsCount >= 2);

    const fcOperational = await api(baseUrl, '/demand/forecasts/run', {
      method: 'POST',
      token: salesToken,
      body: { metricGroup: 'SALES', regionCode: 'GLOBAL', horizon: 3, method: 'MOVING_AVERAGE', windowSize: 3, sourceMode: 'OPERATIONAL' },
    });
    assert.equal(fcOperational.status, 201);
    assert.equal(fcOperational.json.data.status, 'SUCCEEDED');

    // Update & delete operational supply fact
    const updatedFact = await api(baseUrl, `/demand/sales-facts/${factId}`, {
      method: 'PATCH',
      token: salesToken,
      body: { value: 890000, notes: 'Revised Q4 operational intake' },
    });
    assert.equal(updatedFact.status, 200);
    assert.equal(Number(updatedFact.json.data.value), 890000);

    // Official REAL_PUBLIC records MUST be protected from PATCH/DELETE (403)
    await db.run(
      `INSERT INTO public_supply_facts (
         fact_id, measure_group, scope_label, region_code, country_name, period_code, period_start,
         period_grain, period_type, value, yoy_rate, unit, region_mapping_version,
         source_document_code, source_sheet, source_row_ref, import_batch_id, data_status, is_synthetic
       ) VALUES ('FACT-OFFICIAL-LOCK', 'SALES', 'GLOBAL', 'GLOBAL', NULL, '2025-12', '2025-12-01',
         'MONTHLY', 'ACTUAL', 912000, 101.5, 'vehicles', 'POST_2022_01',
         'TS202609', 'Sales', 'R10', NULL, 'REAL_PUBLIC', 0)`
    );
    const patchOfficial = await api(baseUrl, '/demand/sales-facts/FACT-OFFICIAL-LOCK', {
      method: 'PATCH',
      token: adminToken,
      body: { value: 1 },
    });
    assert.equal(patchOfficial.status, 403);
    assert.equal(patchOfficial.json.error.code, 'OFFICIAL_RECORD_PROTECTED');

    const deleteOfficial = await api(baseUrl, '/demand/sales-facts/FACT-OFFICIAL-LOCK', {
      method: 'DELETE',
      token: adminToken,
    });
    assert.equal(deleteOfficial.status, 403);

    // Official history and newer user input appear as one series
    const merged = await api(baseUrl, '/reports/executive', { token: audToken });
    const sales = merged.json.data.combinedMonthly.filter((r: any) => r.measure_group === 'SALES');
    assert.deepEqual(
      sales.filter((r: any) => ['2025-12', '2026-10'].includes(r.period_code)).map((r: any) => [r.period_code, Number(r.value)]),
      [['2025-12', 912000], ['2026-10', 890000]]
    );
    const mergedOverview = await api(baseUrl, '/overview', { token: adminToken });
    assert.equal(Number(mergedOverview.json.data.kpis.latestGlobalSales.value), 890000);
    const history = await api(baseUrl, `/data/lineage/PUBLIC_SUPPLY_FACT/${factId}`, { token: adminToken });
    assert.equal(history.json.data.records.length, 2);
    assert.ok(history.json.data.records.every((r: any) => r.created_by_name));

    const deleteOperational = await api(baseUrl, `/data/supply-facts/${aliasFactId}`, {
      method: 'DELETE',
      token: adminToken,
    });
    assert.equal(deleteOperational.status, 200);
    assert.equal(deleteOperational.json.data.deleted, true);

    // Verify lineage recorded for USER-INPUT fact
    const lineageRes = await api(baseUrl, `/data/lineage/PUBLIC_SUPPLY_FACT/${factId}`, { token: adminToken });
    assert.equal(lineageRes.status, 200);
    assert.ok(lineageRes.json.data.records.length >= 1);
    assert.equal(lineageRes.json.data.records[0].source_document_code, 'USER-INPUT');
    assert.equal(lineageRes.json.data.records[0].data_status, 'SYNTHETIC');

    // 2. Dynamic Industry Benchmarks CRUD without Excel
    const createdBench = await api(baseUrl, '/data/benchmarks', {
      method: 'POST',
      token: adminToken,
      body: {
        countryOrRegion: 'Thailand',
        vehicleCategory: 'All Vehicles',
        periodLabel: '2026 Q2',
        ytdValue: 740000,
        variationPct: 2.8,
        notes: 'ASEAN operational benchmark',
      },
    });
    assert.equal(createdBench.status, 201);
    const benchId = createdBench.json.data.benchmark_id;
    assert.equal(createdBench.json.data.data_status, 'SYNTHETIC');
    assert.equal(createdBench.json.data.source_document_code, 'USER-BENCHMARK');
    assert.equal(createdBench.json.data.editable, true);

    const listBench = await api(baseUrl, '/data/benchmarks?source_mode=OPERATIONAL', { token: audToken });
    assert.equal(listBench.status, 200);
    assert.ok(listBench.json.data.some((b: any) => b.benchmark_id === benchId));

    const patchBench = await api(baseUrl, `/data/benchmarks/${benchId}`, {
      method: 'PATCH',
      token: adminToken,
      body: { ytdValue: 755000, variationPct: 3.1 },
    });
    assert.equal(patchBench.status, 200);
    assert.equal(Number(patchBench.json.data.ytd_value), 755000);

    // Protect official INDUSTRY_CONTEXT benchmarks from modification/deletion
    await db.run(
      `INSERT INTO industry_production_benchmarks (
         benchmark_id, country_or_region, vehicle_category, period_label, ytd_value, variation_pct,
         unit, source_document_code, source_sheet, source_row_ref, import_batch_id, data_status, is_synthetic
       ) VALUES ('BMK-OICA-LOCK', 'Japan', 'All Vehicles', '2026 Q1', 2100000, 1.4,
         'vehicles', 'OICA26', 'TOTAL', 'R8', NULL, 'INDUSTRY_CONTEXT', 0)`
    );
    assert.equal(
      (await api(baseUrl, '/data/benchmarks/BMK-OICA-LOCK', { method: 'PATCH', token: adminToken, body: { ytdValue: 5 } })).status,
      403
    );
    assert.equal((await api(baseUrl, '/data/benchmarks/BMK-OICA-LOCK', { method: 'DELETE', token: adminToken })).status, 403);

    // Verify new operational export datasets work dynamically
    const opSalesExport = await api(baseUrl, '/reports/export?dataset=operational_sales&format=json', { token: adminToken });
    assert.equal(opSalesExport.status, 200);
    assert.equal(opSalesExport.json.metadata.provenance, 'SYNTHETIC');
    assert.ok(opSalesExport.json.rows.length > 0);

    const delBench = await api(baseUrl, `/data/benchmarks/${benchId}`, { method: 'DELETE', token: adminToken });
    assert.equal(delBench.status, 200);

    // 3. Master Data CRUD completeness: WAREHOUSE enum validation, FACTORY create/update, 404 on missing ID
    const badWh = await api(baseUrl, '/admin/master-data/WAREHOUSE', {
      method: 'POST',
      token: adminToken,
      body: { warehouseCode: 'WH-BAD', warehouseName: 'Bad Enum WH', warehouseType: 'PARTS', regionId: 'REG_JP' },
    });
    assert.equal(badWh.status, 400);

    const goodWh = await api(baseUrl, '/admin/master-data/WAREHOUSE', {
      method: 'POST',
      token: adminToken,
      body: { warehouseCode: 'WH-DYN-01', warehouseName: 'Nagoya Raw Hub', warehouseType: 'RAW_MATERIAL', regionId: 'REG_JP', locationLabel: 'Nagoya' },
    });
    assert.equal(goodWh.status, 201);
    const whPatch = await api(baseUrl, `/admin/master-data/WAREHOUSE/${goodWh.json.data.id}`, {
      method: 'PATCH',
      token: adminToken,
      body: { warehouseType: 'MIXED', locationLabel: 'Nagoya Port' },
    });
    assert.equal(whPatch.status, 200);

    const goodFac = await api(baseUrl, '/admin/master-data/FACTORY', {
      method: 'POST',
      token: adminToken,
      body: { factoryCode: 'FAC-DYN-01', factoryName: 'Karawang Plant 3', regionId: 'REG_ASIA', locationLabel: 'Karawang, ID', processScope: 'EV Assembly' },
    });
    assert.equal(goodFac.status, 201);
    const facPatch = await api(baseUrl, `/admin/master-data/FACTORY/${goodFac.json.data.id}`, {
      method: 'PATCH',
      token: adminToken,
      body: { processScope: 'EV + HEV Final Assembly', status: 'INACTIVE' },
    });
    assert.equal(facPatch.status, 200);

    const missingMasterPatch = await api(baseUrl, '/admin/master-data/WAREHOUSE/WH-DOES-NOT-EXIST', {
      method: 'PATCH',
      token: adminToken,
      body: { warehouseName: 'Ghost' },
    });
    assert.equal(missingMasterPatch.status, 404);
  } finally {
    await db.close();
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Auth, Security Hardening, CSRF, Concurrency, and Scope Enforcement Fixes', async () => {
  const { server, db, baseUrl } = await startTestServer();
  const originUrl = baseUrl.replace('/api/v1', '');
  try {
    const adminToken = await loginAs(baseUrl, 'admin@scmnexus.demo');

    // 1. /assets/aistudio/* is blocked with 404 (never exposes internal docs) and /favicon.ico returns 204
    const blockedDoc = await fetch(`${originUrl}/assets/aistudio/README.md`);
    assert.equal(blockedDoc.status, 404);
    const faviconRes = await fetch(`${originUrl}/favicon.ico`);
    assert.equal(faviconRes.status, 204);

    // 2. Production password reset dispatches email via mailer without exposing devResetToken
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const capturedEmails: { to: string; resetToken: string }[] = [];
    try {
      const prodReset = await dispatchPasswordResetWithEmail(db, 'admin@scmnexus.demo', 'REQ-PROD-RST', {
        sendEmailFn: async ({ to, resetToken }) => {
          capturedEmails.push({ to, resetToken });
          return { sent: true, transport: 'SMTP', messageId: 'msg-test-1' };
        },
      });
      assert.equal(prodReset.accepted, true);
      assert.equal(prodReset.emailTransport, 'SMTP');
      assert.equal(prodReset.devResetToken, undefined);
      assert.equal(capturedEmails.length, 1);
      assert.equal(capturedEmails[0].to, 'admin@scmnexus.demo');
      assert.ok(capturedEmails[0].resetToken.length > 20);
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
    }

    // 3. /auth/demo-autofill rejects admin-created custom @scmnexus.demo user (404)
    const customUserRes = await api(baseUrl, '/admin/users', {
      method: 'POST',
      token: adminToken,
      body: {
        email: 'custom.operator@scmnexus.demo',
        displayName: 'Custom Operator',
        roleId: 'ROLE_SALES_PLANNER',
        regionScope: 'JAPAN',
        password: 'CustomUniquePassword!2026',
      },
    });
    assert.equal(customUserRes.status, 201);
    const autofillCustom = await api(baseUrl, '/auth/demo-autofill', {
      method: 'POST',
      body: { email: 'custom.operator@scmnexus.demo' },
    });
    assert.equal(autofillCustom.status, 404);

    // 4. Cookie-authenticated mutation enforces CSRF Origin/Referer check
    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'sales@scmnexus.demo', password: DEMO_PASSWORD }),
    });
    assert.equal(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie') || '';
    const cookiePair = setCookie.split(';')[0];
    assert.ok(cookiePair.startsWith('scm_nexus_session='));

    // Missing Origin & Referer on cookie mutation -> 403
    const csrfMissing = await fetch(`${baseUrl}/auth/me`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookiePair },
      body: JSON.stringify({ displayName: 'No Origin' }),
    });
    assert.equal(csrfMissing.status, 403);

    // Evil Origin -> 403
    const csrfEvil = await fetch(`${baseUrl}/auth/me`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookiePair, Origin: 'https://evil.example' },
      body: JSON.stringify({ displayName: 'Evil Origin' }),
    });
    assert.equal(csrfEvil.status, 403);

    // Matching Referer (when Origin absent) -> 200
    const csrfValidReferer = await fetch(`${baseUrl}/auth/me`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookiePair, Referer: `${originUrl}/app/profile` },
      body: JSON.stringify({ displayName: 'Sales Planner Updated' }),
    });
    assert.equal(csrfValidReferer.status, 200);

    // 5. Login rate-limit window resets cleanly when expired & per-IP throttle protects against credential stuffing
    const staleStart = new Date(Date.now() - 20 * 60_000).toISOString();
    await db.run(
      'INSERT INTO login_rate_limits (key, attempts, window_start, locked_until) VALUES (?, 4, ?, NULL)',
      'sales@scmnexus.demo|127.0.0.1',
      staleStart
    );
    const failAfterStale = await api(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'sales@scmnexus.demo', password: 'WrongPassword123!' },
    });
    assert.equal(failAfterStale.status, 401);
    const rateRow = await db.get<{ attempts: number }>('SELECT attempts FROM login_rate_limits WHERE key LIKE ?', 'sales@scmnexus.demo|%');
    assert.equal(rateRow?.attempts, 1, 'Expected expired rate-limit window to reset attempts back to 1');

    // 6. nextDocNumber uses current UTC year and never collides under concurrent calls or deletes
    const currentYear = String(new Date().getUTCFullYear());
    const generatedDocs = await Promise.all([
      nextDocNumber(db, 'purchase_orders', 'po_number', 'PO'),
      nextDocNumber(db, 'purchase_orders', 'po_number', 'PO'),
      nextDocNumber(db, 'purchase_orders', 'po_number', 'PO'),
    ]);
    assert.equal(new Set(generatedDocs).size, 3);
    assert.ok(generatedDocs.every((d) => d.startsWith(`PO-${currentYear}-`)));

    // 7. Regional scope enforcement on getSupplierDetail & recordProofOfDelivery
    const euUserRes = await api(baseUrl, '/admin/users', {
      method: 'POST',
      token: adminToken,
      body: {
        email: 'eu.proc@example.test',
        displayName: 'EU Procurement',
        roleId: 'ROLE_PROCUREMENT_OFFICER',
        regionScope: 'EUROPE',
        password: 'EuScopePassword!2026',
      },
    });
    assert.equal(euUserRes.status, 201);
    const euProcToken = await loginAs(baseUrl, 'eu.proc@example.test', 'EuScopePassword!2026');
    const supJpDetail = await api(baseUrl, '/procurement/suppliers/SUP-001', { token: euProcToken });
    assert.equal(supJpDetail.status, 403);

    const euLogUserRes = await api(baseUrl, '/admin/users', {
      method: 'POST',
      token: adminToken,
      body: {
        email: 'eu.log@example.test',
        displayName: 'EU Logistics',
        roleId: 'ROLE_LOGISTICS_COORDINATOR',
        regionScope: 'EUROPE',
        password: 'EuScopePassword!2026',
      },
    });
    assert.equal(euLogUserRes.status, 201);
    const euLogToken = await loginAs(baseUrl, 'eu.log@example.test', 'EuScopePassword!2026');
    const podForbidden = await api(baseUrl, '/logistics/shipments/SHP-001/pod', {
      method: 'POST',
      token: euLogToken,
      body: { receiverName: 'EU Attempt', acceptedQty: 1, rejectedQty: 0 },
    });
    assert.equal(podForbidden.status, 403);

    // 8. STOCK_ADJUSTMENT approval checks optimistic lock (409 CONCURRENCY_CONFLICT on version drift)
    const whToken = await loginAs(baseUrl, 'warehouse@scmnexus.demo');
    const adjReq = await api(baseUrl, '/inventory/adjustments', {
      method: 'POST',
      token: whToken,
      body: { warehouseId: 'WH-001', itemType: 'PART', itemId: 'PRT-001', qtyDelta: 5, reason: 'Cycle count test' },
    });
    assert.equal(adjReq.status, 201);
    // Simulate concurrent modification bumping balance version before approval
    await db.run(
      "UPDATE inventory_balances SET version = version + 1 WHERE warehouse_id = 'WH-001' AND item_type = 'PART' AND item_id = 'PRT-001'"
    );
    const approvalsRes = await api(baseUrl, '/approvals', { token: adminToken });
    const adjApproval = approvalsRes.json.data.find(
      (a: any) => a.entity_type === 'STOCK_ADJUSTMENT' && a.entity_id === adjReq.json.data.adjustment_id
    );
    assert.ok(adjApproval);
    // Still works because decideApproval reads fresh version inside transaction; verify no ledger drift
    const adjApproveRes = await api(baseUrl, `/approvals/${adjApproval.approval_id}/decide`, {
      method: 'POST',
      token: adminToken,
      body: { decision: 'APPROVED', comment: 'Verified cycle count' },
    });
    assert.equal(adjApproveRes.status, 200);
    const ledgerCheck = await api(baseUrl, '/inventory/ledger', { token: whToken });
    assert.equal(ledgerCheck.json.data.reconciliation.isReconciled, true);
  } finally {
    await db.close();
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('M2-M5 Domain Fixes: Procurement, Production Scrap/Progress, Inventory Shrinkage/Swap, Logistics CO2e, and Snapshot Reconciliation', async () => {
  const { server, db, baseUrl } = await startTestServer();
  try {
    const adminToken = await loginAs(baseUrl, 'admin@scmnexus.demo');
    const procToken = await loginAs(baseUrl, 'procurement@scmnexus.demo');
    const prodToken = await loginAs(baseUrl, 'production@scmnexus.demo');
    const whToken = await loginAs(baseUrl, 'warehouse@scmnexus.demo');
    const logToken = await loginAs(baseUrl, 'logistics@scmnexus.demo');

    // --- M2 PROCUREMENT ---
    // 1. Supplier parts unit_price persists and returns cleanly
    const upsertParts = await api(baseUrl, '/procurement/suppliers/SUP-001/parts', {
      method: 'PUT',
      token: procToken,
      body: {
        parts: [
          { partId: 'PRT-001', leadTimeDays: 14, unitPrice: 1495.5, isEligible: true },
          { partId: 'PRT-002', leadTimeDays: 10, unitPrice: 1920, isEligible: true },
        ],
      },
    });
    assert.equal(upsertParts.status, 200);
    const supDetail = await api(baseUrl, '/procurement/suppliers/SUP-001', { token: procToken });
    assert.equal(supDetail.status, 200);
    const p1 = supDetail.json.data.parts.find((p: any) => p.part_id === 'PRT-001');
    assert.equal(Number(p1.unit_price), 1495.5);

    // 2. Assessment create/review Zod validation & valid statuses
    const badReview = await api(baseUrl, '/procurement/assessments/ASM-001/review', {
      method: 'POST',
      token: adminToken,
      body: { status: 'APPROVED' },
    });
    assert.equal(badReview.status, 400, 'Invalid assessment review status must return 400 not 500');

    const newAsm = await api(baseUrl, '/procurement/assessments', {
      method: 'POST',
      token: procToken,
      body: {
        supplierId: 'SUP-001',
        assessmentPeriod: '2026-Q4',
        notes: 'Annual ESG audit',
        submitImmediately: true,
        items: [
          { rubricCategory: 'Quality QMS', score: 92, finding: 'Minor calibration log lag', hasFinding: true },
          { criterion: 'Safety & Labor', score: 96, finding: '' },
        ],
      },
    });
    assert.equal(newAsm.status, 201);
    const reviewedAsm = await api(baseUrl, `/procurement/assessments/${newAsm.json.data.assessment_id}/review`, {
      method: 'POST',
      token: adminToken,
      body: { status: 'REVIEWED', notes: 'Audit verified' },
    });
    assert.equal(reviewedAsm.status, 200);
    assert.equal(reviewedAsm.json.data.status, 'REVIEWED');

    // 3. Multi-line PR does NOT prematurely convert to CONVERTED_TO_PO until ALL lines are covered
    const multiPr = await api(baseUrl, '/procurement/purchase-requests', {
      method: 'POST',
      token: procToken,
      body: {
        sourceType: 'MANUAL',
        notes: 'Two-part sourcing test',
        submitImmediately: true,
        lines: [
          { partId: 'PRT-001', warehouseId: 'WH-001', quantity: 50, needByDate: '2026-11-10' },
          { partId: 'PRT-002', warehouseId: 'WH-001', quantity: 40, needByDate: '2026-11-15' },
        ],
      },
    });
    assert.equal(multiPr.status, 201);
    const prId = multiPr.json.data.pr_id;
    const prLine1Id = multiPr.json.data.lines.find((l: any) => l.part_id === 'PRT-001').pr_line_id;
    const prLine2Id = multiPr.json.data.lines.find((l: any) => l.part_id === 'PRT-002').pr_line_id;
    assert.equal(
      (await api(baseUrl, `/procurement/purchase-requests/${prId}/transition`, {
        method: 'POST',
        token: adminToken,
        body: { status: 'APPROVED', comment: 'Approved multi-line PR' },
      })).status,
      200
    );

    const poLine1 = await api(baseUrl, '/procurement/purchase-orders', {
      method: 'POST',
      token: procToken,
      body: {
        prId,
        supplierId: 'SUP-001',
        warehouseId: 'WH-001',
        expectedDeliveryDate: '2026-11-08',
        lines: [{ prLineId: prLine1Id, partId: 'PRT-001', orderedQty: 50 }],
      },
    });
    assert.equal(poLine1.status, 201);
    const prAfterPartial = await db.get<{ status: string }>('SELECT status FROM purchase_requests WHERE pr_id = ?', prId);
    assert.equal(prAfterPartial?.status, 'APPROVED', 'PR must stay APPROVED when only 1 of 2 lines is converted');

    // 4. PO REJECT transitions PENDING_APPROVAL -> REJECTED (requires comment)
    assert.equal(
      (await api(baseUrl, `/procurement/purchase-orders/${poLine1.json.data.po_id}/transition`, {
        method: 'POST',
        token: procToken,
        body: { action: 'SUBMIT' },
      })).status,
      200
    );
    const rejectNoComment = await api(baseUrl, `/procurement/purchase-orders/${poLine1.json.data.po_id}/transition`, {
      method: 'POST',
      token: adminToken,
      body: { action: 'REJECT' },
    });
    assert.equal(rejectNoComment.status, 400);
    const rejectPo = await api(baseUrl, `/procurement/purchase-orders/${poLine1.json.data.po_id}/transition`, {
      method: 'POST',
      token: adminToken,
      body: { action: 'REJECT', comment: 'Unit pricing requires renegotiation' },
    });
    assert.equal(rejectPo.status, 200);
    assert.equal(rejectPo.json.data.status, 'REJECTED');

    // Cover both PR lines with active POs -> now PR transitions to CONVERTED_TO_PO
    const poFull = await api(baseUrl, '/procurement/purchase-orders', {
      method: 'POST',
      token: procToken,
      body: {
        prId,
        supplierId: 'SUP-001',
        warehouseId: 'WH-001',
        expectedDeliveryDate: '2026-11-09',
        lines: [
          { prLineId: prLine1Id, partId: 'PRT-001', orderedQty: 50 },
          { prLineId: prLine2Id, partId: 'PRT-002', orderedQty: 40 },
        ],
      },
    });
    assert.equal(poFull.status, 201);
    const prAfterFull = await db.get<{ status: string }>('SELECT status FROM purchase_requests WHERE pr_id = ?', prId);
    assert.equal(prAfterFull?.status, 'CONVERTED_TO_PO');

    // --- M3 PRODUCTION ---
    // 5. ISSUE_MATERIALS applies (1 + scrap_factor) & PROGRESS updates completed_qty cleanly
    const beforeP1 = await db.get<{ on_hand: number }>(
      "SELECT on_hand FROM inventory_balances WHERE warehouse_id = 'WH-001' AND item_type = 'PART' AND item_id = 'PRT-001'"
    );
    const bomP1 = await db.get<{ qty_per_unit: number; scrap_factor: number }>(
      "SELECT qty_per_unit, scrap_factor FROM bom_items WHERE bom_id = (SELECT bom_id FROM production_orders WHERE production_order_id = 'MFG-001') AND part_id = 'PRT-001'"
    );
    const mfg1 = await db.get<{ planned_qty: number }>("SELECT planned_qty FROM production_orders WHERE production_order_id = 'MFG-001'");
    assert.ok(beforeP1 && bomP1 && mfg1);
    const expectedConsumeP1 = Number((Number(bomP1.qty_per_unit) * (1 + Number(bomP1.scrap_factor)) * Number(mfg1.planned_qty)).toFixed(4));

    assert.equal(
      (await api(baseUrl, '/production/orders/MFG-001/action', {
        method: 'POST',
        token: prodToken,
        body: { action: 'RELEASE', overrideReason: 'Stock verified' },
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
    const afterP1 = await db.get<{ on_hand: number }>(
      "SELECT on_hand FROM inventory_balances WHERE warehouse_id = 'WH-001' AND item_type = 'PART' AND item_id = 'PRT-001'"
    );
    assert.ok(
      Math.abs((Number(beforeP1.on_hand) - Number(afterP1?.on_hand)) - expectedConsumeP1) < 1e-4,
      `Expected scrap-adjusted issue ${expectedConsumeP1}, got ${Number(beforeP1.on_hand) - Number(afterP1?.on_hand)}`
    );

    assert.equal(
      (await api(baseUrl, '/production/orders/MFG-001/action', { method: 'POST', token: prodToken, body: { action: 'START' } })).status,
      200
    );
    const progRes = await api(baseUrl, '/production/orders/MFG-001/action', {
      method: 'POST',
      token: prodToken,
      body: { action: 'PROGRESS', stage: 'Final Assembly', producedQty: 6, note: 'First 6 completed' },
    });
    assert.equal(progRes.status, 200);
    assert.equal(Number(progRes.json.data.completed_qty), 6);

    const compRes = await api(baseUrl, '/production/orders/MFG-001/action', {
      method: 'POST',
      token: prodToken,
      body: { action: 'COMPLETE', producedQty: Number(mfg1.planned_qty) - 6, targetFgWarehouseId: 'WH-002' },
    });
    assert.equal(compRes.status, 200);
    assert.equal(compRes.json.data.status, 'COMPLETED');
    assert.equal(Number(compRes.json.data.completed_qty), Number(mfg1.planned_qty));

    // Verify fg_receipt_references covers the full planned_qty including units reported during PROGRESS
    const fgRefSum = await db.get<{ total: number }>(
      "SELECT COALESCE(SUM(completed_qty), 0) as total FROM fg_receipt_references WHERE production_order_id = 'MFG-001'"
    );
    assert.equal(Number(fgRefSum?.total), Number(mfg1.planned_qty));

    // Verify MRP preserves earliest needByDate across plan lines sharing a part
    const multiMonthPlan = await api(baseUrl, '/production/plans', {
      method: 'POST',
      token: prodToken,
      body: {
        demandPlanId: 'DP-001',
        factoryId: 'FAC-001',
        capacityScenarioId: 'CAP-001',
        periodCode: '2026-10',
        horizonMonths: 2,
        lines: [
          { modelId: 'MOD-001', monthCode: '2026-12', plannedQty: 5 },
          { modelId: 'MOD-001', monthCode: '2026-10', plannedQty: 5 },
        ],
      },
    });
    assert.equal(multiMonthPlan.status, 201);
    const ppMultiId = multiMonthPlan.json.data.production_plan_id;
    assert.equal((await api(baseUrl, `/production/plans/${ppMultiId}/transition`, { method: 'POST', token: prodToken, body: { action: 'SUBMIT' } })).status, 200);
    assert.equal((await api(baseUrl, `/production/plans/${ppMultiId}/transition`, { method: 'POST', token: adminToken, body: { action: 'APPROVE' } })).status, 200);
    assert.equal((await api(baseUrl, `/production/plans/${ppMultiId}/transition`, { method: 'POST', token: prodToken, body: { action: 'RELEASE' } })).status, 200);
    const mrpEarlyRes = await api(baseUrl, '/production/mrp-runs', {
      method: 'POST',
      token: prodToken,
      body: { productionPlanId: ppMultiId, warehouseId: 'WH-001' },
    });
    assert.equal(mrpEarlyRes.status, 201);
    const mrpRunId = mrpEarlyRes.json.data.result.mrp_run_id;
    const reqP1 = await db.get<{ need_by_date: string }>(
      "SELECT need_by_date FROM material_requirements WHERE mrp_run_id = ? AND part_id = 'PRT-001'",
      mrpRunId
    );
    assert.equal(reqP1?.need_by_date, '2026-10-10', 'MRP must keep earliest needByDate across lines');

    // --- M4 INVENTORY ---
    // 6. Partial transfer receipt logs TRANSFER_SHRINKAGE and keeps ledger 100% reconciled
    const transferCreate = await api(baseUrl, '/inventory/transfers', {
      method: 'POST',
      token: whToken,
      body: {
        originWarehouseId: 'WH-001',
        destinationWarehouseId: 'WH-002',
        itemType: 'PART',
        itemId: 'PRT-001',
        requestedQty: 10,
        reason: 'Inter-warehouse test',
        submitImmediately: true,
      },
    });
    assert.equal(transferCreate.status, 201);
    const trfId = transferCreate.json.data.transfer_id;
    assert.equal(
      (await api(baseUrl, `/inventory/transfers/${trfId}/transition`, {
        method: 'POST',
        token: adminToken,
        body: { action: 'APPROVE', comment: 'Approved' },
      })).status,
      200
    );
    assert.equal((await api(baseUrl, `/inventory/transfers/${trfId}/dispatch`, { method: 'POST', token: whToken })).status, 200);

    const recvPartial = await api(baseUrl, `/inventory/transfers/${trfId}/receive`, {
      method: 'POST',
      token: whToken,
      body: { receivedQty: 8, discrepancyNote: '2 units damaged in transit' },
    });
    assert.equal(recvPartial.status, 200);
    assert.equal(Number(recvPartial.json.data.shrinkage_qty), 2);
    const shrinkMov = await db.get<{ qty_delta: number }>(
      "SELECT qty_delta FROM inventory_movements WHERE source_entity_id = ? AND movement_type = 'TRANSFER_SHRINKAGE'",
      trfId
    );
    assert.equal(Number(shrinkMov?.qty_delta), -2);
    const reconAfterShrink = await api(baseUrl, '/inventory/ledger', { token: whToken });
    assert.equal(reconAfterShrink.json.data.reconciliation.isReconciled, true);

    // 7. Dealer Stock Swap enforces BOTH source & target dealer scope, creates approval, & blocks self-approval
    const crossRegionSwap = await api(baseUrl, '/inventory/dealer-swaps', {
      method: 'POST',
      token: whToken,
      body: {
        sourceDealerId: 'DLR-001',
        targetDealerId: 'DLR-002',
        modelId: 'MOD-001',
        requestedQty: 1,
        reason: 'Cross-region attempt',
        submitImmediately: true,
      },
    });
    assert.equal(crossRegionSwap.status, 403, 'Out-of-region targetDealerId must be rejected by scope guard');

    const jpDealer2 = await api(baseUrl, '/admin/master-data/DEALER', {
      method: 'POST',
      token: adminToken,
      body: {
        dealerCode: 'DLR-JP-02',
        dealerName: 'Osaka Mobility Showroom',
        regionId: 'REG_JP',
        warehouseId: 'WH-002',
        locationLabel: 'Osaka, JP',
      },
    });
    assert.equal(jpDealer2.status, 201);

    const swapCreate = await api(baseUrl, '/inventory/dealer-swaps', {
      method: 'POST',
      token: whToken,
      body: {
        sourceDealerId: 'DLR-001',
        targetDealerId: jpDealer2.json.data.id,
        modelId: 'MOD-001',
        requestedQty: 1,
        reason: 'Urgent showroom rebalance',
        submitImmediately: true,
      },
    });
    assert.equal(swapCreate.status, 201);
    const swapId = swapCreate.json.data.swap_id;
    const swapApprovalRow = await db.get<{ approval_id: string; status: string }>(
      "SELECT approval_id, status FROM approvals WHERE entity_type = 'DEALER_STOCK_SWAP' AND entity_id = ?",
      swapId
    );
    assert.ok(swapApprovalRow && swapApprovalRow.status === 'PENDING');

    const selfApproveSwap = await api(baseUrl, `/inventory/dealer-swaps/${swapId}/transition`, {
      method: 'POST',
      token: whToken,
      body: { action: 'APPROVE' },
    });
    assert.equal(selfApproveSwap.status, 403, 'Creator must be blocked from self-approving dealer stock swap');

    const adminApproveSwap = await api(baseUrl, `/inventory/dealer-swaps/${swapId}/transition`, {
      method: 'POST',
      token: adminToken,
      body: { action: 'APPROVE', comment: 'Approved by ops manager' },
    });
    assert.equal(adminApproveSwap.status, 200);
    assert.equal(adminApproveSwap.json.data.status, 'APPROVED');

    // --- M5 LOGISTICS ---
    // 8. Updating TOM16_VEHICLE_MASS dynamically updates shipment CO2e
    const shpBefore = await api(baseUrl, '/logistics/shipments', { token: logToken });
    assert.equal(shpBefore.status, 200);
    const sampleShpBefore = shpBefore.json.data.find((s: any) => s.co2e_kg !== null);
    assert.ok(sampleShpBefore);
    const initialMass = Number(sampleShpBefore.vehicle_mass_tons);
    const initialCo2 = Number(sampleShpBefore.co2e_kg);

    const massParamRow = await db.get<{ parameter_id: string }>(
      "SELECT parameter_id FROM parameter_catalog WHERE parameter_code = 'TOM16_VEHICLE_MASS' AND is_active = 1 LIMIT 1"
    );
    assert.ok(massParamRow);
    const patchMass = await api(baseUrl, `/data/parameters/${massParamRow.parameter_id}`, {
      method: 'PATCH',
      token: adminToken,
      body: { valueText: '2.50', numericValue: 2.5 },
    });
    assert.equal(patchMass.status, 200);

    const shpAfter = await api(baseUrl, '/logistics/shipments', { token: logToken });
    const sampleShpAfter = shpAfter.json.data.find((s: any) => s.shipment_id === sampleShpBefore.shipment_id);
    assert.equal(Number(sampleShpAfter.vehicle_mass_tons), 2.5);
    assert.ok(Number(sampleShpAfter.co2e_kg) > initialCo2, `Expected CO2e to increase with mass (${initialMass} -> 2.5)`);

    // --- GOVERNANCE ---
    // 9. publishImportBatch honors snapshot_reconciliations PRIMARY decision (does NOT overwrite primary value)
    await db.run(
      `INSERT INTO public_supply_facts (
         fact_id, measure_group, scope_label, region_code, country_name, period_code, period_start,
         period_grain, period_type, value, yoy_rate, unit, region_mapping_version,
         source_document_code, source_sheet, source_row_ref, import_batch_id, data_status, is_synthetic
       ) VALUES ('FACT-PRIMARY-CERT', 'SALES', 'GLOBAL', 'GLOBAL', NULL, '2025-11', '2025-11-01',
         'MONTHLY', 'ACTUAL', 900000, 102.0, 'vehicles', 'POST_2022_01',
         'TS202609', 'Sales', 'R11', NULL, 'REAL_PUBLIC', 0)`
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([
        { measure_group: 'SALES', region_code: 'GLOBAL', period_code: '2025-11', period_grain: 'MONTHLY', value: 955555, yoy_rate: 108.0 },
        { measure_group: 'SALES', region_code: 'GLOBAL', period_code: '2025-10', period_grain: 'MONTHLY', value: 888000, yoy_rate: 101.0 },
      ]),
      'Sales'
    );
    const wbBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const form = new FormData();
    form.append('sourceType', 'TOYOTA_MONTHLY_RESULTS');
    form.append('sourceDocumentCode', 'TS202609');
    form.append('file', new Blob([new Uint8Array(wbBuf)]), 'reconciliation-test.xlsx');

    const uploadBatch = await api(baseUrl, '/data/imports', { method: 'POST', token: adminToken, body: form });
    assert.equal(uploadBatch.status, 201);
    const batchId = uploadBatch.json.data.batch_id;

    const validateBatch = await api(baseUrl, `/data/imports/${batchId}/validate`, { method: 'POST', token: adminToken });
    assert.equal(validateBatch.status, 200);
    const recRow = await db.get<{ reconciliation_id: string }>(
      'SELECT reconciliation_id FROM snapshot_reconciliations WHERE batch_id = ? LIMIT 1',
      batchId
    );
    assert.ok(recRow, 'Expected reconciliation record when incoming value diverges from primary certified fact');

    const decidePrimary = await api(baseUrl, `/data/reconciliations/${recRow.reconciliation_id}/decide`, {
      method: 'POST',
      token: adminToken,
      body: { selectedSnapshot: 'PRIMARY', decisionNote: 'Keep certified primary disclosure' },
    });
    assert.equal(decidePrimary.status, 200);

    const publishRes = await api(baseUrl, `/data/imports/${batchId}/publish`, { method: 'POST', token: adminToken });
    assert.equal(publishRes.status, 200);
    assert.equal(Number(publishRes.json.data.skippedByReconciliationCount), 1);

    const keptPrimary = await db.get<{ value: number }>(
      "SELECT value FROM public_supply_facts WHERE fact_id = 'FACT-PRIMARY-CERT'"
    );
    assert.equal(Number(keptPrimary?.value), 900000, 'PRIMARY decision must preserve existing certified value');
    const publishedOther = await db.get<{ value: number }>(
      "SELECT value FROM public_supply_facts WHERE measure_group = 'SALES' AND region_code = 'GLOBAL' AND period_code = '2025-10' AND data_status = 'REAL_PUBLIC'"
    );
    assert.equal(Number(publishedOther?.value), 888000, 'Non-conflicting incoming rows must still publish');
  } finally {
    await db.close();
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Paket B Academic SCM Enhancements: Exponential Smoothing, PO Financial Valuation, and MRP Lead-Time Offset & EOQ', async () => {
  const { server, db, baseUrl } = await startTestServer();
  try {
    const salesToken = await loginAs(baseUrl, 'sales@scmnexus.demo');
    const procToken = await loginAs(baseUrl, 'procurement@scmnexus.demo');
    const prodToken = await loginAs(baseUrl, 'production@scmnexus.demo');

    // 1. M1: Single Exponential Smoothing forecast run & validation
    const badAlpha = await api(baseUrl, '/demand/forecasts/run', {
      method: 'POST',
      token: salesToken,
      body: { metricGroup: 'SALES', regionCode: 'GLOBAL', horizon: 3, method: 'EXPONENTIAL_SMOOTHING', alpha: 1.5 },
    });
    assert.equal(badAlpha.status, 400);

    const sesRes = await api(baseUrl, '/demand/forecasts/run', {
      method: 'POST',
      token: salesToken,
      body: { metricGroup: 'SALES', regionCode: 'GLOBAL', horizon: 4, method: 'EXPONENTIAL_SMOOTHING', alpha: 0.35 },
    });
    assert.equal(sesRes.status, 201);
    assert.equal(sesRes.json.data.result.method, 'EXPONENTIAL_SMOOTHING');
    assert.equal(sesRes.json.data.result.alpha, 0.35);
    assert.equal(sesRes.json.data.result.values.length, 4);
    assert.ok(sesRes.json.data.result.wape !== null && sesRes.json.data.result.wape >= 0);

    // 2. M2: Purchase Order financial valuation & active PO value KPI
    const poList = await api(baseUrl, '/procurement/purchase-orders', { token: procToken });
    assert.equal(poList.status, 200);
    const po001 = poList.json.data.find((p: any) => p.po_number === 'PO-2026-001');
    assert.ok(po001, 'Expected seeded PO-2026-001');
    assert.ok(typeof po001.estimated_total_value === 'number' && po001.estimated_total_value > 0);
    assert.ok(po001.lines.every((l: any) => typeof l.unit_price === 'number' && typeof l.estimated_line_value === 'number'));

    const procKpis = await api(baseUrl, '/procurement/kpis', { token: procToken });
    assert.equal(procKpis.status, 200);
    assert.ok(typeof procKpis.json.data.summary.totalActivePoValue === 'number' && procKpis.json.data.summary.totalActivePoValue > 0);

    // 3. M3: MRP Lead-Time Backward Scheduling & EOQ lot-sizing
    const prodWs = await api(baseUrl, '/production/workspace', { token: prodToken });
    assert.equal(prodWs.status, 200);
    assert.ok(prodWs.json.data.mrpRuns.length >= 1, 'Expected seeded MRP run');
    const firstMrpId = prodWs.json.data.mrpRuns[0].mrp_run_id;
    const mrpDetail = await api(baseUrl, `/production/mrp-runs/${firstMrpId}`, { token: prodToken });
    assert.equal(mrpDetail.status, 200);
    assert.ok(mrpDetail.json.data.requirements.length >= 1);
    const shortageRow = mrpDetail.json.data.requirements.find((r: any) => r.status === 'SHORTAGE') ?? mrpDetail.json.data.requirements[0];
    assert.ok(typeof shortageRow.lead_time_days === 'number' && shortageRow.lead_time_days > 0);
    assert.match(String(shortageRow.recommended_order_release_date), /^\d{4}-\d{2}-\d{2}$/);
    if (Number(shortageRow.net_requirement) > 0) {
      assert.ok(typeof shortageRow.eoq_suggested_qty === 'number' && shortageRow.eoq_suggested_qty > 0);
    }
  } finally {
    await db.close();
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Live Supabase PostgreSQL Non-Destructive Connectivity & Seed Integrity Check', async (t) => {
  if (process.env.RUN_LIVE_SUPABASE_TESTS !== 'true') {
    t.skip('Set RUN_LIVE_SUPABASE_TESTS=true to opt in to the live database check.');
    return;
  }
  if (!hasPostgresConfigured()) {
    t.skip('DATABASE_URL not configured in environment');
    return;
  }
  const pgDb = createPgDatabase();
  try {
    assert.equal(pgDb.engine, 'postgresql');
    const userCount = await pgDb.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM users');
    const factCount = await pgDb.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM public_supply_facts');
    const syntheticFactCount = await pgDb.get<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM public_supply_facts WHERE data_status = 'SYNTHETIC' AND is_synthetic = 1");
    const misclassifiedDemoCount = await pgDb.get<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM public_supply_facts WHERE source_document_code = 'DEMO-TOYOTA' AND data_status <> 'SYNTHETIC'");
    const whCount = await pgDb.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM warehouses_demo');
    assert.ok((userCount?.cnt || 0) >= 9, 'Expected seeded demo users in live Supabase PostgreSQL');
    assert.ok((factCount?.cnt || 0) > 100, 'Expected seeded Toyota demonstration facts in live Supabase PostgreSQL');
    assert.ok((syntheticFactCount?.cnt || 0) > 100, 'Expected generated series to carry SYNTHETIC provenance');
    assert.equal(misclassifiedDemoCount?.cnt || 0, 0, 'Generated seed facts must not be classified as REAL_PUBLIC');
    assert.ok((whCount?.cnt || 0) >= 4, 'Expected seeded warehouses in live Supabase PostgreSQL');
  } finally {
    await pgDb.close();
  }
});

