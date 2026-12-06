import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import express from 'express';
import { createDatabase } from './server/db/connection.ts';
import { applyMigrations } from './server/db/schema.ts';
import { seedDatabase } from './server/db/seed.ts';
import { createApiRouter } from './server/routes/api.ts';

export function createServerApp(options?: { dbPath?: string; uploadDir?: string }) {
  const dbPath = options?.dbPath || process.env.DB_PATH || './data/scm_nexus.db';
  const uploadDir = options?.uploadDir || process.env.UPLOAD_DIR || './data/uploads';

  const db = createDatabase(dbPath);
  applyMigrations(db);
  seedDatabase(db);

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.use('/api/v1', createApiRouter(db, uploadDir));

  return { app, db };
}

async function startServer() {
  const PORT = Number(process.env.PORT || 3000);
  const { app } = createServerApp();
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
    console.log(`SCM Nexus listening on http://0.0.0.0:${PORT}`);
  });
}

const isEntrypoint = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntrypoint) {
  startServer().catch((err) => {
    console.error('Failed to start SCM Nexus server:', err);
    process.exit(1);
  });
}
