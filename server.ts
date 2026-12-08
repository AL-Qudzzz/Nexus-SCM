import 'dotenv/config';
import dotenv from 'dotenv';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

dotenv.config({ path: '.env.local', override: false });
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
  if (options?.useSqliteMemory) {
    db = createSqliteDatabase(':memory:');
  } else if (!options?.dbPath && hasPostgresConfigured()) {
    db = createPgDatabase();
  } else {
    const dbPath = options?.dbPath || process.env.DB_PATH || './data/scm_nexus.db';
    db = createSqliteDatabase(dbPath);
  }

  await applyMigrations(db);
  await seedDatabase(db);

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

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
