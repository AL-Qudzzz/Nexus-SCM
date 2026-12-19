import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseRuntimeStatus {
  configured: boolean;
  url: string | null;
  hasPublishableKey: boolean;
  hasServiceRoleKey: boolean;
  hasDatabaseUrl: boolean;
  storageBucket: string;
  storageMode: 'SUPABASE_PRIVATE_BUCKET' | 'LOCAL_PRIVATE_DISK';
}

let serviceClient: SupabaseClient | null = null;
let publicClient: SupabaseClient | null = null;

export function getSupabaseStatus(): SupabaseRuntimeStatus {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim() || null;
  const pub = (process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim();
  const srv = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const dbUrl = (process.env.DATABASE_URL || '').trim();
  const bucket = (process.env.SUPABASE_STORAGE_BUCKET || 'scm-nexus-attachments').trim();

  return {
    configured: Boolean(url && pub),
    url,
    hasPublishableKey: Boolean(pub),
    hasServiceRoleKey: Boolean(srv),
    hasDatabaseUrl: Boolean(dbUrl),
    storageBucket: bucket,
    storageMode: url && srv ? 'SUPABASE_PRIVATE_BUCKET' : 'LOCAL_PRIVATE_DISK',
  };
}

export function getSupabaseServiceClient(): SupabaseClient | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceKey) return null;
  if (!serviceClient) {
    serviceClient = createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return serviceClient;
}

export function getSupabasePublicClient(): SupabaseClient | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const publishableKey = (process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim();
  if (!url || !publishableKey) return null;
  if (!publicClient) {
    publicClient = createClient(url, publishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return publicClient;
}

export async function probeSupabaseConnection(): Promise<{
  reachable: boolean;
  statusCode: number | null;
  detail: string;
}> {
  const status = getSupabaseStatus();
  if (!status.url || !status.hasPublishableKey) {
    return { reachable: false, statusCode: null, detail: 'SUPABASE_URL or publishable key not configured.' };
  }
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim();
  try {
    const res = await fetch(`${status.url.replace(/\/$/, '')}/rest/v1/`, {
      method: 'GET',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
      signal: AbortSignal.timeout(4000),
    });
    return {
      reachable: res.status > 0,
      statusCode: res.status,
      detail: res.status === 200
        ? 'Supabase REST API reachable and authenticated.'
        : res.status === 401
          ? 'Supabase URL reachable; service role key or RLS-permitted query required for admin REST access.'
          : `Supabase responded with HTTP ${res.status}.`,
    };
  } catch (err) {
    return {
      reachable: false,
      statusCode: null,
      detail: err instanceof Error ? err.message : 'Failed to reach Supabase.',
    };
  }
}
