import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CheckCircle2,
  Edit3,
  GitBranch,
  Play,
  Plus,
  RotateCcw,
  Rocket,
  Send,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api.ts';
import { useAuth } from '../lib/authContext.tsx';
import { formatDomainToken, formatStatusLabel } from '../lib/format.ts';
import { Link, useRouter } from '../lib/router.tsx';
import {
  AlertBanner,
  Button,
  Card,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/ui/Primitives.tsx';
import { TraceabilityModal } from '../components/ui/EntityExtensions.tsx';

export function DemandSalesPage() {
  const [measureGroup, setMeasureGroup] = useState('SALES');
  const [regionCode, setRegionCode] = useState('GLOBAL');
  const [periodGrain, setPeriodGrain] = useState<'MONTHLY' | 'ANNUAL'>('MONTHLY');
  const [salesData, setSalesData] = useState<any>(null);
  const [regionalData, setRegionalData] = useState<any>(null);

  useEffect(() => {
    apiFetch(`/demand/sales?measure_group=${measureGroup}&region_code=${regionCode}&period_grain=${periodGrain}`)
      .then(setSalesData)
      .catch(() => {});
    apiFetch(`/demand/regional-analysis?measure_group=${measureGroup}&period_grain=${periodGrain}`)
      .then(setRegionalData)
      .catch(() => {});
  }, [measureGroup, regionCode, periodGrain]);

  if (!salesData) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Demand & Sales Disclosures"
        subtitle="Verified Toyota public sales, production, and export figures across monthly and annual reporting periods."
        provenance="REAL_PUBLIC"
      />

      <Card title="Filter Historical Series">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Measure</label>
            <select value={measureGroup} onChange={(e) => setMeasureGroup(e.target.value)} className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white">
              <option value="SALES">Global / Regional Sales</option>
              <option value="PRODUCTION">Vehicle Production</option>
              <option value="EXPORTS">Japan Exports</option>
              <option value="ELECTRIFIED_SALES">Electrified Sales</option>
              <option value="LEXUS_SALES">Lexus Sales</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Region</label>
            <select value={regionCode} onChange={(e) => setRegionCode(e.target.value)} className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white">
              <option value="GLOBAL">Global</option>
              <option value="JAPAN">Japan</option>
              <option value="OUTSIDE_JAPAN">Outside Japan</option>
              <option value="NORTH_AMERICA">North America</option>
              <option value="EUROPE">Europe</option>
              <option value="ASIA">Asia</option>
              <option value="CHINA">China</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Reporting Period</label>
            <div className="inline-flex rounded-lg border border-[#CBD5E1] overflow-hidden">
              <button
                type="button"
                onClick={() => setPeriodGrain('MONTHLY')}
                className={`px-3 py-1.5 text-xs font-medium cursor-pointer ${periodGrain === 'MONTHLY' ? 'bg-[#3979C9] text-white' : 'bg-white text-[#475569] hover:bg-[#F8FAFC]'}`}
              >
                Monthly (2024–Sep 2026)
              </button>
              <button
                type="button"
                onClick={() => setPeriodGrain('ANNUAL')}
                className={`px-3 py-1.5 text-xs font-medium cursor-pointer ${periodGrain === 'ANNUAL' ? 'bg-[#3979C9] text-white' : 'bg-white text-[#475569] hover:bg-[#F8FAFC]'}`}
              >
                Annual (2017–2023)
              </button>
            </div>
          </div>
        </div>
        {regionalData?.mappingNote && (
          <p className="text-xs text-[#64748B] mt-3">
            {regionalData.mappingNote.replace(/PRE_2022_01\s*\/\s*POST_2022_01|POST_2022_01|PRE_2022_01/g, 'post-2022')}
          </p>
        )}
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card
          title={`${formatDomainToken(measureGroup)} · ${formatDomainToken(regionCode)} (${formatDomainToken(periodGrain)})`}
          provenance="REAL_PUBLIC"
          className="lg:col-span-8"
        >
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={salesData.rows}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="period_code" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `${Math.round(v / 1_000)}k` : String(v))} />
                <Tooltip />
                <Bar dataKey="value" name="Vehicles" fill="#3979C9" radius={[3, 3, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Regional Share" subtitle={regionalData?.latestPeriod ? `Latest period: ${regionalData.latestPeriod}` : ''} provenance="REAL_PUBLIC" className="lg:col-span-4">
          <div className="space-y-2.5">
            {(regionalData?.regionalSummary || []).map((r: any) => (
              <div key={r.regionCode} className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-xs flex items-center justify-between">
                <div className="font-semibold text-[#0F172A]">{formatDomainToken(r.regionCode)}</div>
                <div className="text-right font-mono tabular-nums">
                  <div className="font-bold text-[#0F172A]">{Number(r.value).toLocaleString()}</div>
                  <div className="text-[11px] text-[#3979C9]">{r.sharePct !== null ? `${r.sharePct}% share` : ''}</div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

export function DemandForecastsPage({ detailForecastId }: { detailForecastId?: string }) {
  const { hasPermission } = useAuth();
  const [runs, setRuns] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [form, setForm] = useState({ metricGroup: 'SALES', regionCode: 'GLOBAL', horizon: 6, method: 'SEASONAL_NAIVE', windowSize: 3 });
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [running, setRunning] = useState(false);

  const load = () => {
    apiFetch<any[]>('/demand/forecasts').then((list) => {
      setRuns(list);
      if (detailForecastId) {
        apiFetch(`/demand/forecasts/${detailForecastId}`).then(setSelected).catch(() => {});
      } else if (list.length > 0 && !selected) {
        apiFetch(`/demand/forecasts/${list[0].forecast_run_id}`).then(setSelected).catch(() => {});
      }
    });
  };

  useEffect(() => {
    load();
  }, [detailForecastId]);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunning(true);
    setMsg(null);
    try {
      const res = await apiFetch<any>('/demand/forecasts/run', { method: 'POST', body: form });
      setMsg({ tone: 'success', text: `Forecast ${res.result.run_number} generated via background worker.` });
      setSelected(res.result);
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Forecast failed.' });
    } finally {
      setRunning(false);
    }
  };

  const handleReviewForecast = async (forecastRunId: string, status: 'APPROVED' | 'REJECTED') => {
    setMsg(null);
    try {
      const updated = await apiFetch(`/demand/forecasts/${forecastRunId}/review`, {
        method: 'POST',
        body: { status, comment: `Reviewed via Demand Forecasts (${status})` },
      });
      setSelected(updated);
      setMsg({ tone: 'success', text: `Forecast marked ${formatStatusLabel(status).toLowerCase()}.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Forecast review failed.' });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Baseline Monthly Forecasts"
        subtitle="Decision-support projections generated from 2024–2026 monthly history using Seasonal Naive or Moving Average."
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      {hasPermission('demand.write') && (
        <Card title="Run Baseline Forecast">
          <form onSubmit={handleRun} className="flex flex-wrap items-end gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Measure</label>
              <select value={form.metricGroup} onChange={(e) => setForm({ ...form, metricGroup: e.target.value })} className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white">
                <option value="SALES">Global sales</option>
                <option value="PRODUCTION">Vehicle production</option>
                <option value="EXPORTS">Japan exports</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Region</label>
              <select value={form.regionCode} onChange={(e) => setForm({ ...form, regionCode: e.target.value })} className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white">
                <option value="GLOBAL">Global</option>
                <option value="JAPAN">Japan</option>
                <option value="NORTH_AMERICA">North America</option>
                <option value="EUROPE">Europe</option>
                <option value="ASIA">Asia</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Method</label>
              <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })} className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white">
                <option value="SEASONAL_NAIVE">Seasonal Naive (12-mo lag)</option>
                <option value="MOVING_AVERAGE">Moving Average</option>
              </select>
            </div>
            {form.method === 'MOVING_AVERAGE' && (
              <div>
                <label className="block text-xs font-semibold mb-1">Window (Months)</label>
                <input
                  type="number"
                  min={2}
                  max={12}
                  value={form.windowSize}
                  onChange={(e) => setForm({ ...form, windowSize: Number(e.target.value) })}
                  className="w-20 px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-lg"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold mb-1">Horizon (Months)</label>
              <input
                type="number"
                min={1}
                max={24}
                value={form.horizon}
                onChange={(e) => setForm({ ...form, horizon: Number(e.target.value) })}
                className="w-20 px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <Button type="submit" variant="primary" disabled={running}>
              <Play className="w-3.5 h-3.5" /> {running ? 'Running...' : 'Generate Forecast'}
            </Button>
          </form>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card title="Saved Forecast Runs" className="lg:col-span-5">
          <div className="divide-y divide-[#EEF2F6]">
            {runs.map((r) => (
              <button
                key={r.forecast_run_id}
                type="button"
                onClick={() => apiFetch(`/demand/forecasts/${r.forecast_run_id}`).then(setSelected)}
                className={`w-full text-left py-3 px-2.5 rounded-lg hover:bg-[#F8FAFC] flex items-center justify-between cursor-pointer ${
                  selected?.forecast_run_id === r.forecast_run_id ? 'bg-[#EDF2FA]' : ''
                }`}
              >
                <div>
                  <div className="font-mono text-xs font-bold text-[#0F172A]">{r.run_number}</div>
                  <div className="text-[11px] text-[#64748B] mt-0.5">
                    {formatDomainToken(r.metric_group)} · {formatDomainToken(r.region_code)} · {formatDomainToken(r.method)}
                  </div>
                </div>
                <div className="text-right">
                  <StatusBadge status={r.status} />
                  <div className="text-[11px] font-mono tabular-nums text-[#475569] mt-1">WAPE: {r.wape !== null ? `${r.wape}%` : 'N/A'}</div>
                </div>
              </button>
            ))}
          </div>
        </Card>

        <Card
          title={selected ? `Forecast ${selected.run_number} · ${formatDomainToken(selected.method)}` : 'Select a Forecast Run'}
          subtitle={selected ? `${selected.evaluation_note} · Bias: ${selected.bias ?? 'N/A'}%` : ''}
          action={
            selected &&
            selected.status === 'GENERATED' &&
            hasPermission('demand.approve') && (
              <div className="flex items-center gap-2">
                <Button size="sm" variant="primary" onClick={() => handleReviewForecast(selected.forecast_run_id, 'APPROVED')}>
                  <CheckCircle2 className="w-3 h-3" /> Approve
                </Button>
                <Button size="sm" variant="danger" onClick={() => handleReviewForecast(selected.forecast_run_id, 'REJECTED')}>
                  Reject
                </Button>
              </div>
            )
          }
          className="lg:col-span-7"
        >
          {selected ? (
            <div className="space-y-4">
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={selected.values}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="period_code" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `${Math.round(v / 1_000)}k` : String(v))} />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="forecast_qty" name="Forecast Vehicles" stroke="#3979C9" strokeWidth={2} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {selected.values.map((v: any) => (
                  <div key={v.forecast_value_id} className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-xs">
                    <div className="font-mono text-[#64748B]">{v.period_code}</div>
                    <div className="font-mono font-bold text-[#0F172A] tabular-nums">{Number(v.forecast_qty).toLocaleString()}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <LoadingState label="Select a forecast run to inspect projections" />
          )}
        </Card>
      </div>
    </div>
  );
}

export function DemandPlansAndOrdersPage({ detailPlanId, detailOrderId }: { detailPlanId?: string; detailOrderId?: string }) {
  const { hasPermission } = useAuth();
  const { navigate } = useRouter();
  const [plans, setPlans] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [recommendations, setRecommendations] = useState<{ advisoryOnly: boolean; note: string; recommendations: any[] } | null>(null);
  const [master, setMaster] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);
  const [orderDetail, setOrderDetail] = useState<any>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editPlan, setEditPlan] = useState<any>(null);
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [editOrder, setEditOrder] = useState<any>(null);
  const [commentModal, setCommentModal] = useState<{
    kind: 'PLAN_TRANSITION' | 'ORDER_TRANSITION';
    id: string;
    action: string;
    title: string;
  } | null>(null);
  const [commentText, setCommentText] = useState('');
  const [traceTarget, setTraceTarget] = useState<{ entityType: string; entityId: string; label?: string } | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [planForm, setPlanForm] = useState({
    planName: '',
    periodCode: '2026-12',
    regionId: 'REG_JP',
    lines: [{ modelId: 'MOD-001', forecastQty: 30, dealerOrderQty: 10, plannedQty: 40 }],
  });
  const [orderForm, setOrderForm] = useState({
    dealerId: 'DLR-001',
    regionId: 'REG_JP',
    requestedPeriod: '2026-12',
    requestedDate: '2026-12-15',
    notes: '',
    submitImmediately: true,
    lines: [{ modelId: 'MOD-001', quantity: 10 }],
  });

  const load = () => {
    apiFetch<any[]>('/demand/plans').then(setPlans).catch(() => {});
    apiFetch<any[]>('/demand/dealer-orders').then(setOrders).catch(() => {});
    apiFetch<{ advisoryOnly: boolean; note: string; recommendations: any[] }>('/demand/dealer-orders/recommendations')
      .then(setRecommendations)
      .catch(() => {});
    apiFetch('/master-data').then(setMaster).catch(() => {});
    if (detailPlanId) {
      apiFetch(`/demand/plans/${detailPlanId}`).then(setDetail).catch(() => {});
    } else {
      setDetail(null);
    }
    if (detailOrderId) {
      apiFetch(`/demand/dealer-orders/${detailOrderId}`).then(setOrderDetail).catch(() => {});
    } else {
      setOrderDetail(null);
    }
  };

  useEffect(() => {
    load();
  }, [detailPlanId, detailOrderId]);

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/demand/plans', {
        method: 'POST',
        body: {
          planName: planForm.planName,
          periodCode: planForm.periodCode,
          regionId: planForm.regionId,
          lines: planForm.lines.map((l) => ({
            modelId: l.modelId,
            forecastQty: Number(l.forecastQty),
            dealerOrderQty: Number(l.dealerOrderQty),
            plannedQty: Number(l.plannedQty),
          })),
        },
      });
      setModalOpen(false);
      setPlanForm({
        planName: '',
        periodCode: '2026-12',
        regionId: 'REG_JP',
        lines: [{ modelId: 'MOD-001', forecastQty: 30, dealerOrderQty: 10, plannedQty: 40 }],
      });
      setMsg({ tone: 'success', text: 'Demand plan created in draft status.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to create demand plan.' });
    }
  };

  const handleSaveEditPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPlan) return;
    setMsg(null);
    try {
      await apiFetch(`/demand/plans/${editPlan.demand_plan_id}`, {
        method: 'PATCH',
        body: {
          planName: editPlan.plan_name,
          periodCode: editPlan.period_code,
          lines: (editPlan.lines || []).map((l: any) => ({
            modelId: l.modelId,
            forecastQty: Number(l.forecastQty),
            dealerOrderQty: Number(l.dealerOrderQty),
            plannedQty: Number(l.plannedQty),
          })),
        },
      });
      setEditPlan(null);
      setMsg({ tone: 'success', text: 'Draft demand plan updated.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to update demand plan.' });
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/demand/dealer-orders', {
        method: 'POST',
        body: {
          dealerId: orderForm.dealerId,
          regionId: orderForm.regionId,
          requestedPeriod: orderForm.requestedPeriod,
          requestedDate: orderForm.requestedDate,
          notes: orderForm.notes,
          submitImmediately: orderForm.submitImmediately,
          lines: orderForm.lines.map((l) => ({ modelId: l.modelId, quantity: Number(l.quantity) })),
        },
      });
      setOrderModalOpen(false);
      setMsg({
        tone: 'success',
        text: orderForm.submitImmediately ? 'Dealer order created and submitted for approval.' : 'Dealer order saved in draft.',
      });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to create dealer order.' });
    }
  };

  const handleSaveEditOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editOrder) return;
    setMsg(null);
    try {
      await apiFetch(`/demand/dealer-orders/${editOrder.dealer_order_id}`, {
        method: 'PATCH',
        body: {
          requestedPeriod: editOrder.requested_period,
          requestedDate: editOrder.requested_date,
          notes: editOrder.notes,
          lines: (editOrder.lines || []).map((l: any) => ({ modelId: l.modelId, quantity: Number(l.quantity) })),
        },
      });
      setEditOrder(null);
      setMsg({ tone: 'success', text: 'Draft dealer order updated.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to update dealer order.' });
    }
  };

  const transitionPlan = async (id: string, action: string, comment?: string) => {
    setMsg(null);
    try {
      const res = await apiFetch<any>(`/demand/plans/${id}/transition`, {
        method: 'POST',
        body: { action, comment: comment || undefined },
      });
      if (action === 'REVISE' && res?.nextDraftPlanId) {
        setMsg({
          tone: 'success',
          text: `Plan revised. Cloned new draft ${res.nextDraftPlan?.plan_number || res.nextDraftPlanId} (v${res.nextDraftPlan?.version || 2}).`,
        });
        navigate(`/app/demand/plans/${res.nextDraftPlanId}`);
      } else {
        setMsg({ tone: 'success', text: `Demand plan updated (${formatDomainToken(action)}).` });
      }
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Transition failed.' });
    }
  };

  const transitionOrder = async (id: string, targetStatus: string, comment?: string) => {
    setMsg(null);
    try {
      await apiFetch(`/demand/dealer-orders/${id}/transition`, {
        method: 'POST',
        body: { targetStatus, comment: comment || undefined },
      });
      setMsg({ tone: 'success', text: `Dealer order marked ${formatStatusLabel(targetStatus).toLowerCase()}.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Dealer order update failed.' });
    }
  };

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentModal) return;
    const modal = commentModal;
    const reason = commentText.trim();
    setCommentModal(null);
    setCommentText('');
    if (modal.kind === 'PLAN_TRANSITION') {
      await transitionPlan(modal.id, modal.action, reason);
    } else {
      await transitionOrder(modal.id, modal.action, reason);
    }
  };

  const useRecommendation = (rec: any) => {
    setOrderForm({
      dealerId: rec.dealerId,
      regionId: rec.regionId,
      requestedPeriod: '2026-12',
      requestedDate: '2026-12-15',
      notes: `Replenishment advisory: ${rec.rationale}`,
      submitImmediately: true,
      lines: [{ modelId: rec.modelId, quantity: rec.recommendedQty }],
    });
    setOrderModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Demand Plans & Dealer Orders"
        subtitle="Approved demand plans stay separate from factory schedules until planners explicitly release them."
        actions={
          hasPermission('demand.write') && (
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => setOrderModalOpen(true)}>
                <Plus className="w-4 h-4" /> New Dealer Order
              </Button>
              <Button variant="primary" onClick={() => setModalOpen(true)}>
                <Plus className="w-4 h-4" /> New Demand Plan
              </Button>
            </div>
          )
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      {detail && (
        <Card
          title={`Demand Plan: ${detail.plan_number} · v${detail.version || 1}`}
          subtitle={`${detail.plan_name}${detail.parent_plan_id ? ` · Cloned from ${detail.parent_plan_id}` : ''}`}
          action={
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setTraceTarget({ entityType: 'DEMAND_PLAN', entityId: detail.demand_plan_id, label: detail.plan_number })}
              >
                <GitBranch className="w-3.5 h-3.5" /> Traceability
              </Button>
              <StatusBadge status={detail.status} />
            </div>
          }
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs mb-4">
            <div><span className="text-[#64748B]">Period:</span> <strong className="font-mono">{detail.period_code}</strong></div>
            <div><span className="text-[#64748B]">Approved By:</span> <strong>{detail.approved_by_name || 'Pending'}</strong></div>
            <div><span className="text-[#64748B]">Released By:</span> <strong>{detail.released_by_name || 'Not yet released'}</strong></div>
          </div>
          {(detail.lines || []).length > 0 && (
            <div className="mb-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              {detail.lines.map((l: any) => (
                <div key={l.line_id} className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                  <div className="font-mono font-bold text-[#0F172A]">{l.model_code} · {l.model_name}</div>
                  <div className="font-mono tabular-nums text-[#475569] mt-0.5">
                    Forecast {l.forecast_qty} · Dealer Orders {l.dealer_order_qty} · Planned {l.planned_qty}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="text-xs font-semibold mb-2">Workflow History</div>
          <div className="space-y-1.5">
            {(detail.events || []).map((ev: any) => (
              <div key={ev.event_id} className="text-xs text-[#475569] bg-[#F8FAFC] px-3 py-2 rounded-lg border border-[#E2E8F0]">
                <span className="font-mono tabular-nums text-[#64748B]">{ev.occurred_at.slice(0, 19)}</span>
                {' · '}
                <span className="font-medium text-[#0F172A]">{formatDomainToken(ev.event_type)}</span>
                {' ('}
                {ev.previous_status ? formatStatusLabel(ev.previous_status) : 'New'} → {formatStatusLabel(ev.new_status)}
                {')'}
              </div>
            ))}
          </div>
        </Card>
      )}

      {orderDetail && (
        <Card
          title={`Dealer Order · ${orderDetail.order_number}`}
          subtitle={`${orderDetail.dealer_name} · Requested Period ${orderDetail.requested_period} · Requested Date ${orderDetail.requested_date}`}
          action={<StatusBadge status={orderDetail.status} />}
        >
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(orderDetail.lines || []).map((l: any) => (
                <div key={l.dealer_order_line_id} className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                  <div className="font-mono font-bold text-[#0F172A]">{l.model_code} · {l.model_name}</div>
                  <div className="font-mono tabular-nums text-[#475569] mt-0.5">
                    Requested {l.quantity} · Fulfilled {l.fulfilled_qty}
                  </div>
                </div>
              ))}
            </div>
            {orderDetail.notes && <p className="text-[#475569]">Notes: {orderDetail.notes}</p>}
          </div>
        </Card>
      )}

      <Card title="Demand Plans">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Plan Number</th>
                <th className="py-2.5 px-3 font-semibold">Name & Region</th>
                <th className="py-2.5 px-3 font-semibold">Period</th>
                <th className="py-2.5 px-3 font-semibold text-right">Planned Units</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {plans.map((p) => {
                const total = (p.lines || []).reduce((s: number, l: any) => s + Number(l.planned_qty), 0);
                const firstLine = p.lines?.[0];
                return (
                  <tr key={p.demand_plan_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 px-3 font-mono font-bold">
                      <Link to={`/app/demand/plans/${p.demand_plan_id}`} className="text-[#3979C9] hover:underline">
                        {p.plan_number} {p.version > 1 ? `v${p.version}` : ''}
                      </Link>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[#0F172A]">{p.plan_name}</div>
                      <div className="text-[11px] text-[#64748B]">{p.region_name}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums">{p.period_code}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">{total}</td>
                    <td className="py-2.5 px-3"><StatusBadge status={p.status} /></td>
                    <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                      {hasPermission('demand.write') && p.status === 'DRAFT' && (
                        <>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              setEditPlan({
                                demand_plan_id: p.demand_plan_id,
                                plan_name: p.plan_name,
                                period_code: p.period_code,
                                lines: (p.lines?.length ? p.lines : [firstLine]).filter(Boolean).map((l: any) => ({
                                  modelId: l.model_id || 'MOD-001',
                                  forecastQty: l.forecast_qty ?? total,
                                  dealerOrderQty: l.dealer_order_qty ?? 0,
                                  plannedQty: l.planned_qty ?? total,
                                })),
                              })
                            }
                          >
                            <Edit3 className="w-3 h-3" /> Edit
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => transitionPlan(p.demand_plan_id, 'SUBMIT')}>
                            <Send className="w-3 h-3" /> Submit
                          </Button>
                        </>
                      )}
                      {hasPermission('demand.approve') && p.status === 'UNDER_REVIEW' && (
                        <>
                          <Button size="sm" variant="primary" onClick={() => transitionPlan(p.demand_plan_id, 'APPROVE')}>
                            <CheckCircle2 className="w-3 h-3" /> Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() =>
                              setCommentModal({
                                kind: 'PLAN_TRANSITION',
                                id: p.demand_plan_id,
                                action: 'REJECT',
                                title: `Reject Plan ${p.plan_number}`,
                              })
                            }
                          >
                            <XCircle className="w-3 h-3" /> Reject
                          </Button>
                        </>
                      )}
                      {hasPermission('demand.release') && p.status === 'APPROVED' && (
                        <Button size="sm" variant="amber" onClick={() => transitionPlan(p.demand_plan_id, 'RELEASE_TO_PRODUCTION')}>
                          <Rocket className="w-3 h-3" /> Release
                        </Button>
                      )}
                      {hasPermission('demand.write') && ['APPROVED', 'RELEASED_TO_PRODUCTION', 'UNDER_REVIEW'].includes(p.status) && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            setCommentModal({
                              kind: 'PLAN_TRANSITION',
                              id: p.demand_plan_id,
                              action: 'REVISE',
                              title: `Revise Plan ${p.plan_number} (Creates New Draft Version)`,
                            })
                          }
                        >
                          <RotateCcw className="w-3 h-3" /> Revise
                        </Button>
                      )}
                      {hasPermission('demand.write') && ['DRAFT', 'UNDER_REVIEW', 'APPROVED'].includes(p.status) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setCommentModal({
                              kind: 'PLAN_TRANSITION',
                              id: p.demand_plan_id,
                              action: 'CANCEL',
                              title: `Cancel Plan ${p.plan_number}`,
                            })
                          }
                        >
                          Cancel
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setTraceTarget({ entityType: 'DEMAND_PLAN', entityId: p.demand_plan_id, label: p.plan_number })}
                      >
                        <GitBranch className="w-3 h-3" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {recommendations && recommendations.recommendations.length > 0 && (
        <Card
          title="Dealer Replenishment Advisory (TOSS Rules)"
          subtitle={recommendations.note}
          provenance="SYNTHETIC"
          action={<span className="text-[11px] font-semibold text-[#92400E]">Advisory only · Manual submission required</span>}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2 px-3 font-semibold">Dealer</th>
                  <th className="py-2 px-3 font-semibold">Model (ABC)</th>
                  <th className="py-2 px-3 font-semibold text-right">Dealer Avail</th>
                  <th className="py-2 px-3 font-semibold text-right">Open Orders</th>
                  <th className="py-2 px-3 font-semibold text-right">Suggested Qty</th>
                  <th className="py-2 px-3 font-semibold">Rationale</th>
                  <th className="py-2 px-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {recommendations.recommendations.slice(0, 8).map((rec) => (
                  <tr key={`${rec.dealerId}-${rec.modelId}`} className="hover:bg-[#F8FAFC]">
                    <td className="py-2 px-3 font-medium text-[#0F172A]">{rec.dealerName}</td>
                    <td className="py-2 px-3 font-mono">{rec.modelCode} · ABC-{rec.abcClass}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{rec.dealerOnHandFg}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{rec.openDealerOrderQty}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-[#1E4D8C]">+{rec.recommendedQty}</td>
                    <td className="py-2 px-3 text-[#475569]">{rec.rationale}</td>
                    <td className="py-2 px-3 text-right">
                      {hasPermission('demand.write') && (
                        <Button size="sm" variant="secondary" onClick={() => useRecommendation(rec)}>
                          <Sparkles className="w-3 h-3" /> Prefill Order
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

      <Card title="Dealer Orders">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Order Number</th>
                <th className="py-2.5 px-3 font-semibold">Dealer</th>
                <th className="py-2.5 px-3 font-semibold">Period</th>
                <th className="py-2.5 px-3 font-semibold">Model & Qty</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {orders.map((o) => (
                <tr key={o.dealer_order_id} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">
                    <Link to={`/app/demand/dealer-orders/${o.dealer_order_id}`} className="text-[#3979C9] hover:underline">
                      {o.order_number}
                    </Link>
                  </td>
                  <td className="py-2.5 px-3">{o.dealer_name}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">{o.requested_period}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">
                    {(o.lines || []).map((l: any) => `${l.model_code}: ${l.quantity} (fulfilled ${l.fulfilled_qty})`).join(', ')}
                  </td>
                  <td className="py-2.5 px-3"><StatusBadge status={o.status} /></td>
                  <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                    {hasPermission('demand.write') && o.status === 'DRAFT' && (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            setEditOrder({
                              dealer_order_id: o.dealer_order_id,
                              order_number: o.order_number,
                              requested_period: o.requested_period,
                              requested_date: o.requested_date || '2026-12-15',
                              notes: o.notes || '',
                              lines: (o.lines || []).map((l: any) => ({ modelId: l.model_id, quantity: l.quantity })),
                            })
                          }
                        >
                          <Edit3 className="w-3 h-3" /> Edit
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => transitionOrder(o.dealer_order_id, 'SUBMITTED')}>
                          Submit
                        </Button>
                      </>
                    )}
                    {hasPermission('demand.approve') && o.status === 'SUBMITTED' && (
                      <>
                        <Button size="sm" variant="primary" onClick={() => transitionOrder(o.dealer_order_id, 'APPROVED')}>
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() =>
                            setCommentModal({
                              kind: 'ORDER_TRANSITION',
                              id: o.dealer_order_id,
                              action: 'REJECTED',
                              title: `Reject Order ${o.order_number}`,
                            })
                          }
                        >
                          Reject
                        </Button>
                      </>
                    )}
                    {hasPermission('demand.write') && !['FULFILLED', 'CANCELLED', 'REJECTED'].includes(o.status) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setCommentModal({
                            kind: 'ORDER_TRANSITION',
                            id: o.dealer_order_id,
                            action: 'CANCELLED',
                            title: `Cancel Order ${o.order_number}`,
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

      <Modal open={modalOpen} title="Create Demand Plan" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreatePlan} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Plan Name</label>
            <input type="text" required value={planForm.planName} onChange={(e) => setPlanForm({ ...planForm, planName: e.target.value })} placeholder="2026-12 Japan Hybrid Replenishment" className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Period Code (YYYY-MM)</label>
              <input type="text" required value={planForm.periodCode} onChange={(e) => setPlanForm({ ...planForm, periodCode: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Region</label>
              <select value={planForm.regionId} onChange={(e) => setPlanForm({ ...planForm, regionId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master?.regions || []).map((r: any) => <option key={r.region_id} value={r.region_id}>{r.region_name}</option>)}
              </select>
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold">Model Plan Lines ({planForm.lines.length})</label>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  setPlanForm({
                    ...planForm,
                    lines: [...planForm.lines, { modelId: master?.models?.[1]?.model_id || 'MOD-001', forecastQty: 20, dealerOrderQty: 5, plannedQty: 25 }],
                  })
                }
              >
                <Plus className="w-3 h-3" /> Add Line
              </Button>
            </div>
            {planForm.lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-end p-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                <div className="col-span-5">
                  <label className="block text-[11px] font-semibold mb-0.5">Vehicle Model</label>
                  <select
                    value={line.modelId}
                    onChange={(e) => {
                      const lines = [...planForm.lines];
                      lines[idx] = { ...lines[idx], modelId: e.target.value };
                      setPlanForm({ ...planForm, lines });
                    }}
                    className="w-full px-2 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {(master?.models || []).map((m: any) => <option key={m.model_id} value={m.model_id}>{m.model_code}</option>)}
                  </select>
                </div>
                <div className="col-span-3">
                  <label className="block text-[11px] font-semibold mb-0.5">Forecast</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={line.forecastQty}
                    onChange={(e) => {
                      const lines = [...planForm.lines];
                      lines[idx] = { ...lines[idx], forecastQty: Number(e.target.value) };
                      setPlanForm({ ...planForm, lines });
                    }}
                    className="w-full px-2 py-1.5 border border-[#CBD5E1] rounded-lg font-mono bg-white"
                  />
                </div>
                <div className="col-span-3">
                  <label className="block text-[11px] font-semibold mb-0.5">Planned</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={line.plannedQty}
                    onChange={(e) => {
                      const lines = [...planForm.lines];
                      lines[idx] = { ...lines[idx], plannedQty: Number(e.target.value) };
                      setPlanForm({ ...planForm, lines });
                    }}
                    className="w-full px-2 py-1.5 border border-[#CBD5E1] rounded-lg font-mono bg-white"
                  />
                </div>
                <div className="col-span-1 text-right">
                  {planForm.lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setPlanForm({ ...planForm, lines: planForm.lines.filter((_, i) => i !== idx) })}
                      className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded cursor-pointer"
                      aria-label="Remove line"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <Button type="submit" variant="primary" className="w-full">Create Draft Plan</Button>
        </form>
      </Modal>

      <Modal open={Boolean(editPlan)} title="Edit Draft Demand Plan" onClose={() => setEditPlan(null)}>
        {editPlan && (
          <form onSubmit={handleSaveEditPlan} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Plan Name</label>
                <input type="text" required value={editPlan.plan_name} onChange={(e) => setEditPlan({ ...editPlan, plan_name: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Period Code</label>
                <input type="text" required value={editPlan.period_code} onChange={(e) => setEditPlan({ ...editPlan, period_code: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold">Model Lines</label>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setEditPlan({
                      ...editPlan,
                      lines: [...(editPlan.lines || []), { modelId: master?.models?.[0]?.model_id || 'MOD-001', forecastQty: 20, dealerOrderQty: 0, plannedQty: 20 }],
                    })
                  }
                >
                  <Plus className="w-3 h-3" /> Add Line
                </Button>
              </div>
              {(editPlan.lines || []).map((line: any, idx: number) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-end p-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                  <div className="col-span-5">
                    <select
                      value={line.modelId}
                      onChange={(e) => {
                        const lines = [...editPlan.lines];
                        lines[idx] = { ...lines[idx], modelId: e.target.value };
                        setEditPlan({ ...editPlan, lines });
                      }}
                      className="w-full px-2 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                    >
                      {(master?.models || []).map((m: any) => <option key={m.model_id} value={m.model_id}>{m.model_code}</option>)}
                    </select>
                  </div>
                  <div className="col-span-3">
                    <input
                      type="number"
                      min={0}
                      required
                      value={line.forecastQty}
                      onChange={(e) => {
                        const lines = [...editPlan.lines];
                        lines[idx] = { ...lines[idx], forecastQty: Number(e.target.value) };
                        setEditPlan({ ...editPlan, lines });
                      }}
                      className="w-full px-2 py-1.5 border border-[#CBD5E1] rounded-lg font-mono bg-white"
                    />
                  </div>
                  <div className="col-span-3">
                    <input
                      type="number"
                      min={1}
                      required
                      value={line.plannedQty}
                      onChange={(e) => {
                        const lines = [...editPlan.lines];
                        lines[idx] = { ...lines[idx], plannedQty: Number(e.target.value) };
                        setEditPlan({ ...editPlan, lines });
                      }}
                      className="w-full px-2 py-1.5 border border-[#CBD5E1] rounded-lg font-mono bg-white"
                    />
                  </div>
                  <div className="col-span-1 text-right">
                    {editPlan.lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setEditPlan({ ...editPlan, lines: editPlan.lines.filter((_: any, i: number) => i !== idx) })}
                        className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <Button type="submit" variant="primary" className="w-full">Save Draft Changes</Button>
          </form>
        )}
      </Modal>

      <Modal open={orderModalOpen} title="Create Dealer Order" onClose={() => setOrderModalOpen(false)}>
        <form onSubmit={handleCreateOrder} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Dealer</label>
            <select value={orderForm.dealerId} onChange={(e) => setOrderForm({ ...orderForm, dealerId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
              {(master?.dealers || []).map((d: any) => <option key={d.dealer_id} value={d.dealer_id}>{d.dealer_name}</option>)}
            </select>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold">Vehicle Lines ({orderForm.lines.length})</label>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  setOrderForm({
                    ...orderForm,
                    lines: [...orderForm.lines, { modelId: master?.models?.[1]?.model_id || 'MOD-001', quantity: 5 }],
                  })
                }
              >
                <Plus className="w-3 h-3" /> Add Model
              </Button>
            </div>
            {orderForm.lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center p-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                <div className="col-span-7">
                  <select
                    value={line.modelId}
                    onChange={(e) => {
                      const lines = [...orderForm.lines];
                      lines[idx] = { ...lines[idx], modelId: e.target.value };
                      setOrderForm({ ...orderForm, lines });
                    }}
                    className="w-full px-2 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {(master?.models || []).map((m: any) => <option key={m.model_id} value={m.model_id}>{m.model_code}</option>)}
                  </select>
                </div>
                <div className="col-span-4">
                  <input
                    type="number"
                    min={1}
                    required
                    value={line.quantity}
                    onChange={(e) => {
                      const lines = [...orderForm.lines];
                      lines[idx] = { ...lines[idx], quantity: Number(e.target.value) };
                      setOrderForm({ ...orderForm, lines });
                    }}
                    className="w-full px-2 py-1.5 border border-[#CBD5E1] rounded-lg font-mono bg-white"
                  />
                </div>
                <div className="col-span-1 text-right">
                  {orderForm.lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setOrderForm({ ...orderForm, lines: orderForm.lines.filter((_, i) => i !== idx) })}
                      className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Period</label>
              <input type="text" required value={orderForm.requestedPeriod} onChange={(e) => setOrderForm({ ...orderForm, requestedPeriod: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Requested Date</label>
              <input type="date" required value={orderForm.requestedDate} onChange={(e) => setOrderForm({ ...orderForm, requestedDate: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Notes</label>
            <input type="text" value={orderForm.notes} onChange={(e) => setOrderForm({ ...orderForm, notes: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
          </div>
          <label className="flex items-center gap-2 text-[#475569]">
            <input type="checkbox" checked={orderForm.submitImmediately} onChange={(e) => setOrderForm({ ...orderForm, submitImmediately: e.target.checked })} />
            <span>Submit immediately for approval (uncheck to save as Draft)</span>
          </label>
          <Button type="submit" variant="primary" className="w-full">
            {orderForm.submitImmediately ? 'Submit Dealer Order' : 'Save Draft Order'}
          </Button>
        </form>
      </Modal>

      <Modal open={Boolean(editOrder)} title={`Edit Draft Order · ${editOrder?.order_number || ''}`} onClose={() => setEditOrder(null)}>
        {editOrder && (
          <form onSubmit={handleSaveEditOrder} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Requested Period</label>
                <input type="text" required value={editOrder.requested_period} onChange={(e) => setEditOrder({ ...editOrder, requested_period: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Requested Date</label>
                <input type="date" required value={editOrder.requested_date} onChange={(e) => setEditOrder({ ...editOrder, requested_date: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold">Vehicle Lines</label>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setEditOrder({
                      ...editOrder,
                      lines: [...(editOrder.lines || []), { modelId: master?.models?.[0]?.model_id || 'MOD-001', quantity: 5 }],
                    })
                  }
                >
                  <Plus className="w-3 h-3" /> Add Model
                </Button>
              </div>
              {(editOrder.lines || []).map((line: any, idx: number) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center p-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                  <div className="col-span-7">
                    <select
                      value={line.modelId}
                      onChange={(e) => {
                        const lines = [...editOrder.lines];
                        lines[idx] = { ...lines[idx], modelId: e.target.value };
                        setEditOrder({ ...editOrder, lines });
                      }}
                      className="w-full px-2 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                    >
                      {(master?.models || []).map((m: any) => <option key={m.model_id} value={m.model_id}>{m.model_code}</option>)}
                    </select>
                  </div>
                  <div className="col-span-4">
                    <input
                      type="number"
                      min={1}
                      required
                      value={line.quantity}
                      onChange={(e) => {
                        const lines = [...editOrder.lines];
                        lines[idx] = { ...lines[idx], quantity: Number(e.target.value) };
                        setEditOrder({ ...editOrder, lines });
                      }}
                      className="w-full px-2 py-1.5 border border-[#CBD5E1] rounded-lg font-mono bg-white"
                    />
                  </div>
                  <div className="col-span-1 text-right">
                    {editOrder.lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setEditOrder({ ...editOrder, lines: editOrder.lines.filter((_: any, i: number) => i !== idx) })}
                        className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div>
              <label className="block font-semibold mb-1">Notes</label>
              <input type="text" value={editOrder.notes || ''} onChange={(e) => setEditOrder({ ...editOrder, notes: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
            </div>
            <Button type="submit" variant="primary" className="w-full">Save Draft Order</Button>
          </form>
        )}
      </Modal>

      <Modal open={Boolean(commentModal)} title={commentModal?.title || 'Provide Reason'} onClose={() => setCommentModal(null)}>
        <form onSubmit={handleCommentSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Reason / Comment</label>
            <textarea
              rows={3}
              required
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Document reason for this transition..."
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <Button type="submit" variant="primary" className="w-full">Confirm Action</Button>
        </form>
      </Modal>

      <TraceabilityModal target={traceTarget} onClose={() => setTraceTarget(null)} />
    </div>
  );
}
