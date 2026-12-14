import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local', override: false });

import fs from 'node:fs';
import path from 'node:path';
import { getPostgresPool } from '../server/db/pgPool.ts';
import { createDatabase } from '../server/db/connection.ts';

async function main() {
  const outDir = path.resolve(process.cwd(), 'data/backups');
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const pool = getPostgresPool();

  if (pool) {
    const tablesRes = await pool.query(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename ASC`
    );
    const dump = {};
    for (const row of tablesRes.rows) {
      const table = String(row.tablename);
      const res = await pool.query(`SELECT * FROM "${table}"`);
      dump[table] = res.rows;
    }
    const target = path.join(outDir, `scm-nexus-pg-backup-${stamp}.json`);
    fs.writeFileSync(target, JSON.stringify({ engine: 'postgresql', exportedAt: new Date().toISOString(), tables: dump }, null, 2));
    console.log(`[backup] PostgreSQL logical snapshot written to ${target}`);
    await pool.end();
    return;
  }

  const dbPath = process.env.DB_PATH || './data/scm_nexus.db';
  const db = createDatabase(dbPath);
  try {
    const sqliteTarget = path.join(outDir, `scm-nexus-sqlite-backup-${stamp}.db`);
    await db.exec(`VACUUM INTO '${sqliteTarget.replace(/'/g, "''")}';`);
    console.log(`[backup] SQLite snapshot written to ${sqliteTarget}`);
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error('[backup] Backup failed:', err);
  process.exit(1);
});
