import fs from 'node:fs';
import path from 'node:path';
import {
  createPostgresDbClient,
  createSqliteDbClient,
  withDbTransaction,
  type DbClient,
} from './adapter.ts';
import { getPostgresPool } from './pgPool.ts';

export type { DbClient } from './adapter.ts';

export function createSqliteDatabase(dbPath: string): DbClient {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(path.resolve(dbPath));
    fs.mkdirSync(dir, { recursive: true });
  }
  // Loaded on demand so the PostgreSQL runtime never depends on node:sqlite.
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const sqliteDb = new DatabaseSync(dbPath);
  sqliteDb.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    sqliteDb.exec('PRAGMA journal_mode = WAL;');
  }
  sqliteDb.exec('PRAGMA busy_timeout = 5000;');
  return createSqliteDbClient(sqliteDb);
}

export function createPgDatabase(): DbClient {
  const pool = getPostgresPool();
  if (!pool) {
    throw new Error('DATABASE_URL is not configured for PostgreSQL connection.');
  }
  return createPostgresDbClient(pool, false);
}

export function createDatabase(dbPath: string): DbClient {
  return createSqliteDatabase(dbPath);
}

export async function withTransaction<T>(db: DbClient, fn: () => Promise<T>): Promise<T> {
  const pgPool = db.engine === 'postgresql' ? getPostgresPool() : null;
  return withDbTransaction(db, pgPool, fn);
}

