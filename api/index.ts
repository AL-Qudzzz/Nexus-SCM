import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServerApp } from '../server.ts';

// Vercel's filesystem is read-only except /tmp.
if (process.env.VERCEL === '1') {
  process.env.NODE_ENV ||= 'production';
  if (!process.env.UPLOAD_DIR?.startsWith('/tmp/')) process.env.UPLOAD_DIR = '/tmp/uploads';
}

let appPromise: ReturnType<typeof createServerApp> | null = null;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    appPromise ??= createServerApp();
    const { app } = await appPromise;
    app(req, res);
  } catch (err) {
    // Let the next request retry instead of caching the failure for the instance lifetime.
    appPromise = null;
    console.error('Failed to initialize SCM Nexus API:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: { code: 'SERVER_INIT_FAILED', message: 'Server failed to initialize. Check the function logs.' } }));
  }
}
