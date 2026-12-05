import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Factory, Play, Plus, ShoppingCart } from 'lucide-react';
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

export function ProductionPlansAndMrpPage({ detailMrpId }: { detailMrpId?: string }) {
  const { hasPermission } = useAuth();
  const [ws, setWs] = useState<any>(null);
  const [demandPlans, setDemandPlans] = useState<any[]>([]);
  const [master, setMaster] = useState<any>(null);
  const [mrpDetail, setMrpDetail] = useState<any>(null);
  const [planModal, setPlanModal] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [planForm, setPlanForm] = useState({
    demandPlanId: 'DP-001',
    factoryId: 'FAC-001',
    capacityScenarioId: 'CAP-001',
    periodCode: '2026-10',
    modelId: 'MOD-001',
    plannedQty: 40,
  });

  const load = () => {
    apiFetch('/production/workspace').then(setWs).catch(() => {});
    apiFetch<any[]>('/demand/plans').then(setDemandPlans).catch(() => {});
    apiFetch('/master-data').then(setMaster).catch(() => {});
    if (detailMrpId) {
      apiFetch(`/production/mrp-runs/${detailMrpId}`).then(setMrpDetail).catch(() => {});
    }
  };

  useEffect(() => {
    load();
  }, [detailMrpId]);

  useEffect(() => {
    if (!detailMrpId && ws?.mrpRuns?.length > 0 && !mrpDetail) {
      apiFetch(`/production/mrp-runs/${ws.mrpRuns[0].mrp_run_id}`).then(setMrpDetail).catch(() => {});
    }
  }, [ws, detailMrpId, mrpDetail]);

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/production/plans', {
        method: 'POST',
        body: {
          demandPlanId: planForm.demandPlanId,
          factoryId: planForm.factoryId,
          capacityScenarioId: planForm.capacityScenarioId,
          periodCode: planForm.periodCode,
          lines: [{ modelId: planForm.modelId, monthCode: planForm.periodCode, plannedQty: Number(planForm.plannedQty) }],
        },
      });
      setPlanModal(false);
      setMsg({ tone: 'success', text: 'Production plan created from released demand plan.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to create production plan.' });
    }
  };

  const handleRunMrp = async (productionPlanId: string) => {
    setMsg(null);
    try {
      const res = await apiFetch<any>('/production/mrp-runs', {
        method: 'POST',
        body: { productionPlanId, warehouseId: 'WH-001' },
      });
      setMrpDetail(res.result);
      setMsg({ tone: 'success', text: `Material run ${res.result.run_number} completed.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Material planning failed.' });
    }
  };

  const handleCreateShortagePr = async (reqRow: any) => {
    setMsg(null);
    try {
      await apiFetch('/procurement/purchase-requests', {
        method: 'POST',
        body: {
          sourceType: 'MRP_SHORTAGE',
          sourceMrpRunId: mrpDetail.mrp_run_id,
          submitImmediately: true,
          notes: `Material shortage coverage for ${reqRow.part_code}`,
          lines: [
            {
              partId: reqRow.part_id,
              warehouseId: 'WH-001',
              materialRequirementId: reqRow.requirement_id,
              quantity: Math.ceil(reqRow.net_requirement),
              needByDate: reqRow.need_by_date,
            },
          ],
        },
      });
      setMsg({ tone: 'success', text: `Shortage purchase request submitted for ${reqRow.part_code}.` });
      apiFetch(`/production/mrp-runs/${mrpDetail.mrp_run_id}`).then(setMrpDetail);
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to create purchase request.' });
    }
  };

  if (!ws) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Production Planning & Material Requirements"
        subtitle="Only released demand plans schedule factory lines. Material planning nets warehouse stock and confirmed deliveries."
        actions={
          hasPermission('production.write') && (
            <Button variant="primary" onClick={() => setPlanModal(true)}>
              <Plus className="w-4 h-4" /> New Production Plan
            </Button>
          )
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <Card title="Production Plans">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Plan Number</th>
                <th className="py-2.5 px-3 font-semibold">Demand Plan</th>
                <th className="py-2.5 px-3 font-semibold">Factory & Capacity</th>
                <th className="py-2.5 px-3 font-semibold">Lines</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {ws.plans.map((p: any) => (
                <tr key={p.production_plan_id} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">{p.plan_number}</td>
                  <td className="py-2.5 px-3 font-mono">{p.demand_plan_number}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-[#0F172A]">{p.factory_name}</div>
                    <div className="text-[11px] text-[#64748B] font-mono tabular-nums">{p.scenario_code} (Cap: {p.capacity_units})</div>
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">{(p.lines || []).map((l: any) => `${l.model_code}: ${l.planned_qty}`).join(', ')}</td>
                  <td className="py-2.5 px-3"><StatusBadge status={p.status} /></td>
                  <td className="py-2.5 px-3 text-right space-x-2">
                    {hasPermission('production.write') && (
                      <Button size="sm" variant="primary" onClick={() => handleRunMrp(p.production_plan_id)}>
                        <Play className="w-3 h-3" /> Run Material Plan
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {mrpDetail && (
        <Card
          title={`Material Netting Results · ${mrpDetail.run_number}`}
          subtitle={`Production Plan ${mrpDetail.production_plan_number} · Run at ${mrpDetail.run_at?.slice(0, 16)}`}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Part</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Gross Need</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Available</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Inbound</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Safety Stock</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Net Shortage</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Procurement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {(mrpDetail.requirements || []).map((r: any) => (
                  <tr key={r.requirement_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 px-3">
                      <div className="font-mono font-bold text-[#0F172A]">{r.part_code}</div>
                      <div className="text-[11px] text-[#64748B]">{r.part_name}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{r.gross_requirement}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{r.available_stock}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{r.confirmed_inbound}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{r.safety_stock}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">{r.net_requirement}</td>
                    <td className="py-2.5 px-3"><StatusBadge status={r.status} /></td>
                    <td className="py-2.5 px-3 text-right">
                      {r.linked_pr_number ? (
                        <span className="font-mono text-[#15803D] font-semibold">{r.linked_pr_number}</span>
                      ) : r.status === 'SHORTAGE' && hasPermission('procurement.write', 'production.write') ? (
                        <Button size="sm" variant="amber" onClick={() => handleCreateShortagePr(r)}>
                          <ShoppingCart className="w-3 h-3" /> Create Request
                        </Button>
                      ) : (
                        <span className="text-[#64748B]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card title="Active Bills of Material">
          <div className="space-y-3">
            {ws.boms.map((b: any) => (
              <div key={b.bom_id} className="p-3.5 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-[#0F172A]">{b.model_code} · {b.revision}</span>
                  <StatusBadge status={b.status} />
                </div>
                <div className="text-[#475569] mt-1 font-mono">
                  {(b.items || []).map((i: any) => `${i.part_code}×${i.qty_per_unit}`).join(' + ')}
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Factory Capacity Scenarios">
          <div className="space-y-2.5 text-xs">
            {ws.capacityScenarios.map((c: any) => (
              <div key={c.scenario_id} className="p-3.5 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] flex items-center justify-between">
                <div>
                  <div className="font-mono font-bold text-[#0F172A]">{c.scenario_code}</div>
                  <div className="text-[#64748B] mt-0.5">{c.factory_name} · {c.model_code} ({c.period_code})</div>
                </div>
                <div className="font-mono font-bold text-[#1E4D8C] tabular-nums">{c.capacity_units} units/mo</div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Modal open={planModal} title="Create Production Plan" onClose={() => setPlanModal(false)}>
        <form onSubmit={handleCreatePlan} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Source Demand Plan (Released Plans Only)</label>
            <select value={planForm.demandPlanId} onChange={(e) => setPlanForm({ ...planForm, demandPlanId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
              {demandPlans.map((d) => (
                <option key={d.demand_plan_id} value={d.demand_plan_id}>
                  {d.plan_number} — {d.plan_name} ({formatStatusLabel(d.status)})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Factory</label>
              <select value={planForm.factoryId} onChange={(e) => setPlanForm({ ...planForm, factoryId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {ws.factories.map((f: any) => <option key={f.factory_id} value={f.factory_id}>{f.factory_code}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Capacity Scenario</label>
              <select value={planForm.capacityScenarioId} onChange={(e) => setPlanForm({ ...planForm, capacityScenarioId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {ws.capacityScenarios.map((c: any) => <option key={c.scenario_id} value={c.scenario_id}>{c.scenario_code} ({c.capacity_units})</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Model</label>
              <select value={planForm.modelId} onChange={(e) => setPlanForm({ ...planForm, modelId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master?.models || []).map((m: any) => <option key={m.model_id} value={m.model_id}>{m.model_code}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Period</label>
              <input type="text" required value={planForm.periodCode} onChange={(e) => setPlanForm({ ...planForm, periodCode: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Qty</label>
              <input type="number" min={1} required value={planForm.plannedQty} onChange={(e) => setPlanForm({ ...planForm, plannedQty: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
          </div>
          <Button type="submit" variant="primary" className="w-full">Create Production Plan</Button>
        </form>
      </Modal>
    </div>
  );
}

export function ProductionOrdersPage() {
  const { hasPermission } = useAuth();
  const [ws, setWs] = useState<any>(null);
  const [master, setMaster] = useState<any>(null);
  const [orderModal, setOrderModal] = useState(false);
  const [overrideModal, setOverrideModal] = useState<string | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [newOrder, setNewOrder] = useState({ productionPlanId: 'PP-001', modelId: 'MOD-001', mrpRunId: 'MRP-001', plannedQty: 15 });

  const load = () => {
    apiFetch('/production/workspace').then(setWs).catch(() => {});
    apiFetch('/master-data').then(setMaster).catch(() => {});
  };
  useEffect(() => {
    load();
  }, []);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/production/orders', { method: 'POST', body: newOrder });
      setOrderModal(false);
      setMsg({ tone: 'success', text: 'Build order created.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to create order.' });
    }
  };

  const runAction = async (orderId: string, action: string, extra?: Record<string, unknown>) => {
    setMsg(null);
    try {
      await apiFetch(`/production/orders/${orderId}/action`, { method: 'POST', body: { action, ...extra } });
      setMsg({ tone: 'success', text: `Build order updated (${formatDomainToken(action)}).` });
      setOverrideModal(null);
      setOverrideReason('');
      load();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'MRP_SHORTAGE_OVERRIDE_REQUIRED') {
        setOverrideModal(orderId);
      } else {
        setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Order action failed.' });
      }
    }
  };

  if (!ws) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Build Orders & Vehicle Staging"
        subtitle="Completed builds stage finished vehicles for warehouse inspection before entering sellable stock."
        actions={
          hasPermission('production.write') && (
            <Button variant="primary" onClick={() => setOrderModal(true)}>
              <Plus className="w-4 h-4" /> New Build Order
            </Button>
          )
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <Card title="Manufacturing Build Orders">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Order Number</th>
                <th className="py-2.5 px-3 font-semibold">Model & Factory</th>
                <th className="py-2.5 px-3 font-semibold text-right">Completed / Planned</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold text-right">Shopfloor Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {ws.orders.map((o: any) => (
                <tr key={o.production_order_id} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">{o.order_number}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-[#0F172A]">{o.model_code} — {o.model_name}</div>
                    <div className="text-[11px] text-[#64748B]">{o.factory_name}</div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{o.completed_qty} / {o.planned_qty}</td>
                  <td className="py-2.5 px-3"><StatusBadge status={o.status} /></td>
                  <td className="py-2.5 px-3 text-right space-x-2">
                    {hasPermission('production.write') && o.status === 'PLANNED' && (
                      <Button size="sm" variant="secondary" onClick={() => runAction(o.production_order_id, 'RELEASE')}>
                        <Factory className="w-3 h-3" /> Release
                      </Button>
                    )}
                    {hasPermission('production.write') && o.status === 'RELEASED' && (
                      <Button size="sm" variant="primary" onClick={() => runAction(o.production_order_id, 'ISSUE_MATERIALS', { warehouseId: 'WH-001' })}>
                        Issue Parts
                      </Button>
                    )}
                    {hasPermission('production.write') && ['RELEASED', 'IN_PROGRESS'].includes(o.status) && (
                      <Button size="sm" variant="amber" onClick={() => runAction(o.production_order_id, 'COMPLETE', { targetFgWarehouseId: 'WH-002' })}>
                        <CheckCircle2 className="w-3 h-3" /> Complete Build
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Finished Vehicles Awaiting Yard Check-In" subtitle="Handoff queue from assembly completion to warehouse check-in">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Reference</th>
                <th className="py-2.5 px-3 font-semibold">Build Order</th>
                <th className="py-2.5 px-3 font-semibold">Model & Yard</th>
                <th className="py-2.5 px-3 font-semibold text-right">Checked In / Built</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold text-right">Warehouse</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {ws.fgReceiptReferences.map((fg: any) => (
                <tr key={fg.fg_receipt_ref_id} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">{fg.reference_number}</td>
                  <td className="py-2.5 px-3 font-mono">{fg.production_order_number}</td>
                  <td className="py-2.5 px-3">{fg.model_code} → {fg.warehouse_code}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{fg.received_qty} / {fg.completed_qty}</td>
                  <td className="py-2.5 px-3"><StatusBadge status={fg.status} /></td>
                  <td className="py-2.5 px-3 text-right">
                    <Link to="/app/inventory/goods-receipts" className="text-[#3979C9] font-semibold hover:underline">Receive in Warehouse →</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={orderModal} title="Create Build Order" onClose={() => setOrderModal(false)}>
        <form onSubmit={handleCreateOrder} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Production Plan</label>
            <select value={newOrder.productionPlanId} onChange={(e) => setNewOrder({ ...newOrder, productionPlanId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
              {ws.plans.map((p: any) => <option key={p.production_plan_id} value={p.production_plan_id}>{p.plan_number}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Material Run</label>
            <select value={newOrder.mrpRunId} onChange={(e) => setNewOrder({ ...newOrder, mrpRunId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
              {ws.mrpRuns.map((m: any) => <option key={m.mrp_run_id} value={m.mrp_run_id}>{m.run_number}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Vehicle Model</label>
              <select value={newOrder.modelId} onChange={(e) => setNewOrder({ ...newOrder, modelId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master?.models || []).map((m: any) => <option key={m.model_id} value={m.model_id}>{m.model_code}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Planned Qty</label>
              <input type="number" min={1} required value={newOrder.plannedQty} onChange={(e) => setNewOrder({ ...newOrder, plannedQty: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
          </div>
          <Button type="submit" variant="primary" className="w-full">Create Build Order</Button>
        </form>
      </Modal>

      <Modal open={Boolean(overrideModal)} title="Material Shortage Override Required" onClose={() => setOverrideModal(null)}>
        <div className="space-y-3 text-xs">
          <div className="p-3 bg-[#FFFBEB] border border-[#FDE68A] rounded-lg text-[#92400E] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>The linked material plan has unresolved part shortages. Provide a documented justification to release this build order.</span>
          </div>
          <textarea
            rows={3}
            required
            placeholder="Override justification (e.g., Expedited delivery arriving prior to assembly)"
            value={overrideReason}
            onChange={(e) => setOverrideReason(e.target.value)}
            className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
          />
          <Button
            variant="amber"
            className="w-full"
            disabled={!overrideReason.trim()}
            onClick={() => overrideModal && runAction(overrideModal, 'RELEASE', { overrideReason })}
          >
            Authorize Override & Release
          </Button>
        </div>
      </Modal>
    </div>
  );
}
