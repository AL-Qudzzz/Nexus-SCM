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
  CheckCircle2,
  Edit3,
  GitBranch,
  Lock,
  Play,
  Plus,
  Rocket,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api.ts';
import { useAuth } from '../lib/authContext.tsx';
import { formatDomainToken, formatNumber, formatStatusLabel } from '../lib/format.ts';
import { Link, useRouter } from '../lib/router.tsx';
import {
  AlertBanner,
  Button,
  Card,
  EmptyState,
  InfoTooltip,
  LoadingState,
  Modal,
  PageHeader,
  ProvenanceBadge,
  StatusBadge,
} from '../components/ui/Primitives.tsx';
import { ConfirmModal, TraceabilityModal } from '../components/ui/EntityExtensions.tsx';

const FALLBACK_REGION_CODES = ['GLOBAL', 'JAPAN', 'OUTSIDE_JAPAN', 'NORTH_AMERICA', 'EUROPE', 'ASIA', 'CHINA'];

function getCurrentMonthCode(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function getCurrentDateIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatAxisCompact(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)} jt`;
  if (v >= 1_000) return `${Math.round(v / 1_000)} rb`;
  return String(v);
}

export function DemandSalesPage() {
  const { hasPermission } = useAuth();
  const canEditFacts = hasPermission('demand.write', 'data.write');
  const [measureGroup, setMeasureGroup] = useState('SALES');
  const [regionCode, setRegionCode] = useState('GLOBAL');
  const [periodGrain, setPeriodGrain] = useState<'MONTHLY' | 'ANNUAL'>('MONTHLY');
  const [sourceMode, setSourceMode] = useState<'COMBINED' | 'OFFICIAL' | 'OPERATIONAL' | 'USER_INPUT'>('COMBINED');
  const [salesData, setSalesData] = useState<any>(null);
  const [regionalData, setRegionalData] = useState<any>(null);
  const [master, setMaster] = useState<any>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const [factModalOpen, setFactModalOpen] = useState(false);
  const [editingFact, setEditingFact] = useState<any>(null);
  const [deletingFact, setDeletingFact] = useState<any>(null);
  const [factForm, setFactForm] = useState({
    measureGroup: 'SALES',
    regionCode: 'GLOBAL',
    periodGrain: 'MONTHLY' as 'MONTHLY' | 'ANNUAL',
    periodCode: getCurrentMonthCode(),
    value: '',
    yoyRate: '',
    notes: '',
  });

  useEffect(() => {
    apiFetch('/master-data').then(setMaster).catch(() => {});
  }, []);

  const regionOptions = useMemo(() => {
    const raw: any[] = master?.regions || [];
    if (raw.length > 0) {
      return raw.map((r) => ({
        code: r.region_code as string,
        label: formatDomainToken(r.region_code) || r.region_name,
      }));
    }
    return FALLBACK_REGION_CODES.map((code) => ({ code, label: formatDomainToken(code) }));
  }, [master]);

  const loadData = useCallback(() => {
    apiFetch(
      `/demand/sales?measure_group=${encodeURIComponent(measureGroup)}&region_code=${encodeURIComponent(regionCode)}&period_grain=${periodGrain}&source_mode=${sourceMode}`
    )
      .then(setSalesData)
      .catch((e) => setMsg({ tone: 'error', text: e instanceof ApiError ? e.message : 'Gagal memuat data penjualan.' }));
    apiFetch(
      `/demand/regional-analysis?measure_group=${encodeURIComponent(measureGroup)}&period_grain=${periodGrain}&source_mode=${sourceMode}`
    )
      .then(setRegionalData)
      .catch(() => {});
  }, [measureGroup, regionCode, periodGrain, sourceMode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreateModal = () => {
    setEditingFact(null);
    setFactForm({
      measureGroup,
      regionCode,
      periodGrain,
      periodCode: periodGrain === 'ANNUAL' ? String(new Date().getFullYear()) : getCurrentMonthCode(),
      value: '',
      yoyRate: '',
      notes: '',
    });
    setFactModalOpen(true);
  };

  const openEditModal = (row: any) => {
    setEditingFact(row);
    setFactForm({
      measureGroup: row.measure_group || measureGroup,
      regionCode: row.region_code || regionCode,
      periodGrain: (row.period_grain || periodGrain) as 'MONTHLY' | 'ANNUAL',
      periodCode: row.period_code || getCurrentMonthCode(),
      value: row.value !== undefined && row.value !== null ? String(row.value) : '',
      yoyRate: row.yoy_rate !== undefined && row.yoy_rate !== null ? String(row.yoy_rate) : '',
      notes: row.notes || '',
    });
    setFactModalOpen(true);
  };

  const handleSaveFact = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setSaving(true);
    try {
      const payload = {
        measureGroup: factForm.measureGroup,
        regionCode: factForm.regionCode,
        periodGrain: factForm.periodGrain,
        periodCode: factForm.periodCode.trim(),
        value: Number(factForm.value),
        yoyRate: factForm.yoyRate.trim() === '' ? null : Number(factForm.yoyRate),
        notes: factForm.notes.trim() || undefined,
      };
      if (editingFact) {
        await apiFetch(`/demand/sales-facts/${editingFact.fact_id}`, {
          method: 'PATCH',
          body: payload,
        });
        setMsg({ tone: 'success', text: `Data periode ${payload.periodCode} berhasil diperbarui.` });
      } else {
        await apiFetch('/demand/sales-facts', {
          method: 'POST',
          body: payload,
        });
        const hasOfficial = (salesData?.rows || []).some(
          (row: any) =>
            row.data_status === 'REAL_PUBLIC' &&
            row.period_code === payload.periodCode &&
            row.region_code === payload.regionCode &&
            row.measure_group === payload.measureGroup
        );
        setMsg({
          tone: 'success',
          text: hasOfficial
            ? `Data periode ${payload.periodCode} tersimpan. Angka resmi tetap dipakai untuk periode ini; entri Anda ada di filter Input Pengguna.`
            : `Data periode ${payload.periodCode} berhasil ditambahkan.`,
        });
      }
      setFactModalOpen(false);
      setEditingFact(null);
      loadData();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal menyimpan data penjualan.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteFact = async () => {
    if (!deletingFact) return;
    setMsg(null);
    try {
      await apiFetch(`/demand/sales-facts/${deletingFact.fact_id}`, { method: 'DELETE' });
      setMsg({ tone: 'success', text: `Data periode ${deletingFact.period_code} berhasil dihapus.` });
      setDeletingFact(null);
      loadData();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal menghapus data.' });
      setDeletingFact(null);
    }
  };

  if (!salesData) return <LoadingState label="Memuat data penjualan..." />;

  const rows: any[] = salesData.rows || [];
  const operationalActivity: any[] = salesData.operationalActivity || [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Data Penjualan & Permintaan"
        help="Menampilkan seri historis bulanan/tahunan dari publikasi resmi maupun input operasional pengguna. Tiap periode memakai data resmi Toyota bila ada, lalu input pengguna, lalu baseline. Data resmi tidak dapat diubah langsung."
        actions={
          canEditFacts && (
            <Button variant="primary" size="sm" onClick={openCreateModal}>
              <Plus className="w-3.5 h-3.5" /> Tambah Data
            </Button>
          )
        }
      />

      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-wrap items-end gap-3.5">
        <div>
          <label className="block text-[11px] font-semibold text-[#475569] mb-1">Metrik</label>
          <select
            value={measureGroup}
            onChange={(e) => setMeasureGroup(e.target.value)}
            className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white"
          >
            <option value="SALES">Penjualan</option>
            <option value="PRODUCTION">Produksi</option>
            <option value="EXPORTS">Ekspor dari Jepang</option>
            <option value="ELECTRIFIED_SALES">Penjualan Kendaraan Listrik</option>
            <option value="LEXUS_SALES">Penjualan Lexus</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-[#475569] mb-1">Wilayah</label>
          <select
            value={regionCode}
            onChange={(e) => setRegionCode(e.target.value)}
            className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white"
          >
            {regionOptions.map((r) => (
              <option key={r.code} value={r.code}>
                {r.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-[#475569] mb-1">Sumber Data</label>
          <select
            value={sourceMode}
            onChange={(e) => setSourceMode(e.target.value as any)}
            className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white"
          >
            <option value="COMBINED">Semua Data</option>
            <option value="OFFICIAL">Publik Resmi</option>
            <option value="OPERATIONAL">Operasional</option>
            <option value="USER_INPUT">Input Pengguna</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-[#475569] mb-1">Periode</label>
          <div className="inline-flex rounded-lg border border-[#CBD5E1] overflow-hidden">
            <button
              type="button"
              onClick={() => setPeriodGrain('MONTHLY')}
              className={`px-3 py-1.5 text-xs font-medium cursor-pointer ${
                periodGrain === 'MONTHLY' ? 'bg-[#3270BC] text-white' : 'bg-white text-[#475569] hover:bg-[#F8FAFC]'
              }`}
            >
              Bulanan
            </button>
            <button
              type="button"
              onClick={() => setPeriodGrain('ANNUAL')}
              className={`px-3 py-1.5 text-xs font-medium cursor-pointer ${
                periodGrain === 'ANNUAL' ? 'bg-[#3270BC] text-white' : 'bg-white text-[#475569] hover:bg-[#F8FAFC]'
              }`}
            >
              Tahunan
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card
          title={`${formatDomainToken(measureGroup)} · ${formatDomainToken(regionCode)} (${formatDomainToken(periodGrain)})`}
          provenance={salesData.dataStatus}
          help="Rentang grafik mengikuti data terpublikasi dan entri pengguna sesuai filter sumber yang dipilih."
          className="lg:col-span-8"
        >
          {rows.length === 0 ? (
            <EmptyState
              title="Belum ada data pada filter ini"
              description="Tambahkan data secara langsung melalui tombol Tambah Data atau ubah filter sumber."
            />
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="period_code" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={formatAxisCompact} />
                  <Tooltip formatter={(val: any) => [formatNumber(Number(val)), 'Unit']} />
                  <Bar dataKey="value" name="Unit" fill="#3270BC" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card
          title="Pangsa Wilayah"
          subtitle={regionalData?.latestPeriod ? `Periode ${regionalData.latestPeriod}` : undefined}
          help="Klasifikasi regional mengikuti definisi pelaporan Toyota (terdapat pembaruan batas wilayah sejak 2022)."
          provenance={regionalData?.dataStatus}
          className="lg:col-span-4"
        >
          {(regionalData?.regionalSummary || []).length === 0 ? (
            <EmptyState title="Belum ada ringkasan wilayah" />
          ) : (
            <div className="space-y-2">
              {(regionalData?.regionalSummary || []).map((r: any) => (
                <div
                  key={r.regionCode}
                  className="px-3 py-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-xs flex items-center justify-between"
                >
                  <div className="font-semibold text-[#0F172A]">{formatDomainToken(r.regionCode)}</div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="font-bold text-[#0F172A]">{formatNumber(r.value)}</div>
                    {r.sharePct !== null && <div className="text-[11px] text-[#3270BC]">{r.sharePct}%</div>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card
        title={`Rincian Data (${rows.length})`}
        help="Baris selain data resmi dapat diubah atau dihapus langsung dan otomatis memperbarui grafik serta forecast."
      >
        {rows.length === 0 ? (
          <EmptyState title="Tidak ada baris data" />
        ) : (
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0] sticky top-0">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Periode</th>
                  <th className="py-2.5 px-3 font-semibold">Wilayah</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Volume (unit)</th>
                  <th className="py-2.5 px-3 font-semibold text-right">YoY</th>
                  <th className="py-2.5 px-3 font-semibold">Sumber</th>
                  {canEditFacts && <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {[...rows].reverse().map((row: any) => {
                  const isOfficial = row.data_status === 'REAL_PUBLIC' || row.editable === false;
                  return (
                    <tr key={row.fact_id || `${row.period_code}-${row.region_code}`} className="hover:bg-[#F8FAFC]">
                      <td className="py-2 px-3 font-mono font-semibold text-[#0F172A]">{row.period_code}</td>
                      <td className="py-2 px-3 text-[#475569]">{formatDomainToken(row.region_code)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#0F172A]">
                        {formatNumber(row.value)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[#475569]">
                        {row.yoy_rate !== null && row.yoy_rate !== undefined ? `${row.yoy_rate}%` : '-'}
                      </td>
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-1.5">
                          <ProvenanceBadge status={row.is_user_input ? 'USER_INPUT' : row.data_status} />
                          {row.data_status === 'REAL_PUBLIC' && (
                            <span className="font-mono text-[10px] text-[#64748B]">{row.source_document_code}</span>
                          )}
                        </div>
                      </td>
                      {canEditFacts && (
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          {isOfficial ? (
                            <span className="inline-flex items-center gap-1 text-[11px] text-[#64748B]">
                              <Lock className="w-3 h-3" /> Resmi
                            </span>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <Button size="sm" variant="secondary" onClick={() => openEditModal(row)}>
                                <Edit3 className="w-3 h-3" /> Ubah
                              </Button>
                              <Button size="sm" variant="ghost" title="Hapus data" aria-label={`Hapus data ${row.period_code}`} onClick={() => setDeletingFact(row)}>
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

      {operationalActivity.length > 0 && (
        <Card
          title="Aktivitas Operasional Langsung"
          help="Agregasi langsung dari penyelesaian order produksi, penerimaan kendaraan jadi (GRN FG), pemenuhan pesanan dealer, dan bukti terima (POD)."
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2 px-3 font-semibold">Periode</th>
                  <th className="py-2 px-3 font-semibold text-right">Produksi Selesai</th>
                  <th className="py-2 px-3 font-semibold text-right">GRN Kendaraan Jadi</th>
                  <th className="py-2 px-3 font-semibold text-right">Pesanan Dealer Terpenuhi</th>
                  <th className="py-2 px-3 font-semibold text-right">POD Diterima</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {operationalActivity.map((act: any) => (
                  <tr key={act.period_code} className="hover:bg-[#F8FAFC]">
                    <td className="py-2 px-3 font-mono font-semibold text-[#0F172A]">{act.period_code}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{formatNumber(act.production_completed_qty)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{formatNumber(act.fg_grn_qty)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{formatNumber(act.dealer_fulfilled_qty)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{formatNumber(act.pod_accepted_qty)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal
        open={factModalOpen}
        title={editingFact ? `Ubah Data · ${editingFact.period_code}` : 'Tambah Data Penjualan / Pasok'}
        onClose={() => {
          setFactModalOpen(false);
          setEditingFact(null);
        }}
      >
        <form onSubmit={handleSaveFact} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Metrik</label>
              <select
                value={factForm.measureGroup}
                onChange={(e) => setFactForm({ ...factForm, measureGroup: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                <option value="SALES">Penjualan</option>
                <option value="PRODUCTION">Produksi</option>
                <option value="EXPORTS">Ekspor dari Jepang</option>
                <option value="ELECTRIFIED_SALES">Penjualan Kendaraan Listrik</option>
                <option value="LEXUS_SALES">Penjualan Lexus</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Wilayah</label>
              <select
                value={factForm.regionCode}
                onChange={(e) => setFactForm({ ...factForm, regionCode: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {regionOptions.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Jenis Periode</label>
              <select
                value={factForm.periodGrain}
                onChange={(e) => {
                  const nextGrain = e.target.value as 'MONTHLY' | 'ANNUAL';
                  setFactForm({
                    ...factForm,
                    periodGrain: nextGrain,
                    periodCode: nextGrain === 'ANNUAL' ? String(new Date().getFullYear()) : getCurrentMonthCode(),
                  });
                }}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                <option value="MONTHLY">Bulanan (YYYY-MM)</option>
                <option value="ANNUAL">Tahunan (YYYY)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Kode Periode</label>
              <input
                type="text"
                required
                placeholder={factForm.periodGrain === 'ANNUAL' ? '2026' : '2026-10'}
                pattern={factForm.periodGrain === 'ANNUAL' ? '^\\d{4}$' : '^\\d{4}-\\d{2}$'}
                value={factForm.periodCode}
                onChange={(e) => setFactForm({ ...factForm, periodCode: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Volume (unit)</label>
              <input
                type="number"
                required
                min={0}
                step="any"
                value={factForm.value}
                onChange={(e) => setFactForm({ ...factForm, value: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Perubahan YoY % (opsional)</label>
              <input
                type="number"
                step="any"
                value={factForm.yoyRate}
                onChange={(e) => setFactForm({ ...factForm, yoyRate: e.target.value })}
                placeholder="mis. 4.2"
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold mb-1">Catatan (opsional)</label>
            <input
              type="text"
              value={factForm.notes}
              onChange={(e) => setFactForm({ ...factForm, notes: e.target.value })}
              placeholder="Sumber atau keterangan input"
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setFactModalOpen(false);
                setEditingFact(null);
              }}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={saving}>
              {saving ? 'Menyimpan...' : editingFact ? 'Simpan Perubahan' : 'Simpan Data'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deletingFact)}
        title="Hapus Data Periode"
        message={`Hapus catatan ${formatDomainToken(deletingFact?.measure_group)} (${formatDomainToken(deletingFact?.region_code)}) untuk periode ${deletingFact?.period_code}?`}
        confirmLabel="Hapus"
        onConfirm={handleDeleteFact}
        onClose={() => setDeletingFact(null)}
      />
    </div>
  );
}

export function DemandForecastsPage({ detailForecastId }: { detailForecastId?: string }) {
  const { hasPermission } = useAuth();
  const [runs, setRuns] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [master, setMaster] = useState<any>(null);
  const [form, setForm] = useState({
    metricGroup: 'SALES',
    regionCode: 'GLOBAL',
    horizon: 6,
    method: 'SEASONAL_NAIVE',
    windowSize: 3,
    alpha: 0.3,
    sourceMode: 'COMBINED',
  });
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    apiFetch('/master-data').then(setMaster).catch(() => {});
  }, []);

  const regionOptions = useMemo(() => {
    const raw: any[] = master?.regions || [];
    if (raw.length > 0) {
      return raw.map((r) => ({ code: r.region_code as string, label: formatDomainToken(r.region_code) || r.region_name }));
    }
    return FALLBACK_REGION_CODES.map((code) => ({ code, label: formatDomainToken(code) }));
  }, [master]);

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
      setMsg({ tone: 'success', text: `Forecast ${res.result.run_number} berhasil dibuat.` });
      setSelected(res.result);
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Forecast gagal dijalankan.' });
    } finally {
      setRunning(false);
    }
  };

  const handleReviewForecast = async (forecastRunId: string, status: 'APPROVED' | 'REJECTED') => {
    setMsg(null);
    try {
      const updated = await apiFetch(`/demand/forecasts/${forecastRunId}/review`, {
        method: 'POST',
        body: { status, comment: `Ditinjau melalui Forecast Permintaan (${formatStatusLabel(status)})` },
      });
      setSelected(updated);
      setMsg({ tone: 'success', text: `Forecast ditandai ${formatStatusLabel(status).toLowerCase()}.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Peninjauan forecast gagal.' });
    }
  };

  const methodComparison = useMemo(() => {
    const latestByMethod = new Map<string, any>();
    for (const r of runs) {
      if (!latestByMethod.has(r.method)) {
        latestByMethod.set(r.method, r);
      }
    }
    return ['SEASONAL_NAIVE', 'MOVING_AVERAGE', 'EXPONENTIAL_SMOOTHING']
      .map((m) => latestByMethod.get(m))
      .filter(Boolean);
  }, [runs]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Forecast Permintaan"
        help="Proyeksi bulanan berbasis riwayat aktual menggunakan Naif Musiman (lag 12), Rata-rata Bergerak, atau Pemulusan Eksponensial (SES). Akurasi dievaluasi dengan WAPE dan Bias pada periode backtest."
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      {hasPermission('demand.write') && (
        <Card title="Jalankan Forecast">
          <form onSubmit={handleRun} className="flex flex-wrap items-end gap-3.5">
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Metrik</label>
              <select
                value={form.metricGroup}
                onChange={(e) => setForm({ ...form, metricGroup: e.target.value })}
                className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white"
              >
                <option value="SALES">Penjualan</option>
                <option value="PRODUCTION">Produksi</option>
                <option value="EXPORTS">Ekspor dari Jepang</option>
                <option value="ELECTRIFIED_SALES">Penjualan Kendaraan Listrik</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Wilayah</label>
              <select
                value={form.regionCode}
                onChange={(e) => setForm({ ...form, regionCode: e.target.value })}
                className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white"
              >
                {regionOptions.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Sumber Seri</label>
              <select
                value={form.sourceMode}
                onChange={(e) => setForm({ ...form, sourceMode: e.target.value })}
                className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white"
              >
                <option value="COMBINED">Semua Data</option>
                <option value="OFFICIAL">Publik Resmi</option>
                <option value="OPERATIONAL">Operasional</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Metode</label>
              <select
                value={form.method}
                onChange={(e) => setForm({ ...form, method: e.target.value })}
                className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg bg-white"
              >
                <option value="SEASONAL_NAIVE">Naif Musiman (lag 12)</option>
                <option value="MOVING_AVERAGE">Rata-rata Bergerak</option>
                <option value="EXPONENTIAL_SMOOTHING">Pemulusan Eksponensial (SES)</option>
              </select>
            </div>
            {form.method === 'MOVING_AVERAGE' && (
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">Jendela</label>
                <input
                  type="number"
                  min={2}
                  max={12}
                  value={form.windowSize}
                  onChange={(e) => setForm({ ...form, windowSize: Number(e.target.value) })}
                  className="w-16 px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-lg font-mono"
                />
              </div>
            )}
            {form.method === 'EXPONENTIAL_SMOOTHING' && (
              <div>
                <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#475569] mb-1">
                  Alpha (α)
                  <InfoTooltip
                    title="Pemulusan Eksponensial (SES)"
                    content="Rumus F(t+1) = α·A(t) + (1 − α)·F(t). Nilai α mendekati 1 lebih responsif terhadap perubahan terbaru; mendekati 0 lebih halus."
                  />
                </label>
                <input
                  type="number"
                  min={0.05}
                  max={0.95}
                  step={0.05}
                  value={form.alpha}
                  onChange={(e) => setForm({ ...form, alpha: Number(e.target.value) })}
                  className="w-20 px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-lg font-mono"
                />
              </div>
            )}
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Horizon (bln)</label>
              <input
                type="number"
                min={1}
                max={24}
                value={form.horizon}
                onChange={(e) => setForm({ ...form, horizon: Number(e.target.value) })}
                className="w-16 px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <Button type="submit" size="sm" variant="primary" disabled={running}>
              <Play className="w-3.5 h-3.5" /> {running ? 'Memproses...' : 'Jalankan'}
            </Button>
          </form>
        </Card>
      )}

      {methodComparison.length > 0 && (
        <Card
          title="Perbandingan Akurasi Metode"
          help="Membandingkan eksekusi terbaru dari setiap metode forecast berdasarkan WAPE (makin rendah makin akurat) dan Bias."
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            {methodComparison.map((r: any) => (
              <button
                key={r.forecast_run_id}
                type="button"
                onClick={() => apiFetch(`/demand/forecasts/${r.forecast_run_id}`).then(setSelected)}
                className={`text-left p-3 rounded-lg border transition cursor-pointer ${
                  selected?.forecast_run_id === r.forecast_run_id
                    ? 'border-[#1E4D8C] bg-[#EDF2FA]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#94A3B8]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#0F172A]">{formatDomainToken(r.method)}</span>
                  <span className="font-mono text-[11px] text-[#64748B]">{r.run_number}</span>
                </div>
                <div className="mt-2 flex items-center gap-4 font-mono tabular-nums">
                  <span>
                    <span className="text-[#64748B]">WAPE:</span>{' '}
                    <strong className="text-[#0F172A]">{r.wape !== null ? `${r.wape}%` : '-'}</strong>
                  </span>
                  <span>
                    <span className="text-[#64748B]">Bias:</span>{' '}
                    <strong className="text-[#0F172A]">{r.bias !== null ? `${r.bias}%` : '-'}</strong>
                  </span>
                  {r.alpha != null && (
                    <span className="text-[#475569]">α={r.alpha}</span>
                  )}
                </div>
              </button>
            ))}
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card title={`Riwayat Forecast (${runs.length})`} className="lg:col-span-5">
          {runs.length === 0 ? (
            <EmptyState title="Belum ada forecast" />
          ) : (
            <div className="divide-y divide-[#EEF2F6]">
              {runs.map((r) => (
                <button
                  key={r.forecast_run_id}
                  type="button"
                  onClick={() => apiFetch(`/demand/forecasts/${r.forecast_run_id}`).then(setSelected)}
                  className={`w-full text-left py-2.5 px-2.5 rounded-lg hover:bg-[#F8FAFC] flex items-center justify-between cursor-pointer ${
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
                    <div className="text-[11px] font-mono tabular-nums text-[#475569] mt-0.5">
                      WAPE {r.wape !== null ? `${r.wape}%` : '-'}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </Card>

        <Card
          title={selected ? `${selected.run_number} · ${formatDomainToken(selected.method)}` : 'Detail Proyeksi'}
          help="WAPE (Weighted Absolute Percentage Error) mengukur rata-rata kesalahan absolut tertimbang terhadap total aktual. Bias positif menandakan kecenderungan over-forecast, negatif menandakan under-forecast."
          action={
            selected &&
            selected.status === 'GENERATED' &&
            hasPermission('demand.approve') && (
              <div className="flex items-center gap-2">
                <Button size="sm" variant="primary" onClick={() => handleReviewForecast(selected.forecast_run_id, 'APPROVED')}>
                  <CheckCircle2 className="w-3 h-3" /> Setujui
                </Button>
                <Button size="sm" variant="danger" onClick={() => handleReviewForecast(selected.forecast_run_id, 'REJECTED')}>
                  Tolak
                </Button>
              </div>
            )
          }
          className="lg:col-span-7"
        >
          {selected ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-4 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-3 py-2">
                {selected.alpha != null && (
                  <span className="inline-flex items-center gap-1">
                    <span className="text-[#64748B]">Alpha (α):</span>
                    <strong className="font-mono tabular-nums text-[#0F172A]">{selected.alpha}</strong>
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <span className="text-[#64748B]">WAPE:</span>
                  <strong className="font-mono tabular-nums text-[#0F172A]">
                    {selected.wape !== null ? `${selected.wape}%` : '-'}
                  </strong>
                  <InfoTooltip
                    title="WAPE"
                    content="Total |Aktual - Forecast| dibagi total Aktual pada periode backtest. Semakin kecil semakin akurat."
                  />
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="text-[#64748B]">Bias:</span>
                  <strong className="font-mono tabular-nums text-[#0F172A]">
                    {selected.bias !== null ? `${selected.bias}%` : '-'}
                  </strong>
                  <InfoTooltip
                    title="Bias Forecast"
                    content="Rata-rata selisih berarah (Forecast - Aktual). Mendekati 0% berarti seimbang."
                  />
                </span>
                <StatusBadge status={selected.status} />
              </div>

              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={selected.values}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="period_code" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={formatAxisCompact} />
                    <Tooltip formatter={(val: any) => [formatNumber(Number(val)), 'Proyeksi']} />
                    <Legend />
                    <Line type="monotone" dataKey="forecast_qty" name="Proyeksi unit" stroke="#3270BC" strokeWidth={2} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {(selected.values || []).map((v: any) => (
                  <div key={v.forecast_value_id} className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-xs">
                    <div className="font-mono text-[#64748B]">{v.period_code}</div>
                    <div className="font-mono font-bold text-[#0F172A] tabular-nums">{formatNumber(v.forecast_qty)}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <EmptyState title="Pilih forecast untuk melihat grafik proyeksi" />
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
    periodCode: getCurrentMonthCode(),
    regionId: '',
    lines: [{ modelId: '', forecastQty: 30, dealerOrderQty: 10, plannedQty: 40 }],
  });
  const [orderForm, setOrderForm] = useState({
    dealerId: '',
    regionId: '',
    requestedPeriod: getCurrentMonthCode(),
    requestedDate: getCurrentDateIso(),
    notes: '',
    submitImmediately: true,
    lines: [{ modelId: '', quantity: 10 }],
  });

  const load = useCallback(() => {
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
  }, [detailPlanId, detailOrderId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!master) return;
    const defaultRegion = master.regions?.[0]?.region_id || '';
    const defaultModel = master.models?.[0]?.model_id || '';
    const defaultDealer = master.dealers?.[0]?.dealer_id || '';
    setPlanForm((prev) => ({
      ...prev,
      regionId: prev.regionId || defaultRegion,
      lines: prev.lines.map((l) => ({ ...l, modelId: l.modelId || defaultModel })),
    }));
    setOrderForm((prev) => ({
      ...prev,
      dealerId: prev.dealerId || defaultDealer,
      regionId: prev.regionId || defaultRegion,
      lines: prev.lines.map((l) => ({ ...l, modelId: l.modelId || defaultModel })),
    }));
  }, [master]);

  const defaultRegionId = master?.regions?.[0]?.region_id || '';
  const defaultModelId = master?.models?.[0]?.model_id || '';

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/demand/plans', {
        method: 'POST',
        body: {
          planName: planForm.planName,
          periodCode: planForm.periodCode,
          regionId: planForm.regionId || defaultRegionId,
          lines: planForm.lines.map((l) => ({
            modelId: l.modelId || defaultModelId,
            forecastQty: Number(l.forecastQty),
            dealerOrderQty: Number(l.dealerOrderQty),
            plannedQty: Number(l.plannedQty),
          })),
        },
      });
      setModalOpen(false);
      setPlanForm({
        planName: '',
        periodCode: getCurrentMonthCode(),
        regionId: defaultRegionId,
        lines: [{ modelId: defaultModelId, forecastQty: 30, dealerOrderQty: 10, plannedQty: 40 }],
      });
      setMsg({ tone: 'success', text: 'Rencana permintaan dibuat sebagai draf.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal membuat rencana permintaan.' });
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
      setMsg({ tone: 'success', text: 'Draf rencana permintaan diperbarui.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal memperbarui rencana permintaan.' });
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      const selectedDealerObj = (master?.dealers || []).find((d: any) => d.dealer_id === orderForm.dealerId);
      await apiFetch('/demand/dealer-orders', {
        method: 'POST',
        body: {
          dealerId: orderForm.dealerId,
          regionId: selectedDealerObj?.region_id || orderForm.regionId || defaultRegionId,
          requestedPeriod: orderForm.requestedPeriod,
          requestedDate: orderForm.requestedDate,
          notes: orderForm.notes,
          submitImmediately: orderForm.submitImmediately,
          lines: orderForm.lines.map((l) => ({ modelId: l.modelId || defaultModelId, quantity: Number(l.quantity) })),
        },
      });
      setOrderModalOpen(false);
      setMsg({
        tone: 'success',
        text: orderForm.submitImmediately
          ? 'Pesanan dealer dibuat dan diajukan untuk persetujuan.'
          : 'Pesanan dealer disimpan sebagai draf.',
      });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal membuat pesanan dealer.' });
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
      setMsg({ tone: 'success', text: 'Draf pesanan dealer diperbarui.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal memperbarui pesanan dealer.' });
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
          text: `Rencana direvisi menjadi draf baru ${res.nextDraftPlan?.plan_number || res.nextDraftPlanId} (v${res.nextDraftPlan?.version || 2}).`,
        });
        navigate(`/app/demand/plans/${res.nextDraftPlanId}`);
      } else {
        setMsg({ tone: 'success', text: `Rencana permintaan diperbarui (${formatDomainToken(action)}).` });
      }
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Transisi rencana gagal.' });
    }
  };

  const transitionOrder = async (id: string, targetStatus: string, comment?: string) => {
    setMsg(null);
    try {
      await apiFetch(`/demand/dealer-orders/${id}/transition`, {
        method: 'POST',
        body: { targetStatus, comment: comment || undefined },
      });
      setMsg({ tone: 'success', text: `Pesanan dealer ditandai ${formatStatusLabel(targetStatus).toLowerCase()}.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Pembaruan pesanan dealer gagal.' });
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
      requestedPeriod: getCurrentMonthCode(),
      requestedDate: getCurrentDateIso(),
      notes: `Saran pengisian ulang: ${rec.rationale}`,
      submitImmediately: true,
      lines: [{ modelId: rec.modelId, quantity: rec.recommendedQty }],
    });
    setOrderModalOpen(true);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Rencana Permintaan & Pesanan Dealer"
        help="Gerbang rilis dua langkah: rencana permintaan yang disetujui belum otomatis masuk jadwal pabrik sebelum dirilis secara eksplisit ke produksi."
        actions={
          hasPermission('demand.write') && (
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => setOrderModalOpen(true)}>
                <Plus className="w-3.5 h-3.5" /> Pesanan Dealer
              </Button>
              <Button size="sm" variant="primary" onClick={() => setModalOpen(true)}>
                <Plus className="w-3.5 h-3.5" /> Rencana Permintaan
              </Button>
            </div>
          )
        }
      />

      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      {detail && (
        <Card
          title={`${detail.plan_number} · v${detail.version || 1}`}
          subtitle={`${detail.plan_name}${detail.parent_plan_id ? ` · Revisi dari ${detail.parent_plan_id}` : ''}`}
          action={
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  setTraceTarget({ entityType: 'DEMAND_PLAN', entityId: detail.demand_plan_id, label: detail.plan_number })
                }
              >
                <GitBranch className="w-3.5 h-3.5" /> Ketertelusuran
              </Button>
              <StatusBadge status={detail.status} />
            </div>
          }
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs mb-4">
            <div><span className="text-[#64748B]">Periode:</span> <strong className="font-mono">{detail.period_code}</strong></div>
            <div><span className="text-[#64748B]">Disetujui:</span> <strong>{detail.approved_by_name || 'Menunggu'}</strong></div>
            <div><span className="text-[#64748B]">Dirilis:</span> <strong>{detail.released_by_name || 'Belum dirilis'}</strong></div>
          </div>
          {(detail.lines || []).length > 0 && (
            <div className="mb-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              {detail.lines.map((l: any) => (
                <div key={l.line_id} className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                  <div className="font-mono font-bold text-[#0F172A]">{l.model_code} · {l.model_name}</div>
                  <div className="font-mono tabular-nums text-[#475569] mt-0.5">
                    Forecast {l.forecast_qty} · Dealer {l.dealer_order_qty} · Rencana {l.planned_qty}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="text-xs font-semibold mb-2">Riwayat Transisi</div>
          <div className="space-y-1.5">
            {(detail.events || []).map((ev: any) => (
              <div key={ev.event_id} className="text-xs text-[#475569] bg-[#F8FAFC] px-3 py-2 rounded-lg border border-[#E2E8F0]">
                <span className="font-mono tabular-nums text-[#64748B]">{ev.occurred_at.slice(0, 19).replace('T', ' ')}</span>
                {' · '}
                <span className="font-medium text-[#0F172A]">{formatDomainToken(ev.event_type)}</span>
                {' ('}
                {ev.previous_status ? formatStatusLabel(ev.previous_status) : 'Baru'} → {formatStatusLabel(ev.new_status)}
                {')'}
              </div>
            ))}
          </div>
        </Card>
      )}

      {orderDetail && (
        <Card
          title={`Pesanan Dealer · ${orderDetail.order_number}`}
          subtitle={`${orderDetail.dealer_name} · Periode ${orderDetail.requested_period} · Target ${orderDetail.requested_date}`}
          action={<StatusBadge status={orderDetail.status} />}
        >
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(orderDetail.lines || []).map((l: any, idx: number) => (
                <div key={l.line_id || `${l.model_id}-${idx}`} className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                  <div className="font-mono font-bold text-[#0F172A]">{l.model_code} · {l.model_name}</div>
                  <div className="font-mono tabular-nums text-[#475569] mt-0.5">
                    Diminta {l.quantity} · Terpenuhi {l.fulfilled_qty}
                  </div>
                </div>
              ))}
            </div>
            {orderDetail.notes && <p className="text-[#475569]">Catatan: {orderDetail.notes}</p>}
          </div>
        </Card>
      )}

      <Card title={`Rencana Permintaan (${plans.length})`}>
        {plans.length === 0 ? (
          <EmptyState title="Belum ada rencana permintaan" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Nomor</th>
                  <th className="py-2.5 px-3 font-semibold">Nama & Wilayah</th>
                  <th className="py-2.5 px-3 font-semibold">Periode</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Unit</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {plans.map((p) => {
                  const total = (p.lines || []).reduce((s: number, l: any) => s + Number(l.planned_qty), 0);
                  const firstLine = p.lines?.[0];
                  return (
                    <tr key={p.demand_plan_id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-3 font-mono font-bold">
                        <Link to={`/app/demand/plans/${p.demand_plan_id}`} className="text-[#3270BC] hover:underline">
                          {p.plan_number} {p.version > 1 ? `v${p.version}` : ''}
                        </Link>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-[#0F172A]">{p.plan_name}</div>
                        <div className="text-[11px] text-[#64748B]">{p.region_name}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">{p.period_code}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">{formatNumber(total)}</td>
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
                                    modelId: l.model_id || defaultModelId,
                                    forecastQty: l.forecast_qty ?? total,
                                    dealerOrderQty: l.dealer_order_qty ?? 0,
                                    plannedQty: l.planned_qty ?? total,
                                  })),
                                })
                              }
                            >
                              <Edit3 className="w-3 h-3" /> Ubah
                            </Button>
                            <Button size="sm" variant="secondary" onClick={() => transitionPlan(p.demand_plan_id, 'SUBMIT')}>
                              <Send className="w-3 h-3" /> Ajukan
                            </Button>
                          </>
                        )}
                        {hasPermission('demand.approve') && p.status === 'UNDER_REVIEW' && (
                          <>
                            <Button size="sm" variant="primary" onClick={() => transitionPlan(p.demand_plan_id, 'APPROVE')}>
                              <CheckCircle2 className="w-3 h-3" /> Setujui
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() =>
                                setCommentModal({
                                  kind: 'PLAN_TRANSITION',
                                  id: p.demand_plan_id,
                                  action: 'REJECT',
                                  title: `Tolak Rencana ${p.plan_number}`,
                                })
                              }
                            >
                              <XCircle className="w-3 h-3" /> Tolak
                            </Button>
                          </>
                        )}
                        {hasPermission('demand.release') && p.status === 'APPROVED' && (
                          <Button size="sm" variant="amber" onClick={() => transitionPlan(p.demand_plan_id, 'RELEASE_TO_PRODUCTION')}>
                            <Rocket className="w-3 h-3" /> Rilis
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
                                title: `Revisi Rencana ${p.plan_number}`,
                              })
                            }
                          >
                            <RotateCcw className="w-3 h-3" /> Revisi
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
                                title: `Batalkan Rencana ${p.plan_number}`,
                              })
                            }
                          >
                            Batal
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Ketertelusuran"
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
        )}
      </Card>

      {recommendations && recommendations.recommendations.length > 0 && (
        <Card
          title="Saran Pengisian Stok Dealer (TOSS)"
          help={recommendations.note || 'Bersifat saran berdasarkan stok tersedia dealer dan kelas ABC; pengajuan pesanan tetap dilakukan secara manual.'}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2 px-3 font-semibold">Dealer</th>
                  <th className="py-2 px-3 font-semibold">Model (ABC)</th>
                  <th className="py-2 px-3 font-semibold text-right">Stok Dealer</th>
                  <th className="py-2 px-3 font-semibold text-right">Pesanan Aktif</th>
                  <th className="py-2 px-3 font-semibold text-right">Saran Unit</th>
                  <th className="py-2 px-3 font-semibold">Dasar Saran</th>
                  <th className="py-2 px-3 font-semibold text-right">Aksi</th>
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
                          <Sparkles className="w-3 h-3" /> Isi Pesanan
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

      <Card title={`Pesanan Dealer (${orders.length})`}>
        {orders.length === 0 ? (
          <EmptyState title="Belum ada pesanan dealer" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Nomor Pesanan</th>
                  <th className="py-2.5 px-3 font-semibold">Dealer</th>
                  <th className="py-2.5 px-3 font-semibold">Periode</th>
                  <th className="py-2.5 px-3 font-semibold">Model & Jumlah</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {orders.map((o) => (
                  <tr key={o.dealer_order_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">
                      <Link to={`/app/demand/dealer-orders/${o.dealer_order_id}`} className="text-[#3270BC] hover:underline">
                        {o.order_number}
                      </Link>
                    </td>
                    <td className="py-2.5 px-3">{o.dealer_name}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums">{o.requested_period}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums">
                      {(o.lines || []).map((l: any) => `${l.model_code}: ${l.quantity} (terpenuhi ${l.fulfilled_qty})`).join(', ')}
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
                                requested_date: o.requested_date || getCurrentDateIso(),
                                notes: o.notes || '',
                                lines: (o.lines || []).map((l: any) => ({ modelId: l.model_id, quantity: l.quantity })),
                              })
                            }
                          >
                            <Edit3 className="w-3 h-3" /> Ubah
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => transitionOrder(o.dealer_order_id, 'SUBMITTED')}>
                            Ajukan
                          </Button>
                        </>
                      )}
                      {hasPermission('demand.approve') && o.status === 'SUBMITTED' && (
                        <>
                          <Button size="sm" variant="primary" onClick={() => transitionOrder(o.dealer_order_id, 'APPROVED')}>
                            Setujui
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() =>
                              setCommentModal({
                                kind: 'ORDER_TRANSITION',
                                id: o.dealer_order_id,
                                action: 'REJECTED',
                                title: `Tolak Pesanan ${o.order_number}`,
                              })
                            }
                          >
                            Tolak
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
                              title: `Batalkan Pesanan ${o.order_number}`,
                            })
                          }
                        >
                          Batal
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

      <Modal open={modalOpen} title="Buat Rencana Permintaan" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreatePlan} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Nama Rencana</label>
            <input
              type="text"
              required
              value={planForm.planName}
              onChange={(e) => setPlanForm({ ...planForm, planName: e.target.value })}
              placeholder="Rencana pasok bulanan"
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Periode (YYYY-MM)</label>
              <input
                type="text"
                required
                value={planForm.periodCode}
                onChange={(e) => setPlanForm({ ...planForm, periodCode: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Wilayah</label>
              <select
                value={planForm.regionId}
                onChange={(e) => setPlanForm({ ...planForm, regionId: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {(master?.regions || []).map((r: any) => (
                  <option key={r.region_id} value={r.region_id}>
                    {r.region_name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold">Baris Model ({planForm.lines.length})</label>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  setPlanForm({
                    ...planForm,
                    lines: [
                      ...planForm.lines,
                      {
                        modelId: master?.models?.[1]?.model_id || defaultModelId,
                        forecastQty: 20,
                        dealerOrderQty: 5,
                        plannedQty: 25,
                      },
                    ],
                  })
                }
              >
                <Plus className="w-3 h-3" /> Tambah Baris
              </Button>
            </div>
            {planForm.lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-end p-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                <div className="col-span-5">
                  <label className="block text-[11px] font-semibold mb-0.5">Model</label>
                  <select
                    value={line.modelId}
                    onChange={(e) => {
                      const lines = [...planForm.lines];
                      lines[idx] = { ...lines[idx], modelId: e.target.value };
                      setPlanForm({ ...planForm, lines });
                    }}
                    className="w-full px-2 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {(master?.models || []).map((m: any) => (
                      <option key={m.model_id} value={m.model_id}>
                        {m.model_code}
                      </option>
                    ))}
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
                  <label className="block text-[11px] font-semibold mb-0.5">Rencana</label>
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
                      aria-label="Hapus baris"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <Button type="submit" variant="primary" className="w-full">
            Simpan Draf Rencana
          </Button>
        </form>
      </Modal>

      <Modal open={Boolean(editPlan)} title="Ubah Draf Rencana Permintaan" onClose={() => setEditPlan(null)}>
        {editPlan && (
          <form onSubmit={handleSaveEditPlan} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Nama Rencana</label>
                <input
                  type="text"
                  required
                  value={editPlan.plan_name}
                  onChange={(e) => setEditPlan({ ...editPlan, plan_name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Periode</label>
                <input
                  type="text"
                  required
                  value={editPlan.period_code}
                  onChange={(e) => setEditPlan({ ...editPlan, period_code: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
                />
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold">Baris Model</label>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setEditPlan({
                      ...editPlan,
                      lines: [...(editPlan.lines || []), { modelId: defaultModelId, forecastQty: 20, dealerOrderQty: 0, plannedQty: 20 }],
                    })
                  }
                >
                  <Plus className="w-3 h-3" /> Tambah Baris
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
                      {(master?.models || []).map((m: any) => (
                        <option key={m.model_id} value={m.model_id}>
                          {m.model_code}
                        </option>
                      ))}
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
                        aria-label="Hapus baris"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <Button type="submit" variant="primary" className="w-full">
              Simpan Perubahan
            </Button>
          </form>
        )}
      </Modal>

      <Modal open={orderModalOpen} title="Buat Pesanan Dealer" onClose={() => setOrderModalOpen(false)}>
        <form onSubmit={handleCreateOrder} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Dealer</label>
            <select
              value={orderForm.dealerId}
              onChange={(e) => setOrderForm({ ...orderForm, dealerId: e.target.value })}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
            >
              {(master?.dealers || []).map((d: any) => (
                <option key={d.dealer_id} value={d.dealer_id}>
                  {d.dealer_name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold">Baris Kendaraan ({orderForm.lines.length})</label>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  setOrderForm({
                    ...orderForm,
                    lines: [...orderForm.lines, { modelId: master?.models?.[1]?.model_id || defaultModelId, quantity: 5 }],
                  })
                }
              >
                <Plus className="w-3 h-3" /> Tambah Model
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
                    {(master?.models || []).map((m: any) => (
                      <option key={m.model_id} value={m.model_id}>
                        {m.model_code}
                      </option>
                    ))}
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
                      aria-label="Hapus baris"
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
              <label className="block font-semibold mb-1">Periode</label>
              <input
                type="text"
                required
                value={orderForm.requestedPeriod}
                onChange={(e) => setOrderForm({ ...orderForm, requestedPeriod: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Tanggal Diminta</label>
              <input
                type="date"
                required
                value={orderForm.requestedDate}
                onChange={(e) => setOrderForm({ ...orderForm, requestedDate: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Catatan</label>
            <input
              type="text"
              value={orderForm.notes}
              onChange={(e) => setOrderForm({ ...orderForm, notes: e.target.value })}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <label className="flex items-center gap-2 text-[#475569]">
            <input
              type="checkbox"
              checked={orderForm.submitImmediately}
              onChange={(e) => setOrderForm({ ...orderForm, submitImmediately: e.target.checked })}
            />
            <span>Langsung ajukan untuk persetujuan</span>
          </label>
          <Button type="submit" variant="primary" className="w-full">
            {orderForm.submitImmediately ? 'Ajukan Pesanan Dealer' : 'Simpan Draf Pesanan'}
          </Button>
        </form>
      </Modal>

      <Modal open={Boolean(editOrder)} title={`Ubah Pesanan · ${editOrder?.order_number || ''}`} onClose={() => setEditOrder(null)}>
        {editOrder && (
          <form onSubmit={handleSaveEditOrder} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Periode</label>
                <input
                  type="text"
                  required
                  value={editOrder.requested_period}
                  onChange={(e) => setEditOrder({ ...editOrder, requested_period: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Tanggal Diminta</label>
                <input
                  type="date"
                  required
                  value={editOrder.requested_date}
                  onChange={(e) => setEditOrder({ ...editOrder, requested_date: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
                />
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold">Baris Kendaraan</label>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setEditOrder({
                      ...editOrder,
                      lines: [...(editOrder.lines || []), { modelId: defaultModelId, quantity: 5 }],
                    })
                  }
                >
                  <Plus className="w-3 h-3" /> Tambah Model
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
                      {(master?.models || []).map((m: any) => (
                        <option key={m.model_id} value={m.model_id}>
                          {m.model_code}
                        </option>
                      ))}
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
                        aria-label="Hapus baris"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div>
              <label className="block font-semibold mb-1">Catatan</label>
              <input
                type="text"
                value={editOrder.notes || ''}
                onChange={(e) => setEditOrder({ ...editOrder, notes: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <Button type="submit" variant="primary" className="w-full">
              Simpan Perubahan
            </Button>
          </form>
        )}
      </Modal>

      <Modal open={Boolean(commentModal)} title={commentModal?.title || 'Alasan Transisi'} onClose={() => setCommentModal(null)}>
        <form onSubmit={handleCommentSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Alasan / Catatan</label>
            <textarea
              rows={3}
              required
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Tuliskan alasan perubahan status..."
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <Button type="submit" variant="primary" className="w-full">
            Konfirmasi
          </Button>
        </form>
      </Modal>

      <TraceabilityModal target={traceTarget} onClose={() => setTraceTarget(null)} />
    </div>
  );
}
