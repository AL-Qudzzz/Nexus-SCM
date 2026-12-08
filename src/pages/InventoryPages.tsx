import React, { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  MinusCircle,
  PackageCheck,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api.ts';
import { useAuth } from '../lib/authContext.tsx';
import { formatDomainToken } from '../lib/format.ts';
import {
  AlertBanner,
  Button,
  Card,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/ui/Primitives.tsx';
import { ConfirmModal } from '../components/ui/EntityExtensions.tsx';

export function InventoryBalancesAndLedgerPage({
  initialSection = 'overview',
}: {
  initialSection?: 'overview' | 'warehouses' | 'balances' | 'ledger' | 'stock-policies' | 'alerts';
}) {
  const { hasPermission } = useAuth();
  const [section, setSection] = useState<'overview' | 'warehouses' | 'balances' | 'ledger' | 'stock-policies' | 'alerts'>(initialSection);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [balances, setBalances] = useState<any[]>([]);
  const [ledger, setLedger] = useState<any>(null);
  const [polData, setPolData] = useState<any>(null);
  const [master, setMaster] = useState<any>(null);
  const [adjModal, setAdjModal] = useState(false);
  const [issueModal, setIssueModal] = useState(false);
  const [policyModal, setPolicyModal] = useState(false);
  const [reverseTarget, setReverseTarget] = useState<any>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [adjForm, setAdjForm] = useState({ warehouseId: 'WH-001', itemType: 'PART', itemId: 'PRT-001', qtyDelta: 5, reason: '' });
  const [issueForm, setIssueForm] = useState({
    purpose: 'SCRAP',
    warehouseId: 'WH-001',
    itemType: 'PART',
    itemId: 'PRT-001',
    issuedQty: 2,
    notes: '',
  });
  const [policyForm, setPolicyForm] = useState({
    warehouseId: 'WH-001',
    itemType: 'PART',
    itemId: 'PRT-001',
    safetyStock: 20,
    leadTimeDays: 10,
    avgDailyDemand: 5,
    demandSourceNote: 'Operational stock threshold',
  });
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const load = () => {
    apiFetch<any[]>('/inventory/warehouses').then(setWarehouses).catch(() => {});
    apiFetch<any[]>('/inventory/balances').then(setBalances).catch(() => {});
    apiFetch('/inventory/ledger').then(setLedger).catch(() => {});
    apiFetch('/inventory/policies-alerts').then(setPolData).catch(() => {});
    apiFetch('/master-data').then(setMaster).catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const handleRequestAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/inventory/adjustments', { method: 'POST', body: adjForm });
      setAdjModal(false);
      setAdjForm({ ...adjForm, reason: '' });
      setMsg({ tone: 'success', text: 'Stock adjustment submitted to Approvals.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Adjustment request failed.' });
    }
  };

  const handleGoodsIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await apiFetch<any>('/inventory/goods-issues', {
        method: 'POST',
        headers: { 'Idempotency-Key': `ui-gi-${Date.now()}` },
        body: issueForm,
      });
      setIssueModal(false);
      setIssueForm({ ...issueForm, notes: '' });
      setMsg({ tone: 'success', text: `Goods issue ${res.issue_number || res.gi_number} posted.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Goods issue failed.' });
    }
  };

  const handleUpsertPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/inventory/policies', { method: 'POST', body: policyForm });
      setPolicyModal(false);
      setMsg({ tone: 'success', text: 'Reorder policy saved and alerts synchronized.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to save stock policy.' });
    }
  };

  const handleRecalculateAlerts = async () => {
    setMsg(null);
    try {
      const res = await apiFetch<any>('/inventory/alerts/recalculate', { method: 'POST' });
      setMsg({ tone: 'success', text: `Evaluated ${res.evaluated} active stock policies.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Alert recalculation failed.' });
    }
  };

  const handleReverseMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget) return;
    setMsg(null);
    try {
      await apiFetch(`/inventory/movements/${reverseTarget.movement_id}/reverse`, {
        method: 'POST',
        body: { reason: reverseReason },
      });
      setReverseTarget(null);
      setReverseReason('');
      setMsg({ tone: 'success', text: `Reversal entry posted for ${reverseTarget.movement_number}.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Reversal failed.' });
    }
  };

  const handleAckAlert = async (alertId: string) => {
    try {
      await apiFetch(`/inventory/alerts/${alertId}/acknowledge`, { method: 'POST' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to acknowledge alert.' });
    }
  };

  if (!ledger) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory Balances & Stock Ledger"
        subtitle="Available stock excludes reserved, quarantined, and blocked units. Every physical movement posts a permanent ledger entry."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`inline-flex items-center gap-1.5 text-xs font-semibold mr-2 ${ledger.reconciliation.isReconciled ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
              <ShieldCheck className="w-4 h-4" />
              {ledger.reconciliation.isReconciled
                ? `Reconciled · ${ledger.reconciliation.checkedCount} SKUs matched`
                : `${ledger.reconciliation.discrepancies.length} Discrepancies found`}
            </span>
            {hasPermission('inventory.write') && (
              <>
                <Button size="sm" variant="secondary" onClick={handleRecalculateAlerts}>
                  <RefreshCw className="w-3.5 h-3.5" /> Recalculate Alerts
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setPolicyModal(true)}>
                  <Sliders className="w-3.5 h-3.5" /> Reorder Policy
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setIssueModal(true)}>
                  <MinusCircle className="w-3.5 h-3.5" /> Goods Issue
                </Button>
                <Button size="sm" variant="primary" onClick={() => setAdjModal(true)}>
                  <Plus className="w-3.5 h-3.5" /> Adjustment
                </Button>
              </>
            )}
          </div>
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: 'overview', label: 'All Inventory' },
          { key: 'warehouses', label: 'Warehouses' },
          { key: 'balances', label: 'Stock Balances' },
          { key: 'ledger', label: 'Stock Ledger' },
          { key: 'stock-policies', label: 'Stock Policies' },
          { key: 'alerts', label: 'Stock Alerts' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setSection(tab.key as any)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              section === tab.key
                ? 'bg-[#1E4D8C] text-white'
                : 'bg-white border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {(section === 'warehouses' || section === 'overview') && warehouses.length > 0 && (
        <Card title="Warehouse Master" provenance="SYNTHETIC">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            {warehouses.map((w) => (
              <div key={w.warehouse_id} className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#1E4D8C]">{w.warehouse_code}</span>
                  <StatusBadge status={w.status || 'ACTIVE'} />
                </div>
                <div className="font-medium text-[#0F172A]">{w.warehouse_name}</div>
                <div className="text-[11px] text-[#64748B]">{formatDomainToken(w.warehouse_type)} · {w.region_name || w.region_id}</div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {(section === 'overview' || section === 'alerts') && polData?.alerts?.filter((a: any) => a.status !== 'RESOLVED').length > 0 && (
        <Card title="Active Stock Threshold Alerts" provenance="SYNTHETIC">
          <div className="divide-y divide-[#EEF2F6]">
            {polData.alerts
              .filter((a: any) => a.status !== 'RESOLVED')
              .map((a: any) => (
                <div key={a.alert_id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="font-mono font-bold text-[#0F172A]">{a.item_code}</span> at <span className="font-mono">{a.warehouse_code}</span>
                    <span className="ml-2 text-[#475569]">Available: <strong className="tabular-nums">{a.available_qty}</strong> · Threshold: <span className="tabular-nums">{a.threshold_qty}</span></span>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge status={a.severity} />
                    <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                    <StatusBadge status={a.status} />
                    {hasPermission('inventory.write') && a.status === 'OPEN' && (
                      <Button size="sm" variant="secondary" onClick={() => handleAckAlert(a.alert_id)}>Acknowledge</Button>
                    )}
                  </div>
                </div>
              ))}
          </div>
        </Card>
      )}

      {(section === 'overview' || section === 'balances') && (
        <Card title="Warehouse Stock Balances">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Warehouse</th>
                  <th className="py-2.5 px-3 font-semibold">Item</th>
                  <th className="py-2.5 px-3 font-semibold text-right">On Hand</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Reserved</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Available</th>
                  <th className="py-2.5 px-3 font-semibold text-right">In Transit</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Days of Supply</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {balances.map((b) => (
                  <tr key={b.balance_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 px-3 font-mono">{b.warehouse_code}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-mono font-bold text-[#0F172A]">{b.item_code}</div>
                      <div className="text-[11px] text-[#64748B]">{b.item_name} · {formatDomainToken(b.item_type)}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">{b.on_hand}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{b.reserved}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#1E4D8C]">{b.available}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{b.in_transit}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{b.days_of_supply !== null ? `${b.days_of_supply}d` : '—'}</td>
                    <td className="py-2.5 px-3"><StatusBadge status={b.health_status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {(section === 'overview' || section === 'stock-policies') && polData?.policies?.length > 0 && (
        <Card title="Active Reorder Policies (Safety Stock & ROP)" provenance="SYNTHETIC">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2 px-3 font-semibold">Warehouse</th>
                  <th className="py-2 px-3 font-semibold">Item</th>
                  <th className="py-2 px-3 font-semibold text-right">Safety Stock</th>
                  <th className="py-2 px-3 font-semibold text-right">Lead Time</th>
                  <th className="py-2 px-3 font-semibold text-right">Avg Daily Demand</th>
                  <th className="py-2 px-3 font-semibold text-right">Reorder Point</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {polData.policies.map((p: any) => (
                  <tr key={p.policy_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2 px-3 font-mono">{p.warehouse_code}</td>
                    <td className="py-2 px-3 font-mono font-semibold text-[#0F172A]">{p.item_code || p.item_id}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{p.safety_stock}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{p.lead_time_days}d</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{p.avg_daily_demand}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-[#1E4D8C]">{p.reorder_point}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {(section === 'overview' || section === 'ledger') && (
        <Card title="Inventory Movement Ledger" subtitle="Chronological history of receipts, production issues, transfers, adjustments, and dispatches">
        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0] sticky top-0">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Movement</th>
                <th className="py-2.5 px-3 font-semibold">Type</th>
                <th className="py-2.5 px-3 font-semibold">Location & Item</th>
                <th className="py-2.5 px-3 font-semibold text-right">Change</th>
                <th className="py-2.5 px-3 font-semibold text-right">Balance After</th>
                <th className="py-2.5 px-3 font-semibold">Reference</th>
                <th className="py-2.5 px-3 font-semibold">Timestamp</th>
                <th className="py-2.5 px-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {ledger.movements.map((m: any) => (
                <tr key={m.movement_id} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-3 font-mono font-semibold text-[#0F172A]">{m.movement_number}</td>
                  <td className="py-2.5 px-3 text-[#475569]">{formatDomainToken(m.movement_type)}</td>
                  <td className="py-2.5 px-3 font-mono">{m.warehouse_code} · {m.item_id}</td>
                  <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${m.qty_delta >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                    {m.qty_delta > 0 ? `+${m.qty_delta}` : m.qty_delta}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{m.balance_after}</td>
                  <td className="py-2.5 px-3 font-mono text-[#475569]">{m.source_document_number}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-[11px] text-[#64748B]">{m.occurred_at.slice(0, 19).replace('T', ' ')}</td>
                  <td className="py-2.5 px-3 text-right">
                    {hasPermission('inventory.write') && !m.is_reversed && !m.reversal_of_movement_id && m.movement_type !== 'REVERSAL' ? (
                      <Button size="sm" variant="ghost" onClick={() => setReverseTarget(m)}>
                        <RotateCcw className="w-3 h-3" /> Reverse
                      </Button>
                    ) : (
                      <span className="text-[11px] text-[#94A3B8]">{m.is_reversed ? 'Reversed' : '—'}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </Card>
      )}

      <Modal open={adjModal} title="Request Stock Adjustment" onClose={() => setAdjModal(false)}>
        <form onSubmit={handleRequestAdjustment} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Target Balance</label>
            <select
              value={`${adjForm.warehouseId}|${adjForm.itemType}|${adjForm.itemId}`}
              onChange={(e) => {
                const [warehouseId, itemType, itemId] = e.target.value.split('|');
                setAdjForm({ ...adjForm, warehouseId, itemType, itemId });
              }}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
            >
              {balances.map((b) => (
                <option key={b.balance_id} value={`${b.warehouse_id}|${b.item_type}|${b.item_id}`}>
                  {b.warehouse_code} · {b.item_code} (On hand: {b.on_hand})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Quantity Change (+/-)</label>
            <input type="number" required value={adjForm.qtyDelta} onChange={(e) => setAdjForm({ ...adjForm, qtyDelta: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Cycle Count / Audit Reason</label>
            <input type="text" required value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} placeholder="Cycle count variance" className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
          </div>
          <Button type="submit" variant="primary" className="w-full">Submit Adjustment for Approval</Button>
        </form>
      </Modal>

      <Modal open={issueModal} title="Post Standalone Goods Issue" onClose={() => setIssueModal(false)}>
        <form onSubmit={handleGoodsIssue} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Issue Purpose</label>
              <select value={issueForm.purpose} onChange={(e) => setIssueForm({ ...issueForm, purpose: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                <option value="SCRAP">Scrap / Damaged</option>
                <option value="SAMPLE">Engineering Sample</option>
                <option value="MAINTENANCE">Maintenance Consumption</option>
                <option value="OTHER">Other Operational Issue</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Issued Qty</label>
              <input type="number" min={1} required value={issueForm.issuedQty} onChange={(e) => setIssueForm({ ...issueForm, issuedQty: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Target Stock Balance</label>
            <select
              value={`${issueForm.warehouseId}|${issueForm.itemType}|${issueForm.itemId}`}
              onChange={(e) => {
                const [warehouseId, itemType, itemId] = e.target.value.split('|');
                setIssueForm({ ...issueForm, warehouseId, itemType, itemId });
              }}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
            >
              {balances.map((b) => (
                <option key={b.balance_id} value={`${b.warehouse_id}|${b.item_type}|${b.item_id}`}>
                  {b.warehouse_code} · {b.item_code} (Available: {b.available})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Notes</label>
            <input type="text" required value={issueForm.notes} onChange={(e) => setIssueForm({ ...issueForm, notes: e.target.value })} placeholder="Inspection disposition reference" className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
          </div>
          <Button type="submit" variant="primary" className="w-full">Post Goods Issue</Button>
        </form>
      </Modal>

      <Modal open={policyModal} title="Configure Reorder Point Policy" onClose={() => setPolicyModal(false)}>
        <form onSubmit={handleUpsertPolicy} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Warehouse</label>
              <select value={policyForm.warehouseId} onChange={(e) => setPolicyForm({ ...policyForm, warehouseId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master?.warehouses || []).map((w: any) => <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_code}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Item</label>
              <select
                value={`${policyForm.itemType}|${policyForm.itemId}`}
                onChange={(e) => {
                  const [itemType, itemId] = e.target.value.split('|');
                  setPolicyForm({ ...policyForm, itemType, itemId });
                }}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {(master?.parts || []).map((p: any) => <option key={p.part_id} value={`PART|${p.part_id}`}>{p.part_code} (Part)</option>)}
                {(master?.models || []).map((m: any) => <option key={m.model_id} value={`FINISHED_GOOD|${m.model_id}`}>{m.model_code} (Vehicle)</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Safety Stock</label>
              <input type="number" min={0} required value={policyForm.safetyStock} onChange={(e) => setPolicyForm({ ...policyForm, safetyStock: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Lead Time (Days)</label>
              <input type="number" min={0} required value={policyForm.leadTimeDays} onChange={(e) => setPolicyForm({ ...policyForm, leadTimeDays: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Avg Daily Demand</label>
              <input type="number" min={0} step="0.5" required value={policyForm.avgDailyDemand} onChange={(e) => setPolicyForm({ ...policyForm, avgDailyDemand: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
          </div>
          <Button type="submit" variant="primary" className="w-full">Save Reorder Policy</Button>
        </form>
      </Modal>

      <Modal open={Boolean(reverseTarget)} title={`Reverse Movement · ${reverseTarget?.movement_number || ''}`} onClose={() => setReverseTarget(null)}>
        <form onSubmit={handleReverseMovement} className="space-y-3 text-xs">
          <p className="text-[#475569]">
            Posts a compensating ledger entry reversing {reverseTarget?.qty_delta} units at {reverseTarget?.warehouse_code}.
          </p>
          <input type="text" required placeholder="Reversal justification" value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
          <Button type="submit" variant="danger" className="w-full">Post Compensating Reversal</Button>
        </form>
      </Modal>
    </div>
  );
}

export function GoodsReceiptsAndTransfersPage({
  initialSection = 'goods-receipts',
}: {
  initialSection?: 'goods-receipts' | 'transfers' | 'dealer-stock-swap';
}) {
  const { hasPermission } = useAuth();
  const [section, setSection] = useState<'all' | 'goods-receipts' | 'transfers' | 'dealer-stock-swap'>(
    initialSection === 'goods-receipts' ? 'all' : initialSection
  );
  const [grnData, setGrnData] = useState<any>(null);
  const [transfers, setTransfers] = useState<any[]>([]);
  const [swapRecs, setSwapRecs] = useState<any[]>([]);
  const [swaps, setSwaps] = useState<any[]>([]);
  const [master, setMaster] = useState<any>(null);
  const [trfModal, setTrfModal] = useState(false);
  const [swapModal, setSwapModal] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{ title: string; message: string; onConfirm: () => void } | null>(null);
  const [trfForm, setTrfForm] = useState({ originWarehouseId: 'WH-001', destinationWarehouseId: 'WH-003', itemType: 'PART', itemId: 'PRT-001', requestedQty: 10, reason: 'Regional hub balancing', submitImmediately: true });
  const [swapForm, setSwapForm] = useState({ sourceDealerId: 'DLR-001', targetDealerId: 'DLR-002', modelId: 'MOD-001', requestedQty: 2, reason: 'Regional dealer compound rebalance' });
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setSection(initialSection === 'goods-receipts' ? 'all' : initialSection);
  }, [initialSection]);

  const load = () => {
    apiFetch('/inventory/goods-receipts').then(setGrnData).catch(() => {});
    apiFetch<any[]>('/inventory/transfers').then(setTransfers).catch(() => {});
    apiFetch<any[]>('/inventory/dealer-swaps/recommendations').then(setSwapRecs).catch(() => {});
    apiFetch<any[]>('/inventory/dealer-swaps').then(setSwaps).catch(() => {});
    apiFetch('/master-data').then(setMaster).catch(() => {});
  };
  useEffect(() => {
    load();
  }, []);

  const postPoGrn = async (po: any) => {
    setMsg(null);
    const remaining = po.ordered_qty - po.received_qty;
    try {
      const res = await apiFetch<any>('/inventory/goods-receipts', {
        method: 'POST',
        headers: { 'Idempotency-Key': `ui-po-grn-${po.po_line_id}-${Date.now()}` },
        body: { sourceType: 'SUPPLIER_PO', sourceId: po.po_id, poLineId: po.po_line_id, receivedQty: remaining, notes: 'Warehouse goods receipt posted' },
      });
      setMsg({ tone: 'success', text: `Posted ${res.grn_number} for ${remaining} units of ${po.part_code}.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Goods receipt failed.' });
    }
  };

  const postFgGrn = async (fg: any) => {
    setMsg(null);
    const remaining = fg.completed_qty - fg.received_qty;
    try {
      const res = await apiFetch<any>('/inventory/goods-receipts', {
        method: 'POST',
        headers: { 'Idempotency-Key': `ui-fg-grn-${fg.fg_receipt_ref_id}-${Date.now()}` },
        body: { sourceType: 'PRODUCTION_COMPLETION', sourceId: fg.fg_receipt_ref_id, receivedQty: remaining, notes: 'Finished vehicle yard check-in' },
      });
      setMsg({ tone: 'success', text: `Checked in ${res.grn_number} for ${remaining} vehicles.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Vehicle check-in failed.' });
    }
  };

  const createTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/inventory/transfers', { method: 'POST', body: trfForm });
      setTrfModal(false);
      setMsg({ tone: 'success', text: 'Stock transfer created.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Transfer creation failed.' });
    }
  };

  const transitionTransfer = async (transferId: string, action: string, comment?: string) => {
    setMsg(null);
    try {
      await apiFetch(`/inventory/transfers/${transferId}/transition`, {
        method: 'POST',
        body: { action, comment },
      });
      setMsg({ tone: 'success', text: `Transfer ${formatDomainToken(action).toLowerCase()}.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Transfer update failed.' });
    }
  };

  const createDealerSwap = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/inventory/dealer-swaps', {
        method: 'POST',
        body: { ...swapForm, submitImmediately: true },
      });
      setSwapModal(false);
      setMsg({ tone: 'success', text: 'Dealer stock swap proposed.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to create dealer swap.' });
    }
  };

  const transitionSwap = async (swapId: string, action: string) => {
    setMsg(null);
    try {
      await apiFetch(`/inventory/dealer-swaps/${swapId}/transition`, {
        method: 'POST',
        body: { action },
      });
      setMsg({ tone: 'success', text: `Dealer swap ${formatDomainToken(action).toLowerCase()}.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Dealer swap transition failed.' });
    }
  };

  if (!grnData) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Goods Receipts, Transfers & Dealer Swaps"
        subtitle="Authoritative receiving gate for supplier deliveries and completed builds before stock becomes available."
        actions={
          hasPermission('inventory.write') && (
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => setSwapModal(true)}>
                <ArrowRightLeft className="w-4 h-4" /> New Dealer Swap
              </Button>
              <Button variant="primary" onClick={() => setTrfModal(true)}>
                <ArrowRightLeft className="w-4 h-4" /> New Stock Transfer
              </Button>
            </div>
          )
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: 'all', label: 'All Receiving & Movements' },
          { key: 'goods-receipts', label: 'Goods Receipts (GRN)' },
          { key: 'transfers', label: 'Stock Transfers' },
          { key: 'dealer-stock-swap', label: 'Dealer Stock Swaps' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setSection(tab.key as any)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              section === tab.key
                ? 'bg-[#1E4D8C] text-white'
                : 'bg-white border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {(section === 'all' || section === 'goods-receipts') && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card title="Open Supplier Orders Ready for Receipt">
            <div className="space-y-2.5 text-xs">
              {grnData.pendingPoReceives.length === 0 ? (
                <p className="text-[#64748B]">All open purchase orders have been received.</p>
              ) : (
                grnData.pendingPoReceives.map((po: any) => (
                  <div key={po.po_line_id} className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center justify-between gap-3">
                    <div>
                      <div className="font-mono font-bold text-[#0F172A]">{po.po_number} · {po.part_code}</div>
                      <div className="text-[#475569] mt-0.5 tabular-nums">{po.supplier_name} · Ordered {po.ordered_qty} · Confirmed {po.confirmed_qty} · Received {po.received_qty}</div>
                    </div>
                    {hasPermission('inventory.write') && (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() =>
                          setConfirmAction({
                            title: `Post Physical GRN · ${po.po_number}`,
                            message: `Post receipt for ${po.ordered_qty - po.received_qty} units of ${po.part_code} into warehouse stock and record an immutable inventory ledger entry?`,
                            onConfirm: () => postPoGrn(po),
                          })
                        }
                      >
                        <PackageCheck className="w-3.5 h-3.5" /> Post Receipt ({po.ordered_qty - po.received_qty})
                      </Button>
                    )}
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card title="Completed Builds Awaiting Yard Check-In">
            <div className="space-y-2.5 text-xs">
              {grnData.pendingFgReceipts.length === 0 ? (
                <p className="text-[#64748B]">No completed builds awaiting yard check-in.</p>
              ) : (
                grnData.pendingFgReceipts.map((fg: any) => (
                  <div key={fg.fg_receipt_ref_id} className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center justify-between gap-3">
                    <div>
                      <div className="font-mono font-bold text-[#0F172A]">{fg.reference_number} · {fg.model_code}</div>
                      <div className="text-[#475569] mt-0.5 tabular-nums">Order {fg.production_order_number} → {fg.warehouse_code} ({fg.completed_qty - fg.received_qty} pending)</div>
                    </div>
                    {hasPermission('inventory.write') && (
                      <Button
                        size="sm"
                        variant="amber"
                        onClick={() =>
                          setConfirmAction({
                            title: `Check In Finished Vehicles · ${fg.reference_number}`,
                            message: `Receive ${fg.completed_qty - fg.received_qty} finished units of ${fg.model_code} into ${fg.warehouse_code} available stock?`,
                            onConfirm: () => postFgGrn(fg),
                          })
                        }
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Check In Vehicles
                      </Button>
                    )}
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      )}

      {(section === 'all' || section === 'transfers') && (
        <Card title="Inter-Warehouse Stock Transfers">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Transfer</th>
                  <th className="py-2.5 px-3 font-semibold">Route</th>
                  <th className="py-2.5 px-3 font-semibold">Item</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Received / Requested</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {transfers.map((t) => (
                  <tr key={t.transfer_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">{t.transfer_number}</td>
                    <td className="py-2.5 px-3 font-mono">{t.origin_code} → {t.destination_code}</td>
                    <td className="py-2.5 px-3 font-mono">{t.item_id}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{t.received_qty} / {t.requested_qty}</td>
                    <td className="py-2.5 px-3"><StatusBadge status={t.status} /></td>
                    <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                      {hasPermission('inventory.write') && t.status === 'DRAFT' && (
                        <Button size="sm" variant="secondary" onClick={() => transitionTransfer(t.transfer_id, 'SUBMIT')}>Submit</Button>
                      )}
                      {hasPermission('inventory.approve') && t.status === 'REQUESTED' && (
                        <>
                          <Button size="sm" variant="primary" onClick={() => transitionTransfer(t.transfer_id, 'APPROVE')}>Approve</Button>
                          <Button size="sm" variant="danger" onClick={() => transitionTransfer(t.transfer_id, 'REJECT', 'Rejected by warehouse supervisor')}>Reject</Button>
                        </>
                      )}
                      {hasPermission('inventory.write') && t.status === 'APPROVED' && (
                        <Button size="sm" variant="secondary" onClick={() => apiFetch(`/inventory/transfers/${t.transfer_id}/dispatch`, { method: 'POST' }).then(load).catch((e) => setMsg({ tone: 'error', text: e.message }))}>
                          Dispatch
                        </Button>
                      )}
                      {hasPermission('inventory.write') && t.status === 'IN_TRANSIT' && (
                        <Button size="sm" variant="primary" onClick={() => apiFetch(`/inventory/transfers/${t.transfer_id}/receive`, { method: 'POST', body: {} }).then(load).catch((e) => setMsg({ tone: 'error', text: e.message }))}>
                          Receive
                        </Button>
                      )}
                      {hasPermission('inventory.write') && ['DRAFT', 'REQUESTED', 'APPROVED'].includes(t.status) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setConfirmAction({
                              title: `Cancel Transfer ${t.transfer_number}`,
                              message: `Cancel stock transfer ${t.transfer_number} (${t.origin_code} → ${t.destination_code})?`,
                              onConfirm: () => transitionTransfer(t.transfer_id, 'CANCEL', 'Cancelled'),
                            })
                          }
                        >
                          Cancel
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {(section === 'all' || section === 'dealer-stock-swap') && (
        <Card title="Dealer Network Stock Swaps" subtitle="Rebalance finished vehicles between regional dealer compounds to cover localized deficits" provenance="SYNTHETIC">
        {swapRecs.length > 0 && (
          <div className="mb-4 space-y-2">
            <div className="text-xs font-semibold text-[#0F172A]">Recommended Network Rebalances</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
              {swapRecs.slice(0, 4).map((rec, idx) => (
                <div key={`${rec.sourceDealerId}-${rec.targetDealerId}-${rec.modelId}-${idx}`} className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-[#0F172A]">{rec.modelCode} · {rec.suggestedSwapQty} units</div>
                    <div className="text-[#475569] mt-0.5">{rec.sourceDealerName} → {rec.targetDealerName}</div>
                  </div>
                  {hasPermission('inventory.write', 'logistics.write') && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setSwapForm({
                          sourceDealerId: rec.sourceDealerId,
                          targetDealerId: rec.targetDealerId,
                          modelId: rec.modelId,
                          requestedQty: rec.suggestedSwapQty,
                          reason: `Network balance: surplus ${rec.sourceAvailable} vs deficit ${rec.targetDeficit}`,
                        });
                        setSwapModal(true);
                      }}
                    >
                      Propose Swap
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Swap #</th>
                <th className="py-2.5 px-3 font-semibold">Dealers</th>
                <th className="py-2.5 px-3 font-semibold">Model & Qty</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {swaps.map((s) => (
                <tr key={s.swap_id} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">{s.swap_number}</td>
                  <td className="py-2.5 px-3">{s.source_dealer_name} → {s.target_dealer_name}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">{s.model_code} × {s.requested_qty}</td>
                  <td className="py-2.5 px-3"><StatusBadge status={s.status} /></td>
                  <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                    {hasPermission('inventory.approve', 'logistics.approve') && ['DRAFT', 'PROPOSED'].includes(s.status) && (
                      <>
                        <Button size="sm" variant="primary" onClick={() => transitionSwap(s.swap_id, 'APPROVE')}>Approve</Button>
                        <Button size="sm" variant="danger" onClick={() => transitionSwap(s.swap_id, 'REJECT')}>Reject</Button>
                      </>
                    )}
                    {hasPermission('inventory.write', 'logistics.write') && s.status === 'APPROVED' && (
                      <Button size="sm" variant="secondary" onClick={() => transitionSwap(s.swap_id, 'DISPATCH')}>Dispatch</Button>
                    )}
                    {hasPermission('inventory.write', 'logistics.write') && s.status === 'IN_TRANSIT' && (
                      <Button size="sm" variant="primary" onClick={() => transitionSwap(s.swap_id, 'COMPLETE')}>Complete</Button>
                    )}
                    {hasPermission('inventory.write', 'logistics.write') && ['DRAFT', 'PROPOSED', 'APPROVED'].includes(s.status) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setConfirmAction({
                            title: `Cancel Dealer Swap ${s.swap_number}`,
                            message: `Cancel dealer swap ${s.swap_number} (${s.source_dealer_name} → ${s.target_dealer_name})?`,
                            onConfirm: () => transitionSwap(s.swap_id, 'CANCEL'),
                          })
                        }
                      >
                        Cancel
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </Card>
      )}

      {(section === 'all' || section === 'goods-receipts') && (
        <Card title="Posted Goods Receipts">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Receipt #</th>
                  <th className="py-2.5 px-3 font-semibold">Source</th>
                  <th className="py-2.5 px-3 font-semibold">Warehouse</th>
                  <th className="py-2.5 px-3 font-semibold">Item</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Received Qty</th>
                  <th className="py-2.5 px-3 font-semibold">Posted By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {grnData.receipts.map((r: any) => (
                  <tr key={r.grn_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">{r.grn_number}</td>
                    <td className="py-2.5 px-3 text-[#475569]">{formatDomainToken(r.source_type)}</td>
                    <td className="py-2.5 px-3 font-mono">{r.warehouse_code}</td>
                    <td className="py-2.5 px-3 font-mono">{r.item_id}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#15803D]">+{r.received_qty}</td>
                    <td className="py-2.5 px-3">{r.posted_by_name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={trfModal} title="Create Stock Transfer" onClose={() => setTrfModal(false)}>
        <form onSubmit={createTransfer} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Origin Warehouse</label>
              <select value={trfForm.originWarehouseId} onChange={(e) => setTrfForm({ ...trfForm, originWarehouseId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master?.warehouses || []).map((w: any) => <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_code}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Destination Warehouse</label>
              <select value={trfForm.destinationWarehouseId} onChange={(e) => setTrfForm({ ...trfForm, destinationWarehouseId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master?.warehouses || []).map((w: any) => <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_code}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Part</label>
              <select value={trfForm.itemId} onChange={(e) => setTrfForm({ ...trfForm, itemId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master?.parts || []).map((p: any) => <option key={p.part_id} value={p.part_id}>{p.part_code}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Quantity</label>
              <input type="number" min={1} required value={trfForm.requestedQty} onChange={(e) => setTrfForm({ ...trfForm, requestedQty: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
          </div>
          <Button type="submit" variant="primary" className="w-full">Create & Submit Transfer</Button>
        </form>
      </Modal>

      <Modal open={swapModal} title="Propose Dealer Stock Swap" onClose={() => setSwapModal(false)}>
        <form onSubmit={createDealerSwap} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Source Dealer</label>
              <select value={swapForm.sourceDealerId} onChange={(e) => setSwapForm({ ...swapForm, sourceDealerId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master?.dealers || []).map((d: any) => <option key={d.dealer_id} value={d.dealer_id}>{d.dealer_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Target Dealer</label>
              <select value={swapForm.targetDealerId} onChange={(e) => setSwapForm({ ...swapForm, targetDealerId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master?.dealers || []).map((d: any) => <option key={d.dealer_id} value={d.dealer_id}>{d.dealer_name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Vehicle Model</label>
              <select value={swapForm.modelId} onChange={(e) => setSwapForm({ ...swapForm, modelId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master?.models || []).map((m: any) => <option key={m.model_id} value={m.model_id}>{m.model_code}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Swap Quantity</label>
              <input type="number" min={1} required value={swapForm.requestedQty} onChange={(e) => setSwapForm({ ...swapForm, requestedQty: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Reason</label>
            <input type="text" required value={swapForm.reason} onChange={(e) => setSwapForm({ ...swapForm, reason: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
          </div>
          <Button type="submit" variant="primary" className="w-full">Submit Swap Proposal</Button>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmAction)}
        title={confirmAction?.title || ''}
        message={confirmAction?.message || ''}
        confirmLabel="Confirm"
        onClose={() => setConfirmAction(null)}
        onConfirm={() => {
          confirmAction?.onConfirm();
          setConfirmAction(null);
        }}
      />
    </div>
  );
}
