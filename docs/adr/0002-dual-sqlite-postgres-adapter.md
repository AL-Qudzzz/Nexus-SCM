# 2. Dual SQLite / PostgreSQL Adapter Without an ORM

Date: 2026-12-07

## Status

Accepted

## Context

The application must run with zero external infrastructure for local development, academic grading, and fast isolated automated tests, while also supporting Supabase PostgreSQL as the production system of record.

## Decision

We implemented a thin async `DbClient` adapter (`server/db/adapter.ts`) over Node's built-in `node:sqlite` and `pg` Pool that translates positional `?` placeholders to `$1..$N`, normalizes `INSERT OR IGNORE`, and isolates concurrent transactions via `AsyncLocalStorage`, paired with versioned SQL migrations (`001`–`005`) and SQLite parity upgrades in `server/db/schema.ts`. Production runtime explicitly refuses an implicit fallback to SQLite unless `ALLOW_SQLITE_PRODUCTION=true` is set.

## Consequences

Automated suites run in seconds on isolated in-memory SQLite databases while production deployments run against PostgreSQL with identical SQL queries and explicit foreign-key/CHECK invariants. Every schema change must maintain strict parity between `server/db/migrations/*.sql` and `server/db/schema.ts`.
