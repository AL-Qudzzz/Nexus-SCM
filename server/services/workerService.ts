import type { DatabaseSync } from 'node:sqlite';
import { newId, nowIso } from './helpers.ts';

export interface JobRecord {
  job_id: string;
  job_type: string;
  actor_id: string;
  request_ref: string;
  status: 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED';
  error_summary: string | null;
  result_json: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

export function enqueueBackgroundJob<T>(
  db: DatabaseSync,
  params: {
    jobType: string;
    actorId: string;
    requestRef: string;
    runSync?: boolean;
    handler: () => T;
  }
): { jobId: string; status: string; result?: T } {
  const jobId = newId('JOB');
  const createdAt = nowIso();
  db.prepare(
    `INSERT INTO background_jobs (job_id, job_type, actor_id, request_ref, status, error_summary, result_json, created_at)
     VALUES (?, ?, ?, ?, 'QUEUED', NULL, NULL, ?)`
  ).run(jobId, params.jobType, params.actorId, params.requestRef, createdAt);

  const execute = () => {
    const startedAt = nowIso();
    db.prepare("UPDATE background_jobs SET status = 'RUNNING', started_at = ? WHERE job_id = ?").run(startedAt, jobId);
    try {
      const result = params.handler();
      db.prepare("UPDATE background_jobs SET status = 'SUCCEEDED', result_json = ?, completed_at = ? WHERE job_id = ?").run(
        JSON.stringify(result ?? {}),
        nowIso(),
        jobId
      );
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      db.prepare("UPDATE background_jobs SET status = 'FAILED', error_summary = ?, completed_at = ? WHERE job_id = ?").run(
        msg,
        nowIso(),
        jobId
      );
      if (params.runSync) throw err;
      return undefined as unknown as T;
    }
  };

  if (params.runSync) {
    const result = execute();
    return { jobId, status: 'SUCCEEDED', result };
  }

  setImmediate(() => {
    execute();
  });

  return { jobId, status: 'QUEUED' };
}

export function getBackgroundJob(db: DatabaseSync, jobId: string): JobRecord | undefined {
  return db.prepare('SELECT * FROM background_jobs WHERE job_id = ?').get(jobId) as JobRecord | undefined;
}
