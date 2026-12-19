import { AsyncLocalStorage } from 'node:async_hooks';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import pg from 'pg';
import type { Pool, PoolClient } from 'pg';

const { types } = pg;

// Parse PostgreSQL numeric/bigint OIDs into JS numbers so COUNT(*), SUM(),
// and DOUBLE PRECISION columns behave identically to SQLite.
types.setTypeParser(20, (val: string) => Number(val));
types.setTypeParser(21, (val: string) => parseInt(val, 10));
types.setTypeParser(23, (val: string) => parseInt(val, 10));
types.setTypeParser(700, (val: string) => parseFloat(val));
types.setTypeParser(701, (val: string) => parseFloat(val));
types.setTypeParser(1700, (val: string) => parseFloat(val));

export type DbEngine = 'postgresql' | 'sqlite';

export interface DbRunResult {
  changes: number;
}

export interface DbClient {
  readonly engine: DbEngine;
  get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]>;
  run(sql: string, ...params: unknown[]): Promise<DbRunResult>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

interface TxEntry {
  depth: number;
  pgClient?: PoolClient;
}

const txContext = new AsyncLocalStorage<Map<DbClient, TxEntry>>();

function normalizeParams(params: unknown[]): SQLInputValue[] {
  return params.map((p) => (p === undefined ? null : (p as SQLInputValue)));
}

/**
 * Translates SQLite-style `?` placeholders outside quotes/comments into PostgreSQL `$1, $2, ...`
 * and converts `INSERT OR IGNORE INTO ...` into `INSERT INTO ... ON CONFLICT DO NOTHING`.
 */
export function translateSqlForPg(sql: string): string {
  let converted = sql;
  const hasInsertOrIgnore = /^\s*INSERT\s+OR\s+IGNORE\s+INTO\b/i.test(converted);
  if (hasInsertOrIgnore) {
    converted = converted.replace(/^\s*INSERT\s+OR\s+IGNORE\s+INTO\b/i, 'INSERT INTO');
  }

  let out = '';
  let paramIndex = 1;
  let i = 0;
  const len = converted.length;

  while (i < len) {
    const ch = converted[i];

    // Single-quoted string literal ('...' with '' escape)
    if (ch === "'") {
      out += ch;
      i++;
      while (i < len) {
        out += converted[i];
        if (converted[i] === "'") {
          if (i + 1 < len && converted[i + 1] === "'") {
            i++;
            out += converted[i];
          } else {
            i++;
            break;
          }
        }
        i++;
      }
      continue;
    }

    // Double-quoted identifier ("..." with "" escape)
    if (ch === '"') {
      out += ch;
      i++;
      while (i < len) {
        out += converted[i];
        if (converted[i] === '"') {
          if (i + 1 < len && converted[i + 1] === '"') {
            i++;
            out += converted[i];
          } else {
            i++;
            break;
          }
        }
        i++;
      }
      continue;
    }

    // Line comment --
    if (ch === '-' && i + 1 < len && converted[i + 1] === '-') {
      while (i < len && converted[i] !== '\n') {
        out += converted[i++];
      }
      continue;
    }

    // Block comment /* ... */
    if (ch === '/' && i + 1 < len && converted[i + 1] === '*') {
      out += '/*';
      i += 2;
      while (i < len) {
        if (converted[i] === '*' && i + 1 < len && converted[i + 1] === '/') {
          out += '*/';
          i += 2;
          break;
        }
        out += converted[i++];
      }
      continue;
    }

    if (ch === '?') {
      out += `$${paramIndex++}`;
      i++;
      continue;
    }

    out += ch;
    i++;
  }

  if (hasInsertOrIgnore && !/\bON\s+CONFLICT\b/i.test(out)) {
    out = `${out.replace(/;\s*$/, '')} ON CONFLICT DO NOTHING`;
  }

  return out;
}

export function isUniqueConstraintError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string }).code;
  if (code === '23505' || code === 'SQLITE_CONSTRAINT_UNIQUE' || code === 'SQLITE_CONSTRAINT_PRIMARYKEY') {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('UNIQUE constraint failed') || msg.includes('duplicate key value violates unique constraint');
}

export function createPostgresDbClient(pool: Pool, closePoolOnClose = false): DbClient {
  const getActiveRunner = (): Pool | PoolClient => {
    const map = txContext.getStore();
    const entry = map?.get(client);
    return entry?.pgClient ?? pool;
  };

  const client: DbClient = {
    engine: 'postgresql',

    async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined> {
      const pgSql = translateSqlForPg(sql);
      const res = await getActiveRunner().query(pgSql, normalizeParams(params));
      return (res.rows[0] as T | undefined) ?? undefined;
    },

    async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]> {
      const pgSql = translateSqlForPg(sql);
      const res = await getActiveRunner().query(pgSql, normalizeParams(params));
      return res.rows as T[];
    },

    async run(sql: string, ...params: unknown[]): Promise<DbRunResult> {
      const pgSql = translateSqlForPg(sql);
      const res = await getActiveRunner().query(pgSql, normalizeParams(params));
      return { changes: res.rowCount ?? 0 };
    },

    async exec(sql: string): Promise<void> {
      await getActiveRunner().query(sql);
    },

    async close(): Promise<void> {
      if (closePoolOnClose) {
        await pool.end();
      }
    },
  };

  return client;
}

export function createSqliteDbClient(sqliteDb: DatabaseSync): DbClient {
  const client: DbClient = {
    engine: 'sqlite',

    async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined> {
      return sqliteDb.prepare(sql).get(...normalizeParams(params)) as T | undefined;
    },

    async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]> {
      return sqliteDb.prepare(sql).all(...normalizeParams(params)) as T[];
    },

    async run(sql: string, ...params: unknown[]): Promise<DbRunResult> {
      const res = sqliteDb.prepare(sql).run(...normalizeParams(params));
      return { changes: Number(res.changes ?? 0) };
    },

    async exec(sql: string): Promise<void> {
      sqliteDb.exec(sql);
    },

    async close(): Promise<void> {
      sqliteDb.close();
    },
  };

  return client;
}

export async function withDbTransaction<T>(
  db: DbClient,
  pgPool: Pool | null,
  fn: () => Promise<T>
): Promise<T> {
  const currentMap = txContext.getStore();
  const existing = currentMap?.get(db);

  if (db.engine === 'postgresql') {
    if (!pgPool && !existing?.pgClient) {
      throw new Error('PostgreSQL pool unavailable for transaction.');
    }

    if (!existing) {
      const pgClient = await pgPool!.connect();
      const nextMap = new Map(currentMap ?? []);
      nextMap.set(db, { depth: 1, pgClient });
      try {
        await pgClient.query('BEGIN');
        const result = await txContext.run(nextMap, fn);
        await pgClient.query('COMMIT');
        return result;
      } catch (err) {
        try {
          await pgClient.query('ROLLBACK');
        } catch {
          // ignore rollback error
        }
        throw err;
      } finally {
        pgClient.release();
      }
    }

    const savepoint = `sp_tx_${existing.depth}`;
    const nextMap = new Map(currentMap ?? []);
    nextMap.set(db, { depth: existing.depth + 1, pgClient: existing.pgClient });
    await existing.pgClient!.query(`SAVEPOINT ${savepoint}`);
    try {
      const result = await txContext.run(nextMap, fn);
      await existing.pgClient!.query(`RELEASE SAVEPOINT ${savepoint}`);
      return result;
    } catch (err) {
      try {
        await existing.pgClient!.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
        await existing.pgClient!.query(`RELEASE SAVEPOINT ${savepoint}`);
      } catch {
        // ignore savepoint rollback error
      }
      throw err;
    }
  }

  // SQLite engine
  if (!existing) {
    const nextMap = new Map(currentMap ?? []);
    nextMap.set(db, { depth: 1 });
    await db.exec('BEGIN IMMEDIATE;');
    try {
      const result = await txContext.run(nextMap, fn);
      await db.exec('COMMIT;');
      return result;
    } catch (err) {
      try {
        await db.exec('ROLLBACK;');
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  }

  const savepoint = `sp_tx_${existing.depth}`;
  const nextMap = new Map(currentMap ?? []);
  nextMap.set(db, { depth: existing.depth + 1 });
  await db.exec(`SAVEPOINT ${savepoint};`);
  try {
    const result = await txContext.run(nextMap, fn);
    await db.exec(`RELEASE SAVEPOINT ${savepoint};`);
    return result;
  } catch (err) {
    try {
      await db.exec(`ROLLBACK TO SAVEPOINT ${savepoint};`);
      await db.exec(`RELEASE SAVEPOINT ${savepoint};`);
    } catch {
      // ignore savepoint rollback error
    }
    throw err;
  }
}
