import type { DbClient } from './adapter.ts';
import { runPostgresMigrations } from './pgPool.ts';

export const SCHEMA_VERSION = 2;

async function hasColumn(db: DbClient, table: string, column: string): Promise<boolean> {
  const cols = await db.all<{ name: string }>(`PRAGMA table_info(${table})`);
  return cols.some((c) => c.name === column);
}

export async function applyMigrations(db: DbClient): Promise<void> {
  if (db.engine === 'postgresql') {
    await runPostgresMigrations();
    return;
  }

  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const appliedV2 = await db.get<{ version: number }>('SELECT version FROM schema_migrations WHERE version = 2');
  if (appliedV2) {
    return;
  }

  const appliedV1 = await db.get<{ version: number }>('SELECT version FROM schema_migrations WHERE version = 1');

  if (appliedV1) {
    await db.exec('PRAGMA foreign_keys = OFF;');
    try {
      await db.exec('BEGIN IMMEDIATE;');
      if (!(await hasColumn(db, 'demand_plans', 'parent_plan_id'))) {
        await db.exec('ALTER TABLE demand_plans ADD COLUMN parent_plan_id TEXT NULL;');
      }
      if (!(await hasColumn(db, 'production_orders', 'materials_issued_at'))) {
        await db.exec('ALTER TABLE production_orders ADD COLUMN materials_issued_at TEXT NULL;');
        await db.exec('ALTER TABLE production_orders ADD COLUMN materials_issued_warehouse_id TEXT NULL;');
      }
      if (!(await hasColumn(db, 'stock_transfers', 'approved_at'))) {
        await db.exec('ALTER TABLE stock_transfers ADD COLUMN approved_at TEXT NULL;');
      }
      if (!(await hasColumn(db, 'allocation_plans', 'approved_at'))) {
        await db.exec('ALTER TABLE allocation_plans ADD COLUMN approved_at TEXT NULL;');
      }
      if (!(await hasColumn(db, 'background_jobs', 'attempts'))) {
        await db.exec('ALTER TABLE background_jobs ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;');
        await db.exec('ALTER TABLE background_jobs ADD COLUMN max_attempts INTEGER NOT NULL DEFAULT 3;');
        await db.exec('ALTER TABLE background_jobs ADD COLUMN progress_pct INTEGER NOT NULL DEFAULT 0;');
        await db.exec('ALTER TABLE background_jobs ADD COLUMN progress_message TEXT NULL;');
        await db.exec('ALTER TABLE background_jobs ADD COLUMN heartbeat_at TEXT NULL;');
        await db.exec('ALTER TABLE background_jobs ADD COLUMN dead_lettered_at TEXT NULL;');
        await db.exec('ALTER TABLE background_jobs ADD COLUMN payload_json TEXT NULL;');
      }

      // Rebuild tables whose CHECK constraints expanded in v2
      await db.exec(`
        CREATE TABLE demand_plans_v2 (
          demand_plan_id TEXT PRIMARY KEY,
          plan_number TEXT NOT NULL UNIQUE,
          plan_name TEXT NOT NULL,
          period_code TEXT NOT NULL,
          region_id TEXT NOT NULL REFERENCES regions(region_id),
          forecast_run_id TEXT NULL REFERENCES forecast_runs(forecast_run_id),
          version INTEGER NOT NULL DEFAULT 1,
          status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'UNDER_REVIEW', 'APPROVED', 'RELEASED_TO_PRODUCTION', 'REJECTED', 'REVISED', 'CANCELLED')),
          revision_reason TEXT NULL,
          parent_plan_id TEXT NULL,
          created_by TEXT NOT NULL REFERENCES users(user_id),
          created_at TEXT NOT NULL,
          approved_by TEXT NULL REFERENCES users(user_id),
          approved_at TEXT NULL,
          released_by TEXT NULL REFERENCES users(user_id),
          released_at TEXT NULL,
          data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
          is_synthetic INTEGER NOT NULL DEFAULT 1
        );
        INSERT INTO demand_plans_v2 SELECT demand_plan_id, plan_number, plan_name, period_code, region_id, forecast_run_id, version, status, revision_reason, parent_plan_id, created_by, created_at, approved_by, approved_at, released_by, released_at, data_status, is_synthetic FROM demand_plans;
        DROP TABLE demand_plans;
        ALTER TABLE demand_plans_v2 RENAME TO demand_plans;

        CREATE TABLE stock_transfers_v2 (
          transfer_id TEXT PRIMARY KEY,
          transfer_number TEXT NOT NULL UNIQUE,
          origin_warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
          destination_warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
          item_type TEXT NOT NULL CHECK (item_type IN ('PART', 'FINISHED_GOOD')),
          item_id TEXT NOT NULL,
          requested_qty REAL NOT NULL CHECK (requested_qty > 0),
          dispatched_qty REAL NOT NULL DEFAULT 0,
          received_qty REAL NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'REQUESTED', 'APPROVED', 'IN_TRANSIT', 'RECEIVED', 'CANCELLED', 'REJECTED')),
          reason TEXT NOT NULL DEFAULT '',
          discrepancy_note TEXT NULL,
          requested_by TEXT NOT NULL REFERENCES users(user_id),
          approved_by TEXT NULL REFERENCES users(user_id),
          approved_at TEXT NULL,
          dispatched_at TEXT NULL,
          received_at TEXT NULL,
          created_at TEXT NOT NULL
        );
        INSERT INTO stock_transfers_v2 SELECT transfer_id, transfer_number, origin_warehouse_id, destination_warehouse_id, item_type, item_id, requested_qty, dispatched_qty, received_qty, status, reason, discrepancy_note, requested_by, approved_by, approved_at, dispatched_at, received_at, created_at FROM stock_transfers;
        DROP TABLE stock_transfers;
        ALTER TABLE stock_transfers_v2 RENAME TO stock_transfers;

        CREATE TABLE allocation_plans_v2 (
          allocation_id TEXT PRIMARY KEY,
          allocation_number TEXT NOT NULL UNIQUE,
          dealer_order_id TEXT NOT NULL REFERENCES dealer_orders_demo(dealer_order_id),
          warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
          model_id TEXT NOT NULL REFERENCES vehicle_models_demo(model_id),
          requested_qty REAL NOT NULL CHECK (requested_qty > 0),
          allocated_qty REAL NOT NULL CHECK (allocated_qty > 0),
          is_partial INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'RESERVED', 'SHIPPED', 'REJECTED', 'CANCELLED')),
          reservation_id TEXT NULL REFERENCES inventory_reservations(reservation_id),
          created_by TEXT NOT NULL REFERENCES users(user_id),
          approved_by TEXT NULL REFERENCES users(user_id),
          approved_at TEXT NULL,
          created_at TEXT NOT NULL,
          data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
          is_synthetic INTEGER NOT NULL DEFAULT 1
        );
        INSERT INTO allocation_plans_v2 SELECT allocation_id, allocation_number, dealer_order_id, warehouse_id, model_id, requested_qty, allocated_qty, is_partial, status, reservation_id, created_by, approved_by, approved_at, created_at, data_status, is_synthetic FROM allocation_plans;
        DROP TABLE allocation_plans;
        ALTER TABLE allocation_plans_v2 RENAME TO allocation_plans;

        CREATE TABLE background_jobs_v2 (
          job_id TEXT PRIMARY KEY,
          job_type TEXT NOT NULL,
          actor_id TEXT NOT NULL REFERENCES users(user_id),
          request_ref TEXT NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'DEAD_LETTER')),
          attempts INTEGER NOT NULL DEFAULT 0,
          max_attempts INTEGER NOT NULL DEFAULT 3,
          progress_pct INTEGER NOT NULL DEFAULT 0,
          progress_message TEXT NULL,
          heartbeat_at TEXT NULL,
          dead_lettered_at TEXT NULL,
          payload_json TEXT NULL,
          error_summary TEXT NULL,
          result_json TEXT NULL,
          created_at TEXT NOT NULL,
          started_at TEXT NULL,
          completed_at TEXT NULL
        );
        INSERT INTO background_jobs_v2 SELECT job_id, job_type, actor_id, request_ref, status, attempts, max_attempts, progress_pct, progress_message, heartbeat_at, dead_lettered_at, payload_json, error_summary, result_json, created_at, started_at, completed_at FROM background_jobs;
        DROP TABLE background_jobs;
        ALTER TABLE background_jobs_v2 RENAME TO background_jobs;

        CREATE TABLE IF NOT EXISTS attachments (
          attachment_id TEXT PRIMARY KEY,
          entity_type TEXT NOT NULL,
          entity_id TEXT NOT NULL,
          file_name TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0),
          checksum_sha256 TEXT NOT NULL,
          storage_backend TEXT NOT NULL CHECK (storage_backend IN ('LOCAL_PRIVATE', 'SUPABASE_PRIVATE')),
          storage_key TEXT NOT NULL,
          uploaded_by TEXT NOT NULL REFERENCES users(user_id),
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS production_order_material_issues (
          issue_record_id TEXT PRIMARY KEY,
          production_order_id TEXT NOT NULL UNIQUE REFERENCES production_orders(production_order_id) ON DELETE CASCADE,
          warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
          issued_by TEXT NOT NULL REFERENCES users(user_id),
          issued_at TEXT NOT NULL,
          movement_ids_json TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS dealer_stock_swaps (
          swap_id TEXT PRIMARY KEY,
          swap_number TEXT NOT NULL UNIQUE,
          source_dealer_id TEXT NOT NULL REFERENCES dealers_demo(dealer_id),
          target_dealer_id TEXT NOT NULL REFERENCES dealers_demo(dealer_id),
          source_warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
          target_warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
          model_id TEXT NOT NULL REFERENCES vehicle_models_demo(model_id),
          requested_qty REAL NOT NULL CHECK (requested_qty > 0),
          status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PROPOSED', 'APPROVED', 'IN_TRANSIT', 'COMPLETED', 'REJECTED', 'CANCELLED')),
          transfer_id TEXT NULL REFERENCES stock_transfers(transfer_id),
          reason TEXT NOT NULL DEFAULT '',
          proposed_by TEXT NOT NULL REFERENCES users(user_id),
          approved_by TEXT NULL REFERENCES users(user_id),
          created_at TEXT NOT NULL,
          approved_at TEXT NULL,
          completed_at TEXT NULL,
          data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
          is_synthetic INTEGER NOT NULL DEFAULT 1
        );

        CREATE INDEX IF NOT EXISTS idx_attachments_entity ON attachments(entity_type, entity_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_dealer_swaps_status ON dealer_stock_swaps(status, created_at);
        INSERT INTO schema_migrations (version) VALUES (2);
      `);
      await db.exec('COMMIT;');
    } catch (err) {
      try {
        await db.exec('ROLLBACK;');
      } catch {
        // ignore rollback error
      }
      throw err;
    } finally {
      await db.exec('PRAGMA foreign_keys = ON;');
    }
    return;
  }

  await db.exec(`
    -- =========================================================================
    -- D1: Identity, Roles, Permissions & Sessions
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS roles (
      role_id TEXT PRIMARY KEY,
      role_code TEXT NOT NULL UNIQUE,
      role_name TEXT NOT NULL,
      description TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
    );

    CREATE TABLE IF NOT EXISTS permissions (
      permission_id TEXT PRIMARY KEY,
      permission_code TEXT NOT NULL UNIQUE,
      resource TEXT NOT NULL,
      action TEXT NOT NULL,
      description TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS role_permissions (
      role_id TEXT NOT NULL REFERENCES roles(role_id) ON DELETE CASCADE,
      permission_id TEXT NOT NULL REFERENCES permissions(permission_id) ON DELETE CASCADE,
      PRIMARY KEY (role_id, permission_id)
    );

    CREATE TABLE IF NOT EXISTS users (
      user_id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      role_id TEXT NOT NULL REFERENCES roles(role_id),
      supplier_id TEXT NULL,
      region_scope TEXT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      session_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      issued_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      token_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS login_rate_limits (
      key TEXT PRIMARY KEY,
      attempts INTEGER NOT NULL DEFAULT 0,
      window_start TEXT NOT NULL,
      locked_until TEXT NULL
    );

    -- =========================================================================
    -- D2: Source Governance, Import Staging, Quality & Lineage
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS source_documents (
      source_document_id TEXT PRIMARY KEY,
      document_code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      file_name TEXT NOT NULL,
      source_type TEXT NOT NULL,
      publication_period TEXT NOT NULL,
      business_scope TEXT NOT NULL,
      data_status TEXT NOT NULL CHECK (data_status IN ('REAL_PUBLIC', 'CASE_REFERENCE', 'SYNTHETIC', 'INDUSTRY_CONTEXT')),
      notes TEXT NOT NULL DEFAULT '',
      checksum TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS import_batches (
      batch_id TEXT PRIMARY KEY,
      source_document_id TEXT REFERENCES source_documents(source_document_id),
      source_type TEXT NOT NULL,
      file_name TEXT NOT NULL,
      storage_key TEXT NOT NULL,
      checksum TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('STAGED', 'VALIDATED', 'VALIDATION_FAILED', 'PUBLISHED', 'CANCELLED')),
      uploaded_by TEXT NOT NULL REFERENCES users(user_id),
      started_at TEXT NOT NULL,
      completed_at TEXT NULL,
      row_count INTEGER NOT NULL DEFAULT 0,
      accepted_count INTEGER NOT NULL DEFAULT 0,
      rejected_count INTEGER NOT NULL DEFAULT 0,
      duplicate_count INTEGER NOT NULL DEFAULT 0,
      sheets_json TEXT NOT NULL DEFAULT '[]',
      notes_metadata TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS import_rows (
      import_row_id TEXT PRIMARY KEY,
      batch_id TEXT NOT NULL REFERENCES import_batches(batch_id) ON DELETE CASCADE,
      sheet_name TEXT NOT NULL,
      source_row INTEGER NOT NULL,
      raw_payload_json TEXT NOT NULL,
      normalized_payload_json TEXT NULL,
      validation_status TEXT NOT NULL CHECK (validation_status IN ('PENDING', 'ACCEPTED', 'REJECTED', 'DUPLICATE_SKIPPED'))
    );

    CREATE TABLE IF NOT EXISTS data_quality_issues (
      issue_id TEXT PRIMARY KEY,
      batch_id TEXT NOT NULL REFERENCES import_batches(batch_id) ON DELETE CASCADE,
      row_reference TEXT NOT NULL,
      field_name TEXT NOT NULL,
      issue_code TEXT NOT NULL,
      severity TEXT NOT NULL CHECK (severity IN ('ERROR', 'WARNING')),
      message TEXT NOT NULL,
      resolution_status TEXT NOT NULL DEFAULT 'OPEN' CHECK (resolution_status IN ('OPEN', 'RESOLVED', 'ACCEPTED_EXCEPTION')),
      resolution_note TEXT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS data_lineage (
      lineage_id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      source_document_id TEXT REFERENCES source_documents(source_document_id),
      source_document_code TEXT NULL,
      source_file TEXT NULL,
      source_sheet_or_page TEXT NULL,
      source_row_reference TEXT NULL,
      source_column_reference TEXT NULL,
      source_period TEXT NULL,
      period_grain TEXT NULL,
      period_type TEXT NULL,
      unit TEXT NULL,
      import_batch_id TEXT REFERENCES import_batches(batch_id),
      region_mapping_version TEXT NULL,
      data_status TEXT NOT NULL CHECK (data_status IN ('REAL_PUBLIC', 'CASE_REFERENCE', 'SYNTHETIC', 'INDUSTRY_CONTEXT')),
      is_synthetic INTEGER NOT NULL DEFAULT 0 CHECK (is_synthetic IN (0, 1)),
      created_by TEXT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS snapshot_reconciliations (
      reconciliation_id TEXT PRIMARY KEY,
      batch_id TEXT NOT NULL REFERENCES import_batches(batch_id),
      comparison_snapshot_code TEXT NOT NULL,
      natural_key TEXT NOT NULL,
      primary_value REAL NULL,
      comparison_value REAL NULL,
      variance REAL NULL,
      selected_snapshot TEXT NOT NULL,
      decision_note TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- =========================================================================
    -- D5: Master Data & Parameter Catalog
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS regions (
      region_id TEXT PRIMARY KEY,
      region_code TEXT NOT NULL UNIQUE,
      region_name TEXT NOT NULL,
      mapping_version TEXT NOT NULL DEFAULT 'POST_2022_01',
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS countries (
      country_id TEXT PRIMARY KEY,
      country_code TEXT NOT NULL UNIQUE,
      country_name TEXT NOT NULL,
      region_id TEXT NOT NULL REFERENCES regions(region_id),
      mapping_version TEXT NOT NULL DEFAULT 'POST_2022_01'
    );

    CREATE TABLE IF NOT EXISTS region_mapping_versions (
      mapping_version_id TEXT PRIMARY KEY,
      version_code TEXT NOT NULL UNIQUE,
      effective_from TEXT NOT NULL,
      effective_to TEXT NULL,
      source_note TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS factories (
      factory_id TEXT PRIMARY KEY,
      factory_code TEXT NOT NULL UNIQUE,
      factory_name TEXT NOT NULL,
      region_id TEXT NOT NULL REFERENCES regions(region_id),
      location_label TEXT NOT NULL,
      process_scope TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS vehicle_models_demo (
      model_id TEXT PRIMARY KEY,
      model_code TEXT NOT NULL UNIQUE,
      model_name TEXT NOT NULL,
      variant_code TEXT NOT NULL,
      category_name TEXT NOT NULL,
      abc_class TEXT NOT NULL DEFAULT 'A',
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS parts_demo (
      part_id TEXT PRIMARY KEY,
      part_code TEXT NOT NULL UNIQUE,
      part_name TEXT NOT NULL,
      category TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT 'units',
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS warehouses_demo (
      warehouse_id TEXT PRIMARY KEY,
      warehouse_code TEXT NOT NULL UNIQUE,
      warehouse_name TEXT NOT NULL,
      warehouse_type TEXT NOT NULL CHECK (warehouse_type IN ('RAW_MATERIAL', 'FINISHED_GOODS', 'DEALER', 'MIXED')),
      region_id TEXT NOT NULL REFERENCES regions(region_id),
      location_label TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS dealers_demo (
      dealer_id TEXT PRIMARY KEY,
      dealer_code TEXT NOT NULL UNIQUE,
      dealer_name TEXT NOT NULL,
      region_id TEXT NOT NULL REFERENCES regions(region_id),
      warehouse_id TEXT REFERENCES warehouses_demo(warehouse_id),
      location_label TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS suppliers_demo (
      supplier_id TEXT PRIMARY KEY,
      supplier_code TEXT NOT NULL UNIQUE,
      supplier_name TEXT NOT NULL,
      region_id TEXT NOT NULL REFERENCES regions(region_id),
      category TEXT NOT NULL,
      contact_name TEXT NOT NULL,
      contact_email TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS supplier_parts_demo (
      supplier_id TEXT NOT NULL REFERENCES suppliers_demo(supplier_id),
      part_id TEXT NOT NULL REFERENCES parts_demo(part_id),
      lead_time_days INTEGER NOT NULL DEFAULT 14 CHECK (lead_time_days >= 0),
      is_eligible INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (supplier_id, part_id)
    );

    CREATE TABLE IF NOT EXISTS carriers_demo (
      carrier_id TEXT PRIMARY KEY,
      carrier_code TEXT NOT NULL UNIQUE,
      carrier_name TEXT NOT NULL,
      supported_modes TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS parameter_catalog (
      parameter_id TEXT PRIMARY KEY,
      parameter_code TEXT NOT NULL,
      parameter_name TEXT NOT NULL,
      category TEXT NOT NULL,
      value_text TEXT NOT NULL,
      numeric_value REAL NULL,
      unit TEXT NOT NULL,
      market_scope TEXT NOT NULL,
      valid_from TEXT NOT NULL,
      valid_to TEXT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      source_reference TEXT NOT NULL,
      limitation_note TEXT NOT NULL,
      data_status TEXT NOT NULL CHECK (data_status IN ('CASE_REFERENCE', 'SYNTHETIC', 'REAL_PUBLIC', 'INDUSTRY_CONTEXT')),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- =========================================================================
    -- D3: Toyota Public Actuals & Aggregates (REAL_PUBLIC)
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS public_supply_facts (
      fact_id TEXT PRIMARY KEY,
      measure_group TEXT NOT NULL CHECK (measure_group IN ('SALES', 'LEXUS_SALES', 'ELECTRIFIED_SALES', 'PRODUCTION', 'EXPORTS')),
      scope_label TEXT NOT NULL,
      region_code TEXT NOT NULL,
      country_name TEXT NULL,
      period_code TEXT NOT NULL,
      period_start TEXT NOT NULL,
      period_grain TEXT NOT NULL CHECK (period_grain IN ('ANNUAL', 'MONTHLY')),
      period_type TEXT NOT NULL CHECK (period_type IN ('ACTUAL', 'YTD', 'COMPARISON_WINDOW')),
      value REAL NULL,
      yoy_rate REAL NULL,
      unit TEXT NOT NULL DEFAULT 'vehicles',
      region_mapping_version TEXT NOT NULL DEFAULT 'POST_2022_01',
      source_document_code TEXT NOT NULL,
      source_sheet TEXT NOT NULL,
      source_row_ref TEXT NOT NULL,
      import_batch_id TEXT REFERENCES import_batches(batch_id),
      data_status TEXT NOT NULL DEFAULT 'REAL_PUBLIC' CHECK (data_status = 'REAL_PUBLIC'),
      is_synthetic INTEGER NOT NULL DEFAULT 0 CHECK (is_synthetic = 0),
      UNIQUE (measure_group, scope_label, region_code, period_code, period_grain, period_type, source_document_code)
    );

    CREATE TABLE IF NOT EXISTS public_supplier_aggregates (
      aggregate_id TEXT PRIMARY KEY,
      fiscal_year TEXT NOT NULL,
      category TEXT NOT NULL,
      supplier_count INTEGER NOT NULL,
      scope_footnote TEXT NOT NULL,
      source_document_code TEXT NOT NULL,
      source_page TEXT NOT NULL,
      data_status TEXT NOT NULL DEFAULT 'REAL_PUBLIC' CHECK (data_status = 'REAL_PUBLIC'),
      UNIQUE (fiscal_year, category, source_document_code)
    );

    -- =========================================================================
    -- D4: Industry Benchmarks (OICA - INDUSTRY_CONTEXT, Isolated from D3)
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS industry_production_benchmarks (
      benchmark_id TEXT PRIMARY KEY,
      country_or_region TEXT NOT NULL,
      vehicle_category TEXT NOT NULL,
      period_label TEXT NOT NULL,
      ytd_value REAL NULL,
      variation_pct REAL NULL,
      unit TEXT NOT NULL DEFAULT 'vehicles',
      source_document_code TEXT NOT NULL,
      source_sheet TEXT NOT NULL DEFAULT 'TOTAL',
      source_row_ref TEXT NOT NULL,
      import_batch_id TEXT REFERENCES import_batches(batch_id),
      data_status TEXT NOT NULL DEFAULT 'INDUSTRY_CONTEXT' CHECK (data_status = 'INDUSTRY_CONTEXT'),
      is_synthetic INTEGER NOT NULL DEFAULT 0 CHECK (is_synthetic = 0),
      UNIQUE (country_or_region, vehicle_category, period_label, source_document_code)
    );

    -- =========================================================================
    -- D6: Demand Management
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS forecast_runs (
      forecast_run_id TEXT PRIMARY KEY,
      run_number TEXT NOT NULL UNIQUE,
      metric_group TEXT NOT NULL,
      region_code TEXT NOT NULL,
      input_start TEXT NOT NULL,
      input_end TEXT NOT NULL,
      horizon INTEGER NOT NULL CHECK (horizon > 0),
      frequency TEXT NOT NULL CHECK (frequency = 'MONTHLY'),
      method TEXT NOT NULL CHECK (method IN ('SEASONAL_NAIVE', 'MOVING_AVERAGE')),
      window_size INTEGER NULL,
      wape REAL NULL,
      bias REAL NULL,
      evaluation_note TEXT NOT NULL DEFAULT '',
      source_data_version TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'GENERATED' CHECK (status IN ('DRAFT', 'GENERATED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'SUPERSEDED')),
      generated_by TEXT NOT NULL REFERENCES users(user_id),
      generated_at TEXT NOT NULL,
      reviewed_by TEXT NULL REFERENCES users(user_id),
      reviewed_at TEXT NULL,
      review_comment TEXT NULL,
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS forecast_values (
      forecast_value_id TEXT PRIMARY KEY,
      forecast_run_id TEXT NOT NULL REFERENCES forecast_runs(forecast_run_id) ON DELETE CASCADE,
      period_code TEXT NOT NULL,
      forecast_qty REAL NOT NULL,
      actual_qty REAL NULL,
      unit TEXT NOT NULL DEFAULT 'vehicles'
    );

    CREATE TABLE IF NOT EXISTS dealer_orders_demo (
      dealer_order_id TEXT PRIMARY KEY,
      order_number TEXT NOT NULL UNIQUE,
      dealer_id TEXT NOT NULL REFERENCES dealers_demo(dealer_id),
      region_id TEXT NOT NULL REFERENCES regions(region_id),
      requested_period TEXT NOT NULL,
      requested_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'PLANNED', 'FULFILLED', 'CANCELLED')),
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL REFERENCES users(user_id),
      created_at TEXT NOT NULL,
      approved_by TEXT NULL REFERENCES users(user_id),
      approved_at TEXT NULL,
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC' CHECK (data_status = 'SYNTHETIC'),
      is_synthetic INTEGER NOT NULL DEFAULT 1 CHECK (is_synthetic = 1)
    );

    CREATE TABLE IF NOT EXISTS dealer_order_lines (
      line_id TEXT PRIMARY KEY,
      dealer_order_id TEXT NOT NULL REFERENCES dealer_orders_demo(dealer_order_id) ON DELETE CASCADE,
      model_id TEXT NOT NULL REFERENCES vehicle_models_demo(model_id),
      quantity REAL NOT NULL CHECK (quantity > 0),
      fulfilled_qty REAL NOT NULL DEFAULT 0 CHECK (fulfilled_qty >= 0),
      unit TEXT NOT NULL DEFAULT 'vehicles'
    );

    CREATE TABLE IF NOT EXISTS demand_plans (
      demand_plan_id TEXT PRIMARY KEY,
      plan_number TEXT NOT NULL UNIQUE,
      plan_name TEXT NOT NULL,
      period_code TEXT NOT NULL,
      region_id TEXT NOT NULL REFERENCES regions(region_id),
      forecast_run_id TEXT NULL REFERENCES forecast_runs(forecast_run_id),
      version INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'UNDER_REVIEW', 'APPROVED', 'RELEASED_TO_PRODUCTION', 'REJECTED', 'REVISED', 'CANCELLED')),
      revision_reason TEXT NULL,
      parent_plan_id TEXT NULL,
      created_by TEXT NOT NULL REFERENCES users(user_id),
      created_at TEXT NOT NULL,
      approved_by TEXT NULL REFERENCES users(user_id),
      approved_at TEXT NULL,
      released_by TEXT NULL REFERENCES users(user_id),
      released_at TEXT NULL,
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS demand_plan_lines (
      line_id TEXT PRIMARY KEY,
      demand_plan_id TEXT NOT NULL REFERENCES demand_plans(demand_plan_id) ON DELETE CASCADE,
      model_id TEXT NOT NULL REFERENCES vehicle_models_demo(model_id),
      dealer_order_id TEXT NULL REFERENCES dealer_orders_demo(dealer_order_id),
      forecast_qty REAL NOT NULL DEFAULT 0,
      dealer_order_qty REAL NOT NULL DEFAULT 0,
      planned_qty REAL NOT NULL CHECK (planned_qty > 0),
      unit TEXT NOT NULL DEFAULT 'vehicles'
    );

    -- =========================================================================
    -- D7: Supplier & Procurement
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS supplier_assessments (
      assessment_id TEXT PRIMARY KEY,
      assessment_number TEXT NOT NULL UNIQUE,
      supplier_id TEXT NOT NULL REFERENCES suppliers_demo(supplier_id),
      assessment_period TEXT NOT NULL,
      rubric_version TEXT NOT NULL DEFAULT 'SDB25_RUBRIC_V1',
      total_score REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'REVIEWED', 'REVISION_REQUESTED')),
      assessor_id TEXT NOT NULL REFERENCES users(user_id),
      reviewer_id TEXT NULL REFERENCES users(user_id),
      reviewed_at TEXT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS supplier_assessment_items (
      item_id TEXT PRIMARY KEY,
      assessment_id TEXT NOT NULL REFERENCES supplier_assessments(assessment_id) ON DELETE CASCADE,
      rubric_category TEXT NOT NULL,
      score REAL NOT NULL CHECK (score >= 0 AND score <= 100),
      finding TEXT NOT NULL DEFAULT '',
      has_finding INTEGER NOT NULL DEFAULT 0 CHECK (has_finding IN (0, 1)),
      evidence_reference TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS corrective_actions (
      action_id TEXT PRIMARY KEY,
      action_number TEXT NOT NULL UNIQUE,
      assessment_id TEXT NOT NULL REFERENCES supplier_assessments(assessment_id),
      supplier_id TEXT NOT NULL REFERENCES suppliers_demo(supplier_id),
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      owner_id TEXT NOT NULL REFERENCES users(user_id),
      due_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ASSIGNED', 'SUBMITTED', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'CLOSED')),
      supplier_response TEXT NULL,
      evidence_reference TEXT NULL,
      submitted_at TEXT NULL,
      reviewer_id TEXT NULL REFERENCES users(user_id),
      closure_notes TEXT NULL,
      closed_at TEXT NULL,
      created_at TEXT NOT NULL,
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS purchase_requests (
      pr_id TEXT PRIMARY KEY,
      pr_number TEXT NOT NULL UNIQUE,
      source_type TEXT NOT NULL CHECK (source_type IN ('MRP_SHORTAGE', 'MANUAL')),
      source_mrp_run_id TEXT NULL,
      status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'CONVERTED_TO_PO', 'CANCELLED')),
      requested_by TEXT NOT NULL REFERENCES users(user_id),
      requested_at TEXT NOT NULL,
      approved_by TEXT NULL REFERENCES users(user_id),
      approved_at TEXT NULL,
      notes TEXT NOT NULL DEFAULT '',
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS purchase_request_lines (
      pr_line_id TEXT PRIMARY KEY,
      pr_id TEXT NOT NULL REFERENCES purchase_requests(pr_id) ON DELETE CASCADE,
      part_id TEXT NOT NULL REFERENCES parts_demo(part_id),
      warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
      material_requirement_id TEXT NULL,
      quantity REAL NOT NULL CHECK (quantity > 0),
      unit TEXT NOT NULL DEFAULT 'units',
      need_by_date TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS purchase_orders (
      po_id TEXT PRIMARY KEY,
      po_number TEXT NOT NULL UNIQUE,
      pr_id TEXT NULL REFERENCES purchase_requests(pr_id),
      supplier_id TEXT NOT NULL REFERENCES suppliers_demo(supplier_id),
      warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
      order_date TEXT NOT NULL,
      expected_delivery_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'SENT', 'ACKNOWLEDGED', 'PARTIALLY_CONFIRMED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED', 'CANCELLED')),
      created_by TEXT NOT NULL REFERENCES users(user_id),
      created_at TEXT NOT NULL,
      approved_by TEXT NULL REFERENCES users(user_id),
      approved_at TEXT NULL,
      sent_at TEXT NULL,
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS purchase_order_lines (
      po_line_id TEXT PRIMARY KEY,
      po_id TEXT NOT NULL REFERENCES purchase_orders(po_id) ON DELETE CASCADE,
      pr_line_id TEXT NULL REFERENCES purchase_request_lines(pr_line_id),
      part_id TEXT NOT NULL REFERENCES parts_demo(part_id),
      ordered_qty REAL NOT NULL CHECK (ordered_qty > 0),
      confirmed_qty REAL NOT NULL DEFAULT 0 CHECK (confirmed_qty >= 0),
      received_qty REAL NOT NULL DEFAULT 0 CHECK (received_qty >= 0),
      unit TEXT NOT NULL DEFAULT 'units'
    );

    CREATE TABLE IF NOT EXISTS supplier_confirmations (
      confirmation_id TEXT PRIMARY KEY,
      po_id TEXT NOT NULL REFERENCES purchase_orders(po_id),
      po_line_id TEXT NOT NULL REFERENCES purchase_order_lines(po_line_id),
      supplier_id TEXT NOT NULL REFERENCES suppliers_demo(supplier_id),
      confirmation_type TEXT NOT NULL CHECK (confirmation_type IN ('FULL', 'PARTIAL', 'EXCEPTION')),
      confirmed_qty REAL NOT NULL CHECK (confirmed_qty >= 0),
      eta_date TEXT NOT NULL,
      exception_note TEXT NOT NULL DEFAULT '',
      submitted_by TEXT NOT NULL REFERENCES users(user_id),
      submitted_at TEXT NOT NULL,
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1
    );

    -- =========================================================================
    -- D8: Production & MRP
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS factory_capacity_scenarios (
      scenario_id TEXT PRIMARY KEY,
      scenario_code TEXT NOT NULL UNIQUE,
      factory_id TEXT NOT NULL REFERENCES factories(factory_id),
      model_id TEXT NOT NULL REFERENCES vehicle_models_demo(model_id),
      period_code TEXT NOT NULL,
      capacity_units REAL NOT NULL CHECK (capacity_units >= 0),
      shifts_per_day INTEGER NOT NULL DEFAULT 2,
      planned_downtime_hours REAL NOT NULL DEFAULT 0,
      version INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      notes TEXT NOT NULL DEFAULT '',
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC' CHECK (data_status IN ('SYNTHETIC', 'CASE_REFERENCE')),
      is_synthetic INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL REFERENCES users(user_id),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bom_headers (
      bom_id TEXT PRIMARY KEY,
      model_id TEXT NOT NULL REFERENCES vehicle_models_demo(model_id),
      revision TEXT NOT NULL,
      effective_from TEXT NOT NULL,
      effective_to TEXT NULL,
      status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'INACTIVE')),
      created_by TEXT NOT NULL REFERENCES users(user_id),
      created_at TEXT NOT NULL,
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1,
      UNIQUE (model_id, revision)
    );

    CREATE TABLE IF NOT EXISTS bom_items (
      bom_item_id TEXT PRIMARY KEY,
      bom_id TEXT NOT NULL REFERENCES bom_headers(bom_id) ON DELETE CASCADE,
      part_id TEXT NOT NULL REFERENCES parts_demo(part_id),
      qty_per_unit REAL NOT NULL CHECK (qty_per_unit > 0),
      scrap_factor REAL NOT NULL DEFAULT 0 CHECK (scrap_factor >= 0),
      unit TEXT NOT NULL DEFAULT 'units',
      UNIQUE (bom_id, part_id)
    );

    CREATE TABLE IF NOT EXISTS production_plans (
      production_plan_id TEXT PRIMARY KEY,
      plan_number TEXT NOT NULL UNIQUE,
      demand_plan_id TEXT NOT NULL REFERENCES demand_plans(demand_plan_id),
      factory_id TEXT NOT NULL REFERENCES factories(factory_id),
      capacity_scenario_id TEXT NOT NULL REFERENCES factory_capacity_scenarios(scenario_id),
      period_code TEXT NOT NULL,
      horizon_months INTEGER NOT NULL DEFAULT 3,
      version INTEGER NOT NULL DEFAULT 1,
      is_frozen INTEGER NOT NULL DEFAULT 0 CHECK (is_frozen IN (0, 1)),
      status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'UNDER_REVIEW', 'APPROVED', 'RELEASED', 'FROZEN', 'COMPLETED', 'CANCELLED')),
      created_by TEXT NOT NULL REFERENCES users(user_id),
      created_at TEXT NOT NULL,
      approved_by TEXT NULL REFERENCES users(user_id),
      approved_at TEXT NULL,
      released_at TEXT NULL,
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS production_plan_lines (
      line_id TEXT PRIMARY KEY,
      production_plan_id TEXT NOT NULL REFERENCES production_plans(production_plan_id) ON DELETE CASCADE,
      model_id TEXT NOT NULL REFERENCES vehicle_models_demo(model_id),
      month_code TEXT NOT NULL,
      planned_qty REAL NOT NULL CHECK (planned_qty > 0),
      unit TEXT NOT NULL DEFAULT 'vehicles'
    );

    CREATE TABLE IF NOT EXISTS mrp_runs (
      mrp_run_id TEXT PRIMARY KEY,
      run_number TEXT NOT NULL UNIQUE,
      production_plan_id TEXT NOT NULL REFERENCES production_plans(production_plan_id),
      bom_snapshot_json TEXT NOT NULL,
      stock_snapshot_json TEXT NOT NULL,
      policy_snapshot_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'SUCCEEDED' CHECK (status IN ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED')),
      run_by TEXT NOT NULL REFERENCES users(user_id),
      run_at TEXT NOT NULL,
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS material_requirements (
      requirement_id TEXT PRIMARY KEY,
      mrp_run_id TEXT NOT NULL REFERENCES mrp_runs(mrp_run_id) ON DELETE CASCADE,
      part_id TEXT NOT NULL REFERENCES parts_demo(part_id),
      bom_id TEXT NOT NULL REFERENCES bom_headers(bom_id),
      gross_requirement REAL NOT NULL,
      available_stock REAL NOT NULL,
      reserved_stock REAL NOT NULL DEFAULT 0,
      confirmed_inbound REAL NOT NULL,
      safety_stock REAL NOT NULL,
      net_requirement REAL NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('AVAILABLE', 'SHORTAGE', 'ON_ORDER')),
      unit TEXT NOT NULL DEFAULT 'units',
      need_by_date TEXT NOT NULL,
      linked_pr_id TEXT NULL REFERENCES purchase_requests(pr_id)
    );

    CREATE TABLE IF NOT EXISTS production_orders (
      production_order_id TEXT PRIMARY KEY,
      order_number TEXT NOT NULL UNIQUE,
      production_plan_id TEXT NOT NULL REFERENCES production_plans(production_plan_id),
      model_id TEXT NOT NULL REFERENCES vehicle_models_demo(model_id),
      factory_id TEXT NOT NULL REFERENCES factories(factory_id),
      bom_id TEXT NOT NULL REFERENCES bom_headers(bom_id),
      mrp_run_id TEXT NOT NULL REFERENCES mrp_runs(mrp_run_id),
      planned_qty REAL NOT NULL CHECK (planned_qty > 0),
      completed_qty REAL NOT NULL DEFAULT 0 CHECK (completed_qty >= 0),
      status TEXT NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'RELEASED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED')),
      override_reason TEXT NULL,
      override_approved_by TEXT NULL REFERENCES users(user_id),
      materials_issued_at TEXT NULL,
      materials_issued_warehouse_id TEXT NULL,
      created_by TEXT NOT NULL REFERENCES users(user_id),
      created_at TEXT NOT NULL,
      released_at TEXT NULL,
      completed_at TEXT NULL,
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS production_progress_events (
      event_id TEXT PRIMARY KEY,
      production_order_id TEXT NOT NULL REFERENCES production_orders(production_order_id) ON DELETE CASCADE,
      stage TEXT NOT NULL,
      produced_qty REAL NOT NULL DEFAULT 0,
      note TEXT NOT NULL DEFAULT '',
      actor_id TEXT NOT NULL REFERENCES users(user_id),
      occurred_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS fg_receipt_references (
      fg_receipt_ref_id TEXT PRIMARY KEY,
      reference_number TEXT NOT NULL UNIQUE,
      production_order_id TEXT NOT NULL REFERENCES production_orders(production_order_id),
      model_id TEXT NOT NULL REFERENCES vehicle_models_demo(model_id),
      target_warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
      completed_qty REAL NOT NULL CHECK (completed_qty > 0),
      received_qty REAL NOT NULL DEFAULT 0 CHECK (received_qty >= 0),
      status TEXT NOT NULL DEFAULT 'PENDING_GRN' CHECK (status IN ('PENDING_GRN', 'PARTIAL_GRN', 'POSTED')),
      created_by TEXT NOT NULL REFERENCES users(user_id),
      created_at TEXT NOT NULL
    );

    -- =========================================================================
    -- D9: Inventory & Warehouse Control
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS inventory_balances (
      balance_id TEXT PRIMARY KEY,
      warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
      item_type TEXT NOT NULL CHECK (item_type IN ('PART', 'FINISHED_GOOD')),
      item_id TEXT NOT NULL,
      item_code TEXT NOT NULL,
      item_name TEXT NOT NULL,
      unit TEXT NOT NULL,
      on_hand REAL NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
      reserved REAL NOT NULL DEFAULT 0 CHECK (reserved >= 0),
      quarantined REAL NOT NULL DEFAULT 0 CHECK (quarantined >= 0),
      blocked REAL NOT NULL DEFAULT 0 CHECK (blocked >= 0),
      in_transit REAL NOT NULL DEFAULT 0 CHECK (in_transit >= 0),
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      UNIQUE (warehouse_id, item_type, item_id)
    );

    -- Append-only stock ledger
    CREATE TABLE IF NOT EXISTS inventory_movements (
      movement_id TEXT PRIMARY KEY,
      movement_number TEXT NOT NULL UNIQUE,
      warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
      item_type TEXT NOT NULL CHECK (item_type IN ('PART', 'FINISHED_GOOD')),
      item_id TEXT NOT NULL,
      movement_type TEXT NOT NULL CHECK (movement_type IN ('OPENING', 'GRN_SUPPLIER', 'GRN_PRODUCTION', 'GI_PRODUCTION', 'GI_DISPATCH', 'TRANSFER_DISPATCH', 'TRANSFER_RECEIPT', 'ADJUSTMENT', 'REVERSAL', 'DEALER_RECEIPT')),
      qty_delta REAL NOT NULL,
      balance_after REAL NOT NULL,
      source_entity_type TEXT NOT NULL,
      source_entity_id TEXT NOT NULL,
      source_document_number TEXT NOT NULL,
      reversal_of_movement_id TEXT NULL REFERENCES inventory_movements(movement_id),
      reason TEXT NOT NULL DEFAULT '',
      actor_id TEXT NOT NULL REFERENCES users(user_id),
      occurred_at TEXT NOT NULL,
      idempotency_key TEXT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS goods_receipts (
      grn_id TEXT PRIMARY KEY,
      grn_number TEXT NOT NULL UNIQUE,
      source_type TEXT NOT NULL CHECK (source_type IN ('SUPPLIER_PO', 'PRODUCTION_COMPLETION')),
      source_id TEXT NOT NULL,
      warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
      item_type TEXT NOT NULL CHECK (item_type IN ('PART', 'FINISHED_GOOD')),
      item_id TEXT NOT NULL,
      received_qty REAL NOT NULL CHECK (received_qty > 0),
      notes TEXT NOT NULL DEFAULT '',
      posted_by TEXT NOT NULL REFERENCES users(user_id),
      posted_at TEXT NOT NULL,
      movement_id TEXT NOT NULL REFERENCES inventory_movements(movement_id),
      idempotency_key TEXT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS goods_issues (
      issue_id TEXT PRIMARY KEY,
      issue_number TEXT NOT NULL UNIQUE,
      purpose TEXT NOT NULL CHECK (purpose IN ('PRODUCTION_CONSUMPTION', 'DISPATCH')),
      source_id TEXT NOT NULL,
      warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
      item_type TEXT NOT NULL CHECK (item_type IN ('PART', 'FINISHED_GOOD')),
      item_id TEXT NOT NULL,
      issued_qty REAL NOT NULL CHECK (issued_qty > 0),
      notes TEXT NOT NULL DEFAULT '',
      posted_by TEXT NOT NULL REFERENCES users(user_id),
      posted_at TEXT NOT NULL,
      movement_id TEXT NOT NULL REFERENCES inventory_movements(movement_id),
      idempotency_key TEXT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS inventory_reservations (
      reservation_id TEXT PRIMARY KEY,
      source_type TEXT NOT NULL CHECK (source_type IN ('ALLOCATION', 'PRODUCTION_ORDER')),
      source_id TEXT NOT NULL,
      warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
      item_type TEXT NOT NULL CHECK (item_type IN ('PART', 'FINISHED_GOOD')),
      item_id TEXT NOT NULL,
      reserved_qty REAL NOT NULL CHECK (reserved_qty > 0),
      released_qty REAL NOT NULL DEFAULT 0 CHECK (released_qty >= 0),
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CONSUMED', 'RELEASED')),
      created_by TEXT NOT NULL REFERENCES users(user_id),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_transfers (
      transfer_id TEXT PRIMARY KEY,
      transfer_number TEXT NOT NULL UNIQUE,
      origin_warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
      destination_warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
      item_type TEXT NOT NULL CHECK (item_type IN ('PART', 'FINISHED_GOOD')),
      item_id TEXT NOT NULL,
      requested_qty REAL NOT NULL CHECK (requested_qty > 0),
      dispatched_qty REAL NOT NULL DEFAULT 0,
      received_qty REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'REQUESTED', 'APPROVED', 'IN_TRANSIT', 'RECEIVED', 'CANCELLED', 'REJECTED')),
      reason TEXT NOT NULL DEFAULT '',
      discrepancy_note TEXT NULL,
      requested_by TEXT NOT NULL REFERENCES users(user_id),
      approved_by TEXT NULL REFERENCES users(user_id),
      approved_at TEXT NULL,
      dispatched_at TEXT NULL,
      received_at TEXT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_adjustments (
      adjustment_id TEXT PRIMARY KEY,
      adjustment_number TEXT NOT NULL UNIQUE,
      warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
      item_type TEXT NOT NULL CHECK (item_type IN ('PART', 'FINISHED_GOOD')),
      item_id TEXT NOT NULL,
      before_qty REAL NOT NULL,
      qty_delta REAL NOT NULL,
      after_qty REAL NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL' CHECK (status IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED')),
      requested_by TEXT NOT NULL REFERENCES users(user_id),
      approved_by TEXT NULL REFERENCES users(user_id),
      movement_id TEXT NULL REFERENCES inventory_movements(movement_id),
      created_at TEXT NOT NULL,
      decided_at TEXT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_policies (
      policy_id TEXT PRIMARY KEY,
      item_type TEXT NOT NULL CHECK (item_type IN ('PART', 'FINISHED_GOOD')),
      item_id TEXT NOT NULL,
      warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
      safety_stock REAL NOT NULL CHECK (safety_stock >= 0),
      reorder_point REAL NOT NULL CHECK (reorder_point >= 0),
      lead_time_days INTEGER NOT NULL CHECK (lead_time_days >= 0),
      avg_daily_demand REAL NOT NULL DEFAULT 5 CHECK (avg_daily_demand >= 0),
      demand_source_note TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_alerts (
      alert_id TEXT PRIMARY KEY,
      warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
      item_type TEXT NOT NULL,
      item_id TEXT NOT NULL,
      item_code TEXT NOT NULL,
      policy_id TEXT NOT NULL REFERENCES stock_policies(policy_id),
      severity TEXT NOT NULL CHECK (severity IN ('WARNING', 'CRITICAL')),
      available_qty REAL NOT NULL,
      threshold_qty REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'RESOLVED')),
      acknowledged_by TEXT NULL REFERENCES users(user_id),
      acknowledged_at TEXT NULL,
      created_at TEXT NOT NULL
    );

    -- =========================================================================
    -- D10: Logistics & Fulfillment
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS route_scenarios (
      route_scenario_id TEXT PRIMARY KEY,
      scenario_code TEXT NOT NULL UNIQUE,
      origin_warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
      destination_label TEXT NOT NULL,
      transport_mode TEXT NOT NULL CHECK (transport_mode IN ('ROAD', 'RAIL', 'SEA', 'MULTIMODAL')),
      distance_km REAL NOT NULL CHECK (distance_km > 0),
      estimated_hours REAL NOT NULL CHECK (estimated_hours > 0),
      emission_factor_kg_per_tkm REAL NULL,
      emission_factor_source TEXT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      notes TEXT NOT NULL DEFAULT '',
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS allocation_plans (
      allocation_id TEXT PRIMARY KEY,
      allocation_number TEXT NOT NULL UNIQUE,
      dealer_order_id TEXT NOT NULL REFERENCES dealer_orders_demo(dealer_order_id),
      warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
      model_id TEXT NOT NULL REFERENCES vehicle_models_demo(model_id),
      requested_qty REAL NOT NULL CHECK (requested_qty > 0),
      allocated_qty REAL NOT NULL CHECK (allocated_qty > 0),
      is_partial INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'RESERVED', 'SHIPPED', 'REJECTED', 'CANCELLED')),
      reservation_id TEXT NULL REFERENCES inventory_reservations(reservation_id),
      created_by TEXT NOT NULL REFERENCES users(user_id),
      approved_by TEXT NULL REFERENCES users(user_id),
      approved_at TEXT NULL,
      created_at TEXT NOT NULL,
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS shipments_demo (
      shipment_id TEXT PRIMARY KEY,
      shipment_number TEXT NOT NULL UNIQUE,
      allocation_id TEXT NOT NULL REFERENCES allocation_plans(allocation_id),
      origin_warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
      dealer_id TEXT NOT NULL REFERENCES dealers_demo(dealer_id),
      carrier_id TEXT NOT NULL REFERENCES carriers_demo(carrier_id),
      route_scenario_id TEXT NOT NULL REFERENCES route_scenarios(route_scenario_id),
      transport_mode TEXT NOT NULL,
      model_id TEXT NOT NULL REFERENCES vehicle_models_demo(model_id),
      planned_qty REAL NOT NULL CHECK (planned_qty > 0),
      dispatched_qty REAL NOT NULL DEFAULT 0,
      delivered_qty REAL NOT NULL DEFAULT 0,
      rejected_qty REAL NOT NULL DEFAULT 0,
      planned_dispatch_at TEXT NOT NULL,
      promised_delivery_at TEXT NOT NULL,
      dispatched_at TEXT NULL,
      delivered_at TEXT NULL,
      status TEXT NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'READY', 'DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_DELIVERED', 'DELIVERED', 'EXCEPTION', 'CANCELLED')),
      created_by TEXT NOT NULL REFERENCES users(user_id),
      created_at TEXT NOT NULL,
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1
    );

    -- Append-only tracking events
    CREATE TABLE IF NOT EXISTS tracking_events (
      tracking_event_id TEXT PRIMARY KEY,
      shipment_id TEXT NOT NULL REFERENCES shipments_demo(shipment_id) ON DELETE CASCADE,
      event_type TEXT NOT NULL CHECK (event_type IN ('PICKED_UP', 'DEPARTED', 'IN_TRANSIT', 'ARRIVED_AT_HUB', 'OUT_FOR_DELIVERY', 'DELIVERED', 'EXCEPTION')),
      event_timestamp TEXT NOT NULL,
      location_label TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      actor_id TEXT NOT NULL REFERENCES users(user_id),
      created_at TEXT NOT NULL,
      idempotency_key TEXT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS proof_of_delivery (
      pod_id TEXT PRIMARY KEY,
      pod_number TEXT NOT NULL UNIQUE,
      shipment_id TEXT NOT NULL REFERENCES shipments_demo(shipment_id),
      receiver_name TEXT NOT NULL,
      receiver_role TEXT NOT NULL,
      delivered_at TEXT NOT NULL,
      accepted_qty REAL NOT NULL CHECK (accepted_qty >= 0),
      rejected_qty REAL NOT NULL DEFAULT 0 CHECK (rejected_qty >= 0),
      discrepancy_note TEXT NOT NULL DEFAULT '',
      attachment_key TEXT NULL,
      recorded_by TEXT NOT NULL REFERENCES users(user_id),
      created_at TEXT NOT NULL,
      idempotency_key TEXT NULL UNIQUE
    );

    -- =========================================================================
    -- D11: Workflow, Approvals, Audit, Notifications & Background Jobs
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS approvals (
      approval_id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      entity_number TEXT NOT NULL,
      required_role_code TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'REVISION_REQUESTED')),
      submitted_by TEXT NOT NULL REFERENCES users(user_id),
      submitted_at TEXT NOT NULL,
      decided_by TEXT NULL REFERENCES users(user_id),
      decided_at TEXT NULL,
      comment TEXT NULL
    );

    CREATE TABLE IF NOT EXISTS workflow_events (
      event_id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      aggregate_type TEXT NOT NULL,
      aggregate_id TEXT NOT NULL,
      previous_status TEXT NULL,
      new_status TEXT NOT NULL,
      correlation_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      occurred_at TEXT NOT NULL,
      schema_version INTEGER NOT NULL DEFAULT 1,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      audit_id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_email TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      before_json TEXT NULL,
      after_json TEXT NULL,
      reason TEXT NULL,
      request_id TEXT NOT NULL,
      correlation_id TEXT NULL,
      occurred_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      notification_id TEXT PRIMARY KEY,
      recipient_user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      target_route TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS background_jobs (
      job_id TEXT PRIMARY KEY,
      job_type TEXT NOT NULL,
      actor_id TEXT NOT NULL REFERENCES users(user_id),
      request_ref TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'DEAD_LETTER')),
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      progress_pct INTEGER NOT NULL DEFAULT 0,
      progress_message TEXT NULL,
      heartbeat_at TEXT NULL,
      dead_lettered_at TEXT NULL,
      payload_json TEXT NULL,
      error_summary TEXT NULL,
      result_json TEXT NULL,
      created_at TEXT NOT NULL,
      started_at TEXT NULL,
      completed_at TEXT NULL
    );

    CREATE TABLE IF NOT EXISTS attachments (
      attachment_id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0),
      checksum_sha256 TEXT NOT NULL,
      storage_backend TEXT NOT NULL CHECK (storage_backend IN ('LOCAL_PRIVATE', 'SUPABASE_PRIVATE')),
      storage_key TEXT NOT NULL,
      uploaded_by TEXT NOT NULL REFERENCES users(user_id),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS production_order_material_issues (
      issue_record_id TEXT PRIMARY KEY,
      production_order_id TEXT NOT NULL UNIQUE REFERENCES production_orders(production_order_id) ON DELETE CASCADE,
      warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
      issued_by TEXT NOT NULL REFERENCES users(user_id),
      issued_at TEXT NOT NULL,
      movement_ids_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS dealer_stock_swaps (
      swap_id TEXT PRIMARY KEY,
      swap_number TEXT NOT NULL UNIQUE,
      source_dealer_id TEXT NOT NULL REFERENCES dealers_demo(dealer_id),
      target_dealer_id TEXT NOT NULL REFERENCES dealers_demo(dealer_id),
      source_warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
      target_warehouse_id TEXT NOT NULL REFERENCES warehouses_demo(warehouse_id),
      model_id TEXT NOT NULL REFERENCES vehicle_models_demo(model_id),
      requested_qty REAL NOT NULL CHECK (requested_qty > 0),
      status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PROPOSED', 'APPROVED', 'IN_TRANSIT', 'COMPLETED', 'REJECTED', 'CANCELLED')),
      transfer_id TEXT NULL REFERENCES stock_transfers(transfer_id),
      reason TEXT NOT NULL DEFAULT '',
      proposed_by TEXT NOT NULL REFERENCES users(user_id),
      approved_by TEXT NULL REFERENCES users(user_id),
      created_at TEXT NOT NULL,
      approved_at TEXT NULL,
      completed_at TEXT NULL,
      data_status TEXT NOT NULL DEFAULT 'SYNTHETIC',
      is_synthetic INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS idempotency_keys (
      idempotency_key TEXT PRIMARY KEY,
      endpoint TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      payload_hash TEXT NOT NULL,
      status_code INTEGER NOT NULL,
      response_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workflow_settings (
      setting_id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL UNIQUE,
      required_role_code TEXT NOT NULL,
      prevent_self_approval INTEGER NOT NULL DEFAULT 1 CHECK (prevent_self_approval IN (0, 1)),
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      setting_key TEXT PRIMARY KEY,
      setting_value TEXT NOT NULL,
      description TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- Indexes for key lookups
    CREATE INDEX IF NOT EXISTS idx_public_facts_lookup ON public_supply_facts(measure_group, region_code, period_grain);
    CREATE INDEX IF NOT EXISTS idx_movements_item ON inventory_movements(warehouse_id, item_type, item_id, occurred_at);
    CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id, occurred_at);
    CREATE INDEX IF NOT EXISTS idx_workflow_corr ON workflow_events(correlation_id, occurred_at);
    CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(recipient_user_id, is_read, created_at);
    CREATE INDEX IF NOT EXISTS idx_attachments_entity ON attachments(entity_type, entity_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_dealer_swaps_status ON dealer_stock_swaps(status, created_at);

    INSERT INTO schema_migrations (version) VALUES (${SCHEMA_VERSION});
  `);
}
