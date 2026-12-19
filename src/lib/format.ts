const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  UNDER_REVIEW: 'Under review',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  REVISION_REQUESTED: 'Revision requested',
  RELEASED: 'Released',
  RELEASED_TO_PRODUCTION: 'Released to floor',
  PENDING: 'Pending',
  PENDING_APPROVAL: 'Pending approval',
  PENDING_GRN: 'Awaiting check-in',
  PARTIAL_GRN: 'Partial check-in',
  PARTIALLY_CONFIRMED: 'Partially confirmed',
  PARTIALLY_RECEIVED: 'Partially received',
  PARTIALLY_DELIVERED: 'Partially delivered',
  CONFIRMED: 'Confirmed',
  SENT: 'Sent to supplier',
  PLANNED: 'Planned',
  READY: 'Ready to ship',
  DISPATCHED: 'Dispatched',
  IN_PROGRESS: 'In progress',
  IN_TRANSIT: 'In transit',
  ARRIVED_AT_HUB: 'Arrived at hub',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  RECEIVED: 'Received',
  COMPLETED: 'Completed',
  AVAILABLE: 'Available',
  RESERVED: 'Reserved',
  ON_ORDER: 'On order',
  SHORTAGE: 'Shortage',
  BELOW_ROP: 'Below reorder point',
  WARNING: 'Low stock',
  CRITICAL: 'Critical',
  HEALTHY: 'Healthy',
  OPEN: 'Open',
  ASSIGNED: 'Assigned',
  ACKNOWLEDGED: 'Acknowledged',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
  STAGED: 'Staged',
  VALIDATED: 'Validated',
  VALIDATION_FAILED: 'Validation failed',
  PUBLISHED: 'Published',
  SUCCEEDED: 'Completed',
  FAILED: 'Failed',
  EXCEPTION: 'Exception',
  CANCELLED: 'Cancelled',
  ON_HOLD: 'On hold',
  FULL: 'Full delivery',
  PARTIAL: 'Partial delivery',
  VERIFIED: 'Verified',
  POSTED: 'Posted',
  FULFILLED: 'Fulfilled',
  ACCEPTED_EXCEPTION: 'Accepted exception',
};

const TOKEN_LABELS: Record<string, string> = {
  GLOBAL: 'Global',
  JAPAN: 'Japan',
  OUTSIDE_JAPAN: 'Outside Japan',
  NORTH_AMERICA: 'North America',
  EUROPE: 'Europe',
  ASIA: 'Asia',
  CHINA: 'China',
  SALES: 'Global sales',
  PRODUCTION: 'Vehicle production',
  EXPORTS: 'Japan exports',
  ELECTRIFIED_SALES: 'Electrified sales',
  LEXUS_SALES: 'Lexus sales',
  MONTHLY: 'Monthly',
  ANNUAL: 'Annual',
  SEASONAL_NAIVE: 'Seasonal naive',
  MOVING_AVERAGE: 'Moving average',
  DEMAND_PLAN: 'Demand plan',
  PURCHASE_REQUEST: 'Purchase request',
  PURCHASE_ORDER: 'Purchase order',
  STOCK_ADJUSTMENT: 'Stock adjustment',
  STOCK_ALERT: 'Stock alert',
  SUPPLIER_PO: 'Supplier purchase order',
  PRODUCTION_COMPLETION: 'Completed production build',
  TOYOTA_MONTHLY_RESULTS: 'Toyota monthly disclosures',
  OICA_BENCHMARK: 'Global automotive benchmark',
  GRN_PO: 'Purchase order receipt',
  GRN_FG: 'Finished vehicle check-in',
  GI_PRODUCTION: 'Production issue',
  GI_DISPATCH: 'Carrier dispatch',
  TRANSFER_OUT: 'Transfer out',
  TRANSFER_IN: 'Transfer in',
  ADJUSTMENT: 'Inventory adjustment',
  MANUAL: 'Manual request',
  MRP_SHORTAGE: 'Material shortage',
  PART: 'Part',
  VEHICLE: 'Vehicle',
  ROAD: 'Road',
  SEA: 'Ocean',
  RAIL: 'Rail',
};

export function formatStatusLabel(status: string | null | undefined): string {
  if (!status) return 'Unknown';
  const upper = status.toUpperCase();
  if (STATUS_LABELS[upper]) return STATUS_LABELS[upper];
  return titleCaseWords(upper.replace(/_/g, ' '));
}

export function formatDomainToken(token: string | null | undefined): string {
  if (!token) return '—';
  const upper = token.toUpperCase();
  if (TOKEN_LABELS[upper]) return TOKEN_LABELS[upper];
  return titleCaseWords(token.replace(/_/g, ' '));
}

export function formatProvenanceLabel(status: string | null | undefined): string {
  switch (status) {
    case 'REAL_PUBLIC':
      return 'Public disclosures';
    case 'CASE_REFERENCE':
      return 'Reference defaults';
    case 'SYNTHETIC':
      return 'Demo workflow';
    case 'INDUSTRY_CONTEXT':
      return 'Industry benchmark';
    default:
      return formatStatusLabel(status);
  }
}

export function titleCaseWords(input: string): string {
  const lower = input.trim().toLowerCase();
  if (!lower) return '';
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}
