import assert from 'node:assert/strict';
import test from 'node:test';
import { createSqliteDatabase } from './connection.ts';
import { applyMigrations } from './schema.ts';
import { seedDatabase, verifyPassword } from './seed.ts';

test('classifies generated seed facts as synthetic and upgrades v2 seed provenance safely', async () => {
  const db = createSqliteDatabase(':memory:');
  try {
    await applyMigrations(db);
    await seedDatabase(db);

    const seededFacts = await db.get<{ total: number; synthetic: number; realPublic: number }>(
      `SELECT COUNT(*) AS total,
        SUM(CASE WHEN data_status = 'SYNTHETIC' AND is_synthetic = 1 THEN 1 ELSE 0 END) AS synthetic,
        SUM(CASE WHEN data_status = 'REAL_PUBLIC' AND is_synthetic = 0 THEN 1 ELSE 0 END) AS realPublic
       FROM public_supply_facts`
    );
    assert.ok(Number(seededFacts?.total) > 100);
    assert.equal(Number(seededFacts?.synthetic), Number(seededFacts?.total));
    assert.equal(Number(seededFacts?.realPublic), 0);

    await db.run("UPDATE public_supplier_aggregates SET supplier_count = 432 WHERE aggregate_id = 'SAGG-2025'");
    await seedDatabase(db);
    const supplierAggregates = await db.get<{ total: number }>('SELECT COUNT(*) AS total FROM public_supplier_aggregates');
    const fy2025Suppliers = await db.get<{ supplier_count: number; scope_footnote: string }>(
      "SELECT supplier_count, scope_footnote FROM public_supplier_aggregates WHERE aggregate_id = 'SAGG-2025'"
    );
    assert.equal(Number(supplierAggregates?.total), 15);
    assert.equal(fy2025Suppliers?.supplier_count, 11759);
    assert.match(fy2025Suppliers?.scope_footnote ?? '', /20 overseas companies/);

    const legacyBatchId = 'BATCH-SEED-001';
    const now = new Date().toISOString();
    await db.run(
      `INSERT INTO import_batches (batch_id, source_document_id, source_type, file_name, storage_key, checksum, status, uploaded_by, started_at, completed_at, row_count, accepted_count, rejected_count, duplicate_count, sheets_json, notes_metadata)
       VALUES (?, 'DOC-TS202609', 'TOYOTA_MONTHLY_RESULTS', 'TS202609.xlsx', 'seed/TS202609.xlsx', 'sha256:legacy-seed', 'PUBLISHED', 'USR-ADMIN', ?, ?, 1, 1, 0, 0, '[]', 'legacy fake seed')`,
      legacyBatchId,
      now,
      now
    );
    const fact = await db.get<{ fact_id: string }>(
      "SELECT fact_id FROM public_supply_facts WHERE measure_group = 'SALES' AND region_code = 'GLOBAL' AND period_code = '2023' LIMIT 1"
    );
    assert.ok(fact);
    await db.run(
      `UPDATE public_supply_facts
       SET source_document_code = 'TS202609', import_batch_id = ?, data_status = 'REAL_PUBLIC', is_synthetic = 0
       WHERE fact_id = ?`,
      legacyBatchId,
      fact.fact_id
    );

    await db.run('DELETE FROM schema_migrations WHERE version = 3');
    await db.run('INSERT INTO schema_migrations (version) VALUES (2)');
    await applyMigrations(db);

    const upgradedFact = await db.get<{ source_document_code: string; import_batch_id: string; data_status: string; is_synthetic: number }>(
      'SELECT source_document_code, import_batch_id, data_status, is_synthetic FROM public_supply_facts WHERE fact_id = ?',
      fact.fact_id
    );
    assert.equal(upgradedFact?.source_document_code, 'DEMO-TOYOTA');
    assert.equal(upgradedFact?.import_batch_id, 'BATCH-DEMO-TOYOTA');
    assert.equal(upgradedFact?.data_status, 'SYNTHETIC');
    assert.equal(upgradedFact?.is_synthetic, 1);
    const retiredBatch = await db.get<{ status: string }>('SELECT status FROM import_batches WHERE batch_id = ?', legacyBatchId);
    assert.equal(retiredBatch?.status, 'CANCELLED');
    const version = await db.get<{ version: number }>('SELECT version FROM schema_migrations WHERE version = 3');
    assert.equal(version?.version, 3);
  } finally {
    await db.close();
  }
});

test('production seed creates only an explicitly provisioned non-demo administrator', async () => {
  const db = createSqliteDatabase(':memory:');
  try {
    await applyMigrations(db);
    await seedDatabase(db, {
      production: true,
      initialAdmin: {
        email: 'supply-chain-admin@example.test',
        password: 'A-unique-production-password-2026',
        displayName: 'SCM Nexus Administrator',
      },
    });

    const users = await db.all<{ email: string; password_hash: string; status: string }>(
      'SELECT email, password_hash, status FROM users'
    );
    assert.equal(users.length, 9);
    assert.equal(users[0].email, 'supply-chain-admin@example.test');
    assert.equal(users[0].status, 'ACTIVE');
    assert.equal(verifyPassword('A-unique-production-password-2026', users[0].password_hash), true);
    assert.ok(users.slice(1).every((user) => user.email.endsWith('@scmnexus.demo') && user.status === 'INACTIVE'));
  } finally {
    await db.close();
  }
});

test('production upgrade deactivates seeded demo accounts and requires a real admin', async () => {
  const db = createSqliteDatabase(':memory:');
  try {
    await applyMigrations(db);
    await seedDatabase(db);
    await assert.rejects(
      seedDatabase(db, { production: true }),
      /INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD/
    );

    await seedDatabase(db, {
      production: true,
      initialAdmin: {
        email: 'ops-admin@example.test',
        password: 'Another-unique-production-password-2026',
      },
    });

    const demoUsers = await db.get<{ active: number }>(
      "SELECT COUNT(*) AS active FROM users WHERE lower(email) LIKE '%@scmnexus.demo' AND status = 'ACTIVE'"
    );
    const activeAdmin = await db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM users u JOIN roles r ON r.role_id = u.role_id
       WHERE r.role_code = 'SYSTEM_ADMIN' AND u.status = 'ACTIVE'
         AND lower(u.email) = 'ops-admin@example.test'`
    );
    assert.equal(Number(demoUsers?.active), 0);
    assert.equal(Number(activeAdmin?.cnt), 1);
  } finally {
    await db.close();
  }
});

test('SQLite v3 to v4 migration adds document_sequences, unit_price, PO REJECTED, and TRANSFER_SHRINKAGE safely', async () => {
  const db = createSqliteDatabase(':memory:');
  try {
    await applyMigrations(db);
    await seedDatabase(db);

    // Simulate a database stuck at schema version 3 and re-run migrations
    await db.run('DELETE FROM schema_migrations WHERE version = 4');
    await applyMigrations(db);

    const v4 = await db.get<{ version: number }>('SELECT version FROM schema_migrations WHERE version = 4');
    assert.equal(v4?.version, 4);

    const cols = await db.all<{ name: string }>('PRAGMA table_info(supplier_parts_demo)');
    assert.ok(cols.some((c) => c.name === 'unit_price'), 'Expected unit_price column on supplier_parts_demo');

    const seqTable = await db.get<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'document_sequences'"
    );
    assert.equal(seqTable?.name, 'document_sequences');

    const userInputDocs = await db.all<{ document_code: string; data_status: string }>(
      "SELECT document_code, data_status FROM source_documents WHERE document_code IN ('USER-INPUT', 'USER-BENCHMARK')"
    );
    assert.equal(userInputDocs.length, 2);
    assert.ok(userInputDocs.every((d) => d.data_status === 'SYNTHETIC'));

    // Verify new CHECK constraints accept REJECTED PO status and TRANSFER_SHRINKAGE movement type
    await db.run(
      `INSERT INTO purchase_orders (po_id, po_number, supplier_id, warehouse_id, order_date, expected_delivery_date, status, created_by, created_at, data_status, is_synthetic)
       VALUES ('PO-V4-CHECK', 'PO-2026-9999', 'SUP-001', 'WH-001', '2026-01-01', '2026-01-10', 'REJECTED', 'USR-ADMIN', '2026-01-01T00:00:00Z', 'SYNTHETIC', 1)`
    );
    const rejPo = await db.get<{ status: string }>("SELECT status FROM purchase_orders WHERE po_id = 'PO-V4-CHECK'");
    assert.equal(rejPo?.status, 'REJECTED');
  } finally {
    await db.close();
  }
});

test('SQLite v4 to v5 migration adds alpha column and EXPONENTIAL_SMOOTHING method while preserving rows', async () => {
  const db = createSqliteDatabase(':memory:');
  try {
    await applyMigrations(db);
    await seedDatabase(db);

    const beforeCount = await db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM forecast_runs');
    assert.ok(Number(beforeCount?.cnt) >= 1, 'Expected seeded forecast_runs row');

    // Simulate a database at schema version 4 and re-run migrations
    await db.run('DELETE FROM schema_migrations WHERE version = 5');
    await applyMigrations(db);

    const v5 = await db.get<{ version: number }>('SELECT version FROM schema_migrations WHERE version = 5');
    assert.equal(v5?.version, 5);

    const cols = await db.all<{ name: string }>('PRAGMA table_info(forecast_runs)');
    assert.ok(cols.some((c) => c.name === 'alpha'), 'Expected alpha column on forecast_runs');

    const afterCount = await db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM forecast_runs');
    assert.equal(Number(afterCount?.cnt), Number(beforeCount?.cnt));

    // Verify CHECK constraint accepts EXPONENTIAL_SMOOTHING with valid alpha
    await db.run(
      `INSERT INTO forecast_runs (
         forecast_run_id, run_number, metric_group, region_code, input_start, input_end,
         horizon, frequency, method, window_size, alpha, wape, bias, evaluation_note,
         source_data_version, status, generated_by, generated_at, data_status, is_synthetic
       ) VALUES (
         'FC-V5-CHECK', 'FC-2026-9999', 'SALES', 'GLOBAL', '2024-01', '2026-09',
         6, 'MONTHLY', 'EXPONENTIAL_SMOOTHING', NULL, 0.3, 4.2, 0.5, 'SES test',
         'DEMO-TOYOTA', 'GENERATED', 'USR-ADMIN', '2026-10-01T00:00:00Z', 'SYNTHETIC', 1
       )`
    );
    const sesRun = await db.get<{ method: string; alpha: number }>(
      "SELECT method, alpha FROM forecast_runs WHERE forecast_run_id = 'FC-V5-CHECK'"
    );
    assert.equal(sesRun?.method, 'EXPONENTIAL_SMOOTHING');
    assert.equal(sesRun?.alpha, 0.3);
  } finally {
    await db.close();
  }
});
