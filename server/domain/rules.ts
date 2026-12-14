/**
 * Pure domain business rules, calculations, and state machines for SCM Nexus.
 * Decoupled from HTTP and SQL so all core invariants can be fast-tested with node:test.
 */

export type DataStatus = 'REAL_PUBLIC' | 'CASE_REFERENCE' | 'SYNTHETIC' | 'INDUSTRY_CONTEXT';

export type DemandPlanStatus =
  | 'DRAFT'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'RELEASED_TO_PRODUCTION'
  | 'REJECTED'
  | 'REVISED'
  | 'CANCELLED';

export type MrpStatus = 'AVAILABLE' | 'ON_ORDER' | 'SHORTAGE';

export type TrackingEventType =
  | 'PICKED_UP'
  | 'DEPARTED'
  | 'IN_TRANSIT'
  | 'ARRIVED_AT_HUB'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'EXCEPTION';

export interface HistoricalObservation {
  periodCode: string; // e.g. '2024-01'
  periodGrain: 'ANNUAL' | 'MONTHLY';
  value: number | null;
}

export interface ForecastOutput {
  values: { periodCode: string; forecastQty: number; actualQty: number | null }[];
  wape: number | null;
  bias: number | null;
  evaluationNote: string;
}

/**
 * Generates next YYYY-MM period code from a YYYY-MM code.
 */
export function addMonths(periodCode: string, offset: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(periodCode);
  if (!match) {
    throw new Error(`Invalid monthly period code: ${periodCode}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const d = new Date(Date.UTC(year, month + offset, 1));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/**
 * Computes WAPE (%) and Forecast Bias (%) over paired actual/forecast points.
 * Convention: Bias > 0 indicates forecast tends to be higher than actual.
 * Returns null with explanation when denominator is zero or no comparable pairs exist.
 */
export function calculateForecastAccuracy(
  pairs: { actual: number | null; forecast: number }[]
): { wape: number | null; bias: number | null; note: string } {
  const valid = pairs.filter((p): p is { actual: number; forecast: number } => p.actual !== null && Number.isFinite(p.actual));
  if (valid.length === 0) {
    return { wape: null, bias: null, note: 'N/A: No overlapping actual observations for backtest window.' };
  }
  const sumActual = valid.reduce((acc, p) => acc + p.actual, 0);
  if (sumActual <= 0) {
    return { wape: null, bias: null, note: 'N/A: Sum of actuals is zero or negative; denominator invalid.' };
  }
  const sumAbsError = valid.reduce((acc, p) => acc + Math.abs(p.actual - p.forecast), 0);
  const sumSignedError = valid.reduce((acc, p) => acc + (p.forecast - p.actual), 0);
  return {
    wape: Number(((sumAbsError / sumActual) * 100).toFixed(2)),
    bias: Number(((sumSignedError / sumActual) * 100).toFixed(2)),
    note: `Evaluated across ${valid.length} comparable monthly observations.`,
  };
}

export type ForecastMethod = 'SEASONAL_NAIVE' | 'MOVING_AVERAGE' | 'EXPONENTIAL_SMOOTHING';

/**
 * Executes reproducible baseline forecast (Seasonal Naive, Moving Average, or Single Exponential Smoothing).
 * Strictly enforces monthly grain only (never mixes 2017-2023 annual grain into monthly series).
 */
export function runBaselineForecast(params: {
  observations: HistoricalObservation[];
  method: ForecastMethod;
  horizon: number;
  windowSize?: number;
  alpha?: number;
}): ForecastOutput {
  if (!Number.isInteger(params.horizon) || params.horizon <= 0 || params.horizon > 24) {
    throw new Error('Forecast horizon must be an integer between 1 and 24 months.');
  }
  const monthly = params.observations
    .filter((o) => o.periodGrain === 'MONTHLY' && o.value !== null)
    .sort((a, b) => a.periodCode.localeCompare(b.periodCode));

  if (params.observations.some((o) => o.periodGrain !== 'MONTHLY') && monthly.length === 0) {
    throw new Error('Incompatible period grain: annual 2017-2023 data cannot be used as a monthly series.');
  }

  if (params.method === 'SEASONAL_NAIVE') {
    if (monthly.length < 12) {
      throw new Error('Seasonal Naive requires at least 12 comparable monthly observations.');
    }
    const byPeriod = new Map(monthly.map((m) => [m.periodCode, m.value as number]));
    const lastPeriod = monthly[monthly.length - 1].periodCode;
    // Backtest on available observations from index 12 onward
    const backtestPairs: { actual: number | null; forecast: number }[] = [];
    for (let i = 12; i < monthly.length; i++) {
      const priorYearCode = addMonths(monthly[i].periodCode, -12);
      const priorVal = byPeriod.get(priorYearCode);
      if (priorVal !== undefined) {
        backtestPairs.push({ actual: monthly[i].value, forecast: priorVal });
      }
    }
    const accuracy = calculateForecastAccuracy(backtestPairs);
    const values: { periodCode: string; forecastQty: number; actualQty: number | null }[] = [];
    for (let h = 1; h <= params.horizon; h++) {
      const targetPeriod = addMonths(lastPeriod, h);
      const refPeriod = addMonths(targetPeriod, -12);
      const refVal = byPeriod.get(refPeriod) ?? monthly[monthly.length - 12 + ((h - 1) % 12)].value!;
      values.push({ periodCode: targetPeriod, forecastQty: Math.round(refVal), actualQty: null });
    }
    return { values, wape: accuracy.wape, bias: accuracy.bias, evaluationNote: accuracy.note };
  }

  if (params.method === 'EXPONENTIAL_SMOOTHING') {
    const alpha = params.alpha ?? 0.3;
    if (!Number.isFinite(alpha) || alpha < 0.05 || alpha > 0.95) {
      throw new Error('Exponential smoothing alpha must be a finite number between 0.05 and 0.95.');
    }
    if (monthly.length < 3) {
      throw new Error('Exponential Smoothing requires at least 3 monthly observations.');
    }
    let level = monthly[0].value as number;
    const backtestPairs: { actual: number | null; forecast: number }[] = [];
    for (let i = 1; i < monthly.length; i++) {
      const actual = monthly[i].value as number;
      backtestPairs.push({ actual, forecast: level });
      level = alpha * actual + (1 - alpha) * level;
    }
    const accuracy = calculateForecastAccuracy(backtestPairs);
    const smoothedQty = Math.round(level);
    const lastPeriod = monthly[monthly.length - 1].periodCode;
    const values = Array.from({ length: params.horizon }, (_, idx) => ({
      periodCode: addMonths(lastPeriod, idx + 1),
      forecastQty: smoothedQty,
      actualQty: null,
    }));
    return {
      values,
      wape: accuracy.wape,
      bias: accuracy.bias,
      evaluationNote: `SES (alpha=${alpha}): ${accuracy.note}`,
    };
  }

  // MOVING_AVERAGE
  const win = params.windowSize ?? 3;
  if (!Number.isInteger(win) || win <= 0 || win > 12) {
    throw new Error('Moving average window must be a positive integer between 1 and 12.');
  }
  if (monthly.length < win) {
    throw new Error(`Moving Average (window=${win}) requires at least ${win} monthly observations.`);
  }
  const backtestPairs: { actual: number | null; forecast: number }[] = [];
  for (let i = win; i < monthly.length; i++) {
    const slice = monthly.slice(i - win, i);
    const avg = slice.reduce((a, b) => a + (b.value as number), 0) / win;
    backtestPairs.push({ actual: monthly[i].value, forecast: avg });
  }
  const accuracy = calculateForecastAccuracy(backtestPairs);
  const tail = monthly.slice(-win);
  const baselineAvg = Math.round(tail.reduce((a, b) => a + (b.value as number), 0) / win);
  const lastPeriod = monthly[monthly.length - 1].periodCode;
  const values = Array.from({ length: params.horizon }, (_, idx) => ({
    periodCode: addMonths(lastPeriod, idx + 1),
    forecastQty: baselineAvg,
    actualQty: null,
  }));
  return { values, wape: accuracy.wape, bias: accuracy.bias, evaluationNote: accuracy.note };
}

/**
 * Demand Plan state transition guard & Production eligibility check.
 * Explicit Conflict Resolution #1: APPROVED alone is NOT eligible for Production Plan.
 * Only RELEASED_TO_PRODUCTION is eligible.
 */
const DEMAND_PLAN_TRANSITIONS: Record<DemandPlanStatus, DemandPlanStatus[]> = {
  DRAFT: ['UNDER_REVIEW', 'CANCELLED'],
  UNDER_REVIEW: ['APPROVED', 'REJECTED', 'REVISED', 'CANCELLED'],
  APPROVED: ['RELEASED_TO_PRODUCTION', 'REVISED'],
  RELEASED_TO_PRODUCTION: ['REVISED'],
  REJECTED: ['REVISED', 'CANCELLED'],
  REVISED: [],
  CANCELLED: [],
};

export function assertDemandPlanTransition(from: DemandPlanStatus, to: DemandPlanStatus): void {
  const allowed = DEMAND_PLAN_TRANSITIONS[from] ?? [];
  if (!allowed.includes(to)) {
    throw new Error(`Invalid Demand Plan state transition: ${from} -> ${to}`);
  }
}

export function isDemandPlanEligibleForProduction(status: DemandPlanStatus): boolean {
  return status === 'RELEASED_TO_PRODUCTION';
}

/**
 * Inventory calculations (PRD §8.4)
 */
export function calculateAvailableStock(balance: {
  onHand: number;
  reserved: number;
  quarantined: number;
  blocked: number;
}): number {
  return Math.max(0, Number((balance.onHand - balance.reserved - balance.quarantined - balance.blocked).toFixed(4)));
}

export function calculateDaysOfSupply(availableStock: number, avgDailyDemand: number | null): { dos: number | null; note: string } {
  if (avgDailyDemand === null || !Number.isFinite(avgDailyDemand) || avgDailyDemand <= 0) {
    return { dos: null, note: 'N/A: Average daily demand is missing or zero.' };
  }
  return {
    dos: Number((availableStock / avgDailyDemand).toFixed(1)),
    note: `Calculated using available=${availableStock} and daily demand=${avgDailyDemand}`,
  };
}

export function calculateReorderPoint(avgDailyDemand: number, leadTimeDays: number, safetyStock: number): number {
  if (avgDailyDemand < 0 || leadTimeDays < 0 || safetyStock < 0) {
    throw new Error('ROP parameters cannot be negative.');
  }
  return Number((avgDailyDemand * leadTimeDays + safetyStock).toFixed(2));
}

/**
 * MRP netting calculation (PRD §8.3, Technical Requirements §5.3)
 */
export function evaluateMrpRequirement(input: {
  plannedProductionQty: number;
  bomQtyPerUnit: number;
  scrapFactor?: number;
  safetyStock: number;
  onHand: number;
  reserved: number;
  quarantined: number;
  blocked: number;
  confirmedInbound: number;
}): {
  grossRequirement: number;
  availableStock: number;
  netRequirement: number;
  status: MrpStatus;
} {
  if (input.plannedProductionQty <= 0 || input.bomQtyPerUnit <= 0) {
    throw new Error('Planned production quantity and BOM quantity per unit must be positive.');
  }
  const scrapMultiplier = 1 + (input.scrapFactor ?? 0);
  const grossRequirement = Number((input.plannedProductionQty * input.bomQtyPerUnit * scrapMultiplier).toFixed(4));
  const availableStock = calculateAvailableStock({
    onHand: input.onHand,
    reserved: input.reserved,
    quarantined: input.quarantined,
    blocked: input.blocked,
  });

  const uncoveredByStock = Math.max(0, grossRequirement + input.safetyStock - availableStock);
  const netRequirement = Number(Math.max(0, uncoveredByStock - input.confirmedInbound).toFixed(4));

  let status: MrpStatus;
  if (uncoveredByStock === 0) {
    status = 'AVAILABLE';
  } else if (netRequirement === 0 && input.confirmedInbound > 0) {
    status = 'ON_ORDER';
  } else {
    status = 'SHORTAGE';
  }

  return { grossRequirement, availableStock, netRequirement, status };
}

/**
 * Tracking event transition rules (Module 5)
 */
const ALLOWED_TRACKING_NEXT: Record<string, TrackingEventType[]> = {
  INITIAL: ['PICKED_UP', 'DEPARTED', 'EXCEPTION'],
  PICKED_UP: ['DEPARTED', 'IN_TRANSIT', 'EXCEPTION'],
  DEPARTED: ['IN_TRANSIT', 'ARRIVED_AT_HUB', 'OUT_FOR_DELIVERY', 'EXCEPTION'],
  IN_TRANSIT: ['IN_TRANSIT', 'ARRIVED_AT_HUB', 'OUT_FOR_DELIVERY', 'DELIVERED', 'EXCEPTION'],
  ARRIVED_AT_HUB: ['IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'EXCEPTION'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'EXCEPTION'],
  EXCEPTION: ['IN_TRANSIT', 'ARRIVED_AT_HUB', 'OUT_FOR_DELIVERY', 'DELIVERED', 'EXCEPTION'],
  DELIVERED: [],
};

export function assertValidTrackingTransition(
  lastEventType: TrackingEventType | null,
  nextEventType: TrackingEventType
): void {
  const key = lastEventType ?? 'INITIAL';
  const allowed = ALLOWED_TRACKING_NEXT[key] ?? [];
  if (!allowed.includes(nextEventType)) {
    throw new Error(`Invalid tracking transition from ${key} to ${nextEventType}`);
  }
}

/**
 * POD quantity reconciliation (PRD §8.5, Technical Requirements §5.7)
 */
export function validatePodQuantities(params: {
  dispatchedQty: number;
  alreadyDeliveredQty: number;
  alreadyRejectedQty: number;
  acceptedQty: number;
  rejectedQty: number;
}): {
  newDeliveredQty: number;
  newRejectedQty: number;
  outstandingQty: number;
  nextShipmentStatus: 'DELIVERED' | 'PARTIALLY_DELIVERED';
} {
  if (params.acceptedQty < 0 || params.rejectedQty < 0 || (params.acceptedQty === 0 && params.rejectedQty === 0)) {
    throw new Error('POD must include non-negative accepted/rejected quantities totaling more than zero.');
  }
  const processedSoFar = params.alreadyDeliveredQty + params.alreadyRejectedQty;
  const remainingDispatched = params.dispatchedQty - processedSoFar;
  if (params.acceptedQty + params.rejectedQty > remainingDispatched) {
    throw new Error(
      `POD quantity (${params.acceptedQty + params.rejectedQty}) exceeds dispatched outstanding quantity (${remainingDispatched}).`
    );
  }
  const newDeliveredQty = params.alreadyDeliveredQty + params.acceptedQty;
  const newRejectedQty = params.alreadyRejectedQty + params.rejectedQty;
  const outstandingQty = params.dispatchedQty - (newDeliveredQty + newRejectedQty);
  return {
    newDeliveredQty,
    newRejectedQty,
    outstandingQty,
    nextShipmentStatus: outstandingQty === 0 ? 'DELIVERED' : 'PARTIALLY_DELIVERED',
  };
}

/**
 * Conditional CO2e calculation (FR-LOG-08)
 * Returns null ('Not calculated') if any required input is missing.
 */
export function calculateTransportCo2e(params: {
  distanceKm: number | null;
  loadTons: number | null;
  emissionFactorKgPerTkm: number | null;
}): { co2eKg: number | null; label: string } {
  if (
    params.distanceKm === null ||
    params.loadTons === null ||
    params.emissionFactorKgPerTkm === null ||
    params.distanceKm <= 0 ||
    params.loadTons <= 0 ||
    params.emissionFactorKgPerTkm <= 0
  ) {
    return { co2eKg: null, label: 'Not calculated' };
  }
  const co2eKg = Number((params.distanceKm * params.loadTons * params.emissionFactorKgPerTkm).toFixed(2));
  return { co2eKg, label: `${co2eKg} kg CO2e (SIMULATED)` };
}

/**
 * Computes Purchase Order financial valuation from line quantities and supplier catalog unit prices.
 * Returns null for unpriced lines and null total when zero lines have pricing (never fabricates $0).
 */
export function calculatePoValuation(params: {
  lines: { orderedQty: number; unitPrice: number | null }[];
}): {
  lineValues: (number | null)[];
  estimatedTotalValue: number | null;
  pricedLineCount: number;
  totalLineCount: number;
  isComplete: boolean;
} {
  let runningTotal = 0;
  let pricedLineCount = 0;
  const lineValues = params.lines.map((line) => {
    if (
      line.unitPrice === null ||
      !Number.isFinite(line.unitPrice) ||
      line.unitPrice < 0 ||
      !Number.isFinite(line.orderedQty) ||
      line.orderedQty < 0
    ) {
      return null;
    }
    const lineVal = Number((line.orderedQty * line.unitPrice).toFixed(2));
    runningTotal += lineVal;
    pricedLineCount += 1;
    return lineVal;
  });

  const totalLineCount = params.lines.length;
  return {
    lineValues,
    estimatedTotalValue: pricedLineCount > 0 ? Number(runningTotal.toFixed(2)) : null,
    pricedLineCount,
    totalLineCount,
    isComplete: totalLineCount > 0 && pricedLineCount === totalLineCount,
  };
}

/**
 * Computes MRP Lead-Time Backward Scheduling (Recommended Order Release Date)
 * and Wilson Economic Order Quantity (EOQ = ceil(sqrt((2 * D * S) / H))).
 */
export function calculateMrpOrderGuidance(params: {
  needByDate: string;
  leadTimeDays: number | null;
  netRequirement: number;
  unitPrice: number | null;
  orderingCost?: number;
  holdingCostRate?: number;
  annualDemandMultiplier?: number;
}): {
  recommendedOrderReleaseDate: string | null;
  eoqSuggestedQty: number | null;
} {
  let recommendedOrderReleaseDate: string | null = null;
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(params.needByDate);
  if (
    dateMatch &&
    params.leadTimeDays !== null &&
    Number.isFinite(params.leadTimeDays) &&
    params.leadTimeDays >= 0
  ) {
    const dt = new Date(
      Date.UTC(Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3]) - Math.round(params.leadTimeDays))
    );
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    recommendedOrderReleaseDate = `${y}-${m}-${d}`;
  }

  let eoqSuggestedQty: number | null = null;
  const orderingCost = params.orderingCost ?? 250;
  const holdingCostRate = params.holdingCostRate ?? 0.2;
  const annualDemandMultiplier = params.annualDemandMultiplier ?? 12;

  if (
    Number.isFinite(params.netRequirement) &&
    params.netRequirement > 0 &&
    params.unitPrice !== null &&
    Number.isFinite(params.unitPrice) &&
    params.unitPrice > 0 &&
    orderingCost > 0 &&
    holdingCostRate > 0 &&
    annualDemandMultiplier > 0
  ) {
    const annualDemand = params.netRequirement * annualDemandMultiplier;
    const holdingCostPerUnit = params.unitPrice * holdingCostRate;
    eoqSuggestedQty = Math.ceil(Math.sqrt((2 * annualDemand * orderingCost) / holdingCostPerUnit));
  }

  return {
    recommendedOrderReleaseDate,
    eoqSuggestedQty,
  };
}
