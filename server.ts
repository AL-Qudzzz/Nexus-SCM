import './server/config/loadEnv.ts';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

import express from 'express';
import { createPgDatabase, createSqliteDatabase, type DbClient } from './server/db/connection.ts';
import { hasPostgresConfigured } from './server/db/pgPool.ts';
import { applyMigrations } from './server/db/schema.ts';
import { seedDatabase } from './server/db/seed.ts';
import { createApiRouter } from './server/routes/api.ts';

export async function createServerApp(options?: {
  dbPath?: string;
  uploadDir?: string;
  useSqliteMemory?: boolean;
}) {
  const uploadDir = options?.uploadDir || process.env.UPLOAD_DIR || './data/uploads';

  let db: DbClient;
  const requestedEngine = (process.env.DB_ENGINE || '').trim().toLowerCase();
  if (requestedEngine && !['sqlite', 'postgres', 'postgresql'].includes(requestedEngine)) {
    throw new Error(`Unsupported DB_ENGINE '${requestedEngine}'. Use 'sqlite' or 'postgres'.`);
  }

  if (options?.useSqliteMemory) {
    db = createSqliteDatabase(':memory:');
  } else if (options?.dbPath) {
    db = createSqliteDatabase(options.dbPath);
  } else if (requestedEngine === 'sqlite') {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_SQLITE_PRODUCTION !== 'true') {
      throw new Error('SQLite is disabled in production unless ALLOW_SQLITE_PRODUCTION=true is explicitly set.');
    }
    db = createSqliteDatabase(process.env.DB_PATH || './data/scm_nexus.db');
  } else if (hasPostgresConfigured()) {
    db = createPgDatabase();
  } else if (requestedEngine === 'postgres' || requestedEngine === 'postgresql' || process.env.NODE_ENV === 'production') {
    throw new Error('DATABASE_URL is required for the production PostgreSQL runtime.');
  } else {
    db = createSqliteDatabase(process.env.DB_PATH || './data/scm_nexus.db');
  }

  // An in-memory database starts empty, so it can never skip.
  const skipStartup = (flag: string) =>
    !options?.useSqliteMemory && (process.env[flag] || (process.env.VERCEL === '1' ? 'true' : 'false')) === 'true';

  if (!skipStartup('SKIP_STARTUP_MIGRATIONS')) {
    await applyMigrations(db);
  }
  if (!skipStartup('SKIP_STARTUP_SEED')) {
    await seedDatabase(db, {
      production: process.env.NODE_ENV === 'production',
      initialAdmin: {
        email: process.env.INITIAL_ADMIN_EMAIL,
        password: process.env.INITIAL_ADMIN_PASSWORD,
        displayName: process.env.INITIAL_ADMIN_NAME,
      },
    });
  }

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Never serve internal documentation artifacts under /assets/aistudio
  app.use('/assets/aistudio', (_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Resource not found.' } });
  });

  // Avoid noisy browser 404 logs for default favicon requests
  app.get('/favicon.ico', (_req, res) => {
    res.status(204).end();
  });

  app.use('/api/v1', createApiRouter(db, uploadDir));

  return { app, db };
}

async function startServer() {
  const PORT = Number(process.env.PORT || 3000);
  const { app, db } = await createServerApp();
  const httpServer = http.createServer(app);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
        hmr: process.env.DISABLE_HMR === 'true' ? false : true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Production bundle not found. Run npm run build first.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SCM Nexus (${db.engine}) listening on http://0.0.0.0:${PORT}`);
  });
}

const isEntrypoint = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntrypoint) {
  startServer().catch((err) => {
    console.error('Failed to start SCM Nexus server:', err);
    process.exit(1);
  });
}
