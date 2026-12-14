-- SCM Nexus — PostgreSQL / Supabase Migration 005 (Academic SCM Enhancements)
-- 1. Add optional smoothing factor `alpha` column to forecast_runs for Single Exponential Smoothing.
-- 2. Expand forecast_runs.method CHECK constraint to allow 'EXPONENTIAL_SMOOTHING'.

ALTER TABLE forecast_runs
  ADD COLUMN IF NOT EXISTS alpha DOUBLE PRECISION NULL;

ALTER TABLE forecast_runs
  DROP CONSTRAINT IF EXISTS forecast_runs_alpha_check;
ALTER TABLE forecast_runs
  ADD CONSTRAINT forecast_runs_alpha_check
    CHECK (alpha IS NULL OR (alpha >= 0.05 AND alpha <= 0.95));

ALTER TABLE forecast_runs
  DROP CONSTRAINT IF EXISTS forecast_runs_method_check;
ALTER TABLE forecast_runs
  ADD CONSTRAINT forecast_runs_method_check
    CHECK (method IN ('SEASONAL_NAIVE', 'MOVING_AVERAGE', 'EXPONENTIAL_SMOOTHING'));
