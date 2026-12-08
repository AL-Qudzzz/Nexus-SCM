# Architecture Decisions — SCM Nexus Production Hardening

## ADR-001: Preserve Vite + React 19 + Express `server.ts` Modular Monolith
- **Decision**: Retain and harden the Express 4 + TypeScript + React 19 + Vite 8 modular monolith (`"start": "node server.ts"`), preserving cleanly decoupled domain rules (`server/domain/rules.ts`) and service modules.

## ADR-002: Async Unified Database Adapter (Live Supabase PostgreSQL Primary + In-Memory SQLite Test Isolation)
- **Context**: All backend services originally used synchronous `node:sqlite`, whereas production persistence runs against live Supabase PostgreSQL (`DATABASE_URL`).
- **Decision**: Implemented `server/db/adapter.ts` providing an async `DbClient` (`get`, `all`, `run`, `exec`, `withTransaction`) over both `pg.Pool` (`postgresql`) and `node:sqlite` (`sqlite`). Parameter placeholders (`?` -> `$1..$N`), `INSERT OR IGNORE` (`ON CONFLICT DO NOTHING`), `AsyncLocalStorage` transaction propagation, and numeric OID parsers allow identical business logic to run on live Supabase PostgreSQL in runtime (`server.ts`) and isolated SQLite `:memory:` in deterministic integration tests (`server/api.test.ts`).

## ADR-003: Private Attachment Storage (`SUPABASE_PRIVATE` + Confined `LOCAL_PRIVATE`)
- **Decision**: Implemented `storageService.ts` supporting Supabase Private Storage bucket (`scm-nexus-attachments`) when `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` are present, with confined disk fallback (`UPLOAD_DIR/attachments`), strict magic-byte validation (`.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`), 10 MB limit, SHA-256 checksums, and authorized streaming via `GET /api/v1/attachments/:id/download`.

## ADR-004: Strict RBAC + Regional Scope + Supplier Isolation Policy Engine
- **Decision**: Centralized regional, factory, warehouse, dealer, and supplier tenant enforcement in `server/services/scopePolicy.ts`, returning structured `403 OUT_OF_REGION_SCOPE` or `403 FORBIDDEN` errors and gating audit/overview/approval surfaces by user permission grants.
