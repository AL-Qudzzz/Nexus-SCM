export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let memoryToken: string | null = null;

export function setMemoryToken(token: string | null): void {
  memoryToken = token;
}

export function getMemoryToken(): string | null {
  return memoryToken;
}

export async function apiFetch<T = any>(
  path: string,
  options?: {
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
  }
): Promise<T> {
  const headers: Record<string, string> = { ...(options?.headers || {}) };
  if (memoryToken) {
    headers['Authorization'] = `Bearer ${memoryToken}`;
  }
  let bodyPayload: BodyInit | undefined;
  if (options?.body instanceof FormData) {
    bodyPayload = options.body;
  } else if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    bodyPayload = JSON.stringify(options.body);
  }

  const res = await fetch(`/api/v1${path}`, {
    method: options?.method || 'GET',
    headers,
    credentials: 'include',
    body: bodyPayload,
  });

  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }

  if (!res.ok) {
    const errObj = parsed?.error;
    throw new ApiError(
      res.status,
      errObj?.code || 'HTTP_ERROR',
      errObj?.message || `Permintaan gagal (${res.status})`,
      errObj?.details
    );
  }

  return parsed?.data as T;
}

export async function apiDownload(path: string, filename: string): Promise<void> {
  const headers: Record<string, string> = {};
  if (memoryToken) {
    headers['Authorization'] = `Bearer ${memoryToken}`;
  }
  const res = await fetch(`/api/v1${path}`, {
    credentials: 'include',
    headers,
  });
  if (!res.ok) {
    throw new ApiError(res.status, 'EXPORT_FAILED', 'Gagal mengunduh berkas ekspor.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
