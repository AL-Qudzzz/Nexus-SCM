-- SCM Nexus — PostgreSQL / Supabase Migration 004 (Dynamic CRUD, Atomic Document Sequences & Domain Integrity)
-- 1. Atomic document_sequences counter table (eliminates COUNT(*) race conditions & hardcoded years).
-- 2. Optional unit_price column on supplier_parts_demo for procurement catalog completeness.
-- 3. Add REJECTED status to purchase_orders CHECK constraint.
-- 4. Add TRANSFER_SHRINKAGE to inventory_movements movement_type CHECK constraint.
-- 5. Register dedicated non-official source documents for manual operational CRUD entries.

CREATE TABLE IF NOT EXISTS document_sequences (
  seq_key TEXT PRIMARY KEY,
  last_value INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

ALTER TABLE supplier_parts_demo
  ADD COLUMN IF NOT EXISTS unit_price DOUBLE PRECISION NULL;

ALTER TABLE supplier_parts_demo
  DROP CONSTRAINT IF EXISTS supplier_parts_demo_unit_price_check;
ALTER TABLE supplier_parts_demo
  ADD CONSTRAINT supplier_parts_demo_unit_price_check
    CHECK (unit_price IS NULL OR unit_price >= 0);

ALTER TABLE purchase_orders
  DROP CONSTRAINT IF EXISTS purchase_orders_status_check;
ALTER TABLE purchase_orders
  ADD CONSTRAINT purchase_orders_status_check
    CHECK (status IN ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SENT', 'ACKNOWLEDGED', 'PARTIALLY_CONFIRMED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED', 'CANCELLED'));

ALTER TABLE inventory_movements
  DROP CONSTRAINT IF EXISTS inventory_movements_movement_type_check;
ALTER TABLE inventory_movements
  ADD CONSTRAINT inventory_movements_movement_type_check
    CHECK (movement_type IN ('OPENING', 'GRN_SUPPLIER', 'GRN_PRODUCTION', 'GI_PRODUCTION', 'GI_DISPATCH', 'TRANSFER_DISPATCH', 'TRANSFER_RECEIPT', 'TRANSFER_SHRINKAGE', 'ADJUSTMENT', 'REVERSAL', 'DEALER_RECEIPT'));

INSERT INTO source_documents (
  source_document_id, document_code, title, file_name, source_type, publication_period,
  business_scope, data_status, notes, checksum, created_at
) VALUES
  ('DOC-USER-INPUT-SUPPLY', 'USER-INPUT', 'Manual Operational Supply & Sales Entries', 'operational-crud', 'OPERATIONAL_CRUD', 'Dynamic operational input', 'User-managed monthly and annual supply/sales/production/export figures', 'SYNTHETIC', 'Operational CRUD entries created or edited in-app; strictly separated from official Toyota disclosures.', 'sha256:operational-supply-crud-v1', NOW()),
  ('DOC-USER-INPUT-BENCHMARK', 'USER-BENCHMARK', 'Manual Operational Industry Benchmarks', 'operational-crud', 'OPERATIONAL_CRUD', 'Dynamic operational input', 'User-managed comparative industry benchmarks', 'SYNTHETIC', 'Operational CRUD benchmark entries created or edited in-app; strictly separated from official OICA statistics.', 'sha256:operational-benchmark-crud-v1', NOW())
ON CONFLICT (document_code) DO NOTHING;

ALTER TABLE document_sequences ENABLE ROW LEVEL SECURITY;
