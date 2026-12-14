-- Reclassify generated baseline values as synthetic and permit their explicit storage.

ALTER TABLE public_supply_facts
  DROP CONSTRAINT IF EXISTS public_supply_facts_data_status_check,
  DROP CONSTRAINT IF EXISTS public_supply_facts_is_synthetic_check;
ALTER TABLE public_supply_facts
  ADD CONSTRAINT public_supply_facts_data_status_check
    CHECK (data_status IN ('REAL_PUBLIC', 'SYNTHETIC')),
  ADD CONSTRAINT public_supply_facts_is_synthetic_check
    CHECK (is_synthetic IN (0, 1)),
  ADD CONSTRAINT public_supply_facts_provenance_consistency_check
    CHECK ((data_status = 'REAL_PUBLIC' AND is_synthetic = 0) OR (data_status = 'SYNTHETIC' AND is_synthetic = 1));

ALTER TABLE industry_production_benchmarks
  DROP CONSTRAINT IF EXISTS industry_production_benchmarks_data_status_check,
  DROP CONSTRAINT IF EXISTS industry_production_benchmarks_is_synthetic_check;
ALTER TABLE industry_production_benchmarks
  ADD CONSTRAINT industry_production_benchmarks_data_status_check
    CHECK (data_status IN ('INDUSTRY_CONTEXT', 'SYNTHETIC')),
  ADD CONSTRAINT industry_production_benchmarks_is_synthetic_check
    CHECK (is_synthetic IN (0, 1)),
  ADD CONSTRAINT industry_benchmark_provenance_consistency_check
    CHECK ((data_status = 'INDUSTRY_CONTEXT' AND is_synthetic = 0) OR (data_status = 'SYNTHETIC' AND is_synthetic = 1));

INSERT INTO source_documents (
  source_document_id, document_code, title, file_name, source_type, publication_period,
  business_scope, data_status, notes, checksum, created_at
) VALUES
  ('DOC-DEMO-TOYOTA', 'DEMO-TOYOTA', 'Synthetic Toyota Demo Series', 'generated-demo-data', 'SYNTHETIC_DEMO', 'Demo baseline', 'Illustrative demand and production series', 'SYNTHETIC', 'Formula-generated demo values; not Toyota disclosures. Import a verified source workbook for official facts.', 'sha256:synthetic-toyota-demo-v1', NOW()),
  ('DOC-DEMO-OICA', 'DEMO-OICA', 'Synthetic Industry Benchmark Demo', 'generated-demo-data', 'SYNTHETIC_DEMO', 'Demo baseline', 'Illustrative industry context', 'SYNTHETIC', 'Illustrative benchmark values; not OICA statistics.', 'sha256:synthetic-oica-demo-v1', NOW())
ON CONFLICT (document_code) DO NOTHING;

INSERT INTO import_batches (
  batch_id, source_document_id, source_type, file_name, storage_key, checksum, status,
  uploaded_by, started_at, completed_at, row_count, accepted_count, rejected_count,
  duplicate_count, sheets_json, notes_metadata
)
SELECT
  'BATCH-DEMO-TOYOTA', 'DOC-DEMO-TOYOTA', 'SYNTHETIC_DEMO', 'generated-demo-data', 'seed/demo-toyota',
  'sha256:synthetic-toyota-demo-v1', 'PUBLISHED', 'USR-ADMIN', NOW(), NOW(),
  (SELECT COUNT(*) FROM public_supply_facts WHERE import_batch_id = 'BATCH-SEED-001'),
  (SELECT COUNT(*) FROM public_supply_facts WHERE import_batch_id = 'BATCH-SEED-001'), 0, 0,
  '[]', 'Formula-generated demo baseline reclassified as SYNTHETIC.'
FROM users
WHERE user_id = 'USR-ADMIN'
  AND EXISTS (SELECT 1 FROM public_supply_facts WHERE import_batch_id = 'BATCH-SEED-001')
ON CONFLICT (batch_id) DO NOTHING;

INSERT INTO import_batches (
  batch_id, source_document_id, source_type, file_name, storage_key, checksum, status,
  uploaded_by, started_at, completed_at, row_count, accepted_count, rejected_count,
  duplicate_count, sheets_json, notes_metadata
)
SELECT
  'BATCH-DEMO-OICA', 'DOC-DEMO-OICA', 'SYNTHETIC_DEMO', 'generated-demo-data', 'seed/demo-oica',
  'sha256:synthetic-oica-demo-v1', 'PUBLISHED', 'USR-ADMIN', NOW(), NOW(),
  (SELECT COUNT(*) FROM industry_production_benchmarks WHERE import_batch_id = 'BATCH-SEED-001'),
  (SELECT COUNT(*) FROM industry_production_benchmarks WHERE import_batch_id = 'BATCH-SEED-001'), 0, 0,
  '[]', 'Illustrative industry context reclassified as SYNTHETIC.'
FROM users
WHERE user_id = 'USR-ADMIN'
  AND EXISTS (SELECT 1 FROM industry_production_benchmarks WHERE import_batch_id = 'BATCH-SEED-001')
ON CONFLICT (batch_id) DO NOTHING;

UPDATE public_supply_facts
SET data_status = 'SYNTHETIC', is_synthetic = 1, source_document_code = 'DEMO-TOYOTA',
    source_sheet = 'DEMO_SEED', import_batch_id = 'BATCH-DEMO-TOYOTA'
WHERE import_batch_id = 'BATCH-SEED-001';

UPDATE industry_production_benchmarks
SET data_status = 'SYNTHETIC', is_synthetic = 1, source_document_code = 'DEMO-OICA',
    source_sheet = 'DEMO_SEED', import_batch_id = 'BATCH-DEMO-OICA'
WHERE import_batch_id = 'BATCH-SEED-001';

UPDATE data_lineage
SET source_document_id = 'DOC-DEMO-OICA', source_document_code = 'DEMO-OICA',
    source_file = 'generated-demo-data', import_batch_id = 'BATCH-DEMO-OICA',
    data_status = 'SYNTHETIC', is_synthetic = 1
WHERE import_batch_id = 'BATCH-SEED-001' AND entity_type = 'OICA_BENCHMARK';

UPDATE data_lineage
SET source_document_id = 'DOC-DEMO-TOYOTA', source_document_code = 'DEMO-TOYOTA',
    source_file = 'generated-demo-data', import_batch_id = 'BATCH-DEMO-TOYOTA',
    data_status = 'SYNTHETIC', is_synthetic = 1
WHERE import_batch_id = 'BATCH-SEED-001' AND entity_type <> 'OICA_BENCHMARK';

UPDATE forecast_runs
SET source_data_version = 'DEMO-TOYOTA'
WHERE source_data_version = 'TS202609' AND data_status = 'SYNTHETIC';

DELETE FROM snapshot_reconciliations WHERE batch_id = 'BATCH-SEED-001';
UPDATE import_batches
SET status = 'CANCELLED',
    notes_metadata = 'Retired seed placeholder batch; generated values were reclassified as synthetic and are not source disclosures.'
WHERE batch_id = 'BATCH-SEED-001';
