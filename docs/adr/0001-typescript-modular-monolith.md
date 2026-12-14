# 1. TypeScript Modular Monolith Architecture

Date: 2026-12-01

## Status

Accepted

## Context

SCM Nexus needs to integrate five tightly coupled supply chain domains (Demand, Procurement, Production/MRP, Inventory, and Logistics) plus Data Governance in a single academic and demonstration deployment with strong cross-module transactional integrity.

## Decision

We built SCM Nexus as a single TypeScript modular monolith (Express 4 backend serving the React 19 + Vite 8 SPA) with strict internal separation into `server/domain` (pure business rules), `server/services` (transactional domain workflows), `server/validation` (Zod schemas), and `server/routes/api.ts`, rather than splitting domains into microservices.

## Consequences

Cross-module workflows such as `Demand Plan -> Production Plan -> MRP -> PR/PO -> GRN -> Allocation -> Shipment` execute inside real ACID database transactions without distributed sagas, message brokers, or multi-service operational overhead. Scaling individual domains independently later would require extracting service modules behind network boundaries.
