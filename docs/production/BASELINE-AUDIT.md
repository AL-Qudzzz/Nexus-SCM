# Baseline & Completion Audit — SCM Nexus Production Hardening

**Date:** 2026-12-07
**Architecture:** Express 4 + `server.ts` modular monolith serving React 19 + Vite 8 SPA (`npm start` -> `node server.ts`)
**Primary Persistence:** Live Supabase PostgreSQL (`pg` pool via `server/db/adapter.ts`, `connection.ts`, `pgPool.ts`) + Supabase Private Storage bucket (`scm-nexus-attachments` via `storageService.ts`), with local `node:sqlite` in-memory/file fallback when `useSqliteMemory` or local SQLite path is selected.

## 1. Runtime & Infrastructure Verification

| Area | Implemented State | Verification Status |
| --- | --- | --- |
| Async DB Adapter | `server/db/adapter.ts` translates `?` -> `$1..$N` and `INSERT OR IGNORE` -> `ON CONFLICT DO NOTHING`, isolates `AsyncLocalStorage` transactions, and parses PG numeric/bigint OIDs. | Verified against both SQLite `:memory:` and live Supabase PostgreSQL. |
| Storage & Attachments | `server/services/storageService.ts` + `/api/v1/attachments` enforces magic-byte validation (`.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`), 10 MB limit, SHA-256 checksums, RBAC/supplier scope checks, and private Supabase Storage upload/download. | Verified via automated API tests & UI panels. |
| Worker & Auth Security | `workerService.ts` handles durable DB-backed forecast/MRP/import job execution; `authService.ts` enforces rate limits, single-use reset tokens, session revocation, password updates, and `PATCH /auth/me`. | Verified via automated API tests. |

## 2. All Critical Domain & UI Gaps Closed

All 11 baseline defects (`BUG-001` through `BUG-011`) plus multi-line draft editors, standalone Goods Issue purpose normalization (`BUG-012`), `APP-FLOW.md` route parity, `ErrorBoundary`, `NotFoundPage`, `ConfirmModal` gates, and live Supabase PostgreSQL runtime execution are resolved and verified.
