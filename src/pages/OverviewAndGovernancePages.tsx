import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  Lock,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiDownload, apiFetch, ApiError } from '../lib/api.ts';
import { useAuth } from '../lib/authContext.tsx';
import { formatDomainToken, formatNumber, formatStatusLabel } from '../lib/format.ts';
import { Link } from '../lib/router.tsx';
import {
  AlertBanner,
  Button,
  Card,
  EmptyState,
  InfoTooltip,
  KpiCard,
  LoadingState,
  Modal,
  PageHeader,
  ProvenanceBadge,
  SourceHint,
  StatusBadge,
} from '../components/ui/Primitives.tsx';
import { ConfirmModal, TraceabilityModal } from '../components/ui/EntityExtensions.tsx';

const FALLBACK_REGION_CODES = ['GLOBAL', 'JAPAN', 'OUTSIDE_JAPAN', 'NORTH_AMERICA', 'EUROPE', 'ASIA', 'CHINA'];

const WAREHOUSE_TYPES = [
  { value: 'RAW_MATERIAL', label: 'Bahan Baku' },
  { value: 'FINISHED_GOODS', label: 'Kendaraan Jadi' },
  { value: 'DEALER', label: 'Gudang Dealer' },
  { value: 'MIXED', label: 'Campuran' },
];

type MasterEntityType = 'MODEL' | 'PART' | 'WAREHOUSE' | 'FACTORY' | 'DEALER' | 'CARRIER' | 'SUPPLIER';
const MASTER_ENTITY_TABS: MasterEntityType[] = ['MODEL', 'PART', 'WAREHOUSE', 'FACTORY', 'DEALER', 'CARRIER', 'SUPPLIER'];

function formatAxisCompact(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)} jt`;
  if (v >= 1_000) return `${Math.round(v / 1_000)} rb`;
  return String(v);
}

export function OverviewPage() {
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    setError(false);
    apiFetch('/overview')
      .then((result) => {
        if (isCurrent) setData(result);
      })
      .catch(() => {
        if (isCurrent) setError(true);
      });
    return () => {
      isCurrent = false;
    };
  }, [reloadCount]);

  if (error) {
    return (
      <div className="max-w-2xl">
        <AlertBanner tone="error" message="Ringkasan gagal dimuat. Periksa koneksi lalu coba lagi." />
        <Button onClick={() => setReloadCount((count) => count + 1)}>
          <RefreshCw className="w-4 h-4" /> Coba lagi
        </Button>
      </div>
    );
  }
  if (!data) return <LoadingState label="Memuat ringkasan..." />;

  const liveOps = data.liveOperations || {};
  const sales = data.kpis.latestGlobalSales;
  const production = data.kpis.latestGlobalProduction;
  const period = (fact: any) =>
    `${fact?.period_code ?? '-'}${fact?.yoy_rate != null ? ` · YoY ${fact.yoy_rate}%` : ''}`;

  const operations = [
    { label: 'Persetujuan menunggu', to: '/app/approvals', value: data.kpis.pendingApprovals ?? 0, alert: 'text-[#B45309]', detail: 'Menunggu keputusan' },
    {
      label: 'Peringatan stok',
      to: '/app/inventory/alerts',
      value: data.kpis.openStockAlerts ?? 0,
      alert: 'text-[#B91C1C]',
      detail: `Tersedia ${formatNumber(liveOps.totalInventoryAvailable ?? 0)} dari ${formatNumber(liveOps.totalInventoryOnHand ?? 0)} unit fisik`,
    },
    {
      label: 'Kekurangan material tanpa PR',
      to: '/app/production/shortages',
      value: data.kpis.unlinkedMrpShortages ?? 0,
      alert: 'text-[#B91C1C]',
      detail: `PO diterima ${formatNumber(liveOps.poReceivedQty ?? 0)} dari ${formatNumber(liveOps.poOrderedQty ?? 0)}`,
    },
    { label: 'Pengiriman aktif', to: '/app/logistics/shipments', value: data.kpis.activeShipments ?? 0, alert: 'text-[#1E4D8C]', detail: 'Siap kirim atau dalam perjalanan' },
  ];

  const figures = [
    { label: 'Penjualan global terbaru', value: formatNumber(sales?.value ?? 0), detail: period(sales), provenance: sales?.data_status, help: '' },
    { label: 'Produksi global terbaru', value: formatNumber(production?.value ?? 0), detail: period(production), provenance: production?.data_status, help: '' },
    {
      label: 'Realisasi produksi',
      value: `${liveOps.productionAttainmentPct ?? 0}%`,
      detail: `${formatNumber(liveOps.productionCompletedQty ?? 0)} dari ${formatNumber(liveOps.productionPlannedQty ?? 0)} unit · GRN FG ${formatNumber(liveOps.fgGrnPostedQty ?? 0)}`,
      help: 'Persentase unit selesai terhadap rencana pada Order Produksi aktif, beserta total kendaraan jadi yang telah melalui GRN gudang.',
    },
    {
      label: 'Pemenuhan dealer',
      value: `${liveOps.dealerFulfillmentPct ?? 0}%`,
      detail: `${formatNumber(liveOps.dealerOrdersFulfilledQty ?? 0)} dari ${formatNumber(liveOps.dealerOrdersTotalQty ?? 0)} unit · POD ${formatNumber(liveOps.podDeliveredQty ?? 0)}`,
      help: 'Rasio pemenuhan pesanan dealer terhadap total permintaan serta total unit diterima pada bukti terima (POD).',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ringkasan Rantai Pasok"
        subtitle={`${user?.displayName || 'Pengguna'} · ${user?.roleName || user?.roleCode || 'Tim SCM'}`}
        help="Menyatukan indikator penjualan/produksi terbaru, agregasi transaksi operasional langsung (produksi, GRN, pemenuhan dealer, pengiriman), serta antrean persetujuan dan peringatan."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <Card title="Perlu Ditindaklanjuti" className="lg:col-span-8">
          {data.attentionQueue.length === 0 ? (
            <EmptyState title="Tidak ada antrean mendesak" description="Belum ada persetujuan atau peringatan stok terbuka." />
          ) : (
            <ul className="divide-y divide-[#EEF2F6] -my-2.5">
              {data.attentionQueue.map((item: any) => (
                <li key={item.id}>
                  <Link
                    to={item.targetRoute}
                    className="py-2.5 flex items-center justify-between gap-3 -mx-2 px-2 rounded-md hover:bg-[#F8FAFC]"
                  >
                    <span className="min-w-0">
                      <span className="block font-mono text-xs font-semibold text-[#0F172A]">{item.reference}</span>
                      <span className="block text-[11px] text-[#64748B] mt-0.5">{formatDomainToken(item.type)}</span>
                    </span>
                    <StatusBadge status={item.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Operasional" className="lg:col-span-4">
          <ul className="divide-y divide-[#EEF2F6] -my-2.5">
            {operations.map((row) => (
              <li key={row.label}>
                <Link to={row.to} className="py-2.5 flex items-center justify-between gap-3 -mx-2 px-2 rounded-md hover:bg-[#F8FAFC]">
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-[#0F172A]">{row.label}</span>
                    <span className="block text-[11px] text-[#64748B] mt-0.5">{row.detail}</span>
                  </span>
                  <span className={`text-xl font-display font-bold tabular-nums ${row.value > 0 ? row.alert : 'text-[#0F172A]'}`}>
                    {formatNumber(row.value)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card title="Pasar & Realisasi">
        <dl className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-x-8 gap-y-5">
          {figures.map((figure) => (
            <div key={figure.label}>
              <dt className="text-xs text-[#64748B] flex items-center gap-1.5">
                <span>{figure.label}</span>
                {figure.help && <InfoTooltip title={figure.label} content={figure.help} />}
              </dt>
              <dd className="mt-1 text-2xl font-display font-bold tabular-nums text-[#0F172A]">{figure.value}</dd>
              <dd className="mt-1 text-xs text-[#64748B] flex items-center gap-1.5 flex-wrap">
                <span>{figure.detail}</span>
                <SourceHint status={figure.provenance} />
              </dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card title="Aktivitas Terbaru">
        {data.recentAudit.length === 0 ? (
          <EmptyState title="Belum ada aktivitas" />
        ) : (
          <div className="divide-y divide-[#EEF2F6]">
            {data.recentAudit.map((a: any) => (
              <div key={a.audit_id} className="py-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-[#0F172A]">{formatDomainToken(a.action)}</span>
                  <span className="text-[11px] text-[#64748B] font-mono tabular-nums shrink-0">
                    {a.occurred_at.slice(0, 16).replace('T', ' ')}
                  </span>
                </div>
                <div className="text-[#475569] mt-0.5 break-words">
                  {a.actor_email} · {formatDomainToken(a.entity_type)} ({a.entity_id})
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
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
      setMsg({ tone: 'success', text: `Persetujuan ${id} ditandai ${formatStatusLabel(decision).toLowerCase()}.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Keputusan gagal diproses.' });
    }
  };

  if (loading) return <LoadingState label="Memuat daftar persetujuan..." />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Persetujuan"
        help="Tinjau pengajuan rencana permintaan, PR, PO, penyesuaian stok, dan pertukaran stok dealer. Pengaju tidak dapat menyetujui dokumennya sendiri apabila kebijakan pencegahan persetujuan mandiri aktif."
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <Card title={`Daftar Pengajuan (${approvals.length})`}>
        {approvals.length === 0 ? (
          <EmptyState title="Belum ada pengajuan persetujuan" />
        ) : (
          <div className="divide-y divide-[#EEF2F6]">
            {approvals.map((a) => {
              const isSelf = a.submitted_by === user?.userId;
              const canAct =
                a.status === 'PENDING' &&
                hasPermission(
                  'approvals.decide',
                  'demand.approve',
                  'procurement.approve',
                  'production.approve',
                  'inventory.approve',
                  'logistics.approve'
                );
              return (
                <div
                  key={a.approval_id}
                  className="py-3.5 first:pt-1 last:pb-1 flex flex-col xl:flex-row xl:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-xs text-[#0F172A]">{a.entity_number}</span>
                      <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                      <StatusBadge status={a.status} />
                      <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                      <span className="text-xs text-[#475569]">{formatDomainToken(a.entity_type)}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setTraceTarget({ entityType: a.entity_type, entityId: a.entity_id, label: a.entity_number })
                        }
                        className="text-[11px] font-semibold text-[#3270BC] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <GitBranch className="w-3 h-3" /> Jejak
                      </button>
                    </div>
                    <p className="text-xs text-[#475569]">
                      Diajukan oleh <strong className="text-[#0F172A]">{a.submitted_by_name || a.submitted_by}</strong> pada{' '}
                      {a.submitted_at.slice(0, 10)}
                      {a.comment ? ` · Catatan: "${a.comment}"` : ''}
                    </p>
                    {a.decided_by_name && (
                      <p className="text-[11px] text-[#64748B]">
                        Diputuskan oleh {a.decided_by_name} pada {a.decided_at?.slice(0, 10)}
                      </p>
                    )}
                  </div>

                  {canAct && (
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                      <input
                        type="text"
                        aria-label={`Catatan keputusan untuk ${a.entity_number}`}
                        placeholder="Catatan (wajib saat menolak)"
                        value={commentMap[a.approval_id] || ''}
                        onChange={(e) => setCommentMap({ ...commentMap, [a.approval_id]: e.target.value })}
                        className="w-full sm:w-52 h-8 px-3 text-xs border border-[#CBD5E1] rounded-lg bg-white text-[#0F172A]"
                      />
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={isSelf}
                        className="h-8"
                        onClick={() => handleDecide(a.approval_id, 'APPROVED')}
                      >
                        <Check className="w-3.5 h-3.5" /> {isSelf ? 'Diblokir (Mandiri)' : 'Setujui'}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-8"
                        onClick={() => handleDecide(a.approval_id, 'REVISION_REQUESTED')}
                      >
                        Minta Revisi
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        className="h-8"
                        onClick={() => handleDecide(a.approval_id, 'REJECTED')}
                      >
                        <XCircle className="w-3.5 h-3.5" /> Tolak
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

function mapReportTab(initialSection?: string): 'all' | 'demand' | 'operations' | 'industry-benchmark' {
  if (initialSection === 'industry-benchmark') return 'industry-benchmark';
  if (initialSection === 'demand') return 'demand';
  if (initialSection && ['procurement', 'production', 'inventory', 'logistics'].includes(initialSection)) {
    return 'operations';
  }
  return 'all';
}

export function ReportsAndOicaPage({ initialSection }: { initialSection?: string }) {
  const { hasPermission } = useAuth();
  const canEditBenchmarks = hasPermission('data.write');
  const [activeTab, setActiveTab] = useState<'all' | 'demand' | 'operations' | 'industry-benchmark'>(() =>
    mapReportTab(initialSection)
  );
  const [seriesSource, setSeriesSource] = useState<'COMBINED' | 'OFFICIAL' | 'OPERATIONAL'>('COMBINED');
  const [benchmarkFilter, setBenchmarkFilter] = useState<'ALL' | 'OFFICIAL' | 'OPERATIONAL'>('ALL');
  const [data, setData] = useState<any>(null);
  const [benchmarkRows, setBenchmarkRows] = useState<any[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [reloadCount, setReloadCount] = useState(0);

  const [benchModalOpen, setBenchModalOpen] = useState(false);
  const [editingBench, setEditingBench] = useState<any>(null);
  const [deletingBench, setDeletingBench] = useState<any>(null);
  const [savingBench, setSavingBench] = useState(false);
  const [benchForm, setBenchForm] = useState({
    countryOrRegion: '',
    vehicleCategory: 'Total Vehicles',
    periodLabel: String(new Date().getFullYear()),
    ytdValue: '',
    variationPct: '',
    unit: 'vehicles',
    notes: '',
  });

  useEffect(() => {
    setActiveTab(mapReportTab(initialSection));
  }, [initialSection]);

  const loadReports = useCallback(() => {
    setError(null);
    apiFetch('/reports/executive')
      .then((result) => {
        setData(result);
      })
      .catch((e) => setError(e.message));
  }, []);

  const loadBenchmarks = useCallback(() => {
    apiFetch<any>(`/data/benchmarks?source_mode=${benchmarkFilter}`)
      .then((res) => {
        if (Array.isArray(res)) setBenchmarkRows(res);
        else if (Array.isArray(res?.rows)) setBenchmarkRows(res.rows);
        else if (Array.isArray(res?.benchmarks)) setBenchmarkRows(res.benchmarks);
        else setBenchmarkRows(null);
      })
      .catch(() => setBenchmarkRows(null));
  }, [benchmarkFilter]);

  useEffect(() => {
    loadReports();
  }, [loadReports, reloadCount]);

  useEffect(() => {
    loadBenchmarks();
  }, [loadBenchmarks, reloadCount]);

  const openCreateBench = () => {
    setEditingBench(null);
    setBenchForm({
      countryOrRegion: '',
      vehicleCategory: 'Total Vehicles',
      periodLabel: String(new Date().getFullYear()),
      ytdValue: '',
      variationPct: '',
      unit: 'vehicles',
      notes: '',
    });
    setBenchModalOpen(true);
  };

  const openEditBench = (row: any) => {
    setEditingBench(row);
    setBenchForm({
      countryOrRegion: row.country_or_region || '',
      vehicleCategory: row.vehicle_category || 'Total Vehicles',
      periodLabel: row.period_label || String(new Date().getFullYear()),
      ytdValue: row.ytd_value !== undefined && row.ytd_value !== null ? String(row.ytd_value) : '',
      variationPct: row.variation_pct !== undefined && row.variation_pct !== null ? String(row.variation_pct) : '',
      unit: row.unit || 'vehicles',
      notes: row.notes || '',
    });
    setBenchModalOpen(true);
  };

  const handleSaveBench = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setSavingBench(true);
    try {
      const payload = {
        countryOrRegion: benchForm.countryOrRegion.trim(),
        vehicleCategory: benchForm.vehicleCategory.trim(),
        periodLabel: benchForm.periodLabel.trim(),
        ytdValue: Number(benchForm.ytdValue),
        variationPct: benchForm.variationPct.trim() === '' ? null : Number(benchForm.variationPct),
        unit: benchForm.unit.trim() || 'vehicles',
        notes: benchForm.notes.trim() || undefined,
      };
      if (editingBench) {
        await apiFetch(`/data/benchmarks/${editingBench.benchmark_id}`, { method: 'PATCH', body: payload });
        setMsg({ tone: 'success', text: `Benchmark ${payload.countryOrRegion} berhasil diperbarui.` });
      } else {
        await apiFetch('/data/benchmarks', { method: 'POST', body: payload });
        setMsg({ tone: 'success', text: `Benchmark ${payload.countryOrRegion} berhasil ditambahkan.` });
      }
      setBenchModalOpen(false);
      setEditingBench(null);
      setReloadCount((c) => c + 1);
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal menyimpan benchmark.' });
    } finally {
      setSavingBench(false);
    }
  };

  const handleDeleteBench = async () => {
    if (!deletingBench) return;
    setMsg(null);
    try {
      await apiFetch(`/data/benchmarks/${deletingBench.benchmark_id}`, { method: 'DELETE' });
      setMsg({ tone: 'success', text: `Benchmark ${deletingBench.country_or_region} berhasil dihapus.` });
      setDeletingBench(null);
      setReloadCount((c) => c + 1);
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal menghapus benchmark.' });
      setDeletingBench(null);
    }
  };

  if (error) {
    return (
      <div className="max-w-2xl space-y-3">
        <AlertBanner tone="error" message="Laporan gagal dimuat. Periksa koneksi lalu coba lagi." />
        <Button onClick={() => setReloadCount((count) => count + 1)}>Coba lagi</Button>
      </div>
    );
  }
  if (!data) return <LoadingState label="Memuat laporan..." />;

  const chosenMonthlyRaw: any[] =
    (seriesSource === 'OFFICIAL'
      ? data.toyotaMonthly
      : seriesSource === 'OPERATIONAL'
        ? data.operationalMonthly
        : data.combinedMonthly) || [];
  const chosenAnnualRaw: any[] =
    (seriesSource === 'OFFICIAL'
      ? data.toyotaAnnual
      : seriesSource === 'OPERATIONAL'
        ? data.operationalAnnual
        : data.combinedAnnual) || [];

  const officialOnly = (list: any[]) =>
    list.length > 0 && list.every((row) => row.data_status === 'REAL_PUBLIC') ? 'REAL_PUBLIC' : undefined;
  const monthlyProvenance = officialOnly(chosenMonthlyRaw);
  const annualProvenance = officialOnly(chosenAnnualRaw);

  const monthlyMap = new Map<string, any>();
  for (const row of chosenMonthlyRaw) {
    const entry = monthlyMap.get(row.period_code) || { period: row.period_code };
    entry[row.measure_group] = row.value;
    monthlyMap.set(row.period_code, entry);
  }
  const monthlyChartData = Array.from(monthlyMap.values()).slice(-18);

  const annualMap = new Map<string, any>();
  for (const row of chosenAnnualRaw) {
    const entry = annualMap.get(row.period_code) || { period: row.period_code };
    entry[row.measure_group] = row.value;
    annualMap.set(row.period_code, entry);
  }
  const annualChartData = Array.from(annualMap.values());
  const annualYears = annualChartData
    .map((row) => String(row.period ?? '').trim())
    .filter(Boolean)
    .sort();
  const annualRangeLabel = annualYears.length
    ? ` (${annualYears[0]}${annualYears.length > 1 ? `-${annualYears[annualYears.length - 1]}` : ''})`
    : '';

  const displayedBenchmarks: any[] = benchmarkRows ?? data.allBenchmarks ?? data.oicaBenchmarks ?? [];
  const liveSummary = data.liveOperationalSummary || {};

  const showDemand = activeTab === 'all' || activeTab === 'demand';
  const showOps = activeTab === 'all' || activeTab === 'operations';
  const showBenchmarks = activeTab === 'all' || activeTab === 'industry-benchmark';

  return (
    <div className="space-y-5">
      <PageHeader
        title="Laporan & Benchmark"
        help="Menyajikan data publik Toyota, data operasional, ringkasan transaksi langsung M1–M5, dan benchmark produksi otomotif global secara terpisah."
        actions={
          hasPermission('reports.export') && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => apiDownload('/reports/export?dataset=public_sales&format=csv', 'penjualan_publik.csv')}
              >
                <Download className="w-3.5 h-3.5" /> Publik (CSV)
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => apiDownload('/reports/export?dataset=operational_sales&format=csv', 'penjualan_operasional.csv')}
              >
                <Download className="w-3.5 h-3.5" /> Operasional (CSV)
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => apiDownload('/reports/export?dataset=all_benchmarks&format=csv', 'benchmark_industri.csv')}
              >
                <Download className="w-3.5 h-3.5" /> Benchmark (CSV)
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => apiDownload('/reports/export?dataset=inventory_ledger&format=json', 'buku_stok.json')}
              >
                <Download className="w-3.5 h-3.5" /> Buku Stok (JSON)
              </Button>
            </div>
          )
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {[
            { key: 'all', label: 'Semua' },
            { key: 'demand', label: 'Penjualan & Produksi' },
            { key: 'operations', label: 'Operasional Langsung' },
            { key: 'industry-benchmark', label: 'Benchmark Industri' },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key as any)}
              className={`px-3 py-1.5 rounded-lg border font-medium transition-colors cursor-pointer ${
                activeTab === tab.key
                  ? 'bg-[#3270BC] text-white border-[#3270BC]'
                  : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#F8FAFC]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {showDemand && (
          <div className="inline-flex items-center gap-2 text-xs">
            <span className="text-[#64748B]">Seri grafik:</span>
            <select
              value={seriesSource}
              onChange={(e) => setSeriesSource(e.target.value as any)}
              className="px-2.5 py-1 border border-[#CBD5E1] rounded-lg bg-white text-xs"
            >
              <option value="COMBINED">Semua Data</option>
              <option value="OFFICIAL">Publik Resmi</option>
              <option value="OPERATIONAL">Operasional</option>
            </select>
          </div>
        )}
      </div>

      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      {showDemand && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card
            title="Tren Bulanan"
            subtitle="18 periode terbaru"
            provenance={monthlyProvenance}
            help="Menampilkan penjualan, produksi, dan kendaraan listrik per bulan dari publikasi resmi atau input pengguna."
          >
            <div className="h-72">
              {monthlyChartData.length === 0 ? (
                <EmptyState
                  title="Data bulanan belum tersedia"
                  description="Tambahkan data di halaman Penjualan atau impor workbook resmi."
                />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={monthlyChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={formatAxisCompact} />
                    <Tooltip formatter={(val: any) => formatNumber(Number(val))} />
                    <Legend />
                    <Line type="monotone" dataKey="SALES" name="Penjualan Global" stroke="#3270BC" strokeWidth={2} dot={false} isAnimationActive={false} />
                    <Line type="monotone" dataKey="PRODUCTION" name="Produksi Global" stroke="#0F172A" strokeWidth={2} dot={false} isAnimationActive={false} />
                    <Line type="monotone" dataKey="ELECTRIFIED_SALES" name="Kendaraan Listrik" stroke="#15803D" strokeWidth={2} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
          </Card>

          <Card
            title={`Tren Tahunan${annualRangeLabel}`}
            provenance={annualProvenance}
            help="Rentang mengikuti data tahunan yang tersedia; batas wilayah pelaporan mengalami pembaruan sejak 2022."
          >
            <div className="h-72">
              {annualChartData.length === 0 ? (
                <EmptyState
                  title="Data tahunan belum tersedia"
                  description="Tambahkan data tahunan di halaman Penjualan atau impor workbook resmi."
                />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={annualChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={formatAxisCompact} />
                    <Tooltip formatter={(val: any) => formatNumber(Number(val))} />
                    <Legend />
                    <Bar dataKey="SALES" name="Penjualan Tahunan" fill="#3270BC" isAnimationActive={false} />
                    <Bar dataKey="PRODUCTION" name="Produksi Tahunan" fill="#E8B63E" isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </Card>
        </div>
      )}

      {showOps && (
        <Card
          title="Ringkasan Operasional Langsung"
          help="Diperbarui otomatis dari transaksi modul Pengadaan, Produksi, Persediaan, dan Logistik."
        >
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
              <div className="text-[#64748B]">Realisasi Produksi</div>
              <div className="font-mono font-bold text-base text-[#0F172A] mt-0.5 tabular-nums">
                {liveSummary.productionAttainmentPct ?? 0}%
              </div>
              <div className="text-[11px] text-[#64748B] font-mono">
                {formatNumber(liveSummary.productionCompletedQty ?? 0)} / {formatNumber(liveSummary.productionPlannedQty ?? 0)}
              </div>
            </div>
            <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
              <div className="text-[#64748B]">GRN Kendaraan Jadi</div>
              <div className="font-mono font-bold text-base text-[#0F172A] mt-0.5 tabular-nums">
                {formatNumber(liveSummary.fgGrnPostedQty ?? 0)}
              </div>
              <div className="text-[11px] text-[#64748B]">Unit masuk gudang</div>
            </div>
            <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
              <div className="text-[#64748B]">Pemenuhan Dealer</div>
              <div className="font-mono font-bold text-base text-[#0F172A] mt-0.5 tabular-nums">
                {liveSummary.dealerFulfillmentPct ?? 0}%
              </div>
              <div className="text-[11px] text-[#64748B] font-mono">POD {formatNumber(liveSummary.podDeliveredQty ?? 0)} unit</div>
            </div>
            <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
              <div className="text-[#64748B]">Stok Tersedia</div>
              <div className="font-mono font-bold text-base text-[#0F172A] mt-0.5 tabular-nums">
                {formatNumber(liveSummary.totalInventoryAvailable ?? 0)}
              </div>
              <div className="text-[11px] text-[#64748B] font-mono">Fisik {formatNumber(liveSummary.totalInventoryOnHand ?? 0)}</div>
            </div>
          </div>
        </Card>
      )}

      {showBenchmarks && (
        <Card
          title={`Benchmark Produksi Global (${displayedBenchmarks.length})`}
          provenance={displayedBenchmarks.some((b) => b.data_status === 'INDUSTRY_CONTEXT') ? 'INDUSTRY_CONTEXT' : undefined}
          help="Statistik produksi otomotif global sebagai pembanding pasar, tidak pernah dicampur ke total Toyota. Baris non-resmi dapat dikelola langsung di tabel ini."
          action={
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={benchmarkFilter}
                onChange={(e) => setBenchmarkFilter(e.target.value as any)}
                className="px-2.5 py-1 text-xs border border-[#CBD5E1] rounded-lg bg-white"
              >
                <option value="ALL">Semua Sumber</option>
                <option value="OFFICIAL">Resmi OICA</option>
                <option value="OPERATIONAL">Operasional</option>
              </select>
              {canEditBenchmarks && (
                <Button size="sm" variant="primary" onClick={openCreateBench}>
                  <Plus className="w-3.5 h-3.5" /> Tambah Benchmark
                </Button>
              )}
            </div>
          }
        >
          {displayedBenchmarks.length === 0 ? (
            <EmptyState
              title="Belum ada data benchmark"
              description="Tambahkan baris benchmark langsung atau impor workbook OICA di menu Data & Impor."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Negara / Wilayah</th>
                    <th className="py-2.5 px-3 font-semibold">Kategori</th>
                    <th className="py-2.5 px-3 font-semibold">Periode</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Volume</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Perubahan</th>
                    <th className="py-2.5 px-3 font-semibold">Sumber</th>
                    {canEditBenchmarks && <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {displayedBenchmarks.map((row: any) => {
                    const isOfficial = row.data_status === 'INDUSTRY_CONTEXT' || row.editable === false;
                    return (
                      <tr key={row.benchmark_id} className="hover:bg-[#F8FAFC]">
                        <td className="py-2.5 px-3 font-medium text-[#0F172A]">{row.country_or_region}</td>
                        <td className="py-2.5 px-3 text-[#475569]">{row.vehicle_category}</td>
                        <td className="py-2.5 px-3 font-mono tabular-nums">{row.period_label}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                          {formatNumber(row.ytd_value)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {row.variation_pct !== null && row.variation_pct !== undefined ? `${row.variation_pct}%` : '-'}
                        </td>
                        <td className="py-2.5 px-3">
                          <ProvenanceBadge status={row.is_user_input ? 'USER_INPUT' : row.data_status} />
                        </td>
                        {canEditBenchmarks && (
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            {isOfficial ? (
                              <span className="inline-flex items-center gap-1 text-[11px] text-[#64748B]">
                                <Lock className="w-3 h-3" /> Resmi
                              </span>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <Button size="sm" variant="secondary" onClick={() => openEditBench(row)}>
                                  <Edit3 className="w-3 h-3" /> Ubah
                                </Button>
                                <Button size="sm" variant="ghost" title="Hapus benchmark" aria-label="Hapus benchmark" onClick={() => setDeletingBench(row)}>
                                  <Trash2 className="w-3 h-3 text-[#B91C1C]" />
                                </Button>
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <Modal
        open={benchModalOpen}
        title={editingBench ? `Ubah Benchmark · ${editingBench.country_or_region}` : 'Tambah Benchmark Industri'}
        onClose={() => {
          setBenchModalOpen(false);
          setEditingBench(null);
        }}
      >
        <form onSubmit={handleSaveBench} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Negara / Wilayah</label>
              <input
                type="text"
                required
                value={benchForm.countryOrRegion}
                onChange={(e) => setBenchForm({ ...benchForm, countryOrRegion: e.target.value })}
                placeholder="Indonesia / Jepang / Global"
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Kategori Kendaraan</label>
              <input
                type="text"
                required
                value={benchForm.vehicleCategory}
                onChange={(e) => setBenchForm({ ...benchForm, vehicleCategory: e.target.value })}
                placeholder="Total Vehicles"
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Periode</label>
              <input
                type="text"
                required
                value={benchForm.periodLabel}
                onChange={(e) => setBenchForm({ ...benchForm, periodLabel: e.target.value })}
                placeholder="2026 YTD"
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Volume (unit)</label>
              <input
                type="number"
                required
                min={0}
                step="any"
                value={benchForm.ytdValue}
                onChange={(e) => setBenchForm({ ...benchForm, ytdValue: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Perubahan %</label>
              <input
                type="number"
                step="any"
                value={benchForm.variationPct}
                onChange={(e) => setBenchForm({ ...benchForm, variationPct: e.target.value })}
                placeholder="opsional"
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Catatan (opsional)</label>
            <input
              type="text"
              value={benchForm.notes}
              onChange={(e) => setBenchForm({ ...benchForm, notes: e.target.value })}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setBenchModalOpen(false);
                setEditingBench(null);
              }}
            >
              Batal
            </Button>
            <Button type="submit" size="sm" variant="primary" disabled={savingBench}>
              {savingBench ? 'Menyimpan...' : editingBench ? 'Simpan Perubahan' : 'Simpan Benchmark'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deletingBench)}
        title="Hapus Benchmark"
        message={`Hapus benchmark ${deletingBench?.country_or_region} (${deletingBench?.period_label})?`}
        confirmLabel="Hapus"
        onConfirm={handleDeleteBench}
        onClose={() => setDeletingBench(null)}
      />
    </div>
  );
}

export function DataGovernancePage({ initialSection, detailBatchId }: { initialSection?: string; detailBatchId?: string }) {
  const { hasPermission } = useAuth();
  const activeSection = initialSection || 'sources';
  const [gov, setGov] = useState<any>(null);
  const [jobs, setJobs] = useState<any[]>([]);
  const [lineageData, setLineageData] = useState<any>(null);
  const [lineageFilter, setLineageFilter] = useState({ entityType: '', sourceDocumentCode: '' });
  const [file, setFile] = useState<File | null>(null);
  const [sourceType, setSourceType] = useState('TOYOTA_MONTHLY_RESULTS');
  const [sourceDocumentCode, setSourceDocumentCode] = useState('');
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
    validFrom: new Date().toISOString().slice(0, 10),
    sourceReference: 'Katalog Internal',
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
    apiFetch<any>('/data/governance')
      .then((res) => {
        setGov(res);
        setSourceDocumentCode((prev) => {
          if (prev) return prev;
          const matched = (res.sourceDocuments || []).find((d: any) => d.source_type === sourceType);
          return matched?.document_code || '';
        });
      })
      .catch((e) => setMsg({ tone: 'error', text: e.message }));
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
      form.append('sourceDocumentCode', sourceDocumentCode);
      form.append('file', file);
      const batch = await apiFetch<any>('/data/imports', { method: 'POST', body: form });
      setMsg({ tone: 'success', text: `Batch ${batch.batch_id} diunggah (${batch.row_count} baris). Lanjutkan validasi dan publikasi.` });
      setFile(null);
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unggah workbook gagal.' });
    } finally {
      setBusy(false);
    }
  };

  const handleValidate = async (batchId: string) => {
    try {
      const res = await apiFetch<any>(`/data/imports/${batchId}/validate`, { method: 'POST' });
      setMsg({
        tone: 'success',
        text: `Validasi ${batchId} selesai: ${res.result.accepted_count} diterima, ${res.result.rejected_count} ditolak, ${res.result.duplicate_count} duplikat.`,
      });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Validasi gagal.' });
    }
  };

  const handlePublish = async (batchId: string) => {
    try {
      await apiFetch(`/data/imports/${batchId}/publish`, { method: 'POST' });
      setMsg({ tone: 'success', text: `Batch ${batchId} berhasil dipublikasikan.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Publikasi gagal.' });
    }
  };

  const inspectBatch = async (batchId: string) => {
    try {
      const detail = await apiFetch(`/data/imports/${batchId}`);
      setBatchDetail(detail);
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal memuat detail batch.' });
    }
  };

  const handleResolveIssue = async (issueId: string) => {
    try {
      await apiFetch(`/data/quality-issues/${issueId}/resolve`, {
        method: 'POST',
        body: { status: 'ACCEPTED_EXCEPTION', note: 'Ditinjau oleh pengelola data' },
      });
      load();
      if (batchDetail) inspectBatch(batchDetail.batch_id);
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal menyelesaikan masalah kualitas.' });
    }
  };

  const handleDecideReconciliation = async (reconciliationId: string, selectedSnapshot: 'PRIMARY' | 'INCOMING') => {
    const decisionNote = (reconNotes[reconciliationId] || '').trim();
    if (!decisionNote) {
      setMsg({ tone: 'error', text: 'Isi catatan keputusan terlebih dahulu sebelum memilih snapshot.' });
      return;
    }
    try {
      await apiFetch(`/data/reconciliations/${reconciliationId}/decide`, {
        method: 'POST',
        body: { selectedSnapshot, decisionNote },
      });
      setMsg({ tone: 'success', text: `Rekonsiliasi ${reconciliationId} ditetapkan ke ${formatStatusLabel(selectedSnapshot)}.` });
      load();
      if (batchDetail) inspectBatch(batchDetail.batch_id);
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Keputusan rekonsiliasi gagal.' });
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
        validFrom: new Date().toISOString().slice(0, 10),
        sourceReference: 'Katalog Internal',
        limitationNote: '',
        dataStatus: 'SYNTHETIC',
      });
      setMsg({ tone: 'success', text: 'Parameter baru berhasil dibuat.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal membuat parameter.' });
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
          numericValue:
            editingParam.numeric_value === '' || editingParam.numeric_value === null ? null : Number(editingParam.numeric_value),
          unit: editingParam.unit,
          limitationNote: editingParam.limitation_note,
        },
      });
      setEditingParam(null);
      setMsg({ tone: 'success', text: 'Versi baru parameter berhasil diaktifkan.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal memperbarui parameter.' });
    }
  };

  const handleDeactivateParam = async (paramId: string) => {
    try {
      await apiFetch(`/data/parameters/${paramId}`, {
        method: 'PATCH',
        body: { isActive: false },
      });
      setMsg({ tone: 'success', text: 'Parameter dinonaktifkan.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal menonaktifkan parameter.' });
    }
  };

  if (!gov) return <LoadingState label="Memuat tata kelola data..." />;

  const showSources = activeSection === 'sources';
  const showImports = activeSection === 'sources' || activeSection === 'imports';
  const showQuality = activeSection === 'quality';
  const showLineage = activeSection === 'lineage';
  const showParameters = activeSection === 'parameters';

  return (
    <div className="space-y-5">
      <PageHeader
        title="Data & Impor"
        help="Unggah workbook Excel/CSV untuk validasi dan publikasi terstruktur, selesaikan konflik rekonsiliasi snapshot, telusuri jejak data, dan kelola katalog parameter."
      />

      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {[
          { key: 'sources', label: 'Sumber & Impor', to: '/app/data/sources' },
          { key: 'imports', label: 'Batch & Tugas', to: '/app/data/imports' },
          { key: 'quality', label: `Kualitas & Rekonsiliasi (${(gov.reconciliations?.length || 0) + (gov.qualityIssues?.length || 0)})`, to: '/app/data/quality' },
          { key: 'lineage', label: 'Jejak Data', to: '/app/data/lineage' },
          { key: 'parameters', label: 'Parameter', to: '/app/data/parameters' },
        ].map((tab) => {
          const isCurrent = activeSection === tab.key;
          return (
            <Link
              key={tab.key}
              to={tab.to}
              className={`px-3 py-1.5 rounded-lg border font-medium transition-colors ${
                isCurrent
                  ? 'bg-[#3270BC] text-white border-[#3270BC]'
                  : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#F8FAFC]'
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>

      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      {showSources && (gov.sourceDocuments || []).length > 0 && (
        <Card title="Dokumen Sumber Terdaftar">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2 px-3 font-semibold">Kode</th>
                  <th className="py-2 px-3 font-semibold">Judul</th>
                  <th className="py-2 px-3 font-semibold">Jenis Dataset</th>
                  <th className="py-2 px-3 font-semibold">Sumber</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {gov.sourceDocuments.map((doc: any) => (
                  <tr key={doc.source_document_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2 px-3 font-mono font-semibold text-[#0F172A]">{doc.document_code}</td>
                    <td className="py-2 px-3 text-[#0F172A]">{doc.title}</td>
                    <td className="py-2 px-3 text-[#475569]">{formatDomainToken(doc.source_type)}</td>
                    <td className="py-2 px-3"><ProvenanceBadge status={doc.document_code?.startsWith('USER-') ? 'USER_INPUT' : doc.data_status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {showImports && hasPermission('data.write') && (
        <Card
          title="Impor Workbook (.xlsx / .csv)"
          help="Baris unggahan diproses ke tahap staging dan divalidasi terlebih dahulu sebelum dipublikasikan ke tabel fakta."
        >
          <form onSubmit={handleUpload} className="flex flex-wrap items-end gap-3.5">
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Jenis Dataset</label>
              <select
                value={sourceType}
                onChange={(e) => {
                  const nextType = e.target.value;
                  setSourceType(nextType);
                  const nextSource = (gov.sourceDocuments || []).find((doc: any) => doc.source_type === nextType);
                  setSourceDocumentCode(nextSource?.document_code || '');
                }}
                className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white"
              >
                <option value="TOYOTA_MONTHLY_RESULTS">Data Bulanan/Tahunan Toyota</option>
                <option value="OICA_BENCHMARK">Benchmark Industri OICA</option>
              </select>
            </div>
            <div className="min-w-0 w-full sm:w-auto">
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Dokumen Sumber</label>
              <select
                value={sourceDocumentCode}
                onChange={(e) => setSourceDocumentCode(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white"
                required
              >
                {(gov.sourceDocuments || [])
                  .filter((doc: any) => doc.source_type === sourceType)
                  .map((doc: any) => (
                    <option key={doc.document_code} value={doc.document_code}>
                      {doc.document_code} · {doc.title}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Berkas</label>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="text-xs"
                required
              />
            </div>
            <Button type="submit" size="sm" variant="primary" disabled={busy || !file || !sourceDocumentCode}>
              <FileUp className="w-3.5 h-3.5" /> {busy ? 'Mengunggah...' : 'Unggah Batch'}
            </Button>
          </form>
        </Card>
      )}

      {showImports && (
        <Card title={`Batch Impor (${gov.importBatches.length})`}>
          {gov.importBatches.length === 0 ? (
            <EmptyState title="Belum ada batch impor" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Batch ID</th>
                    <th className="py-2.5 px-3 font-semibold">Berkas</th>
                    <th className="py-2.5 px-3 font-semibold">Dataset</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Baris (OK/Tolak/Dup)</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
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
                            <Eye className="w-3 h-3" /> Periksa
                          </Button>
                          {hasPermission('data.write') && b.status === 'STAGED' && (
                            <Button size="sm" variant="secondary" onClick={() => handleValidate(b.batch_id)}>
                              <Play className="w-3 h-3" /> Validasi
                            </Button>
                          )}
                          {hasPermission('data.write') && b.status === 'VALIDATED' && (
                            <Button size="sm" variant="primary" onClick={() => handlePublish(b.batch_id)}>
                              Publikasikan
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {activeSection === 'imports' && (
        <Card
          title={`Status Tugas (${jobs.length})`}
          help="Worker menjalankan validasi impor, forecast, dan MRP di proses aplikasi."
        >
          {jobs.length === 0 ? (
            <EmptyState title="Belum ada riwayat tugas" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-2 px-3 font-semibold">ID Tugas</th>
                    <th className="py-2 px-3 font-semibold">Jenis</th>
                    <th className="py-2 px-3 font-semibold">Referensi</th>
                    <th className="py-2 px-3 font-semibold">Status</th>
                    <th className="py-2 px-3 font-semibold text-right">Progres</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {jobs.map((j) => (
                    <tr key={j.job_id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2 px-3 font-mono font-semibold text-[#0F172A]">{j.job_id}</td>
                      <td className="py-2 px-3">{formatDomainToken(j.job_type)}</td>
                      <td className="py-2 px-3 font-mono text-[#475569]">{j.request_ref || '-'}</td>
                      <td className="py-2 px-3"><StatusBadge status={j.status} /></td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{j.progress_pct ?? 0}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {showQuality && (
        <>
          <Card
            title={`Rekonsiliasi Snapshot (${(gov.reconciliations || []).length})`}
            help="Menentukan apakah data lama (Data utama) dipertahankan atau ditimpa oleh unggahan baru (Data masuk) saat publikasi."
          >
            {(gov.reconciliations || []).length === 0 ? (
              <EmptyState title="Tidak ada konflik snapshot" />
            ) : (
              <div className="space-y-2.5">
                {gov.reconciliations.map((rec: any) => (
                  <div
                    key={rec.reconciliation_id}
                    className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-[#0F172A]">{rec.natural_key}</span>
                        <StatusBadge status={rec.selected_snapshot || 'INCOMING'} />
                        <span className="text-[#64748B]">Batch {rec.batch_id} vs {rec.comparison_snapshot_code}</span>
                      </div>
                      <div className="font-mono tabular-nums text-[#475569] mt-1">
                        Utama: {formatNumber(rec.primary_value)} · Masuk: {formatNumber(rec.comparison_value)} · Selisih:{' '}
                        {formatNumber(rec.variance)}
                      </div>
                      {rec.decision_note && <div className="text-[#475569] mt-0.5">Catatan: {rec.decision_note}</div>}
                    </div>
                    {hasPermission('data.write') && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          placeholder="Catatan keputusan..."
                          value={reconNotes[rec.reconciliation_id] || ''}
                          onChange={(e) => setReconNotes({ ...reconNotes, [rec.reconciliation_id]: e.target.value })}
                          className="px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white w-48"
                        />
                        <Button size="sm" variant="secondary" onClick={() => handleDecideReconciliation(rec.reconciliation_id, 'PRIMARY')}>
                          Pertahankan Utama
                        </Button>
                        <Button size="sm" variant="primary" onClick={() => handleDecideReconciliation(rec.reconciliation_id, 'INCOMING')}>
                          Pakai Data Masuk
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card title={`Masalah Kualitas Data (${gov.qualityIssues.length})`}>
            {gov.qualityIssues.length === 0 ? (
              <EmptyState title="Tidak ada masalah kualitas data" />
            ) : (
              <div className="divide-y divide-[#EEF2F6]">
                {gov.qualityIssues.map((q: any) => (
                  <div key={q.issue_id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <span className="font-mono font-semibold">{q.row_reference}</span> ·{' '}
                      <span className="text-[#991B1B]">{q.message}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusBadge status={q.resolution_status} />
                      {hasPermission('data.write') && q.resolution_status === 'OPEN' && (
                        <Button size="sm" variant="secondary" onClick={() => handleResolveIssue(q.issue_id)}>
                          Terima Pengecualian
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}

      {showLineage && (
        <Card
          title="Pemeriksa Jejak Data"
          help="Menelusuri asal dokumen, sheet, dan nomor baris hingga rencana permintaan dan produksi di hilir."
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
                <option value="">Semua Entitas</option>
                <option value="PUBLIC_SUPPLY_FACT">Fakta Pasok Publik</option>
                <option value="OICA_BENCHMARK">Benchmark OICA</option>
              </select>
              <input
                type="text"
                placeholder="Kode dokumen..."
                value={lineageFilter.sourceDocumentCode}
                onChange={(e) => setLineageFilter({ ...lineageFilter, sourceDocumentCode: e.target.value })}
                className="px-2.5 py-1 border border-[#CBD5E1] rounded-lg w-36 bg-white"
              />
              <Button size="sm" variant="secondary" onClick={() => loadLineage()}>
                <Search className="w-3 h-3" /> Cari
              </Button>
            </div>
          }
        >
          {lineageData ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                  <div className="text-[#64748B]">Forecast Hilir</div>
                  <div className="font-mono font-bold text-base text-[#0F172A] mt-0.5">
                    {lineageData.downstream.forecastRunsCount}
                  </div>
                </div>
                <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                  <div className="text-[#64748B]">Rencana Permintaan</div>
                  <div className="font-mono font-bold text-base text-[#0F172A] mt-0.5">
                    {lineageData.downstream.demandPlansCount}
                  </div>
                </div>
                <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                  <div className="text-[#64748B]">Rencana Produksi</div>
                  <div className="font-mono font-bold text-base text-[#0F172A] mt-0.5">
                    {lineageData.downstream.productionPlansCount}
                  </div>
                </div>
              </div>
              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0] sticky top-0">
                    <tr>
                      <th className="py-2 px-3 font-semibold">Entitas</th>
                      <th className="py-2 px-3 font-semibold">Dokumen</th>
                      <th className="py-2 px-3 font-semibold">Berkas / Sheet / Baris</th>
                      <th className="py-2 px-3 font-semibold">Periode</th>
                      <th className="py-2 px-3 font-semibold">Sumber</th>
                      <th className="py-2 px-3 font-semibold">Dicatat oleh</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {(lineageData.records || []).slice(0, 50).map((r: any) => (
                      <tr key={r.lineage_id} className="hover:bg-[#F8FAFC]">
                        <td className="py-2 px-3 font-mono">{formatDomainToken(r.entity_type)} ({r.entity_id})</td>
                        <td className="py-2 px-3 font-mono font-semibold text-[#0F172A]">{r.source_document_code}</td>
                        <td className="py-2 px-3 text-[#475569]">
                          {r.source_file} · {r.source_sheet_or_page} · {r.source_row_reference}
                        </td>
                        <td className="py-2 px-3 font-mono">{r.source_period}</td>
                        <td className="py-2 px-3">
                          <ProvenanceBadge status={r.source_sheet_or_page === 'MANUAL_CRUD' ? 'USER_INPUT' : r.data_status} />
                        </td>
                        <td className="py-2 px-3 text-[#475569]">
                          <div>{r.created_by_name || r.created_by || '-'}</div>
                          <div className="font-mono text-[10px] text-[#64748B]">
                            {r.created_at ? r.created_at.slice(0, 16).replace('T', ' ') : '-'}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <LoadingState label="Memuat jejak data..." />
          )}
        </Card>
      )}

      {showParameters && (
        <Card
          title={`Katalog Parameter (${gov.parameters.length})`}
          provenance="CASE_REFERENCE"
          help="Parameter referensi logistik dan operasional (mis. massa kendaraan untuk estimasi CO2e). Perubahan menciptakan versi baru untuk menjaga ketertelusuran."
          action={
            hasPermission('data.write') && (
              <Button size="sm" variant="primary" onClick={() => setShowNewParam(true)}>
                <Plus className="w-3.5 h-3.5" /> Tambah Parameter
              </Button>
            )
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Kode</th>
                  <th className="py-2.5 px-3 font-semibold">Parameter</th>
                  <th className="py-2.5 px-3 font-semibold">Nilai</th>
                  <th className="py-2.5 px-3 font-semibold">Cakupan</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">Catatan</th>
                  {hasPermission('data.write') && <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>}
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
                              <Edit3 className="w-3 h-3" /> Ubah
                            </Button>
                            <Button size="sm" variant="secondary" onClick={() => handleDeactivateParam(p.parameter_id)}>
                              Nonaktifkan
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
      )}

      <Modal open={Boolean(batchDetail)} title={`Detail Batch · ${batchDetail?.batch_id || ''}`} onClose={() => setBatchDetail(null)}>
        {batchDetail && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-3 p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
              <span className="font-semibold text-[#0F172A]">{batchDetail.file_name}</span>
              <StatusBadge status={batchDetail.status} />
              <span className="font-mono text-[#475569]">
                Diterima {batchDetail.accepted_count} · Ditolak {batchDetail.rejected_count} · Duplikat {batchDetail.duplicate_count}
              </span>
            </div>

            <div>
              <div className="font-semibold text-[#0F172A] mb-1.5">Baris Staging ({(batchDetail.rows || []).length})</div>
              <div className="overflow-x-auto max-h-52 overflow-y-auto border border-[#E2E8F0] rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0] sticky top-0">
                    <tr>
                      <th className="py-2 px-2.5 font-semibold">Baris</th>
                      <th className="py-2 px-2.5 font-semibold">Sheet</th>
                      <th className="py-2 px-2.5 font-semibold">Validasi</th>
                      <th className="py-2 px-2.5 font-semibold">Data</th>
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
                <div className="font-semibold text-[#0F172A] mb-1.5">Masalah Kualitas ({batchDetail.issues.length})</div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {batchDetail.issues.map((q: any) => (
                    <div key={q.issue_id} className="p-2 bg-[#FEF2F2] border border-[#FECACA] rounded flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-semibold">{q.row_reference}</span> ·{' '}
                        <span className="text-[#991B1B]">{q.message}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <StatusBadge status={q.resolution_status} />
                        {hasPermission('data.write') && q.resolution_status === 'OPEN' && (
                          <Button size="sm" variant="secondary" onClick={() => handleResolveIssue(q.issue_id)}>
                            Terima
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(batchDetail.reconciliations || []).length > 0 && (
              <div>
                <div className="font-semibold text-[#0F172A] mb-1.5">Rekonsiliasi ({batchDetail.reconciliations.length})</div>
                <div className="space-y-2">
                  {batchDetail.reconciliations.map((rec: any) => (
                    <div key={rec.reconciliation_id} className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-[#0F172A]">{rec.natural_key}</span>
                        <StatusBadge status={rec.selected_snapshot || 'INCOMING'} />
                      </div>
                      <div className="font-mono text-[11px] text-[#475569]">
                        Utama ({rec.comparison_snapshot_code}): {rec.primary_value} · Masuk: {rec.comparison_value} · Selisih:{' '}
                        {rec.variance}
                      </div>
                      {hasPermission('data.write') && (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            placeholder="Catatan keputusan..."
                            value={reconNotes[rec.reconciliation_id] || ''}
                            onChange={(e) => setReconNotes({ ...reconNotes, [rec.reconciliation_id]: e.target.value })}
                            className="px-2 py-1 border border-[#CBD5E1] rounded bg-white flex-1"
                          />
                          <Button size="sm" variant="secondary" onClick={() => handleDecideReconciliation(rec.reconciliation_id, 'PRIMARY')}>
                            Utama
                          </Button>
                          <Button size="sm" variant="primary" onClick={() => handleDecideReconciliation(rec.reconciliation_id, 'INCOMING')}>
                            Masuk
                          </Button>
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

      <Modal open={showNewParam} title="Tambah Parameter" onClose={() => setShowNewParam(false)}>
        <form onSubmit={handleCreateParam} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Kode Parameter</label>
              <input
                type="text"
                required
                value={newParam.parameterCode}
                onChange={(e) => setNewParam({ ...newParam, parameterCode: e.target.value })}
                placeholder="LOG_BUFFER_DAYS"
                className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Nama Parameter</label>
              <input
                type="text"
                required
                value={newParam.parameterName}
                onChange={(e) => setNewParam({ ...newParam, parameterName: e.target.value })}
                className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Teks Nilai</label>
              <input
                type="text"
                required
                value={newParam.valueText}
                onChange={(e) => setNewParam({ ...newParam, valueText: e.target.value })}
                className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Nilai Numerik</label>
              <input
                type="number"
                step="any"
                value={newParam.numericValue}
                onChange={(e) => setNewParam({ ...newParam, numericValue: e.target.value })}
                className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Satuan</label>
              <input
                type="text"
                required
                value={newParam.unit}
                onChange={(e) => setNewParam({ ...newParam, unit: e.target.value })}
                className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Cakupan Pasar</label>
              <input
                type="text"
                required
                value={newParam.marketScope}
                onChange={(e) => setNewParam({ ...newParam, marketScope: e.target.value })}
                className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Klasifikasi</label>
              <select
                value={newParam.dataStatus}
                onChange={(e) => setNewParam({ ...newParam, dataStatus: e.target.value })}
                className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
              >
                <option value="SYNTHETIC">Baseline</option>
                <option value="CASE_REFERENCE">Referensi Kasus</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Catatan Batasan</label>
            <input
              type="text"
              value={newParam.limitationNote}
              onChange={(e) => setNewParam({ ...newParam, limitationNote: e.target.value })}
              className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <Button type="submit" variant="primary" className="w-full">
            Simpan Parameter
          </Button>
        </form>
      </Modal>

      <Modal open={Boolean(editingParam)} title={`Ubah Parameter · ${editingParam?.parameter_code || ''}`} onClose={() => setEditingParam(null)}>
        {editingParam && (
          <form onSubmit={handleUpdateParam} className="space-y-3 text-xs">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1">Teks Nilai</label>
                <input
                  type="text"
                  required
                  value={editingParam.value_text}
                  onChange={(e) => setEditingParam({ ...editingParam, value_text: e.target.value })}
                  className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Nilai Numerik</label>
                <input
                  type="number"
                  step="any"
                  value={editingParam.numeric_value ?? ''}
                  onChange={(e) => setEditingParam({ ...editingParam, numeric_value: e.target.value })}
                  className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Satuan</label>
                <input
                  type="text"
                  required
                  value={editingParam.unit}
                  onChange={(e) => setEditingParam({ ...editingParam, unit: e.target.value })}
                  className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Catatan Batasan</label>
              <input
                type="text"
                value={editingParam.limitation_note || ''}
                onChange={(e) => setEditingParam({ ...editingParam, limitation_note: e.target.value })}
                className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <Button type="submit" variant="primary" className="w-full">
              Aktifkan Versi Baru
            </Button>
          </form>
        )}
      </Modal>
    </div>
  );
}

export function AdminPage({ initialSection }: { initialSection?: string }) {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('admin.users');
  const canReadAudit = hasPermission('audit.read', 'admin.users');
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
  const [masterModalMode, setMasterModalMode] = useState<'CREATE' | 'EDIT' | null>(null);
  const [editingMasterId, setEditingMasterId] = useState<string | null>(null);
  const [masterForm, setMasterForm] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const regionScopeOptions = useMemo(() => {
    const raw: any[] = masterData?.regions || [];
    if (raw.length > 0) {
      return raw.map((r) => ({ code: r.region_code as string, label: formatDomainToken(r.region_code) || r.region_name }));
    }
    return FALLBACK_REGION_CODES.map((code) => ({ code, label: formatDomainToken(code) }));
  }, [masterData]);

  const defaultRegionId = masterData?.regions?.[0]?.region_id || '';

  const loadAudit = (params = auditQuery) => {
    if (!canReadAudit) return;
    const sp = new URLSearchParams();
    sp.set('page', String(params.page));
    sp.set('page_size', '25');
    if (params.q.trim()) sp.set('q', params.q.trim());
    if (params.entityType) sp.set('entity_type', params.entityType);
    apiFetch(`/admin/audit-logs?${sp.toString()}`).then(setAudit).catch(() => {});
  };

  const load = () => {
    if (canManage) {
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
      setMsg({ tone: 'success', text: `Akun ${newUser.email} berhasil dibuat.` });
      setNewUser({ email: '', displayName: '', roleId: 'ROLE_SALES_PLANNER', supplierId: '', regionScope: 'GLOBAL', password: '' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal membuat akun pengguna.' });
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
      setMsg({ tone: 'success', text: 'Akun pengguna diperbarui.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal memperbarui akun.' });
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
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal mengubah status akun.' });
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
      setMsg({ tone: 'success', text: `Izin peran ${editingRole.role_name} diperbarui.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal menyimpan izin peran.' });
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
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal mengubah kebijakan.' });
    }
  };

  const handleSaveSystemSetting = async (key: string) => {
    try {
      await apiFetch(`/admin/system-settings/${encodeURIComponent(key)}`, {
        method: 'PATCH',
        body: { settingValue: sysValues[key] ?? '' },
      });
      setMsg({ tone: 'success', text: `Pengaturan ${key} disimpan.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal menyimpan pengaturan.' });
    }
  };

  const openCreateMaster = () => {
    setEditingMasterId(null);
    const defaults: Record<MasterEntityType, Record<string, string>> = {
      MODEL: { modelCode: '', modelName: '', variantCode: 'STD', categoryName: 'Hybrid SUV', abcClass: 'A' },
      PART: { partCode: '', partName: '', category: 'POWERTRAIN', unit: 'units' },
      WAREHOUSE: { warehouseCode: '', warehouseName: '', warehouseType: 'MIXED', regionId: defaultRegionId, locationLabel: '' },
      FACTORY: { factoryCode: '', factoryName: '', regionId: defaultRegionId, locationLabel: '', processScope: 'Perakitan Akhir' },
      DEALER: { dealerCode: '', dealerName: '', regionId: defaultRegionId, warehouseId: '', locationLabel: '' },
      CARRIER: { carrierCode: '', carrierName: '', supportedModes: 'ROAD,SEA' },
      SUPPLIER: { supplierCode: '', supplierName: '', regionId: defaultRegionId, category: 'POWERTRAIN', contactName: '', contactEmail: '' },
    };
    setMasterForm(defaults[masterTab]);
    setMasterModalMode('CREATE');
  };

  const openEditMaster = (raw: any) => {
    if (masterTab === 'MODEL') {
      setEditingMasterId(raw.model_id);
      setMasterForm({
        modelCode: raw.model_code || '',
        modelName: raw.model_name || '',
        variantCode: raw.variant_code || 'STD',
        categoryName: raw.category_name || '',
        abcClass: raw.abc_class || 'A',
      });
    } else if (masterTab === 'PART') {
      setEditingMasterId(raw.part_id);
      setMasterForm({
        partCode: raw.part_code || '',
        partName: raw.part_name || '',
        category: raw.category || '',
        unit: raw.unit || 'units',
      });
    } else if (masterTab === 'WAREHOUSE') {
      setEditingMasterId(raw.warehouse_id);
      setMasterForm({
        warehouseCode: raw.warehouse_code || '',
        warehouseName: raw.warehouse_name || '',
        warehouseType: raw.warehouse_type || 'MIXED',
        regionId: raw.region_id || defaultRegionId,
        locationLabel: raw.location_label || '',
      });
    } else if (masterTab === 'FACTORY') {
      setEditingMasterId(raw.factory_id);
      setMasterForm({
        factoryCode: raw.factory_code || '',
        factoryName: raw.factory_name || '',
        regionId: raw.region_id || defaultRegionId,
        locationLabel: raw.location_label || '',
        processScope: raw.process_scope || '',
      });
    } else if (masterTab === 'DEALER') {
      setEditingMasterId(raw.dealer_id);
      setMasterForm({
        dealerCode: raw.dealer_code || '',
        dealerName: raw.dealer_name || '',
        regionId: raw.region_id || defaultRegionId,
        warehouseId: raw.warehouse_id || '',
        locationLabel: raw.location_label || '',
      });
    } else if (masterTab === 'CARRIER') {
      setEditingMasterId(raw.carrier_id);
      setMasterForm({
        carrierCode: raw.carrier_code || '',
        carrierName: raw.carrier_name || '',
        supportedModes: raw.supported_modes || 'ROAD',
      });
    } else if (masterTab === 'SUPPLIER') {
      setEditingMasterId(raw.supplier_id);
      setMasterForm({
        supplierCode: raw.supplier_code || '',
        supplierName: raw.supplier_name || '',
        regionId: raw.region_id || defaultRegionId,
        category: raw.category || '',
        contactName: raw.contact_name || '',
        contactEmail: raw.contact_email || '',
      });
    }
    setMasterModalMode('EDIT');
  };

  const handleSaveMaster = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      const payload = { ...masterForm };
      if (masterTab === 'DEALER' && !payload.warehouseId) {
        delete payload.warehouseId;
      }
      if (masterModalMode === 'EDIT' && editingMasterId) {
        delete payload.modelCode;
        delete payload.partCode;
        delete payload.warehouseCode;
        delete payload.factoryCode;
        delete payload.dealerCode;
        delete payload.carrierCode;
        delete payload.supplierCode;
        await apiFetch(`/admin/master-data/${masterTab}/${editingMasterId}`, {
          method: 'PATCH',
          body: payload,
        });
        setMsg({ tone: 'success', text: `${formatDomainToken(masterTab)} berhasil diperbarui.` });
      } else {
        await apiFetch(`/admin/master-data/${masterTab}`, {
          method: 'POST',
          body: payload,
        });
        setMsg({ tone: 'success', text: `${formatDomainToken(masterTab)} berhasil ditambahkan.` });
      }
      setMasterModalMode(null);
      setEditingMasterId(null);
      setMasterForm({});
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal menyimpan data master.' });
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
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal mengubah status data master.' });
    }
  };

  const masterRows = useMemo(() => {
    if (!masterData) return [];
    if (masterTab === 'MODEL') {
      return (masterData.models || []).map((m: any) => ({
        id: m.model_id,
        code: m.model_code,
        name: m.model_name,
        meta: `${m.category_name} · Kelas ${m.abc_class}`,
        status: m.status,
        raw: m,
      }));
    }
    if (masterTab === 'PART') {
      return (masterData.parts || []).map((p: any) => ({
        id: p.part_id,
        code: p.part_code,
        name: p.part_name,
        meta: `${p.category} · ${p.unit}`,
        status: p.status,
        raw: p,
      }));
    }
    if (masterTab === 'WAREHOUSE') {
      return (masterData.warehouses || []).map((w: any) => ({
        id: w.warehouse_id,
        code: w.warehouse_code,
        name: w.warehouse_name,
        meta: `${formatDomainToken(w.warehouse_type)} · ${w.location_label}`,
        status: w.status,
        raw: w,
      }));
    }
    if (masterTab === 'FACTORY') {
      return (masterData.factories || []).map((f: any) => ({
        id: f.factory_id,
        code: f.factory_code,
        name: f.factory_name,
        meta: `${f.process_scope || 'Manufaktur'} · ${f.location_label}`,
        status: f.status,
        raw: f,
      }));
    }
    if (masterTab === 'DEALER') {
      return (masterData.dealers || []).map((d: any) => ({
        id: d.dealer_id,
        code: d.dealer_code,
        name: d.dealer_name,
        meta: d.location_label,
        status: d.status,
        raw: d,
      }));
    }
    if (masterTab === 'CARRIER') {
      return (masterData.carriers || []).map((c: any) => ({
        id: c.carrier_id,
        code: c.carrier_code,
        name: c.carrier_name,
        meta: c.supported_modes,
        status: c.status,
        raw: c,
      }));
    }
    return (masterData.suppliers || []).map((s: any) => ({
      id: s.supplier_id,
      code: s.supplier_code,
      name: s.supplier_name,
      meta: `${s.category} · ${s.contact_email}`,
      status: s.status,
      raw: s,
    }));
  }, [masterData, masterTab]);

  const tabs = canManage
    ? [
        { key: 'users', label: 'Pengguna', to: '/app/admin/users' },
        { key: 'roles', label: 'Peran & Izin', to: '/app/admin/roles' },
        { key: 'master-data', label: 'Data Master', to: '/app/admin/master-data' },
        { key: 'workflow-settings', label: 'Kebijakan Alur Kerja', to: '/app/admin/workflow-settings' },
        { key: 'system-settings', label: 'Pengaturan Sistem', to: '/app/admin/system-settings' },
        { key: 'audit-logs', label: 'Log Audit', to: '/app/admin/audit-logs' },
      ]
    : [{ key: 'audit-logs', label: 'Log Audit', to: '/app/admin/audit-logs' }];
  const activeSection = canManage ? initialSection || 'users' : 'audit-logs';

  return (
    <div className="space-y-5">
      <PageHeader
        title={canManage ? 'Administrasi' : 'Log Audit'}
        help={
          canManage
            ? 'Kelola akun internal/pemasok, matriks izin peran, katalog data master, kebijakan persetujuan, pengaturan sistem, dan log audit.'
            : 'Riwayat aktivitas audit dan transisi alur kerja yang tercatat pada sistem.'
        }
      />

      {tabs.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {tabs.map((tab) => {
            const isCurrent = activeSection === tab.key;
            return (
              <Link
                key={tab.key}
                to={tab.to}
                className={`px-3 py-1.5 rounded-lg border font-medium transition-colors ${
                  isCurrent
                    ? 'bg-[#3270BC] text-white border-[#3270BC]'
                    : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </div>
      )}

      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      {activeSection === 'users' && userData && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card title="Buat Akun Pengguna" className="lg:col-span-4">
            <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={newUser.email}
                  onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                  className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Nama Tampilan</label>
                <input
                  type="text"
                  required
                  value={newUser.displayName}
                  onChange={(e) => setNewUser({ ...newUser, displayName: e.target.value })}
                  className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Peran</label>
                  <select
                    value={newUser.roleId}
                    onChange={(e) => setNewUser({ ...newUser, roleId: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {userData.roles.map((r: any) => (
                      <option key={r.role_id} value={r.role_id}>
                        {r.role_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Cakupan Wilayah</label>
                  <select
                    value={newUser.regionScope}
                    onChange={(e) => setNewUser({ ...newUser, regionScope: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {regionScopeOptions.map((rs) => (
                      <option key={rs.code} value={rs.code}>
                        {rs.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {newUser.roleId === 'ROLE_SUPPLIER_PORTAL' && (
                <div>
                  <label className="block font-semibold mb-1">Pemasok Terkait</label>
                  <select
                    value={newUser.supplierId}
                    onChange={(e) => setNewUser({ ...newUser, supplierId: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                    required
                  >
                    <option value="">Pilih pemasok...</option>
                    {(masterData?.suppliers || []).map((s: any) => (
                      <option key={s.supplier_id} value={s.supplier_id}>
                        {s.supplier_name} ({s.supplier_code})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-semibold mb-1">Kata Sandi Awal (min. 10 karakter)</label>
                <input
                  type="password"
                  required
                  minLength={10}
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <Button type="submit" variant="primary" size="sm" className="w-full">
                Buat Akun
              </Button>
            </form>
          </Card>

          <Card title={`Daftar Akun (${userData.users.length})`} className="lg:col-span-8">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Pengguna</th>
                    <th className="py-2.5 px-3 font-semibold">Peran</th>
                    <th className="py-2.5 px-3 font-semibold">Cakupan</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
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
                      <td className="py-2.5 px-3 font-mono text-[#475569]">
                        {u.supplier_id || (u.region_scope ? formatDomainToken(u.region_scope) : 'Global')}
                      </td>
                      <td className="py-2.5 px-3"><StatusBadge status={u.status} /></td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button size="sm" variant="secondary" onClick={() => setEditingUser({ ...u })}>
                            <Edit3 className="w-3 h-3" /> Ubah
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => toggleUserStatus(u)}>
                            {u.status === 'ACTIVE' ? 'Nonaktifkan' : 'Aktifkan'}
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

      {activeSection === 'roles' && rolesData && (
        <Card
          title="Matriks Izin Peran"
          help="Atur hak akses granular untuk setiap peran operasional. Peran Administrator Sistem terkunci agar akses pemulihan tetap terjaga."
        >
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {rolesData.roles.map((r: any) => (
              <div
                key={r.role_id}
                className="p-3.5 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] flex items-center justify-between gap-3"
              >
                <div>
                  <div className="text-xs font-semibold text-[#0F172A]">{r.role_name}</div>
                  <div className="text-[11px] text-[#64748B] mt-0.5 font-mono">{r.permissions.length} izin</div>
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
                  <KeyRound className="w-3 h-3" /> {r.role_code === 'SYSTEM_ADMIN' ? 'Terkunci' : 'Atur Izin'}
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {activeSection === 'workflow-settings' && settings && (
        <Card
          title="Kebijakan Persetujuan"
          help="Mengatur apakah pengaju dokumen diperbolehkan menyetujui pengajuannya sendiri untuk masing-masing tipe entitas."
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {settings.workflowSettings.map((ws: any) => (
              <div
                key={ws.setting_id}
                className="p-3 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] flex items-center justify-between gap-3"
              >
                <div>
                  <div className="text-xs font-semibold text-[#0F172A]">{formatDomainToken(ws.entity_type)}</div>
                  <div className="text-[11px] text-[#64748B] mt-0.5">
                    Persetujuan mandiri: {ws.prevent_self_approval ? 'Diblokir' : 'Diizinkan'}
                  </div>
                </div>
                <Button size="sm" variant="secondary" onClick={() => toggleSelfApproval(ws)}>
                  <RefreshCw className="w-3 h-3" /> Ubah
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {activeSection === 'system-settings' && settings && (
        <Card
          title="Pengaturan Sistem"
          help="Konfigurasi batas unggahan berkas, retensi data, dan ambang operasional sistem."
        >
          <div className="space-y-2.5">
            {(settings.systemSettings || []).map((ss: any) => (
              <div
                key={ss.setting_key}
                className="p-3 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-mono font-semibold text-[#0F172A] flex items-center gap-1.5">
                    <Settings className="w-3 h-3 text-[#3270BC]" /> {ss.setting_key}
                  </div>
                  <div className="text-[11px] text-[#64748B] truncate">{ss.description || 'Kunci konfigurasi sistem'}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    type="text"
                    value={sysValues[ss.setting_key] ?? ''}
                    onChange={(e) => setSysValues({ ...sysValues, [ss.setting_key]: e.target.value })}
                    className="w-28 px-2 py-1 border border-[#CBD5E1] rounded-lg bg-white font-mono text-xs"
                  />
                  <Button size="sm" variant="secondary" onClick={() => handleSaveSystemSetting(ss.setting_key)}>
                    Simpan
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {activeSection === 'master-data' && masterData && (
        <Card
          title="Katalog Data Master"
          help="Kelola entitas master secara dinamis (tambah, ubah, aktif/nonaktif) tanpa memerlukan file Excel baru."
          action={
            <Button size="sm" variant="primary" onClick={openCreateMaster}>
              <Plus className="w-3.5 h-3.5" /> Tambah {formatDomainToken(masterTab)}
            </Button>
          }
        >
          <div className="flex flex-wrap items-center gap-1.5 mb-4">
            {MASTER_ENTITY_TABS.map((t) => (
              <Button key={t} size="sm" variant={masterTab === t ? 'primary' : 'secondary'} onClick={() => setMasterTab(t)}>
                {formatDomainToken(t)}
              </Button>
            ))}
          </div>

          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0] sticky top-0">
                <tr>
                  <th className="py-2 px-3 font-semibold">Kode</th>
                  <th className="py-2 px-3 font-semibold">Nama</th>
                  <th className="py-2 px-3 font-semibold">Rincian</th>
                  <th className="py-2 px-3 font-semibold">Status</th>
                  <th className="py-2 px-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {masterRows.map((row: any) => (
                  <tr key={row.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2 px-3 font-mono font-semibold text-[#0F172A]">{row.code}</td>
                    <td className="py-2 px-3 font-medium">{row.name}</td>
                    <td className="py-2 px-3 text-[#475569]">{row.meta}</td>
                    <td className="py-2 px-3"><StatusBadge status={row.status} /></td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Button size="sm" variant="secondary" onClick={() => openEditMaster(row.raw)}>
                          <Edit3 className="w-3 h-3" /> Ubah
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => toggleMasterStatus(masterTab, row.id, row.status)}>
                          {row.status === 'ACTIVE' ? 'Nonaktifkan' : 'Aktifkan'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {activeSection === 'audit-logs' && audit && (
        <Card
          title="Aktivitas & Alur Kerja"
          action={
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <Button size="sm" variant={auditView === 'AUDIT' ? 'primary' : 'secondary'} onClick={() => setAuditView('AUDIT')}>
                <Database className="w-3 h-3" /> Log Audit ({audit.pagination?.total ?? audit.auditLogs.length})
              </Button>
              <Button size="sm" variant={auditView === 'WORKFLOW' ? 'primary' : 'secondary'} onClick={() => setAuditView('WORKFLOW')}>
                Peristiwa Alur Kerja ({(audit.workflowEvents || []).length})
              </Button>
            </div>
          }
        >
          {auditView === 'AUDIT' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="text"
                  placeholder="Cari email, ID entitas, atau aksi..."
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
                  <option value="">Semua Entitas</option>
                  <option value="DEMAND_PLAN">Rencana Permintaan</option>
                  <option value="PURCHASE_ORDER">Pesanan Pembelian</option>
                  <option value="PRODUCTION_PLAN">Rencana Produksi</option>
                  <option value="STOCK_TRANSFER">Transfer Stok</option>
                  <option value="SHIPMENT">Pengiriman</option>
                  <option value="USER">Pengguna</option>
                  <option value="APPROVAL">Persetujuan</option>
                </select>
                <Button size="sm" variant="secondary" onClick={() => loadAudit({ ...auditQuery, page: 1 })}>
                  <Search className="w-3 h-3" /> Cari
                </Button>
              </div>
              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0] sticky top-0">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Waktu</th>
                      <th className="py-2.5 px-3 font-semibold">Pelaku</th>
                      <th className="py-2.5 px-3 font-semibold">Aksi</th>
                      <th className="py-2.5 px-3 font-semibold">Entitas</th>
                      <th className="py-2.5 px-3 font-semibold">Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {audit.auditLogs.map((l: any) => (
                      <tr key={l.audit_id} className="hover:bg-[#F8FAFC]">
                        <td className="py-2.5 px-3 font-mono tabular-nums text-[11px] text-[#64748B]">
                          {l.occurred_at.slice(0, 19).replace('T', ' ')}
                        </td>
                        <td className="py-2.5 px-3 text-[#0F172A]">{l.actor_email}</td>
                        <td className="py-2.5 px-3 font-semibold text-[#0F172A]">{formatDomainToken(l.action)}</td>
                        <td className="py-2.5 px-3 text-[#475569]">
                          {formatDomainToken(l.entity_type)} ({l.entity_id})
                        </td>
                        <td className="py-2.5 px-3 text-[#475569]">{l.reason || l.request_id}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {audit.pagination && (
                <div className="flex items-center justify-between text-xs text-[#64748B] pt-2">
                  <span>
                    Halaman {audit.pagination.page} dari {audit.pagination.totalPages} ({audit.pagination.total} catatan)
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
                      Sebelumnya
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
                      Selanjutnya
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
                    <th className="py-2 px-3 font-semibold">Waktu</th>
                    <th className="py-2 px-3 font-semibold">Entitas</th>
                    <th className="py-2 px-3 font-semibold">Peristiwa</th>
                    <th className="py-2 px-3 font-semibold">Perubahan Status</th>
                    <th className="py-2 px-3 font-semibold">Pelaku</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {(audit.workflowEvents || []).map((ev: any) => (
                    <tr key={ev.event_id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2 px-3 font-mono text-[11px] text-[#64748B]">
                        {ev.occurred_at?.slice(0, 19).replace('T', ' ')}
                      </td>
                      <td className="py-2 px-3 font-mono">
                        {formatDomainToken(ev.aggregate_type)} ({ev.aggregate_id})
                      </td>
                      <td className="py-2 px-3 font-semibold">{formatDomainToken(ev.event_type)}</td>
                      <td className="py-2 px-3">
                        {ev.previous_status ? formatStatusLabel(ev.previous_status) : 'Baru'} → {formatStatusLabel(ev.new_status)}
                      </td>
                      <td className="py-2 px-3 font-mono text-[#475569]">{ev.actor_id}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <Modal open={Boolean(editingUser)} title={`Ubah Pengguna · ${editingUser?.email || ''}`} onClose={() => setEditingUser(null)}>
        {editingUser && (
          <form onSubmit={handleSaveUserEdit} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Peran</label>
                <select
                  value={editingUser.role_id}
                  onChange={(e) => setEditingUser({ ...editingUser, role_id: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                >
                  {userData?.roles.map((r: any) => (
                    <option key={r.role_id} value={r.role_id}>
                      {r.role_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Cakupan Wilayah</label>
                <select
                  value={editingUser.region_scope || 'GLOBAL'}
                  onChange={(e) => setEditingUser({ ...editingUser, region_scope: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                >
                  {regionScopeOptions.map((rs) => (
                    <option key={rs.code} value={rs.code}>
                      {rs.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {editingUser.role_id === 'ROLE_SUPPLIER_PORTAL' && (
              <div>
                <label className="block font-semibold mb-1">Pemasok Terkait</label>
                <select
                  value={editingUser.supplier_id || ''}
                  onChange={(e) => setEditingUser({ ...editingUser, supplier_id: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  required
                >
                  <option value="">Pilih pemasok...</option>
                  {(masterData?.suppliers || []).map((s: any) => (
                    <option key={s.supplier_id} value={s.supplier_id}>
                      {s.supplier_name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <Button type="submit" variant="primary" className="w-full">
              Simpan Perubahan
            </Button>
          </form>
        )}
      </Modal>

      <Modal open={Boolean(editingRole)} title={`Izin Peran · ${editingRole?.role_name || ''}`} onClose={() => setEditingRole(null)}>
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
            <Button type="submit" variant="primary" className="w-full">
              Simpan Izin Peran
            </Button>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(masterModalMode)}
        title={`${masterModalMode === 'EDIT' ? 'Ubah' : 'Tambah'} ${formatDomainToken(masterTab)}`}
        onClose={() => {
          setMasterModalMode(null);
          setEditingMasterId(null);
        }}
      >
        <form onSubmit={handleSaveMaster} className="space-y-3 text-xs">
          {masterTab === 'MODEL' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Kode Model</label>
                  <input
                    required
                    disabled={masterModalMode === 'EDIT'}
                    type="text"
                    value={masterForm.modelCode || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, modelCode: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono disabled:bg-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Nama Model</label>
                  <input
                    required
                    type="text"
                    value={masterForm.modelName || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, modelName: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Varian</label>
                  <input
                    type="text"
                    value={masterForm.variantCode || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, variantCode: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Kategori</label>
                  <input
                    type="text"
                    value={masterForm.categoryName || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, categoryName: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Kelas ABC</label>
                  <select
                    value={masterForm.abcClass || 'A'}
                    onChange={(e) => setMasterForm({ ...masterForm, abcClass: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    <option value="A">A</option>
                    <option value="B">B</option>
                    <option value="C">C</option>
                  </select>
                </div>
              </div>
            </>
          )}

          {masterTab === 'PART' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Kode Komponen</label>
                  <input
                    required
                    disabled={masterModalMode === 'EDIT'}
                    type="text"
                    value={masterForm.partCode || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, partCode: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono disabled:bg-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Nama Komponen</label>
                  <input
                    required
                    type="text"
                    value={masterForm.partName || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, partName: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Kategori</label>
                  <input
                    type="text"
                    value={masterForm.category || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, category: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Satuan</label>
                  <input
                    type="text"
                    value={masterForm.unit || 'units'}
                    onChange={(e) => setMasterForm({ ...masterForm, unit: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
            </>
          )}

          {masterTab === 'WAREHOUSE' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Kode Gudang</label>
                  <input
                    required
                    disabled={masterModalMode === 'EDIT'}
                    type="text"
                    value={masterForm.warehouseCode || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, warehouseCode: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono disabled:bg-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Nama Gudang</label>
                  <input
                    required
                    type="text"
                    value={masterForm.warehouseName || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, warehouseName: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Tipe Gudang</label>
                  <select
                    value={masterForm.warehouseType || 'MIXED'}
                    onChange={(e) => setMasterForm({ ...masterForm, warehouseType: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {WAREHOUSE_TYPES.map((wt) => (
                      <option key={wt.value} value={wt.value}>
                        {wt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Wilayah</label>
                  <select
                    value={masterForm.regionId || defaultRegionId}
                    onChange={(e) => setMasterForm({ ...masterForm, regionId: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {(masterData?.regions || []).map((r: any) => (
                      <option key={r.region_id} value={r.region_id}>
                        {r.region_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Lokasi</label>
                <input
                  type="text"
                  value={masterForm.locationLabel || ''}
                  onChange={(e) => setMasterForm({ ...masterForm, locationLabel: e.target.value })}
                  className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                />
              </div>
            </>
          )}

          {masterTab === 'FACTORY' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Kode Pabrik</label>
                  <input
                    required
                    disabled={masterModalMode === 'EDIT'}
                    type="text"
                    value={masterForm.factoryCode || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, factoryCode: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono disabled:bg-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Nama Pabrik</label>
                  <input
                    required
                    type="text"
                    value={masterForm.factoryName || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, factoryName: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Wilayah</label>
                  <select
                    value={masterForm.regionId || defaultRegionId}
                    onChange={(e) => setMasterForm({ ...masterForm, regionId: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {(masterData?.regions || []).map((r: any) => (
                      <option key={r.region_id} value={r.region_id}>
                        {r.region_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Cakupan Proses</label>
                  <input
                    type="text"
                    value={masterForm.processScope || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, processScope: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Lokasi</label>
                <input
                  type="text"
                  value={masterForm.locationLabel || ''}
                  onChange={(e) => setMasterForm({ ...masterForm, locationLabel: e.target.value })}
                  className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                />
              </div>
            </>
          )}

          {masterTab === 'DEALER' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Kode Dealer</label>
                  <input
                    required
                    disabled={masterModalMode === 'EDIT'}
                    type="text"
                    value={masterForm.dealerCode || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, dealerCode: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono disabled:bg-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Nama Dealer</label>
                  <input
                    required
                    type="text"
                    value={masterForm.dealerName || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, dealerName: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Wilayah</label>
                  <select
                    value={masterForm.regionId || defaultRegionId}
                    onChange={(e) => setMasterForm({ ...masterForm, regionId: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {(masterData?.regions || []).map((r: any) => (
                      <option key={r.region_id} value={r.region_id}>
                        {r.region_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Gudang Dealer (opsional)</label>
                  <select
                    value={masterForm.warehouseId || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, warehouseId: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    <option value="">Otomatis / Tidak ditetapkan</option>
                    {(masterData?.warehouses || []).map((w: any) => (
                      <option key={w.warehouse_id} value={w.warehouse_id}>
                        {w.warehouse_code} · {w.warehouse_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Lokasi</label>
                <input
                  type="text"
                  value={masterForm.locationLabel || ''}
                  onChange={(e) => setMasterForm({ ...masterForm, locationLabel: e.target.value })}
                  className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                />
              </div>
            </>
          )}

          {masterTab === 'CARRIER' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Kode Ekspedisi</label>
                  <input
                    required
                    disabled={masterModalMode === 'EDIT'}
                    type="text"
                    value={masterForm.carrierCode || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, carrierCode: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono disabled:bg-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Nama Ekspedisi</label>
                  <input
                    required
                    type="text"
                    value={masterForm.carrierName || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, carrierName: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Moda Didukung</label>
                <input
                  type="text"
                  value={masterForm.supportedModes || 'ROAD,SEA'}
                  onChange={(e) => setMasterForm({ ...masterForm, supportedModes: e.target.value })}
                  className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono"
                />
              </div>
            </>
          )}

          {masterTab === 'SUPPLIER' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Kode Pemasok</label>
                  <input
                    required
                    disabled={masterModalMode === 'EDIT'}
                    type="text"
                    value={masterForm.supplierCode || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, supplierCode: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono disabled:bg-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Nama Pemasok</label>
                  <input
                    required
                    type="text"
                    value={masterForm.supplierName || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, supplierName: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Wilayah</label>
                  <select
                    value={masterForm.regionId || defaultRegionId}
                    onChange={(e) => setMasterForm({ ...masterForm, regionId: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {(masterData?.regions || []).map((r: any) => (
                      <option key={r.region_id} value={r.region_id}>
                        {r.region_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Kategori</label>
                  <input
                    type="text"
                    value={masterForm.category || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, category: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Nama Kontak</label>
                  <input
                    required
                    type="text"
                    value={masterForm.contactName || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, contactName: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Email Kontak</label>
                  <input
                    required
                    type="email"
                    value={masterForm.contactEmail || ''}
                    onChange={(e) => setMasterForm({ ...masterForm, contactEmail: e.target.value })}
                    className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
            </>
          )}

          <Button type="submit" variant="primary" className="w-full">
            {masterModalMode === 'EDIT' ? 'Simpan Perubahan' : 'Simpan Data Master'}
          </Button>
        </form>
      </Modal>
    </div>
  );
}
