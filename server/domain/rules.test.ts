import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runBaselineForecast,
  calculateForecastAccuracy,
  assertDemandPlanTransition,
  isDemandPlanEligibleForProduction,
  evaluateMrpRequirement,
  calculateAvailableStock,
  calculateDaysOfSupply,
  calculateReorderPoint,
  assertValidTrackingTransition,
  validatePodQuantities,
  calculateTransportCo2e,
} from './rules.ts';

// UT-DMD-01..07: Forecast calculations & WAPE/Bias
test('UT-DMD-01: Seasonal Naive runs on 12+ comparable monthly observations', () => {
  const obs = Array.from({ length: 15 }, (_, i) => {
    const year = 2024 + Math.floor(i / 12);
    const month = String((i % 12) + 1).padStart(2, '0');
    return { periodCode: `${year}-${month}`, periodGrain: 'MONTHLY' as const, value: 800000 + i * 1000 };
  });
  const res = runBaselineForecast({ observations: obs, method: 'SEASONAL_NAIVE', horizon: 3 });
  assert.equal(res.values.length, 3);
  assert.equal(res.values[0].periodCode, '2025-04');
  assert.equal(res.values[0].forecastQty, 803000);
  assert.ok(res.wape !== null && res.wape >= 0);
  assert.ok(res.bias !== null);
});

test('UT-DMD-02 & UT-DMD-03: Moving Average validates window and calculates average', () => {
  const obs = [
    { periodCode: '2026-01', periodGrain: 'MONTHLY' as const, value: 100 },
    { periodCode: '2026-02', periodGrain: 'MONTHLY' as const, value: 200 },
    { periodCode: '2026-03', periodGrain: 'MONTHLY' as const, value: 300 },
    { periodCode: '2026-04', periodGrain: 'MONTHLY' as const, value: 400 },
  ];
  const res = runBaselineForecast({ observations: obs, method: 'MOVING_AVERAGE', horizon: 2, windowSize: 3 });
  assert.equal(res.values[0].forecastQty, 300); // avg(200,300,400)
  assert.throws(
    () => runBaselineForecast({ observations: obs, method: 'MOVING_AVERAGE', horizon: 2, windowSize: 0 }),
    /positive integer/
  );
});

test('UT-DMD-04: Annual grain is never mixed into monthly forecast series', () => {
  const annualOnly = [
    { periodCode: '2022', periodGrain: 'ANNUAL' as const, value: 9500000 },
    { periodCode: '2023', periodGrain: 'ANNUAL' as const, value: 10300000 },
  ];
  assert.throws(
    () => runBaselineForecast({ observations: annualOnly, method: 'MOVING_AVERAGE', horizon: 2, windowSize: 2 }),
    /Incompatible period grain/
  );
});

test('UT-DMD-05..07: WAPE, Bias, and zero denominator handling', () => {
  const acc = calculateForecastAccuracy([
    { actual: 100, forecast: 110 },
    { actual: 100, forecast: 90 },
  ]);
  assert.equal(acc.wape, 10);
  assert.equal(acc.bias, 0);

  const zeroDenom = calculateForecastAccuracy([{ actual: 0, forecast: 10 }]);
  assert.equal(zeroDenom.wape, null);
  assert.equal(zeroDenom.bias, null);
  assert.match(zeroDenom.note, /N\/A/);
});

// UT-PRD-07 & Demand Plan 2-step gate
test('UT-PRD-07: Approved-but-not-released Demand Plan is NOT eligible for Production', () => {
  assert.equal(isDemandPlanEligibleForProduction('DRAFT'), false);
  assert.equal(isDemandPlanEligibleForProduction('UNDER_REVIEW'), false);
  assert.equal(isDemandPlanEligibleForProduction('APPROVED'), false);
  assert.equal(isDemandPlanEligibleForProduction('RELEASED_TO_PRODUCTION'), true);
  assert.throws(() => assertDemandPlanTransition('DRAFT', 'RELEASED_TO_PRODUCTION'));
  assertDemandPlanTransition('APPROVED', 'RELEASED_TO_PRODUCTION');
});

// UT-PRD-01..05: MRP Netting & Classifications
test('UT-PRD-01..05: MRP netting classifies AVAILABLE, ON_ORDER, and SHORTAGE', () => {
  const avail = evaluateMrpRequirement({
    plannedProductionQty: 10,
    bomQtyPerUnit: 2,
    safetyStock: 5,
    onHand: 30,
    reserved: 2,
    quarantined: 0,
    blocked: 0,
    confirmedInbound: 0,
  });
  assert.equal(avail.grossRequirement, 20);
  assert.equal(avail.availableStock, 28);
  assert.equal(avail.netRequirement, 0);
  assert.equal(avail.status, 'AVAILABLE');

  const onOrder = evaluateMrpRequirement({
    plannedProductionQty: 10,
    bomQtyPerUnit: 2,
    safetyStock: 5,
    onHand: 10,
    reserved: 0,
    quarantined: 0,
    blocked: 0,
    confirmedInbound: 15,
  });
  assert.equal(onOrder.status, 'ON_ORDER');
  assert.equal(onOrder.netRequirement, 0);

  const shortage = evaluateMrpRequirement({
    plannedProductionQty: 10,
    bomQtyPerUnit: 2,
    safetyStock: 5,
    onHand: 10,
    reserved: 2,
    quarantined: 1,
    blocked: 1,
    confirmedInbound: 5,
  });
  assert.equal(shortage.availableStock, 6);
  assert.equal(shortage.netRequirement, 14);
  assert.equal(shortage.status, 'SHORTAGE');
});

// UT-INV-01, UT-INV-08, UT-INV-09: Inventory formulas
test('UT-INV-01 & UT-INV-08..09: Available, ROP, and Days of Supply', () => {
  assert.equal(calculateAvailableStock({ onHand: 100, reserved: 20, quarantined: 5, blocked: 5 }), 70);
  assert.equal(calculateReorderPoint(10, 14, 25), 165);
  assert.equal(calculateDaysOfSupply(70, 10).dos, 7);
  assert.equal(calculateDaysOfSupply(70, 0).dos, null);
});

// UT-LOG-03..06: Tracking transitions, POD reconciliation, CO2e
test('UT-LOG-03: Tracking transitions reject invalid jumps', () => {
  assertValidTrackingTransition(null, 'PICKED_UP');
  assertValidTrackingTransition('PICKED_UP', 'DEPARTED');
  assert.throws(() => assertValidTrackingTransition(null, 'DELIVERED'), /Invalid tracking transition/);
  assert.throws(() => assertValidTrackingTransition('DELIVERED', 'IN_TRANSIT'), /Invalid tracking transition/);
});

test('UT-LOG-04..05: POD validates dispatched outstanding quantity and partial deliveries', () => {
  const partial = validatePodQuantities({
    dispatchedQty: 10,
    alreadyDeliveredQty: 0,
    alreadyRejectedQty: 0,
    acceptedQty: 6,
    rejectedQty: 0,
  });
  assert.equal(partial.outstandingQty, 4);
  assert.equal(partial.nextShipmentStatus, 'PARTIALLY_DELIVERED');

  assert.throws(() =>
    validatePodQuantities({
      dispatchedQty: 10,
      alreadyDeliveredQty: 6,
      alreadyRejectedQty: 0,
      acceptedQty: 5,
      rejectedQty: 0,
    })
  );
});

test('UT-LOG-06: CO2e returns Not calculated when emission inputs are incomplete', () => {
  const missing = calculateTransportCo2e({ distanceKm: 400, loadTons: 12, emissionFactorKgPerTkm: null });
  assert.equal(missing.co2eKg, null);
  assert.equal(missing.label, 'Not calculated');
  const complete = calculateTransportCo2e({ distanceKm: 400, loadTons: 10, emissionFactorKgPerTkm: 0.08 });
  assert.equal(complete.co2eKg, 320);
});
