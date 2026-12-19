import type { DbClient } from '../db/adapter.ts';
import { AppError, newId, nowIso } from './helpers.ts';

export interface JobRecord {
  job_id: string;
  job_type: string;
  actor_id: string;
  request_ref: string;
  status: 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'DEAD_LETTER';
  attempts: number;
  max_attempts: number;
  progress_pct: number;
  progress_message: string | null;
  heartbeat_at: string | null;
  dead_lettered_at: string | null;
  payload_json: string | null;
  error_summary: string | null;
  result_json: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

export async function enqueueBackgroundJob<T>(
  db: DbClient,
  params: {
    jobType: string;
    actorId: string;
    requestRef: string;
    payload?: unknown;
    maxAttempts?: number;
    runSync?: boolean;
    handler: (ctx: { updateProgress: (pct: number, message: string) => Promise<void> }) => Promise<T> | T;
  }
): Promise<{ jobId: string; status: string; progressPct: number; result?: T }> {
  const jobId = newId('JOB');
  const createdAt = nowIso();
  const maxAttempts = Math.max(1, Math.min(5, params.maxAttempts ?? 3));

  await db.run(
    `INSERT INTO background_jobs (job_id, job_type, actor_id, request_ref, status, attempts, max_attempts, progress_pct, progress_message, heartbeat_at, payload_json, error_summary, result_json, created_at)
     VALUES (?, ?, ?, ?, 'QUEUED', 0, ?, 0, 'Queued for processing', ?, ?, NULL, NULL, ?)`,
    jobId,
    params.jobType,
    params.actorId,
    params.requestRef,
    maxAttempts,
    createdAt,
    params.payload !== undefined ? JSON.stringify(params.payload) : null,
    createdAt
  );

  const updateProgress = async (pct: number, message: string): Promise<void> => {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    await db.run(
      'UPDATE background_jobs SET progress_pct = ?, progress_message = ?, heartbeat_at = ? WHERE job_id = ?',
      clamped,
      message,
      nowIso(),
      jobId
    );
  };

  const executeAttempt = async (attemptNum: number): Promise<T | undefined> => {
    const startedAt = nowIso();
    await db.run(
      "UPDATE background_jobs SET status = 'RUNNING', attempts = ?, started_at = COALESCE(started_at, ?), heartbeat_at = ?, progress_pct = CASE WHEN progress_pct < 10 THEN 10 ELSE progress_pct END, progress_message = ? WHERE job_id = ?",
      attemptNum,
      startedAt,
      startedAt,
      `Running attempt ${attemptNum}/${maxAttempts}`,
      jobId
    );

    try {
      const result = await params.handler({ updateProgress });
      await db.run(
        "UPDATE background_jobs SET status = 'SUCCEEDED', progress_pct = 100, progress_message = 'Completed', result_json = ?, completed_at = ?, heartbeat_at = ? WHERE job_id = ?",
        JSON.stringify(result ?? {}),
        nowIso(),
        nowIso(),
        jobId
      );
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (params.runSync) {
        await db.run(
          "UPDATE background_jobs SET status = 'FAILED', error_summary = ?, progress_message = 'Failed', completed_at = ? WHERE job_id = ?",
          msg,
          nowIso(),
          jobId
        );
        throw err;
      }
      if (attemptNum < maxAttempts) {
        await db.run(
          "UPDATE background_jobs SET status = 'QUEUED', error_summary = ?, progress_message = ? WHERE job_id = ?",
          msg,
          `Retry scheduled (${attemptNum}/${maxAttempts})`,
          jobId
        );
        const backoffMs = Math.min(2000, 150 * Math.pow(2, attemptNum - 1));
        setTimeout(() => {
          void executeAttempt(attemptNum + 1).catch(() => undefined);
        }, backoffMs);
      } else {
        const now = nowIso();
        await db.run(
          "UPDATE background_jobs SET status = 'DEAD_LETTER', error_summary = ?, progress_message = 'Moved to dead letter queue after max retries', dead_lettered_at = ?, completed_at = ? WHERE job_id = ?",
          msg,
          now,
          now,
          jobId
        );
      }
      return undefined;
    }
  };

  if (params.runSync) {
    const result = await executeAttempt(1);
    return { jobId, status: 'SUCCEEDED', progressPct: 100, result };
  }

  setImmediate(() => {
    void executeAttempt(1).catch(() => undefined);
  });

  return { jobId, status: 'QUEUED', progressPct: 0 };
}

export async function getBackgroundJob(db: DbClient, jobId: string): Promise<JobRecord | undefined> {
  return db.get<JobRecord>('SELECT * FROM background_jobs WHERE job_id = ?', jobId);
}

export async function listBackgroundJobs(db: DbClient, actorId?: string): Promise<JobRecord[]> {
  if (actorId) {
    return db.all<JobRecord>('SELECT * FROM background_jobs WHERE actor_id = ? ORDER BY created_at DESC LIMIT 50', actorId);
  }
  return db.all<JobRecord>('SELECT * FROM background_jobs ORDER BY created_at DESC LIMIT 50');
}

export async function markJobRetried(db: DbClient, jobId: string) {
  const job = await getBackgroundJob(db, jobId);
  if (!job) throw new AppError(404, 'NOT_FOUND', 'Background job not found.');
  if (job.status !== 'DEAD_LETTER' && job.status !== 'FAILED') {
    throw new AppError(409, 'INVALID_STATE', 'Only FAILED or DEAD_LETTER jobs can be requeued.');
  }
  await db.run(
    "UPDATE background_jobs SET status = 'QUEUED', attempts = 0, dead_lettered_at = NULL, error_summary = NULL, progress_pct = 0, progress_message = 'Manually requeued' WHERE job_id = ?",
    jobId
  );
  return getBackgroundJob(db, jobId);
}

