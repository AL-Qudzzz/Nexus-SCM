# 4. Single-Owner Warehouse GRN & Append-Only Inventory Ledger

Date: 2026-12-01

## Status

Accepted

## Context

In multi-module supply chain apps, allowing Procurement (PO receipt) or Production (order completion) to directly increment warehouse stock leads to double-counting, broken accountability, and unexplainable balance drift.

## Decision

Warehouse (`M4`) is the sole owner of all physical stock balance mutations. Completing a Production Order only emits a `PENDING_GRN` reference (`fg_receipt_references`), and receiving a Supplier PO requires posting a physical Goods Receipt Note (`GRN`) in Inventory; every balance change is written atomically alongside an immutable `inventory_movements` ledger row guarded by idempotency keys, and errors may only be corrected via `REVERSAL` or governed `ADJUSTMENT` movements.

## Consequences

Every unit of `on_hand` stock reconciles mathematically to the sum of `inventory_movements` with full document traceability and duplicate-submission protection. Demos and users must execute the explicit warehouse GRN step after PO confirmation or production completion before stock becomes available for allocation.
