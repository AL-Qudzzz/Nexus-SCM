import React, { useEffect, useState } from 'react';
import { Check, Plus, Send } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api.ts';
import { useAuth } from '../lib/authContext.tsx';
import { formatDomainToken, formatStatusLabel } from '../lib/format.ts';
import { Link } from '../lib/router.tsx';
import {
  AlertBanner,
  Button,
  Card,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/ui/Primitives.tsx';

export function SuppliersAndAssessmentsPage() {
  const { hasPermission } = useAuth();
  const [supData, setSupData] = useState<any>(null);
  const [assessments, setAssessments] = useState<any[]>([]);
  const [cars, setCars] = useState<any[]>([]);
  const [carModal, setCarModal] = useState<string | null>(null);
  const [carForm, setCarForm] = useState({ title: '', description: '', dueDate: '2026-11-15' });
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const load = () => {
    apiFetch('/procurement/suppliers').then(setSupData).catch(() => {});
    apiFetch<any[]>('/procurement/assessments').then(setAssessments).catch(() => {});
    apiFetch<any[]>('/procurement/corrective-actions').then(setCars).catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreateCar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!carModal) return;
    try {
      await apiFetch('/procurement/corrective-actions', {
        method: 'POST',
        body: { assessmentId: carModal, ...carForm },
      });
      setCarModal(null);
      setCarForm({ title: '', description: '', dueDate: '2026-11-15' });
      setMsg({ tone: 'success', text: 'Corrective action assigned to supplier.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to create corrective action.' });
    }
  };

  const handleVerifyCar = async (actionId: string, decision: 'CLOSED' | 'REJECTED') => {
    try {
      await apiFetch(`/procurement/corrective-actions/${actionId}/verify`, {
        method: 'POST',
        body: { decision, closureNotes: `Verified via Procurement workspace (${decision})` },
      });
      setMsg({ tone: 'success', text: `Corrective action marked ${formatStatusLabel(decision).toLowerCase()}.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Verification failed.' });
    }
  };

  if (!supData) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Suppliers, Assessments & Corrective Actions"
        subtitle="Public Tier-1 supplier disclosures alongside active supplier scorecards and corrective action tracking."
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <Card title="Tier-1 Public Supplier Disclosures" provenance="REAL_PUBLIC">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {supData.publicAggregates.map((agg: any) => (
            <div key={agg.aggregate_id} className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
              <div className="font-mono text-xs font-bold text-[#3979C9]">{agg.fiscal_year}</div>
              <div className="text-xl font-display font-bold tabular-nums text-[#0F172A] mt-1">{agg.supplier_count} Suppliers</div>
              <div className="text-xs font-medium text-[#0F172A] mt-0.5">{agg.category}</div>
              <p className="text-[11px] text-[#64748B] mt-1">{agg.scope_footnote}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Active Supplier Registry">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Code</th>
                <th className="py-2.5 px-3 font-semibold">Supplier Name</th>
                <th className="py-2.5 px-3 font-semibold">Region & Category</th>
                <th className="py-2.5 px-3 font-semibold">Qualified Parts</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {supData.suppliers.map((s: any) => (
                <tr key={s.supplier_id} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-3 font-mono font-bold text-[#1E4D8C]">{s.supplier_code}</td>
                  <td className="py-2.5 px-3 font-medium text-[#0F172A]">{s.supplier_name}</td>
                  <td className="py-2.5 px-3 text-[#475569]">{s.region_name} · {s.category}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">{(s.parts || []).map((p: any) => `${p.part_code} (${p.lead_time_days}d)`).join(', ')}</td>
                  <td className="py-2.5 px-3"><StatusBadge status={s.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card title="Supplier Quality & Sustainability Assessments">
          <div className="space-y-3">
            {assessments.map((a) => (
              <div key={a.assessment_id} className="p-3.5 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono font-bold text-[#0F172A]">{a.assessment_number}</span>
                    <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                    <StatusBadge status={a.status} />
                  </div>
                  <div className="text-[#0F172A] font-medium mt-1">{a.supplier_name} · Score {a.total_score}/100</div>
                  <div className="text-[#64748B] mt-0.5">{a.notes}</div>
                </div>
                {hasPermission('procurement.write') && (
                  <Button size="sm" variant="secondary" onClick={() => setCarModal(a.assessment_id)}>
                    <Plus className="w-3 h-3" /> Issue Action
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Card>

        <Card title="Corrective Actions">
          <div className="space-y-3">
            {cars.map((c) => (
              <div key={c.action_id} className="p-3.5 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#0F172A]">{c.action_number} · {c.supplier_code}</span>
                  <StatusBadge status={c.status} />
                </div>
                <div className="font-semibold text-[#0F172A]">{c.title}</div>
                {c.supplier_response && (
                  <div className="p-2.5 bg-white border border-[#E2E8F0] rounded-lg text-[#334155]">
                    <strong>Supplier Response:</strong> {c.supplier_response} ({c.evidence_reference})
                  </div>
                )}
                {hasPermission('procurement.approve') && c.status === 'SUBMITTED' && (
                  <div className="flex items-center gap-2 pt-1">
                    <Button size="sm" variant="primary" onClick={() => handleVerifyCar(c.action_id, 'CLOSED')}>
                      <Check className="w-3 h-3" /> Verify & Close
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => handleVerifyCar(c.action_id, 'REJECTED')}>Reject</Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Modal open={Boolean(carModal)} title="Issue Corrective Action Request" onClose={() => setCarModal(null)}>
        <form onSubmit={handleCreateCar} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Action Title</label>
            <input type="text" required value={carForm.title} onChange={(e) => setCarForm({ ...carForm, title: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Description</label>
            <textarea required value={carForm.description} onChange={(e) => setCarForm({ ...carForm, description: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" rows={3} />
          </div>
          <div>
            <label className="block font-semibold mb-1">Due Date</label>
            <input type="date" required value={carForm.dueDate} onChange={(e) => setCarForm({ ...carForm, dueDate: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
          </div>
          <Button type="submit" variant="primary" className="w-full">Assign Action to Supplier</Button>
        </form>
      </Modal>
    </div>
  );
}

export function ProcurementOrdersPage() {
  const { hasPermission } = useAuth();
  const [prs, setPrs] = useState<any[]>([]);
  const [pos, setPos] = useState<any[]>([]);
  const [master, setMaster] = useState<any>(null);
  const [prModal, setPrModal] = useState(false);
  const [poModal, setPoModal] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [prForm, setPrForm] = useState({ partId: 'PRT-002', warehouseId: 'WH-001', quantity: 50, needByDate: '2026-11-05', notes: '' });
  const [poForm, setPoForm] = useState({ prId: '', supplierId: 'SUP-002', warehouseId: 'WH-001', expectedDeliveryDate: '2026-11-12', partId: 'PRT-002', orderedQty: 50 });

  const load = () => {
    apiFetch<any[]>('/procurement/purchase-requests').then(setPrs).catch(() => {});
    apiFetch<any[]>('/procurement/purchase-orders').then(setPos).catch(() => {});
    apiFetch('/master-data').then(setMaster).catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const createPr = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/procurement/purchase-requests', {
        method: 'POST',
        body: {
          sourceType: 'MANUAL',
          notes: prForm.notes,
          submitImmediately: true,
          lines: [{ partId: prForm.partId, warehouseId: prForm.warehouseId, quantity: Number(prForm.quantity), needByDate: prForm.needByDate }],
        },
      });
      setPrModal(false);
      setMsg({ tone: 'success', text: 'Purchase request created and submitted for approval.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Purchase request creation failed.' });
    }
  };

  const createPo = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/procurement/purchase-orders', {
        method: 'POST',
        body: {
          prId: poForm.prId || null,
          supplierId: poForm.supplierId,
          warehouseId: poForm.warehouseId,
          expectedDeliveryDate: poForm.expectedDeliveryDate,
          lines: [{ partId: poForm.partId, orderedQty: Number(poForm.orderedQty) }],
        },
      });
      setPoModal(false);
      setMsg({ tone: 'success', text: 'Purchase order created in draft.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Purchase order creation failed.' });
    }
  };

  const transitionPo = async (poId: string, action: string) => {
    try {
      await apiFetch(`/procurement/purchase-orders/${poId}/transition`, { method: 'POST', body: { action } });
      setMsg({ tone: 'success', text: `Purchase order updated (${formatDomainToken(action)}).` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Order transition failed.' });
    }
  };

  const transitionPr = async (prId: string, status: string) => {
    try {
      await apiFetch(`/procurement/purchase-requests/${prId}/transition`, { method: 'POST', body: { status } });
      setMsg({ tone: 'success', text: `Purchase request updated (${formatStatusLabel(status)}).` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Request transition failed.' });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchase Requests & Orders"
        subtitle="Supplier confirmations update expected arrival schedules only; physical stock increases after warehouse inspection."
        actions={
          hasPermission('procurement.write') && (
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => setPrModal(true)}><Plus className="w-4 h-4" /> New Purchase Request</Button>
              <Button variant="primary" onClick={() => setPoModal(true)}><Plus className="w-4 h-4" /> New Purchase Order</Button>
            </div>
          )
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <Card title="Purchase Orders & Receipt Progress">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">PO Number</th>
                <th className="py-2.5 px-3 font-semibold">Supplier & Destination</th>
                <th className="py-2.5 px-3 font-semibold">Lines (Ordered / Confirmed / Received)</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {pos.map((po) => (
                <tr key={po.po_id} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">{po.po_number}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-[#0F172A]">{po.supplier_name}</div>
                    <div className="text-[11px] text-[#64748B] font-mono">{po.warehouse_code} · ETA {po.expected_delivery_date}</div>
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">
                    {(po.lines || []).map((l: any) => `${l.part_code}: ${l.ordered_qty} / ${l.confirmed_qty} / ${l.received_qty}`).join('; ')}
                    {(po.goodsReceipts || []).length > 0 && (
                      <div className="text-[11px] text-[#15803D] mt-0.5">
                        Receipts: {po.goodsReceipts.map((g: any) => g.grn_number).join(', ')}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3"><StatusBadge status={po.status} /></td>
                  <td className="py-2.5 px-3 text-right space-x-2">
                    {hasPermission('procurement.write') && po.status === 'DRAFT' && (
                      <Button size="sm" variant="secondary" onClick={() => transitionPo(po.po_id, 'SUBMIT')}>Submit</Button>
                    )}
                    {hasPermission('procurement.approve') && po.status === 'PENDING_APPROVAL' && (
                      <Button size="sm" variant="primary" onClick={() => transitionPo(po.po_id, 'APPROVE')}>Approve</Button>
                    )}
                    {hasPermission('procurement.write') && po.status === 'APPROVED' && (
                      <Button size="sm" variant="amber" onClick={() => transitionPo(po.po_id, 'SEND')}>
                        <Send className="w-3 h-3" /> Send to Supplier
                      </Button>
                    )}
                    <Link to="/app/inventory/goods-receipts" className="text-[#3979C9] hover:underline font-medium">Receipts →</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Purchase Requests">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Request Number</th>
                <th className="py-2.5 px-3 font-semibold">Origin</th>
                <th className="py-2.5 px-3 font-semibold">Lines</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {prs.map((pr) => (
                <tr key={pr.pr_id} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">{pr.pr_number}</td>
                  <td className="py-2.5 px-3 text-[#475569]">{formatDomainToken(pr.source_type)}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">{(pr.lines || []).map((l: any) => `${l.part_code} (${l.quantity})`).join(', ')}</td>
                  <td className="py-2.5 px-3"><StatusBadge status={pr.status} /></td>
                  <td className="py-2.5 px-3 text-right space-x-2">
                    {hasPermission('procurement.approve') && pr.status === 'SUBMITTED' && (
                      <Button size="sm" variant="primary" onClick={() => transitionPr(pr.pr_id, 'APPROVED')}>Approve</Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={prModal} title="Create Purchase Request" onClose={() => setPrModal(false)}>
        <form onSubmit={createPr} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Part</label>
            <select value={prForm.partId} onChange={(e) => setPrForm({ ...prForm, partId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
              {(master?.parts || []).map((p: any) => <option key={p.part_id} value={p.part_id}>{p.part_code} — {p.part_name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Quantity</label>
              <input type="number" min={1} required value={prForm.quantity} onChange={(e) => setPrForm({ ...prForm, quantity: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Need By Date</label>
              <input type="date" required value={prForm.needByDate} onChange={(e) => setPrForm({ ...prForm, needByDate: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
          </div>
          <Button type="submit" variant="primary" className="w-full">Submit Purchase Request</Button>
        </form>
      </Modal>

      <Modal open={poModal} title="Create Purchase Order" onClose={() => setPoModal(false)}>
        <form onSubmit={createPo} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Approved Request (Optional)</label>
            <select value={poForm.prId} onChange={(e) => setPoForm({ ...poForm, prId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
              <option value="">Direct Manual Purchase Order</option>
              {prs.filter((p) => p.status === 'APPROVED').map((p) => <option key={p.pr_id} value={p.pr_id}>{p.pr_number}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Supplier</label>
              <select value={poForm.supplierId} onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master?.suppliers || []).map((s: any) => <option key={s.supplier_id} value={s.supplier_id}>{s.supplier_code} — {s.supplier_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Receiving Warehouse</label>
              <select value={poForm.warehouseId} onChange={(e) => setPoForm({ ...poForm, warehouseId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master?.warehouses || []).filter((w: any) => w.warehouse_type === 'RAW_MATERIAL').map((w: any) => <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_code}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Part</label>
              <select value={poForm.partId} onChange={(e) => setPoForm({ ...poForm, partId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master?.parts || []).map((p: any) => <option key={p.part_id} value={p.part_id}>{p.part_code}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Qty</label>
              <input type="number" min={1} required value={poForm.orderedQty} onChange={(e) => setPoForm({ ...poForm, orderedQty: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Expected Delivery</label>
              <input type="date" required value={poForm.expectedDeliveryDate} onChange={(e) => setPoForm({ ...poForm, expectedDeliveryDate: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
          </div>
          <Button type="submit" variant="primary" className="w-full">Create Draft Order</Button>
        </form>
      </Modal>
    </div>
  );
}
