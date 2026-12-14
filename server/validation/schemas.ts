import { z } from 'zod';
import { AppError } from '../services/helpers.ts';

export function parseOrThrow<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    const first = result.error.issues[0];
    const field = first?.path?.join('.') || 'payload';
    throw new AppError(400, 'VALIDATION_ERROR', `${field}: ${first?.message || 'Invalid input.'}`, result.error.issues);
  }
  return result.data;
}

const nonEmptyStr = z.string().trim().min(1);
const optionalNullableStr = z.string().trim().optional().nullable();
const optionalNullableNum = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : v),
  z.coerce.number().finite().nullable().optional()
);
const activeStatusEnum = z.enum(['ACTIVE', 'INACTIVE']);
const itemTypeEnum = z.enum(['PART', 'FINISHED_GOOD']);
const measureGroupEnum = z.enum(['SALES', 'PRODUCTION', 'EXPORTS', 'LEXUS_SALES', 'ELECTRIFIED_SALES']);
const supplySourceModeEnum = z.enum(['COMBINED', 'OFFICIAL', 'OPERATIONAL', 'USER_INPUT']);

// ---------------------------------------------------------------------------
// Auth & Profile
// ---------------------------------------------------------------------------
export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required.'),
  password: z.string().min(1, 'Password is required.'),
});

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(2, 'Display name must be at least 2 characters.').max(120),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.'),
  newPassword: z.string().min(10, 'New password must be at least 10 characters.').max(128),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Valid email is required.'),
});

export const resetPasswordSchema = z.object({
  token: nonEmptyStr,
  newPassword: z.string().min(10, 'New password must be at least 10 characters.').max(128),
});

// ---------------------------------------------------------------------------
// Module 1: Demand, Dynamic Supply Facts & Forecasts
// ---------------------------------------------------------------------------
export const supplyFactCreateSchema = z.object({
  measureGroup: measureGroupEnum,
  regionCode: nonEmptyStr.max(40),
  periodCode: z.string().trim().regex(/^(\d{4}|\d{4}-\d{2})$/, 'periodCode must be YYYY or YYYY-MM.'),
  periodGrain: z.enum(['ANNUAL', 'MONTHLY']).optional(),
  value: z.coerce.number().finite().min(0, 'Value must be non-negative.'),
  yoyRate: optionalNullableNum,
  countryName: optionalNullableStr,
  unit: z.string().trim().min(1).max(32).optional(),
  notes: z.string().trim().max(240).optional(),
});

export const supplyFactUpdateSchema = z
  .object({
    measureGroup: measureGroupEnum.optional(),
    regionCode: nonEmptyStr.max(40).optional(),
    periodCode: z
      .string()
      .trim()
      .regex(/^(\d{4}|\d{4}-\d{2})$/, 'periodCode must be YYYY or YYYY-MM.')
      .optional(),
    periodGrain: z.enum(['ANNUAL', 'MONTHLY']).optional(),
    value: z.coerce.number().finite().min(0, 'Value must be non-negative.').optional(),
    yoyRate: optionalNullableNum,
    countryName: optionalNullableStr,
    unit: z.string().trim().min(1).max(32).optional(),
    notes: z.string().trim().max(240).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: 'At least one field must be provided for update.' });

export const supplySourceModeQuerySchema = supplySourceModeEnum.optional();

export const forecastRunSchema = z.object({
  metricGroup: measureGroupEnum.default('SALES'),
  regionCode: nonEmptyStr.default('GLOBAL'),
  horizon: z.coerce.number().int().min(1).max(24).default(6),
  method: z.enum(['SEASONAL_NAIVE', 'MOVING_AVERAGE', 'EXPONENTIAL_SMOOTHING']).default('SEASONAL_NAIVE'),
  windowSize: z.coerce.number().int().min(2).max(12).optional(),
  alpha: z.coerce.number().finite().min(0.05).max(0.95).optional(),
  sourceMode: z.enum(['AUTO', 'OFFICIAL', 'OPERATIONAL', 'COMBINED']).optional(),
  runSync: z.boolean().optional(),
});

export const forecastReviewSchema = z.object({
  status: z.enum(['UNDER_REVIEW', 'APPROVED', 'REJECTED', 'SUPERSEDED']),
  comment: z.string().trim().max(500).optional(),
});

const dealerOrderLineSchema = z.object({
  modelId: nonEmptyStr,
  quantity: z.coerce.number().positive(),
});

export const dealerOrderCreateSchema = z.object({
  dealerId: nonEmptyStr,
  regionId: nonEmptyStr,
  requestedPeriod: nonEmptyStr,
  requestedDate: nonEmptyStr,
  notes: z.string().max(500).optional(),
  lines: z.array(dealerOrderLineSchema).min(1, 'At least one model line is required.'),
  submitImmediately: z.boolean().optional(),
});

export const dealerOrderPatchSchema = z.object({
  requestedPeriod: nonEmptyStr.optional(),
  requestedDate: nonEmptyStr.optional(),
  notes: z.string().max(500).optional(),
  lines: z.array(dealerOrderLineSchema).min(1).optional(),
});

export const dealerOrderTransitionSchema = z.object({
  targetStatus: z.enum(['SUBMITTED', 'APPROVED', 'REJECTED', 'CANCELLED']),
  comment: z.string().max(500).optional(),
});

const demandPlanLineSchema = z.object({
  modelId: nonEmptyStr,
  dealerOrderId: optionalNullableStr,
  forecastQty: z.coerce.number().min(0).default(0),
  dealerOrderQty: z.coerce.number().min(0).default(0),
  plannedQty: z.coerce.number().positive(),
});

export const demandPlanCreateSchema = z.object({
  planName: nonEmptyStr.max(160),
  periodCode: nonEmptyStr,
  regionId: nonEmptyStr,
  forecastRunId: optionalNullableStr,
  lines: z.array(demandPlanLineSchema).min(1, 'At least one demand plan line is required.'),
});

export const demandPlanPatchSchema = z.object({
  planName: nonEmptyStr.max(160).optional(),
  periodCode: nonEmptyStr.optional(),
  forecastRunId: optionalNullableStr,
  lines: z.array(demandPlanLineSchema).min(1).optional(),
});

export const demandPlanTransitionSchema = z.object({
  action: z.enum(['SUBMIT', 'APPROVE', 'REJECT', 'RELEASE_TO_PRODUCTION', 'REVISE', 'CANCEL']),
  comment: z.string().max(500).optional(),
});

// ---------------------------------------------------------------------------
// Module 2: Procurement & Supplier Portal
// ---------------------------------------------------------------------------
export const supplierCreateSchema = z.object({
  supplierCode: nonEmptyStr.max(40),
  supplierName: nonEmptyStr.max(160),
  regionId: nonEmptyStr,
  category: z.string().trim().max(120).optional().default('Components'),
  contactName: z.string().trim().max(120).optional().default('Supplier Contact'),
  contactEmail: z.string().trim().email('Valid contact email is required.'),
});

export const supplierUpdateSchema = z.object({
  supplierName: nonEmptyStr.max(160).optional(),
  category: nonEmptyStr.max(120).optional(),
  contactName: nonEmptyStr.max(120).optional(),
  contactEmail: z.string().trim().email().optional(),
  status: activeStatusEnum.optional(),
});

export const supplierPartsUpsertSchema = z.object({
  parts: z
    .array(
      z.object({
        partId: nonEmptyStr,
        leadTimeDays: z.coerce.number().int().min(0),
        unitPrice: z.preprocess(
          (v) => (v === '' || v === null || v === undefined ? null : v),
          z.coerce.number().finite().min(0).nullable().optional()
        ),
        isEligible: z.boolean().default(true),
      })
    )
    .default([]),
});

const assessmentItemSchema = z
  .object({
    rubricCategory: z.string().trim().optional(),
    criterion: z.string().trim().optional(),
    score: z.coerce.number().finite().min(0).max(100),
    finding: z.string().max(500).optional(),
    hasFinding: z.boolean().optional(),
    evidenceReference: z.string().max(240).optional(),
  })
  .refine((it) => Boolean((it.rubricCategory || it.criterion || '').trim()), {
    message: 'rubricCategory is required.',
  })
  .transform((it) => ({
    rubricCategory: (it.rubricCategory || it.criterion || '').trim(),
    score: it.score,
    finding: it.finding,
    hasFinding: it.hasFinding,
    evidenceReference: it.evidenceReference,
  }));

export const assessmentCreateSchema = z.object({
  supplierId: nonEmptyStr,
  assessmentPeriod: nonEmptyStr.max(40),
  notes: z.string().max(1000).optional(),
  items: z.array(assessmentItemSchema).min(1, 'At least one rubric item is required.'),
  submitImmediately: z.boolean().optional(),
});

export const assessmentUpdateSchema = z.object({
  assessmentPeriod: nonEmptyStr.max(40).optional(),
  notes: z.string().max(1000).optional(),
  items: z.array(assessmentItemSchema).min(1).optional(),
  submitNow: z.boolean().optional(),
});

export const assessmentReviewSchema = z.object({
  status: z.enum(['UNDER_REVIEW', 'REVIEWED', 'REVISION_REQUESTED']),
  notes: z.string().max(1000).optional(),
});

export const carCreateSchema = z.object({
  assessmentId: nonEmptyStr,
  title: nonEmptyStr.max(200),
  description: nonEmptyStr.max(1500),
  dueDate: nonEmptyStr,
});

export const carTransitionSchema = z.object({
  targetStatus: z.literal('UNDER_REVIEW').default('UNDER_REVIEW'),
  notes: z.string().max(1000).optional(),
});

export const carVerifySchema = z.object({
  decision: z.enum(['CLOSED', 'REJECTED']),
  closureNotes: nonEmptyStr.max(1000),
});

export const carSupplierSubmitSchema = z.object({
  responseText: nonEmptyStr.max(2000),
  evidenceReference: z.string().trim().max(240).optional().default('PORTAL-UPLOAD'),
});

const prLineSchema = z.object({
  partId: nonEmptyStr,
  warehouseId: nonEmptyStr,
  materialRequirementId: optionalNullableStr,
  quantity: z.coerce.number().positive(),
  needByDate: nonEmptyStr,
});

export const prCreateSchema = z.object({
  sourceType: z.enum(['MRP_SHORTAGE', 'MANUAL']).default('MANUAL'),
  sourceMrpRunId: optionalNullableStr,
  notes: z.string().max(1000).optional(),
  submitImmediately: z.boolean().optional(),
  lines: z.array(prLineSchema).min(1, 'Purchase request requires at least one line.'),
});

export const prPatchSchema = z.object({
  notes: z.string().max(1000).optional(),
  lines: z.array(prLineSchema).min(1).optional(),
});

export const prTransitionSchema = z.object({
  status: z.enum(['SUBMITTED', 'APPROVED', 'REJECTED', 'CANCELLED']),
  comment: z.string().max(500).optional(),
});

const poLineSchema = z.object({
  prLineId: optionalNullableStr,
  partId: nonEmptyStr,
  orderedQty: z.coerce.number().positive(),
});

export const poCreateSchema = z.object({
  prId: optionalNullableStr,
  supplierId: nonEmptyStr,
  warehouseId: nonEmptyStr,
  expectedDeliveryDate: nonEmptyStr,
  lines: z.array(poLineSchema).min(1, 'Purchase order requires at least one line.'),
});

export const poPatchSchema = z.object({
  expectedDeliveryDate: nonEmptyStr.optional(),
  lines: z.array(poLineSchema).min(1).optional(),
});

export const poTransitionSchema = z.object({
  action: z.enum(['SUBMIT', 'APPROVE', 'REJECT', 'SEND', 'CANCEL']),
  comment: z.string().max(500).optional(),
});

export const supplierPoConfirmSchema = z.object({
  poLineId: nonEmptyStr,
  confirmationType: z.enum(['FULL', 'PARTIAL', 'EXCEPTION']),
  confirmedQty: z.coerce.number().finite().min(0),
  etaDate: nonEmptyStr,
  exceptionNote: z.string().max(1000).optional(),
});

// ---------------------------------------------------------------------------
// Module 3: Production & MRP
// ---------------------------------------------------------------------------
export const factoryCreateSchema = z.object({
  factoryCode: nonEmptyStr.max(40),
  factoryName: nonEmptyStr.max(160),
  regionId: nonEmptyStr,
  locationLabel: z.string().trim().max(160).optional().default('Japan'),
  processScope: z.string().trim().max(200).optional().default('Final Assembly'),
});

export const factoryUpdateSchema = z.object({
  factoryName: nonEmptyStr.max(160).optional(),
  locationLabel: nonEmptyStr.max(160).optional(),
  processScope: nonEmptyStr.max(200).optional(),
  status: activeStatusEnum.optional(),
});

export const capacityScenarioCreateSchema = z.object({
  scenarioCode: nonEmptyStr.max(60),
  factoryId: nonEmptyStr,
  modelId: nonEmptyStr,
  periodCode: nonEmptyStr,
  capacityUnits: z.coerce.number().finite().min(0),
  shiftsPerDay: z.coerce.number().int().min(1).max(3).optional(),
  plannedDowntimeHours: z.coerce.number().finite().min(0).optional(),
  notes: z.string().max(500).optional(),
});

export const capacityScenarioUpdateSchema = z.object({
  capacityUnits: z.coerce.number().finite().min(0).optional(),
  shiftsPerDay: z.coerce.number().int().min(1).max(3).optional(),
  plannedDowntimeHours: z.coerce.number().finite().min(0).optional(),
  isActive: z.boolean().optional(),
  notes: z.string().max(500).optional(),
});

const bomItemSchema = z.object({
  partId: nonEmptyStr,
  qtyPerUnit: z.coerce.number().positive(),
  scrapFactor: z.coerce.number().finite().min(0).max(5).optional(),
});

export const bomCreateSchema = z.object({
  modelId: nonEmptyStr,
  revision: nonEmptyStr.max(40),
  effectiveFrom: nonEmptyStr,
  items: z.array(bomItemSchema).min(1, 'BOM requires at least one component line.'),
  activateImmediately: z.boolean().optional(),
});

export const bomItemsUpdateSchema = z.object({
  items: z.array(bomItemSchema).min(1, 'BOM requires at least one component line.'),
});

const productionPlanLineSchema = z.object({
  modelId: nonEmptyStr,
  monthCode: nonEmptyStr,
  plannedQty: z.coerce.number().positive(),
});

export const productionPlanCreateSchema = z.object({
  demandPlanId: nonEmptyStr,
  factoryId: nonEmptyStr,
  capacityScenarioId: nonEmptyStr,
  periodCode: nonEmptyStr,
  horizonMonths: z.coerce.number().int().min(1).max(24).optional(),
  lines: z.array(productionPlanLineSchema).min(1),
});

export const productionPlanPatchSchema = z.object({
  periodCode: nonEmptyStr.optional(),
  capacityScenarioId: nonEmptyStr.optional(),
  lines: z.array(productionPlanLineSchema).min(1).optional(),
  unfreezeReason: z.string().max(500).optional(),
});

export const productionPlanTransitionSchema = z.object({
  action: z.enum(['SUBMIT', 'APPROVE', 'RELEASE', 'FREEZE', 'CANCEL']),
  reason: z.string().max(500).optional(),
});

export const mrpRunCreateSchema = z.object({
  productionPlanId: nonEmptyStr,
  warehouseId: nonEmptyStr.optional(),
  runSync: z.boolean().optional(),
});

export const productionOrderCreateSchema = z.object({
  productionPlanId: nonEmptyStr,
  modelId: nonEmptyStr,
  mrpRunId: nonEmptyStr,
  plannedQty: z.coerce.number().positive(),
});

export const productionOrderActionSchema = z.object({
  action: z.enum(['RELEASE', 'ISSUE_MATERIALS', 'START', 'PROGRESS', 'COMPLETE', 'HOLD', 'RESUME', 'CANCEL']),
  overrideReason: z.string().max(500).optional(),
  warehouseId: nonEmptyStr.optional(),
  targetFgWarehouseId: nonEmptyStr.optional(),
  producedQty: z.coerce.number().finite().min(0).optional(),
  stage: z.string().trim().max(120).optional(),
  stageLabel: z.string().trim().max(120).optional(),
  note: z.string().max(500).optional(),
  reason: z.string().max(500).optional(),
  progressPct: z.coerce.number().min(0).max(100).optional(),
});

// ---------------------------------------------------------------------------
// Module 4: Inventory & Warehouse Control
// ---------------------------------------------------------------------------
export const movementReverseSchema = z.object({
  reason: nonEmptyStr.max(500),
});

export const goodsReceiptCreateSchema = z.object({
  sourceType: z.enum(['SUPPLIER_PO', 'PRODUCTION_COMPLETION']),
  sourceId: nonEmptyStr,
  poLineId: nonEmptyStr.optional(),
  warehouseId: nonEmptyStr.optional(),
  receivedQty: z.coerce.number().positive(),
  notes: z.string().max(500).optional(),
  idempotencyKey: z.string().trim().max(160).optional(),
});

export const goodsIssueCreateSchema = z.object({
  purpose: z.enum(['PRODUCTION_CONSUMPTION', 'DISPATCH', 'SCRAP', 'SAMPLE', 'MAINTENANCE', 'OTHER']).default('PRODUCTION_CONSUMPTION'),
  sourceId: z.string().trim().max(120).optional(),
  warehouseId: nonEmptyStr,
  itemType: itemTypeEnum,
  itemId: nonEmptyStr,
  issuedQty: z.coerce.number().positive(),
  notes: z.string().max(500).optional(),
  idempotencyKey: z.string().trim().max(160).optional(),
});

export const stockTransferCreateSchema = z.object({
  originWarehouseId: nonEmptyStr,
  destinationWarehouseId: nonEmptyStr,
  itemType: itemTypeEnum,
  itemId: nonEmptyStr,
  requestedQty: z.coerce.number().positive(),
  reason: z.string().max(500).optional().default(''),
  submitImmediately: z.boolean().optional(),
});

export const stockTransferTransitionSchema = z.object({
  action: z.enum(['SUBMIT', 'APPROVE', 'REJECT', 'CANCEL']),
  comment: z.string().max(500).optional(),
});

export const stockTransferReceiveSchema = z.object({
  receivedQty: z.coerce.number().positive().optional(),
  discrepancyNote: z.string().max(500).optional(),
});

export const stockPolicyUpsertSchema = z.object({
  warehouseId: nonEmptyStr,
  itemType: itemTypeEnum,
  itemId: nonEmptyStr,
  safetyStock: z.coerce.number().finite().min(0),
  leadTimeDays: z.coerce.number().int().min(0),
  avgDailyDemand: z.coerce.number().finite().min(0),
  reorderPoint: z.coerce.number().finite().min(0).optional(),
  demandSourceNote: z.string().max(500).optional(),
});

export const stockAdjustmentCreateSchema = z.object({
  warehouseId: nonEmptyStr,
  itemType: itemTypeEnum,
  itemId: nonEmptyStr,
  qtyDelta: z.coerce.number().finite().refine((n) => n !== 0, { message: 'qtyDelta cannot be zero.' }),
  reason: nonEmptyStr.max(500),
});

export const dealerSwapCreateSchema = z.object({
  sourceDealerId: nonEmptyStr,
  targetDealerId: nonEmptyStr,
  modelId: nonEmptyStr,
  requestedQty: z.coerce.number().positive(),
  reason: z.string().trim().min(3, 'Reason is required.').max(500),
  submitImmediately: z.boolean().optional(),
});

export const dealerSwapTransitionSchema = z.object({
  action: z.enum(['PROPOSE', 'APPROVE', 'DISPATCH', 'COMPLETE', 'REJECT', 'CANCEL']),
  comment: z.string().max(500).optional(),
});

// ---------------------------------------------------------------------------
// Module 5: Logistics & Fulfillment
// ---------------------------------------------------------------------------
const transportModeEnum = z.enum(['ROAD', 'RAIL', 'SEA', 'MULTIMODAL']);

export const routeScenarioCreateSchema = z.object({
  scenarioCode: nonEmptyStr.max(60),
  originWarehouseId: nonEmptyStr,
  destinationLabel: nonEmptyStr.max(200),
  transportMode: transportModeEnum,
  distanceKm: z.coerce.number().positive(),
  estimatedHours: z.coerce.number().positive(),
  emissionFactorKgPerTkm: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : v),
    z.coerce.number().finite().min(0).nullable().optional()
  ),
  emissionFactorSource: z.string().max(240).optional(),
  notes: z.string().max(500).optional(),
});

export const routeScenarioUpdateSchema = z.object({
  destinationLabel: nonEmptyStr.max(200).optional(),
  transportMode: transportModeEnum.optional(),
  distanceKm: z.coerce.number().positive().optional(),
  estimatedHours: z.coerce.number().positive().optional(),
  emissionFactorKgPerTkm: z.preprocess(
    (v) => (v === '' || v === null ? null : v),
    z.coerce.number().finite().min(0).nullable().optional()
  ),
  isActive: z.boolean().optional(),
  notes: z.string().max(500).optional(),
});

export const allocationCreateSchema = z.object({
  dealerOrderId: nonEmptyStr,
  warehouseId: nonEmptyStr,
  modelId: nonEmptyStr,
  allocatedQty: z.coerce.number().positive(),
  submitImmediately: z.boolean().optional(),
  requireApproval: z.boolean().optional(),
});

export const allocationTransitionSchema = z.object({
  action: z.enum(['SUBMIT', 'APPROVE', 'REJECT', 'CANCEL']),
  comment: z.string().max(500).optional(),
});

export const shipmentCreateSchema = z.object({
  allocationId: nonEmptyStr,
  carrierId: nonEmptyStr,
  routeScenarioId: nonEmptyStr,
  plannedDispatchAt: nonEmptyStr,
  promisedDeliveryAt: nonEmptyStr,
});

export const shipmentCancelSchema = z.object({
  reason: z.string().max(500).optional(),
});

export const shipmentResolveExceptionSchema = z.object({
  resolutionNote: nonEmptyStr.max(1000),
  locationLabel: z.string().max(160).optional(),
});

export const trackingEventCreateSchema = z.object({
  eventType: z.enum(['PICKED_UP', 'DEPARTED', 'IN_TRANSIT', 'ARRIVED_AT_HUB', 'OUT_FOR_DELIVERY', 'DELIVERED', 'EXCEPTION']),
  eventTimestamp: z.string().trim().optional(),
  locationLabel: nonEmptyStr.max(200),
  note: z.string().max(500).optional(),
});

export const podCreateSchema = z.object({
  receiverName: nonEmptyStr.max(160),
  receiverRole: z.string().trim().max(120).optional().default('Dealer Receiving Manager'),
  deliveredAt: z.string().trim().optional(),
  acceptedQty: z.coerce.number().finite().min(0),
  rejectedQty: z.coerce.number().finite().min(0).default(0),
  discrepancyNote: z.string().max(500).optional(),
  attachmentKey: z.string().max(240).optional(),
  postDealerReceipt: z.boolean().optional(),
  idempotencyKey: z.string().trim().max(160).optional(),
});

// ---------------------------------------------------------------------------
// Approvals, Governance, Dynamic Benchmarks & Admin
// ---------------------------------------------------------------------------
export const approvalDecideSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED', 'REVISION_REQUESTED']),
  comment: z.string().max(500).optional(),
});

export const qualityIssueResolveSchema = z.object({
  status: z.enum(['RESOLVED', 'ACCEPTED_EXCEPTION']),
  note: z.string().max(500).optional().default(''),
});

export const reconciliationDecideSchema = z.object({
  selectedSnapshot: z.enum(['PRIMARY', 'INCOMING']),
  decisionNote: nonEmptyStr.max(500),
});

export const benchmarkCreateSchema = z.object({
  countryOrRegion: nonEmptyStr.max(120),
  vehicleCategory: z.string().trim().min(1).max(80).default('All Vehicles'),
  periodLabel: nonEmptyStr.max(60),
  ytdValue: z.coerce.number().finite().min(0, 'ytdValue must be non-negative.'),
  variationPct: optionalNullableNum,
  unit: z.string().trim().min(1).max(32).optional(),
  notes: z.string().trim().max(240).optional(),
});

export const benchmarkUpdateSchema = z
  .object({
    countryOrRegion: nonEmptyStr.max(120).optional(),
    vehicleCategory: nonEmptyStr.max(80).optional(),
    periodLabel: nonEmptyStr.max(60).optional(),
    ytdValue: z.coerce.number().finite().min(0, 'ytdValue must be non-negative.').optional(),
    variationPct: optionalNullableNum,
    unit: z.string().trim().min(1).max(32).optional(),
    notes: z.string().trim().max(240).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: 'At least one field must be provided for update.' });

export const parameterCreateSchema = z.object({
  parameterCode: nonEmptyStr.max(80),
  parameterName: nonEmptyStr.max(160),
  category: z.string().trim().max(60).default('OPERATIONS'),
  valueText: nonEmptyStr.max(240),
  numericValue: optionalNullableNum,
  unit: z.string().trim().max(40).default('units'),
  marketScope: z.string().trim().max(60).default('GLOBAL'),
  validFrom: z.string().trim().optional(),
  validTo: optionalNullableStr,
  sourceReference: z.string().trim().max(200).default('Internal Governance Catalog'),
  limitationNote: z.string().max(500).default(''),
  dataStatus: z.enum(['CASE_REFERENCE', 'SYNTHETIC', 'REAL_PUBLIC', 'INDUSTRY_CONTEXT']).optional(),
});

export const parameterUpdateSchema = z.object({
  valueText: nonEmptyStr.max(240).optional(),
  numericValue: optionalNullableNum,
  unit: z.string().trim().max(40).optional(),
  limitationNote: z.string().max(500).optional(),
  isActive: z.boolean().optional(),
});

export const masterEntityTypeSchema = z.enum(['MODEL', 'PART', 'WAREHOUSE', 'DEALER', 'CARRIER', 'FACTORY', 'SUPPLIER']);

export const adminUserCreateSchema = z.object({
  email: z.string().trim().email('Valid email is required.'),
  displayName: nonEmptyStr.max(120),
  roleId: nonEmptyStr,
  supplierId: optionalNullableStr,
  regionScope: z.string().trim().max(40).optional(),
  password: z.string().min(10, 'Password must be at least 10 characters.').max(128),
});

export const adminUserUpdateSchema = z.object({
  status: activeStatusEnum.optional(),
  roleId: nonEmptyStr.optional(),
  supplierId: optionalNullableStr,
  regionScope: z.string().trim().max(40).optional(),
});

export const rolePermissionsUpdateSchema = z.object({
  permissionCodes: z.array(z.string().trim().min(1)),
});

export const workflowSettingUpdateSchema = z.object({
  preventSelfApproval: z.boolean(),
});

export const systemSettingUpdateSchema = z.object({
  settingValue: z.union([z.string(), z.number(), z.boolean()]).transform((v) => String(v)),
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
  q: z.string().trim().optional(),
  sort: z.string().trim().optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
  mine: z.boolean().optional(),
});
