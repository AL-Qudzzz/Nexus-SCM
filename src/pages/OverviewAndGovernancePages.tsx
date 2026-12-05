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
import { Check, Download, FileUp, Play, RefreshCw, XCircle } from 'lucide-react';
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
  PageHeader,
  ProvenanceBadge,
  StatusBadge,
} from '../components/ui/Primitives.tsx';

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
              const canAct = a.status === 'PENDING' && hasPermission('approvals.decide', 'demand.approve', 'procurement.approve', 'production.approve', 'inventory.approve');
              return (
                <div key={a.approval_id} className="py-4 first:pt-1 last:pb-1 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-mono font-bold text-sm text-[#0F172A]">{a.entity_number}</span>
                      <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                      <StatusBadge status={a.status} />
                      <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                      <span className="text-xs text-[#475569]">{formatDomainToken(a.entity_type)}</span>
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
                        className="w-full sm:w-60 lg:w-64 h-8 px-3 text-xs border border-[#CBD5E1] rounded-lg bg-white text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#3979C9]/20 focus:border-[#3979C9]"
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
    </div>
  );
}

export function ReportsAndOicaPage() {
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
        subtitle="Toyota public disclosures displayed separately from global automotive industry benchmarks."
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

export function DataGovernancePage() {
  const { hasPermission } = useAuth();
  const [gov, setGov] = useState<any>(null);
  const [file, setFile] = useState<File | null>(null);
  const [sourceType, setSourceType] = useState('TOYOTA_MONTHLY_RESULTS');
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    apiFetch('/data/governance').then(setGov).catch((e) => setMsg({ tone: 'error', text: e.message }));
  };
  useEffect(() => {
    load();
  }, []);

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

  const handleResolveIssue = async (issueId: string) => {
    try {
      await apiFetch(`/data/quality-issues/${issueId}/resolve`, {
        method: 'POST',
        body: { status: 'ACCEPTED_EXCEPTION', note: 'Reviewed by Data Steward' },
      });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to resolve issue.' });
    }
  };

  if (!gov) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data Imports & Reference Parameters"
        subtitle="Stage, validate, and publish datasets while isolating reference defaults."
      />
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
                  <td className="py-2.5 px-3 text-right space-x-2">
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
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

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

      <Card title="Reference Logistics Parameters" provenance="CASE_REFERENCE">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Code</th>
                <th className="py-2.5 px-3 font-semibold">Parameter</th>
                <th className="py-2.5 px-3 font-semibold">Value</th>
                <th className="py-2.5 px-3 font-semibold">Scope</th>
                <th className="py-2.5 px-3 font-semibold">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {gov.parameters.map((p: any) => (
                <tr key={p.parameter_id} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-3 font-mono font-semibold">{p.parameter_code}</td>
                  <td className="py-2.5 px-3 font-medium text-[#0F172A]">{p.parameter_name}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">{p.value_text}</td>
                  <td className="py-2.5 px-3">{p.market_scope}</td>
                  <td className="py-2.5 px-3 text-[#64748B]">{p.limitation_note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export function AdminPage() {
  const { hasPermission } = useAuth();
  const [userData, setUserData] = useState<any>(null);
  const [settings, setSettings] = useState<any>(null);
  const [audit, setAudit] = useState<any>(null);
  const [newUser, setNewUser] = useState({ email: '', displayName: '', roleId: 'ROLE_SALES_PLANNER', supplierId: '', password: '' });
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const load = () => {
    if (hasPermission('admin.users')) {
      apiFetch('/admin/users').then(setUserData).catch(() => {});
      apiFetch('/admin/settings').then(setSettings).catch(() => {});
    }
    if (hasPermission('audit.read', 'admin.users')) {
      apiFetch('/admin/audit-logs').then(setAudit).catch(() => {});
    }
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
      setNewUser({ email: '', displayName: '', roleId: 'ROLE_SALES_PLANNER', supplierId: '', password: '' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to create user.' });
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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Administration & Activity Log"
        subtitle="Manage team accounts, supplier scopes, approval policies, and audit records."
      />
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
              <div>
                <label className="block text-xs font-semibold mb-1">Role</label>
                <select
                  value={newUser.roleId}
                  onChange={(e) => setNewUser({ ...newUser, roleId: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white"
                >
                  {userData.roles.map((r: any) => (
                    <option key={r.role_id} value={r.role_id}>{r.role_name}</option>
                  ))}
                </select>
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
                    <option value="SUP-001">Aisin Precision (SUP-001)</option>
                    <option value="SUP-002">Denso Powertrain (SUP-002)</option>
                    <option value="SUP-003">Tokai Chassis (SUP-003)</option>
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
                    <th className="py-2.5 px-3 font-semibold text-right">Action</th>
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
                        <Button size="sm" variant="secondary" onClick={() => toggleUserStatus(u)}>
                          {u.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {settings && (
        <Card title="Approval Policies">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {settings.workflowSettings.map((ws: any) => (
              <div key={ws.setting_id} className="p-3.5 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] flex items-center justify-between gap-3">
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
      )}

      {audit && (
        <Card title="Activity Log" subtitle="Chronological record of authentication, approvals, stock movements, and policy changes">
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
        </Card>
      )}
    </div>
  );
}
