import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadEnvironment } from './config/env.ts';
import { createServerApp } from '../server.ts';

test('local environment overrides base file while process environment stays authoritative', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'scm-nexus-env-'));
  const basePath = path.join(directory, '.env');
  const localPath = path.join(directory, '.env.local');
  const sharedKey = 'SCM_NEXUS_TEST_ENV_SHARED';
  const baseOnlyKey = 'SCM_NEXUS_TEST_ENV_BASE_ONLY';
  const localOnlyKey = 'SCM_NEXUS_TEST_ENV_LOCAL_ONLY';
  const processKey = 'SCM_NEXUS_TEST_ENV_PROCESS';
  const keys = [sharedKey, baseOnlyKey, localOnlyKey, processKey];
  const previous = new Map(keys.map((key) => [key, process.env[key]]));

  fs.writeFileSync(basePath, `${sharedKey}=base\n${baseOnlyKey}=base-only\n${processKey}=base-process\n`);
  fs.writeFileSync(localPath, `${sharedKey}=local\n${localOnlyKey}=local-only\n${processKey}=local-process\n`);
  for (const key of keys) delete process.env[key];
  process.env[processKey] = 'process';

  try {
    loadEnvironment(localPath, basePath);
    assert.equal(process.env[sharedKey], 'local');
    assert.equal(process.env[baseOnlyKey], 'base-only');
    assert.equal(process.env[localOnlyKey], 'local-only');
    assert.equal(process.env[processKey], 'process');
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('production runtime refuses an implicit SQLite fallback', async () => {
  const previous = {
    nodeEnv: process.env.NODE_ENV,
    dbEngine: process.env.DB_ENGINE,
    databaseUrl: process.env.DATABASE_URL,
    allowSqlite: process.env.ALLOW_SQLITE_PRODUCTION,
  };

  process.env.NODE_ENV = 'production';
  delete process.env.DB_ENGINE;
  delete process.env.DATABASE_URL;
  delete process.env.ALLOW_SQLITE_PRODUCTION;
  try {
    await assert.rejects(createServerApp(), /DATABASE_URL is required for the production PostgreSQL runtime/);
  } finally {
    if (previous.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous.nodeEnv;
    if (previous.dbEngine === undefined) delete process.env.DB_ENGINE;
    else process.env.DB_ENGINE = previous.dbEngine;
    if (previous.databaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous.databaseUrl;
    if (previous.allowSqlite === undefined) delete process.env.ALLOW_SQLITE_PRODUCTION;
    else process.env.ALLOW_SQLITE_PRODUCTION = previous.allowSqlite;
  }
});
