import crypto from 'node:crypto';
import type { DbClient } from './adapter.ts';
import { withTransaction } from './connection.ts';
import { runBaselineForecast, calculateReorderPoint } from '../domain/rules.ts';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

const ROLES = [
  {
    role_id: 'ROLE_SYSTEM_ADMIN',
    role_code: 'SYSTEM_ADMIN',
    role_name: 'System Administrator',
    description: 'Full governance over users, roles, master data, imports, workflow approvals, and audit trails.',
  },
  {
    role_id: 'ROLE_SALES_PLANNER',
    role_code: 'SALES_PLANNER',
    role_name: 'Sales & Demand Planner',
    description: 'Manages sales analytics, baseline forecasts, dealer orders, and demand plans including release to production.',
  },
  {
    role_id: 'ROLE_PROCUREMENT_OFFICER',
    role_code: 'PROCUREMENT_OFFICER',
    role_name: 'Procurement Officer',
    description: 'Manages suppliers, sustainability assessments, corrective actions, purchase requests, and purchase orders.',
  },
  {
    role_id: 'ROLE_PRODUCTION_PLANNER',
    role_code: 'PRODUCTION_PLANNER',
    role_name: 'Production & Material Planner',
    description: 'Manages factory capacity, BOM revisions, production plans, MRP explosions, and manufacturing orders.',
  },
  {
    role_id: 'ROLE_WAREHOUSE_STAFF',
    role_code: 'WAREHOUSE_STAFF',
    role_name: 'Warehouse & Inventory Staff',
    description: 'Executes physical Goods Receipts (GRN), Goods Issues, stock transfers, policies, and inventory reconciliations.',
  },
  {
    role_id: 'ROLE_LOGISTICS_COORDINATOR',
    role_code: 'LOGISTICS_COORDINATOR',
    role_name: 'Logistics Coordinator',
    description: 'Manages vehicle allocations, route scenarios, carrier dispatch, ordered tracking events, and Proof of Delivery.',
  },
  {
    role_id: 'ROLE_SUPPLIER_PORTAL',
    role_code: 'SUPPLIER_PORTAL_USER',
    role_name: 'Supplier Portal User',
    description: 'Scoped external supplier account restricted to own purchase orders, ETA confirmations, and corrective actions.',
  },
  {
    role_id: 'ROLE_MANAGEMENT_AUDITOR',
    role_code: 'MANAGEMENT_AUDITOR',
    role_name: 'Management & Compliance Auditor',
    description: 'Strict read-only executive and audit oversight across dashboards, reports, lineage, and immutable logs.',
  },
];

const PERMISSIONS = [
  ['PERM_DEMAND_READ', 'demand.read', 'demand', 'read', 'View sales, forecasts, dealer orders, and demand plans'],
  ['PERM_DEMAND_WRITE', 'demand.write', 'demand', 'write', 'Create/update forecasts, dealer orders, and demand plans'],
  ['PERM_DEMAND_APPROVE', 'demand.approve', 'demand', 'approve', 'Approve or reject demand plans and dealer orders'],
  ['PERM_DEMAND_RELEASE', 'demand.release', 'demand', 'release', 'Release approved demand plan to production'],

  ['PERM_PROC_READ', 'procurement.read', 'procurement', 'read', 'View suppliers, assessments, CARs, PRs, and POs'],
  ['PERM_PROC_WRITE', 'procurement.write', 'procurement', 'write', 'Create/edit supplier assessments, CARs, PRs, and POs'],
  ['PERM_PROC_APPROVE', 'procurement.approve', 'procurement', 'approve', 'Approve PRs, POs, and close corrective actions'],

  ['PERM_PROD_READ', 'production.read', 'production', 'read', 'View factories, capacity, BOM, production plans, MRP, and orders'],
  ['PERM_PROD_WRITE', 'production.write', 'production', 'write', 'Manage capacity, BOM, production plans, MRP runs, and production orders'],
  ['PERM_PROD_APPROVE', 'production.approve', 'production', 'approve', 'Approve production plans and shortage overrides'],

  ['PERM_INV_READ', 'inventory.read', 'inventory', 'read', 'View warehouses, balances, ledger, GRNs, GIs, and alerts'],
  ['PERM_INV_WRITE', 'inventory.write', 'inventory', 'write', 'Post GRN, GI, transfers, and stock policy updates'],
  ['PERM_INV_APPROVE', 'inventory.approve', 'inventory', 'approve', 'Approve stock adjustments and transfers'],

  ['PERM_LOG_READ', 'logistics.read', 'logistics', 'read', 'View allocations, route scenarios, shipments, tracking, and POD'],
  ['PERM_LOG_WRITE', 'logistics.write', 'logistics', 'write', 'Create allocations, shipments, dispatch, tracking events, and POD'],
  ['PERM_LOG_APPROVE', 'logistics.approve', 'logistics', 'approve', 'Approve allocations and route scenarios'],

  ['PERM_SUPPLIER_SELF', 'supplier.portal', 'supplier', 'self', 'Access own supplier portal POs, confirmations, and CARs'],

  ['PERM_APPROVALS_READ', 'approvals.read', 'approvals', 'read', 'View approval queue'],
  ['PERM_APPROVALS_DECIDE', 'approvals.decide', 'approvals', 'decide', 'Approve/reject/request revision in Central Approvals'],

  ['PERM_REPORTS_READ', 'reports.read', 'reports', 'read', 'View executive reports and OICA benchmark'],
  ['PERM_REPORTS_EXPORT', 'reports.export', 'reports', 'export', 'Export report tables with provenance metadata'],

  ['PERM_DATA_READ', 'data.read', 'data', 'read', 'View source documents, imports, quality issues, lineage, and parameters'],
  ['PERM_DATA_WRITE', 'data.write', 'data', 'write', 'Upload, validate, reconcile, publish imports, and update parameters'],

  ['PERM_ADMIN_USERS', 'admin.users', 'admin', 'users', 'Manage users, roles, master data, workflow settings, and system settings'],
  ['PERM_AUDIT_READ', 'audit.read', 'audit', 'read', 'Read immutable audit logs and workflow events'],
];

const ROLE_PERMISSION_MAP: Record<string, string[]> = {
  ROLE_SYSTEM_ADMIN: PERMISSIONS.map((p) => p[1]).filter((code) => code !== 'supplier.portal'),
  ROLE_SALES_PLANNER: [
    'demand.read', 'demand.write', 'demand.approve', 'demand.release',
    'production.read', 'inventory.read', 'logistics.read',
    'approvals.read', 'reports.read', 'reports.export', 'data.read',
  ],
  ROLE_PROCUREMENT_OFFICER: [
    'procurement.read', 'procurement.write', 'procurement.approve',
    'demand.read', 'production.read', 'inventory.read',
    'approvals.read', 'reports.read', 'reports.export', 'data.read',
  ],
  ROLE_PRODUCTION_PLANNER: [
    'production.read', 'production.write', 'production.approve',
    'demand.read', 'procurement.read', 'procurement.write', 'inventory.read',
    'approvals.read', 'reports.read', 'reports.export', 'data.read',
  ],
  ROLE_WAREHOUSE_STAFF: [
    'inventory.read', 'inventory.write', 'inventory.approve',
    'procurement.read', 'production.read', 'logistics.read',
    'approvals.read', 'reports.read', 'reports.export', 'data.read',
  ],
  ROLE_LOGISTICS_COORDINATOR: [
    'logistics.read', 'logistics.write', 'logistics.approve',
    'demand.read', 'inventory.read',
    'approvals.read', 'reports.read', 'reports.export', 'data.read',
  ],
  ROLE_SUPPLIER_PORTAL: ['supplier.portal'],
  ROLE_MANAGEMENT_AUDITOR: [
    'demand.read', 'procurement.read', 'production.read', 'inventory.read', 'logistics.read',
    'approvals.read', 'reports.read', 'reports.export', 'data.read', 'audit.read',
  ],
};

const PUBLIC_SUPPLIER_AGGREGATES: [string, string, string, number, string][] = [
  ['SAGG-2023', 'FY2023', 'Total suppliers (Tier 1)', 11167, 'Total Tier-1 count reported in SDB25; see source for the reporting scope.'],
  ['SAGG-2023-JP-PARTS', 'FY2023', 'Japan (parts)', 477, 'Category count reported in SDB25; not an individual supplier performance metric.'],
  ['SAGG-2023-OVERSEAS-PARTS', 'FY2023', 'Overseas (parts)', 3034, 'Category count reported in SDB25; not an individual supplier performance metric.'],
  ['SAGG-2023-JP-OTHER', 'FY2023', 'Japan (equipment, logistics, etc.)', 1267, 'Category count reported in SDB25; not an individual supplier performance metric.'],
  ['SAGG-2023-OVERSEAS-OTHER', 'FY2023', 'Overseas (equipment, logistics, etc.)', 6389, 'Category count reported in SDB25; not an individual supplier performance metric.'],
  ['SAGG-2024', 'FY2024', 'Total suppliers (Tier 1)', 11349, 'Total Tier-1 count reported in SDB25; see source for the reporting scope.'],
  ['SAGG-2024-JP-PARTS', 'FY2024', 'Japan (parts)', 480, 'Category count reported in SDB25; not an individual supplier performance metric.'],
  ['SAGG-2024-OVERSEAS-PARTS', 'FY2024', 'Overseas (parts)', 2978, 'Category count reported in SDB25; not an individual supplier performance metric.'],
  ['SAGG-2024-JP-OTHER', 'FY2024', 'Japan (equipment, logistics, etc.)', 1264, 'Category count reported in SDB25; not an individual supplier performance metric.'],
  ['SAGG-2024-OVERSEAS-OTHER', 'FY2024', 'Overseas (equipment, logistics, etc.)', 6627, 'Category count reported in SDB25; not an individual supplier performance metric.'],
  ['SAGG-2025', 'FY2025', 'Total suppliers (Tier 1)', 11759, 'Scope: Toyota Motor Corporation and 20 overseas companies (SDB25 footnote 27).'],
  ['SAGG-2025-JP', 'FY2025', 'Japan (parts)', 487, 'Category count reported in SDB25; not an individual supplier performance metric.'],
  ['SAGG-2025-OVERSEAS-PARTS', 'FY2025', 'Overseas (parts)', 3013, 'Category count reported in SDB25; not an individual supplier performance metric.'],
  ['SAGG-2025-JP-OTHER', 'FY2025', 'Japan (equipment, logistics, etc.)', 1267, 'Category count reported in SDB25; not an individual supplier performance metric.'],
  ['SAGG-2025-OVERSEAS-OTHER', 'FY2025', 'Overseas (equipment, logistics, etc.)', 6992, 'Category count reported in SDB25; not an individual supplier performance metric.'],
];

async function upsertPublicSupplierAggregates(db: DbClient): Promise<void> {
  for (const [id, year, category, count, scope] of PUBLIC_SUPPLIER_AGGREGATES) {
    await db.run(
      `INSERT INTO public_supplier_aggregates (aggregate_id, fiscal_year, category, supplier_count, scope_footnote, source_document_code, source_page, data_status)
       VALUES (?, ?, ?, ?, ?, 'SDB25', 'B Supply Chain', 'REAL_PUBLIC')
       ON CONFLICT (aggregate_id) DO UPDATE SET
         fiscal_year = excluded.fiscal_year,
         category = excluded.category,
         supplier_count = excluded.supplier_count,
         scope_footnote = excluded.scope_footnote,
         source_document_code = excluded.source_document_code,
         source_page = excluded.source_page,
         data_status = excluded.data_status`,
      id,
      year,
      category,
      count,
      scope
    );
  }
}

function generateMonthlySeries(
  startYear: number,
  startMonth: number,
  count: number,
  base: number,
  growthPerYear: number,
  seasonalFactors: number[]
): { periodCode: string; periodStart: string; value: number; yoyRate: number }[] {
  const rows: { periodCode: string; periodStart: string; value: number; yoyRate: number }[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(Date.UTC(startYear, startMonth - 1 + i, 1));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    const periodCode = `${y}-${String(m + 1).padStart(2, '0')}`;
    const periodStart = `${periodCode}-01`;
    const yearsElapsed = y - startYear + m / 12;
    const seasonal = seasonalFactors[m % 12];
    const value = Math.round(base * (1 + growthPerYear * yearsElapsed) * seasonal);
    const prevIdx = i - 12;
    const yoyRate = prevIdx >= 0 ? Number((((value - rows[prevIdx].value) / rows[prevIdx].value) * 100).toFixed(1)) : 2.4;
    rows.push({ periodCode, periodStart, value, yoyRate });
  }
  return rows;
}

export const SEEDED_DEMO_EMAILS = [
  'admin@scmnexus.demo',
  'sales@scmnexus.demo',
  'procurement@scmnexus.demo',
  'production@scmnexus.demo',
  'warehouse@scmnexus.demo',
  'logistics@scmnexus.demo',
  'supplier.a@scmnexus.demo',
  'supplier.b@scmnexus.demo',
  'auditor@scmnexus.demo',
] as const;

export function getDemoSeedPassword(): string {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Demo account credentials are unavailable in production.');
  }
  return process.env.SEED_DEMO_PASSWORD || 'ScmNexusDemo!2026';
}

type SeedOptions = {
  production?: boolean;
  initialAdmin?: { email?: string; password?: string; displayName?: string };
};

type ProductionAdmin = { email: string; password: string; displayName: string };

function resolveProductionAdmin(options: SeedOptions): ProductionAdmin | null {
  const email = (options.initialAdmin?.email ?? process.env.INITIAL_ADMIN_EMAIL ?? '').trim().toLowerCase();
  const password = options.initialAdmin?.password ?? process.env.INITIAL_ADMIN_PASSWORD ?? '';
  const displayName = (options.initialAdmin?.displayName ?? process.env.INITIAL_ADMIN_NAME ?? 'SCM Nexus Administrator').trim();
  if (!email && !password) return null;
  if (!email || !password || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD must be provided as valid credentials.');
  }
  if (email.endsWith('@scmnexus.demo')) {
    throw new Error('Production administrator email must not use the @scmnexus.demo domain.');
  }
  if (password.length < 16) {
    throw new Error('INITIAL_ADMIN_PASSWORD must be at least 16 characters long.');
  }
  if (!displayName) throw new Error('INITIAL_ADMIN_NAME cannot be empty.');
  return { email, password, displayName };
}

async function ensureProductionAdmin(db: DbClient, initialAdmin: ProductionAdmin | null): Promise<void> {
  const activeAdmin = await db.get(
    `SELECT u.user_id FROM users u
     JOIN roles r ON r.role_id = u.role_id
     WHERE r.role_code = 'SYSTEM_ADMIN' AND u.status = 'ACTIVE'
       AND lower(u.email) NOT LIKE '%@scmnexus.demo'
     LIMIT 1`
  );

  if (!activeAdmin) {
    if (!initialAdmin) {
      throw new Error('Production requires an active non-demo System Administrator. Configure INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD to bootstrap one.');
    }
    const existingUser = await db.get('SELECT user_id FROM users WHERE lower(email) = ?', initialAdmin.email);
    if (existingUser) {
      throw new Error('INITIAL_ADMIN_EMAIL is already assigned to a different account.');
    }
    const now = new Date().toISOString();
    await db.run(
      `INSERT INTO users (user_id, email, password_hash, display_name, role_id, supplier_id, region_scope, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'ROLE_SYSTEM_ADMIN', NULL, 'GLOBAL', 'ACTIVE', ?, ?)`,
      `USR-BOOTSTRAP-${crypto.randomUUID()}`,
      initialAdmin.email,
      hashPassword(initialAdmin.password),
      initialAdmin.displayName,
      now,
      now
    );
  }

  await db.run(
    `UPDATE users SET status = 'INACTIVE', updated_at = ?
     WHERE lower(email) LIKE '%@scmnexus.demo' AND status = 'ACTIVE'`,
    new Date().toISOString()
  );
}

export async function seedDatabase(db: DbClient, options: SeedOptions = {}): Promise<void> {
  const production = options.production ?? process.env.NODE_ENV === 'production';
  const initialAdmin = production ? resolveProductionAdmin(options) : null;
  const existingRole = await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM roles');
  if (Number(existingRole?.cnt ?? 0) > 0) {
    await ensureV2SeedExtensions(db);
    if (production) await ensureProductionAdmin(db, initialAdmin);
    return;
  }

  if (production && !initialAdmin) {
    throw new Error('A fresh production database requires INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD; demo users are never seeded in production.');
  }

  const now = '2026-10-01T08:00:00.000Z';
  const defaultHash = production ? hashPassword(initialAdmin!.password) : hashPassword(getDemoSeedPassword());
  const seedAdminEmail = production ? initialAdmin!.email : 'admin@scmnexus.demo';

  await withTransaction(db, async () => {
    for (const r of ROLES) {
      await db.run(
        'INSERT INTO roles (role_id, role_code, role_name, description, is_active) VALUES (?, ?, ?, ?, 1)',
        r.role_id,
        r.role_code,
        r.role_name,
        r.description
      );
    }

    const permByCode = new Map<string, string>();
    for (const [id, code, resource, action, desc] of PERMISSIONS) {
      await db.run(
        'INSERT INTO permissions (permission_id, permission_code, resource, action, description) VALUES (?, ?, ?, ?, ?)',
        id,
        code,
        resource,
        action,
        desc
      );
      permByCode.set(code, id);
    }

    for (const [roleId, codes] of Object.entries(ROLE_PERMISSION_MAP)) {
      for (const code of codes) {
        const permId = permByCode.get(code);
        if (permId) {
          await db.run('INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)', roleId, permId);
        }
      }
    }

    const regions = [
      ['REG_GLOBAL', 'GLOBAL', 'Global Total', 'POST_2022_01'],
      ['REG_JP', 'JAPAN', 'Japan Domestic', 'POST_2022_01'],
      ['REG_OUT_JP', 'OUTSIDE_JAPAN', 'Outside Japan', 'POST_2022_01'],
      ['REG_NA', 'NORTH_AMERICA', 'North America', 'POST_2022_01'],
      ['REG_EU', 'EUROPE', 'Europe', 'POST_2022_01'],
      ['REG_ASIA', 'ASIA', 'Asia (incl. China)', 'POST_2022_01'],
      ['REG_CN', 'CHINA', 'China', 'POST_2022_01'],
      ['REG_LA', 'LATIN_AMERICA', 'Latin America', 'POST_2022_01'],
      ['REG_OC', 'OCEANIA', 'Oceania', 'POST_2022_01'],
      ['REG_ME', 'MIDDLE_EAST', 'Middle East', 'POST_2022_01'],
      ['REG_AF', 'AFRICA', 'Africa', 'POST_2022_01'],
      ['REG_OTH', 'OTHER', 'Other Regions', 'POST_2022_01'],
    ];
    for (const r of regions) {
      await db.run(
        'INSERT INTO regions (region_id, region_code, region_name, mapping_version, is_active) VALUES (?, ?, ?, ?, 1)',
        ...r
      );
    }

    await db.run(
      'INSERT INTO region_mapping_versions (mapping_version_id, version_code, effective_from, effective_to, source_note) VALUES (?, ?, ?, ?, ?)',
      'RMV-PRE',
      'PRE_2022_01',
      '2017-01-01',
      '2021-12-31',
      'Legacy regional grouping prior to Jan 2022 Toyota statistical reclassification.'
    );
    await db.run(
      'INSERT INTO region_mapping_versions (mapping_version_id, version_code, effective_from, effective_to, source_note) VALUES (?, ?, ?, ?, ?)',
      'RMV-POST',
      'POST_2022_01',
      '2022-01-01',
      null,
      'Revised Toyota statistical region mapping effective January 2022 onward.'
    );

    const countries = [
      ['CTY_JP', 'JPN', 'Japan', 'REG_JP'],
      ['CTY_US', 'USA', 'United States', 'REG_NA'],
      ['CTY_UK', 'GBR', 'United Kingdom', 'REG_EU'],
      ['CTY_DE', 'DEU', 'Germany', 'REG_EU'],
      ['CTY_TH', 'THA', 'Thailand', 'REG_ASIA'],
      ['CTY_CN', 'CHN', 'China', 'REG_CN'],
    ];
    for (const c of countries) {
      await db.run(
        'INSERT INTO countries (country_id, country_code, country_name, region_id, mapping_version) VALUES (?, ?, ?, ?, ?)',
        ...c,
        'POST_2022_01'
      );
    }

    const suppliers = [
      ['SUP-001', 'SUP-001', 'Aisin Precision Components Demo', 'REG_JP', 'Powertrain & Transaxle', 'Kenji Takahashi', 'supplier.a@scmnexus.demo'],
      ['SUP-002', 'SUP-002', 'Denso Powertrain Systems Demo', 'REG_JP', 'Electrification & Sensors', 'Haruka Sato', 'supplier.b@scmnexus.demo'],
      ['SUP-003', 'SUP-003', 'Tokai Chassis & Steel Demo', 'REG_NA', 'Chassis & Structural', 'Marcus Vance', 'tokai.demo@scmnexus.demo'],
    ];
    for (const s of suppliers) {
      await db.run(
        "INSERT INTO suppliers_demo (supplier_id, supplier_code, supplier_name, region_id, category, contact_name, contact_email, status, data_status, is_synthetic) VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 'SYNTHETIC', 1)",
        ...s
      );
    }

    const demoUsers: [string, string, string, string, string | null, string][] = [
      ['USR-ADMIN', 'admin@scmnexus.demo', 'Aiko Watanabe (System Admin)', 'ROLE_SYSTEM_ADMIN', null, 'GLOBAL'],
      ['USR-SALES', 'sales@scmnexus.demo', 'Renjiro Tanaka (Sales Planner)', 'ROLE_SALES_PLANNER', null, 'GLOBAL'],
      ['USR-PROC', 'procurement@scmnexus.demo', 'Mei Lin (Procurement Officer)', 'ROLE_PROCUREMENT_OFFICER', null, 'GLOBAL'],
      ['USR-PROD', 'production@scmnexus.demo', 'Daichi Mori (Production Planner)', 'ROLE_PRODUCTION_PLANNER', null, 'GLOBAL'],
      ['USR-WH', 'warehouse@scmnexus.demo', 'Sora Fujimoto (Warehouse Lead)', 'ROLE_WAREHOUSE_STAFF', null, 'JAPAN'],
      ['USR-LOG', 'logistics@scmnexus.demo', 'Elena Rostova (Logistics Coordinator)', 'ROLE_LOGISTICS_COORDINATOR', null, 'GLOBAL'],
      ['USR-SUP-A', 'supplier.a@scmnexus.demo', 'Kenji Takahashi (Supplier A)', 'ROLE_SUPPLIER_PORTAL', 'SUP-001', 'JAPAN'],
      ['USR-SUP-B', 'supplier.b@scmnexus.demo', 'Haruka Sato (Supplier B)', 'ROLE_SUPPLIER_PORTAL', 'SUP-002', 'JAPAN'],
      ['USR-AUD', 'auditor@scmnexus.demo', 'Hiroshi Kimura (Management Auditor)', 'ROLE_MANAGEMENT_AUDITOR', null, 'GLOBAL'],
    ];
    const users: [string, string, string, string, string | null, string][] = demoUsers.map(
      ([id, email, name, roleId, supId, scope]) =>
        production && id === 'USR-ADMIN'
          ? [id, initialAdmin!.email, initialAdmin!.displayName, roleId, supId, scope]
          : [id, email, name, roleId, supId, scope]
    );
    for (const [id, email, name, roleId, supId, scope] of users) {
      const disabledDemoAccount = production && email.endsWith('@scmnexus.demo');
      const passwordHash = disabledDemoAccount
        ? hashPassword(crypto.randomBytes(32).toString('hex'))
        : defaultHash;
      await db.run(
        'INSERT INTO users (user_id, email, password_hash, display_name, role_id, supplier_id, region_scope, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        id,
        email,
        passwordHash,
        name,
        roleId,
        supId,
        scope,
        disabledDemoAccount ? 'INACTIVE' : 'ACTIVE',
        now,
        now
      );
    }

    const wfSettings: [string, string, string, number][] = [
      ['WFS-DEMAND', 'DEMAND_PLAN', 'SALES_PLANNER', 1],
      ['WFS-PR', 'PURCHASE_REQUEST', 'PROCUREMENT_OFFICER', 1],
      ['WFS-PO', 'PURCHASE_ORDER', 'PROCUREMENT_OFFICER', 1],
      ['WFS-PROD', 'PRODUCTION_PLAN', 'PRODUCTION_PLANNER', 1],
      ['WFS-ADJ', 'STOCK_ADJUSTMENT', 'WAREHOUSE_STAFF', 1],
      ['WFS-TRANSFER', 'STOCK_TRANSFER', 'WAREHOUSE_STAFF', 1],
      ['WFS-ALLOC', 'ALLOCATION_PLAN', 'LOGISTICS_COORDINATOR', 1],
      ['WFS-DEALER-SWAP', 'DEALER_STOCK_SWAP', 'WAREHOUSE_STAFF', 1],
    ];
    for (const w of wfSettings) {
      await db.run(
        "INSERT INTO workflow_settings (setting_id, entity_type, required_role_code, prevent_self_approval, updated_by, updated_at) VALUES (?, ?, ?, ?, 'USR-ADMIN', ?)",
        ...w,
        now
      );
    }

    const sysSettings = [
      ['active_public_snapshot', 'TS202609', 'Active Toyota public supply snapshot document code'],
      ['demo_mode_banner', 'ENABLED', 'Displays persistent synthetic operational scope reminder'],
      ['default_forecast_horizon', '6', 'Default baseline monthly forecast horizon in months'],
      ['max_upload_mb', '15', 'Maximum spreadsheet import payload size in MB'],
    ];
    for (const s of sysSettings) {
      await db.run(
        "INSERT INTO system_settings (setting_key, setting_value, description, updated_by, updated_at) VALUES (?, ?, ?, 'USR-ADMIN', ?)",
        ...s,
        now
      );
    }

    const docs = [
      ['DOC-TS202609', 'TS202609', 'Toyota Sales, Production & Export Results (Sep 2026)', 'TS202609.xlsx', 'TOYOTA_MONTHLY_RESULTS', '2026-09', 'Global, Japan, Outside Japan, NA, EU, Asia, China', 'REAL_PUBLIC', 'Primary public actuals snapshot through September 2026.', 'sha256:ts202609-seed'],
      ['DOC-TS202606', 'TS202606', 'Toyota Sales, Production & Export Results (Jun 2026)', 'TS202606.xlsx', 'TOYOTA_MONTHLY_RESULTS', '2026-06', 'Global, Japan, Outside Japan', 'REAL_PUBLIC', 'Earlier public snapshot used for cross-snapshot reconciliation.', 'sha256:ts202606-seed'],
      ['DOC-SDB25', 'SDB25', 'Toyota Sustainability Data Book 2025', 'SDB25.pdf', 'SUPPLIER_AGGREGATE', 'FY2025', 'Tier-1 Global Suppliers Aggregate', 'REAL_PUBLIC', 'Aggregate Tier-1 supplier counts only; individual supplier identities are not disclosed.', 'sha256:sdb25-seed'],
      ['DOC-IR24', 'IR24', 'Toyota Integrated Report 2024', 'IR24.pdf', 'CORPORATE_STRATEGY', 'FY2024', 'Global Electrified & Production Outlook', 'REAL_PUBLIC', 'Electrification strategy & regional supply chain context.', 'sha256:ir24-seed'],
      ['DOC-TOM16', 'TOM16', 'Toyota Operations & Logistics Reference Case', 'TOM16_Reference.pdf', 'CASE_REFERENCE', 'Reference Baseline', 'Lead time, batch, and transport factors', 'CASE_REFERENCE', 'Literature benchmark parameters only; not official 2026 operational rates.', 'sha256:tom16-seed'],
      ['DOC-OICA26', 'OICA26', 'OICA World Motor Vehicle Production Statistics', 'OICA_2025_2026.xlsx', 'OICA_BENCHMARK', '2025-2026 YTD', 'Industry Global & Country Totals', 'INDUSTRY_CONTEXT', 'Industry-wide production context; strictly separated from Toyota actuals.', 'sha256:oica26-seed'],
      ['DOC-DEMO-TOYOTA', 'DEMO-TOYOTA', 'Synthetic Toyota Demo Series', 'generated-demo-data', 'SYNTHETIC_DEMO', 'Demo baseline', 'Illustrative demand and production series', 'SYNTHETIC', 'Formula-generated demo values; not Toyota disclosures. Import a verified source workbook for official facts.', 'sha256:synthetic-toyota-demo-v1'],
      ['DOC-DEMO-OICA', 'DEMO-OICA', 'Synthetic Industry Benchmark Demo', 'generated-demo-data', 'SYNTHETIC_DEMO', 'Demo baseline', 'Illustrative industry context', 'SYNTHETIC', 'Illustrative benchmark values; not OICA statistics.', 'sha256:synthetic-oica-demo-v1'],
      ['DOC-USER-INPUT-SUPPLY', 'USER-INPUT', 'Manual Operational Supply & Sales Entries', 'operational-crud', 'OPERATIONAL_CRUD', 'Dynamic operational input', 'User-managed monthly and annual supply/sales/production/export figures', 'SYNTHETIC', 'Operational CRUD entries created or edited in-app; strictly separated from official Toyota disclosures.', 'sha256:operational-supply-crud-v1'],
      ['DOC-USER-INPUT-BENCHMARK', 'USER-BENCHMARK', 'Manual Operational Industry Benchmarks', 'operational-crud', 'OPERATIONAL_CRUD', 'Dynamic operational input', 'User-managed comparative industry benchmarks', 'SYNTHETIC', 'Operational CRUD benchmark entries created or edited in-app; strictly separated from official OICA statistics.', 'sha256:operational-benchmark-crud-v1'],
    ];
    for (const d of docs) {
      await db.run(
        'INSERT INTO source_documents (source_document_id, document_code, title, file_name, source_type, publication_period, business_scope, data_status, notes, checksum, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(document_code) DO NOTHING',
        ...d,
        now
      );
    }

    await db.run(
      `INSERT INTO import_batches (batch_id, source_document_id, source_type, file_name, storage_key, checksum, status, uploaded_by, started_at, completed_at, row_count, accepted_count, rejected_count, duplicate_count, sheets_json, notes_metadata)
       VALUES ('BATCH-DEMO-TOYOTA', 'DOC-DEMO-TOYOTA', 'SYNTHETIC_DEMO', 'generated-demo-data', 'seed/demo-toyota', 'sha256:synthetic-toyota-demo-v1', 'PUBLISHED', 'USR-ADMIN', ?, ?, 880, 880, 0, 0, '[]', 'Formula-generated demonstration series; not official Toyota disclosures.')`,
      now,
      now
    );
    await db.run(
      `INSERT INTO import_batches (batch_id, source_document_id, source_type, file_name, storage_key, checksum, status, uploaded_by, started_at, completed_at, row_count, accepted_count, rejected_count, duplicate_count, sheets_json, notes_metadata)
       VALUES ('BATCH-DEMO-OICA', 'DOC-DEMO-OICA', 'SYNTHETIC_DEMO', 'generated-demo-data', 'seed/demo-oica', 'sha256:synthetic-oica-demo-v1', 'PUBLISHED', 'USR-ADMIN', ?, ?, 6, 6, 0, 0, '[]', 'Illustrative industry context; not OICA statistics.')`,
      now,
      now
    );

    const annualBases: Record<string, Record<string, number>> = {
      SALES: { GLOBAL: 9650000, JAPAN: 1580000, OUTSIDE_JAPAN: 8070000, NORTH_AMERICA: 2620000, EUROPE: 1090000, ASIA: 3110000, CHINA: 1790000 },
      PRODUCTION: { GLOBAL: 9240000, JAPAN: 2980000, OUTSIDE_JAPAN: 6260000, NORTH_AMERICA: 1960000, EUROPE: 790000, ASIA: 2890000, CHINA: 1620000 },
      EXPORTS: { GLOBAL: 1850000, JAPAN: 1850000, OUTSIDE_JAPAN: 0, NORTH_AMERICA: 640000, EUROPE: 310000, ASIA: 490000, CHINA: 45000 },
      LEXUS_SALES: { GLOBAL: 745000 },
      ELECTRIFIED_SALES: { GLOBAL: 2450000 },
    };

    const annualYearMult: Record<number, number> = {
      2017: 0.96, 2018: 0.98, 2019: 1.0, 2020: 0.89, 2021: 0.97, 2022: 0.99, 2023: 1.06,
    };

    let factCounter = 1;
    const factSql = `INSERT INTO public_supply_facts (fact_id, measure_group, scope_label, region_code, country_name, period_code, period_start, period_grain, period_type, value, yoy_rate, unit, region_mapping_version, source_document_code, source_sheet, source_row_ref, import_batch_id, data_status, is_synthetic)
      VALUES (?, ?, ?, ?, NULL, ?, ?, ?, 'ACTUAL', ?, ?, 'vehicles', ?, 'DEMO-TOYOTA', ?, ?, 'BATCH-DEMO-TOYOTA', 'SYNTHETIC', 1)`;

    for (const [measure, regMap] of Object.entries(annualBases)) {
      for (const [regionCode, baseVal] of Object.entries(regMap)) {
        if (baseVal === 0 && regionCode === 'OUTSIDE_JAPAN' && measure === 'EXPORTS') continue;
        let prev = 0;
        for (const year of [2017, 2018, 2019, 2020, 2021, 2022, 2023]) {
          const elecBoost = measure === 'ELECTRIFIED_SALES' ? 1 + (year - 2017) * 0.14 : 1;
          const val = Math.round(baseVal * annualYearMult[year] * (measure === 'ELECTRIFIED_SALES' ? elecBoost * 0.65 : 1));
          const yoy = prev > 0 ? Number((((val - prev) / prev) * 100).toFixed(1)) : 1.8;
          prev = val;
          const mapping = year <= 2021 ? 'PRE_2022_01' : 'POST_2022_01';
          await db.run(
            factSql,
            `FACT-${String(factCounter++).padStart(5, '0')}`,
            measure,
            regionCode,
            regionCode,
            String(year),
            `${year}-01-01`,
            'ANNUAL',
            val,
            yoy,
            mapping,
            `${measure}_ANNUAL`,
            `R${factCounter}`
          );
        }
      }
    }

    const seasonal12 = [0.91, 0.88, 1.09, 0.96, 0.98, 1.04, 1.01, 0.92, 1.05, 1.03, 1.06, 1.07];
    const monthlySeriesRows: { regionCode: string; periodCode: string; value: number }[] = [];
    for (const [measure, regMap] of Object.entries(annualBases)) {
      for (const [regionCode, annualBase] of Object.entries(regMap)) {
        if (annualBase === 0 && regionCode === 'OUTSIDE_JAPAN' && measure === 'EXPORTS') continue;
        const monthlyBase = Math.round((annualBase * (measure === 'ELECTRIFIED_SALES' ? 1.55 : 1.07)) / 12);
        const growth = measure === 'ELECTRIFIED_SALES' ? 0.14 : 0.028;
        const series = generateMonthlySeries(2024, 1, 33, monthlyBase, growth, seasonal12);
        for (const pt of series) {
          await db.run(
            factSql,
            `FACT-${String(factCounter++).padStart(5, '0')}`,
            measure,
            regionCode,
            regionCode,
            pt.periodCode,
            pt.periodStart,
            'MONTHLY',
            pt.value,
            pt.yoyRate,
            'POST_2022_01',
            `${measure}_MONTHLY`,
            `R${factCounter}`
          );
          if (measure === 'SALES' && regionCode === 'GLOBAL') {
            monthlySeriesRows.push({ regionCode, periodCode: pt.periodCode, value: pt.value });
          }
        }
      }
    }


    const oicaSql =
      "INSERT INTO industry_production_benchmarks (benchmark_id, country_or_region, vehicle_category, period_label, ytd_value, variation_pct, unit, source_document_code, source_sheet, source_row_ref, import_batch_id, data_status, is_synthetic) VALUES (?, ?, ?, ?, ?, ?, 'vehicles', 'DEMO-OICA', 'DEMO_SEED', ?, 'BATCH-DEMO-OICA', 'SYNTHETIC', 1)";
    const oicaRows: [string, string, string, string, number, number, string][] = [
      ['OICA-01', 'World Total', 'All Vehicles', '2025 FY', 93948210, 1.8, 'R12'],
      ['OICA-02', 'Japan', 'All Vehicles', '2025 FY', 8524110, -2.1, 'R18'],
      ['OICA-03', 'USA', 'All Vehicles', '2025 FY', 10561400, 1.4, 'R24'],
      ['OICA-04', 'China', 'All Vehicles', '2025 FY', 31282000, 3.7, 'R29'],
      ['OICA-05', 'Europe Total', 'All Vehicles', '2025 FY', 17320450, -0.9, 'R35'],
      ['OICA-06', 'World Total', 'Passenger Cars', '2026 YTD (Q3)', 52410000, 2.2, 'R41'],
    ];
    for (const row of oicaRows) await db.run(oicaSql, ...row);

    const facSql = "INSERT INTO factories (factory_id, factory_code, factory_name, region_id, location_label, process_scope, status, data_status, is_synthetic) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 'SYNTHETIC', 1)";
    await db.run(facSql, 'FAC-001', 'FAC-TMC-01', 'Motomachi Assembly Plant (Demo)', 'REG_JP', 'Toyota City, Aichi, Japan', 'TNGA Hybrid & BEV Final Assembly');
    await db.run(facSql, 'FAC-002', 'FAC-TMMK-01', 'Georgetown Assembly Plant (Demo)', 'REG_NA', 'Kentucky, USA', 'Midsize Hybrid Sedan & SUV Assembly');
    await db.run(facSql, 'FAC-003', 'FAC-TMUK-01', 'Burnaston Assembly Plant (Demo)', 'REG_EU', 'Derbyshire, UK', 'European Compact Hybrid Assembly');

    const modSql = "INSERT INTO vehicle_models_demo (model_id, model_code, model_name, variant_code, category_name, abc_class, status, data_status, is_synthetic) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 'SYNTHETIC', 1)";
    await db.run(modSql, 'MOD-001', 'RAV4-HV', 'RAV4 Hybrid AWD (Demo)', 'XA50-HV', 'SUV Hybrid', 'A');
    await db.run(modSql, 'MOD-002', 'CAMRY-HV', 'Camry Hybrid SE (Demo)', 'XV80-HV', 'Sedan Hybrid', 'A');
    await db.run(modSql, 'MOD-003', 'BZ4X-EV', 'bZ4X Touring BEV (Demo)', 'EA10-BEV', 'Battery EV', 'B');
    await db.run(modSql, 'MOD-004', 'COROLLA-HV', 'Corolla Cross Hybrid (Demo)', 'XG10-HV', 'Compact SUV', 'A');

    const partSql = "INSERT INTO parts_demo (part_id, part_code, part_name, category, unit, status, data_status, is_synthetic) VALUES (?, ?, ?, ?, 'units', 'ACTIVE', 'SYNTHETIC', 1)";
    await db.run(partSql, 'PRT-001', 'PRT-BAT-HV', 'NiMH/Li-Ion Hybrid Battery Pack 1.6kWh', 'Electrification');
    await db.run(partSql, 'PRT-002', 'PRT-INV-01', 'Power Control Inverter Assembly', 'Power Electronics');
    await db.run(partSql, 'PRT-003', 'PRT-TRN-CVT', 'e-CVT Hybrid Transaxle Unit', 'Drivetrain');
    await db.run(partSql, 'PRT-004', 'PRT-CHASSIS-A', 'TNGA-K Front Subframe Module', 'Chassis');
    await db.run(partSql, 'PRT-005', 'PRT-LIDAR-SEN', 'Safety Sense 3.0 Radar/Camera Suite', 'ADAS');
    await db.run(partSql, 'PRT-006', 'PRT-BEV-PACK', '71.4kWh BEV Structural Battery Pack', 'Electrification');

    const supPartSql = 'INSERT INTO supplier_parts_demo (supplier_id, part_id, lead_time_days, unit_price, is_eligible) VALUES (?, ?, ?, ?, 1)';
    await db.run(supPartSql, 'SUP-001', 'PRT-003', 14, 1420);
    await db.run(supPartSql, 'SUP-001', 'PRT-001', 18, 1850);
    await db.run(supPartSql, 'SUP-002', 'PRT-002', 12, 740);
    await db.run(supPartSql, 'SUP-002', 'PRT-005', 10, 590);
    await db.run(supPartSql, 'SUP-002', 'PRT-006', 21, 6200);
    await db.run(supPartSql, 'SUP-003', 'PRT-004', 15, 680);

    const whSql = "INSERT INTO warehouses_demo (warehouse_id, warehouse_code, warehouse_name, warehouse_type, region_id, location_label, status, data_status, is_synthetic) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 'SYNTHETIC', 1)";
    await db.run(whSql, 'WH-001', 'WH-JP-RAW', 'Nagoya Components Consolidation Hub', 'RAW_MATERIAL', 'REG_JP', 'Nagoya Port, Japan');
    await db.run(whSql, 'WH-002', 'WH-JP-FG', 'Tahara Finished Vehicle Marshaling Yard', 'FINISHED_GOODS', 'REG_JP', 'Tahara, Aichi, Japan');
    await db.run(whSql, 'WH-003', 'WH-NA-RAW', 'Georgetown Regional Parts DC', 'RAW_MATERIAL', 'REG_NA', 'Kentucky, USA');
    await db.run(whSql, 'WH-004', 'WH-DLR-01', 'Tokyo Central Dealer Compound', 'DEALER', 'REG_JP', 'Koto-ku, Tokyo, Japan');

    const dlrSql = "INSERT INTO dealers_demo (dealer_id, dealer_code, dealer_name, region_id, warehouse_id, location_label, status, data_status, is_synthetic) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 'SYNTHETIC', 1)";
    await db.run(dlrSql, 'DLR-001', 'DLR-TYO-01', 'Tokyo Mobility Flagship (Demo)', 'REG_JP', 'WH-004', 'Tokyo, Japan');
    await db.run(dlrSql, 'DLR-002', 'DLR-NA-01', 'Midwest Mobility Group (Demo)', 'REG_NA', 'WH-003', 'Chicago, IL, USA');
    await db.run(dlrSql, 'DLR-003', 'DLR-EU-01', 'EuroFleet Mobility GmbH (Demo)', 'REG_EU', null, 'Frankfurt, Germany');

    const carSql = "INSERT INTO carriers_demo (carrier_id, carrier_code, carrier_name, supported_modes, status, data_status, is_synthetic) VALUES (?, ?, ?, ?, 'ACTIVE', 'SYNTHETIC', 1)";
    await db.run(carSql, 'CAR-001', 'CAR-TOYO-TRN', 'Toyota Transport Corp (Demo)', 'ROAD,MULTIMODAL');
    await db.run(carSql, 'CAR-002', 'CAR-NYK-RORO', 'NYK Ro-Ro & Rail Logistics (Demo)', 'SEA,RAIL,MULTIMODAL');
    await db.run(carSql, 'CAR-003', 'CAR-EURO-FREIGHT', 'EuroFreight Auto Hauliers (Demo)', 'ROAD,RAIL');

    const paramSql = `INSERT INTO parameter_catalog (parameter_id, parameter_code, parameter_name, category, value_text, numeric_value, unit, market_scope, valid_from, valid_to, version, is_active, source_reference, limitation_note, data_status, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, '2026-01-01', NULL, 1, 1, ?, ?, 'CASE_REFERENCE', 'USR-ADMIN', ?)`;
    await db.run(paramSql, 'PRM-001', 'TOM16_ROAD_CO2E', 'Heavy Carrier Road Emission Factor', 'LOGISTICS', '0.062 kg CO2e per ton-km', 0.062, 'kg/tkm', 'GLOBAL', 'TOM16 §4.2', 'Literature case reference benchmark; varies by fleet fuel mix.', now);
    await db.run(paramSql, 'PRM-002', 'TOM16_LEAD_TIME_STD', 'Standard Tier-1 Milk-Run Lead Time', 'PROCUREMENT', '14 days', 14, 'days', 'JAPAN', 'TOM16 §2.1', 'Reference baseline for domestic Japanese Tier-1 parts.', now);
    await db.run(paramSql, 'PRM-003', 'TOM16_VEHICLE_MASS', 'Average Hybrid SUV Curb Mass Factor', 'LOGISTICS', '1.85 metric tons/unit', 1.85, 'tons/unit', 'GLOBAL', 'TOM16 §4.1', 'Used only when vehicle mass input is specified for CO2e estimates.', now);
    await db.run(paramSql, 'PRM-004', 'TOM16_BUFFER_DAYS', 'Recommended Safety Buffer Target', 'INVENTORY', '10 days', 10, 'days', 'GLOBAL', 'TOM16 §3.4', 'Target buffer benchmark for critical A-class components.', now);

    const bomSql = "INSERT INTO bom_headers (bom_id, model_id, revision, effective_from, effective_to, status, created_by, created_at, data_status, is_synthetic) VALUES (?, ?, ?, '2026-01-01', NULL, 'ACTIVE', 'USR-PROD', ?, 'SYNTHETIC', 1)";
    await db.run(bomSql, 'BOM-001', 'MOD-001', 'REV-A', now);
    await db.run(bomSql, 'BOM-002', 'MOD-002', 'REV-A', now);
    await db.run(bomSql, 'BOM-003', 'MOD-003', 'REV-A', now);
    await db.run(bomSql, 'BOM-004', 'MOD-004', 'REV-A', now);

    const bomItemSql = "INSERT INTO bom_items (bom_item_id, bom_id, part_id, qty_per_unit, scrap_factor, unit) VALUES (?, ?, ?, ?, ?, 'units')";
    await db.run(bomItemSql, 'BMI-01', 'BOM-001', 'PRT-001', 1, 0.02);
    await db.run(bomItemSql, 'BMI-02', 'BOM-001', 'PRT-002', 1, 0.01);
    await db.run(bomItemSql, 'BMI-03', 'BOM-001', 'PRT-003', 1, 0.0);
    await db.run(bomItemSql, 'BMI-04', 'BOM-001', 'PRT-004', 1, 0.0);
    await db.run(bomItemSql, 'BMI-05', 'BOM-001', 'PRT-005', 1, 0.0);
    await db.run(bomItemSql, 'BMI-06', 'BOM-002', 'PRT-001', 1, 0.0);
    await db.run(bomItemSql, 'BMI-07', 'BOM-002', 'PRT-002', 1, 0.0);
    await db.run(bomItemSql, 'BMI-08', 'BOM-002', 'PRT-003', 1, 0.0);
    await db.run(bomItemSql, 'BMI-09', 'BOM-002', 'PRT-004', 1, 0.0);
    await db.run(bomItemSql, 'BMI-10', 'BOM-003', 'PRT-006', 1, 0.0);
    await db.run(bomItemSql, 'BMI-11', 'BOM-003', 'PRT-002', 2, 0.0);
    await db.run(bomItemSql, 'BMI-12', 'BOM-003', 'PRT-005', 1, 0.0);
    await db.run(bomItemSql, 'BMI-13', 'BOM-004', 'PRT-001', 1, 0.0);
    await db.run(bomItemSql, 'BMI-14', 'BOM-004', 'PRT-003', 1, 0.0);
    await db.run(bomItemSql, 'BMI-15', 'BOM-004', 'PRT-005', 1, 0.0);

    const capSql = "INSERT INTO factory_capacity_scenarios (scenario_id, scenario_code, factory_id, model_id, period_code, capacity_units, shifts_per_day, planned_downtime_hours, version, is_active, notes, data_status, is_synthetic, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, 2, 8, 1, 1, ?, 'SYNTHETIC', 1, 'USR-PROD', ?)";
    await db.run(capSql, 'CAP-001', 'CAP-TMC-RAV4-2026Q4', 'FAC-001', 'MOD-001', '2026-10', 450, 'Motomachi Line 2 baseline capacity', now);
    await db.run(capSql, 'CAP-002', 'CAP-TMC-BZ4X-2026Q4', 'FAC-001', 'MOD-003', '2026-10', 220, 'Motomachi BEV dedicated line', now);
    await db.run(capSql, 'CAP-003', 'CAP-TMMK-CAMRY-2026Q4', 'FAC-002', 'MOD-002', '2026-10', 500, 'Georgetown Hybrid Line 1', now);
    await db.run(capSql, 'CAP-004', 'CAP-TMUK-COROLLA-2026Q4', 'FAC-003', 'MOD-004', '2026-10', 360, 'Burnaston Compact Hybrid Line', now);

    const openingBalances: {
      balId: string;
      whId: string;
      itemType: 'PART' | 'FINISHED_GOOD';
      itemId: string;
      itemCode: string;
      itemName: string;
      onHand: number;
      reserved: number;
      safety: number;
      avgDaily: number;
      leadDays: number;
    }[] = [
      { balId: 'BAL-001', whId: 'WH-001', itemType: 'PART', itemId: 'PRT-001', itemCode: 'PRT-BAT-HV', itemName: 'NiMH/Li-Ion Hybrid Battery Pack 1.6kWh', onHand: 180, reserved: 0, safety: 40, avgDaily: 8, leadDays: 18 },
      { balId: 'BAL-002', whId: 'WH-001', itemType: 'PART', itemId: 'PRT-002', itemCode: 'PRT-INV-01', itemName: 'Power Control Inverter Assembly', onHand: 35, reserved: 0, safety: 30, avgDaily: 10, leadDays: 12 },
      { balId: 'BAL-003', whId: 'WH-001', itemType: 'PART', itemId: 'PRT-003', itemCode: 'PRT-TRN-CVT', itemName: 'e-CVT Hybrid Transaxle Unit', onHand: 220, reserved: 0, safety: 40, avgDaily: 8, leadDays: 14 },
      { balId: 'BAL-004', whId: 'WH-001', itemType: 'PART', itemId: 'PRT-004', itemCode: 'PRT-CHASSIS-A', itemName: 'TNGA-K Front Subframe Module', onHand: 160, reserved: 0, safety: 30, avgDaily: 7, leadDays: 15 },
      { balId: 'BAL-005', whId: 'WH-001', itemType: 'PART', itemId: 'PRT-005', itemCode: 'PRT-LIDAR-SEN', itemName: 'Safety Sense 3.0 Radar/Camera Suite', onHand: 210, reserved: 0, safety: 35, avgDaily: 9, leadDays: 10 },
      { balId: 'BAL-006', whId: 'WH-001', itemType: 'PART', itemId: 'PRT-006', itemCode: 'PRT-BEV-PACK', itemName: '71.4kWh BEV Structural Battery Pack', onHand: 12, reserved: 0, safety: 20, avgDaily: 4, leadDays: 21 },
      { balId: 'BAL-007', whId: 'WH-003', itemType: 'PART', itemId: 'PRT-001', itemCode: 'PRT-BAT-HV', itemName: 'NiMH/Li-Ion Hybrid Battery Pack 1.6kWh', onHand: 140, reserved: 0, safety: 30, avgDaily: 6, leadDays: 18 },
      { balId: 'BAL-008', whId: 'WH-002', itemType: 'FINISHED_GOOD', itemId: 'MOD-001', itemCode: 'RAV4-HV', itemName: 'RAV4 Hybrid AWD (Demo)', onHand: 48, reserved: 10, safety: 15, avgDaily: 3, leadDays: 7 },
      { balId: 'BAL-009', whId: 'WH-002', itemType: 'FINISHED_GOOD', itemId: 'MOD-002', itemCode: 'CAMRY-HV', itemName: 'Camry Hybrid SE (Demo)', onHand: 36, reserved: 0, safety: 12, avgDaily: 2.5, leadDays: 7 },
      { balId: 'BAL-010', whId: 'WH-002', itemType: 'FINISHED_GOOD', itemId: 'MOD-003', itemCode: 'BZ4X-EV', itemName: 'bZ4X Touring BEV (Demo)', onHand: 14, reserved: 0, safety: 10, avgDaily: 1.5, leadDays: 10 },
      { balId: 'BAL-011', whId: 'WH-004', itemType: 'FINISHED_GOOD', itemId: 'MOD-001', itemCode: 'RAV4-HV', itemName: 'RAV4 Hybrid AWD (Demo)', onHand: 12, reserved: 0, safety: 5, avgDaily: 1.2, leadDays: 5 },
    ];

    for (let idx = 0; idx < openingBalances.length; idx++) {
      const b = openingBalances[idx];
      await db.run(
        `INSERT INTO inventory_balances (balance_id, warehouse_id, item_type, item_id, item_code, item_name, unit, on_hand, reserved, quarantined, blocked, in_transit, version, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'units', ?, ?, 0, 0, 0, 1, ?)`,
        b.balId,
        b.whId,
        b.itemType,
        b.itemId,
        b.itemCode,
        b.itemName,
        b.onHand,
        b.reserved,
        now
      );
      await db.run(
        `INSERT INTO inventory_movements (movement_id, movement_number, warehouse_id, item_type, item_id, movement_type, qty_delta, balance_after, source_entity_type, source_entity_id, source_document_number, reversal_of_movement_id, reason, actor_id, occurred_at, idempotency_key)
         VALUES (?, ?, ?, ?, ?, 'OPENING', ?, ?, 'OPENING_BALANCE', ?, ?, NULL, 'Seeded reconciled opening inventory balance', 'USR-WH', ?, NULL)`,
        `MOV-OPEN-${String(idx + 1).padStart(3, '0')}`,
        `MOV-2026-OPEN-${String(idx + 1).padStart(3, '0')}`,
        b.whId,
        b.itemType,
        b.itemId,
        b.onHand,
        b.onHand,
        b.balId,
        `OPEN-${b.balId}`,
        now
      );
      const rop = calculateReorderPoint(b.avgDaily, b.leadDays, b.safety);
      const polId = `POL-${String(idx + 1).padStart(3, '0')}`;
      await db.run(
        `INSERT INTO stock_policies (policy_id, item_type, item_id, warehouse_id, safety_stock, reorder_point, lead_time_days, avg_daily_demand, demand_source_note, version, is_active, data_status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Derived from baseline monthly demand plan schedule (SYNTHETIC)', 1, 1, 'SYNTHETIC', ?)`,
        polId,
        b.itemType,
        b.itemId,
        b.whId,
        b.safety,
        rop,
        b.leadDays,
        b.avgDaily,
        now
      );
      const available = b.onHand - b.reserved;
      if (available < b.safety) {
        await db.run(
          `INSERT INTO stock_alerts (alert_id, warehouse_id, item_type, item_id, item_code, policy_id, severity, available_qty, threshold_qty, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'CRITICAL', ?, ?, 'OPEN', ?)`,
          `ALT-${String(idx + 1).padStart(3, '0')}`,
          b.whId,
          b.itemType,
          b.itemId,
          b.itemCode,
          polId,
          available,
          b.safety,
          now
        );
      } else if (available < rop) {
        await db.run(
          `INSERT INTO stock_alerts (alert_id, warehouse_id, item_type, item_id, item_code, policy_id, severity, available_qty, threshold_qty, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'WARNING', ?, ?, 'OPEN', ?)`,
          `ALT-${String(idx + 1).padStart(3, '0')}`,
          b.whId,
          b.itemType,
          b.itemId,
          b.itemCode,
          polId,
          available,
          rop,
          now
        );
      }
    }

    const routeSql = `INSERT INTO route_scenarios (route_scenario_id, scenario_code, origin_warehouse_id, destination_label, transport_mode, distance_km, estimated_hours, emission_factor_kg_per_tkm, emission_factor_source, version, is_active, notes, data_status, is_synthetic)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, 'SYNTHETIC', 1)`;
    await db.run(routeSql, 'RTE-001', 'RTE-TAHARA-TYO-ROAD', 'WH-002', 'Tokyo Central Dealer Compound', 'ROAD', 340, 6.5, 0.062, 'TOM16 §4.2 Road Carrier', 'Primary domestic car-carrier highway lane.');
    await db.run(routeSql, 'RTE-002', 'RTE-TAHARA-NA-SEA', 'WH-002', 'Midwest Mobility Group (via Long Beach)', 'MULTIMODAL', 9450, 384, null, null, 'Emission factor pending ocean carrier verification (renders Not calculated).');

    const fcOutput = runBaselineForecast({
      observations: monthlySeriesRows.map((r) => ({ periodCode: r.periodCode, periodGrain: 'MONTHLY', value: r.value })),
      method: 'SEASONAL_NAIVE',
      horizon: 6,
    });
    await db.run(
      `INSERT INTO forecast_runs (forecast_run_id, run_number, metric_group, region_code, input_start, input_end, horizon, frequency, method, window_size, wape, bias, evaluation_note, source_data_version, status, generated_by, generated_at, reviewed_by, reviewed_at, review_comment, data_status, is_synthetic)
       VALUES ('FC-001', 'FC-2026-001', 'SALES', 'GLOBAL', '2024-01', '2026-09', 6, 'MONTHLY', 'SEASONAL_NAIVE', NULL, ?, ?, ?, 'DEMO-TOYOTA', 'APPROVED', 'USR-SALES', ?, 'USR-ADMIN', ?, 'Baseline seasonal benchmark approved for Q4 reference.', 'SYNTHETIC', 1)`,
      fcOutput.wape,
      fcOutput.bias,
      fcOutput.evaluationNote,
      now,
      now
    );

    for (let i = 0; i < fcOutput.values.length; i++) {
      const v = fcOutput.values[i];
      await db.run(
        "INSERT INTO forecast_values (forecast_value_id, forecast_run_id, period_code, forecast_qty, actual_qty, unit) VALUES (?, 'FC-001', ?, ?, ?, 'vehicles')",
        `FCV-${String(i + 1).padStart(3, '0')}`,
        v.periodCode,
        v.forecastQty,
        v.actualQty
      );
    }

    await db.run(
      `INSERT INTO dealer_orders_demo (dealer_order_id, order_number, dealer_id, region_id, requested_period, requested_date, status, notes, created_by, created_at, approved_by, approved_at, data_status, is_synthetic)
       VALUES ('DO-001', 'DO-2026-001', 'DLR-001', 'REG_JP', '2026-10', '2026-10-18', 'APPROVED', 'Q4 flagship hybrid allocation replenishment', 'USR-SALES', ?, 'USR-ADMIN', ?, 'SYNTHETIC', 1)`,
      now,
      now
    );
    await db.run(
      `INSERT INTO dealer_order_lines (line_id, dealer_order_id, model_id, quantity, fulfilled_qty, unit)
       VALUES ('DOL-001', 'DO-001', 'MOD-001', 10, 0, 'vehicles')`
    );

    await db.run(
      `INSERT INTO dealer_orders_demo (dealer_order_id, order_number, dealer_id, region_id, requested_period, requested_date, status, notes, created_by, created_at, data_status, is_synthetic)
       VALUES ('DO-002', 'DO-2026-002', 'DLR-001', 'REG_JP', '2026-11', '2026-11-10', 'SUBMITTED', 'November Tokyo fleet pre-order', 'USR-SALES', ?, 'SYNTHETIC', 1)`,
      now
    );
    await db.run(
      `INSERT INTO dealer_order_lines (line_id, dealer_order_id, model_id, quantity, fulfilled_qty, unit)
       VALUES ('DOL-002', 'DO-002', 'MOD-002', 8, 0, 'vehicles')`
    );

    await db.run(
      `INSERT INTO demand_plans (demand_plan_id, plan_number, plan_name, period_code, region_id, forecast_run_id, version, status, created_by, created_at, approved_by, approved_at, released_by, released_at, data_status, is_synthetic)
       VALUES ('DP-001', 'DP-2026-001', '2026-10 Japan Hybrid Supply Plan', '2026-10', 'REG_JP', 'FC-001', 1, 'RELEASED_TO_PRODUCTION', 'USR-SALES', ?, 'USR-ADMIN', ?, 'USR-SALES', ?, 'SYNTHETIC', 1)`,
      now,
      now,
      now
    );
    await db.run(
      `INSERT INTO demand_plan_lines (line_id, demand_plan_id, model_id, dealer_order_id, forecast_qty, dealer_order_qty, planned_qty, unit)
       VALUES ('DPL-001', 'DP-001', 'MOD-001', 'DO-001', 40, 10, 50, 'vehicles')`
    );

    await db.run(
      `INSERT INTO demand_plans (demand_plan_id, plan_number, plan_name, period_code, region_id, forecast_run_id, version, status, created_by, created_at, approved_by, approved_at, data_status, is_synthetic)
       VALUES ('DP-002', 'DP-2026-002', '2026-11 BEV Launch Holdback Plan', '2026-11', 'REG_JP', 'FC-001', 1, 'APPROVED', 'USR-SALES', ?, 'USR-ADMIN', ?, 'SYNTHETIC', 1)`,
      now,
      now
    );
    await db.run(
      `INSERT INTO demand_plan_lines (line_id, demand_plan_id, model_id, dealer_order_id, forecast_qty, dealer_order_qty, planned_qty, unit)
       VALUES ('DPL-002', 'DP-002', 'MOD-003', NULL, 25, 0, 25, 'vehicles')`
    );

    await db.run(
      `INSERT INTO supplier_assessments (assessment_id, assessment_number, supplier_id, assessment_period, rubric_version, total_score, status, assessor_id, reviewer_id, reviewed_at, notes, created_at, data_status, is_synthetic)
       VALUES ('ASM-001', 'ASM-2026-001', 'SUP-001', '2026-Q3', 'SDB25_RUBRIC_V1', 84.5, 'REVIEWED', 'USR-PROC', 'USR-ADMIN', ?, 'Minor traceability gap on Tier-2 heat-treat certificates.', ?, 'SYNTHETIC', 1)`,
      now,
      now
    );
    await db.run(
      `INSERT INTO supplier_assessment_items (item_id, assessment_id, rubric_category, score, finding, has_finding, evidence_reference)
       VALUES ('ASMI-01', 'ASM-001', 'Delivery Reliability', 92, 'On-time milk-run SLA met', 0, 'DOC-SDB25'),
              ('ASMI-02', 'ASM-001', 'Sub-tier Lot Traceability', 77, 'Manual batch log delay in transaxle sub-lot', 1, 'AUDIT-Q3-LOT')`
    );

    await db.run(
      `INSERT INTO supplier_assessments (assessment_id, assessment_number, supplier_id, assessment_period, rubric_version, total_score, status, assessor_id, notes, created_at, data_status, is_synthetic)
       VALUES ('ASM-002', 'ASM-2026-002', 'SUP-002', '2026-Q3', 'SDB25_RUBRIC_V1', 79.0, 'SUBMITTED', 'USR-PROC', 'Battery thermal test calibration due for annual recertification.', ?, 'SYNTHETIC', 1)`,
      now
    );
    await db.run(
      `INSERT INTO supplier_assessment_items (item_id, assessment_id, rubric_category, score, finding, has_finding, evidence_reference)
       VALUES ('ASMI-03', 'ASM-002', 'Quality & Safety Calibration', 79, 'Thermal chamber calibration due', 1, 'LAB-CAL-2026')`
    );

    await db.run(
      `INSERT INTO corrective_actions (action_id, action_number, assessment_id, supplier_id, title, description, owner_id, due_date, status, created_at, data_status, is_synthetic)
       VALUES ('CAR-001', 'CAR-2026-001', 'ASM-001', 'SUP-001', 'Automate Tier-2 Heat-Treat Lot Barcode Scan', 'Upload digital barcode SOP and sample scan export for e-CVT sub-lots.', 'USR-SUP-A', '2026-10-30', 'ASSIGNED', ?, 'SYNTHETIC', 1),
              ('CAR-002', 'CAR-2026-002', 'ASM-002', 'SUP-002', 'Submit ISO-17025 Thermal Chamber Certificate', 'Provide renewed calibration certificate for inverter/battery test bay.', 'USR-SUP-B', '2026-11-05', 'ASSIGNED', ?, 'SYNTHETIC', 1)`,
      now,
      now
    );

    await db.run(
      `INSERT INTO purchase_requests (pr_id, pr_number, source_type, source_mrp_run_id, status, requested_by, requested_at, approved_by, approved_at, notes, data_status, is_synthetic)
       VALUES ('PR-001', 'PR-2026-001', 'MANUAL', NULL, 'CONVERTED_TO_PO', 'USR-PROC', ?, 'USR-ADMIN', ?, 'Replenishment for Nagoya inverter & transaxle buffer', 'SYNTHETIC', 1)`,
      now,
      now
    );
    await db.run(
      `INSERT INTO purchase_request_lines (pr_line_id, pr_id, part_id, warehouse_id, material_requirement_id, quantity, unit, need_by_date)
       VALUES ('PRL-001', 'PR-001', 'PRT-003', 'WH-001', NULL, 40, 'units', '2026-10-20'),
              ('PRL-002', 'PR-001', 'PRT-002', 'WH-001', NULL, 60, 'units', '2026-10-22')`
    );

    await db.run(
      `INSERT INTO purchase_orders (po_id, po_number, pr_id, supplier_id, warehouse_id, order_date, expected_delivery_date, status, created_by, created_at, approved_by, approved_at, sent_at, data_status, is_synthetic)
       VALUES ('PO-001', 'PO-2026-001', 'PR-001', 'SUP-001', 'WH-001', '2026-10-01', '2026-10-18', 'SENT', 'USR-PROC', ?, 'USR-ADMIN', ?, ?, 'SYNTHETIC', 1),
              ('PO-002', 'PO-2026-002', 'PR-001', 'SUP-002', 'WH-001', '2026-10-01', '2026-10-20', 'SENT', 'USR-PROC', ?, 'USR-ADMIN', ?, ?, 'SYNTHETIC', 1)`,
      now,
      now,
      now,
      now,
      now,
      now
    );
    await db.run(
      `INSERT INTO purchase_order_lines (po_line_id, po_id, pr_line_id, part_id, ordered_qty, confirmed_qty, received_qty, unit)
       VALUES ('POLN-001', 'PO-001', 'PRL-001', 'PRT-003', 40, 0, 0, 'units'),
              ('POLN-002', 'PO-002', 'PRL-002', 'PRT-002', 60, 0, 0, 'units')`
    );

    await db.run(
      `INSERT INTO production_plans (production_plan_id, plan_number, demand_plan_id, factory_id, capacity_scenario_id, period_code, horizon_months, version, is_frozen, status, created_by, created_at, approved_by, approved_at, released_at, data_status, is_synthetic)
       VALUES ('PP-001', 'PP-2026-001', 'DP-001', 'FAC-001', 'CAP-001', '2026-10', 3, 1, 0, 'RELEASED', 'USR-PROD', ?, 'USR-ADMIN', ?, ?, 'SYNTHETIC', 1)`,
      now,
      now,
      now
    );
    await db.run(
      `INSERT INTO production_plan_lines (line_id, production_plan_id, model_id, month_code, planned_qty, unit)
       VALUES ('PPL-001', 'PP-001', 'MOD-001', '2026-10', 50, 'vehicles')`
    );

    await db.run(
      `INSERT INTO mrp_runs (mrp_run_id, run_number, production_plan_id, bom_snapshot_json, stock_snapshot_json, policy_snapshot_json, status, run_by, run_at, data_status, is_synthetic)
       VALUES ('MRP-001', 'MRP-2026-001', 'PP-001', '{"bomId":"BOM-001","revision":"REV-A"}', '{"warehouse":"WH-001","capturedAt":"2026-10-01T08:00:00Z"}', '{"source":"stock_policies_v1"}', 'SUCCEEDED', 'USR-PROD', ?, 'SYNTHETIC', 1)`,
      now
    );
    await db.run(
      `INSERT INTO material_requirements (requirement_id, mrp_run_id, part_id, bom_id, gross_requirement, available_stock, reserved_stock, confirmed_inbound, safety_stock, net_requirement, status, unit, need_by_date, linked_pr_id)
       VALUES ('MR-001', 'MRP-001', 'PRT-001', 'BOM-001', 51, 180, 0, 0, 40, 0, 'AVAILABLE', 'units', '2026-10-12', NULL),
              ('MR-002', 'MRP-001', 'PRT-002', 'BOM-001', 50.5, 35, 0, 0, 30, 45.5, 'SHORTAGE', 'units', '2026-10-12', NULL),
              ('MR-003', 'MRP-001', 'PRT-003', 'BOM-001', 50, 220, 0, 0, 40, 0, 'AVAILABLE', 'units', '2026-10-12', NULL),
              ('MR-004', 'MRP-001', 'PRT-004', 'BOM-001', 50, 160, 0, 0, 30, 0, 'AVAILABLE', 'units', '2026-10-12', NULL),
              ('MR-005', 'MRP-001', 'PRT-005', 'BOM-001', 50, 210, 0, 0, 35, 0, 'AVAILABLE', 'units', '2026-10-12', NULL)`
    );

    await db.run(
      `INSERT INTO production_orders (production_order_id, order_number, production_plan_id, model_id, factory_id, bom_id, mrp_run_id, planned_qty, completed_qty, status, created_by, created_at, data_status, is_synthetic)
       VALUES ('MFG-001', 'MFG-2026-001', 'PP-001', 'MOD-001', 'FAC-001', 'BOM-001', 'MRP-001', 20, 0, 'PLANNED', 'USR-PROD', ?, 'SYNTHETIC', 1)`,
      now
    );

    await db.run(
      `INSERT INTO inventory_reservations (reservation_id, source_type, source_id, warehouse_id, item_type, item_id, reserved_qty, released_qty, status, created_by, created_at)
       VALUES ('RES-001', 'ALLOCATION', 'ALLOC-001', 'WH-002', 'FINISHED_GOOD', 'MOD-001', 10, 0, 'ACTIVE', 'USR-LOG', ?)`,
      now
    );
    await db.run(
      `INSERT INTO allocation_plans (allocation_id, allocation_number, dealer_order_id, warehouse_id, model_id, requested_qty, allocated_qty, is_partial, status, reservation_id, created_by, approved_by, created_at, data_status, is_synthetic)
       VALUES ('ALLOC-001', 'ALC-2026-001', 'DO-001', 'WH-002', 'MOD-001', 10, 10, 0, 'RESERVED', 'RES-001', 'USR-LOG', 'USR-ADMIN', ?, 'SYNTHETIC', 1)`,
      now
    );
    await db.run(
      `INSERT INTO shipments_demo (shipment_id, shipment_number, allocation_id, origin_warehouse_id, dealer_id, carrier_id, route_scenario_id, transport_mode, model_id, planned_qty, dispatched_qty, delivered_qty, rejected_qty, planned_dispatch_at, promised_delivery_at, status, created_by, created_at, data_status, is_synthetic)
       VALUES ('SHP-001', 'SHP-2026-001', 'ALLOC-001', 'WH-002', 'DLR-001', 'CAR-001', 'RTE-001', 'ROAD', 'MOD-001', 10, 0, 0, 0, '2026-10-05T09:00:00.000Z', '2026-10-06T16:00:00.000Z', 'READY', 'USR-LOG', ?, 'SYNTHETIC', 1)`,
      now
    );

    await db.run(
      `INSERT INTO approvals (approval_id, entity_type, entity_id, entity_number, required_role_code, status, submitted_by, submitted_at, comment)
       VALUES ('APR-001', 'DEALER_ORDER', 'DO-002', 'DO-2026-002', 'SALES_PLANNER', 'PENDING', 'USR-SALES', ?, 'Awaiting approval for November Tokyo fleet pre-order')`,
      now
    );

    await db.run(
      `INSERT INTO notifications (notification_id, recipient_user_id, title, message, target_route, entity_type, entity_id, is_read, created_at)
       VALUES ('NOTIF-001', 'USR-ADMIN', 'Pending Dealer Order Approval', 'DO-2026-002 (Tokyo Mobility Flagship) awaits review.', '/app/approvals', 'DEALER_ORDER', 'DO-002', 0, ?),
              ('NOTIF-002', 'USR-SUP-A', 'New Purchase Order Received', 'PO-2026-001 (40 units e-CVT Transaxle) is ready for ETA confirmation.', '/supplier/purchase-orders/PO-001', 'PURCHASE_ORDER', 'PO-001', 0, ?),
              ('NOTIF-003', 'USR-WH', 'Critical Stock Alert: BEV Battery Pack', 'PRT-BEV-PACK available stock (12) is below safety threshold (20).', '/app/inventory/alerts', 'STOCK_ALERT', 'ALT-006', 0, ?)`,
      now,
      now,
      now
    );

    await db.run(
      `INSERT INTO workflow_events (event_id, event_type, aggregate_type, aggregate_id, previous_status, new_status, correlation_id, actor_id, occurred_at, schema_version, payload_json)
       VALUES ('WEVT-001', 'DemandPlanReleased', 'DEMAND_PLAN', 'DP-001', 'APPROVED', 'RELEASED_TO_PRODUCTION', 'CORR-SEED-001', 'USR-SALES', ?, 1, '{"planNumber":"DP-2026-001"}'),
              ('WEVT-002', 'ProductionPlanReleased', 'PRODUCTION_PLAN', 'PP-001', 'APPROVED', 'RELEASED', 'CORR-SEED-001', 'USR-ADMIN', ?, 1, '{"planNumber":"PP-2026-001"}')`,
      now,
      now
    );

    await db.run(
      `INSERT INTO audit_logs (audit_id, actor_id, actor_email, action, entity_type, entity_id, before_json, after_json, reason, request_id, correlation_id, occurred_at)
       VALUES ('AUD-001', 'USR-ADMIN', ?, 'SYSTEM_SEED_INITIALIZED', 'SYSTEM', 'SCM_NEXUS', NULL, '{"snapshot":"TS202609","roles":8,"users":9}', 'Initial demo database seed completed; formula-generated examples are synthetic', 'REQ-SEED-001', 'CORR-SEED-001', ?)`,
      seedAdminEmail,
      now
    );
  });

  await ensureV2SeedExtensions(db);
  if (production) await ensureProductionAdmin(db, initialAdmin);
}

async function ensureV2SeedExtensions(db: DbClient): Promise<void> {
  const now = '2026-10-01T08:00:00.000Z';
  await withTransaction(db, async () => {
    await upsertPublicSupplierAggregates(db);

    await db.run(
      `INSERT INTO workflow_settings (setting_id, entity_type, required_role_code, prevent_self_approval, updated_by, updated_at)
       VALUES ('WFS-TRANSFER', 'STOCK_TRANSFER', 'WAREHOUSE_STAFF', 1, 'USR-ADMIN', ?)
       ON CONFLICT DO NOTHING`,
      now
    );

    await db.run(
      `INSERT INTO workflow_settings (setting_id, entity_type, required_role_code, prevent_self_approval, updated_by, updated_at)
       VALUES ('WFS-DEALER-SWAP', 'DEALER_STOCK_SWAP', 'WAREHOUSE_STAFF', 1, 'USR-ADMIN', ?)
       ON CONFLICT DO NOTHING`,
      now
    );

    const extraRegions: [string, string, string][] = [
      ['REG_LA', 'LATIN_AMERICA', 'Latin America'],
      ['REG_OC', 'OCEANIA', 'Oceania'],
      ['REG_ME', 'MIDDLE_EAST', 'Middle East'],
      ['REG_AF', 'AFRICA', 'Africa'],
      ['REG_OTH', 'OTHER', 'Other Regions'],
    ];
    for (const [regionId, regionCode, regionName] of extraRegions) {
      await db.run(
        `INSERT INTO regions (region_id, region_code, region_name, mapping_version, is_active)
         VALUES (?, ?, ?, 'POST_2022_01', 1)
         ON CONFLICT DO NOTHING`,
        regionId,
        regionCode,
        regionName
      );
    }

    await db.run(
      `INSERT INTO source_documents (source_document_id, document_code, title, file_name, source_type, publication_period, business_scope, data_status, notes, checksum, created_at)
       VALUES ('DOC-USER-INPUT-SUPPLY', 'USER-INPUT', 'Manual Operational Supply & Sales Entries', 'operational-crud', 'OPERATIONAL_CRUD', 'Dynamic operational input', 'User-managed monthly and annual supply/sales/production/export figures', 'SYNTHETIC', 'Operational CRUD entries created or edited in-app; strictly separated from official Toyota disclosures.', 'sha256:operational-supply-crud-v1', ?)
       ON CONFLICT(document_code) DO NOTHING`,
      now
    );
    await db.run(
      `INSERT INTO source_documents (source_document_id, document_code, title, file_name, source_type, publication_period, business_scope, data_status, notes, checksum, created_at)
       VALUES ('DOC-USER-INPUT-BENCHMARK', 'USER-BENCHMARK', 'Manual Operational Industry Benchmarks', 'operational-crud', 'OPERATIONAL_CRUD', 'Dynamic operational input', 'User-managed comparative industry benchmarks', 'SYNTHETIC', 'Operational CRUD benchmark entries created or edited in-app; strictly separated from official OICA statistics.', 'sha256:operational-benchmark-crud-v1', ?)
       ON CONFLICT(document_code) DO NOTHING`,
      now
    );

    const defaultPartPrices: [string, string, number][] = [
      ['SUP-001', 'PRT-003', 1420],
      ['SUP-001', 'PRT-001', 1850],
      ['SUP-002', 'PRT-002', 740],
      ['SUP-002', 'PRT-005', 590],
      ['SUP-002', 'PRT-006', 6200],
      ['SUP-003', 'PRT-004', 680],
    ];
    for (const [supId, partId, price] of defaultPartPrices) {
      await db.run(
        'UPDATE supplier_parts_demo SET unit_price = ? WHERE supplier_id = ? AND part_id = ? AND unit_price IS NULL',
        price,
        supId,
        partId
      );
    }

    await db.run(
      `INSERT INTO warehouses_demo (warehouse_id, warehouse_code, warehouse_name, warehouse_type, region_id, location_label, status, data_status, is_synthetic)
       VALUES ('WH-005', 'WH-DLR-02', 'Yokohama Bay Dealer Compound', 'DEALER', 'REG_JP', 'Naka-ku, Yokohama, Japan', 'ACTIVE', 'SYNTHETIC', 1)
       ON CONFLICT DO NOTHING`
    );

    await db.run(
      `INSERT INTO dealers_demo (dealer_id, dealer_code, dealer_name, region_id, warehouse_id, location_label, status, data_status, is_synthetic)
       VALUES ('DLR-004', 'DLR-YOK-01', 'Yokohama Harbor Mobility (Demo)', 'REG_JP', 'WH-005', 'Yokohama, Japan', 'ACTIVE', 'SYNTHETIC', 1)
       ON CONFLICT DO NOTHING`
    );

    const extraBalances = [
      {
        balId: 'BAL-012',
        whId: 'WH-004',
        itemType: 'FINISHED_GOOD',
        itemId: 'MOD-002',
        itemCode: 'CAMRY-HV',
        itemName: 'Camry Hybrid SE (Demo)',
        onHand: 2,
        safety: 6,
        avgDaily: 1.5,
        leadDays: 5,
      },
      {
        balId: 'BAL-013',
        whId: 'WH-005',
        itemType: 'FINISHED_GOOD',
        itemId: 'MOD-002',
        itemCode: 'CAMRY-HV',
        itemName: 'Camry Hybrid SE (Demo)',
        onHand: 18,
        safety: 4,
        avgDaily: 1.0,
        leadDays: 5,
      },
    ];

    for (const b of extraBalances) {
      const existingBal = await db.get('SELECT balance_id FROM inventory_balances WHERE balance_id = ?', b.balId);
      if (!existingBal) {
        await db.run(
          `INSERT INTO inventory_balances (balance_id, warehouse_id, item_type, item_id, item_code, item_name, unit, on_hand, reserved, quarantined, blocked, in_transit, version, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'units', ?, 0, 0, 0, 0, 1, ?)`,
          b.balId,
          b.whId,
          b.itemType,
          b.itemId,
          b.itemCode,
          b.itemName,
          b.onHand,
          now
        );

        await db.run(
          `INSERT INTO inventory_movements (movement_id, movement_number, warehouse_id, item_type, item_id, movement_type, qty_delta, balance_after, source_entity_type, source_entity_id, source_document_number, reversal_of_movement_id, reason, actor_id, occurred_at, idempotency_key)
           VALUES (?, ?, ?, ?, ?, 'OPENING', ?, ?, 'OPENING_BALANCE', ?, ?, NULL, 'Seeded dealer swap opening balance', 'USR-WH', ?, NULL)`,
          `MOV-${b.balId}`,
          `MOV-2026-${b.balId}`,
          b.whId,
          b.itemType,
          b.itemId,
          b.onHand,
          b.onHand,
          b.balId,
          `OPEN-${b.balId}`,
          now
        );

        const rop = calculateReorderPoint(b.avgDaily, b.leadDays, b.safety);
        const polId = `POL-${b.balId}`;
        await db.run(
          `INSERT INTO stock_policies (policy_id, item_type, item_id, warehouse_id, safety_stock, reorder_point, lead_time_days, avg_daily_demand, demand_source_note, version, is_active, data_status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Dealer compound stock policy (SYNTHETIC)', 1, 1, 'SYNTHETIC', ?)
           ON CONFLICT DO NOTHING`,
          polId,
          b.itemType,
          b.itemId,
          b.whId,
          b.safety,
          rop,
          b.leadDays,
          b.avgDaily,
          now
        );

        if (b.onHand < b.safety) {
          await db.run(
            `INSERT INTO stock_alerts (alert_id, warehouse_id, item_type, item_id, item_code, policy_id, severity, available_qty, threshold_qty, status, created_at)
             VALUES (?, ?, ?, ?, ?, ?, 'CRITICAL', ?, ?, 'OPEN', ?)
             ON CONFLICT DO NOTHING`,
            `ALT-${b.balId}`,
            b.whId,
            b.itemType,
            b.itemId,
            b.itemCode,
            polId,
            b.onHand,
            b.safety,
            now
          );
        }
      }
    }

    const linRow = await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM data_lineage');
    if (Number(linRow?.cnt ?? 0) === 0) {
      const linSql = `INSERT INTO data_lineage (lineage_id, entity_type, entity_id, source_document_id, source_document_code, source_file, source_sheet_or_page, source_row_reference, source_column_reference, source_period, period_grain, period_type, unit, import_batch_id, region_mapping_version, data_status, is_synthetic, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'USR-ADMIN', ?)
        ON CONFLICT DO NOTHING`;
      await db.run(linSql, 'LIN-001', 'FORECAST_RUN', 'FC-001', 'DOC-DEMO-TOYOTA', 'DEMO-TOYOTA', 'generated-demo-data', 'DEMO_SEED', '2024-01..2026-09', 'GLOBAL', '2026-09', 'MONTHLY', 'ACTUAL', 'vehicles', 'BATCH-DEMO-TOYOTA', 'POST_2022_01', 'SYNTHETIC', 1, now);
      await db.run(linSql, 'LIN-002', 'DEMAND_PLAN', 'DP-001', 'DOC-DEMO-TOYOTA', 'DEMO-TOYOTA', 'generated-demo-data', 'DEMO_SEED', 'FC-001 + DO-001', 'JAPAN', '2026-10', 'MONTHLY', 'ACTUAL', 'vehicles', 'BATCH-DEMO-TOYOTA', 'POST_2022_01', 'SYNTHETIC', 1, now);
      await db.run(linSql, 'LIN-003', 'PRODUCTION_PLAN', 'PP-001', 'DOC-DEMO-TOYOTA', 'DEMO-TOYOTA', 'generated-demo-data', 'Derived from DP-001', 'FAC-001/CAP-001', 'JAPAN', '2026-10', 'MONTHLY', 'ACTUAL', 'vehicles', 'BATCH-DEMO-TOYOTA', 'POST_2022_01', 'SYNTHETIC', 1, now);
      await db.run(linSql, 'LIN-004', 'MRP_RUN', 'MRP-001', 'DOC-TOM16', 'TOM16', 'TOM16_Reference.pdf', 'BOM-001 + WH-001', 'MR-001..MR-005', 'JAPAN', '2026-10', 'MONTHLY', 'ACTUAL', 'units', null, 'POST_2022_01', 'SYNTHETIC', 1, now);
      await db.run(linSql, 'LIN-005', 'PARAMETER', 'PRM-001', 'DOC-TOM16', 'TOM16', 'TOM16_Reference.pdf', 'Section 4.2', 'Table 4.2', 'Road CO2e', '2026', 'ANNUAL', 'ACTUAL', 'kg/tkm', null, 'POST_2022_01', 'CASE_REFERENCE', 0, now);
      await db.run(linSql, 'LIN-006', 'OICA_BENCHMARK', 'OICA-01', 'DOC-DEMO-OICA', 'DEMO-OICA', 'generated-demo-data', 'DEMO_SEED', 'R12', 'World Total', '2025 FY', 'ANNUAL', 'YTD', 'vehicles', 'BATCH-DEMO-OICA', null, 'SYNTHETIC', 1, now);
      await db.run(linSql, 'LIN-007', 'SUPPLIER_ASSESSMENT', 'ASM-001', 'DOC-SDB25', 'SDB25', 'SDB25.pdf', 'p.84-85', 'Rubric V1', 'Tier-1 Aggregate', 'FY2025', 'ANNUAL', 'ACTUAL', 'score', null, 'POST_2022_01', 'SYNTHETIC', 1, now);
    }
  });
}
