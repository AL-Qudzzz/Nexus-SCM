# Baseline & Completion Audit — SCM Nexus Production Hardening

**Date:** 2026-12-07
**Architecture:** Express 4 + `server.ts` modular monolith serving React 19 + Vite 8 SPA (`npm start` -> `node server.ts`)
**Primary Persistence (as recorded in this historical audit):** Live Supabase PostgreSQL (`pg` pool via `server/db/adapter.ts`, `connection.ts`, `pgPool.ts`) + Supabase Private Storage bucket (`scm-nexus-attachments` via `storageService.ts`), with local `node:sqlite` in-memory/file fallback when `useSqliteMemory` or local SQLite path is selected.

> **Status note — 2026-12-13:** This document records claims and test results from 2026-12-07. A read-only PostgreSQL connection attempt in the current pass failed during DNS resolution before database assertions ran; no write or migration was attempted. Current SQLite tests do not prove the live service works. The routine test suite now skips the live check unless `RUN_LIVE_SUPABASE_TESTS=true` is set. The earlier description of the worker as durable is also not accurate for the current implementation: dispatch uses process-local timers, there is no recovery after restart, and the former manual retry endpoint only changed the recorded status, so it has been removed.

## 1. Runtime & Infrastructure Verification

| Area | Implemented State | Verification Status |
| --- | --- | --- |
| Async DB Adapter | `server/db/adapter.ts` translates `?` -> `$1..$N` and `INSERT OR IGNORE` -> `ON CONFLICT DO NOTHING`, isolates `AsyncLocalStorage` transactions, and parses PG numeric/bigint OIDs. | Live PostgreSQL verification was reported in the 2026-12-07 audit; it was not repeated on 2026-12-13. |
| Storage & Attachments | `server/services/storageService.ts` + `/api/v1/attachments` enforces magic-byte validation (`.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`), 10 MB limit, SHA-256 checksums, RBAC/supplier scope checks, and private Supabase Storage upload/download. | Automated/UI verification was reported in the 2026-12-07 audit; live Storage behavior was not repeated on 2026-12-13. |
| Worker & Auth Security | `workerService.ts` persists job records but dispatches work with process-local timers; `authService.ts` enforces rate limits, single-use reset tokens, session revocation, password updates, and `PATCH /auth/me`. | Selected API/auth behaviors are covered locally; durable queue behavior and restart recovery are not implemented or verified. |

## 2. Historical Completion Claims

The 2026-12-07 audit reported that baseline defects `BUG-001` through `BUG-012`, route parity, shared error views, confirmation gates, and live Supabase runtime execution were resolved. Those historical claims were not all replayed in the 2026-12-13 pass; refer to the status note above and current feature tracker for what was verified locally.
