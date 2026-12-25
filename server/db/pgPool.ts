import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';

let pool: Pool | null = null;

export function hasPostgresConfigured(): boolean {
  return Boolean((process.env.DATABASE_URL || '').trim());
}

function poolMax(): number {
  const configured = Number(process.env.PG_POOL_MAX);
  if (Number.isInteger(configured) && configured > 0) return configured;
  // Every serverless instance opens its own pool against the shared Supabase pooler.
  return process.env.VERCEL === '1' ? 2 : 10;
}

export function getPostgresPool(): Pool | null {
  const connectionString = (process.env.DATABASE_URL || '').trim();
  if (!connectionString) return null;
  if (!pool) {
    const requiresSsl =
      connectionString.includes('supabase.co') ||
      connectionString.includes('sslmode=require') ||
      process.env.NODE_ENV === 'production';
    pool = new Pool({
      connectionString,
      max: poolMax(),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      ssl: requiresSsl ? { rejectUnauthorized: false } : undefined,
    });
  }
  return pool;
}

export async function runPostgresMigrations(): Promise<{ applied: string[]; skipped: string[] }> {
  const pgPool = getPostgresPool();
  if (!pgPool) {
    throw new Error('DATABASE_URL is not configured. Cannot run PostgreSQL migrations.');
  }

  const migrationsDir = path.resolve(process.cwd(), 'server/db/migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const client = await pgPool.connect().catch((err: NodeJS.ErrnoException) => {
    // Direct Supabase hosts resolve to IPv6 only, which many networks cannot use.
    if (err.code === 'ENOENT' && /@db\.[a-z0-9]+\.supabase\.co/.test(process.env.DATABASE_URL || '')) {
      throw new Error(
        'Cannot resolve the direct Supabase host (IPv6 only). Set DATABASE_URL to the Session pooler string from Supabase > Connect.',
        { cause: err }
      );
    }
    throw err;
  });
  const applied: string[] = [];
  const skipped: string[] = [];

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS pg_schema_migrations (
        file_name TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const existingRes = await client.query('SELECT file_name FROM pg_schema_migrations');
    const existing = new Set(existingRes.rows.map((r: { file_name: string }) => r.file_name));

    for (const file of files) {
      if (existing.has(file)) {
        skipped.push(file);
        continue;
      }
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO pg_schema_migrations (file_name) VALUES ($1)', [file]);
        await client.query('COMMIT');
        applied.push(file);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
  } finally {
    client.release();
  }

  return { applied, skipped };
}

export async function probePostgresHealth(): Promise<{ ok: boolean; latencyMs: number | null; detail: string }> {
  const pgPool = getPostgresPool();
  if (!pgPool) {
    return {
      ok: false,
      latencyMs: null,
      detail: 'DATABASE_URL not configured (running in local SQLite persistent runtime mode).',
    };
  }
  const started = Date.now();
  try {
    await pgPool.query('SELECT 1 as ok');
    return {
      ok: true,
      latencyMs: Date.now() - started,
      detail: 'Connected to PostgreSQL (Supabase).',
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      detail: err instanceof Error ? err.message : 'PostgreSQL health probe failed.',
    };
  }
}
