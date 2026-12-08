import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local', override: false });

import { runPostgresMigrations, probePostgresHealth } from '../server/db/pgPool.ts';

async function main() {
  const health = await probePostgresHealth();
  if (!health.ok) {
    console.error('[supabase-migrate] Cannot connect to PostgreSQL:', health.detail);
    process.exit(1);
  }
  const result = await runPostgresMigrations();
  console.log('[supabase-migrate] Applied:', result.applied);
  console.log('[supabase-migrate] Already applied (skipped):', result.skipped);
  process.exit(0);
}

main().catch((err) => {
  console.error('[supabase-migrate] Migration failed:', err);
  process.exit(1);
});
