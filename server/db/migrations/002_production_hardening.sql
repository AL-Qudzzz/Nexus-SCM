-- SCM Nexus — PostgreSQL / Supabase Migration 002 (Production Hardening Extensions)
-- Adds attachments, dealer stock swaps, idempotent material issue tracking,
-- durable job worker fields, and baseline RLS enablement on sensitive tables.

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
  requested_qty DOUBLE PRECISION NOT NULL CHECK (requested_qty > 0),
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

ALTER TABLE background_jobs ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE background_jobs ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 3;
ALTER TABLE background_jobs ADD COLUMN IF NOT EXISTS progress_pct INTEGER NOT NULL DEFAULT 0;
ALTER TABLE background_jobs ADD COLUMN IF NOT EXISTS progress_message TEXT NULL;
ALTER TABLE background_jobs ADD COLUMN IF NOT EXISTS heartbeat_at TEXT NULL;
ALTER TABLE background_jobs ADD COLUMN IF NOT EXISTS dead_lettered_at TEXT NULL;
ALTER TABLE background_jobs ADD COLUMN IF NOT EXISTS payload_json TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_public_facts_lookup ON public_supply_facts(measure_group, region_code, period_grain);
CREATE INDEX IF NOT EXISTS idx_movements_item ON inventory_movements(warehouse_id, item_type, item_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_workflow_corr ON workflow_events(correlation_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(recipient_user_id, is_read, created_at);
CREATE INDEX IF NOT EXISTS idx_attachments_entity ON attachments(entity_type, entity_id, created_at);
CREATE INDEX IF NOT EXISTS idx_dealer_swaps_status ON dealer_stock_swaps(status, created_at);

-- Enable Row-Level Security on internal auth & audit tables so direct anon/publishable REST
-- queries cannot read or mutate internal operational state outside Express APIs.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE password_reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE background_jobs ENABLE ROW LEVEL SECURITY;
