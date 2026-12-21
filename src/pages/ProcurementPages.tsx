import React, { useEffect, useMemo, useState } from 'react';
import { Check, Edit3, GitBranch, Paperclip, Plus, Send, Trash2, Wrench } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api.ts';
import { useAuth } from '../lib/authContext.tsx';
import { formatCurrencyUsd, formatDomainToken, formatNumber, formatStatusLabel } from '../lib/format.ts';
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
  StatusBadge,
} from '../components/ui/Primitives.tsx';
import { AttachmentsPanel, ConfirmModal, TraceabilityModal } from '../components/ui/EntityExtensions.tsx';

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function currentQuarterCode(): string {
  const d = new Date();
  const q = Math.floor(d.getMonth() / 3) + 1;
  return `${d.getFullYear()}-Q${q}`;
}

function formatUnitPrice(price: number | null | undefined): string {
  if (price === null || price === undefined || !Number.isFinite(Number(price))) return 'Harga belum diatur';
  return `USD ${Number(price).toLocaleString('id-ID')}`;
}

const PUBLIC_AGG_CATEGORY_MAP: Record<string, string> = {
  'Total suppliers (Tier 1)': 'Total Pemasok (Tier-1)',
  'Japan (parts)': 'Jepang (Komponen)',
  'Overseas (parts)': 'Luar Jepang (Komponen)',
  'Japan (equipment, logistics, etc.)': 'Jepang (Peralatan, Logistik, dll.)',
  'Overseas (equipment, logistics, etc.)': 'Luar Jepang (Peralatan, Logistik, dll.)',
};

const PUBLIC_AGG_FOOTNOTE_MAP: Record<string, string> = {
  'Category count reported in SDB25; not an individual supplier performance metric.':
    'Jumlah pemasok per kategori dari laporan keberlanjutan SDB25; bukan metrik kinerja pemasok individu.',
  'Total Tier-1 count reported in SDB25; see source for the reporting scope.':
    'Total pemasok Tier-1 berdasarkan laporan SDB25; lihat dokumen sumber untuk ruang lingkup pelaporan.',
  'Scope: Toyota Motor Corporation and 20 overseas companies (SDB25 footnote 27).':
    'Cakupan: Toyota Motor Corporation dan 20 perusahaan luar negeri (catatan kaki 27 SDB25).',
};

function formatAggregateCategory(category: string): string {
  return PUBLIC_AGG_CATEGORY_MAP[category] || category;
}

function formatAggregateFootnote(footnote: string | null | undefined): string {
  if (!footnote) return 'Agregat jumlah pemasok Tier-1 dari publikasi resmi SDB25.';
  return PUBLIC_AGG_FOOTNOTE_MAP[footnote] || footnote;
}

const DEFAULT_ASSESSMENT_ITEMS = [
  { rubricCategory: 'Sistem Manajemen Mutu', score: 90, finding: '' },
  { rubricCategory: 'Keandalan Pengiriman Tepat Waktu', score: 88, finding: '' },
  { rubricCategory: 'Keberlanjutan & Kepatuhan Karbon', score: 85, finding: '' },
];

function PublicSupplierTable({ rows }: { rows: any[] }) {
  if (!rows.length) return <EmptyState title="Belum ada data publik pemasok" />;
  const years = [...new Set(rows.map((r) => String(r.fiscal_year)))].sort();
  const categories = [...new Set(rows.map((r) => String(r.category)))];
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
          <tr>
            <th className="py-2.5 px-3 font-semibold">Kategori pemasok</th>
            {years.map((year) => (
              <th key={year} className="py-2.5 px-3 font-semibold text-right">{year}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#EEF2F6]">
          {categories.map((category) => (
            <tr key={category} className="hover:bg-[#F8FAFC]">
              <th scope="row" className="py-2.5 px-3 font-medium text-[#0F172A]">{formatAggregateCategory(category)}</th>
              {years.map((year) => {
                const agg = rows.find((r) => String(r.fiscal_year) === year && r.category === category);
                return (
                  <td key={year} className="py-2.5 px-3 text-right tabular-nums font-semibold text-[#0F172A] whitespace-nowrap">
                    {agg ? (
                      <span className="inline-flex items-center gap-1.5">
                        {formatNumber(agg.supplier_count)}
                        <InfoTooltip
                          title={`${year} · ${formatAggregateCategory(category)}`}
                          content={formatAggregateFootnote(agg.scope_footnote)}
                          label={`Catatan cakupan ${year}`}
                        />
                      </span>
                    ) : (
                      '-'
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SuppliersAndAssessmentsPage({
  detailSupplierId,
  detailAssessmentId,
  initialSection = 'suppliers',
}: {
  detailSupplierId?: string;
  detailAssessmentId?: string;
  initialSection?: 'suppliers' | 'assessments' | 'corrective-actions';
}) {
  const { hasPermission } = useAuth();
  const [section, setSection] = useState<'all' | 'suppliers' | 'assessments' | 'corrective-actions'>(
    detailSupplierId ? 'suppliers' : detailAssessmentId ? 'assessments' : initialSection === 'suppliers' ? 'all' : initialSection
  );
  const [supData, setSupData] = useState<any>(null);
  const [kpis, setKpis] = useState<any>(null);
  const [master, setMaster] = useState<any>(null);
  const [assessments, setAssessments] = useState<any[]>([]);
  const [cars, setCars] = useState<any[]>([]);
  const [detailSupplier, setDetailSupplier] = useState<any>(null);
  const [editSupplier, setEditSupplier] = useState<any>(null);
  const [editAssessment, setEditAssessment] = useState<any>(null);
  const [reviewAssessmentTarget, setReviewAssessmentTarget] = useState<{
    assessment: any;
    status: 'REVIEWED' | 'REVISION_REQUESTED';
  } | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [verifyCarTarget, setVerifyCarTarget] = useState<{ car: any; decision: 'CLOSED' | 'REJECTED' } | null>(null);
  const [verifyNotes, setVerifyNotes] = useState('');
  const [carModal, setCarModal] = useState<string | null>(null);
  const [supModal, setSupModal] = useState(false);
  const [assessModal, setAssessModal] = useState(false);
  const [partsModalSupplier, setPartsModalSupplier] = useState<any>(null);
  const [expandedCarId, setExpandedCarId] = useState<string | null>(null);

  const [carForm, setCarForm] = useState({ title: '', description: '', dueDate: addDaysIso(14) });
  const [supForm, setSupForm] = useState({
    supplierCode: '',
    supplierName: '',
    regionId: '',
    category: 'Powertrain & Elektronika Hibrida',
    contactName: '',
    contactEmail: '',
  });
  const [assessForm, setAssessForm] = useState({
    supplierId: '',
    assessmentPeriod: currentQuarterCode(),
    notes: '',
    items: DEFAULT_ASSESSMENT_ITEMS.map((item) => ({ ...item })),
    submitImmediately: true,
  });
  const [partLinkForm, setPartLinkForm] = useState<{
    partId: string;
    leadTimeDays: number;
    unitPrice: string;
    isEligible: boolean;
  }>({
    partId: '',
    leadTimeDays: 10,
    unitPrice: '120',
    isEligible: true,
  });
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (detailSupplierId) setSection('suppliers');
    else if (detailAssessmentId) setSection('assessments');
    else if (initialSection !== 'suppliers') setSection(initialSection);
  }, [detailSupplierId, detailAssessmentId, initialSection]);

  const load = () => {
    apiFetch('/procurement/suppliers').then(setSupData).catch(() => {});
    apiFetch('/procurement/kpis').then(setKpis).catch(() => {});
    apiFetch<any[]>('/procurement/assessments').then(setAssessments).catch(() => {});
    apiFetch<any[]>('/procurement/corrective-actions').then(setCars).catch(() => {});
    apiFetch('/master-data').then(setMaster).catch(() => {});
    if (detailSupplierId) {
      apiFetch(`/procurement/suppliers/${detailSupplierId}`).then(setDetailSupplier).catch(() => setDetailSupplier(null));
    } else {
      setDetailSupplier(null);
    }
  };

  useEffect(() => {
    load();
  }, [detailSupplierId]);

  // Sync dynamic defaults from master & suppliers
  useEffect(() => {
    const firstRegion = master?.regions?.[0]?.region_id || '';
    const firstPart = master?.parts?.[0]?.part_id || '';
    const firstSup = supData?.suppliers?.[0]?.supplier_id || master?.suppliers?.[0]?.supplier_id || '';

    setSupForm((prev) =>
      (master?.regions || []).some((r: any) => r.region_id === prev.regionId)
        ? prev
        : { ...prev, regionId: firstRegion || prev.regionId }
    );
    setAssessForm((prev) =>
      (supData?.suppliers || []).some((s: any) => s.supplier_id === prev.supplierId)
        ? prev
        : { ...prev, supplierId: firstSup || prev.supplierId }
    );
    setPartLinkForm((prev) =>
      (master?.parts || []).some((p: any) => p.part_id === prev.partId)
        ? prev
        : { ...prev, partId: firstPart || prev.partId }
    );
  }, [master, supData]);

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/procurement/suppliers', { method: 'POST', body: supForm });
      setSupModal(false);
      setSupForm((prev) => ({ ...prev, supplierCode: '', supplierName: '', contactName: '', contactEmail: '' }));
      setMsg({ tone: 'success', text: 'Pemasok berhasil didaftarkan.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal mendaftarkan pemasok.' });
    }
  };

  const handleSaveSupplierEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editSupplier) return;
    setMsg(null);
    try {
      await apiFetch(`/procurement/suppliers/${editSupplier.supplier_id}`, {
        method: 'PATCH',
        body: {
          supplierName: editSupplier.supplier_name,
          category: editSupplier.category,
          contactName: editSupplier.contact_name,
          contactEmail: editSupplier.contact_email,
          status: editSupplier.status,
        },
      });
      setEditSupplier(null);
      setMsg({ tone: 'success', text: 'Profil pemasok berhasil diperbarui.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal memperbarui pemasok.' });
    }
  };

  const handleAddSupplierPart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partsModalSupplier) return;
    setMsg(null);
    const existing = (partsModalSupplier.parts || []).map((p: any) => ({
      partId: p.part_id,
      leadTimeDays: Number(p.lead_time_days),
      unitPrice: p.unit_price !== undefined && p.unit_price !== null ? Number(p.unit_price) : null,
      isEligible: p.is_eligible !== 0,
    }));
    const merged = existing.filter((p: any) => p.partId !== partLinkForm.partId);
    const parsedPrice = partLinkForm.unitPrice.trim() === '' ? null : Number(partLinkForm.unitPrice);
    merged.push({
      partId: partLinkForm.partId,
      leadTimeDays: Number(partLinkForm.leadTimeDays),
      unitPrice: parsedPrice !== null && Number.isFinite(parsedPrice) ? parsedPrice : null,
      isEligible: Boolean(partLinkForm.isEligible),
    });
    try {
      const updated = await apiFetch(`/procurement/suppliers/${partsModalSupplier.supplier_id}/parts`, {
        method: 'PUT',
        body: { parts: merged },
      });
      setPartsModalSupplier(updated);
      setMsg({ tone: 'success', text: 'Katalog komponen terkualifikasi pemasok diperbarui.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal memperbarui katalog komponen pemasok.' });
    }
  };

  const handleCreateAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/procurement/assessments', {
        method: 'POST',
        body: {
          supplierId: assessForm.supplierId,
          assessmentPeriod: assessForm.assessmentPeriod,
          notes: assessForm.notes,
          submitImmediately: assessForm.submitImmediately,
          items: assessForm.items.map((it) => ({
            rubricCategory: it.rubricCategory,
            score: Number(it.score),
            finding: it.finding.trim(),
            hasFinding: Boolean(it.finding.trim()),
          })),
        },
      });
      setAssessModal(false);
      setAssessForm((prev) => ({
        ...prev,
        notes: '',
        items: DEFAULT_ASSESSMENT_ITEMS.map((item) => ({ ...item })),
      }));
      setMsg({
        tone: 'success',
        text: assessForm.submitImmediately ? 'Penilaian pemasok diajukan untuk tinjauan.' : 'Draf penilaian pemasok disimpan.',
      });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal membuat penilaian pemasok.' });
    }
  };

  const handleSaveAssessmentEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editAssessment) return;
    setMsg(null);
    try {
      await apiFetch(`/procurement/assessments/${editAssessment.assessment_id}`, {
        method: 'PATCH',
        body: {
          assessmentPeriod: editAssessment.assessment_period,
          notes: editAssessment.notes,
          submitNow: Boolean(editAssessment.submitNow),
          items: editAssessment.items.map((it: any) => ({
            rubricCategory: it.rubricCategory,
            score: Number(it.score),
            finding: String(it.finding || '').trim(),
            hasFinding: Boolean(String(it.finding || '').trim()),
          })),
        },
      });
      setEditAssessment(null);
      setMsg({
        tone: 'success',
        text: editAssessment.submitNow ? 'Penilaian diperbarui dan diajukan.' : 'Draf penilaian diperbarui.',
      });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal memperbarui penilaian.' });
    }
  };

  const handleReviewAssessment = async (
    assessmentId: string,
    status: 'UNDER_REVIEW' | 'REVIEWED' | 'REVISION_REQUESTED',
    notes?: string
  ) => {
    setMsg(null);
    try {
      await apiFetch(`/procurement/assessments/${assessmentId}/review`, {
        method: 'POST',
        body: { status, notes: notes?.trim() || undefined },
      });
      setReviewAssessmentTarget(null);
      setReviewNotes('');
      setMsg({ tone: 'success', text: `Status penilaian diperbarui: ${formatStatusLabel(status)}.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal meninjau penilaian.' });
    }
  };

  const handleCreateCar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!carModal) return;
    setMsg(null);
    try {
      await apiFetch('/procurement/corrective-actions', {
        method: 'POST',
        body: { assessmentId: carModal, ...carForm },
      });
      setCarModal(null);
      setCarForm({ title: '', description: '', dueDate: addDaysIso(14) });
      setMsg({ tone: 'success', text: 'Tindakan perbaikan (CAR) ditugaskan ke pemasok.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal membuat tindakan perbaikan.' });
    }
  };

  const handleStartCarReview = async (actionId: string) => {
    setMsg(null);
    try {
      await apiFetch(`/procurement/corrective-actions/${actionId}/transition`, {
        method: 'POST',
        body: { targetStatus: 'UNDER_REVIEW', notes: 'Sedang ditinjau oleh tim pengadaan' },
      });
      setMsg({ tone: 'success', text: 'Tindakan perbaikan dipindahkan ke status Ditinjau.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal memulai tinjauan CAR.' });
    }
  };

  const handleVerifyCar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyCarTarget) return;
    setMsg(null);
    try {
      await apiFetch(`/procurement/corrective-actions/${verifyCarTarget.car.action_id}/verify`, {
        method: 'POST',
        body: {
          decision: verifyCarTarget.decision,
          closureNotes: verifyNotes.trim(),
        },
      });
      setVerifyCarTarget(null);
      setVerifyNotes('');
      setMsg({
        tone: 'success',
        text: `Tindakan perbaikan ditandai ${formatStatusLabel(verifyCarTarget.decision).toLowerCase()}.`,
      });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Verifikasi CAR gagal.' });
    }
  };

  if (!supData) return <LoadingState />;

  const selectedAssessment = detailAssessmentId ? assessments.find((a) => a.assessment_id === detailAssessmentId) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pemasok, Penilaian & Tindakan Perbaikan"
        help="Mengelola direktori pemasok, katalog komponen terkualifikasi, skor rubrik penilaian mutu/keberlanjutan, serta alur tindakan perbaikan (CAR) bersama portal pemasok."
        actions={
          hasPermission('procurement.write') && (
            <div className="flex items-center gap-2 flex-wrap">
              <Button variant="secondary" onClick={() => setAssessModal(true)}>
                <Plus className="w-4 h-4" /> Penilaian Baru
              </Button>
              <Button variant="primary" onClick={() => setSupModal(true)}>
                <Plus className="w-4 h-4" /> Daftar Pemasok
              </Button>
            </div>
          )
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: 'all', label: 'Semua Kualitas Pengadaan' },
          { key: 'suppliers', label: 'Direktori Pemasok' },
          { key: 'assessments', label: 'Penilaian Pemasok' },
          { key: 'corrective-actions', label: 'Tindakan Perbaikan (CAR)' },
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

      {kpis?.summary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-px overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#E2E8F0] [&>*]:rounded-none [&>*]:border-0">
          <KpiCard
            label="Pemasok Aktif"
            value={formatNumber(kpis.summary.activeSuppliers)}
            provenance="SYNTHETIC"
            tone="blue"
          />
          <KpiCard
            label="Cakupan Penilaian"
            value={`${kpis.summary.assessmentCoveragePct}%`}
            meta={`Rata-rata ${kpis.summary.avgAssessmentScore}/100`}
            help="Persentase pemasok aktif yang memiliki penilaian berstatus Diajukan, Ditinjau, atau Selesai Ditinjau."
            provenance="SYNTHETIC"
          />
          <KpiCard
            label="Penutupan CAR"
            value={`${kpis.summary.carClosureRatePct}%`}
            meta={`${formatNumber(kpis.summary.overdueCars)} lewat tenggat`}
            help="Persentase tindakan perbaikan (CAR) yang telah diverifikasi dan ditutup."
            provenance="SYNTHETIC"
            tone={kpis.summary.overdueCars > 0 ? 'amber' : 'emerald'}
          />
          <KpiCard
            label="Konfirmasi PO"
            value={`${kpis.summary.poConfirmationRatePct}%`}
            help="Persentase PO terkirim yang sudah dikonfirmasi oleh pemasok."
            provenance="SYNTHETIC"
          />
          <KpiCard
            label="Nilai PO Aktif"
            value={formatCurrencyUsd(kpis.summary.totalActivePoValue)}
            meta={`${formatNumber(kpis.summary.pricedActivePoLines)}/${formatNumber(kpis.summary.totalActivePoLines)} baris terharga`}
            help="Estimasi total komitmen PO aktif: Σ (jumlah pesan × harga satuan katalog pemasok)."
            provenance="SYNTHETIC"
            tone="blue"
          />
          <KpiCard
            label="OTD Pemasok"
            value={kpis.summary.supplierOtdPct != null ? `${kpis.summary.supplierOtdPct}%` : '-'}
            meta={`${formatNumber(kpis.summary.receivedPoSampleSize)} PO diterima`}
            help="On-Time Delivery: persentase PO yang GRN terakhirnya tidak melewati tanggal target tiba."
            provenance="SYNTHETIC"
            tone="emerald"
          />
        </div>
      )}

      {detailSupplier && (
        <Card
          title={`Profil Pemasok · ${detailSupplier.supplier_code} · ${detailSupplier.supplier_name}`}
          subtitle={`${detailSupplier.region_name} · ${detailSupplier.category}`}
          provenance="SYNTHETIC"
          action={
            <div className="flex items-center gap-2">
              {hasPermission('procurement.write') && (
                <>
                  <Button size="sm" variant="secondary" onClick={() => setEditSupplier({ ...detailSupplier })}>
                    <Edit3 className="w-3 h-3" /> Ubah
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setPartsModalSupplier(detailSupplier)}>
                    <Wrench className="w-3 h-3" /> Katalog Komponen
                  </Button>
                </>
              )}
              <StatusBadge status={detailSupplier.status} />
            </div>
          }
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg space-y-1">
              <div className="font-semibold text-[#0F172A]">Kontak Utama</div>
              <div>{detailSupplier.contact_name}</div>
              <div className="font-mono text-[#64748B]">{detailSupplier.contact_email}</div>
            </div>
            <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg space-y-1 md:col-span-2">
              <div className="font-semibold text-[#0F172A]">
                Komponen Terkualifikasi ({(detailSupplier.parts || []).length})
              </div>
              <div className="flex flex-wrap gap-2 mt-1">
                {(detailSupplier.parts || []).map((p: any) => (
                  <span key={p.part_id} className="px-2 py-1 bg-white border border-[#E2E8F0] rounded font-mono">
                    {p.part_code} · {formatNumber(p.lead_time_days)} hr · {formatUnitPrice(p.unit_price)}
                    {p.is_eligible === 0 ? ' · Nonaktif' : ''}
                  </span>
                ))}
                {(detailSupplier.parts || []).length === 0 && (
                  <span className="text-[#64748B]">Belum ada komponen terkualifikasi.</span>
                )}
              </div>
            </div>
          </div>
        </Card>
      )}

      {selectedAssessment && (
        <Card
          title={`Detail Penilaian · ${selectedAssessment.assessment_number}`}
          subtitle={`${selectedAssessment.supplier_name} · Periode ${selectedAssessment.assessment_period} · Skor ${selectedAssessment.total_score}/100`}
          provenance="SYNTHETIC"
          action={<StatusBadge status={selectedAssessment.status} />}
        >
          <div className="space-y-3 text-xs">
            <p className="text-[#475569]">{selectedAssessment.notes || 'Tidak ada catatan auditor.'}</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(selectedAssessment.items || []).map((it: any, idx: number) => (
                <div key={it.item_id || idx} className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#0F172A]">{it.rubric_category}</span>
                    <span className="font-mono font-bold text-[#1E4D8C] shrink-0">{formatNumber(it.score)}/100</span>
                  </div>
                  {it.finding && <div className="text-[11px] text-[#64748B]">Temuan: {it.finding}</div>}
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

      {(section === 'all' || section === 'suppliers') && (
        <>
          <Card
            title="Ringkasan Publik Pemasok Tier-1"
            help="Agregat jumlah pemasok dari laporan keberlanjutan publik; dipisahkan dari direktori operasional."
            provenance="REAL_PUBLIC"
          >
            <PublicSupplierTable rows={supData.publicAggregates} />
          </Card>

          <Card title="Direktori Pemasok Aktif" provenance="SYNTHETIC">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Kode</th>
                    <th className="py-2.5 px-3 font-semibold">Nama Pemasok</th>
                    <th className="py-2.5 px-3 font-semibold">Wilayah & Kategori</th>
                    <th className="py-2.5 px-3 font-semibold">Komponen Terkualifikasi</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {supData.suppliers.map((s: any) => (
                    <tr key={s.supplier_id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-3 font-mono font-bold text-[#1E4D8C]">
                        <Link to={`/app/procurement/suppliers/${s.supplier_id}`} className="hover:underline">
                          {s.supplier_code}
                        </Link>
                      </td>
                      <td className="py-2.5 px-3 font-medium text-[#0F172A]">{s.supplier_name}</td>
                      <td className="py-2.5 px-3 text-[#475569]">
                        {s.region_name} · {s.category}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">
                        {(s.parts || [])
                          .filter((p: any) => p.is_eligible !== 0)
                          .map(
                            (p: any) =>
                              `${p.part_code} (${p.lead_time_days} hr${p.unit_price != null ? ` · USD ${formatNumber(p.unit_price)}` : ''})`
                          )
                          .join(', ') || 'Belum ada'}
                      </td>
                      <td className="py-2.5 px-3"><StatusBadge status={s.status} /></td>
                      <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                        {hasPermission('procurement.write') && (
                          <>
                            <Button size="sm" variant="ghost" onClick={() => setEditSupplier({ ...s })}>
                              <Edit3 className="w-3 h-3" /> Ubah
                            </Button>
                            <Button size="sm" variant="secondary" onClick={() => setPartsModalSupplier(s)}>
                              <Wrench className="w-3 h-3" /> Komponen
                            </Button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {(section === 'all' || section === 'assessments' || section === 'corrective-actions') && (
        <div className={`grid grid-cols-1 ${section === 'all' ? 'lg:grid-cols-2' : ''} gap-6`}>
          {(section === 'all' || section === 'assessments') && (
            <Card
              title="Penilaian Mutu & Keberlanjutan Pemasok"
              help="Alur status penilaian: Draf → Diajukan → Ditinjau → Selesai Ditinjau atau Perlu Revisi."
              provenance="SYNTHETIC"
            >
              {assessments.length === 0 ? (
                <EmptyState title="Belum ada penilaian pemasok" description="Buat penilaian rubrik untuk mengukur kinerja mutu, pengiriman, dan keberlanjutan." />
              ) : (
                <div className="space-y-3">
                  {assessments.map((a) => (
                    <div
                      key={a.assessment_id}
                      className="p-3.5 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2.5">
                          <Link
                            to={`/app/procurement/assessments/${a.assessment_id}`}
                            className="font-mono font-bold text-[#1E4D8C] hover:underline"
                          >
                            {a.assessment_number}
                          </Link>
                          <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                          <StatusBadge status={a.status} />
                        </div>
                        <div className="text-[#0F172A] font-medium mt-1">
                          {a.supplier_name} · Skor {a.total_score}/100 ({a.assessment_period})
                        </div>
                        {a.notes && <div className="text-[#64748B] mt-0.5">{a.notes}</div>}
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap sm:shrink-0">
                        {hasPermission('procurement.write') && ['DRAFT', 'REVISION_REQUESTED'].includes(a.status) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setEditAssessment({
                                assessment_id: a.assessment_id,
                                assessment_number: a.assessment_number,
                                assessment_period: a.assessment_period,
                                notes: a.notes || '',
                                items:
                                  (a.items || []).length > 0
                                    ? a.items.map((it: any) => ({
                                        rubricCategory: it.rubric_category,
                                        score: Number(it.score ?? 85),
                                        finding: it.finding || '',
                                      }))
                                    : DEFAULT_ASSESSMENT_ITEMS.map((item) => ({ ...item })),
                                submitNow: true,
                              })
                            }
                          >
                            <Edit3 className="w-3 h-3" /> Ubah
                          </Button>
                        )}
                        {hasPermission('procurement.approve') && a.status === 'SUBMITTED' && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => handleReviewAssessment(a.assessment_id, 'UNDER_REVIEW', 'Mulai peninjauan pengadaan')}
                          >
                            Tinjau
                          </Button>
                        )}
                        {hasPermission('procurement.approve') && ['SUBMITTED', 'UNDER_REVIEW'].includes(a.status) && (
                          <>
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => {
                                setReviewAssessmentTarget({ assessment: a, status: 'REVIEWED' });
                                setReviewNotes(a.notes || '');
                              }}
                            >
                              Selesai Tinjau
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => {
                                setReviewAssessmentTarget({ assessment: a, status: 'REVISION_REQUESTED' });
                                setReviewNotes('');
                              }}
                            >
                              Minta Revisi
                            </Button>
                          </>
                        )}
                        {hasPermission('procurement.write') && (
                          <Button size="sm" variant="secondary" onClick={() => setCarModal(a.assessment_id)}>
                            <Plus className="w-3 h-3" /> Buat CAR
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {(section === 'all' || section === 'corrective-actions') && (
            <Card title="Tindakan Perbaikan (CAR)" provenance="SYNTHETIC">
              {cars.length === 0 ? (
                <EmptyState title="Tidak ada tindakan perbaikan" description="CAR dapat diterbitkan dari kartu penilaian pemasok." />
              ) : (
                <div className="space-y-3">
                  {cars.map((c) => (
                    <div key={c.action_id} className="p-3.5 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] text-xs space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-[#0F172A]">
                          {c.action_number} · {c.supplier_code}
                        </span>
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setExpandedCarId(expandedCarId === c.action_id ? null : c.action_id)}
                          >
                            <Paperclip className="w-3 h-3" /> Lampiran
                          </Button>
                          <StatusBadge status={c.status} />
                        </div>
                      </div>
                      <div className="font-semibold text-[#0F172A]">{c.title}</div>
                      {c.supplier_response && (
                        <div className="p-2.5 bg-white border border-[#E2E8F0] rounded-lg text-[#334155]">
                          <strong>Tanggapan Pemasok:</strong> {c.supplier_response}
                          {c.evidence_reference ? ` (${c.evidence_reference})` : ''}
                        </div>
                      )}
                      {hasPermission('procurement.approve') && ['SUBMITTED', 'UNDER_REVIEW'].includes(c.status) && (
                        <div className="flex items-center gap-2 pt-1 flex-wrap">
                          {c.status === 'SUBMITTED' && (
                            <Button size="sm" variant="secondary" onClick={() => handleStartCarReview(c.action_id)}>
                              Mulai Tinjau
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => {
                              setVerifyCarTarget({ car: c, decision: 'CLOSED' });
                              setVerifyNotes('Bukti perbaikan terverifikasi.');
                            }}
                          >
                            <Check className="w-3 h-3" /> Verifikasi & Tutup
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => {
                              setVerifyCarTarget({ car: c, decision: 'REJECTED' });
                              setVerifyNotes('');
                            }}
                          >
                            Tolak
                          </Button>
                        </div>
                      )}
                      {expandedCarId === c.action_id && (
                        <AttachmentsPanel
                          entityType="CORRECTIVE_ACTION"
                          entityId={c.action_id}
                          canUpload={hasPermission('procurement.write')}
                          compact
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      <Modal open={supModal} title="Daftar Pemasok Baru" onClose={() => setSupModal(false)}>
        <form onSubmit={handleCreateSupplier} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Kode Pemasok</label>
              <input
                type="text"
                required
                value={supForm.supplierCode}
                onChange={(e) => setSupForm({ ...supForm, supplierCode: e.target.value })}
                placeholder="SUP-NEW-01"
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Wilayah</label>
              <select
                required
                value={supForm.regionId}
                onChange={(e) => setSupForm({ ...supForm, regionId: e.target.value })}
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
          <div>
            <label className="block font-semibold mb-1">Nama Pemasok</label>
            <input
              type="text"
              required
              value={supForm.supplierName}
              onChange={(e) => setSupForm({ ...supForm, supplierName: e.target.value })}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Kategori</label>
            <input
              type="text"
              required
              value={supForm.category}
              onChange={(e) => setSupForm({ ...supForm, category: e.target.value })}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Nama Kontak</label>
              <input
                type="text"
                required
                value={supForm.contactName}
                onChange={(e) => setSupForm({ ...supForm, contactName: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Email Kontak</label>
              <input
                type="email"
                required
                value={supForm.contactEmail}
                onChange={(e) => setSupForm({ ...supForm, contactEmail: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
              />
            </div>
          </div>
          <Button type="submit" variant="primary" className="w-full">Simpan Pemasok</Button>
        </form>
      </Modal>

      <Modal open={Boolean(editSupplier)} title={`Ubah Pemasok · ${editSupplier?.supplier_code || ''}`} onClose={() => setEditSupplier(null)}>
        {editSupplier && (
          <form onSubmit={handleSaveSupplierEdit} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Nama Pemasok</label>
                <input
                  type="text"
                  required
                  value={editSupplier.supplier_name}
                  onChange={(e) => setEditSupplier({ ...editSupplier, supplier_name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Status</label>
                <select
                  value={editSupplier.status}
                  onChange={(e) => setEditSupplier({ ...editSupplier, status: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
                >
                  <option value="ACTIVE">Aktif</option>
                  <option value="INACTIVE">Nonaktif</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Kategori</label>
              <input
                type="text"
                required
                value={editSupplier.category}
                onChange={(e) => setEditSupplier({ ...editSupplier, category: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Nama Kontak</label>
                <input
                  type="text"
                  required
                  value={editSupplier.contact_name}
                  onChange={(e) => setEditSupplier({ ...editSupplier, contact_name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Email Kontak</label>
                <input
                  type="email"
                  required
                  value={editSupplier.contact_email}
                  onChange={(e) => setEditSupplier({ ...editSupplier, contact_email: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
                />
              </div>
            </div>
            <Button type="submit" variant="primary" className="w-full">Simpan Perubahan</Button>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(partsModalSupplier)}
        title={`Katalog Komponen · ${partsModalSupplier?.supplier_name || ''}`}
        onClose={() => setPartsModalSupplier(null)}
      >
        {partsModalSupplier && (
          <div className="space-y-4 text-xs">
            <div className="space-y-1.5">
              {(partsModalSupplier.parts || []).length === 0 ? (
                <p className="text-[#64748B]">Belum ada komponen terkualifikasi untuk pemasok ini.</p>
              ) : (
                partsModalSupplier.parts.map((p: any) => (
                  <div
                    key={p.part_id}
                    className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-mono font-bold text-[#0F172A]">{p.part_code}</span> · {p.part_name}
                    </div>
                    <span className="font-mono tabular-nums text-[#475569] shrink-0">
                      {formatNumber(p.lead_time_days)} hr · {formatUnitPrice(p.unit_price)} ·{' '}
                      {p.is_eligible !== 0 ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleAddSupplierPart} className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-2.5">
              <div className="font-semibold text-[#0F172A]">Tambah / Perbarui Kualifikasi Komponen</div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold mb-0.5">Komponen</label>
                  <select
                    required
                    value={partLinkForm.partId}
                    onChange={(e) => setPartLinkForm({ ...partLinkForm, partId: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {(master?.parts || []).map((p: any) => (
                      <option key={p.part_id} value={p.part_id}>
                        {p.part_code}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-0.5">Lead Time (Hari)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={partLinkForm.leadTimeDays}
                    onChange={(e) => setPartLinkForm({ ...partLinkForm, leadTimeDays: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg font-mono bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-0.5">Harga Satuan (USD)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={partLinkForm.unitPrice}
                    onChange={(e) => setPartLinkForm({ ...partLinkForm, unitPrice: e.target.value })}
                    placeholder="Opsional"
                    className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg font-mono bg-white"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-[#475569]">
                <input
                  type="checkbox"
                  checked={partLinkForm.isEligible}
                  onChange={(e) => setPartLinkForm({ ...partLinkForm, isEligible: e.target.checked })}
                />
                <span>Memenuhi syarat untuk pembuatan PO</span>
              </label>
              <Button type="submit" size="sm" variant="primary">Simpan Kualifikasi</Button>
            </form>
          </div>
        )}
      </Modal>

      <Modal open={assessModal} title="Buat Penilaian Pemasok" onClose={() => setAssessModal(false)}>
        <form onSubmit={handleCreateAssessment} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Pemasok</label>
              <select
                required
                value={assessForm.supplierId}
                onChange={(e) => setAssessForm({ ...assessForm, supplierId: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {supData.suppliers.map((s: any) => (
                  <option key={s.supplier_id} value={s.supplier_id}>
                    {s.supplier_code} · {s.supplier_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Periode Penilaian</label>
              <input
                type="text"
                required
                value={assessForm.assessmentPeriod}
                onChange={(e) => setAssessForm({ ...assessForm, assessmentPeriod: e.target.value })}
                placeholder="2026-Q4"
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
          </div>
          <div className="space-y-2">
            <label className="block font-semibold">Rubrik Penilaian (0-100)</label>
            {assessForm.items.map((item, idx) => (
              <div key={idx} className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg space-y-2">
                <div className="grid grid-cols-12 gap-2 items-center">
                  <span className="col-span-9 font-medium text-[#0F172A]">{item.rubricCategory}</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    required
                    value={item.score}
                    onChange={(e) => {
                      const next = [...assessForm.items];
                      next[idx] = { ...next[idx], score: Number(e.target.value) };
                      setAssessForm({ ...assessForm, items: next });
                    }}
                    className="col-span-3 px-2.5 py-1 border border-[#CBD5E1] rounded-lg font-mono bg-white"
                  />
                </div>
                <input
                  type="text"
                  placeholder="Temuan rubrik (opsional)"
                  value={item.finding}
                  onChange={(e) => {
                    const next = [...assessForm.items];
                    next[idx] = { ...next[idx], finding: e.target.value };
                    setAssessForm({ ...assessForm, items: next });
                  }}
                  className="w-full px-2.5 py-1 border border-[#CBD5E1] rounded-lg bg-white"
                />
              </div>
            ))}
          </div>
          <div>
            <label className="block font-semibold mb-1">Catatan Auditor</label>
            <textarea
              rows={2}
              required
              value={assessForm.notes}
              onChange={(e) => setAssessForm({ ...assessForm, notes: e.target.value })}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <label className="flex items-center gap-2 text-[#475569]">
            <input
              type="checkbox"
              checked={assessForm.submitImmediately}
              onChange={(e) => setAssessForm({ ...assessForm, submitImmediately: e.target.checked })}
            />
            <span>Ajukan langsung untuk ditinjau (kosongkan untuk simpan Draf)</span>
          </label>
          <Button type="submit" variant="primary" className="w-full" disabled={!assessForm.supplierId}>
            {assessForm.submitImmediately ? 'Ajukan Penilaian' : 'Simpan Draf Penilaian'}
          </Button>
        </form>
      </Modal>

      <Modal
        open={Boolean(editAssessment)}
        title={`Ubah Penilaian · ${editAssessment?.assessment_number || ''}`}
        onClose={() => setEditAssessment(null)}
      >
        {editAssessment && (
          <form onSubmit={handleSaveAssessmentEdit} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">Periode Penilaian</label>
              <input
                type="text"
                required
                value={editAssessment.assessment_period}
                onChange={(e) => setEditAssessment({ ...editAssessment, assessment_period: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <div className="space-y-2">
              <label className="block font-semibold">Rubrik Penilaian (0-100)</label>
              {editAssessment.items.map((item: any, idx: number) => (
                <div key={idx} className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg space-y-2">
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <span className="col-span-9 font-medium text-[#0F172A]">{item.rubricCategory}</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      required
                      value={item.score}
                      onChange={(e) => {
                        const next = [...editAssessment.items];
                        next[idx] = { ...next[idx], score: Number(e.target.value) };
                        setEditAssessment({ ...editAssessment, items: next });
                      }}
                      className="col-span-3 px-2.5 py-1 border border-[#CBD5E1] rounded-lg font-mono bg-white"
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Temuan rubrik (opsional)"
                    value={item.finding}
                    onChange={(e) => {
                      const next = [...editAssessment.items];
                      next[idx] = { ...next[idx], finding: e.target.value };
                      setEditAssessment({ ...editAssessment, items: next });
                    }}
                    className="w-full px-2.5 py-1 border border-[#CBD5E1] rounded-lg bg-white"
                  />
                </div>
              ))}
            </div>
            <div>
              <label className="block font-semibold mb-1">Catatan Auditor</label>
              <textarea
                rows={2}
                required
                value={editAssessment.notes}
                onChange={(e) => setEditAssessment({ ...editAssessment, notes: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <label className="flex items-center gap-2 text-[#475569]">
              <input
                type="checkbox"
                checked={editAssessment.submitNow}
                onChange={(e) => setEditAssessment({ ...editAssessment, submitNow: e.target.checked })}
              />
              <span>Ajukan penilaian setelah disimpan</span>
            </label>
            <Button type="submit" variant="primary" className="w-full">Simpan Perubahan</Button>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(reviewAssessmentTarget)}
        title={
          reviewAssessmentTarget?.status === 'REVISION_REQUESTED'
            ? `Minta Revisi · ${reviewAssessmentTarget?.assessment?.assessment_number || ''}`
            : `Selesaikan Tinjauan · ${reviewAssessmentTarget?.assessment?.assessment_number || ''}`
        }
        onClose={() => setReviewAssessmentTarget(null)}
      >
        {reviewAssessmentTarget && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleReviewAssessment(
                reviewAssessmentTarget.assessment.assessment_id,
                reviewAssessmentTarget.status,
                reviewNotes
              );
            }}
            className="space-y-3 text-xs"
          >
            <div>
              <label className="block font-semibold mb-1">Catatan Peninjau</label>
              <textarea
                rows={3}
                required={reviewAssessmentTarget.status === 'REVISION_REQUESTED'}
                placeholder={
                  reviewAssessmentTarget.status === 'REVISION_REQUESTED'
                    ? 'Jelaskan bagian penilaian yang perlu direvisi'
                    : 'Catatan hasil peninjauan (opsional)'
                }
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <Button
              type="submit"
              variant={reviewAssessmentTarget.status === 'REVISION_REQUESTED' ? 'danger' : 'primary'}
              className="w-full"
            >
              {reviewAssessmentTarget.status === 'REVISION_REQUESTED' ? 'Kirim Permintaan Revisi' : 'Tandai Selesai Ditinjau'}
            </Button>
          </form>
        )}
      </Modal>

      <Modal open={Boolean(carModal)} title="Terbitkan Tindakan Perbaikan (CAR)" onClose={() => setCarModal(null)}>
        <form onSubmit={handleCreateCar} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Judul Tindakan</label>
            <input
              type="text"
              required
              value={carForm.title}
              onChange={(e) => setCarForm({ ...carForm, title: e.target.value })}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Deskripsi Temuan</label>
            <textarea
              required
              value={carForm.description}
              onChange={(e) => setCarForm({ ...carForm, description: e.target.value })}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
              rows={3}
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Tenggat Penyelesaian</label>
            <input
              type="date"
              required
              value={carForm.dueDate}
              onChange={(e) => setCarForm({ ...carForm, dueDate: e.target.value })}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
            />
          </div>
          <Button type="submit" variant="primary" className="w-full">Tugaskan ke Pemasok</Button>
        </form>
      </Modal>

      <Modal
        open={Boolean(verifyCarTarget)}
        title={
          verifyCarTarget?.decision === 'CLOSED'
            ? `Verifikasi & Tutup · ${verifyCarTarget?.car?.action_number || ''}`
            : `Tolak Bukti CAR · ${verifyCarTarget?.car?.action_number || ''}`
        }
        onClose={() => setVerifyCarTarget(null)}
      >
        {verifyCarTarget && (
          <form onSubmit={handleVerifyCar} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">Catatan Verifikasi</label>
              <textarea
                rows={3}
                required
                placeholder="Tuliskan catatan verifikasi atau alasan penolakan"
                value={verifyNotes}
                onChange={(e) => setVerifyNotes(e.target.value)}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <Button type="submit" variant={verifyCarTarget.decision === 'CLOSED' ? 'primary' : 'danger'} className="w-full">
              {verifyCarTarget.decision === 'CLOSED' ? 'Verifikasi & Tutup CAR' : 'Tolak Tanggapan CAR'}
            </Button>
          </form>
        )}
      </Modal>
    </div>
  );
}

export function ProcurementOrdersPage({
  detailPrId,
  detailPoId,
  initialSection = 'orders',
}: {
  detailPrId?: string;
  detailPoId?: string;
  initialSection?: 'orders' | 'requests' | 'confirmations' | 'receipts';
}) {
  const { hasPermission } = useAuth();
  const [section, setSection] = useState<'all' | 'orders' | 'requests' | 'confirmations' | 'receipts'>(
    detailPrId ? 'requests' : detailPoId ? 'orders' : initialSection === 'orders' ? 'all' : initialSection
  );
  const [prs, setPrs] = useState<any[]>([]);
  const [pos, setPos] = useState<any[]>([]);
  const [master, setMaster] = useState<any>(null);
  const [prModal, setPrModal] = useState(false);
  const [editPr, setEditPr] = useState<any>(null);
  const [poModal, setPoModal] = useState(false);
  const [editPo, setEditPo] = useState<any>(null);
  const [detailPo, setDetailPo] = useState<any>(null);
  const [rejectPoTarget, setRejectPoTarget] = useState<any>(null);
  const [rejectPoComment, setRejectPoComment] = useState('');
  const [confirmAction, setConfirmAction] = useState<{ title: string; message: string; onConfirm: () => void } | null>(null);
  const [traceTarget, setTraceTarget] = useState<{ entityType: string; entityId: string; label?: string } | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [prForm, setPrForm] = useState({
    notes: '',
    submitImmediately: true,
    lines: [{ partId: '', warehouseId: '', quantity: 50, needByDate: addDaysIso(14) }],
  });
  const [poForm, setPoForm] = useState<{
    prId: string;
    supplierId: string;
    warehouseId: string;
    expectedDeliveryDate: string;
    lines: { prLineId?: string | null; partId: string; orderedQty: number }[];
  }>({
    prId: '',
    supplierId: '',
    warehouseId: '',
    expectedDeliveryDate: addDaysIso(21),
    lines: [{ partId: '', orderedQty: 50 }],
  });

  useEffect(() => {
    if (detailPrId) setSection('requests');
    else if (detailPoId) setSection('orders');
    else if (initialSection !== 'orders') setSection(initialSection);
  }, [detailPrId, detailPoId, initialSection]);

  const load = () => {
    apiFetch<any[]>('/procurement/purchase-requests').then(setPrs).catch(() => {});
    apiFetch<any[]>('/procurement/purchase-orders').then(setPos).catch(() => {});
    apiFetch('/master-data').then(setMaster).catch(() => {});
    if (detailPoId) {
      apiFetch<any>(`/procurement/purchase-orders/${detailPoId}`).then(setDetailPo).catch(() => {});
    }
  };

  useEffect(() => {
    load();
  }, [detailPoId]);

  const receivingWarehouses = useMemo(() => {
    const all = master?.warehouses || [];
    const preferred = all.filter((w: any) => ['RAW_MATERIAL', 'MIXED'].includes(w.warehouse_type));
    return preferred.length > 0 ? preferred : all;
  }, [master]);

  const activeSuppliers = useMemo(() => {
    const all = master?.suppliers || [];
    const active = all.filter((s: any) => s.status !== 'INACTIVE');
    return active.length > 0 ? active : all;
  }, [master]);

  // Sync dynamic defaults from master data
  useEffect(() => {
    if (!master) return;
    const firstPart = master.parts?.[0]?.part_id || '';
    const firstWh = receivingWarehouses[0]?.warehouse_id || '';
    const firstSup = activeSuppliers[0]?.supplier_id || '';

    setPrForm((prev) => {
      const valid = prev.lines.every(
        (l) =>
          (master.parts || []).some((p: any) => p.part_id === l.partId) &&
          (master.warehouses || []).some((w: any) => w.warehouse_id === l.warehouseId)
      );
      if (valid) return prev;
      return {
        ...prev,
        lines: prev.lines.map((l) => ({
          ...l,
          partId: (master.parts || []).some((p: any) => p.part_id === l.partId) ? l.partId : firstPart,
          warehouseId: (master.warehouses || []).some((w: any) => w.warehouse_id === l.warehouseId)
            ? l.warehouseId
            : firstWh,
        })),
      };
    });

    setPoForm((prev) => {
      const supValid = activeSuppliers.some((s: any) => s.supplier_id === prev.supplierId);
      const whValid = receivingWarehouses.some((w: any) => w.warehouse_id === prev.warehouseId);
      const linesValid = prev.lines.every((l) => (master.parts || []).some((p: any) => p.part_id === l.partId));
      if (supValid && whValid && linesValid) return prev;
      return {
        ...prev,
        supplierId: supValid ? prev.supplierId : firstSup,
        warehouseId: whValid ? prev.warehouseId : firstWh,
        lines: prev.lines.map((l) => ({
          ...l,
          partId: (master.parts || []).some((p: any) => p.part_id === l.partId) ? l.partId : firstPart,
        })),
      };
    });
  }, [master, receivingWarehouses, activeSuppliers]);

  const convertiblePrs = useMemo(
    () => prs.filter((p) => ['APPROVED', 'PARTIALLY_CONVERTED'].includes(p.status)),
    [prs]
  );

  const handleSelectSourcePr = (prId: string) => {
    const selected = prs.find((p) => p.pr_id === prId);
    if (!selected) {
      setPoForm((prev) => ({
        ...prev,
        prId: '',
        lines: prev.lines.map((l) => ({ partId: l.partId, orderedQty: l.orderedQty })),
      }));
      return;
    }
    const prLines = (selected.lines || []).map((l: any) => ({
      prLineId: l.pr_line_id,
      partId: l.part_id,
      orderedQty: Number(l.quantity),
    }));
    const prWh = selected.lines?.[0]?.warehouse_id;
    setPoForm((prev) => ({
      ...prev,
      prId,
      warehouseId: prWh || prev.warehouseId,
      lines: prLines.length > 0 ? prLines : prev.lines,
    }));
  };

  const createPr = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/procurement/purchase-requests', {
        method: 'POST',
        body: {
          sourceType: 'MANUAL',
          notes: prForm.notes,
          submitImmediately: prForm.submitImmediately,
          lines: prForm.lines.map((l) => ({ ...l, quantity: Number(l.quantity) })),
        },
      });
      setPrModal(false);
      setPrForm({
        notes: '',
        submitImmediately: true,
        lines: [
          {
            partId: master?.parts?.[0]?.part_id || '',
            warehouseId: receivingWarehouses[0]?.warehouse_id || '',
            quantity: 50,
            needByDate: addDaysIso(14),
          },
        ],
      });
      setMsg({
        tone: 'success',
        text: prForm.submitImmediately ? 'Permintaan pembelian (PR) diajukan untuk persetujuan.' : 'Draf PR disimpan.',
      });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal membuat permintaan pembelian.' });
    }
  };

  const handleSaveEditPr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPr) return;
    setMsg(null);
    try {
      await apiFetch(`/procurement/purchase-requests/${editPr.pr_id}`, {
        method: 'PATCH',
        body: {
          notes: editPr.notes,
          lines: editPr.lines.map((l: any) => ({
            partId: l.partId,
            warehouseId: l.warehouseId,
            quantity: Number(l.quantity),
            needByDate: l.needByDate,
          })),
        },
      });
      setEditPr(null);
      setMsg({ tone: 'success', text: 'Draf permintaan pembelian diperbarui.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal memperbarui permintaan pembelian.' });
    }
  };

  const createPo = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/procurement/purchase-orders', {
        method: 'POST',
        body: {
          prId: poForm.prId || null,
          supplierId: poForm.supplierId,
          warehouseId: poForm.warehouseId,
          expectedDeliveryDate: poForm.expectedDeliveryDate,
          lines: poForm.lines.map((l) => ({
            prLineId: l.prLineId || null,
            partId: l.partId,
            orderedQty: Number(l.orderedQty),
          })),
        },
      });
      setPoModal(false);
      setPoForm((prev) => ({ ...prev, prId: '' }));
      setMsg({ tone: 'success', text: 'Draf pesanan pembelian (PO) berhasil dibuat.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal membuat pesanan pembelian.' });
    }
  };

  const handleSaveEditPo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPo) return;
    setMsg(null);
    try {
      await apiFetch(`/procurement/purchase-orders/${editPo.po_id}`, {
        method: 'PATCH',
        body: {
          expectedDeliveryDate: editPo.expected_delivery_date,
          lines: editPo.lines.map((l: any) => ({ partId: l.partId, orderedQty: Number(l.orderedQty) })),
        },
      });
      setEditPo(null);
      setMsg({ tone: 'success', text: 'Draf pesanan pembelian diperbarui.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal memperbarui pesanan pembelian.' });
    }
  };

  const transitionPo = async (poId: string, action: string, comment?: string) => {
    setMsg(null);
    try {
      await apiFetch(`/procurement/purchase-orders/${poId}/transition`, { method: 'POST', body: { action, comment } });
      setMsg({ tone: 'success', text: `Pesanan pembelian diperbarui (${formatDomainToken(action)}).` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Transisi pesanan pembelian gagal.' });
    }
  };

  const handleConfirmRejectPo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectPoTarget) return;
    await transitionPo(rejectPoTarget.po_id, 'REJECT', rejectPoComment.trim());
    setRejectPoTarget(null);
    setRejectPoComment('');
  };

  const transitionPr = async (prId: string, status: string) => {
    setMsg(null);
    try {
      await apiFetch(`/procurement/purchase-requests/${prId}/transition`, { method: 'POST', body: { status } });
      setMsg({ tone: 'success', text: `Permintaan pembelian diperbarui (${formatStatusLabel(status)}).` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Transisi permintaan pembelian gagal.' });
    }
  };

  const selectedPr = detailPrId ? prs.find((p) => p.pr_id === detailPrId) : null;
  const confirmationsList = pos.flatMap((po) =>
    (po.confirmations || []).map((c: any) => ({
      ...c,
      po_id: po.po_id,
      po_number: po.po_number,
      supplier_name: po.supplier_name,
    }))
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Permintaan & Pesanan Pembelian"
        help="Konfirmasi dari pemasok hanya memperbarui jadwal kedatangan (ETA) untuk perhitungan MRP. Penambahan stok fisik baru dicatat setelah penerimaan gudang (GRN)."
        actions={
          hasPermission('procurement.write') && (
            <div className="flex items-center gap-2 flex-wrap">
              <Button variant="secondary" onClick={() => setPrModal(true)}>
                <Plus className="w-4 h-4" /> Buat PR
              </Button>
              <Button variant="primary" onClick={() => setPoModal(true)}>
                <Plus className="w-4 h-4" /> Buat PO
              </Button>
            </div>
          )
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: 'all', label: 'Semua Pengadaan' },
          { key: 'orders', label: 'Pesanan Pembelian (PO)' },
          { key: 'requests', label: 'Permintaan Pembelian (PR)' },
          { key: 'confirmations', label: 'Konfirmasi Pemasok' },
          { key: 'receipts', label: 'Progres Penerimaan' },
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

      {selectedPr && (
        <Card
          title={`Permintaan Pembelian · ${selectedPr.pr_number}`}
          subtitle={`${formatDomainToken(selectedPr.source_type)} · ${selectedPr.notes || 'Tanpa catatan'}`}
          provenance="SYNTHETIC"
          action={<StatusBadge status={selectedPr.status} />}
        >
          <div className="space-y-2 text-xs">
            {(selectedPr.lines || []).map((l: any, idx: number) => (
              <div
                key={l.pr_line_id || idx}
                className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center justify-between"
              >
                <span className="font-mono font-bold text-[#0F172A]">
                  {l.part_code} · {l.part_name}
                </span>
                <span className="font-mono tabular-nums text-[#475569]">
                  Jumlah {formatNumber(l.quantity)} · Dibutuhkan {l.need_by_date}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {(section === 'all' || section === 'orders' || section === 'receipts') && (
        <Card title="Pesanan Pembelian (PO) & Progres Penerimaan" provenance="SYNTHETIC">
          {pos.length === 0 ? (
            <EmptyState title="Belum ada pesanan pembelian" description="Buat PO secara langsung atau konversi dari PR yang telah disetujui." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Nomor PO</th>
                    <th className="py-2.5 px-3 font-semibold">Pemasok & Tujuan</th>
                    <th className="py-2.5 px-3 font-semibold">Baris (Pesan / Konfirmasi / Terima)</th>
                    <th className="py-2.5 px-3 font-semibold text-right">
                      <span className="inline-flex items-center gap-1 justify-end">
                        Estimasi Nilai
                        <InfoTooltip
                          title="Valuasi PO"
                          content="Dihitung dari Σ (jumlah dipesan × harga satuan pada katalog pemasok). Jika harga satuan belum diisi, nilainya ditandai belum lengkap."
                        />
                      </span>
                    </th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {pos.map((po) => (
                    <tr key={po.po_id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">
                        <Link to={`/app/procurement/purchase-orders/${po.po_id}`} className="text-[#3270BC] hover:underline">
                          {po.po_number}
                        </Link>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-[#0F172A]">{po.supplier_name}</div>
                        <div className="text-[11px] text-[#64748B] font-mono">
                          {po.warehouse_code} · ETA {po.expected_delivery_date}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">
                        {(po.lines || [])
                          .map(
                            (l: any) =>
                              `${l.part_code}: ${formatNumber(l.ordered_qty)} / ${formatNumber(l.confirmed_qty)} / ${formatNumber(l.received_qty)}`
                          )
                          .join('; ')}
                        {(po.goodsReceipts || []).length > 0 && (
                          <div className="text-[11px] text-[#15803D] mt-0.5">
                            GRN: {po.goodsReceipts.map((g: any) => g.grn_number).join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-[#0F172A]">{formatCurrencyUsd(po.estimated_total_value)}</div>
                        {po.estimated_total_value != null && !po.valuation_complete && (
                          <div className="text-[10px] text-[#B45309]">Sebagian belum berharga</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3"><StatusBadge status={po.status} /></td>
                      <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                        {hasPermission('procurement.write') && po.status === 'DRAFT' && (
                          <>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                setEditPo({
                                  po_id: po.po_id,
                                  po_number: po.po_number,
                                  expected_delivery_date: po.expected_delivery_date,
                                  lines: (po.lines || []).map((l: any) => ({ partId: l.part_id, orderedQty: l.ordered_qty })),
                                })
                              }
                            >
                              <Edit3 className="w-3 h-3" /> Ubah
                            </Button>
                            <Button size="sm" variant="secondary" onClick={() => transitionPo(po.po_id, 'SUBMIT')}>
                              Ajukan
                            </Button>
                          </>
                        )}
                        {hasPermission('procurement.approve') && po.status === 'PENDING_APPROVAL' && (
                          <>
                            <Button size="sm" variant="primary" onClick={() => transitionPo(po.po_id, 'APPROVE')}>
                              Setujui
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => {
                                setRejectPoTarget(po);
                                setRejectPoComment('');
                              }}
                            >
                              Tolak
                            </Button>
                          </>
                        )}
                        {hasPermission('procurement.write') && po.status === 'APPROVED' && (
                          <Button size="sm" variant="amber" onClick={() => transitionPo(po.po_id, 'SEND')}>
                            <Send className="w-3 h-3" /> Kirim ke Pemasok
                          </Button>
                        )}
                        {hasPermission('procurement.write') && ['DRAFT', 'PENDING_APPROVAL', 'APPROVED'].includes(po.status) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setConfirmAction({
                                title: `Batalkan ${po.po_number}`,
                                message: 'Membatalkan PO ini akan menghentikan pengiriman ke pemasok.',
                                onConfirm: () => transitionPo(po.po_id, 'CANCEL', 'Dibatalkan sebelum dikirim ke pemasok'),
                              })
                            }
                          >
                            Batal
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" title="Lampiran" onClick={() => setDetailPo(po)}>
                          <Paperclip className="w-3 h-3" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Ketertelusuran"
                          onClick={() =>
                            setTraceTarget({ entityType: 'PURCHASE_ORDER', entityId: po.po_id, label: po.po_number })
                          }
                        >
                          <GitBranch className="w-3 h-3" />
                        </Button>
                        <Link to="/app/inventory/goods-receipts" className="text-[#3270BC] hover:underline font-medium">
                          GRN
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {(section === 'all' || section === 'confirmations') && (
        <Card
          title="Konfirmasi Pengiriman Pemasok"
          help="Konfirmasi pemasok memperbarui proyeksi kedatangan di MRP; penambahan stok fisik dilakukan melalui GRN gudang."
          provenance="SYNTHETIC"
        >
          {confirmationsList.length === 0 ? (
            <EmptyState title="Belum ada konfirmasi pemasok" description="Konfirmasi dari portal pemasok akan tampil di sini." />
          ) : (
            <div className="space-y-2 text-xs">
              {confirmationsList.map((c: any) => (
                <div
                  key={c.confirmation_id}
                  className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <Link to={`/app/procurement/purchase-orders/${c.po_id}`} className="font-mono font-bold text-[#1E4D8C] hover:underline">
                      {c.po_number}
                    </Link>
                    <span className="ml-2 text-[#0F172A] font-medium">{c.supplier_name}</span>
                    <span className="ml-2 font-mono tabular-nums text-[#475569]">
                      {formatDomainToken(c.confirmation_type)} · Dikonfirmasi {formatNumber(c.confirmed_qty)} · ETA {c.eta_date}
                    </span>
                    {c.exception_note && <div className="text-[#B45309] mt-0.5">{c.exception_note}</div>}
                  </div>
                  <span className="font-mono text-[11px] text-[#64748B]">{c.submitted_at?.slice(0, 10)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {(section === 'all' || section === 'requests') && (
        <Card title="Permintaan Pembelian (PR)" provenance="SYNTHETIC">
          {prs.length === 0 ? (
            <EmptyState title="Belum ada permintaan pembelian" description="Buat PR manual atau dari hasil kekurangan material MRP." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Nomor PR</th>
                    <th className="py-2.5 px-3 font-semibold">Sumber</th>
                    <th className="py-2.5 px-3 font-semibold">Baris Komponen</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {prs.map((pr) => (
                    <tr key={pr.pr_id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">
                        <Link to={`/app/procurement/purchase-requests/${pr.pr_id}`} className="text-[#3270BC] hover:underline">
                          {pr.pr_number}
                        </Link>
                      </td>
                      <td className="py-2.5 px-3 text-[#475569]">{formatDomainToken(pr.source_type)}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">
                        {(pr.lines || []).map((l: any) => `${l.part_code} (${formatNumber(l.quantity)})`).join(', ')}
                      </td>
                      <td className="py-2.5 px-3"><StatusBadge status={pr.status} /></td>
                      <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                        {hasPermission('procurement.write') && pr.status === 'DRAFT' && (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setEditPr({
                                  pr_id: pr.pr_id,
                                  pr_number: pr.pr_number,
                                  notes: pr.notes || '',
                                  lines: (pr.lines || []).map((l: any) => ({
                                    partId: l.part_id,
                                    warehouseId: l.warehouse_id,
                                    quantity: l.quantity,
                                    needByDate: l.need_by_date,
                                  })),
                                })
                              }
                            >
                              <Edit3 className="w-3 h-3" /> Ubah
                            </Button>
                            <Button size="sm" variant="secondary" onClick={() => transitionPr(pr.pr_id, 'SUBMITTED')}>
                              Ajukan
                            </Button>
                          </>
                        )}
                        {hasPermission('procurement.approve') && pr.status === 'SUBMITTED' && (
                          <>
                            <Button size="sm" variant="primary" onClick={() => transitionPr(pr.pr_id, 'APPROVED')}>
                              Setujui
                            </Button>
                            <Button size="sm" variant="danger" onClick={() => transitionPr(pr.pr_id, 'REJECTED')}>
                              Tolak
                            </Button>
                          </>
                        )}
                        {hasPermission('procurement.write') && ['DRAFT', 'SUBMITTED', 'APPROVED'].includes(pr.status) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setConfirmAction({
                                title: `Batalkan ${pr.pr_number}`,
                                message: 'Batalkan permintaan pembelian ini?',
                                onConfirm: () => transitionPr(pr.pr_id, 'CANCELLED'),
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
      )}

      <Modal open={Boolean(detailPo)} title={`Detail & Lampiran PO · ${detailPo?.po_number || ''}`} onClose={() => setDetailPo(null)}>
        {detailPo && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 bg-[#F8FAFC] p-3 rounded-lg border border-[#E2E8F0]">
              <div><span className="text-[#64748B]">Pemasok:</span> <strong>{detailPo.supplier_name}</strong></div>
              <div><span className="text-[#64748B]">Gudang:</span> <strong>{detailPo.warehouse_code}</strong></div>
              <div><span className="text-[#64748B]">Target Tiba:</span> <strong className="font-mono">{detailPo.expected_delivery_date}</strong></div>
              <div><span className="text-[#64748B]">Status:</span> <StatusBadge status={detailPo.status} /></div>
            </div>
            <AttachmentsPanel
              entityType="PURCHASE_ORDER"
              entityId={detailPo.po_id}
              canUpload={hasPermission('procurement.write')}
            />
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(rejectPoTarget)}
        title={`Tolak PO · ${rejectPoTarget?.po_number || ''}`}
        onClose={() => setRejectPoTarget(null)}
      >
        <form onSubmit={handleConfirmRejectPo} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Alasan Penolakan (Wajib)</label>
            <textarea
              rows={3}
              required
              placeholder="Tuliskan alasan penolakan PO"
              value={rejectPoComment}
              onChange={(e) => setRejectPoComment(e.target.value)}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <Button type="submit" variant="danger" className="w-full">Tolak Pesanan Pembelian</Button>
        </form>
      </Modal>

      <Modal open={Boolean(editPo)} title={`Ubah Draf ${editPo?.po_number || ''}`} onClose={() => setEditPo(null)}>
        {editPo && (
          <form onSubmit={handleSaveEditPo} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">Tanggal Target Tiba</label>
              <input
                type="date"
                required
                value={editPo.expected_delivery_date}
                onChange={(e) => setEditPo({ ...editPo, expected_delivery_date: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold">Baris PO</label>
                <Button
                  size="sm"
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    setEditPo({
                      ...editPo,
                      lines: [...editPo.lines, { partId: master?.parts?.[0]?.part_id || '', orderedQty: 25 }],
                    })
                  }
                >
                  <Plus className="w-3 h-3" /> Tambah Baris
                </Button>
              </div>
              {editPo.lines.map((line: any, idx: number) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <select
                    value={line.partId}
                    onChange={(e) => {
                      const next = [...editPo.lines];
                      next[idx] = { ...next[idx], partId: e.target.value };
                      setEditPo({ ...editPo, lines: next });
                    }}
                    className="col-span-7 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {(master?.parts || []).map((p: any) => (
                      <option key={p.part_id} value={p.part_id}>
                        {p.part_code} · {p.part_name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    required
                    value={line.orderedQty}
                    onChange={(e) => {
                      const next = [...editPo.lines];
                      next[idx] = { ...next[idx], orderedQty: Number(e.target.value) };
                      setEditPo({ ...editPo, lines: next });
                    }}
                    className="col-span-4 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg font-mono"
                  />
                  {editPo.lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setEditPo({ ...editPo, lines: editPo.lines.filter((_: any, i: number) => i !== idx) })}
                      className="col-span-1 text-[#B91C1C] hover:text-[#7F1D1D] flex justify-center cursor-pointer"
                      aria-label="Hapus baris"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <Button type="submit" variant="primary" className="w-full">Simpan Draf PO</Button>
          </form>
        )}
      </Modal>

      <Modal open={prModal} title="Buat Permintaan Pembelian (PR)" onClose={() => setPrModal(false)}>
        <form onSubmit={createPr} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Catatan Permintaan</label>
            <input
              type="text"
              value={prForm.notes}
              onChange={(e) => setPrForm({ ...prForm, notes: e.target.value })}
              placeholder="Catatan kebutuhan pengisian ulang komponen"
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold">Daftar Komponen Diminta</label>
              <Button
                size="sm"
                type="button"
                variant="secondary"
                onClick={() =>
                  setPrForm({
                    ...prForm,
                    lines: [
                      ...prForm.lines,
                      {
                        partId: master?.parts?.[0]?.part_id || '',
                        warehouseId: receivingWarehouses[0]?.warehouse_id || '',
                        quantity: 20,
                        needByDate: addDaysIso(14),
                      },
                    ],
                  })
                }
              >
                <Plus className="w-3 h-3" /> Tambah Baris
              </Button>
            </div>
            {prForm.lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  required
                  value={line.partId}
                  onChange={(e) => {
                    const next = [...prForm.lines];
                    next[idx] = { ...next[idx], partId: e.target.value };
                    setPrForm({ ...prForm, lines: next });
                  }}
                  className="col-span-5 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                >
                  {(master?.parts || []).map((p: any) => (
                    <option key={p.part_id} value={p.part_id}>
                      {p.part_code}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  required
                  value={line.quantity}
                  onChange={(e) => {
                    const next = [...prForm.lines];
                    next[idx] = { ...next[idx], quantity: Number(e.target.value) };
                    setPrForm({ ...prForm, lines: next });
                  }}
                  className="col-span-3 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg font-mono"
                />
                <input
                  type="date"
                  required
                  value={line.needByDate}
                  onChange={(e) => {
                    const next = [...prForm.lines];
                    next[idx] = { ...next[idx], needByDate: e.target.value };
                    setPrForm({ ...prForm, lines: next });
                  }}
                  className="col-span-3 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg font-mono"
                />
                {prForm.lines.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setPrForm({ ...prForm, lines: prForm.lines.filter((_, i) => i !== idx) })}
                    className="col-span-1 text-[#B91C1C] flex justify-center cursor-pointer"
                    aria-label="Hapus baris"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
          <label className="flex items-center gap-2 text-[#475569]">
            <input
              type="checkbox"
              checked={prForm.submitImmediately}
              onChange={(e) => setPrForm({ ...prForm, submitImmediately: e.target.checked })}
            />
            <span>Ajukan langsung untuk persetujuan (kosongkan untuk simpan Draf)</span>
          </label>
          <Button type="submit" variant="primary" className="w-full">
            {prForm.submitImmediately ? 'Ajukan Permintaan Pembelian' : 'Simpan Draf PR'}
          </Button>
        </form>
      </Modal>

      <Modal open={Boolean(editPr)} title={`Ubah Draf ${editPr?.pr_number || ''}`} onClose={() => setEditPr(null)}>
        {editPr && (
          <form onSubmit={handleSaveEditPr} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">Catatan Permintaan</label>
              <input
                type="text"
                value={editPr.notes}
                onChange={(e) => setEditPr({ ...editPr, notes: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold">Komponen Diminta</label>
                <Button
                  size="sm"
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    setEditPr({
                      ...editPr,
                      lines: [
                        ...editPr.lines,
                        {
                          partId: master?.parts?.[0]?.part_id || '',
                          warehouseId: receivingWarehouses[0]?.warehouse_id || '',
                          quantity: 20,
                          needByDate: addDaysIso(14),
                        },
                      ],
                    })
                  }
                >
                  <Plus className="w-3 h-3" /> Tambah Baris
                </Button>
              </div>
              {editPr.lines.map((line: any, idx: number) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <select
                    value={line.partId}
                    onChange={(e) => {
                      const next = [...editPr.lines];
                      next[idx] = { ...next[idx], partId: e.target.value };
                      setEditPr({ ...editPr, lines: next });
                    }}
                    className="col-span-5 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {(master?.parts || []).map((p: any) => (
                      <option key={p.part_id} value={p.part_id}>
                        {p.part_code}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    required
                    value={line.quantity}
                    onChange={(e) => {
                      const next = [...editPr.lines];
                      next[idx] = { ...next[idx], quantity: Number(e.target.value) };
                      setEditPr({ ...editPr, lines: next });
                    }}
                    className="col-span-3 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg font-mono"
                  />
                  <input
                    type="date"
                    required
                    value={line.needByDate}
                    onChange={(e) => {
                      const next = [...editPr.lines];
                      next[idx] = { ...next[idx], needByDate: e.target.value };
                      setEditPr({ ...editPr, lines: next });
                    }}
                    className="col-span-3 px-2 py-1.5 border border-[#CBD5E1] rounded-lg font-mono"
                  />
                  {editPr.lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setEditPr({ ...editPr, lines: editPr.lines.filter((_: any, i: number) => i !== idx) })}
                      className="col-span-1 text-[#B91C1C] flex justify-center cursor-pointer"
                      aria-label="Hapus baris"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <Button type="submit" variant="primary" className="w-full">Simpan Draf PR</Button>
          </form>
        )}
      </Modal>

      <Modal open={poModal} title="Buat Pesanan Pembelian (PO)" onClose={() => setPoModal(false)}>
        <form onSubmit={createPo} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">PR Disetujui (Opsional)</label>
            <select
              value={poForm.prId}
              onChange={(e) => handleSelectSourcePr(e.target.value)}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
            >
              <option value="">PO Manual Langsung</option>
              {convertiblePrs.map((p) => (
                <option key={p.pr_id} value={p.pr_id}>
                  {p.pr_number} ({formatStatusLabel(p.status)})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Pemasok</label>
              <select
                required
                value={poForm.supplierId}
                onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {activeSuppliers.map((s: any) => (
                  <option key={s.supplier_id} value={s.supplier_id}>
                    {s.supplier_code} · {s.supplier_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Gudang Penerima</label>
              <select
                required
                value={poForm.warehouseId}
                onChange={(e) => setPoForm({ ...poForm, warehouseId: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {receivingWarehouses.map((w: any) => (
                  <option key={w.warehouse_id} value={w.warehouse_id}>
                    {w.warehouse_code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Target Tiba</label>
              <input
                type="date"
                required
                value={poForm.expectedDeliveryDate}
                onChange={(e) => setPoForm({ ...poForm, expectedDeliveryDate: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold">Baris Pesanan</label>
              <Button
                size="sm"
                type="button"
                variant="secondary"
                onClick={() =>
                  setPoForm({
                    ...poForm,
                    lines: [...poForm.lines, { partId: master?.parts?.[0]?.part_id || '', orderedQty: 25 }],
                  })
                }
              >
                <Plus className="w-3 h-3" /> Tambah Baris
              </Button>
            </div>
            {poForm.lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  required
                  value={line.partId}
                  onChange={(e) => {
                    const next = [...poForm.lines];
                    next[idx] = { ...next[idx], partId: e.target.value };
                    setPoForm({ ...poForm, lines: next });
                  }}
                  className="col-span-7 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                >
                  {(master?.parts || []).map((p: any) => (
                    <option key={p.part_id} value={p.part_id}>
                      {p.part_code} · {p.part_name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  required
                  value={line.orderedQty}
                  onChange={(e) => {
                    const next = [...poForm.lines];
                    next[idx] = { ...next[idx], orderedQty: Number(e.target.value) };
                    setPoForm({ ...poForm, lines: next });
                  }}
                  className="col-span-4 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg font-mono"
                />
                {poForm.lines.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setPoForm({ ...poForm, lines: poForm.lines.filter((_, i) => i !== idx) })}
                    className="col-span-1 text-[#B91C1C] flex justify-center cursor-pointer"
                    aria-label="Hapus baris"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
          <Button type="submit" variant="primary" className="w-full" disabled={!poForm.supplierId || !poForm.warehouseId}>
            Buat Draf PO
          </Button>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmAction)}
        title={confirmAction?.title || 'Konfirmasi'}
        message={confirmAction?.message || ''}
        confirmLabel="Konfirmasi Pembatalan"
        onConfirm={() => confirmAction?.onConfirm()}
        onClose={() => setConfirmAction(null)}
      />

      <TraceabilityModal target={traceTarget} onClose={() => setTraceTarget(null)} />
    </div>
  );
}
