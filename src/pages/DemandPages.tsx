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
import { CheckCircle2, Play, Plus, Rocket, Send } from 'lucide-react';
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

export function DemandForecastsPage() {
  const { hasPermission } = useAuth();
  const [runs, setRuns] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [form, setForm] = useState({ metricGroup: 'SALES', regionCode: 'GLOBAL', horizon: 6, method: 'SEASONAL_NAIVE', windowSize: 3 });
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [running, setRunning] = useState(false);

  const load = () => {
    apiFetch<any[]>('/demand/forecasts').then((list) => {
      setRuns(list);
      if (list.length > 0 && !selected) {
        apiFetch(`/demand/forecasts/${list[0].forecast_run_id}`).then(setSelected).catch(() => {});
      }
    });
  };

  useEffect(() => {
    load();
  }, []);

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

export function DemandPlansAndOrdersPage({ detailPlanId }: { detailPlanId?: string }) {
  const { hasPermission } = useAuth();
  const [plans, setPlans] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [master, setMaster] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [planForm, setPlanForm] = useState({ planName: '', periodCode: '2026-12', regionId: 'REG_JP', modelId: 'MOD-001', forecastQty: 30, dealerOrderQty: 10, plannedQty: 40 });
  const [orderForm, setOrderForm] = useState({ dealerId: 'DLR-001', regionId: 'REG_JP', requestedPeriod: '2026-12', requestedDate: '2026-12-15', modelId: 'MOD-001', quantity: 10, notes: '' });

  const load = () => {
    apiFetch<any[]>('/demand/plans').then(setPlans).catch(() => {});
    apiFetch<any[]>('/demand/dealer-orders').then(setOrders).catch(() => {});
    apiFetch('/master-data').then(setMaster).catch(() => {});
    if (detailPlanId) {
      apiFetch(`/demand/plans/${detailPlanId}`).then(setDetail).catch(() => {});
    }
  };

  useEffect(() => {
    load();
  }, [detailPlanId]);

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
          lines: [{ modelId: planForm.modelId, forecastQty: Number(planForm.forecastQty), dealerOrderQty: Number(planForm.dealerOrderQty), plannedQty: Number(planForm.plannedQty) }],
        },
      });
      setModalOpen(false);
      setPlanForm({ ...planForm, planName: '' });
      setMsg({ tone: 'success', text: 'Demand plan created in draft status.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to create demand plan.' });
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
          submitImmediately: true,
          lines: [{ modelId: orderForm.modelId, quantity: Number(orderForm.quantity) }],
        },
      });
      setOrderModalOpen(false);
      setMsg({ tone: 'success', text: 'Dealer order created and submitted for approval.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to create dealer order.' });
    }
  };

  const transitionPlan = async (id: string, action: string) => {
    setMsg(null);
    try {
      await apiFetch(`/demand/plans/${id}/transition`, {
        method: 'POST',
        body: { action, comment: action === 'REVISE' ? 'Revised by Sales Planner' : undefined },
      });
      setMsg({ tone: 'success', text: `Demand plan updated (${formatDomainToken(action)}).` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Transition failed.' });
    }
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
        <Card title={`Demand Plan: ${detail.plan_number}`} subtitle={detail.plan_name} action={<StatusBadge status={detail.status} />}>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs mb-4">
            <div><span className="text-[#64748B]">Period:</span> <strong className="font-mono">{detail.period_code}</strong></div>
            <div><span className="text-[#64748B]">Approved By:</span> <strong>{detail.approved_by_name || 'Pending'}</strong></div>
            <div><span className="text-[#64748B]">Released By:</span> <strong>{detail.released_by_name || 'Not yet released'}</strong></div>
          </div>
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
                return (
                  <tr key={p.demand_plan_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 px-3 font-mono font-bold">
                      <Link to={`/app/demand/plans/${p.demand_plan_id}`} className="text-[#3979C9] hover:underline">{p.plan_number}</Link>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[#0F172A]">{p.plan_name}</div>
                      <div className="text-[11px] text-[#64748B]">{p.region_name}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums">{p.period_code}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">{total}</td>
                    <td className="py-2.5 px-3"><StatusBadge status={p.status} /></td>
                    <td className="py-2.5 px-3 text-right space-x-2">
                      {hasPermission('demand.write') && p.status === 'DRAFT' && (
                        <Button size="sm" variant="secondary" onClick={() => transitionPlan(p.demand_plan_id, 'SUBMIT')}>
                          <Send className="w-3 h-3" /> Submit
                        </Button>
                      )}
                      {hasPermission('demand.approve') && p.status === 'UNDER_REVIEW' && (
                        <Button size="sm" variant="primary" onClick={() => transitionPlan(p.demand_plan_id, 'APPROVE')}>
                          <CheckCircle2 className="w-3 h-3" /> Approve
                        </Button>
                      )}
                      {hasPermission('demand.release') && p.status === 'APPROVED' && (
                        <Button size="sm" variant="amber" onClick={() => transitionPlan(p.demand_plan_id, 'RELEASE_TO_PRODUCTION')}>
                          <Rocket className="w-3 h-3" /> Release to Production
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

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
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {orders.map((o) => (
                <tr key={o.dealer_order_id} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">{o.order_number}</td>
                  <td className="py-2.5 px-3">{o.dealer_name}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">{o.requested_period}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">
                    {(o.lines || []).map((l: any) => `${l.model_code}: ${l.quantity} (fulfilled ${l.fulfilled_qty})`).join(', ')}
                  </td>
                  <td className="py-2.5 px-3"><StatusBadge status={o.status} /></td>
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
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Vehicle Model</label>
              <select value={planForm.modelId} onChange={(e) => setPlanForm({ ...planForm, modelId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master?.models || []).map((m: any) => <option key={m.model_id} value={m.model_id}>{m.model_code} — {m.model_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Planned Quantity</label>
              <input type="number" min={1} required value={planForm.plannedQty} onChange={(e) => setPlanForm({ ...planForm, plannedQty: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
          </div>
          <Button type="submit" variant="primary" className="w-full">Create Draft Plan</Button>
        </form>
      </Modal>

      <Modal open={orderModalOpen} title="Create & Submit Dealer Order" onClose={() => setOrderModalOpen(false)}>
        <form onSubmit={handleCreateOrder} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Dealer</label>
            <select value={orderForm.dealerId} onChange={(e) => setOrderForm({ ...orderForm, dealerId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
              {(master?.dealers || []).map((d: any) => <option key={d.dealer_id} value={d.dealer_id}>{d.dealer_name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Vehicle Model</label>
              <select value={orderForm.modelId} onChange={(e) => setOrderForm({ ...orderForm, modelId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master?.models || []).map((m: any) => <option key={m.model_id} value={m.model_id}>{m.model_code}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Quantity</label>
              <input type="number" min={1} required value={orderForm.quantity} onChange={(e) => setOrderForm({ ...orderForm, quantity: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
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
          <Button type="submit" variant="primary" className="w-full">Submit Dealer Order</Button>
        </form>
      </Modal>
    </div>
  );
}
