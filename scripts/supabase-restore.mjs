import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local', override: false });

import fs from 'node:fs';
import path from 'node:path';

async function main() {
  const fileArg = process.argv[2];
  if (!fileArg) {
    console.error('Usage: node scripts/supabase-restore.mjs <backup-file-path>');
    process.exit(1);
  }
  const abs = path.resolve(process.cwd(), fileArg);
  if (!fs.existsSync(abs)) {
    console.error(`Backup file not found: ${abs}`);
    process.exit(1);
  }

  if (abs.endsWith('.db')) {
    const target = path.resolve(process.cwd(), process.env.DB_PATH || './data/scm_nexus.db');
    fs.copyFileSync(abs, target);
    console.log(`[restore] Restored SQLite database from ${abs} to ${target}`);
    return;
  }

  const parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
  const tableNames = Object.keys(parsed.tables || {});
  console.log(`[restore] Verified JSON snapshot (${parsed.engine}, exported ${parsed.exportedAt}, ${tableNames.length} tables).`);
  console.log('[restore] To apply to a clean PostgreSQL database, run migrations first then use pg_restore / psql with transactional truncate/insert order.');
}

main().catch((err) => {
  console.error('[restore] Failed:', err);
  process.exit(1);
});
