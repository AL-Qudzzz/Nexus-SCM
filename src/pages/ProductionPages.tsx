import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Factory,
  GitBranch,
  Lock,
  PauseCircle,
  Play,
  Plus,
  ShoppingCart,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api.ts';
import { useAuth } from '../lib/authContext.tsx';
import { formatDomainToken, formatStatusLabel } from '../lib/format.ts';
import { Link } from '../lib/router.tsx';
import {
  AlertBanner,
  Button,
  Card,
  KpiCard,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/ui/Primitives.tsx';
import { ConfirmModal, TraceabilityModal } from '../components/ui/EntityExtensions.tsx';

export function ProductionPlansAndMrpPage({
  detailPlanId,
  detailMrpId,
  initialSection = 'overview',
}: {
  detailPlanId?: string;
  detailMrpId?: string;
  initialSection?: 'overview' | 'factories' | 'capacity' | 'plans' | 'bom' | 'mrp' | 'shortages';
}) {
  const { hasPermission } = useAuth();
  const [section, setSection] = useState<'overview' | 'factories' | 'capacity' | 'plans' | 'bom' | 'mrp' | 'shortages'>(
    detailPlanId ? 'plans' : detailMrpId ? 'mrp' : initialSection
  );
  const [ws, setWs] = useState<any>(null);
  const [attainment, setAttainment] = useState<any>(null);
  const [demandPlans, setDemandPlans] = useState<any[]>([]);
  const [master, setMaster] = useState<any>(null);
  const [planDetail, setPlanDetail] = useState<any>(null);
  const [mrpDetail, setMrpDetail] = useState<any>(null);
  const [planModal, setPlanModal] = useState(false);
  const [editPlan, setEditPlan] = useState<any>(null);
  const [factoryModal, setFactoryModal] = useState(false);
  const [editFactory, setEditFactory] = useState<any>(null);
  const [capModal, setCapModal] = useState(false);
  const [editCap, setEditCap] = useState<any>(null);
  const [bomModal, setBomModal] = useState(false);
  const [editBom, setEditBom] = useState<any>(null);
  const [traceTarget, setTraceTarget] = useState<{ entityType: string; entityId: string; label?: string } | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [planForm, setPlanForm] = useState({
    demandPlanId: 'DP-001',
    factoryId: 'FAC-001',
    capacityScenarioId: 'CAP-001',
    periodCode: '2026-10',
    lines: [{ modelId: 'MOD-001', monthCode: '2026-10', plannedQty: 40 }],
  });
  const [factoryForm, setFactoryForm] = useState({
    factoryCode: '',
    factoryName: '',
    regionId: 'REG_JP',
    locationLabel: '',
    processScope: 'Final Assembly & Hybrid Line',
  });
  const [capForm, setCapForm] = useState({
    scenarioCode: '',
    factoryId: 'FAC-001',
    modelId: 'MOD-001',
    periodCode: '2026-11',
    capacityUnits: 600,
    shiftsPerDay: 2,
  });
  const [bomForm, setBomForm] = useState({
    modelId: 'MOD-001',
    revision: 'REV-B',
    effectiveFrom: '2026-11-01',
    activateImmediately: true,
    items: [{ partId: 'PRT-001', qtyPerUnit: 2 }],
  });

  useEffect(() => {
    if (detailPlanId) setSection('plans');
    else if (detailMrpId) setSection('mrp');
    else setSection(initialSection);
  }, [detailPlanId, detailMrpId, initialSection]);

  const load = () => {
    apiFetch('/production/workspace').then(setWs).catch(() => {});
    apiFetch('/production/attainment').then(setAttainment).catch(() => {});
    apiFetch<any[]>('/demand/plans').then(setDemandPlans).catch(() => {});
    apiFetch('/master-data').then(setMaster).catch(() => {});
    if (detailPlanId) {
      apiFetch(`/production/plans/${detailPlanId}`).then(setPlanDetail).catch(() => setPlanDetail(null));
    } else {
      setPlanDetail(null);
    }
    if (detailMrpId) {
      apiFetch(`/production/mrp-runs/${detailMrpId}`).then(setMrpDetail).catch(() => {});
    }
  };

  useEffect(() => {
    load();
  }, [detailPlanId, detailMrpId]);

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
          lines: planForm.lines.map((l) => ({ ...l, plannedQty: Number(l.plannedQty) })),
        },
      });
      setPlanModal(false);
      setMsg({ tone: 'success', text: 'Production plan created from released demand plan.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to create production plan.' });
    }
  };

  const handleEditPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPlan) return;
    setMsg(null);
    try {
      await apiFetch(`/production/plans/${editPlan.production_plan_id}`, {
        method: 'PATCH',
        body: {
          periodCode: editPlan.period_code,
          capacityScenarioId: editPlan.capacity_scenario_id,
          unfreezeReason: editPlan.unfreezeReason || undefined,
          lines: editPlan.lines.map((l: any) => ({
            modelId: l.modelId,
            monthCode: l.monthCode || editPlan.period_code,
            plannedQty: Number(l.plannedQty),
          })),
        },
      });
      setEditPlan(null);
      setMsg({ tone: 'success', text: 'Production plan updated.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to update production plan.' });
    }
  };

  const transitionPlan = async (planId: string, action: string) => {
    setMsg(null);
    try {
      await apiFetch(`/production/plans/${planId}/transition`, {
        method: 'POST',
        body: { action },
      });
      setMsg({ tone: 'success', text: `Production plan ${formatDomainToken(action).toLowerCase()}.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Plan transition failed.' });
    }
  };

  const handleCreateFactory = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/production/factories', { method: 'POST', body: factoryForm });
      setFactoryModal(false);
      setFactoryForm({ factoryCode: '', factoryName: '', regionId: 'REG_JP', locationLabel: '', processScope: 'Final Assembly & Hybrid Line' });
      setMsg({ tone: 'success', text: 'Factory added.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to add factory.' });
    }
  };

  const handleSaveFactoryEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editFactory) return;
    setMsg(null);
    try {
      await apiFetch(`/production/factories/${editFactory.factory_id}`, {
        method: 'PATCH',
        body: {
          factoryName: editFactory.factory_name,
          locationLabel: editFactory.location_label,
          processScope: editFactory.process_scope,
          status: editFactory.status,
        },
      });
      setEditFactory(null);
      setMsg({ tone: 'success', text: 'Factory master updated.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to update factory.' });
    }
  };

  const handleCreateCapacity = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/production/capacity-scenarios', { method: 'POST', body: capForm });
      setCapModal(false);
      setCapForm({ ...capForm, scenarioCode: '' });
      setMsg({ tone: 'success', text: 'Capacity scenario added.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to add capacity scenario.' });
    }
  };

  const handleSaveCapEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editCap) return;
    setMsg(null);
    try {
      await apiFetch(`/production/capacity-scenarios/${editCap.scenario_id}`, {
        method: 'PATCH',
        body: {
          capacityUnits: Number(editCap.capacity_units),
          shiftsPerDay: Number(editCap.shifts_per_day),
          isActive: editCap.is_active === 1 || editCap.is_active === true,
        },
      });
      setEditCap(null);
      setMsg({ tone: 'success', text: 'Capacity scenario updated.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to update capacity scenario.' });
    }
  };

  const handleCreateBom = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/production/boms', {
        method: 'POST',
        body: {
          modelId: bomForm.modelId,
          revision: bomForm.revision,
          effectiveFrom: bomForm.effectiveFrom,
          activateImmediately: bomForm.activateImmediately,
          items: bomForm.items.map((i) => ({ partId: i.partId, qtyPerUnit: Number(i.qtyPerUnit) })),
        },
      });
      setBomModal(false);
      setMsg({ tone: 'success', text: 'Bill of material revision recorded.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to create BOM revision.' });
    }
  };

  const handleSaveBomItems = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editBom) return;
    setMsg(null);
    try {
      await apiFetch(`/production/boms/${editBom.bom_id}/items`, {
        method: 'PUT',
        body: { items: editBom.items.map((i: any) => ({ partId: i.partId, qtyPerUnit: Number(i.qtyPerUnit) })) },
      });
      setEditBom(null);
      setMsg({ tone: 'success', text: 'BOM component list updated.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to update BOM components.' });
    }
  };

  const handleActivateBom = async (bomId: string) => {
    setMsg(null);
    try {
      await apiFetch(`/production/boms/${bomId}/activate`, { method: 'POST' });
      setMsg({ tone: 'success', text: 'BOM revision activated.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to activate BOM.' });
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

  const mrpRows = (mrpDetail?.requirements || []).filter((r: any) =>
    section === 'shortages' ? r.status === 'SHORTAGE' || r.status === 'ON_ORDER' : true
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Production Planning & Material Requirements"
        subtitle="Only released demand plans schedule factory lines. Material planning nets warehouse stock and confirmed deliveries."
        actions={
          hasPermission('production.write') && (
            <div className="flex items-center gap-2 flex-wrap">
              <Button variant="secondary" onClick={() => setFactoryModal(true)}><Plus className="w-4 h-4" /> Factory</Button>
              <Button variant="secondary" onClick={() => setCapModal(true)}><Plus className="w-4 h-4" /> Capacity</Button>
              <Button variant="secondary" onClick={() => setBomModal(true)}><Plus className="w-4 h-4" /> BOM Rev</Button>
              <Button variant="primary" onClick={() => setPlanModal(true)}><Plus className="w-4 h-4" /> New Production Plan</Button>
            </div>
          )
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: 'overview', label: 'All Production' },
          { key: 'plans', label: 'Production Plans' },
          { key: 'mrp', label: 'MRP Runs' },
          { key: 'shortages', label: 'Material Shortages' },
          { key: 'bom', label: 'Bills of Material' },
          { key: 'factories', label: 'Factories & Capacity' },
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

      {section === 'overview' && attainment?.syntheticSummary && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-3">
            <KpiCard
              label="Plan Attainment"
              value={`${attainment.syntheticSummary.attainmentPct}%`}
              meta={`${attainment.syntheticSummary.totalCompletedQty} / ${attainment.syntheticSummary.totalPlannedQty} units built`}
              provenance="SYNTHETIC"
              tone="blue"
            />
          </div>
          <Card
            title="Model Attainment Breakdown"
            subtitle="Planned vs completed build quantities across operational plants"
            provenance="SYNTHETIC"
            className="lg:col-span-5"
          >
            <div className="space-y-2 text-xs">
              {(attainment.syntheticSummary.breakdown || []).map((b: any) => (
                <div key={b.model_code} className="flex items-center justify-between p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                  <span className="font-mono font-bold text-[#0F172A]">{b.model_code}</span>
                  <span className="font-mono tabular-nums text-[#475569]">
                    {b.completed_qty} / {b.planned_qty} ({b.attainment_pct}%)
                  </span>
                </div>
              ))}
            </div>
          </Card>
          <Card
            title="Public Toyota Global Production"
            subtitle={attainment.publicReferenceContext?.note}
            provenance="REAL_PUBLIC"
            className="lg:col-span-3"
          >
            <div className="space-y-2 text-xs">
              {(attainment.publicReferenceContext?.series || []).slice(-4).map((s: any) => (
                <div key={s.period_code} className="flex items-center justify-between py-1 border-b border-[#EEF2F6] last:border-0">
                  <span className="font-mono text-[#64748B]">{s.period_code}</span>
                  <span className="font-mono font-semibold tabular-nums text-[#0F172A]">{Number(s.value).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {planDetail && (
        <Card
          title={`Production Plan Detail · ${planDetail.plan_number}`}
          subtitle={`${planDetail.factory_name} · Source Demand Plan ${planDetail.demand_plan_number} · Period ${planDetail.period_code}`}
          provenance="SYNTHETIC"
          action={<StatusBadge status={planDetail.status} />}
        >
          <div className="space-y-2 text-xs">
            {(planDetail.lines || []).map((l: any, idx: number) => (
              <div key={l.plan_line_id || idx} className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center justify-between">
                <span className="font-mono font-bold text-[#0F172A]">{l.model_code} — {l.model_name} ({l.month_code})</span>
                <span className="font-mono tabular-nums font-semibold text-[#1E4D8C]">{l.planned_qty} units</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {(section === 'overview' || section === 'plans') && (
        <Card title="Production Plans" provenance="SYNTHETIC">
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
                    <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">
                      <Link to={`/app/production/plans/${p.production_plan_id}`} className="text-[#3979C9] hover:underline">
                        {p.plan_number}
                      </Link>
                    </td>
                    <td className="py-2.5 px-3 font-mono">{p.demand_plan_number}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[#0F172A]">{p.factory_name}</div>
                      <div className="text-[11px] text-[#64748B] font-mono tabular-nums">{p.scenario_code} (Cap: {p.capacity_units})</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums">{(p.lines || []).map((l: any) => `${l.model_code}: ${l.planned_qty}`).join(', ')}</td>
                    <td className="py-2.5 px-3"><StatusBadge status={p.status} /></td>
                    <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                      {hasPermission('production.write') && p.status === 'DRAFT' && (
                        <Button size="sm" variant="secondary" onClick={() => transitionPlan(p.production_plan_id, 'SUBMIT')}>Submit</Button>
                      )}
                      {hasPermission('production.approve') && p.status === 'UNDER_REVIEW' && (
                        <Button size="sm" variant="primary" onClick={() => transitionPlan(p.production_plan_id, 'APPROVE')}>Approve</Button>
                      )}
                      {hasPermission('production.write') && ['APPROVED', 'DRAFT'].includes(p.status) && (
                        <Button size="sm" variant="secondary" onClick={() => transitionPlan(p.production_plan_id, 'RELEASE')}>Release</Button>
                      )}
                      {hasPermission('production.approve') && !['FROZEN', 'CANCELLED', 'COMPLETED'].includes(p.status) && (
                        <Button size="sm" variant="ghost" onClick={() => transitionPlan(p.production_plan_id, 'FREEZE')}>
                          <Lock className="w-3 h-3" /> Freeze
                        </Button>
                      )}
                      {hasPermission('production.write') && !['CANCELLED', 'COMPLETED'].includes(p.status) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setEditPlan({
                              production_plan_id: p.production_plan_id,
                              plan_number: p.plan_number,
                              status: p.status,
                              is_frozen: p.is_frozen,
                              period_code: p.period_code,
                              capacity_scenario_id: p.capacity_scenario_id,
                              lines: (p.lines || []).map((l: any) => ({
                                modelId: l.model_id,
                                monthCode: l.month_code || p.period_code,
                                plannedQty: l.planned_qty,
                              })),
                              unfreezeReason: '',
                            })
                          }
                        >
                          <Edit3 className="w-3 h-3" />
                        </Button>
                      )}
                      {hasPermission('production.write') && (
                        <Button size="sm" variant="primary" onClick={() => handleRunMrp(p.production_plan_id)}>
                          <Play className="w-3 h-3" /> Run MRP
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => setTraceTarget({ entityType: 'PRODUCTION_PLAN', entityId: p.production_plan_id, label: p.plan_number })}>
                        <GitBranch className="w-3 h-3" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {(section === 'overview' || section === 'mrp' || section === 'shortages') && mrpDetail && (
        <Card
          title={`Material Netting Results · ${mrpDetail.run_number}`}
          subtitle={`Production Plan ${mrpDetail.production_plan_number} · Run at ${mrpDetail.run_at?.slice(0, 16)}`}
          provenance="SYNTHETIC"
          action={
            <div className="flex flex-wrap items-center gap-1.5">
              {(ws.mrpRuns || []).slice(0, 4).map((m: any) => (
                <Link
                  key={m.mrp_run_id}
                  to={`/app/production/mrp-runs/${m.mrp_run_id}`}
                  className={`px-2 py-1 rounded text-[11px] font-mono ${
                    m.mrp_run_id === mrpDetail.mrp_run_id
                      ? 'bg-[#1E4D8C] text-white'
                      : 'bg-[#F1F5F9] text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {m.run_number}
                </Link>
              ))}
            </div>
          }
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
                {mrpRows.map((r: any) => (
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

      {(section === 'overview' || section === 'bom' || section === 'factories' || section === 'capacity') && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {(section === 'overview' || section === 'bom') && (
            <Card title="Bills of Material" provenance="SYNTHETIC">
              <div className="space-y-3">
                {ws.boms.map((b: any) => (
                  <div key={b.bom_id} className="p-3.5 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#0F172A]">{b.model_code} · {b.revision}</span>
                      <div className="flex items-center gap-2">
                        {hasPermission('production.write') && b.status !== 'RETIRED' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setEditBom({
                                bom_id: b.bom_id,
                                label: `${b.model_code} · ${b.revision}`,
                                items: (b.items || []).map((i: any) => ({ partId: i.part_id, qtyPerUnit: i.qty_per_unit })),
                              })
                            }
                          >
                            <Edit3 className="w-3 h-3" /> Edit Items
                          </Button>
                        )}
                        {hasPermission('production.approve', 'production.write') && b.status !== 'ACTIVE' && (
                          <Button size="sm" variant="secondary" onClick={() => handleActivateBom(b.bom_id)}>Activate</Button>
                        )}
                        <StatusBadge status={b.status} />
                      </div>
                    </div>
                    <div className="text-[#475569] mt-1 font-mono">
                      {(b.items || []).map((i: any) => `${i.part_code}×${i.qty_per_unit}`).join(' + ')}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {(section === 'overview' || section === 'factories' || section === 'capacity') && (
            <Card title="Factories & Capacity Scenarios" provenance="SYNTHETIC">
              <div className="space-y-3 text-xs">
                {(section === 'factories' || section === 'overview') && (
                  <div className="space-y-2">
                    <div className="font-semibold text-[#0F172A]">Manufacturing Plants</div>
                    {ws.factories.map((f: any) => (
                      <div key={f.factory_id} className="p-3 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] flex items-center justify-between gap-2">
                        <div>
                          <div className="font-mono font-bold text-[#0F172A]">{f.factory_code} — {f.factory_name}</div>
                          <div className="text-[#64748B] mt-0.5">{f.location_label} · {f.process_scope}</div>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={f.status} />
                          {hasPermission('production.write') && (
                            <Button size="sm" variant="ghost" onClick={() => setEditFactory({ ...f })}>
                              <Edit3 className="w-3 h-3" />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  <div className="font-semibold text-[#0F172A]">Capacity Scenarios</div>
                  {ws.capacityScenarios.map((c: any) => (
                    <div key={c.scenario_id} className="p-3 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] flex items-center justify-between gap-2">
                      <div>
                        <div className="font-mono font-bold text-[#0F172A]">{c.scenario_code}</div>
                        <div className="text-[#64748B] mt-0.5">{c.factory_name} · {c.model_code} ({c.period_code})</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-[#1E4D8C] tabular-nums">{c.capacity_units} units/mo</span>
                        {hasPermission('production.write') && (
                          <Button size="sm" variant="ghost" onClick={() => setEditCap({ ...c })}>
                            <Edit3 className="w-3 h-3" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          )}
        </div>
      )}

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
          <div className="grid grid-cols-3 gap-3">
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
            <div>
              <label className="block font-semibold mb-1">Period</label>
              <input type="text" required value={planForm.periodCode} onChange={(e) => setPlanForm({ ...planForm, periodCode: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold">Production Schedule Lines</label>
              <Button
                size="sm"
                type="button"
                variant="secondary"
                onClick={() =>
                  setPlanForm({
                    ...planForm,
                    lines: [...planForm.lines, { modelId: master?.models?.[0]?.model_id || 'MOD-001', monthCode: planForm.periodCode, plannedQty: 20 }],
                  })
                }
              >
                <Plus className="w-3 h-3" /> Add Line
              </Button>
            </div>
            {planForm.lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={line.modelId}
                  onChange={(e) => {
                    const next = [...planForm.lines];
                    next[idx] = { ...next[idx], modelId: e.target.value };
                    setPlanForm({ ...planForm, lines: next });
                  }}
                  className="col-span-5 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                >
                  {(master?.models || []).map((m: any) => <option key={m.model_id} value={m.model_id}>{m.model_code} — {m.model_name}</option>)}
                </select>
                <input
                  type="text"
                  required
                  value={line.monthCode}
                  onChange={(e) => {
                    const next = [...planForm.lines];
                    next[idx] = { ...next[idx], monthCode: e.target.value };
                    setPlanForm({ ...planForm, lines: next });
                  }}
                  placeholder="YYYY-MM"
                  className="col-span-3 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg font-mono"
                />
                <input
                  type="number"
                  min={1}
                  required
                  value={line.plannedQty}
                  onChange={(e) => {
                    const next = [...planForm.lines];
                    next[idx] = { ...next[idx], plannedQty: Number(e.target.value) };
                    setPlanForm({ ...planForm, lines: next });
                  }}
                  className="col-span-3 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg font-mono"
                />
                {planForm.lines.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setPlanForm({ ...planForm, lines: planForm.lines.filter((_, i) => i !== idx) })}
                    className="col-span-1 text-[#B91C1C] flex justify-center cursor-pointer"
                    aria-label="Remove line"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
          <Button type="submit" variant="primary" className="w-full">Create Production Plan</Button>
        </form>
      </Modal>

      <Modal open={Boolean(editPlan)} title={`Edit Production Plan · ${editPlan?.plan_number || ''}`} onClose={() => setEditPlan(null)}>
        {editPlan && (
          <form onSubmit={handleEditPlan} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Period Code</label>
                <input type="text" required value={editPlan.period_code} onChange={(e) => setEditPlan({ ...editPlan, period_code: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Capacity Scenario</label>
                <select value={editPlan.capacity_scenario_id} onChange={(e) => setEditPlan({ ...editPlan, capacity_scenario_id: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                  {ws.capacityScenarios.map((c: any) => <option key={c.scenario_id} value={c.scenario_id}>{c.scenario_code} ({c.capacity_units})</option>)}
                </select>
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold">Schedule Lines</label>
                <Button
                  size="sm"
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    setEditPlan({
                      ...editPlan,
                      lines: [...editPlan.lines, { modelId: master?.models?.[0]?.model_id || 'MOD-001', monthCode: editPlan.period_code, plannedQty: 15 }],
                    })
                  }
                >
                  <Plus className="w-3 h-3" /> Add Line
                </Button>
              </div>
              {editPlan.lines.map((line: any, idx: number) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <select
                    value={line.modelId}
                    onChange={(e) => {
                      const next = [...editPlan.lines];
                      next[idx] = { ...next[idx], modelId: e.target.value };
                      setEditPlan({ ...editPlan, lines: next });
                    }}
                    className="col-span-5 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {(master?.models || []).map((m: any) => <option key={m.model_id} value={m.model_id}>{m.model_code}</option>)}
                  </select>
                  <input
                    type="text"
                    required
                    value={line.monthCode}
                    onChange={(e) => {
                      const next = [...editPlan.lines];
                      next[idx] = { ...next[idx], monthCode: e.target.value };
                      setEditPlan({ ...editPlan, lines: next });
                    }}
                    className="col-span-3 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg font-mono"
                  />
                  <input
                    type="number"
                    min={1}
                    required
                    value={line.plannedQty}
                    onChange={(e) => {
                      const next = [...editPlan.lines];
                      next[idx] = { ...next[idx], plannedQty: Number(e.target.value) };
                      setEditPlan({ ...editPlan, lines: next });
                    }}
                    className="col-span-3 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg font-mono"
                  />
                  {editPlan.lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setEditPlan({ ...editPlan, lines: editPlan.lines.filter((_: any, i: number) => i !== idx) })}
                      className="col-span-1 text-[#B91C1C] flex justify-center cursor-pointer"
                      aria-label="Remove line"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {(editPlan.is_frozen === 1 || editPlan.status === 'FROZEN') && (
              <div>
                <label className="block font-semibold mb-1">Unfreeze Reason (Required for Frozen Plan)</label>
                <input type="text" required value={editPlan.unfreezeReason} onChange={(e) => setEditPlan({ ...editPlan, unfreezeReason: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
              </div>
            )}
            <Button type="submit" variant="primary" className="w-full">Save Production Plan</Button>
          </form>
        )}
      </Modal>

      <Modal open={factoryModal} title="Add Manufacturing Factory" onClose={() => setFactoryModal(false)}>
        <form onSubmit={handleCreateFactory} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Factory Code</label>
              <input type="text" required value={factoryForm.factoryCode} onChange={(e) => setFactoryForm({ ...factoryForm, factoryCode: e.target.value })} placeholder="FAC-JP-02" className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Region</label>
              <select value={factoryForm.regionId} onChange={(e) => setFactoryForm({ ...factoryForm, regionId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master?.regions || []).map((r: any) => <option key={r.region_id} value={r.region_id}>{r.region_name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Factory Name</label>
            <input type="text" required value={factoryForm.factoryName} onChange={(e) => setFactoryForm({ ...factoryForm, factoryName: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Location</label>
            <input type="text" required value={factoryForm.locationLabel} onChange={(e) => setFactoryForm({ ...factoryForm, locationLabel: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
          </div>
          <Button type="submit" variant="primary" className="w-full">Save Factory</Button>
        </form>
      </Modal>

      <Modal open={Boolean(editFactory)} title={`Edit Factory · ${editFactory?.factory_code || ''}`} onClose={() => setEditFactory(null)}>
        {editFactory && (
          <form onSubmit={handleSaveFactoryEdit} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Factory Name</label>
                <input type="text" required value={editFactory.factory_name} onChange={(e) => setEditFactory({ ...editFactory, factory_name: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Status</label>
                <select value={editFactory.status} onChange={(e) => setEditFactory({ ...editFactory, status: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Location</label>
              <input type="text" required value={editFactory.location_label} onChange={(e) => setEditFactory({ ...editFactory, location_label: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Process Scope</label>
              <input type="text" required value={editFactory.process_scope} onChange={(e) => setEditFactory({ ...editFactory, process_scope: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
            </div>
            <Button type="submit" variant="primary" className="w-full">Save Factory</Button>
          </form>
        )}
      </Modal>

      <Modal open={capModal} title="Add Capacity Scenario" onClose={() => setCapModal(false)}>
        <form onSubmit={handleCreateCapacity} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Scenario Code</label>
              <input type="text" required value={capForm.scenarioCode} onChange={(e) => setCapForm({ ...capForm, scenarioCode: e.target.value })} placeholder="CAP-2026-Q4" className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Factory</label>
              <select value={capForm.factoryId} onChange={(e) => setCapForm({ ...capForm, factoryId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {ws.factories.map((f: any) => <option key={f.factory_id} value={f.factory_id}>{f.factory_code}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Model</label>
              <select value={capForm.modelId} onChange={(e) => setCapForm({ ...capForm, modelId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master?.models || []).map((m: any) => <option key={m.model_id} value={m.model_id}>{m.model_code}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Period</label>
              <input type="text" required value={capForm.periodCode} onChange={(e) => setCapForm({ ...capForm, periodCode: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Monthly Units</label>
              <input type="number" min={1} required value={capForm.capacityUnits} onChange={(e) => setCapForm({ ...capForm, capacityUnits: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
          </div>
          <Button type="submit" variant="primary" className="w-full">Save Capacity Scenario</Button>
        </form>
      </Modal>

      <Modal open={Boolean(editCap)} title={`Edit Capacity · ${editCap?.scenario_code || ''}`} onClose={() => setEditCap(null)}>
        {editCap && (
          <form onSubmit={handleSaveCapEdit} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Monthly Capacity (Units)</label>
                <input type="number" min={1} required value={editCap.capacity_units} onChange={(e) => setEditCap({ ...editCap, capacity_units: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Shifts Per Day</label>
                <input type="number" min={1} max={3} required value={editCap.shifts_per_day} onChange={(e) => setEditCap({ ...editCap, shifts_per_day: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
              </div>
            </div>
            <Button type="submit" variant="primary" className="w-full">Save Capacity Scenario</Button>
          </form>
        )}
      </Modal>

      <Modal open={bomModal} title="Create BOM Revision" onClose={() => setBomModal(false)}>
        <form onSubmit={handleCreateBom} className="space-y-3 text-xs">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Model</label>
              <select value={bomForm.modelId} onChange={(e) => setBomForm({ ...bomForm, modelId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master?.models || []).map((m: any) => <option key={m.model_id} value={m.model_id}>{m.model_code}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Revision</label>
              <input type="text" required value={bomForm.revision} onChange={(e) => setBomForm({ ...bomForm, revision: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Effective Date</label>
              <input type="date" required value={bomForm.effectiveFrom} onChange={(e) => setBomForm({ ...bomForm, effectiveFrom: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold">Component Parts</label>
              <Button
                size="sm"
                type="button"
                variant="secondary"
                onClick={() =>
                  setBomForm({
                    ...bomForm,
                    items: [...bomForm.items, { partId: master?.parts?.[0]?.part_id || 'PRT-001', qtyPerUnit: 1 }],
                  })
                }
              >
                <Plus className="w-3 h-3" /> Add Part
              </Button>
            </div>
            {bomForm.items.map((item, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={item.partId}
                  onChange={(e) => {
                    const next = [...bomForm.items];
                    next[idx] = { ...next[idx], partId: e.target.value };
                    setBomForm({ ...bomForm, items: next });
                  }}
                  className="col-span-7 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                >
                  {(master?.parts || []).map((p: any) => <option key={p.part_id} value={p.part_id}>{p.part_code} — {p.part_name}</option>)}
                </select>
                <input
                  type="number"
                  min={1}
                  required
                  value={item.qtyPerUnit}
                  onChange={(e) => {
                    const next = [...bomForm.items];
                    next[idx] = { ...next[idx], qtyPerUnit: Number(e.target.value) };
                    setBomForm({ ...bomForm, items: next });
                  }}
                  className="col-span-4 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg font-mono"
                />
                {bomForm.items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setBomForm({ ...bomForm, items: bomForm.items.filter((_, i) => i !== idx) })}
                    className="col-span-1 text-[#B91C1C] flex justify-center cursor-pointer"
                    aria-label="Remove component"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
          <Button type="submit" variant="primary" className="w-full">Save BOM Revision</Button>
        </form>
      </Modal>

      <Modal open={Boolean(editBom)} title={`Edit BOM Components · ${editBom?.label || ''}`} onClose={() => setEditBom(null)}>
        {editBom && (
          <form onSubmit={handleSaveBomItems} className="space-y-3 text-xs">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold">Component Parts</label>
                <Button
                  size="sm"
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    setEditBom({
                      ...editBom,
                      items: [...editBom.items, { partId: master?.parts?.[0]?.part_id || 'PRT-001', qtyPerUnit: 1 }],
                    })
                  }
                >
                  <Plus className="w-3 h-3" /> Add Part
                </Button>
              </div>
              {editBom.items.map((item: any, idx: number) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <select
                    value={item.partId}
                    onChange={(e) => {
                      const next = [...editBom.items];
                      next[idx] = { ...next[idx], partId: e.target.value };
                      setEditBom({ ...editBom, items: next });
                    }}
                    className="col-span-7 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {(master?.parts || []).map((p: any) => <option key={p.part_id} value={p.part_id}>{p.part_code} — {p.part_name}</option>)}
                  </select>
                  <input
                    type="number"
                    min={1}
                    required
                    value={item.qtyPerUnit}
                    onChange={(e) => {
                      const next = [...editBom.items];
                      next[idx] = { ...next[idx], qtyPerUnit: Number(e.target.value) };
                      setEditBom({ ...editBom, items: next });
                    }}
                    className="col-span-4 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg font-mono"
                  />
                  {editBom.items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setEditBom({ ...editBom, items: editBom.items.filter((_: any, i: number) => i !== idx) })}
                      className="col-span-1 text-[#B91C1C] flex justify-center cursor-pointer"
                      aria-label="Remove component"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <Button type="submit" variant="primary" className="w-full">Save BOM Components</Button>
          </form>
        )}
      </Modal>

      <TraceabilityModal target={traceTarget} onClose={() => setTraceTarget(null)} />
    </div>
  );
}

export function ProductionOrdersPage({ detailOrderId }: { detailOrderId?: string }) {
  const { hasPermission } = useAuth();
  const [ws, setWs] = useState<any>(null);
  const [master, setMaster] = useState<any>(null);
  const [orderDetail, setOrderDetail] = useState<any>(null);
  const [orderModal, setOrderModal] = useState(false);
  const [overrideModal, setOverrideModal] = useState<string | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [progressOrder, setProgressOrder] = useState<any>(null);
  const [producedQty, setProducedQty] = useState(1);
  const [confirmAction, setConfirmAction] = useState<{ title: string; message: string; label: string; variant: 'primary' | 'danger' | 'amber'; onConfirm: () => void } | null>(null);
  const [traceTarget, setTraceTarget] = useState<{ entityType: string; entityId: string; label?: string } | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [newOrder, setNewOrder] = useState({ productionPlanId: 'PP-001', modelId: 'MOD-001', mrpRunId: 'MRP-001', plannedQty: 15 });

  const load = () => {
    apiFetch('/production/workspace').then(setWs).catch(() => {});
    apiFetch('/master-data').then(setMaster).catch(() => {});
    if (detailOrderId) {
      apiFetch(`/production/orders/${detailOrderId}`).then(setOrderDetail).catch(() => setOrderDetail(null));
    } else {
      setOrderDetail(null);
    }
  };
  useEffect(() => {
    load();
  }, [detailOrderId]);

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
      setProgressOrder(null);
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

      {orderDetail && (
        <Card
          title={`Build Order Detail · ${orderDetail.order_number}`}
          subtitle={`${orderDetail.model_code} — ${orderDetail.model_name} · ${orderDetail.factory_name} · Progress ${orderDetail.completed_qty} / ${orderDetail.planned_qty}`}
          provenance="SYNTHETIC"
          action={<StatusBadge status={orderDetail.status} />}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg space-y-1">
              <div className="font-semibold text-[#0F172A]">Order Linkage</div>
              <div>Production Plan: <span className="font-mono">{orderDetail.production_plan_number || orderDetail.production_plan_id}</span></div>
              <div>Material Run: <span className="font-mono">{orderDetail.mrp_run_number || orderDetail.mrp_run_id}</span></div>
              <div>Material Issued: <span className="font-mono">{orderDetail.materials_issued ? 'Yes' : 'Pending'}</span></div>
            </div>
            <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg space-y-1">
              <div className="font-semibold text-[#0F172A]">Assembly Events ({(orderDetail.progressEvents || []).length})</div>
              {(orderDetail.progressEvents || []).length === 0 ? (
                <p className="text-[#64748B]">No shopfloor events logged yet.</p>
              ) : (
                orderDetail.progressEvents.slice(0, 4).map((ev: any, idx: number) => (
                  <div key={ev.progress_event_id || idx} className="font-mono text-[11px] text-[#334155]">
                    {ev.stage} · +{ev.produced_qty} units · {ev.recorded_at?.slice(0, 16).replace('T', ' ')}
                  </div>
                ))
              )}
            </div>
          </div>
        </Card>
      )}

      <Card title="Manufacturing Build Orders" provenance="SYNTHETIC">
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
                  <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">
                    <Link to={`/app/production/orders/${o.production_order_id}`} className="text-[#3979C9] hover:underline">
                      {o.order_number}
                    </Link>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-[#0F172A]">{o.model_code} — {o.model_name}</div>
                    <div className="text-[11px] text-[#64748B]">{o.factory_name}</div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{o.completed_qty} / {o.planned_qty}</td>
                  <td className="py-2.5 px-3"><StatusBadge status={o.status} /></td>
                  <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                    {hasPermission('production.write') && o.status === 'PLANNED' && (
                      <Button size="sm" variant="secondary" onClick={() => runAction(o.production_order_id, 'RELEASE')}>
                        <Factory className="w-3 h-3" /> Release
                      </Button>
                    )}
                    {hasPermission('production.write') && o.status === 'RELEASED' && (
                      <>
                        <Button size="sm" variant="primary" onClick={() => runAction(o.production_order_id, 'ISSUE_MATERIALS', { warehouseId: 'WH-001' })}>
                          Issue Parts
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => runAction(o.production_order_id, 'START')}>
                          <Play className="w-3 h-3" /> Start
                        </Button>
                      </>
                    )}
                    {hasPermission('production.write') && ['RELEASED', 'IN_PROGRESS'].includes(o.status) && (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setProgressOrder(o);
                            setProducedQty(Math.max(1, o.planned_qty - o.completed_qty));
                          }}
                        >
                          <TrendingUp className="w-3 h-3" /> Progress
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => runAction(o.production_order_id, 'HOLD', { note: 'Line quality hold' })}>
                          <PauseCircle className="w-3 h-3" /> Hold
                        </Button>
                        <Button
                          size="sm"
                          variant="amber"
                          onClick={() =>
                            setConfirmAction({
                              title: `Complete Build ${o.order_number}`,
                              message: 'Completing this build order stages finished vehicles for warehouse yard check-in.',
                              label: 'Complete Build',
                              variant: 'amber',
                              onConfirm: () => runAction(o.production_order_id, 'COMPLETE', { targetFgWarehouseId: 'WH-002' }),
                            })
                          }
                        >
                          <CheckCircle2 className="w-3 h-3" /> Complete Build
                        </Button>
                      </>
                    )}
                    {hasPermission('production.write') && o.status === 'ON_HOLD' && (
                      <Button size="sm" variant="secondary" onClick={() => runAction(o.production_order_id, 'RESUME')}>
                        Resume
                      </Button>
                    )}
                    {hasPermission('production.write') && ['PLANNED', 'RELEASED', 'ON_HOLD'].includes(o.status) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setConfirmAction({
                            title: `Cancel Build ${o.order_number}`,
                            message: 'Are you sure you want to cancel this manufacturing build order?',
                            label: 'Cancel Build Order',
                            variant: 'danger',
                            onConfirm: () => runAction(o.production_order_id, 'CANCEL', { note: 'Cancelled by planner' }),
                          })
                        }
                      >
                        Cancel
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => setTraceTarget({ entityType: 'PRODUCTION_ORDER', entityId: o.production_order_id, label: o.order_number })}>
                      <GitBranch className="w-3 h-3" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Finished Vehicles Awaiting Yard Check-In" subtitle="Handoff queue from assembly completion to warehouse check-in" provenance="SYNTHETIC">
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

      <Modal open={Boolean(progressOrder)} title={`Record Assembly Progress · ${progressOrder?.order_number || ''}`} onClose={() => setProgressOrder(null)}>
        {progressOrder && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runAction(progressOrder.production_order_id, 'PROGRESS', { producedQty: Number(producedQty), stage: 'FINAL_ASSEMBLY' });
            }}
            className="space-y-3 text-xs"
          >
            <div>
              <label className="block font-semibold mb-1">Incremental Units Built (Remaining: {progressOrder.planned_qty - progressOrder.completed_qty})</label>
              <input
                type="number"
                min={1}
                max={Math.max(1, progressOrder.planned_qty - progressOrder.completed_qty)}
                required
                value={producedQty}
                onChange={(e) => setProducedQty(Number(e.target.value))}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <Button type="submit" variant="primary" className="w-full">Record Progress</Button>
          </form>
        )}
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

      <ConfirmModal
        open={Boolean(confirmAction)}
        title={confirmAction?.title || 'Confirm'}
        message={confirmAction?.message || ''}
        confirmLabel={confirmAction?.label || 'Confirm'}
        variant={confirmAction?.variant || 'amber'}
        onConfirm={() => confirmAction?.onConfirm()}
        onClose={() => setConfirmAction(null)}
      />

      <TraceabilityModal target={traceTarget} onClose={() => setTraceTarget(null)} />
    </div>
  );
}

