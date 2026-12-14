# 3. Provenance Isolation Combined With Dynamic Operational CRUD

Date: 2026-12-13

## Status

Accepted

## Context

Users need to start from official Toyota and OICA Excel workbooks while also adding, editing, and deleting supply facts, benchmarks, and master data directly through the application without creating new spreadsheets, yet certified public disclosures must never be corrupted or conflated with synthetic or manual entries.

## Decision

We enforce database-level provenance `CHECK` constraints (`REAL_PUBLIC`, `INDUSTRY_CONTEXT`, `CASE_REFERENCE`, `SYNTHETIC`) and route all in-app supply and benchmark CRUD writes to dedicated non-official source documents (`USER-INPUT` and `USER-BENCHMARK` with `data_status = 'SYNTHETIC'`). Certified workbook rows are immutable to direct CRUD mutations and can only enter through the `stage -> validate -> publish` Data Governance pipeline, while analytics and forecasting let users explicitly choose `COMBINED`, `OFFICIAL`, `OPERATIONAL`, or `USER_INPUT` views.

## Consequences

Live operational CRUD updates KPIs, charts, and forecasts immediately without requiring new Excel files, while official Toyota and OICA numbers remain auditable, uncontaminated, and independently queryable.
