import type { DbClient } from '../db/adapter.ts';
import type { AuthUser } from './authService.ts';
import { AppError } from './helpers.ts';

export function isGlobalScope(actor: AuthUser): boolean {
  return !actor.regionScope || actor.regionScope.toUpperCase() === 'GLOBAL';
}

export async function resolveRegionCode(db: DbClient, regionIdOrCode: string | null | undefined): Promise<string | null> {
  if (!regionIdOrCode) return null;
  const row = await db.get<{ region_code: string }>(
    'SELECT region_code FROM regions WHERE region_id = ? OR upper(region_code) = upper(?)',
    regionIdOrCode,
    regionIdOrCode
  );
  return row?.region_code ?? regionIdOrCode.toUpperCase();
}

export async function assertRegionScope(
  db: DbClient,
  actor: AuthUser,
  targetRegionIdOrCode: string | null | undefined,
  entityLabel = 'record'
): Promise<void> {
  if (isGlobalScope(actor)) return;
  const targetCode = await resolveRegionCode(db, targetRegionIdOrCode);
  if (!targetCode || targetCode === 'GLOBAL') return;
  if (targetCode !== actor.regionScope!.toUpperCase()) {
    throw new AppError(
      403,
      'OUT_OF_REGION_SCOPE',
      `User ${actor.email} is scoped to region ${actor.regionScope} and cannot access or modify ${entityLabel} in ${targetCode}.`
    );
  }
}

export async function assertWarehouseScope(
  db: DbClient,
  actor: AuthUser,
  warehouseId: string,
  label = 'warehouse'
): Promise<void> {
  const wh = await db.get<{ region_id: string; warehouse_code: string }>(
    'SELECT region_id, warehouse_code FROM warehouses_demo WHERE warehouse_id = ?',
    warehouseId
  );
  if (!wh) throw new AppError(404, 'NOT_FOUND', `Warehouse ${warehouseId} not found.`);
  await assertRegionScope(db, actor, wh.region_id, `${label} (${wh.warehouse_code})`);
}

export async function assertFactoryScope(db: DbClient, actor: AuthUser, factoryId: string): Promise<void> {
  const fac = await db.get<{ region_id: string; factory_code: string }>(
    'SELECT region_id, factory_code FROM factories WHERE factory_id = ?',
    factoryId
  );
  if (!fac) throw new AppError(404, 'NOT_FOUND', `Factory ${factoryId} not found.`);
  await assertRegionScope(db, actor, fac.region_id, `factory (${fac.factory_code})`);
}

export async function assertDealerScope(db: DbClient, actor: AuthUser, dealerId: string): Promise<void> {
  const dlr = await db.get<{ region_id: string; dealer_code: string }>(
    'SELECT region_id, dealer_code FROM dealers_demo WHERE dealer_id = ?',
    dealerId
  );
  if (!dlr) throw new AppError(404, 'NOT_FOUND', `Dealer ${dealerId} not found.`);
  await assertRegionScope(db, actor, dlr.region_id, `dealer (${dlr.dealer_code})`);
}

export function getAllowedApprovalEntityTypes(actor: AuthUser): string[] {
  if (actor.permissions.includes('approvals.decide') || actor.roleCode === 'MANAGEMENT_AUDITOR') {
    return [
      'DEMAND_PLAN',
      'DEALER_ORDER',
      'PURCHASE_REQUEST',
      'PURCHASE_ORDER',
      'PRODUCTION_PLAN',
      'STOCK_ADJUSTMENT',
      'STOCK_TRANSFER',
      'DEALER_STOCK_SWAP',
      'ALLOCATION_PLAN',
    ];
  }
  const allowed: string[] = [];
  if (actor.permissions.includes('demand.approve')) allowed.push('DEMAND_PLAN', 'DEALER_ORDER');
  if (actor.permissions.includes('procurement.approve')) allowed.push('PURCHASE_REQUEST', 'PURCHASE_ORDER');
  if (actor.permissions.includes('production.approve')) allowed.push('PRODUCTION_PLAN');
  if (actor.permissions.includes('inventory.approve')) allowed.push('STOCK_ADJUSTMENT', 'STOCK_TRANSFER', 'DEALER_STOCK_SWAP');
  if (actor.permissions.includes('logistics.approve')) allowed.push('ALLOCATION_PLAN', 'DEALER_STOCK_SWAP');
  return [...new Set(allowed)];
}

