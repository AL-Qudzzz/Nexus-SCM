import React, { useEffect, useState } from 'react';
import { ArrowRightLeft, CheckCircle2, PackageCheck, Plus, ShieldCheck } from 'lucide-react';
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

export function InventoryBalancesAndLedgerPage() {
  const { hasPermission } = useAuth();
  const [balances, setBalances] = useState<any[]>([]);
  const [ledger, setLedger] = useState<any>(null);
  const [polData, setPolData] = useState<any>(null);
  const [adjModal, setAdjModal] = useState(false);
  const [adjForm, setAdjForm] = useState({ warehouseId: 'WH-001', itemType: 'PART', itemId: 'PRT-001', qtyDelta: 5, reason: '' });
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const load = () => {
    apiFetch<any[]>('/inventory/balances').then(setBalances).catch(() => {});
    apiFetch('/inventory/ledger').then(setLedger).catch(() => {});
    apiFetch('/inventory/policies-alerts').then(setPolData).catch(() => {});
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
          <div className="flex items-center gap-4 flex-wrap">
            <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${ledger.reconciliation.isReconciled ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
              <ShieldCheck className="w-4 h-4" />
              {ledger.reconciliation.isReconciled
                ? `Reconciled · ${ledger.reconciliation.checkedCount} SKUs matched`
                : `${ledger.reconciliation.discrepancies.length} Discrepancies found`}
            </span>
            {hasPermission('inventory.write') && (
              <Button variant="secondary" onClick={() => setAdjModal(true)}>
                <Plus className="w-4 h-4" /> Request Adjustment
              </Button>
            )}
          </div>
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      {polData?.alerts?.filter((a: any) => a.status !== 'RESOLVED').length > 0 && (
        <Card title="Active Stock Threshold Alerts">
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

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
    </div>
  );
}

export function GoodsReceiptsAndTransfersPage() {
  const { hasPermission } = useAuth();
  const [grnData, setGrnData] = useState<any>(null);
  const [transfers, setTransfers] = useState<any[]>([]);
  const [master, setMaster] = useState<any>(null);
  const [trfModal, setTrfModal] = useState(false);
  const [trfForm, setTrfForm] = useState({ originWarehouseId: 'WH-001', destinationWarehouseId: 'WH-003', itemType: 'PART', itemId: 'PRT-001', requestedQty: 10, reason: 'Regional hub balancing' });
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const load = () => {
    apiFetch('/inventory/goods-receipts').then(setGrnData).catch(() => {});
    apiFetch<any[]>('/inventory/transfers').then(setTransfers).catch(() => {});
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

  if (!grnData) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Goods Receipts & Warehouse Transfers"
        subtitle="Authoritative receiving gate for supplier deliveries and completed builds before stock becomes available."
        actions={
          hasPermission('inventory.write') && (
            <Button variant="primary" onClick={() => setTrfModal(true)}>
              <ArrowRightLeft className="w-4 h-4" /> New Stock Transfer
            </Button>
          )
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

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
                    <Button size="sm" variant="primary" onClick={() => postPoGrn(po)}>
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
                    <Button size="sm" variant="amber" onClick={() => postFgGrn(fg)}>
                      <CheckCircle2 className="w-3.5 h-3.5" /> Check In Vehicles
                    </Button>
                  )}
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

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
                  <td className="py-2.5 px-3 text-right space-x-2">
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
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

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
          <Button type="submit" variant="primary" className="w-full">Create Transfer</Button>
        </form>
      </Modal>
    </div>
  );
}
