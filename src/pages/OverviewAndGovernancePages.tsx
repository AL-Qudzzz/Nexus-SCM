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
  Check,
  Database,
  Download,
  Edit3,
  Eye,
  FileUp,
  GitBranch,
  KeyRound,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  XCircle,
} from 'lucide-react';
import { apiDownload, apiFetch, ApiError } from '../lib/api.ts';
import { useAuth } from '../lib/authContext.tsx';
import { formatDomainToken, formatStatusLabel } from '../lib/format.ts';
import { Link } from '../lib/router.tsx';
import {
  AlertBanner,
  Button,
  Card,
  EmptyState,
  KpiCard,
  LoadingState,
  Modal,
  PageHeader,
  ProvenanceBadge,
  StatusBadge,
} from '../components/ui/Primitives.tsx';
import { TraceabilityModal } from '../components/ui/EntityExtensions.tsx';

export function OverviewPage() {
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch('/overview').then(setData).catch((e) => setError(e.message));
  }, []);

  if (error) return <AlertBanner tone="error" message={error} />;
  if (!data) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Supply Chain Overview"
        subtitle={`Workspace for ${user?.displayName} · ${user?.roleName || user?.roleCode}`}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <KpiCard
          label="Monthly Global Sales"
          value={(data.kpis.latestGlobalSales?.value ?? 0).toLocaleString()}
          meta={`${data.kpis.latestGlobalSales?.period_code} · YoY ${data.kpis.latestGlobalSales?.yoy_rate}%`}
          provenance="REAL_PUBLIC"
          tone="blue"
        />
        <KpiCard
          label="Global Production"
          value={(data.kpis.latestGlobalProduction?.value ?? 0).toLocaleString()}
          meta={`${data.kpis.latestGlobalProduction?.period_code} · YoY ${data.kpis.latestGlobalProduction?.yoy_rate}%`}
          provenance="REAL_PUBLIC"
        />
        <KpiCard
          label="Pending Approvals"
          value={data.kpis.pendingApprovals}
          meta="Awaiting review"
          tone={data.kpis.pendingApprovals > 0 ? 'amber' : 'emerald'}
        />
        <KpiCard
          label="Stock Alerts"
          value={data.kpis.openStockAlerts}
          meta="Below reorder point"
          tone={data.kpis.openStockAlerts > 0 ? 'crimson' : 'emerald'}
        />
        <KpiCard
          label="Material Shortages"
          value={data.kpis.unlinkedMrpShortages}
          meta="Awaiting purchase request"
          tone={data.kpis.unlinkedMrpShortages > 0 ? 'crimson' : 'emerald'}
        />
        <KpiCard
          label="Active Shipments"
          value={data.kpis.activeShipments}
          meta="Ready or in transit"
          tone="blue"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card title="Attention Queue" subtitle="Pending approvals and active inventory alerts" className="lg:col-span-7">
          {data.attentionQueue.length === 0 ? (
            <EmptyState title="Queue is clear" description="All approvals and critical inventory alerts have been addressed." />
          ) : (
            <div className="divide-y divide-[#EEF2F6]">
              {data.attentionQueue.map((item: any) => (
                <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs font-semibold text-[#0F172A]">{item.reference}</span>
                      <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                      <StatusBadge status={item.status} />
                    </div>
                    <p className="text-xs text-[#64748B] mt-0.5">{formatDomainToken(item.type)}</p>
                  </div>
                  <Link to={item.targetRoute} className="text-xs font-semibold text-[#3979C9] hover:underline whitespace-nowrap">
                    Review →
                  </Link>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Recent Activity" subtitle="Latest logged state transitions and stock postings" className="lg:col-span-5">
          <div className="divide-y divide-[#EEF2F6]">
            {data.recentAudit.map((a: any) => (
              <div key={a.audit_id} className="py-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#0F172A]">{formatDomainToken(a.action)}</span>
                  <span className="text-[11px] text-[#64748B] font-mono tabular-nums">{a.occurred_at.slice(0, 16).replace('T', ' ')}</span>
                </div>
                <div className="text-[#475569] mt-0.5">
                  {a.actor_email} · {formatDomainToken(a.entity_type)} ({a.entity_id})
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

export function CentralApprovalsPage() {
  const { user, hasPermission } = useAuth();
  const [approvals, setApprovals] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [commentMap, setCommentMap] = useState<Record<string, string>>({});
  const [traceTarget, setTraceTarget] = useState<{ entityType: string; entityId: string; label?: string } | null>(null);

  const load = () => {
    setLoading(true);
    apiFetch<any[]>('/approvals')
      .then(setApprovals)
      .catch((e) => setMsg({ tone: 'error', text: e.message }))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleDecide = async (id: string, decision: 'APPROVED' | 'REJECTED' | 'REVISION_REQUESTED') => {
    setMsg(null);
    try {
      await apiFetch(`/approvals/${id}/decide`, {
        method: 'POST',
        body: { decision, comment: commentMap[id] || '' },
      });
      setMsg({ tone: 'success', text: `Approval ${id} marked ${formatStatusLabel(decision).toLowerCase()}.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Decision failed.' });
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Approvals"
        subtitle="Review submitted demand plans, purchase requests, purchase orders, and stock adjustments."
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <Card title="Approval Requests">
        {approvals.length === 0 ? (
          <EmptyState title="No approvals found" description="Submitted demand plans, purchase requests, orders, and stock adjustments appear here." />
        ) : (
          <div className="divide-y divide-[#EEF2F6]">
            {approvals.map((a) => {
              const isSelf = a.submitted_by === user?.userId;
              const canAct = a.status === 'PENDING' && hasPermission('approvals.decide', 'demand.approve', 'procurement.approve', 'production.approve', 'inventory.approve', 'logistics.approve');
              return (
                <div key={a.approval_id} className="py-4 first:pt-1 last:pb-1 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-mono font-bold text-sm text-[#0F172A]">{a.entity_number}</span>
                      <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                      <StatusBadge status={a.status} />
                      <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                      <span className="text-xs text-[#475569]">{formatDomainToken(a.entity_type)}</span>
                      <button
                        type="button"
                        onClick={() => setTraceTarget({ entityType: a.entity_type, entityId: a.entity_id, label: a.entity_number })}
                        className="text-[11px] font-semibold text-[#3979C9] hover:underline inline-flex items-center gap-1"
                      >
                        <GitBranch className="w-3 h-3" /> Trail
                      </button>
                    </div>
                    <p className="text-xs text-[#475569]">
                      Submitted by <strong className="text-[#0F172A]">{a.submitted_by_name || a.submitted_by}</strong> on {a.submitted_at.slice(0, 10)}
                      {a.comment ? ` · Note: "${a.comment}"` : ''}
                    </p>
                    {a.decided_by_name && (
                      <p className="text-xs text-[#64748B]">Decided by {a.decided_by_name} on {a.decided_at?.slice(0, 10)}</p>
                    )}
                  </div>

                  {canAct && (
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                      <input
                        type="text"
                        aria-label={`Decision comment for ${a.entity_number}`}
                        placeholder="Comment (required to reject)"
                        value={commentMap[a.approval_id] || ''}
                        onChange={(e) => setCommentMap({ ...commentMap, [a.approval_id]: e.target.value })}
                        className="w-full sm:w-56 lg:w-60 h-8 px-3 text-xs border border-[#CBD5E1] rounded-lg bg-white text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#3979C9]/20 focus:border-[#3979C9]"
                      />
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={isSelf}
                        className="h-8 flex-1 sm:flex-none"
                        onClick={() => handleDecide(a.approval_id, 'APPROVED')}
                      >
                        <Check className="w-3.5 h-3.5" /> {isSelf ? 'Self-Approval Blocked' : 'Approve'}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-8 flex-1 sm:flex-none"
                        onClick={() => handleDecide(a.approval_id, 'REVISION_REQUESTED')}
                      >
                        Request Revision
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        className="h-8 flex-1 sm:flex-none"
                        onClick={() => handleDecide(a.approval_id, 'REJECTED')}
                      >
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <TraceabilityModal target={traceTarget} onClose={() => setTraceTarget(null)} />
    </div>
  );
}

export function ReportsAndOicaPage({ focusSection }: { focusSection?: string }) {
  const { hasPermission } = useAuth();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch('/reports/executive').then(setData).catch((e) => setError(e.message));
  }, []);

  if (error) return <AlertBanner tone="error" message={error} />;
  if (!data) return <LoadingState />;

  const monthlyMap = new Map<string, any>();
  for (const row of data.toyotaMonthly) {
    const entry = monthlyMap.get(row.period_code) || { period: row.period_code };
    entry[row.measure_group] = row.value;
    monthlyMap.set(row.period_code, entry);
  }
  const monthlyChartData = Array.from(monthlyMap.values()).slice(-18);

  const annualMap = new Map<string, any>();
  for (const row of data.toyotaAnnual) {
    const entry = annualMap.get(row.period_code) || { period: row.period_code };
    entry[row.measure_group] = row.value;
    annualMap.set(row.period_code, entry);
  }
  const annualChartData = Array.from(annualMap.values());

  return (
    <div className="space-y-6">
      <PageHeader
        title="Executive Reports & Benchmarks"
        subtitle={
          focusSection
            ? `Focused report view: ${formatDomainToken(focusSection)} · Public Toyota disclosures displayed separately from global benchmarks.`
            : 'Toyota public disclosures displayed separately from global automotive industry benchmarks.'
        }
        actions={
          hasPermission('reports.export') && (
            <div className="flex items-center gap-2 flex-wrap">
              <Button size="sm" variant="secondary" onClick={() => apiDownload('/reports/export?dataset=public_sales&format=csv', 'toyota_public_sales.csv')}>
                <Download className="w-3.5 h-3.5" /> Export Toyota Sales CSV
              </Button>
              <Button size="sm" variant="secondary" onClick={() => apiDownload('/reports/export?dataset=oica_benchmark&format=csv', 'industry_benchmark.csv')}>
                <Download className="w-3.5 h-3.5" /> Export Benchmark CSV
              </Button>
              <Button size="sm" variant="secondary" onClick={() => apiDownload('/reports/export?dataset=inventory_ledger&format=json', 'inventory_ledger.json')}>
                <Download className="w-3.5 h-3.5" /> Export Ledger JSON
              </Button>
            </div>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-2 text-xs">
        {[
          { key: 'all', label: 'Executive Summary', to: '/app/reports' },
          { key: 'demand', label: 'Demand', to: '/app/reports/demand' },
          { key: 'procurement', label: 'Procurement', to: '/app/reports/procurement' },
          { key: 'production', label: 'Production', to: '/app/reports/production' },
          { key: 'inventory', label: 'Inventory', to: '/app/reports/inventory' },
          { key: 'logistics', label: 'Logistics', to: '/app/reports/logistics' },
          { key: 'traceability', label: 'Traceability', to: '/app/reports/traceability' },
          { key: 'industry-benchmark', label: 'Industry Benchmarks', to: '/app/reports/industry-benchmark' },
        ].map((tab) => {
          const isCurrent = (focusSection || 'all') === tab.key;
          return (
            <Link
              key={tab.key}
              to={tab.to}
              className={`px-3 py-1.5 rounded-lg border font-medium transition-colors ${
                isCurrent
                  ? 'bg-[#3979C9] text-white border-[#3979C9]'
                  : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#F8FAFC]'
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card title="Toyota Global Monthly Actuals" subtitle="Last 18 months · Separate from 2017–2023 annual disclosures" provenance="REAL_PUBLIC">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlyChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `${Math.round(v / 1_000)}k` : String(v))} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="SALES" name="Global Sales" stroke="#3979C9" strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="PRODUCTION" name="Global Production" stroke="#0F172A" strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="ELECTRIFIED_SALES" name="Electrified" stroke="#15803D" strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Toyota Annual Actuals (2017–2023)" subtitle="Historical annual series · Regional reporting updated in 2022" provenance="REAL_PUBLIC">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={annualChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `${Math.round(v / 1_000)}k` : String(v))} />
                <Tooltip />
                <Legend />
                <Bar dataKey="SALES" name="Annual Sales" fill="#3979C9" isAnimationActive={false} />
                <Bar dataKey="PRODUCTION" name="Annual Production" fill="#E8B63E" isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Card
        title="Global Automotive Production Benchmarks"
        subtitle="External market reference kept separate from Toyota actuals and daily operations."
        provenance="INDUSTRY_CONTEXT"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Country / Region</th>
                <th className="py-2.5 px-3 font-semibold">Category</th>
                <th className="py-2.5 px-3 font-semibold">Period</th>
                <th className="py-2.5 px-3 font-semibold text-right">Volume (Vehicles)</th>
                <th className="py-2.5 px-3 font-semibold text-right">YoY Variation</th>
                <th className="py-2.5 px-3 font-semibold">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {data.oicaBenchmarks.map((row: any) => (
                <tr key={row.benchmark_id} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-3 font-medium text-[#0F172A]">{row.country_or_region}</td>
                  <td className="py-2.5 px-3 text-[#475569]">{row.vehicle_category}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">{row.period_label}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{Number(row.ytd_value).toLocaleString()}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{row.variation_pct !== null ? `${row.variation_pct}%` : '—'}</td>
                  <td className="py-2.5 px-3"><ProvenanceBadge status={row.data_status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export function DataGovernancePage({ initialSection, detailBatchId }: { initialSection?: string; detailBatchId?: string }) {
  const { hasPermission } = useAuth();
  const [gov, setGov] = useState<any>(null);
  const [jobs, setJobs] = useState<any[]>([]);
  const [lineageData, setLineageData] = useState<any>(null);
  const [lineageFilter, setLineageFilter] = useState({ entityType: '', sourceDocumentCode: '' });
  const [file, setFile] = useState<File | null>(null);
  const [sourceType, setSourceType] = useState('TOYOTA_MONTHLY_RESULTS');
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [batchDetail, setBatchDetail] = useState<any>(null);
  const [reconNotes, setReconNotes] = useState<Record<string, string>>({});

  const [showNewParam, setShowNewParam] = useState(false);
  const [newParam, setNewParam] = useState({
    parameterCode: '',
    parameterName: '',
    category: 'OPERATIONS',
    valueText: '',
    numericValue: '',
    unit: 'units',
    marketScope: 'GLOBAL',
    validFrom: '2026-10-01',
    sourceReference: 'Internal Governance Catalog',
    limitationNote: '',
    dataStatus: 'SYNTHETIC',
  });
  const [editingParam, setEditingParam] = useState<any>(null);

  const loadLineage = (filters = lineageFilter) => {
    const params = new URLSearchParams();
    if (filters.entityType) params.set('entity_type', filters.entityType);
    if (filters.sourceDocumentCode) params.set('source_document_code', filters.sourceDocumentCode);
    const qs = params.toString();
    apiFetch(`/data/lineage${qs ? `?${qs}` : ''}`).then(setLineageData).catch(() => {});
  };

  const load = () => {
    apiFetch('/data/governance').then(setGov).catch((e) => setMsg({ tone: 'error', text: e.message }));
    apiFetch<any[]>('/jobs').then(setJobs).catch(() => {});
    loadLineage();
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (detailBatchId) {
      apiFetch(`/data/imports/${detailBatchId}`).then(setBatchDetail).catch(() => {});
    }
  }, [detailBatchId]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setMsg(null);
    try {
      const form = new FormData();
      form.append('sourceType', sourceType);
      form.append('file', file);
      const batch = await apiFetch<any>('/data/imports', { method: 'POST', body: form });
      setMsg({ tone: 'success', text: `Staged batch ${batch.batch_id} (${batch.row_count} rows). Validate and publish below.` });
      setFile(null);
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Upload failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleValidate = async (batchId: string) => {
    try {
      const res = await apiFetch<any>(`/data/imports/${batchId}/validate`, { method: 'POST' });
      setMsg({
        tone: 'success',
        text: `Validated ${batchId}: ${res.result.accepted_count} accepted, ${res.result.rejected_count} rejected, ${res.result.duplicate_count} duplicate skipped.`,
      });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Validation failed.' });
    }
  };

  const handlePublish = async (batchId: string) => {
    try {
      await apiFetch(`/data/imports/${batchId}/publish`, { method: 'POST' });
      setMsg({ tone: 'success', text: `Published batch ${batchId} with lineage tracking.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Publish failed.' });
    }
  };

  const inspectBatch = async (batchId: string) => {
    try {
      const detail = await apiFetch(`/data/imports/${batchId}`);
      setBatchDetail(detail);
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to load batch details.' });
    }
  };

  const handleResolveIssue = async (issueId: string) => {
    try {
      await apiFetch(`/data/quality-issues/${issueId}/resolve`, {
        method: 'POST',
        body: { status: 'ACCEPTED_EXCEPTION', note: 'Reviewed by Data Steward' },
      });
      load();
      if (batchDetail) inspectBatch(batchDetail.batch_id);
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to resolve issue.' });
    }
  };

  const handleDecideReconciliation = async (reconciliationId: string, selectedSnapshot: 'PRIMARY' | 'INCOMING') => {
    const decisionNote = (reconNotes[reconciliationId] || '').trim();
    if (!decisionNote) {
      setMsg({ tone: 'error', text: 'Enter a decision note before confirming snapshot reconciliation.' });
      return;
    }
    try {
      await apiFetch(`/data/reconciliations/${reconciliationId}/decide`, {
        method: 'POST',
        body: { selectedSnapshot, decisionNote },
      });
      setMsg({ tone: 'success', text: `Reconciliation ${reconciliationId} set to ${selectedSnapshot}.` });
      load();
      if (batchDetail) inspectBatch(batchDetail.batch_id);
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Reconciliation decision failed.' });
    }
  };

  const handleCreateParam = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/data/parameters', {
        method: 'POST',
        body: {
          ...newParam,
          numericValue: newParam.numericValue ? Number(newParam.numericValue) : null,
        },
      });
      setShowNewParam(false);
      setNewParam({
        parameterCode: '',
        parameterName: '',
        category: 'OPERATIONS',
        valueText: '',
        numericValue: '',
        unit: 'units',
        marketScope: 'GLOBAL',
        validFrom: '2026-10-01',
        sourceReference: 'Internal Governance Catalog',
        limitationNote: '',
        dataStatus: 'SYNTHETIC',
      });
      setMsg({ tone: 'success', text: 'Parameter version created.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to create parameter.' });
    }
  };

  const handleUpdateParam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingParam) return;
    try {
      await apiFetch(`/data/parameters/${editingParam.parameter_id}`, {
        method: 'PATCH',
        body: {
          valueText: editingParam.value_text,
          numericValue: editingParam.numeric_value === '' || editingParam.numeric_value === null ? null : Number(editingParam.numeric_value),
          unit: editingParam.unit,
          limitationNote: editingParam.limitation_note,
        },
      });
      setEditingParam(null);
      setMsg({ tone: 'success', text: 'Parameter updated (new version activated).' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to update parameter.' });
    }
  };

  const handleDeactivateParam = async (paramId: string) => {
    try {
      await apiFetch(`/data/parameters/${paramId}`, {
        method: 'PATCH',
        body: { isActive: false },
      });
      setMsg({ tone: 'success', text: 'Parameter deactivated.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to deactivate parameter.' });
    }
  };

  const handleRetryJob = async (jobId: string) => {
    try {
      await apiFetch(`/jobs/${jobId}/retry`, { method: 'POST' });
      setMsg({ tone: 'success', text: `Job ${jobId} queued for retry.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Retry failed.' });
    }
  };

  if (!gov) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data Imports & Governance"
        subtitle="Stage, validate, reconcile, and publish datasets while isolating reference defaults."
      />
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {[
          { key: 'sources', label: 'All Governance & Sources', to: '/app/data/sources' },
          { key: 'imports', label: 'Import Batches', to: '/app/data/imports' },
          { key: 'quality', label: 'Quality & Reconciliation', to: '/app/data/quality' },
          { key: 'lineage', label: 'Data Lineage', to: '/app/data/lineage' },
          { key: 'parameters', label: 'Reference Parameters', to: '/app/data/parameters' },
        ].map((tab) => {
          const isCurrent = (initialSection || 'sources') === tab.key;
          return (
            <Link
              key={tab.key}
              to={tab.to}
              className={`px-3 py-1.5 rounded-lg border font-medium transition-colors ${
                isCurrent
                  ? 'bg-[#3979C9] text-white border-[#3979C9]'
                  : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#F8FAFC]'
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      {hasPermission('data.write') && (
        <Card title="Import Workbook (.xlsx / .csv)" subtitle="Staged rows are validated in a background worker before publishing.">
          <form onSubmit={handleUpload} className="flex flex-wrap items-end gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Dataset Type</label>
              <select
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value)}
                className="px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg bg-white"
              >
                <option value="TOYOTA_MONTHLY_RESULTS">Toyota Supply Disclosures (Public)</option>
                <option value="OICA_BENCHMARK">Global Automotive Benchmarks (Industry)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Spreadsheet File</label>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="text-xs"
                required
              />
            </div>
            <Button type="submit" variant="primary" disabled={busy || !file}>
              <FileUp className="w-4 h-4" /> {busy ? 'Staging...' : 'Stage Import Batch'}
            </Button>
          </form>
        </Card>
      )}

      <Card title="Import Batches & Worker History">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Batch ID</th>
                <th className="py-2.5 px-3 font-semibold">File</th>
                <th className="py-2.5 px-3 font-semibold">Dataset</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold text-right">Rows (Acc/Rej/Dup)</th>
                <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {gov.importBatches.map((b: any) => (
                <tr key={b.batch_id} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-3 font-mono font-semibold text-[#0F172A]">{b.batch_id}</td>
                  <td className="py-2.5 px-3">{b.file_name}</td>
                  <td className="py-2.5 px-3 text-[#475569]">{formatDomainToken(b.source_type)}</td>
                  <td className="py-2.5 px-3"><StatusBadge status={b.status} /></td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {b.row_count} ({b.accepted_count}/{b.rejected_count}/{b.duplicate_count})
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Button size="sm" variant="secondary" onClick={() => inspectBatch(b.batch_id)}>
                        <Eye className="w-3 h-3" /> Inspect
                      </Button>
                      {hasPermission('data.write') && b.status === 'STAGED' && (
                        <Button size="sm" variant="secondary" onClick={() => handleValidate(b.batch_id)}>
                          <Play className="w-3 h-3" /> Validate
                        </Button>
                      )}
                      {hasPermission('data.write') && b.status === 'VALIDATED' && (
                        <Button size="sm" variant="primary" onClick={() => handlePublish(b.batch_id)}>
                          Publish
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {(gov.reconciliations || []).length > 0 && (
        <Card title="Snapshot Overlap Reconciliations" subtitle="Resolve overlapping source facts detected during batch validation.">
          <div className="space-y-3">
            {gov.reconciliations.map((rec: any) => (
              <div key={rec.reconciliation_id} className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-[#0F172A]">{rec.natural_key}</span>
                    <StatusBadge status={rec.selected_snapshot || 'INCOMING'} />
                    <span className="text-[#64748B]">Batch {rec.batch_id} vs {rec.comparison_snapshot_code}</span>
                  </div>
                  <div className="font-mono tabular-nums text-[#475569] mt-1">
                    Primary: {rec.primary_value} · Incoming: {rec.comparison_value} · Variance: {rec.variance}
                  </div>
                  {rec.decision_note && <div className="text-[#475569] mt-0.5">Note: {rec.decision_note}</div>}
                </div>
                {hasPermission('data.write') && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      placeholder="Decision note..."
                      value={reconNotes[rec.reconciliation_id] || ''}
                      onChange={(e) => setReconNotes({ ...reconNotes, [rec.reconciliation_id]: e.target.value })}
                      className="px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white w-48"
                    />
                    <Button size="sm" variant="secondary" onClick={() => handleDecideReconciliation(rec.reconciliation_id, 'PRIMARY')}>
                      Keep Primary
                    </Button>
                    <Button size="sm" variant="primary" onClick={() => handleDecideReconciliation(rec.reconciliation_id, 'INCOMING')}>
                      Use Incoming
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {gov.qualityIssues.length > 0 && (
        <Card title="Data Quality Issues">
          <div className="divide-y divide-[#EEF2F6]">
            {gov.qualityIssues.map((q: any) => (
              <div key={q.issue_id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div>
                  <span className="font-mono font-semibold">{q.row_reference}</span> · <span className="text-[#991B1B]">{q.message}</span>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge status={q.resolution_status} />
                  {hasPermission('data.write') && q.resolution_status === 'OPEN' && (
                    <Button size="sm" variant="secondary" onClick={() => handleResolveIssue(q.issue_id)}>Accept Exception</Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card
        title="Data Lineage Inspector"
        subtitle="End-to-end provenance tracing from published source documents through operational plans."
        action={
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={lineageFilter.entityType}
              onChange={(e) => {
                const next = { ...lineageFilter, entityType: e.target.value };
                setLineageFilter(next);
                loadLineage(next);
              }}
              className="px-2.5 py-1 border border-[#CBD5E1] rounded-lg bg-white"
            >
              <option value="">All Entity Types</option>
              <option value="PUBLIC_SUPPLY_FACT">Public Supply Fact</option>
              <option value="OICA_BENCHMARK">OICA Benchmark</option>
            </select>
            <input
              type="text"
              placeholder="Source doc (e.g. TS202609)"
              value={lineageFilter.sourceDocumentCode}
              onChange={(e) => setLineageFilter({ ...lineageFilter, sourceDocumentCode: e.target.value })}
              className="px-2.5 py-1 border border-[#CBD5E1] rounded-lg w-40 bg-white"
            />
            <Button size="sm" variant="secondary" onClick={() => loadLineage()}>
              <Search className="w-3 h-3" /> Filter
            </Button>
          </div>
        }
      >
        {lineageData && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                <div className="text-[#64748B]">Downstream Forecast Runs</div>
                <div className="font-mono font-bold text-base text-[#0F172A] mt-0.5">{lineageData.downstream.forecastRunsCount}</div>
              </div>
              <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                <div className="text-[#64748B]">Downstream Demand Plans</div>
                <div className="font-mono font-bold text-base text-[#0F172A] mt-0.5">{lineageData.downstream.demandPlansCount}</div>
              </div>
              <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                <div className="text-[#64748B]">Downstream Production Plans</div>
                <div className="font-mono font-bold text-base text-[#0F172A] mt-0.5">{lineageData.downstream.productionPlansCount}</div>
              </div>
            </div>
            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0] sticky top-0">
                  <tr>
                    <th className="py-2 px-3 font-semibold">Entity</th>
                    <th className="py-2 px-3 font-semibold">Source Doc</th>
                    <th className="py-2 px-3 font-semibold">File / Sheet / Row</th>
                    <th className="py-2 px-3 font-semibold">Period</th>
                    <th className="py-2 px-3 font-semibold">Provenance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {(lineageData.records || []).slice(0, 50).map((r: any) => (
                    <tr key={r.lineage_id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2 px-3 font-mono">{formatDomainToken(r.entity_type)} ({r.entity_id})</td>
                      <td className="py-2 px-3 font-mono font-semibold text-[#0F172A]">{r.source_document_code}</td>
                      <td className="py-2 px-3 text-[#475569]">{r.source_file} · {r.source_sheet_or_page} · {r.source_row_reference}</td>
                      <td className="py-2 px-3 font-mono">{r.source_period}</td>
                      <td className="py-2 px-3"><ProvenanceBadge status={r.data_status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>

      <Card
        title="Reference Logistics Parameters"
        provenance="CASE_REFERENCE"
        action={
          hasPermission('data.write') && (
            <Button size="sm" variant="primary" onClick={() => setShowNewParam(true)}>
              <Plus className="w-3.5 h-3.5" /> Add Parameter
            </Button>
          )
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Code</th>
                <th className="py-2.5 px-3 font-semibold">Parameter</th>
                <th className="py-2.5 px-3 font-semibold">Value</th>
                <th className="py-2.5 px-3 font-semibold">Scope</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold">Note</th>
                {hasPermission('data.write') && <th className="py-2.5 px-3 font-semibold text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {gov.parameters.map((p: any) => (
                <tr key={p.parameter_id} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-3 font-mono font-semibold">
                    {p.parameter_code} <span className="text-[#64748B]">v{p.version}</span>
                  </td>
                  <td className="py-2.5 px-3 font-medium text-[#0F172A]">{p.parameter_name}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">{p.value_text}</td>
                  <td className="py-2.5 px-3">{p.market_scope}</td>
                  <td className="py-2.5 px-3"><StatusBadge status={p.is_active ? 'ACTIVE' : 'INACTIVE'} /></td>
                  <td className="py-2.5 px-3 text-[#64748B]">{p.limitation_note}</td>
                  {hasPermission('data.write') && (
                    <td className="py-2.5 px-3 text-right">
                      {p.is_active === 1 && (
                        <div className="inline-flex items-center gap-1.5">
                          <Button size="sm" variant="secondary" onClick={() => setEditingParam({ ...p })}>
                            <Edit3 className="w-3 h-3" /> Edit
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => handleDeactivateParam(p.parameter_id)}>
                            Deactivate
                          </Button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Background Jobs Monitor" subtitle="Async workbook validation, forecast, and MRP runs.">
        {jobs.length === 0 ? (
          <EmptyState title="No background jobs" description="Long-running import validation and computation jobs appear here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2 px-3 font-semibold">Job ID</th>
                  <th className="py-2 px-3 font-semibold">Type</th>
                  <th className="py-2 px-3 font-semibold">Reference</th>
                  <th className="py-2 px-3 font-semibold">Status</th>
                  <th className="py-2 px-3 font-semibold text-right">Progress</th>
                  <th className="py-2 px-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {jobs.map((j) => (
                  <tr key={j.job_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2 px-3 font-mono font-semibold text-[#0F172A]">{j.job_id}</td>
                    <td className="py-2 px-3">{formatDomainToken(j.job_type)}</td>
                    <td className="py-2 px-3 font-mono text-[#475569]">{j.request_ref || '—'}</td>
                    <td className="py-2 px-3"><StatusBadge status={j.status} /></td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{j.progress_pct ?? 0}%</td>
                    <td className="py-2 px-3 text-right">
                      {j.status === 'FAILED' && hasPermission('admin.users', 'data.write') && (
                        <Button size="sm" variant="secondary" onClick={() => handleRetryJob(j.job_id)}>
                          <RotateCcw className="w-3 h-3" /> Retry
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={Boolean(batchDetail)} title={`Import Batch Inspector · ${batchDetail?.batch_id || ''}`} onClose={() => setBatchDetail(null)}>
        {batchDetail && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-3 p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
              <span className="font-semibold text-[#0F172A]">{batchDetail.file_name}</span>
              <StatusBadge status={batchDetail.status} />
              <span className="font-mono text-[#475569]">
                Accepted {batchDetail.accepted_count} · Rejected {batchDetail.rejected_count} · Duplicate {batchDetail.duplicate_count}
              </span>
            </div>

            <div>
              <div className="font-semibold text-[#0F172A] mb-1.5">Staged Rows ({(batchDetail.rows || []).length})</div>
              <div className="overflow-x-auto max-h-52 overflow-y-auto border border-[#E2E8F0] rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0] sticky top-0">
                    <tr>
                      <th className="py-2 px-2.5 font-semibold">Row</th>
                      <th className="py-2 px-2.5 font-semibold">Sheet</th>
                      <th className="py-2 px-2.5 font-semibold">Validation</th>
                      <th className="py-2 px-2.5 font-semibold">Normalized / Raw</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {(batchDetail.rows || []).map((r: any) => (
                      <tr key={r.import_row_id}>
                        <td className="py-1.5 px-2.5 font-mono">{r.source_row}</td>
                        <td className="py-1.5 px-2.5">{r.sheet_name}</td>
                        <td className="py-1.5 px-2.5"><StatusBadge status={r.validation_status} /></td>
                        <td className="py-1.5 px-2.5 font-mono text-[11px] text-[#475569] truncate max-w-xs">
                          {r.normalized_payload_json || r.raw_payload_json}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {(batchDetail.issues || []).length > 0 && (
              <div>
                <div className="font-semibold text-[#0F172A] mb-1.5">Batch Quality Issues ({batchDetail.issues.length})</div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {batchDetail.issues.map((q: any) => (
                    <div key={q.issue_id} className="p-2 bg-[#FEF2F2] border border-[#FECACA] rounded flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-semibold">{q.row_reference}</span> · <span className="text-[#991B1B]">{q.message}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <StatusBadge status={q.resolution_status} />
                        {hasPermission('data.write') && q.resolution_status === 'OPEN' && (
                          <Button size="sm" variant="secondary" onClick={() => handleResolveIssue(q.issue_id)}>Accept</Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(batchDetail.reconciliations || []).length > 0 && (
              <div>
                <div className="font-semibold text-[#0F172A] mb-1.5">Snapshot Reconciliations ({batchDetail.reconciliations.length})</div>
                <div className="space-y-2">
                  {batchDetail.reconciliations.map((rec: any) => (
                    <div key={rec.reconciliation_id} className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-[#0F172A]">{rec.natural_key}</span>
                        <StatusBadge status={rec.selected_snapshot || 'INCOMING'} />
                      </div>
                      <div className="font-mono text-[11px] text-[#475569]">
                        Primary ({rec.comparison_snapshot_code}): {rec.primary_value} · Incoming: {rec.comparison_value} · Variance: {rec.variance}
                      </div>
                      {hasPermission('data.write') && (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            placeholder="Decision note..."
                            value={reconNotes[rec.reconciliation_id] || ''}
                            onChange={(e) => setReconNotes({ ...reconNotes, [rec.reconciliation_id]: e.target.value })}
                            className="px-2 py-1 border border-[#CBD5E1] rounded bg-white flex-1"
                          />
                          <Button size="sm" variant="secondary" onClick={() => handleDecideReconciliation(rec.reconciliation_id, 'PRIMARY')}>Primary</Button>
                          <Button size="sm" variant="primary" onClick={() => handleDecideReconciliation(rec.reconciliation_id, 'INCOMING')}>Incoming</Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal open={showNewParam} title="Add Reference / Operational Parameter" onClose={() => setShowNewParam(false)}>
        <form onSubmit={handleCreateParam} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Parameter Code</label>
              <input type="text" required value={newParam.parameterCode} onChange={(e) => setNewParam({ ...newParam, parameterCode: e.target.value })} placeholder="LOG_BUFFER_DAYS" className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Parameter Name</label>
              <input type="text" required value={newParam.parameterName} onChange={(e) => setNewParam({ ...newParam, parameterName: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Value Text</label>
              <input type="text" required value={newParam.valueText} onChange={(e) => setNewParam({ ...newParam, valueText: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Numeric Value</label>
              <input type="number" step="any" value={newParam.numericValue} onChange={(e) => setNewParam({ ...newParam, numericValue: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Unit</label>
              <input type="text" required value={newParam.unit} onChange={(e) => setNewParam({ ...newParam, unit: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Market Scope</label>
              <input type="text" required value={newParam.marketScope} onChange={(e) => setNewParam({ ...newParam, marketScope: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Provenance</label>
              <select value={newParam.dataStatus} onChange={(e) => setNewParam({ ...newParam, dataStatus: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg bg-white">
                <option value="SYNTHETIC">SYNTHETIC</option>
                <option value="CASE_REFERENCE">CASE_REFERENCE</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Limitation / Governance Note</label>
            <input type="text" value={newParam.limitationNote} onChange={(e) => setNewParam({ ...newParam, limitationNote: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg" />
          </div>
          <Button type="submit" variant="primary" className="w-full">Save Parameter</Button>
        </form>
      </Modal>

      <Modal open={Boolean(editingParam)} title={`Edit Parameter · ${editingParam?.parameter_code || ''}`} onClose={() => setEditingParam(null)}>
        {editingParam && (
          <form onSubmit={handleUpdateParam} className="space-y-3 text-xs">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1">Value Text</label>
                <input type="text" required value={editingParam.value_text} onChange={(e) => setEditingParam({ ...editingParam, value_text: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Numeric Value</label>
                <input type="number" step="any" value={editingParam.numeric_value ?? ''} onChange={(e) => setEditingParam({ ...editingParam, numeric_value: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Unit</label>
                <input type="text" required value={editingParam.unit} onChange={(e) => setEditingParam({ ...editingParam, unit: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg" />
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Limitation Note</label>
              <input type="text" value={editingParam.limitation_note || ''} onChange={(e) => setEditingParam({ ...editingParam, limitation_note: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg" />
            </div>
            <Button type="submit" variant="primary" className="w-full">Publish New Version</Button>
          </form>
        )}
      </Modal>
    </div>
  );
}

const REGION_SCOPES = ['GLOBAL', 'JAPAN', 'NORTH_AMERICA', 'EUROPE', 'ASIA', 'LATIN_AMERICA'];
type MasterEntityType = 'MODEL' | 'PART' | 'WAREHOUSE' | 'DEALER' | 'CARRIER';

export function AdminPage({ initialSection }: { initialSection?: string }) {
  const { hasPermission } = useAuth();
  const [userData, setUserData] = useState<any>(null);
  const [rolesData, setRolesData] = useState<any>(null);
  const [settings, setSettings] = useState<any>(null);
  const [sysValues, setSysValues] = useState<Record<string, string>>({});
  const [masterData, setMasterData] = useState<any>(null);
  const [audit, setAudit] = useState<any>(null);
  const [auditQuery, setAuditQuery] = useState({ q: '', entityType: '', page: 1 });
  const [auditView, setAuditView] = useState<'AUDIT' | 'WORKFLOW'>('AUDIT');

  const [newUser, setNewUser] = useState({
    email: '',
    displayName: '',
    roleId: 'ROLE_SALES_PLANNER',
    supplierId: '',
    regionScope: 'GLOBAL',
    password: '',
  });
  const [editingUser, setEditingUser] = useState<any>(null);
  const [editingRole, setEditingRole] = useState<any>(null);
  const [selectedPerms, setSelectedPerms] = useState<string[]>([]);

  const [masterTab, setMasterTab] = useState<MasterEntityType>('MODEL');
  const [showNewMaster, setShowNewMaster] = useState(false);
  const [newMaster, setNewMaster] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const loadAudit = (params = auditQuery) => {
    if (!hasPermission('audit.read', 'admin.users')) return;
    const sp = new URLSearchParams();
    sp.set('page', String(params.page));
    sp.set('page_size', '25');
    if (params.q.trim()) sp.set('q', params.q.trim());
    if (params.entityType) sp.set('entity_type', params.entityType);
    apiFetch(`/admin/audit-logs?${sp.toString()}`).then(setAudit).catch(() => {});
  };

  const load = () => {
    if (hasPermission('admin.users')) {
      apiFetch('/admin/users').then(setUserData).catch(() => {});
      apiFetch('/admin/roles').then(setRolesData).catch(() => {});
      apiFetch('/admin/settings')
        .then((res: any) => {
          setSettings(res);
          const map: Record<string, string> = {};
          for (const s of res.systemSettings || []) {
            map[s.setting_key] = String(s.setting_value);
          }
          setSysValues(map);
        })
        .catch(() => {});
    }
    if (hasPermission('admin.users', 'data.write')) {
      apiFetch('/master-data').then(setMasterData).catch(() => {});
    }
    loadAudit();
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/admin/users', {
        method: 'POST',
        body: { ...newUser, supplierId: newUser.supplierId || null },
      });
      setMsg({ tone: 'success', text: `User ${newUser.email} provisioned.` });
      setNewUser({ email: '', displayName: '', roleId: 'ROLE_SALES_PLANNER', supplierId: '', regionScope: 'GLOBAL', password: '' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to create user.' });
    }
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    try {
      await apiFetch(`/admin/users/${editingUser.user_id}`, {
        method: 'PATCH',
        body: {
          roleId: editingUser.role_id,
          regionScope: editingUser.region_scope || 'GLOBAL',
          supplierId: editingUser.role_id === 'ROLE_SUPPLIER_PORTAL' ? editingUser.supplier_id || null : null,
          status: editingUser.status,
        },
      });
      setEditingUser(null);
      setMsg({ tone: 'success', text: 'User account updated.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to update user.' });
    }
  };

  const toggleUserStatus = async (u: any) => {
    try {
      await apiFetch(`/admin/users/${u.user_id}`, {
        method: 'PATCH',
        body: { status: u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' },
      });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to update user.' });
    }
  };

  const handleSaveRolePermissions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRole) return;
    try {
      await apiFetch(`/admin/roles/${editingRole.role_id}/permissions`, {
        method: 'PUT',
        body: { permissionCodes: selectedPerms },
      });
      setEditingRole(null);
      setMsg({ tone: 'success', text: `Permissions updated for ${editingRole.role_name}.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to update role permissions.' });
    }
  };

  const toggleSelfApproval = async (ws: any) => {
    try {
      await apiFetch(`/admin/workflow-settings/${ws.setting_id}`, {
        method: 'PATCH',
        body: { preventSelfApproval: ws.prevent_self_approval === 0 },
      });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to update workflow setting.' });
    }
  };

  const handleSaveSystemSetting = async (key: string) => {
    try {
      await apiFetch(`/admin/system-settings/${encodeURIComponent(key)}`, {
        method: 'PATCH',
        body: { settingValue: sysValues[key] ?? '' },
      });
      setMsg({ tone: 'success', text: `Saved setting ${key}.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to save system setting.' });
    }
  };

  const handleCreateMaster = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch(`/admin/master-data/${masterTab}`, {
        method: 'POST',
        body: newMaster,
      });
      setShowNewMaster(false);
      setNewMaster({});
      setMsg({ tone: 'success', text: `${formatDomainToken(masterTab)} added to master data.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to create master record.' });
    }
  };

  const toggleMasterStatus = async (entityType: MasterEntityType, id: string, currentStatus: string) => {
    try {
      await apiFetch(`/admin/master-data/${entityType}/${id}`, {
        method: 'PATCH',
        body: { status: currentStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' },
      });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to update master record.' });
    }
  };

  const masterRows =
    masterData &&
    (masterTab === 'MODEL'
      ? masterData.models.map((m: any) => ({ id: m.model_id, code: m.model_code, name: m.model_name, meta: `${m.category_name} · Class ${m.abc_class}`, status: m.status }))
      : masterTab === 'PART'
      ? masterData.parts.map((p: any) => ({ id: p.part_id, code: p.part_code, name: p.part_name, meta: `${p.category} · ${p.unit}`, status: p.status }))
      : masterTab === 'WAREHOUSE'
      ? masterData.warehouses.map((w: any) => ({ id: w.warehouse_id, code: w.warehouse_code, name: w.warehouse_name, meta: `${w.warehouse_type} · ${w.location_label}`, status: w.status }))
      : masterTab === 'DEALER'
      ? masterData.dealers.map((d: any) => ({ id: d.dealer_id, code: d.dealer_code, name: d.dealer_name, meta: d.location_label, status: d.status }))
      : masterData.carriers.map((c: any) => ({ id: c.carrier_id, code: c.carrier_code, name: c.carrier_name, meta: c.supported_modes, status: c.status })));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Administration & Activity Log"
        subtitle="Manage team accounts, roles, master data, system settings, and audit records."
      />
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {[
          { key: 'users', label: 'Users', to: '/app/admin/users' },
          { key: 'roles', label: 'Roles & Permissions', to: '/app/admin/roles' },
          { key: 'master-data', label: 'Master Data', to: '/app/admin/master-data' },
          { key: 'workflow-settings', label: 'Approval Policies', to: '/app/admin/workflow-settings' },
          { key: 'system-settings', label: 'System Parameters', to: '/app/admin/system-settings' },
          { key: 'audit-logs', label: 'Audit Logs', to: '/app/admin/audit-logs' },
        ].map((tab) => {
          const isCurrent = (initialSection || 'users') === tab.key;
          return (
            <Link
              key={tab.key}
              to={tab.to}
              className={`px-3 py-1.5 rounded-lg border font-medium transition-colors ${
                isCurrent
                  ? 'bg-[#3979C9] text-white border-[#3979C9]'
                  : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#F8FAFC]'
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      {userData && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card title="Provision New User" className="lg:col-span-4">
            <form onSubmit={handleCreateUser} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={newUser.email}
                  onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Display Name</label>
                <input
                  type="text"
                  required
                  value={newUser.displayName}
                  onChange={(e) => setNewUser({ ...newUser, displayName: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold mb-1">Role</label>
                  <select
                    value={newUser.roleId}
                    onChange={(e) => setNewUser({ ...newUser, roleId: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {userData.roles.map((r: any) => (
                      <option key={r.role_id} value={r.role_id}>{r.role_name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Region Scope</label>
                  <select
                    value={newUser.regionScope}
                    onChange={(e) => setNewUser({ ...newUser, regionScope: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {REGION_SCOPES.map((rs) => (
                      <option key={rs} value={rs}>{formatDomainToken(rs)}</option>
                    ))}
                  </select>
                </div>
              </div>
              {newUser.roleId === 'ROLE_SUPPLIER_PORTAL' && (
                <div>
                  <label className="block text-xs font-semibold mb-1">Assigned Supplier</label>
                  <select
                    value={newUser.supplierId}
                    onChange={(e) => setNewUser({ ...newUser, supplierId: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white"
                    required
                  >
                    <option value="">Select supplier...</option>
                    {(masterData?.suppliers || []).map((s: any) => (
                      <option key={s.supplier_id} value={s.supplier_id}>{s.supplier_name} ({s.supplier_code})</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold mb-1">Initial Password (min 10 chars)</label>
                <input
                  type="password"
                  required
                  minLength={10}
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <Button type="submit" variant="primary" className="w-full">Provision Account</Button>
            </form>
          </Card>

          <Card title="Provisioned Accounts" className="lg:col-span-8">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">User</th>
                    <th className="py-2.5 px-3 font-semibold">Role</th>
                    <th className="py-2.5 px-3 font-semibold">Scope</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {userData.users.map((u: any) => (
                    <tr key={u.user_id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-[#0F172A]">{u.display_name}</div>
                        <div className="font-mono text-[11px] text-[#64748B]">{u.email}</div>
                      </td>
                      <td className="py-2.5 px-3 text-[#475569]">{u.role_name || formatDomainToken(u.role_code)}</td>
                      <td className="py-2.5 px-3 font-mono text-[#475569]">{u.supplier_id || (u.region_scope ? formatDomainToken(u.region_scope) : 'Global')}</td>
                      <td className="py-2.5 px-3"><StatusBadge status={u.status} /></td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button size="sm" variant="secondary" onClick={() => setEditingUser({ ...u })}>
                            <Edit3 className="w-3 h-3" /> Edit
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => toggleUserStatus(u)}>
                            {u.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {rolesData && (
        <Card title="Role Permissions Matrix" subtitle="Configure granular permissions per operational role (System Administrator remains protected).">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {rolesData.roles.map((r: any) => (
              <div key={r.role_id} className="p-3.5 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[#0F172A]">{r.role_name}</div>
                  <div className="text-[11px] text-[#64748B] mt-0.5 font-mono">{r.permissions.length} permissions</div>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={r.role_code === 'SYSTEM_ADMIN'}
                  onClick={() => {
                    setEditingRole(r);
                    setSelectedPerms([...r.permissions]);
                  }}
                >
                  <KeyRound className="w-3 h-3" /> {r.role_code === 'SYSTEM_ADMIN' ? 'Locked' : 'Permissions'}
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {settings && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card title="Approval Policies">
            <div className="space-y-2.5">
              {settings.workflowSettings.map((ws: any) => (
                <div key={ws.setting_id} className="p-3 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-[#0F172A]">{formatDomainToken(ws.entity_type)}</div>
                    <div className="text-[11px] text-[#64748B] mt-0.5">Self-approval: {ws.prevent_self_approval ? 'Blocked' : 'Allowed'}</div>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => toggleSelfApproval(ws)}>
                    <RefreshCw className="w-3 h-3" /> Toggle
                  </Button>
                </div>
              ))}
            </div>
          </Card>

          <Card title="System Parameters" subtitle="Platform upload limits, retention, and operational thresholds.">
            <div className="space-y-2.5">
              {(settings.systemSettings || []).map((ss: any) => (
                <div key={ss.setting_key} className="p-3 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-[#0F172A] flex items-center gap-1.5">
                      <Settings className="w-3 h-3 text-[#3979C9]" /> {ss.setting_key}
                    </div>
                    <div className="text-[11px] text-[#64748B] truncate">{ss.description || 'System configuration key'}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      type="text"
                      value={sysValues[ss.setting_key] ?? ''}
                      onChange={(e) => setSysValues({ ...sysValues, [ss.setting_key]: e.target.value })}
                      className="w-24 px-2 py-1 border border-[#CBD5E1] rounded-lg bg-white font-mono text-xs"
                    />
                    <Button size="sm" variant="secondary" onClick={() => handleSaveSystemSetting(ss.setting_key)}>
                      Save
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {masterData && (
        <Card
          title="Master Data Catalog"
          subtitle="Manage synthetic demo vehicles, parts, warehouses, dealers, and carriers."
          action={
            <div className="flex flex-wrap items-center gap-2">
              {(['MODEL', 'PART', 'WAREHOUSE', 'DEALER', 'CARRIER'] as MasterEntityType[]).map((t) => (
                <Button key={t} size="sm" variant={masterTab === t ? 'primary' : 'secondary'} onClick={() => setMasterTab(t)}>
                  {formatDomainToken(t)}s
                </Button>
              ))}
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  setNewMaster({});
                  setShowNewMaster(true);
                }}
              >
                <Plus className="w-3.5 h-3.5" /> Add {formatDomainToken(masterTab)}
              </Button>
            </div>
          }
        >
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0] sticky top-0">
                <tr>
                  <th className="py-2 px-3 font-semibold">Code</th>
                  <th className="py-2 px-3 font-semibold">Name</th>
                  <th className="py-2 px-3 font-semibold">Details</th>
                  <th className="py-2 px-3 font-semibold">Status</th>
                  <th className="py-2 px-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {(masterRows || []).map((row: any) => (
                  <tr key={row.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2 px-3 font-mono font-semibold text-[#0F172A]">{row.code}</td>
                    <td className="py-2 px-3 font-medium">{row.name}</td>
                    <td className="py-2 px-3 text-[#475569]">{row.meta}</td>
                    <td className="py-2 px-3"><StatusBadge status={row.status} /></td>
                    <td className="py-2 px-3 text-right">
                      <Button size="sm" variant="secondary" onClick={() => toggleMasterStatus(masterTab, row.id, row.status)}>
                        {row.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {audit && (
        <Card
          title="Activity & Workflow Log"
          subtitle="Searchable, paginated record of authentication, approvals, stock movements, and policy changes."
          action={
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Button size="sm" variant={auditView === 'AUDIT' ? 'primary' : 'secondary'} onClick={() => setAuditView('AUDIT')}>
                <Database className="w-3 h-3" /> Audit Logs ({audit.pagination?.total ?? audit.auditLogs.length})
              </Button>
              <Button size="sm" variant={auditView === 'WORKFLOW' ? 'primary' : 'secondary'} onClick={() => setAuditView('WORKFLOW')}>
                Workflow Events ({(audit.workflowEvents || []).length})
              </Button>
            </div>
          }
        >
          {auditView === 'AUDIT' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="text"
                  placeholder="Search actor email, entity ID, or action..."
                  value={auditQuery.q}
                  onChange={(e) => setAuditQuery({ ...auditQuery, q: e.target.value, page: 1 })}
                  className="px-3 py-1.5 border border-[#CBD5E1] rounded-lg w-64"
                />
                <select
                  value={auditQuery.entityType}
                  onChange={(e) => {
                    const next = { ...auditQuery, entityType: e.target.value, page: 1 };
                    setAuditQuery(next);
                    loadAudit(next);
                  }}
                  className="px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                >
                  <option value="">All Entities</option>
                  <option value="DEMAND_PLAN">Demand Plan</option>
                  <option value="PURCHASE_ORDER">Purchase Order</option>
                  <option value="PRODUCTION_PLAN">Production Plan</option>
                  <option value="STOCK_TRANSFER">Stock Transfer</option>
                  <option value="SHIPMENT">Shipment</option>
                  <option value="USER">User</option>
                  <option value="APPROVAL">Approval</option>
                </select>
                <Button size="sm" variant="secondary" onClick={() => loadAudit({ ...auditQuery, page: 1 })}>
                  <Search className="w-3 h-3" /> Search
                </Button>
              </div>
              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0] sticky top-0">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Timestamp</th>
                      <th className="py-2.5 px-3 font-semibold">Actor</th>
                      <th className="py-2.5 px-3 font-semibold">Action</th>
                      <th className="py-2.5 px-3 font-semibold">Entity</th>
                      <th className="py-2.5 px-3 font-semibold">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {audit.auditLogs.map((l: any) => (
                      <tr key={l.audit_id} className="hover:bg-[#F8FAFC]">
                        <td className="py-2.5 px-3 font-mono tabular-nums text-[11px] text-[#64748B]">{l.occurred_at.slice(0, 19).replace('T', ' ')}</td>
                        <td className="py-2.5 px-3 text-[#0F172A]">{l.actor_email}</td>
                        <td className="py-2.5 px-3 font-semibold text-[#0F172A]">{formatDomainToken(l.action)}</td>
                        <td className="py-2.5 px-3 text-[#475569]">{formatDomainToken(l.entity_type)} ({l.entity_id})</td>
                        <td className="py-2.5 px-3 text-[#475569]">{l.reason || l.request_id}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {audit.pagination && (
                <div className="flex items-center justify-between text-xs text-[#64748B] pt-2">
                  <span>
                    Page {audit.pagination.page} of {audit.pagination.totalPages} ({audit.pagination.total} records)
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={audit.pagination.page <= 1}
                      onClick={() => {
                        const next = { ...auditQuery, page: audit.pagination.page - 1 };
                        setAuditQuery(next);
                        loadAudit(next);
                      }}
                    >
                      Previous
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={audit.pagination.page >= audit.pagination.totalPages}
                      onClick={() => {
                        const next = { ...auditQuery, page: audit.pagination.page + 1 };
                        setAuditQuery(next);
                        loadAudit(next);
                      }}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0] sticky top-0">
                  <tr>
                    <th className="py-2 px-3 font-semibold">Timestamp</th>
                    <th className="py-2 px-3 font-semibold">Entity</th>
                    <th className="py-2 px-3 font-semibold">Event</th>
                    <th className="py-2 px-3 font-semibold">Transition</th>
                    <th className="py-2 px-3 font-semibold">Actor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {(audit.workflowEvents || []).map((ev: any) => (
                    <tr key={ev.event_id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2 px-3 font-mono text-[11px] text-[#64748B]">{ev.occurred_at?.slice(0, 19).replace('T', ' ')}</td>
                      <td className="py-2 px-3 font-mono">{formatDomainToken(ev.entity_type)} ({ev.entity_id})</td>
                      <td className="py-2 px-3 font-semibold">{formatDomainToken(ev.event_type)}</td>
                      <td className="py-2 px-3">{ev.previous_status || 'NEW'} → {ev.new_status}</td>
                      <td className="py-2 px-3 font-mono text-[#475569]">{ev.actor_id}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <Modal open={Boolean(editingUser)} title={`Edit User · ${editingUser?.email || ''}`} onClose={() => setEditingUser(null)}>
        {editingUser && (
          <form onSubmit={handleSaveUserEdit} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Role</label>
                <select value={editingUser.role_id} onChange={(e) => setEditingUser({ ...editingUser, role_id: e.target.value })} className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white">
                  {userData?.roles.map((r: any) => (
                    <option key={r.role_id} value={r.role_id}>{r.role_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Region Scope</label>
                <select value={editingUser.region_scope || 'GLOBAL'} onChange={(e) => setEditingUser({ ...editingUser, region_scope: e.target.value })} className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white">
                  {REGION_SCOPES.map((rs) => (
                    <option key={rs} value={rs}>{formatDomainToken(rs)}</option>
                  ))}
                </select>
              </div>
            </div>
            {editingUser.role_id === 'ROLE_SUPPLIER_PORTAL' && (
              <div>
                <label className="block font-semibold mb-1">Assigned Supplier</label>
                <select value={editingUser.supplier_id || ''} onChange={(e) => setEditingUser({ ...editingUser, supplier_id: e.target.value })} className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white" required>
                  <option value="">Select supplier...</option>
                  {(masterData?.suppliers || []).map((s: any) => (
                    <option key={s.supplier_id} value={s.supplier_id}>{s.supplier_name}</option>
                  ))}
                </select>
              </div>
            )}
            <Button type="submit" variant="primary" className="w-full">Save Account Changes</Button>
          </form>
        )}
      </Modal>

      <Modal open={Boolean(editingRole)} title={`Role Permissions · ${editingRole?.role_name || ''}`} onClose={() => setEditingRole(null)}>
        {editingRole && rolesData && (
          <form onSubmit={handleSaveRolePermissions} className="space-y-3 text-xs">
            <div className="max-h-72 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 p-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
              {rolesData.allPermissions.map((p: any) => {
                const checked = selectedPerms.includes(p.permission_code);
                return (
                  <label key={p.permission_id} className="flex items-start gap-2 p-1.5 bg-white border border-[#E2E8F0] rounded cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setSelectedPerms((prev) =>
                          e.target.checked ? [...prev, p.permission_code] : prev.filter((x) => x !== p.permission_code)
                        )
                      }
                      className="mt-0.5"
                    />
                    <div>
                      <div className="font-mono font-semibold text-[#0F172A]">{p.permission_code}</div>
                      <div className="text-[11px] text-[#64748B]">{p.description}</div>
                    </div>
                  </label>
                );
              })}
            </div>
            <Button type="submit" variant="primary" className="w-full">Save Role Permissions</Button>
          </form>
        )}
      </Modal>

      <Modal open={showNewMaster} title={`Add Master ${formatDomainToken(masterTab)}`} onClose={() => setShowNewMaster(false)}>
        <form onSubmit={handleCreateMaster} className="space-y-3 text-xs">
          {masterTab === 'MODEL' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block font-semibold mb-1">Model Code</label><input required type="text" value={newMaster.modelCode || ''} onChange={(e) => setNewMaster({ ...newMaster, modelCode: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono" /></div>
                <div><label className="block font-semibold mb-1">Model Name</label><input required type="text" value={newMaster.modelName || ''} onChange={(e) => setNewMaster({ ...newMaster, modelName: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block font-semibold mb-1">Category</label><input type="text" value={newMaster.categoryName || 'Hybrid SUV'} onChange={(e) => setNewMaster({ ...newMaster, categoryName: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg" /></div>
                <div><label className="block font-semibold mb-1">ABC Class</label><select value={newMaster.abcClass || 'A'} onChange={(e) => setNewMaster({ ...newMaster, abcClass: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"><option value="A">A</option><option value="B">B</option><option value="C">C</option></select></div>
              </div>
            </>
          )}
          {masterTab === 'PART' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block font-semibold mb-1">Part Code</label><input required type="text" value={newMaster.partCode || ''} onChange={(e) => setNewMaster({ ...newMaster, partCode: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono" /></div>
                <div><label className="block font-semibold mb-1">Part Name</label><input required type="text" value={newMaster.partName || ''} onChange={(e) => setNewMaster({ ...newMaster, partName: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block font-semibold mb-1">Category</label><input type="text" value={newMaster.category || 'POWERTRAIN'} onChange={(e) => setNewMaster({ ...newMaster, category: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg" /></div>
                <div><label className="block font-semibold mb-1">Unit</label><input type="text" value={newMaster.unit || 'units'} onChange={(e) => setNewMaster({ ...newMaster, unit: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg" /></div>
              </div>
            </>
          )}
          {masterTab === 'WAREHOUSE' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block font-semibold mb-1">Warehouse Code</label><input required type="text" value={newMaster.warehouseCode || ''} onChange={(e) => setNewMaster({ ...newMaster, warehouseCode: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono" /></div>
                <div><label className="block font-semibold mb-1">Warehouse Name</label><input required type="text" value={newMaster.warehouseName || ''} onChange={(e) => setNewMaster({ ...newMaster, warehouseName: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block font-semibold mb-1">Type</label><select value={newMaster.warehouseType || 'MIXED'} onChange={(e) => setNewMaster({ ...newMaster, warehouseType: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"><option value="MIXED">Mixed</option><option value="PARTS">Parts</option><option value="VEHICLE">Vehicle</option></select></div>
                <div><label className="block font-semibold mb-1">Region</label><select value={newMaster.regionId || 'REG_JP'} onChange={(e) => setNewMaster({ ...newMaster, regionId: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg bg-white">{(masterData?.regions || []).map((r: any) => <option key={r.region_id} value={r.region_id}>{r.region_name}</option>)}</select></div>
              </div>
              <div><label className="block font-semibold mb-1">Location Label</label><input type="text" value={newMaster.locationLabel || ''} onChange={(e) => setNewMaster({ ...newMaster, locationLabel: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg" /></div>
            </>
          )}
          {masterTab === 'DEALER' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block font-semibold mb-1">Dealer Code</label><input required type="text" value={newMaster.dealerCode || ''} onChange={(e) => setNewMaster({ ...newMaster, dealerCode: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono" /></div>
                <div><label className="block font-semibold mb-1">Dealer Name</label><input required type="text" value={newMaster.dealerName || ''} onChange={(e) => setNewMaster({ ...newMaster, dealerName: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block font-semibold mb-1">Region</label><select value={newMaster.regionId || 'REG_JP'} onChange={(e) => setNewMaster({ ...newMaster, regionId: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg bg-white">{(masterData?.regions || []).map((r: any) => <option key={r.region_id} value={r.region_id}>{r.region_name}</option>)}</select></div>
                <div><label className="block font-semibold mb-1">Location Label</label><input type="text" value={newMaster.locationLabel || ''} onChange={(e) => setNewMaster({ ...newMaster, locationLabel: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg" /></div>
              </div>
            </>
          )}
          {masterTab === 'CARRIER' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block font-semibold mb-1">Carrier Code</label><input required type="text" value={newMaster.carrierCode || ''} onChange={(e) => setNewMaster({ ...newMaster, carrierCode: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono" /></div>
                <div><label className="block font-semibold mb-1">Carrier Name</label><input required type="text" value={newMaster.carrierName || ''} onChange={(e) => setNewMaster({ ...newMaster, carrierName: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg" /></div>
              </div>
              <div><label className="block font-semibold mb-1">Supported Modes</label><input type="text" value={newMaster.supportedModes || 'ROAD,SEA'} onChange={(e) => setNewMaster({ ...newMaster, supportedModes: e.target.value })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg" /></div>
            </>
          )}
          <Button type="submit" variant="primary" className="w-full">Create Master Record</Button>
        </form>
      </Modal>
    </div>
  );
}
